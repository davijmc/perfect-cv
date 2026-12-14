import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { testProviderConnection } from '@/lib/ai/client';
import { AIProviderEnum } from '@/lib/ai/schemas';
import { loadConfig } from '@/lib/storage/fs-storage';

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const payload =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const validProvider = AIProviderEnum.parse(payload.provider);
    const model = typeof payload.model === 'string' ? payload.model : undefined;
    const baseUrl = typeof payload.baseUrl === 'string' ? payload.baseUrl : undefined;

    let effectiveApiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
    if (!effectiveApiKey) {
      const savedConfig = await loadConfig();
      effectiveApiKey = savedConfig.providers[validProvider]?.apiKey || '';
    }

    const result = await testProviderConnection(
      validProvider,
      effectiveApiKey,
      model,
      baseUrl
    );

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, message: 'Provedor de IA inválido.' },
        { status: 400 }
      );
    }

    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Erro ao validar conexão com o provedor.';
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
