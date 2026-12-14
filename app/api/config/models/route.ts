import { NextResponse } from 'next/server';
import { fetchGeminiModelsDetailed } from '@/lib/ai/client';
import { AIProviderEnum } from '@/lib/ai/schemas';
import { loadConfig } from '@/lib/storage/fs-storage';

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const payload =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const parsedProvider = AIProviderEnum.safeParse(payload.provider);
    if (!parsedProvider.success) {
      return NextResponse.json({ success: true, models: [], source: 'fallback' });
    }

    const validProvider = parsedProvider.data;
    if (validProvider === 'gemini') {
      let effectiveApiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
      if (!effectiveApiKey) {
        const savedConfig = await loadConfig();
        effectiveApiKey = savedConfig.providers[validProvider]?.apiKey || '';
      }

      const result = await fetchGeminiModelsDetailed(effectiveApiKey);
      return NextResponse.json({
        success: true,
        models: result.models,
        source: result.source,
        warning: result.error,
      });
    }

    return NextResponse.json({ success: true, models: [], source: 'fallback' });
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Erro ao listar modelos disponíveis.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
