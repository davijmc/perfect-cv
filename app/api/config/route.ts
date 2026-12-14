import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { loadConfig, saveConfig } from '@/lib/storage/fs-storage';
import { AppConfigSchema } from '@/lib/ai/schemas';
import { mergeConfigUpdate, toPublicConfig } from '@/lib/ai/config-public';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatSafeValidationError(error: ZodError): string {
  const fields = error.issues
    .map((issue) => (issue.path.length > 0 ? issue.path.join('.') : 'config'))
    .filter((field, index, arr) => arr.indexOf(field) === index);

  if (fields.length === 0) {
    return 'Configuração inválida.';
  }
  return `Configuração inválida nos campos: ${fields.join(', ')}.`;
}

export async function GET() {
  try {
    const config = await loadConfig();
    return NextResponse.json({ success: true, config: toPublicConfig(config) });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Erro ao carregar configurações.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { success: false, message: 'Payload de configuração inválido.' },
        { status: 400 }
      );
    }

    if (body.providers !== undefined && !isPlainObject(body.providers)) {
      return NextResponse.json(
        { success: false, message: 'Configuração inválida no campo: providers.' },
        { status: 400 }
      );
    }

    const currentConfig = await loadConfig();
    const merged = mergeConfigUpdate(currentConfig, body);
    const valid = AppConfigSchema.parse(merged);
    await saveConfig(valid);

    return NextResponse.json({
      success: true,
      message: 'Configurações salvas localmente com sucesso!',
      config: toPublicConfig(valid),
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, message: formatSafeValidationError(error) },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: 'Erro ao salvar configurações.' },
      { status: 400 }
    );
  }
}
