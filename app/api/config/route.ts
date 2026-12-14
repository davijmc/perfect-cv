import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { loadConfig, saveConfig } from '@/lib/storage/fs-storage';
import { AIProviderEnum, AppConfigSchema } from '@/lib/ai/schemas';
import { maskApiKey, mergeConfigUpdate, toPublicConfig } from '@/lib/ai/config-public';
import {
  BASE_URL_REENTER_KEY_MESSAGE,
  resolveEffectiveBaseUrl,
  validateBaseUrl,
} from '@/lib/ai/base-url';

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

    const rawProviders = isPlainObject(body.providers) ? body.providers : undefined;
    for (const provider of AIProviderEnum.options) {
      const existingProvider = currentConfig.providers[provider];
      const nextProvider = valid.providers[provider];
      const hasPatch =
        rawProviders !== undefined &&
        Object.prototype.hasOwnProperty.call(rawProviders, provider);
      const rawPatch =
        hasPatch && isPlainObject(rawProviders[provider]) ? rawProviders[provider] : undefined;

      const baseUrlWasSent = rawPatch !== undefined && rawPatch.baseUrl !== undefined;
      const baseUrlRawChanged = nextProvider.baseUrl !== existingProvider.baseUrl;

      if (baseUrlWasSent || baseUrlRawChanged) {
        const validation = validateBaseUrl(nextProvider.baseUrl);
        if (!validation.ok) {
          return NextResponse.json(
            { success: false, message: validation.message },
            { status: 400 }
          );
        }
        nextProvider.baseUrl = validation.value;
      }

      const previousEffectiveUrl = resolveEffectiveBaseUrl(provider, existingProvider.baseUrl);
      const nextEffectiveUrl = resolveEffectiveBaseUrl(provider, nextProvider.baseUrl);
      const baseUrlChanged = nextEffectiveUrl !== previousEffectiveUrl;

      if (baseUrlChanged && existingProvider.apiKey.trim().length > 0) {
        const isClearingApiKey = rawPatch?.clearApiKey === true;
        const currentMasked = maskApiKey(existingProvider.apiKey);
        const trimmedPatchKey =
          typeof rawPatch?.apiKey === 'string' ? rawPatch.apiKey.trim() : '';
        const hasTypedApiKey =
          trimmedPatchKey.length > 0 &&
          !(currentMasked.length > 0 && trimmedPatchKey === currentMasked);

        if (!isClearingApiKey && !hasTypedApiKey) {
          return NextResponse.json(
            { success: false, message: BASE_URL_REENTER_KEY_MESSAGE },
            { status: 400 }
          );
        }
      }
    }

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
