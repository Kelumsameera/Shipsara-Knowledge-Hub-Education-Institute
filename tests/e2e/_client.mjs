// Preloaded into each suite. The runner gives every suite its own loopback address so one suite cannot use up another's
// request limit, but Windows still reports 127.0.0.1 as the sender. The address is therefore signed the way the website does.
import { createRequire } from 'node:module';
const { CLIENT_IP_HEADER, signClientIp } = createRequire(import.meta.url)('../../packages/config/dist/clientIp');
const api = new URL(process.env.API);
const send = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (input instanceof Request || new URL(String(input)).host !== api.host) return send(input, init);
  const headers = new Headers(init?.headers);
  if (!headers.has(CLIENT_IP_HEADER)) headers.set(CLIENT_IP_HEADER, signClientIp(process.env.EMAIL_RELAY_SECRET, api.hostname));
  return send(input, { ...init, headers });
};
