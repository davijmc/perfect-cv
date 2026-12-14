import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { checkApiRequest } from '@/lib/security/request-guard';

export function proxy(request: NextRequest) {
  const result = checkApiRequest({
    method: request.method,
    url: request.url,
    headers: request.headers,
  });

  if (!result.ok) {
    return NextResponse.json(
      { success: false, message: result.message },
      { status: result.status }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
