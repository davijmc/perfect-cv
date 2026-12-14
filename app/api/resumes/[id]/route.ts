import { NextResponse } from 'next/server';
import { getResume, saveResume, deleteResume } from '@/lib/storage/fs-storage';
import { GeneratedResumeSchema } from '@/lib/ai/schemas';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const resume = await getResume(id);

    if (!resume || resume.id !== id) {
      return NextResponse.json(
        { success: false, message: 'Currículo não encontrado.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, resume });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erro ao buscar currículo.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();

    const parsed = GeneratedResumeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues.map((i) => i.message).join('; ') || 'Dados do currículo inválidos.',
        },
        { status: 400 }
      );
    }

    if (parsed.data.id !== id) {
      return NextResponse.json(
        { success: false, message: 'O ID do corpo não corresponde ao ID da rota.' },
        { status: 400 }
      );
    }

    const existing = await getResume(id);
    if (!existing || existing.id !== id) {
      return NextResponse.json(
        { success: false, message: 'Currículo não encontrado.' },
        { status: 404 }
      );
    }

    const updated = {
      ...parsed.data,
      id,
      updatedAt: new Date().toISOString(),
    };

    await saveResume(updated);

    return NextResponse.json({
      success: true,
      message: 'Currículo atualizado com sucesso!',
      resume: updated,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erro ao atualizar currículo.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const existing = await getResume(id);

    if (!existing || existing.id !== id) {
      return NextResponse.json(
        { success: false, message: 'Currículo não encontrado para exclusão.' },
        { status: 404 }
      );
    }

    const deleted = await deleteResume(id);

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: 'Currículo não encontrado para exclusão.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Currículo excluído com sucesso!',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erro ao excluir currículo.' },
      { status: 500 }
    );
  }
}
