import type { AIProvider } from '@/lib/ai/schemas';

/**
 * Validação e normalização de URLs base (baseUrl) de provedores de IA.
 *
 * Decisão de design (segurança contra SSRF e desvio de chave de API):
 * - baseUrl vazio ('', espaços, undefined ou null) é válido e indica uso do endpoint padrão do provedor.
 * - Caso contrário, deve ser uma URL absoluta válida (`new URL`), SEM credenciais embutidas (`user:pass@`)
 *   e SEM query string (`?`) nem fragmento (`#`).
 * - Protocolos permitidos:
 *   - `https:` com qualquer hostname, exceto hosts de metadados/link-local;
 *   - `http:` SOMENTE quando o hostname for loopback explícito (`localhost`, `127.0.0.1` ou `[::1]`),
 *     mantendo compatibilidade com Ollama local (`http://localhost:11434/v1`).
 * - Bloqueio explícito (mesmo em `https:`): faixa link-local `169.254.0.0/16` (ex.: `169.254.169.254`),
 *   equivalente IPv4-mapped IPv6 (`::ffff:169.254.0.0/112`), link-local IPv6 (`fe80::/10`) e
 *   `metadata.google.internal`.
 * - Qualquer outro esquema (`ftp:`, `file:`, `javascript:`, etc.) é rejeitado.
 * - Defesa adicional nas rotas de API (`/api/config` e `/api/config/test-connection`):
 *   alterar o `baseUrl` efetivo de um provedor que já possui chave salva exige reinformar a chave
 *   de API (ou enviar `clearApiKey: true`), e `/api/config/test-connection` só reutiliza a chave
 *   salva em disco quando o `baseUrl` efetivo enviado coincide com o salvo.
 */

export type BaseUrlValidationResult =
  | { ok: true; value: string }
  | { ok: false; message: string };

export const BASE_URL_REENTER_KEY_MESSAGE =
  'Ao alterar a URL base, informe a chave de API novamente.';

/**
 * URLs base padrão para provedores compatíveis com OpenAI.
 */
export const DEFAULT_BASE_URLS: Partial<Record<AIProvider, string>> = {
  groq: 'https://api.groq.com/openai/v1',
  ollama: 'http://localhost:11434/v1',
  omniRoute: 'https://openrouter.ai/api/v1',
};

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hasAuthorityAtSign(rawUrl: string): boolean {
  const schemeEnd = rawUrl.indexOf('://');
  if (schemeEnd === -1) return false;
  const rest = rawUrl.slice(schemeEnd + 3);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  return authority.includes('@');
}

function isBlockedMetadataOrLinkLocalHost(hostname: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/\.+$/, '');

  if (
    cleanHost === 'metadata.google.internal' ||
    cleanHost.endsWith('.metadata.google.internal')
  ) {
    return true;
  }

  // IPv4 link-local / cloud metadata (169.254.0.0/16)
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(cleanHost)) {
    return true;
  }

  // IPv4-mapped IPv6 link-local (::ffff:169.254.0.0/112 -> [::ffff:a9fe:xxxx])
  if (/^\[::ffff:a9fe:[0-9a-f]{1,4}\]$/i.test(cleanHost)) {
    return true;
  }

  // IPv6 link-local (fe80::/10)
  if (/^\[fe[89ab][0-9a-f]:/i.test(cleanHost)) {
    return true;
  }

  return false;
}

/**
 * Normaliza uma URL base removendo espaços laterais e barra(s) final(is).
 * Retorna '' para valores vazios/ausentes.
 */
export function normalizeBaseUrl(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

/**
 * Resolve o baseUrl efetivo normalizado de um provedor, tratando vazio como o padrão do provedor.
 */
export function resolveEffectiveBaseUrl(
  provider: AIProvider,
  raw: string | undefined | null
): string {
  const normalized = normalizeBaseUrl(raw);
  if (normalized) return normalized;
  return normalizeBaseUrl(DEFAULT_BASE_URLS[provider]);
}

/**
 * Valida e normaliza uma URL base de provedor de IA.
 */
export function validateBaseUrl(raw: string | undefined | null): BaseUrlValidationResult {
  if (raw === undefined || raw === null) {
    return { ok: true, value: '' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      message:
        'URL base inválida. Informe uma URL absoluta válida (ex.: https://api.openai.com/v1).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      message:
        'Protocolo não permitido na URL base. Use https:// (ou http:// apenas para localhost, 127.0.0.1 ou [::1]).',
    };
  }

  if (parsed.username || parsed.password || hasAuthorityAtSign(trimmed)) {
    return {
      ok: false,
      message: 'URL base não pode conter credenciais embutidas (usuário/senha).',
    };
  }

  if (parsed.search || parsed.hash || trimmed.includes('?') || trimmed.includes('#')) {
    return {
      ok: false,
      message: 'URL base não pode conter parâmetros de consulta (?) ou fragmento (#).',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return {
      ok: false,
      message: 'URL base inválida: informe um hostname válido.',
    };
  }

  if (isBlockedMetadataOrLinkLocalHost(hostname)) {
    return {
      ok: false,
      message: 'Host de metadados ou link-local não é permitido na URL base.',
    };
  }

  if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(hostname)) {
    return {
      ok: false,
      message:
        'HTTP na URL base só é permitido para endereços locais (localhost, 127.0.0.1 ou [::1]). Para hosts remotos, use HTTPS.',
    };
  }

  return {
    ok: true,
    value: parsed.toString().replace(/\/+$/, ''),
  };
}
