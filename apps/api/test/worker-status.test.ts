import { expect, it } from 'vitest';
import { workerStatus } from '../src/modules/health/worker-status';

it('requires a recent, valid worker heartbeat and tolerates one interval of clock skew', () => {
  const now = Date.now();
  expect(workerStatus(null, now)).toBe('NEVER_STARTED');
  for (const heartbeatAt of [undefined, 'invalid', new Date(now + 30001).toISOString(), new Date(now - 120001).toISOString()]) {
    expect(workerStatus({ heartbeatAt }, now)).toBe('STALE');
  }
  for (const age of [-30000, 0, 120000]) {
    expect(workerStatus({ heartbeatAt: new Date(now - age).toISOString() }, now)).toBe('RUNNING');
  }
});
