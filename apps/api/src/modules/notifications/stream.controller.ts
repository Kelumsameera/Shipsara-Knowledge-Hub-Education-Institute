import { Controller, Get, OnModuleDestroy, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Auth, AuthContext, Errors, PrismaService } from '../../common/core';

const TICK_MS = 4_000;
const HEARTBEAT_MS = 25_000;
const MAX_PER_USER = 5;

type Conn = { res: Response; userId: string; sig: string; closeAt: number };

/**
 * Server-Sent Events for the notification bell. One shared poller per API instance queries only the users that
 * are connected and writes each user's state to that user's own connections — the registry is keyed by the
 * authenticated user id, so one user's events can never reach another. Works across instances because the
 * database is the source of truth; clients fall back to polling if the stream is unavailable.
 */
@ApiTags('notifications')
@Controller('notifications')
export class NotificationStreamController implements OnModuleDestroy {
  private conns = new Map<string, Set<Conn>>();
  private timer: NodeJS.Timeout | null = null;
  private beat: NodeJS.Timeout | null = null;
  constructor(private db: PrismaService) {}

  @Get('stream')
  open(@Auth() a: AuthContext & { exp?: number }, @Req() req: Request, @Res() res: Response) {
    const mine = this.conns.get(a.userId) ?? new Set<Conn>();
    if (mine.size >= MAX_PER_USER) throw Errors.forbidden('TOO_MANY_STREAMS');
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 5000\n\n');
    // The stream ends when the access token expires; the client refreshes and reconnects.
    const conn: Conn = { res, userId: a.userId, sig: '', closeAt: (a.exp ?? Math.floor(Date.now() / 1000) + 900) * 1000 };
    mine.add(conn); this.conns.set(a.userId, mine);
    req.on('close', () => this.drop(conn));
    this.start();
    void this.push([a.userId]);
  }

  private drop(c: Conn) {
    const s = this.conns.get(c.userId);
    if (s) { s.delete(c); if (!s.size) this.conns.delete(c.userId); }
    if (!this.conns.size) this.stop();
  }

  private start() {
    this.timer ??= setInterval(() => void this.push([...this.conns.keys()]), TICK_MS);
    this.beat ??= setInterval(() => { for (const s of this.conns.values()) for (const c of s) c.res.write(': ping\n\n'); }, HEARTBEAT_MS);
  }
  private stop() {
    if (this.timer) clearInterval(this.timer); if (this.beat) clearInterval(this.beat);
    this.timer = this.beat = null;
  }

  private async push(userIds: string[]) {
    if (!userIds.length) return;
    const now = Date.now();
    for (const s of this.conns.values()) for (const c of [...s]) if (c.closeAt <= now) { c.res.write('event: expired\ndata: {}\n\n'); c.res.end(); this.drop(c); }
    try {
      const [unread, latest] = await Promise.all([
        this.db.notification.groupBy({ by: ['userId'], where: { userId: { in: userIds }, readAt: null }, _count: true }),
        this.db.notification.groupBy({ by: ['userId'], where: { userId: { in: userIds } }, _max: { createdAt: true } }),
      ]);
      const u = new Map(unread.map((r) => [r.userId, r._count]));
      const l = new Map(latest.map((r) => [r.userId, r._max.createdAt?.toISOString() ?? null]));
      for (const id of userIds) {
        const payload = { unread: u.get(id) ?? 0, latest: l.get(id) ?? null };
        const sig = JSON.stringify(payload);
        for (const c of this.conns.get(id) ?? []) {
          if (c.sig === sig) continue;
          c.sig = sig; c.res.write(`event: notifications\ndata: ${sig}\n\n`);
        }
      }
    } catch { /* transient DB error: next tick retries */ }
  }

  onModuleDestroy() {
    this.stop();
    for (const s of this.conns.values()) for (const c of s) c.res.end();
    this.conns.clear();
  }
}
