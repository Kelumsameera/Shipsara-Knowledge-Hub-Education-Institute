const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@skh/i18n', '@skh/validation', '@skh/config'],
  // Same-origin API: browser calls /api/v1/*, so HttpOnly auth cookies work without CORS.
  async rewrites() { return [{ source: '/api/v1/:path*', destination: `${API}/api/v1/:path*` }]; },
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
    ] }];
  },
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Dev proxy only: production nginx sends /api straight to the API. Allows lesson video uploads.
  experimental: { middlewareClientMaxBodySize: '2gb' },
};
