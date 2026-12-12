import { describe, expect, it } from 'vitest';
import { publicSiteUrl } from '@skh/config/dist/siteUrl';

describe('publicSiteUrl', () => {
  it('never returns localhost on a deployed host', () => {
    expect(publicSiteUrl({ RENDER: 'true', WEB_ORIGIN: 'http://localhost:3000' })).toBe('https://sipsara.com');
    expect(publicSiteUrl({ NODE_ENV: 'production', PUBLIC_WEB_URL: 'http://127.0.0.1:3000' })).toBe('https://sipsara.com');
    expect(publicSiteUrl({ RENDER: 'true' })).toBe('https://sipsara.com');
  });
  it('uses the configured public address, skipping local entries', () => {
    expect(publicSiteUrl({ RENDER: 'true', WEB_ORIGIN: 'http://localhost:3000, https://www.example.org/' })).toBe('https://www.example.org');
  });
  it('keeps localhost for local development', () => {
    expect(publicSiteUrl({})).toBe('http://localhost:3000');
    expect(publicSiteUrl({ WEB_ORIGIN: 'http://localhost:3100' })).toBe('http://localhost:3100');
  });
});
