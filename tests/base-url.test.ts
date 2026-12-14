import { describe, it, expect } from 'vitest';
import { validateBaseUrl, normalizeBaseUrl } from '@/lib/ai/base-url';
import { getAIModelInstance, testProviderConnection } from '@/lib/ai/client';
import { AppConfigSchema } from '@/lib/ai/schemas';

describe('lib/ai/base-url — validateBaseUrl e normalizeBaseUrl', () => {
  describe('valores vazios (usa padrão do provedor)', () => {
    it('aceita string vazia, espaços, undefined e null retornando ""', () => {
      expect(validateBaseUrl('')).toEqual({ ok: true, value: '' });
      expect(validateBaseUrl('   ')).toEqual({ ok: true, value: '' });
      expect(validateBaseUrl(undefined)).toEqual({ ok: true, value: '' });
      expect(validateBaseUrl(null)).toEqual({ ok: true, value: '' });

      expect(normalizeBaseUrl('')).toBe('');
      expect(normalizeBaseUrl('   ')).toBe('');
      expect(normalizeBaseUrl(undefined)).toBe('');
      expect(normalizeBaseUrl(null)).toBe('');
    });
  });

  describe('URLs válidas e normalização', () => {
    it('aceita URLs https válidas', () => {
      expect(validateBaseUrl('https://api.openai.com/v1')).toEqual({
        ok: true,
        value: 'https://api.openai.com/v1',
      });
      expect(validateBaseUrl('https://api.groq.com/openai/v1')).toEqual({
        ok: true,
        value: 'https://api.groq.com/openai/v1',
      });
      expect(validateBaseUrl('https://openrouter.ai/api/v1')).toEqual({
        ok: true,
        value: 'https://openrouter.ai/api/v1',
      });
    });

    it('aceita http apenas em loopback explícito (localhost, 127.0.0.1, [::1])', () => {
      expect(validateBaseUrl('http://localhost:11434/v1')).toEqual({
        ok: true,
        value: 'http://localhost:11434/v1',
      });
      expect(validateBaseUrl('http://127.0.0.1:3999/v1')).toEqual({
        ok: true,
        value: 'http://127.0.0.1:3999/v1',
      });
      expect(validateBaseUrl('http://[::1]:11434/v1')).toEqual({
        ok: true,
        value: 'http://[::1]:11434/v1',
      });
    });

    it('normaliza removendo barra(s) final(is) e espaços ao redor', () => {
      expect(validateBaseUrl('https://api.openai.com/v1/')).toEqual({
        ok: true,
        value: 'https://api.openai.com/v1',
      });
      expect(validateBaseUrl('  https://api.openai.com/v1///  ')).toEqual({
        ok: true,
        value: 'https://api.openai.com/v1',
      });
      expect(validateBaseUrl('https://api.openai.com/')).toEqual({
        ok: true,
        value: 'https://api.openai.com',
      });
      expect(validateBaseUrl('http://localhost:11434/v1/')).toEqual({
        ok: true,
        value: 'http://localhost:11434/v1',
      });

      expect(normalizeBaseUrl('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1');
      expect(normalizeBaseUrl('HTTPS://API.OPENAI.COM/v1/')).toBe('https://api.openai.com/v1');
    });
  });

  describe('URLs rejeitadas', () => {
    it('rejeita http para host não-loopback', () => {
      const res = validateBaseUrl('http://evil.example/v1');
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message.length).toBeGreaterThan(0);
      }

      expect(validateBaseUrl('http://127.0.0.2:11434/v1').ok).toBe(false);
      expect(validateBaseUrl('http://0.0.0.0:11434/v1').ok).toBe(false);
    });

    it('rejeita credenciais embutidas (user:pass@)', () => {
      expect(validateBaseUrl('https://user:pass@x.com').ok).toBe(false);
      expect(validateBaseUrl('https://user@x.com/v1').ok).toBe(false);
      expect(validateBaseUrl('https://:pass@x.com/v1').ok).toBe(false);
    });

    it('rejeita query string ou hash/fragmento', () => {
      expect(validateBaseUrl('https://x.com/v1?key=1').ok).toBe(false);
      expect(validateBaseUrl('https://x.com/v1#frag').ok).toBe(false);
      expect(validateBaseUrl('https://x.com/v1?').ok).toBe(false);
      expect(validateBaseUrl('https://x.com/v1#').ok).toBe(false);
    });

    it('rejeita esquemas diferentes de http/https', () => {
      expect(validateBaseUrl('ftp://x').ok).toBe(false);
      expect(validateBaseUrl('file:///etc/passwd').ok).toBe(false);
      expect(validateBaseUrl('javascript:alert(1)').ok).toBe(false);
    });

    it('rejeita texto que não é uma URL válida', () => {
      expect(validateBaseUrl('não é url').ok).toBe(false);
      expect(validateBaseUrl('/v1/relative').ok).toBe(false);
    });

    it('bloqueia hosts de metadados e link-local mesmo em https', () => {
      expect(validateBaseUrl('https://169.254.169.254/latest').ok).toBe(false);
      expect(validateBaseUrl('https://169.254.0.1/v1').ok).toBe(false);
      expect(validateBaseUrl('https://[::ffff:169.254.169.254]/latest').ok).toBe(false);
      expect(validateBaseUrl('https://[fe80::1]/v1').ok).toBe(false);
      expect(validateBaseUrl('https://metadata.google.internal').ok).toBe(false);
      expect(validateBaseUrl('https://metadata.google.internal/computeMetadata/v1').ok).toBe(false);
    });
  });

  describe('validação defensiva em lib/ai/client.ts', () => {
    it('getAIModelInstance lança Error claro quando baseUrl configurado em disco é inválido', () => {
      const config = AppConfigSchema.parse({
        activeProvider: 'openai',
        providers: {
          openai: {
            apiKey: 'sk-test-1234',
            model: 'gpt-4o',
            baseUrl: 'http://evil.example/v1',
          },
        },
      });

      expect(() => getAIModelInstance(config)).toThrow();
    });

    it('testProviderConnection lança Error claro quando baseUrl é inválido', async () => {
      await expect(
        testProviderConnection('openai', 'sk-test-1234', 'gpt-4o', 'http://evil.example/v1')
      ).rejects.toThrow();
    });
  });
});
