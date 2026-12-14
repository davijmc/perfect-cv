import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy, config } from '../proxy';

describe('proxy.ts (Next.js 16)', () => {
  it('configura matcher para /api/:path*', () => {
    expect(config.matcher).toBe('/api/:path*');
  });

  it('bloqueia POST cross-site com text/plain em /api/config retornando 403 JSON', async () => {
    const req = new NextRequest('http://localhost:3000/api/config', {
      method: 'POST',
      headers: {
        origin: 'http://evil.example',
        'content-type': 'text/plain',
        host: 'localhost:3000',
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(403);

    const body = await res.json();
    expect(body).toEqual({
      success: false,
      message: expect.any(String),
    });
    expect(body.message.length).toBeGreaterThan(0);
  });

  it('bloqueia POST same-origin com Content-Type inválido retornando 415 JSON', async () => {
    const req = new NextRequest('http://localhost:3000/api/config', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'text/plain',
        host: 'localhost:3000',
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(415);

    const body = await res.json();
    expect(body.success).toBe(false);
    expect(typeof body.message).toBe('string');
  });

  it('permite POST legítimo same-origin com application/json retornando NextResponse.next()', () => {
    const req = new NextRequest('http://localhost:3000/api/config', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
        host: 'localhost:3000',
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('permite GET legítimo em localhost retornando NextResponse.next()', () => {
    const req = new NextRequest('http://localhost:3000/api/config', {
      method: 'GET',
      headers: {
        host: 'localhost:3000',
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});
