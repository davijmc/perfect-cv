import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { generateText, LanguageModel } from 'ai';
import { AIProvider, AppConfig } from '@/lib/ai/schemas';
import { DEFAULT_BASE_URLS, validateBaseUrl } from '@/lib/ai/base-url';

export { DEFAULT_BASE_URLS };

/**
 * Modelos padrão recomendados por provedor
 */
export const DEFAULT_MODELS: Record<AIProvider, string> = {
  gemini: 'gemini-3.8-flash',
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-latest',
  groq: 'llama-3.3-70b-versatile',
  ollama: 'llama3.2',
  omniRoute: 'anthropic/claude-3.5-sonnet',
};

/**
 * Resolve o model ID final para um provedor
 */
export function resolveModelId(provider: AIProvider, model?: string): string {
  if (model && model.trim().length > 0) {
    return model.trim();
  }
  return DEFAULT_MODELS[provider] || 'gemini-3.8-flash';
}

/**
 * Cria a instância do modelo de linguagem de acordo com a configuração ativa
 */
export function getAIModelInstance(config: AppConfig): any {
  const provider = config.activeProvider;
  const providerCfg = config.providers[provider] || { apiKey: '', model: '', baseUrl: '' };
  const baseUrlValidation = validateBaseUrl(providerCfg.baseUrl);
  if (!baseUrlValidation.ok) {
    throw new Error(baseUrlValidation.message);
  }
  const normalizedBaseUrl = baseUrlValidation.value;
  const modelId = resolveModelId(provider, providerCfg.model);

  switch (provider) {
    case 'gemini': {
      const apiKey = providerCfg.apiKey || process.env.GEMINI_API_KEY || '';
      const google = createGoogleGenerativeAI({ apiKey });
      return google(modelId);
    }

    case 'openai': {
      const apiKey = providerCfg.apiKey || process.env.OPENAI_API_KEY || '';
      const openai = createOpenAI({
        apiKey,
        baseURL: normalizedBaseUrl || undefined,
      });
      return openai(modelId);
    }

    case 'anthropic': {
      const apiKey = providerCfg.apiKey || process.env.ANTHROPIC_API_KEY || '';
      const anthropic = createAnthropic({ apiKey });
      return anthropic(modelId);
    }

    case 'groq': {
      const apiKey = providerCfg.apiKey || process.env.GROQ_API_KEY || '';
      const groq = createOpenAI({
        baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.groq,
        apiKey,
      });
      return groq(modelId);
    }

    case 'ollama': {
      // Ollama local não requer chave de API obrigatória
      const ollama = createOpenAI({
        baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.ollama,
        apiKey: providerCfg.apiKey || 'ollama',
      });
      return ollama(modelId);
    }

    case 'omniRoute': {
      const apiKey = providerCfg.apiKey || process.env.OPENROUTER_API_KEY || '';
      const omni = createOpenAI({
        baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.omniRoute,
        apiKey,
      });
      return omni(modelId);
    }

    default: {
      const google = createGoogleGenerativeAI({ apiKey: providerCfg.apiKey || '' });
      return google(DEFAULT_MODELS.gemini);
    }
  }
}

/**
 * Testa a conexão com o provedor fazendo uma chamada leve de ping
 */
export async function testProviderConnection(
  provider: AIProvider,
  apiKey: string,
  model?: string,
  baseUrl?: string
): Promise<{ success: boolean; message: string }> {
  const baseUrlValidation = validateBaseUrl(baseUrl);
  if (!baseUrlValidation.ok) {
    throw new Error(baseUrlValidation.message);
  }
  const normalizedBaseUrl = baseUrlValidation.value;

  try {
    const modelId = resolveModelId(provider, model);
    let modelInstance: any;

    if (provider === 'gemini') {
      if (!apiKey) throw new Error('Chave de API do Gemini não informada.');
      const google = createGoogleGenerativeAI({ apiKey });
      modelInstance = google(modelId);
    } else if (provider === 'openai') {
      if (!apiKey) throw new Error('Chave de API da OpenAI não informada.');
      const openai = createOpenAI({ apiKey, baseURL: normalizedBaseUrl || undefined });
      modelInstance = openai(modelId);
    } else if (provider === 'anthropic') {
      if (!apiKey) throw new Error('Chave de API da Anthropic não informada.');
      const anthropic = createAnthropic({ apiKey });
      modelInstance = anthropic(modelId);
    } else if (provider === 'groq') {
      if (!apiKey) throw new Error('Chave de API do Groq não informada.');
      const groq = createOpenAI({ baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.groq, apiKey });
      modelInstance = groq(modelId);
    } else if (provider === 'ollama') {
      const ollama = createOpenAI({
        baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.ollama,
        apiKey: apiKey || 'ollama',
      });
      modelInstance = ollama(modelId);
    } else if (provider === 'omniRoute') {
      if (!apiKey) throw new Error('Chave de API do OmniRoute / OpenRouter não informada.');
      const omni = createOpenAI({
        baseURL: normalizedBaseUrl || DEFAULT_BASE_URLS.omniRoute,
        apiKey,
      });
      modelInstance = omni(modelId);
    } else {
      throw new Error(`Provedor ${provider} desconhecido.`);
    }

    // Ping leve com prompt de 1 token
    const result = await generateText({
      model: modelInstance,
      prompt: 'Responda apenas com a palavra: OK',
    });

    if (result && result.text) {
      return {
        success: true,
        message: `Conexão bem-sucedida com ${provider} (${modelId})!`,
      };
    }

    return {
      success: true,
      message: `Conexão estabelecida com ${provider} (${modelId}).`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Falha ao conectar com o provedor de IA.',
    };
  }
}

export interface GeminiModelsResult {
  models: string[];
  source: 'api' | 'fallback';
  error?: string;
}

const GEMINI_FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'];

const GEMINI_PRIORITY_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-flash-latest',
  'gemini-pro-latest',
];

/**
 * Consulta o endpoint ModelService.ListModels da API do Google Gemini
 * e retorna todos os modelos disponíveis que suportam o método generateContent,
 * junto com a origem (API ou fallback) e eventual erro.
 */
export async function fetchGeminiModelsDetailed(apiKey?: string): Promise<GeminiModelsResult> {
  if (!apiKey || apiKey.trim().length === 0) {
    return { models: GEMINI_FALLBACK_MODELS, source: 'fallback' };
  }

  try {
    const trimmedKey = apiKey.trim();
    const rawModels: any[] = [];
    let pageToken: string | undefined;
    let pageCount = 0;

    do {
      const params = new URLSearchParams({
        pageSize: '100',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models?${params.toString()}`;
      const res = await fetch(url, {
        headers: {
          'x-goog-api-key': trimmedKey,
        },
      });
      if (!res.ok) {
        let errorMsg = `HTTP ${res.status}`;
        try {
          const errData = await res.json();
          if (errData?.error?.message) {
            errorMsg = errData.error.message;
          }
        } catch {
          // ignore JSON parse errors
        }
        return {
          models: GEMINI_FALLBACK_MODELS,
          source: 'fallback',
          error: errorMsg,
        };
      }

      const data = await res.json();
      if (Array.isArray(data.models)) {
        rawModels.push(...data.models);
      }
      pageToken = data.nextPageToken;
      pageCount += 1;
    } while (pageToken && pageCount < 5);

    if (rawModels.length === 0) {
      return { models: GEMINI_FALLBACK_MODELS, source: 'fallback' };
    }

    // Filtra todos os modelos disponíveis que suportam generateContent
    const supportedSet = new Set<string>(
      rawModels
        .filter(
          (m: any) =>
            typeof m?.name === 'string' &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m: any) => m.name.replace(/^models\//, ''))
        .filter((name: string) => {
          const id = name.toLowerCase();
          return !id.includes('embedding') && !id.includes('aqa');
        })
    );

    const supported = Array.from(supportedSet);
    const matched = GEMINI_PRIORITY_MODELS.filter((p) => supportedSet.has(p));
    const others = supported
      .filter((s) => !matched.includes(s))
      .sort((a, b) => a.localeCompare(b));

    const allModels = [...matched, ...others];
    if (allModels.length === 0) {
      return { models: GEMINI_FALLBACK_MODELS, source: 'fallback' };
    }

    return { models: allModels, source: 'api' };
  } catch (error: any) {
    console.warn('Erro ao chamar ModelService.ListModels:', error);
    return {
      models: GEMINI_FALLBACK_MODELS,
      source: 'fallback',
      error: error?.message || 'Erro de rede ao consultar modelos do Gemini.',
    };
  }
}

/**
 * Consulta o endpoint ModelService.ListModels da API do Google Gemini
 * e retorna todos os modelos disponíveis que suportam o método generateContent.
 */
export async function listGeminiModelsFromApi(apiKey?: string): Promise<string[]> {
  const result = await fetchGeminiModelsDetailed(apiKey);
  return result.models;
}

