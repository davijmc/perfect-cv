export type RequestGuardResult =
  | { ok: true }
  | { ok: false; status: number; message: string };

export type RequestGuardHeaders =
  | Pick<Headers, 'get'>
  | Record<string, string | undefined>;

export interface RequestGuardInput {
  method: string;
  url: string | URL;
  headers: RequestGuardHeaders;
}

const DEFAULT_ALLOWED_HOSTS = ['localhost', '127.0.0.1', '[::1]'] as const;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CONTENT_TYPE_REQUIRED_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const MULTIPART_UPLOAD_PATHS = new Set(['/api/profile/upload', '/api/profile/photo']);

function getHeader(headers: RequestGuardHeaders, name: string): string | null {
  if ('get' in headers && typeof headers.get === 'function') {
    return headers.get(name);
  }

  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value ?? null;
    }
  }
  return null;
}

function getAllowedHosts(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_HOSTS);
  const extra = process.env.PERFECT_CV_ALLOWED_HOSTS;
  if (!extra) return allowed;

  for (const rawEntry of extra.split(',')) {
    const normalized = rawEntry.trim().toLowerCase();
    if (!normalized) continue;

    if (!normalized.startsWith('[') && normalized.split(':').length > 2) {
      allowed.add(`[${normalized}]`);
    } else {
      allowed.add(normalized);
    }
  }

  return allowed;
}

function parseHostHeader(rawHost: string): { hostname: string; port: string } | null {
  const trimmed = rawHost.trim();
  if (!trimmed || /[\s/\\?#@]/.test(trimmed)) {
    return null;
  }

  const ipv6Match = /^(\[[0-9a-fA-F:]+\])(?::(\d+))?$/.exec(trimmed);
  const hostMatch = ipv6Match ?? /^([^:]+)(?::(\d+))?$/.exec(trimmed);
  if (!hostMatch) {
    return null;
  }

  const hostname = hostMatch[1].toLowerCase();
  const port = hostMatch[2] ?? '';

  try {
    const parsed = new URL(`http://${trimmed}`);
    if (
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    if (parsed.hostname.toLowerCase() !== hostname) {
      return null;
    }
  } catch {
    return null;
  }

  return { hostname, port };
}

function parseOriginHeader(
  rawOrigin: string
): { hostname: string; port: string; protocol: 'http:' | 'https:' } | null {
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed.endsWith('/')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }

    return {
      hostname: parsed.hostname.toLowerCase(),
      port: parsed.port,
      protocol: parsed.protocol,
    };
  } catch {
    return null;
  }
}

function extractPathname(url: string | URL): string {
  let pathname: string;
  if (url instanceof URL) {
    pathname = url.pathname;
  } else {
    try {
      pathname = new URL(url, 'http://localhost').pathname;
    } catch {
      pathname = url.split('?')[0] ?? '/';
    }
  }

  if (pathname.length > 1) {
    return pathname.replace(/\/+$/, '');
  }
  return pathname;
}

export function checkApiRequest({ method, url, headers }: RequestGuardInput): RequestGuardResult {
  const allowedHosts = getAllowedHosts();

  // 1. Validação do cabeçalho Host (proteção contra DNS rebinding e acesso via IP da rede)
  const rawHost = getHeader(headers, 'host');
  if (!rawHost) {
    return {
      ok: false,
      status: 403,
      message: 'Cabeçalho Host ausente ou inválido.',
    };
  }

  const parsedHost = parseHostHeader(rawHost);
  if (!parsedHost || !allowedHosts.has(parsedHost.hostname)) {
    return {
      ok: false,
      status: 403,
      message: 'Host não permitido para acesso à API local.',
    };
  }

  const normalizedMethod = method.toUpperCase();

  // 2. Validação de Origin / Sec-Fetch-Site em métodos que alteram dados
  if (MUTATING_METHODS.has(normalizedMethod)) {
    const rawOrigin = getHeader(headers, 'origin');
    if (rawOrigin !== null) {
      const parsedOrigin = parseOriginHeader(rawOrigin);
      if (!parsedOrigin || !allowedHosts.has(parsedOrigin.hostname)) {
        return {
          ok: false,
          status: 403,
          message: 'Origem (Origin) não permitida para esta requisição.',
        };
      }

      const defaultPort = parsedOrigin.protocol === 'https:' ? '443' : '80';
      const originPort = parsedOrigin.port || defaultPort;
      const hostPort = parsedHost.port || defaultPort;

      if (parsedOrigin.hostname !== parsedHost.hostname || originPort !== hostPort) {
        return {
          ok: false,
          status: 403,
          message: 'Cabeçalho Origin não coincide com o Host da requisição.',
        };
      }
    } else {
      const secFetchSite = getHeader(headers, 'sec-fetch-site')?.trim().toLowerCase();
      if (secFetchSite === 'cross-site') {
        return {
          ok: false,
          status: 403,
          message: 'Requisições cross-site não são permitidas na API local.',
        };
      }
    }
  }

  // 3. Validação de Content-Type em POST/PUT/PATCH
  if (CONTENT_TYPE_REQUIRED_METHODS.has(normalizedMethod)) {
    const rawContentType = getHeader(headers, 'content-type') ?? '';
    const mediaType = rawContentType.split(';')[0].trim().toLowerCase();
    const pathname = extractPathname(url);

    if (MULTIPART_UPLOAD_PATHS.has(pathname)) {
      if (mediaType !== 'multipart/form-data') {
        return {
          ok: false,
          status: 415,
          message: 'Tipo de conteúdo não suportado. Envie multipart/form-data para rotas de upload.',
        };
      }
    } else if (mediaType !== 'application/json') {
      return {
        ok: false,
        status: 415,
        message: 'Tipo de conteúdo não suportado. Use Content-Type: application/json.',
      };
    }
  }

  return { ok: true };
}
