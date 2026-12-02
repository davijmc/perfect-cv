import { NextResponse } from 'next/server';
import { fetchGeminiModelsDetailed } from '@/lib/ai/client';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { provider, apiKey } = body;

    if (provider === 'gemini') {
      const result = await fetchGeminiModelsDetailed(apiKey);
      return NextResponse.json({
        success: true,
        models: result.models,
        source: result.source,
        warning: result.error,
      });
    }

    return NextResponse.json({ success: true, models: [], source: 'fallback' });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erro ao listar modelos disponíveis.' },
      { status: 500 }
    );
  }
}
