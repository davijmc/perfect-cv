import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const previousDataDir = process.env.PERFECT_CV_DATA_DIR;
const TEST_DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'perfect-cv-api-base-url-'));
process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;

vi.mock('@/lib/ai/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/client')>();
  return {
    ...actual,
    testProviderConnection: vi.fn(),
  };
});

import { AppConfigSchema } from '@/lib/ai/schemas';
import { loadConfig, saveConfig } from '@/lib/storage/fs-storage';
import { testProviderConnection } from '@/lib/ai/client';
import { POST as postConfig } from '@/app/api/config/route';
import { POST as postTestConnection } from '@/app/api/config/test-connection/route';

async function seedOpenAIConfig(apiKey: string, baseUrl = '') {
  const base = AppConfigSchema.parse({});
  await saveConfig({
    ...base,
    activeProvider: 'openai',
    providers: {
      ...base.providers,
      openai: {
        ...base.providers.openai,
        apiKey,
        baseUrl,
      },
    },
  });
}

describe('Validação de baseUrl e proteção contra desvio de chave nas rotas de config', () => {
  beforeEach(async () => {
    process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;
    await fs.rm(path.join(TEST_DATA_DIR, 'config.json'), { force: true });
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (previousDataDir === undefined) {
      delete process.env.PERFECT_CV_DATA_DIR;
    } else {
      process.env.PERFECT_CV_DATA_DIR = previousDataDir;
    }
    await fs.rm(TEST_DATA_DIR, { recursive: true, force: true });
  });

  it('(a) POST /api/config com baseUrl http://evil.example/v1 retorna 400 e nada é gravado', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', '');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          openai: {
            baseUrl: 'http://evil.example/v1',
            apiKey: 'sk-NOVA-CHAVE-9999',
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(typeof body.message).toBe('string');

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('');
    expect(persisted.providers.openai.apiKey).toBe('sk-SEGREDO-OPENAI-1234');
  });

  it('(b) POST /api/config com baseUrl https válido + apiKey nova retorna 200 e normaliza barra final', async () => {
    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activeProvider: 'openai',
        providers: {
          openai: {
            baseUrl: 'https://api.openai.com/v1/',
            apiKey: 'sk-OPENAI-VALIDA-12345',
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.config.providers.openai.baseUrl).toBe('https://api.openai.com/v1');

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(persisted.providers.openai.apiKey).toBe('sk-OPENAI-VALIDA-12345');
  });

  it('(c) provedor com chave salva: mudar baseUrl sem apiKey retorna 400 e mantém disco inalterado', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', 'https://api.openai.com/v1');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          openai: {
            baseUrl: 'http://127.0.0.1:3999/v1',
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.message).toContain('informe a chave de API novamente');

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(persisted.providers.openai.apiKey).toBe('sk-SEGREDO-OPENAI-1234');
  });

  it('(c.2) provedor com chave salva: enviar o mesmo baseUrl (com barra final diferente) sem apiKey continua retornando 200', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', 'https://api.openai.com/v1');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          openai: {
            baseUrl: 'https://api.openai.com/v1/',
            model: 'gpt-4o-mini',
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(persisted.providers.openai.apiKey).toBe('sk-SEGREDO-OPENAI-1234');
    expect(persisted.providers.openai.model).toBe('gpt-4o-mini');
  });

  it('(c.3) provedor com chave salva: mudar baseUrl com clearApiKey: true retorna 200 e limpa a chave', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', 'https://api.openai.com/v1');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          openai: {
            baseUrl: 'https://outro.example/v1',
            clearApiKey: true,
          },
        },
      }),
    });

    const res = await postConfig(req);
    expect(res.status).toBe(200);

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('https://outro.example/v1');
    expect(persisted.providers.openai.apiKey).toBe('');
  });

  it('(d) mudar baseUrl com apiKey nova retorna 200 e atualiza baseUrl e apiKey', async () => {
    await seedOpenAIConfig('sk-SEGREDO-ANTIGO-1234', 'https://api.openai.com/v1');

    const req = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          openai: {
            baseUrl: 'https://proxy.meu-dominio.example/v1/',
            apiKey: 'sk-NOVA-CHAVE-PROXY-5678',
          },
        },
      }),
    });

    const res = await postConfig(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.config.providers.openai.baseUrl).toBe('https://proxy.meu-dominio.example/v1');

    const persisted = await loadConfig();
    expect(persisted.providers.openai.baseUrl).toBe('https://proxy.meu-dominio.example/v1');
    expect(persisted.providers.openai.apiKey).toBe('sk-NOVA-CHAVE-PROXY-5678');
  });

  it('(e) ollama sem chave muda baseUrl livremente para http://localhost:11434/v1 e outros loopback (200)', async () => {
    const req1 = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          ollama: {
            baseUrl: 'http://127.0.0.1:11434/v1',
          },
        },
      }),
    });

    const res1 = await postConfig(req1);
    expect(res1.status).toBe(200);

    const req2 = new Request('http://localhost/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providers: {
          ollama: {
            baseUrl: 'http://localhost:11434/v1',
          },
        },
      }),
    });

    const res2 = await postConfig(req2);
    const body2 = await res2.json();

    expect(res2.status).toBe(200);
    expect(body2.success).toBe(true);

    const persisted = await loadConfig();
    expect(persisted.providers.ollama.baseUrl).toBe('http://localhost:11434/v1');
  });

  it('(f) POST /api/config/test-connection com baseUrl inválido retorna 400 e NÃO chama testProviderConnection', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', '');

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: '',
        model: 'gpt-4o',
        baseUrl: 'http://evil.example/v1',
      }),
    });

    const res = await postTestConnection(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(testProviderConnection).not.toHaveBeenCalled();
  });

  it('(g) POST /api/config/test-connection com baseUrl diferente do salvo e sem apiKey NÃO usa a chave salva', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', '');
    vi.mocked(testProviderConnection).mockResolvedValueOnce({
      success: false,
      message: 'Chave de API da OpenAI não informada.',
    });

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: '',
        model: 'gpt-4o',
        baseUrl: 'http://127.0.0.1:3999/v1',
      }),
    });

    const res = await postTestConnection(req);
    expect(res.status).toBe(400);
    expect(testProviderConnection).toHaveBeenCalledTimes(1);
    expect(testProviderConnection).toHaveBeenCalledWith(
      'openai',
      '',
      'gpt-4o',
      'http://127.0.0.1:3999/v1'
    );
  });

  it('(h) POST /api/config/test-connection com baseUrl igual ao salvo e sem apiKey usa a chave salva', async () => {
    await seedOpenAIConfig('sk-SEGREDO-OPENAI-1234', 'https://api.openai.com/v1');
    vi.mocked(testProviderConnection).mockResolvedValueOnce({
      success: true,
      message: 'Conexão bem-sucedida!',
    });

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: '',
        model: 'gpt-4o',
        baseUrl: 'https://api.openai.com/v1/',
      }),
    });

    const res = await postTestConnection(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(testProviderConnection).toHaveBeenCalledTimes(1);
    expect(testProviderConnection).toHaveBeenCalledWith(
      'openai',
      'sk-SEGREDO-OPENAI-1234',
      'gpt-4o',
      'https://api.openai.com/v1'
    );
  });

  it('(h.2) POST /api/config/test-connection trata baseUrl vazio como padrão do provedor (ex.: groq)', async () => {
    const base = AppConfigSchema.parse({});
    await saveConfig({
      ...base,
      activeProvider: 'groq',
      providers: {
        ...base.providers,
        groq: {
          ...base.providers.groq,
          apiKey: 'gsk-SEGREDO-GROQ-1234',
          baseUrl: 'https://api.groq.com/openai/v1',
        },
      },
    });
    vi.mocked(testProviderConnection).mockResolvedValueOnce({
      success: true,
      message: 'Conexão bem-sucedida!',
    });

    const req = new Request('http://localhost/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'groq',
        apiKey: '',
        model: 'llama-3.3-70b-versatile',
        baseUrl: '',
      }),
    });

    const res = await postTestConnection(req);
    expect(res.status).toBe(200);
    expect(testProviderConnection).toHaveBeenCalledWith(
      'groq',
      'gsk-SEGREDO-GROQ-1234',
      'llama-3.3-70b-versatile',
      ''
    );
  });
});
