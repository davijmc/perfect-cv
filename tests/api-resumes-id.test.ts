import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const previousDataDir = process.env.PERFECT_CV_DATA_DIR;
const TEST_DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'perfect-cv-api-resumes-id-'));
process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;

import { GeneratedResumeSchema, type GeneratedResume } from '@/lib/ai/schemas';
import { getResume, saveResume } from '@/lib/storage/fs-storage';
import { GET, PUT, DELETE } from '@/app/api/resumes/[id]/route';

function makeResume(overrides: Partial<GeneratedResume> = {}): GeneratedResume {
  return GeneratedResumeSchema.parse({
    id: 'cv-test-001',
    createdAt: '2025-01-01T10:00:00.000Z',
    updatedAt: '2025-01-01T10:00:00.000Z',
    title: 'Currículo Engenheiro de Software',
    language: 'pt',
    assistantLevel: 'simple',
    mode: 'generic',
    depth: 'lean',
    templateId: 'modern-minimal',
    targetRole: 'Engenheiro de Software',
    content: {
      personalInfo: {
        fullName: 'Maria Silva',
        title: 'Engenheira de Software',
        email: 'maria@example.com',
        phone: '+55 11 99999-0000',
        location: 'São Paulo, SP',
      },
      summary: 'Desenvolvedora full-stack.',
      keyResults: [],
      experiences: [],
      education: [],
      skills: {
        technical: ['TypeScript'],
        toolsAndCloud: ['Docker'],
        softSkills: ['Comunicação'],
      },
      projects: [],
      certifications: [],
      languages: [],
    },
    unverifiedClaims: [],
    ...overrides,
  });
}

describe('API /api/resumes/[id]', () => {
  beforeEach(async () => {
    process.env.PERFECT_CV_DATA_DIR = TEST_DATA_DIR;
    await fs.rm(path.join(TEST_DATA_DIR, 'resumes'), { recursive: true, force: true });
  });

  afterAll(async () => {
    if (previousDataDir === undefined) {
      delete process.env.PERFECT_CV_DATA_DIR;
    } else {
      process.env.PERFECT_CV_DATA_DIR = previousDataDir;
    }
    await fs.rm(TEST_DATA_DIR, { recursive: true, force: true });
  });

  it('GET existente retorna 200 com { success: true, resume }', async () => {
    const seeded = makeResume({ id: 'cv-existing-1' });
    await saveResume(seeded);

    const req = new Request('http://localhost/api/resumes/cv-existing-1', { method: 'GET' });
    const res = await GET(req, { params: Promise.resolve({ id: 'cv-existing-1' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.resume).toEqual(seeded);
  });

  it('GET inexistente retorna 404 com { success: false }', async () => {
    const req = new Request('http://localhost/api/resumes/nao-existe', { method: 'GET' });
    const res = await GET(req, { params: Promise.resolve({ id: 'nao-existe' }) });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
  });

  it('PUT válido atualiza e persiste o currículo e atualiza updatedAt no servidor', async () => {
    const originalUpdatedAt = '2024-01-01T00:00:00.000Z';
    const seeded = makeResume({
      id: 'cv-update-1',
      title: 'Título Original',
      updatedAt: originalUpdatedAt,
    });
    await saveResume(seeded);

    const payload: GeneratedResume = {
      ...seeded,
      title: 'Título Atualizado',
      templateId: 'tech-charcoal',
      updatedAt: originalUpdatedAt,
    };

    const req = new Request('http://localhost/api/resumes/cv-update-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'cv-update-1' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.resume.id).toBe('cv-update-1');
    expect(body.resume.title).toBe('Título Atualizado');
    expect(body.resume.templateId).toBe('tech-charcoal');
    expect(body.resume.updatedAt).not.toBe(originalUpdatedAt);
    expect(new Date(body.resume.updatedAt).getTime()).toBeGreaterThan(
      new Date(originalUpdatedAt).getTime()
    );

    const persisted = await getResume('cv-update-1');
    expect(persisted).not.toBeNull();
    expect(persisted?.title).toBe('Título Atualizado');
    expect(persisted?.templateId).toBe('tech-charcoal');
    expect(persisted?.updatedAt).toBe(body.resume.updatedAt);
  });

  it('PUT com body.id diferente de params.id retorna 400', async () => {
    const seeded = makeResume({ id: 'cv-mismatch-1' });
    await saveResume(seeded);

    const payload = makeResume({ id: 'cv-outro-id', title: 'Tentativa Inválida' });
    const req = new Request('http://localhost/api/resumes/cv-mismatch-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'cv-mismatch-1' }) });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);

    const unchanged = await getResume('cv-mismatch-1');
    expect(unchanged?.title).toBe(seeded.title);
  });

  it('PUT com body inválido retorna 400', async () => {
    const seeded = makeResume({ id: 'cv-invalid-1' });
    await saveResume(seeded);

    const req = new Request('http://localhost/api/resumes/cv-invalid-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'cv-invalid-1', title: 12345, templateId: 'nao-existe' }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'cv-invalid-1' }) });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
  });

  it('PUT de id inexistente retorna 404', async () => {
    const payload = makeResume({ id: 'cv-missing-put' });
    const req = new Request('http://localhost/api/resumes/cv-missing-put', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'cv-missing-put' }) });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
    expect(await getResume('cv-missing-put')).toBeNull();
  });

  it('DELETE existente retorna 200 e GET subsequente retorna 404', async () => {
    const seeded = makeResume({ id: 'cv-delete-1' });
    await saveResume(seeded);

    const delReq = new Request('http://localhost/api/resumes/cv-delete-1', { method: 'DELETE' });
    const delRes = await DELETE(delReq, { params: Promise.resolve({ id: 'cv-delete-1' }) });
    const delBody = await delRes.json();

    expect(delRes.status).toBe(200);
    expect(delBody.success).toBe(true);

    const getReq = new Request('http://localhost/api/resumes/cv-delete-1', { method: 'GET' });
    const getRes = await GET(getReq, { params: Promise.resolve({ id: 'cv-delete-1' }) });
    const getBody = await getRes.json();

    expect(getRes.status).toBe(404);
    expect(getBody.success).toBe(false);
  });

  it('DELETE inexistente retorna 404', async () => {
    const delReq = new Request('http://localhost/api/resumes/cv-nao-existe', { method: 'DELETE' });
    const delRes = await DELETE(delReq, { params: Promise.resolve({ id: 'cv-nao-existe' }) });
    const delBody = await delRes.json();

    expect(delRes.status).toBe(404);
    expect(delBody.success).toBe(false);
  });
});
