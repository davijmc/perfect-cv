import type { GeneratedResume } from '@/lib/ai/schemas';

export type SaveResumeResult =
  | { ok: true; resume?: GeneratedResume }
  | { ok: false; message: string };

export async function saveResumeRequest(
  resume: GeneratedResume,
  fetchImpl: typeof fetch = fetch
): Promise<SaveResumeResult> {
  try {
    const res = await fetchImpl(`/api/resumes/${encodeURIComponent(resume.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resume),
    });

    let data: { success?: boolean; message?: string; resume?: GeneratedResume } | null = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      return {
        ok: false,
        message: data?.message || `Erro ao salvar currículo (HTTP ${res.status}).`,
      };
    }

    if (!data || data.success !== true) {
      return {
        ok: false,
        message: data?.message || 'Não foi possível salvar as alterações do currículo.',
      };
    }

    return { ok: true, resume: data.resume };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Falha de conexão ao salvar o currículo.';
    return {
      ok: false,
      message,
    };
  }
}
