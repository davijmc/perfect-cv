import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { checkApiRequest } from '@/lib/security/request-guard';

describe('checkApiRequest', () => {
  const originalAllowedHosts = process.env.PERFECT_CV_ALLOWED_HOSTS;

  beforeEach(() => {
    delete process.env.PERFECT_CV_ALLOWED_HOSTS;
  });

  afterEach(() => {
    if (originalAllowedHosts === undefined) {
      delete process.env.PERFECT_CV_ALLOWED_HOSTS;
    } else {
      process.env.PERFECT_CV_ALLOWED_HOSTS = originalAllowedHosts;
    }
  });

  describe('validação de Host', () => {
    it('aceita localhost, 127.0.0.1 e [::1] com porta', () => {
      for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) {
        const result = checkApiRequest({
          method: 'GET',
          url: `http://${host}/api/config`,
          headers: new Headers({ host }),
        });
        expect(result).toEqual({ ok: true });
      }
    });

    it('aceita localhost, 127.0.0.1 e [::1] sem porta', () => {
      for (const host of ['localhost', '127.0.0.1', '[::1]']) {
        const result = checkApiRequest({
          method: 'GET',
          url: `http://${host}/api/config`,
          headers: new Headers({ host }),
        });
        expect(result).toEqual({ ok: true });
      }
    });

    it('bloqueia requisição sem cabeçalho Host com 403', () => {
      const result = checkApiRequest({
        method: 'GET',
        url: 'http://localhost:3000/api/config',
        headers: new Headers(),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
        expect(result.message.length).toBeGreaterThan(0);
      }
    });

    it('bloqueia acesso por IP de rede (172.30.0.2) com 403', () => {
      const result = checkApiRequest({
        method: 'GET',
        url: 'http://172.30.0.2:3000/api/config',
        headers: new Headers({ host: '172.30.0.2:3000' }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('bloqueia host externo (evil.example) com 403', () => {
      const result = checkApiRequest({
        method: 'GET',
        url: 'http://evil.example/api/config',
        headers: new Headers({ host: 'evil.example' }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('libera hosts extras configurados em PERFECT_CV_ALLOWED_HOSTS', () => {
      process.env.PERFECT_CV_ALLOWED_HOSTS = 'cv.local, 192.168.1.50';

      const allowedDomain = checkApiRequest({
        method: 'POST',
        url: 'http://cv.local:3000/api/config',
        headers: new Headers({
          host: 'cv.local:3000',
          origin: 'http://cv.local:3000',
          'content-type': 'application/json',
        }),
      });
      expect(allowedDomain).toEqual({ ok: true });

      const allowedIp = checkApiRequest({
        method: 'GET',
        url: 'http://192.168.1.50:3000/api/config',
        headers: new Headers({ host: '192.168.1.50:3000' }),
      });
      expect(allowedIp).toEqual({ ok: true });

      const blockedOther = checkApiRequest({
        method: 'GET',
        url: 'http://evil.example:3000/api/config',
        headers: new Headers({ host: 'evil.example:3000' }),
      });
      expect(blockedOther.ok).toBe(false);
      if (!blockedOther.ok) {
        expect(blockedOther.status).toBe(403);
      }
    });
  });

  describe('validação de Origin e Sec-Fetch-Site em métodos que alteram dados', () => {
    it('bloqueia POST com Origin http://evil.example com 403', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://evil.example',
          'content-type': 'application/json',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('aceita POST com Origin igual ao Host (incluindo porta)', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        }),
      });
      expect(result).toEqual({ ok: true });
    });

    it('bloqueia POST quando Origin é localhost mas com porta diferente do Host com 403', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:4000',
          'content-type': 'application/json',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('bloqueia POST quando Origin e Host são ambos permitidos mas diferentes entre si', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://127.0.0.1:3000',
          'content-type': 'application/json',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('bloqueia POST sem Origin mas com Sec-Fetch-Site: cross-site com 403', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          'sec-fetch-site': 'cross-site',
          'content-type': 'application/json',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(403);
      }
    });

    it('aceita POST sem Origin e sem Sec-Fetch-Site (ex: curl/testes)', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          'content-type': 'application/json',
        }),
      });
      expect(result).toEqual({ ok: true });
    });

    it('aceita GET sem Origin', () => {
      const result = checkApiRequest({
        method: 'GET',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
        }),
      });
      expect(result).toEqual({ ok: true });
    });
  });

  describe('validação de Content-Type', () => {
    it('bloqueia POST com Content-Type text/plain com 415', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'content-type': 'text/plain',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(415);
      }
    });

    it('aceita POST com Content-Type application/json; charset=utf-8', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'content-type': 'application/json; charset=utf-8',
        }),
      });
      expect(result).toEqual({ ok: true });
    });

    it('aceita multipart/form-data em /api/profile/upload e /api/profile/photo', () => {
      for (const path of ['/api/profile/upload', '/api/profile/photo']) {
        const result = checkApiRequest({
          method: 'POST',
          url: `http://localhost:3000${path}`,
          headers: new Headers({
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
            'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
          }),
        });
        expect(result).toEqual({ ok: true });
      }
    });

    it('bloqueia multipart/form-data em /api/config com 415', () => {
      const result = checkApiRequest({
        method: 'POST',
        url: 'http://localhost:3000/api/config',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary123',
        }),
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(415);
      }
    });

    it('aceita DELETE sem Content-Type', () => {
      const result = checkApiRequest({
        method: 'DELETE',
        url: 'http://localhost:3000/api/resumes/cv-123',
        headers: new Headers({
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
        }),
      });
      expect(result).toEqual({ ok: true });
    });
  });
});
