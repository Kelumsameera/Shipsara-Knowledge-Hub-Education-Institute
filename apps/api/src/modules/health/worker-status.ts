/** Workers report every 30 seconds. A malformed heartbeat cannot establish liveness. */
export function workerStatus(heartbeat: { heartbeatAt?: unknown } | null, now = Date.now()) {
  if (!heartbeat) return 'NEVER_STARTED';
  const at = typeof heartbeat.heartbeatAt === 'string' ? Date.parse(heartbeat.heartbeatAt) : NaN;
  const age = now - at;
  return age >= -30_000 && age <= 120_000 ? 'RUNNING' : 'STALE';
}
