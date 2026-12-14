import { AIProvider, AIProviderEnum, AppConfig } from '@/lib/ai/schemas';

export interface PublicProviderConfig {
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  maskedKey: string;
}

export interface PublicAppConfig {
  activeProvider: AIProvider;
  providers: Record<AIProvider, PublicProviderConfig>;
}

export interface ProviderConfigUpdate {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  clearApiKey?: boolean;
}

export interface ConfigUpdatePayload {
  activeProvider?: AIProvider;
  providers?: Partial<Record<AIProvider, ProviderConfigUpdate>>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Mascara uma chave de API para exibição segura na interface:
 * - >= 12 chars: mostra apenas os 4 primeiros e os 4 últimos caracteres ('AIza…4xyz')
 * - 1..11 chars: '••••••••'
 * - vazia/ausente: ''
 */
export function maskApiKey(apiKey?: string): string {
  const trimmed = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmed) return '';
  if (trimmed.length >= 12) {
    return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
  }
  return '••••••••';
}

/**
 * Converte AppConfig interno em representação pública sem nunca expor apiKey.
 */
export function toPublicConfig(config: AppConfig): PublicAppConfig {
  const providers = {} as Record<AIProvider, PublicProviderConfig>;

  for (const provider of AIProviderEnum.options) {
    const cfg = config.providers[provider];
    const trimmedKey = typeof cfg?.apiKey === 'string' ? cfg.apiKey.trim() : '';
    providers[provider] = {
      model: cfg?.model ?? '',
      baseUrl: cfg?.baseUrl ?? '',
      hasApiKey: trimmedKey.length > 0,
      maskedKey: maskApiKey(trimmedKey),
    };
  }

  return {
    activeProvider: config.activeProvider,
    providers,
  };
}

/**
 * Mescla uma atualização parcial de configuração sobre a configuração atual:
 * - campos ausentes (undefined) mantêm o valor atual;
 * - apiKey vazia, ausente ou igual ao maskedKey atual NÃO apaga a chave salva;
 * - somente uma string não vazia diferente da máscara substitui a chave;
 * - clearApiKey: true apaga explicitamente a chave salva;
 * - model e baseUrl só mudam quando enviados;
 * - activeProvider só muda se enviado e válido.
 */
export function mergeConfigUpdate(
  current: AppConfig,
  body: ConfigUpdatePayload | Record<string, unknown> | null | undefined
): AppConfig {
  if (!isPlainObject(body)) {
    const clonedProviders = {} as AppConfig['providers'];
    for (const provider of AIProviderEnum.options) {
      clonedProviders[provider] = { ...current.providers[provider] };
    }
    return {
      activeProvider: current.activeProvider,
      providers: clonedProviders,
    };
  }

  let nextActiveProvider = current.activeProvider;
  if (body.activeProvider !== undefined) {
    const parsedProvider = AIProviderEnum.safeParse(body.activeProvider);
    if (parsedProvider.success) {
      nextActiveProvider = parsedProvider.data;
    }
  }

  const rawProviders = isPlainObject(body.providers) ? body.providers : undefined;
  const nextProviders = {} as AppConfig['providers'];

  for (const provider of AIProviderEnum.options) {
    const existing = current.providers[provider];
    const hasPatch =
      rawProviders !== undefined &&
      Object.prototype.hasOwnProperty.call(rawProviders, provider);
    const rawPatch = hasPatch ? rawProviders[provider] : undefined;

    if (!isPlainObject(rawPatch)) {
      nextProviders[provider] = { ...existing };
      continue;
    }

    let nextApiKey: unknown = existing.apiKey;
    if (rawPatch.clearApiKey === true) {
      nextApiKey = '';
    } else if (rawPatch.apiKey !== undefined) {
      if (typeof rawPatch.apiKey === 'string') {
        const trimmed = rawPatch.apiKey.trim();
        const currentMasked = maskApiKey(existing.apiKey);
        if (trimmed.length === 0 || (currentMasked.length > 0 && trimmed === currentMasked)) {
          nextApiKey = existing.apiKey;
        } else {
          nextApiKey = trimmed;
        }
      } else {
        // Mantém valor inválido para que AppConfigSchema.parse rejeite na validação da rota
        nextApiKey = rawPatch.apiKey;
      }
    }

    const nextModel = rawPatch.model !== undefined ? rawPatch.model : existing.model;
    const nextBaseUrl = rawPatch.baseUrl !== undefined ? rawPatch.baseUrl : existing.baseUrl;

    nextProviders[provider] = {
      apiKey: nextApiKey as string,
      model: nextModel as string,
      baseUrl: nextBaseUrl as string,
    };
  }

  return {
    activeProvider: nextActiveProvider,
    providers: nextProviders,
  };
}
