import { describe, it, expect } from 'vitest';
import { AppConfigSchema, type AppConfig } from '@/lib/ai/schemas';
import {
  maskApiKey,
  toPublicConfig,
  mergeConfigUpdate,
} from '@/lib/ai/config-public';

function makeConfig(overrides?: {
  activeProvider?: AppConfig['activeProvider'];
  gemini?: Partial<AppConfig['providers']['gemini']>;
  openai?: Partial<AppConfig['providers']['openai']>;
}): AppConfig {
  const base = AppConfigSchema.parse({});
  return {
    activeProvider: overrides?.activeProvider ?? base.activeProvider,
    providers: {
      ...base.providers,
      gemini: { ...base.providers.gemini, ...(overrides?.gemini ?? {}) },
      openai: { ...base.providers.openai, ...(overrides?.openai ?? {}) },
    },
  };
}

describe('lib/ai/config-public', () => {
  describe('maskApiKey / toPublicConfig', () => {
    it('mascara chaves com >= 12 chars mostrando apenas 4 primeiros e 4 últimos caracteres', () => {
      expect(maskApiKey('AIzaSySecretKey1234xyz')).toBe('AIza…4xyz');
      expect(maskApiKey('123456789012')).toBe('1234…9012');
    });

    it('mascara chaves curtas (< 12 chars) com ••••••••', () => {
      expect(maskApiKey('short-key')).toBe('••••••••');
      expect(maskApiKey('12345678901')).toBe('••••••••');
      expect(maskApiKey('a')).toBe('••••••••');
    });

    it('retorna string vazia quando não há chave', () => {
      expect(maskApiKey('')).toBe('');
      expect(maskApiKey('   ')).toBe('');
      expect(maskApiKey(undefined)).toBe('');
    });

    it('toPublicConfig nunca inclui apiKey e calcula hasApiKey e maskedKey corretamente', () => {
      const config = makeConfig({
        activeProvider: 'gemini',
        gemini: { apiKey: 'sk-SEGREDO-123456789', model: 'gemini-2.5-flash', baseUrl: '' },
        openai: { apiKey: 'curta123', model: 'gpt-4o', baseUrl: 'https://api.openai.com/v1' },
      });

      const pub = toPublicConfig(config);

      expect(pub.activeProvider).toBe('gemini');
      expect(pub.providers.gemini).toEqual({
        model: 'gemini-2.5-flash',
        baseUrl: '',
        hasApiKey: true,
        maskedKey: 'sk-S…6789',
      });
      expect(pub.providers.openai).toEqual({
        model: 'gpt-4o',
        baseUrl: 'https://api.openai.com/v1',
        hasApiKey: true,
        maskedKey: '••••••••',
      });
      expect(pub.providers.anthropic.hasApiKey).toBe(false);
      expect(pub.providers.anthropic.maskedKey).toBe('');

      const serialized = JSON.stringify(pub);
      expect(serialized).not.toContain('SEGREDO');
      expect(serialized).not.toContain('curta123');
      expect('apiKey' in pub.providers.gemini).toBe(false);
      expect('apiKey' in pub.providers.openai).toBe(false);
    });
  });

  describe('mergeConfigUpdate', () => {
    it('POST parcial preserva apiKey, baseUrl e outros provedores existentes', () => {
      const current = makeConfig({
        activeProvider: 'gemini',
        gemini: { apiKey: 'sk-SEGREDO-123456789', model: 'gemini-3.8-flash', baseUrl: 'https://custom' },
        openai: { apiKey: 'sk-openai-secret-9999', model: 'gpt-4o', baseUrl: '' },
      });

      const merged = mergeConfigUpdate(current, {
        providers: {
          gemini: { model: 'gemini-2.5-pro' },
        },
      });

      expect(merged.activeProvider).toBe('gemini');
      expect(merged.providers.gemini.model).toBe('gemini-2.5-pro');
      expect(merged.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');
      expect(merged.providers.gemini.baseUrl).toBe('https://custom');
      expect(merged.providers.openai.apiKey).toBe('sk-openai-secret-9999');
    });

    it('apiKey vazia ou ausente NÃO apaga a chave salva', () => {
      const current = makeConfig({
        gemini: { apiKey: 'sk-SEGREDO-123456789', model: 'gemini-3.8-flash', baseUrl: '' },
      });

      const mergedEmpty = mergeConfigUpdate(current, {
        providers: { gemini: { apiKey: '' } },
      });
      expect(mergedEmpty.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');

      const mergedSpaces = mergeConfigUpdate(current, {
        providers: { gemini: { apiKey: '   ' } },
      });
      expect(mergedSpaces.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');

      const mergedUndefined = mergeConfigUpdate(current, {
        providers: { gemini: { apiKey: undefined } },
      });
      expect(mergedUndefined.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');
    });

    it('chave nova não vazia e diferente da máscara substitui a chave salva', () => {
      const current = makeConfig({
        gemini: { apiKey: 'sk-ANTIGA-123456789', model: 'gemini-3.8-flash', baseUrl: '' },
      });

      const merged = mergeConfigUpdate(current, {
        providers: { gemini: { apiKey: 'AIzaNovaChaveSuperSecreta9876' } },
      });

      expect(merged.providers.gemini.apiKey).toBe('AIzaNovaChaveSuperSecreta9876');
    });

    it('máscara reenviada NÃO substitui a chave salva (longa ou curta)', () => {
      const current = makeConfig({
        gemini: { apiKey: 'sk-SEGREDO-123456789', model: 'gemini-3.8-flash', baseUrl: '' },
        openai: { apiKey: 'curta123', model: 'gpt-4o', baseUrl: '' },
      });

      const pub = toPublicConfig(current);
      const merged = mergeConfigUpdate(current, {
        providers: {
          gemini: { apiKey: pub.providers.gemini.maskedKey },
          openai: { apiKey: pub.providers.openai.maskedKey },
        },
      });

      expect(merged.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');
      expect(merged.providers.openai.apiKey).toBe('curta123');
    });

    it('clearApiKey: true apaga explicitamente a chave salva daquele provedor', () => {
      const current = makeConfig({
        gemini: { apiKey: 'sk-SEGREDO-123456789', model: 'gemini-3.8-flash', baseUrl: '' },
        openai: { apiKey: 'sk-openai-secret-9999', model: 'gpt-4o', baseUrl: '' },
      });

      const merged = mergeConfigUpdate(current, {
        providers: {
          gemini: { clearApiKey: true },
        },
      });

      expect(merged.providers.gemini.apiKey).toBe('');
      expect(merged.providers.openai.apiKey).toBe('sk-openai-secret-9999');
    });

    it('activeProvider só muda se enviado e válido', () => {
      const current = makeConfig({ activeProvider: 'gemini' });

      const mergedValid = mergeConfigUpdate(current, { activeProvider: 'openai' });
      expect(mergedValid.activeProvider).toBe('openai');

      const mergedInvalid = mergeConfigUpdate(current, {
        activeProvider: 'provedor-inexistente' as unknown as AppConfig['activeProvider'],
      });
      expect(mergedInvalid.activeProvider).toBe('gemini');

      const mergedMissing = mergeConfigUpdate(current, {});
      expect(mergedMissing.activeProvider).toBe('gemini');
    });
  });
});
