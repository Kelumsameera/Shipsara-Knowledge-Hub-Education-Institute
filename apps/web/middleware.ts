import { NextResponse, type NextRequest } from 'next/server';
import { CLIENT_IP_HEADER, signClientIp } from '@skh/config/src/clientIp';

/**
 * Tells the API which visitor a public request came from (see @skh/config clientIp), so limits on login,
 * registration and the contact form count per visitor. Only small, mostly signed-out requests pass here:
 * uploads and everything else go straight through the rewrite. Vercel overwrites `x-forwarded-for` itself.
 */
export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete(CLIENT_IP_HEADER);
  const signed = signClientIp(process.env.EMAIL_RELAY_SECRET, req.headers.get('x-forwarded-for')?.split(',')[0]);
  if (signed) headers.set(CLIENT_IP_HEADER, signed);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  runtime: 'nodejs',
  matcher: ['/api/v1/auth/((?!profile/photo).*)', '/api/v1/public/:path*', '/api/v1/students/apply'],
};
