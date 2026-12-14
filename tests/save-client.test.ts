import { describe, it, expect, vi } from 'vitest';
import { GeneratedResumeSchema, type GeneratedResume } from '@/lib/ai/schemas';
import { saveResumeRequest } from '@/lib/resumes/save-client';

function makeResume(): GeneratedResume {
  return GeneratedResumeSchema.parse({
    id: 'cv-save-client-1',
    createdAt: '2025-01-01T10:00:00.000Z',
    updatedAt: '2025-01-01T10:00:00.000Z',
    title: 'Currículo Teste',
    content: {
      personalInfo: {
        fullName: 'João Souza',
        title: 'Dev',
        email: 'joao@example.com',
        phone: '11999999999',
        location: 'São Paulo',
      },
      summary: 'Resumo',
    },
  });
}

describe('saveResumeRequest', () => {
  it('retorna { ok: true } quando a API responde 200 com success: true', async () => {
    const resume = makeResume();
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, resume }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;

    const result = await saveResumeRequest(resume, fetchMock);

    expect(result).toEqual({ ok: true, resume });
    expect(fetchMock).toHaveBeenCalledWith('/api/resumes/cv-save-client-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resume),
    });
  });

  it('retorna { ok: false, message } quando a API responde 404 com corpo HTML', async () => {
    const resume = makeResume();
    const fetchMock = vi.fn(async () =>
      new Response('<!DOCTYPE html><html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      })
    ) as unknown as typeof fetch;

    const result = await saveResumeRequest(resume, fetchMock);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('404');
    }
  });

  it('retorna { ok: false, message } quando a API responde success: false', async () => {
    const resume = makeResume();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ success: false, message: 'Não foi possível atualizar o currículo.' }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    ) as unknown as typeof fetch;

    const result = await saveResumeRequest(resume, fetchMock);

    expect(result).toEqual({
      ok: false,
      message: 'Não foi possível atualizar o currículo.',
    });
  });

  it('retorna { ok: false, message } quando ocorre erro de rede', async () => {
    const resume = makeResume();
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    const result = await saveResumeRequest(resume, fetchMock);

    expect(result).toEqual({
      ok: false,
      message: 'Failed to fetch',
    });
  });
});
