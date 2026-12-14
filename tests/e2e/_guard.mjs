export async function isolatedApi() {
  const { API, SKH_E2E_MARKER: marker } = process.env;
  if (!/^http:\/\/127\.0\.0\.\d+:\d+\/api\/v1$/.test(API ?? '') || !/^[a-f0-9]{32}$/.test(marker ?? '')) {
    throw new Error('Run API suites with pnpm test:e2e against an isolated database.');
  }
  const response = await fetch(`${API}/public/pages/e2e-${marker}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok || (await response.json()).data?.bodyEn !== marker) {
    throw new Error('The API did not prove it is connected to this isolated E2E database.');
  }
  return API;
}
