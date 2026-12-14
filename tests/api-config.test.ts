import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const previousDataDir = process.env.PERFECT_CV_DATA_DIR;
const TEST_DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'perfect-cv-api-config-'));
process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;

vi.mock('@/lib/ai/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/client')>();
  return {
    ...actual,
    testProviderConnection: vi.fn(),
    fetchGeminiModelsDetailed: vi.fn((...args: Parameters<typeof actual.fetchGeminiModelsDetailed>) =>
      actual.fetchGeminiModelsDetailed(...args)
    ),
  };
});

import { AppConfigSchema } from '@/lib/ai/schemas';
import { loadConfig, saveConfig } from '@/lib/storage/fs-storage';
import { testProviderConnection, fetchGeminiModelsDetailed } from '@/lib/ai/client';
import { GET as getConfig, POST as postConfig } from '@/app/api/config/route';
import { POST as postModels } from '@/app/api/config/models/route';
import { POST as postTestConnection } from '@/app/api/config/test-connection/route';

async function seedGeminiKey(apiKey: string, model = 'gemini-3.8-flash') {
  const base = AppConfigSchema.parse({});
  await saveConfig({
    ...base,
    activeProvider: 'gemini',
    providers: {
      ...base.providers,
      gemini: {
        ...base.providers.gemini,
        apiKey,
        model,
      },
    },
  });
}

describe('API /api/config, /api/config/models e /api/config/test-connection', () => {
  beforeEach(async () => {
    process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;
    await fs.rm(path.join(TEST_DATA_DIR, 'config.json'), { force: true });
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    if (previousDataDir === undefined) {
      delete process.env.PERFECT_CV_DATA_DIR;
    } else {
      process.env.PERFECT_CV_DATA_DIR = previousDataDir;
    }
    await fs.rm(TEST_DATA_DIR, { recursive: true, force: true });
  });

  it('(a) GET com chave salva não vaza o segredo e retorna hasApiKey: true', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const res = await getConfig();
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(raw).not.toContain('SEGREDO');
    expect(body.config.providers.gemini.hasApiKey).toBe(true);
    expect(body.config.providers.gemini.maskedKey).toBe('sk-S…6789');
    expect(body.config.providers.gemini.apiKey).toBeUndefined();
  });

  it('(b) POST parcial preserva a chave em disco e retorna resposta sem segredo', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          gemini: { model: 'x' },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(raw).not.toContain('SEGREDO');
    expect(body.config.providers.gemini.model).toBe('x');
    expect(body.config.providers.gemini.hasApiKey).toBe(true);
    expect(body.config.providers.gemini.apiKey).toBeUndefined();

    const persisted = await loadConfig();
    expect(persisted.providers.gemini.apiKey).toBe('sk-SEGREDO-123456789');
    expect(persisted.providers.gemini.model).toBe('x');
  });

  it('(c) POST com chave nova substitui a chave salva sem devolvê-la em texto puro', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          gemini: { apiKey: 'AIzaNovaChave-99998888' },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(raw).not.toContain('NovaChave');
    expect(body.config.providers.gemini.hasApiKey).toBe(true);
    expect(body.config.providers.gemini.maskedKey).toBe('AIza…8888');

    const persisted = await loadConfig();
    expect(persisted.providers.gemini.apiKey).toBe('AIzaNovaChave-99998888');
  });

  it('(d) POST com clearApiKey: true apaga a chave salva em disco', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          gemini: { clearApiKey: true },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.config.providers.gemini.hasApiKey).toBe(false);
    expect(body.config.providers.gemini.maskedKey).toBe('');

    const persisted = await loadConfig();
    expect(persisted.providers.gemini.apiKey).toBe('');
  });

  it('(e) stat do config.json tem modo 0o600 em Linux (mesmo se arquivo existia com permissão aberta)', async () => {
    const configPath = path.join(TEST_DATA_DIR, 'config.json');
    await fs.writeFile(configPath, '{}', { mode: 0o644 });
    await fs.chmod(configPath, 0o644);

    await seedGeminiKey('sk-SEGREDO-123456789');

    const stats = await fs.stat(configPath);
    if (process.platform === 'linux') {
      expect(stats.mode & 0o777).toBe(0o600);
    }
  });

  it('(f) POST /api/config/test-connection sem apiKey usa a chave salva em disco', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');
    vi.mocked(testProviderConnection).mockResolvedValueOnce({
      success: true,
      message: 'Conexão bem-sucedida!',
    });

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'gemini',
        apiKey: '',
        model: 'gemini-2.5-flash',
      }),
    });

    const res = await postTestConnection(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(testProviderConnection).toHaveBeenCalledTimes(1);
    expect(testProviderConnection).toHaveBeenCalledWith(
      'gemini',
      'sk-SEGREDO-123456789',
      'gemini-2.5-flash',
      undefined
    );
  });

  it('(f.2) POST /api/config/test-connection com provider inexistente retorna 400 e não chama testProviderConnection', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'nao-existe',
        apiKey: '',
      }),
    });

    const res = await postTestConnection(req);
    expect(res.status).toBe(400);
    expect(testProviderConnection).not.toHaveBeenCalled();
  });

  it('(g) fetchGeminiModelsDetailed e /api/config/models usam header x-goog-api-key sem key= na URL', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        models: [
          {
            name: 'models/gemini-2.5-flash',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    // 1. Chamada direta a fetchGeminiModelsDetailed
    const directResult = await fetchGeminiModelsDetailed('AIzaDirectHeaderKey1234');
    expect(directResult.source).toBe('api');
    expect(directResult.models).toContain('gemini-2.5-flash');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [directUrl, directInit] = mockFetch.mock.calls[0] as [string, RequestInit | undefined];
    expect(directUrl).not.toContain('key=');
    expect(directUrl).not.toContain('AIzaDirectHeaderKey1234');
    expect(new Headers(directInit?.headers).get('x-goog-api-key')).toBe('AIzaDirectHeaderKey1234');

    // 2. Chamada via POST /api/config/models sem apiKey usa a chave salva no header
    mockFetch.mockClear();
    const req = new Request('http://localhost/api/config/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', apiKey: '' }),
    });

    const res = await postModels(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.source).toBe('api');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [routeUrl, routeInit] = mockFetch.mock.calls[0] as [string, RequestInit | undefined];
    expect(routeUrl).not.toContain('key=');
    expect(routeUrl).not.toContain('SEGREDO');
    expect(new Headers(routeInit?.headers).get('x-goog-api-key')).toBe('sk-SEGREDO-123456789');
  });

  it('POST /api/config retorna 400 sem vazar valores de chave em erro de validação Zod', async () => {
    await seedGeminiKey('sk-SEGREDO-123456789');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          gemini: {
            apiKey: 'sk-SUPER-SEGREDO-NOVO-12345',
            model: 12345,
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(raw).not.toContain('SEGREDO');
  });
});
