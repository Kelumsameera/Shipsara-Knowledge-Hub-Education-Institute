import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { createHmac, createHash } from "node:crypto";
import {
  PrismaService,
  Errors,
  encrypt,
  decrypt,
  safeEqual,
  audit,
  type Tx,
} from "../../common/core";
import { getIntegration } from "../../common/integrations";
import { classHasRecordingConsent } from "../../common/recording-consent";
import { withLease } from "../health/lease";

interface ZoomSecrets {
  accountId: string;
  clientId: string;
  clientSecret: string;
  webhookSecret?: string;
}
interface ZoomConfig {
  defaultHost?: string;
  autoRecording?: "none" | "cloud";
  recordingConsentConfirmed?: boolean | "true" | "false";
}
export interface MeetingSpec {
  topic: string;
  startsAt: Date;
  durationMin: number;
  host: string;
}
export interface CreatedMeeting {
  externalId: string;
  joinUrl: string;
  startUrl: string;
  passcode: string | null;
  isDev: boolean;
}

/** Session states in which the class no longer takes place at its time. */
export const INACTIVE = ["CANCELLED", "RESCHEDULED"] as const;
class DuplicateEvent extends Error {}

const ZOOM_TIMEOUT_MS = 15_000;
const ZOOM_RETRIES = 2;
/** Access tokens shared across requests (keyed by account+client), renewed a minute before expiry. */
const tokenCache = new Map<string, { value: string; exp: number }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Real Zoom: Server-to-Server OAuth app (account credentials grant). */
export class ZoomApi {
  constructor(private s: ZoomSecrets, private fetchImpl: typeof fetch = fetch) {}
  private get key() { return `${this.s.accountId}:${this.s.clientId}`; }
  private async auth() {
    const cached = tokenCache.get(this.key);
    if (cached && cached.exp > Date.now() + 60_000) return cached.value;
    const r = await this.fetchImpl(
      `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(this.s.accountId)}`,
      {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${this.s.clientId}:${this.s.clientSecret}`).toString("base64")}`,
        },
        signal: AbortSignal.timeout(ZOOM_TIMEOUT_MS),
      },
    );
    if (!r.ok) { tokenCache.delete(this.key); throw new Error(`ZOOM_AUTH_${r.status}`); }
    const j = (await r.json()) as { access_token: string; expires_in: number };
    tokenCache.set(this.key, { value: j.access_token, exp: Date.now() + j.expires_in * 1000 });
    return j.access_token;
  }
  /** Timeout per request; retries 429/5xx/network errors with backoff; renews the token once on 401. */
  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      let r: Response;
      try {
        r = await this.fetchImpl(`https://api.zoom.us/v2${path}`, {
          method,
          headers: {
            authorization: `Bearer ${await this.auth()}`,
            "content-type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(ZOOM_TIMEOUT_MS),
        });
      } catch (e) {
        if (attempt < ZOOM_RETRIES) { await sleep(500 * 2 ** attempt); continue; }
        throw new Error(`ZOOM_${method}_NETWORK: ${(e as Error).message}`);
      }
      if (r.status === 401 && !renewed) { renewed = true; tokenCache.delete(this.key); continue; }
      if ((r.status === 429 || r.status >= 500) && attempt < ZOOM_RETRIES) {
        const wait = Number(r.headers.get("retry-after")) * 1000 || 500 * 2 ** attempt;
        await sleep(Math.min(wait, 5_000)); continue;
      }
      if (r.status === 204) return undefined as T;
      if (!r.ok)
        throw new Error(
          `ZOOM_${method}_${r.status}: ${(await r.text()).slice(0, 200)}`,
        );
      return (await r.json()) as T;
    }
  }
  async create(m: MeetingSpec): Promise<CreatedMeeting> {
    const j = await this.call<{
      id: number;
      join_url: string;
      start_url: string;
      password?: string;
    }>("POST", `/users/${encodeURIComponent(m.host)}/meetings`, {
      topic: m.topic,
      type: 2,
      start_time: m.startsAt.toISOString().replace(/\.\d+Z$/, "Z"),
      duration: m.durationMin,
      timezone: "Asia/Colombo",
      settings: {
        waiting_room: true,
        join_before_host: false,
        mute_upon_entry: true,
        approval_type: 2,
        participant_video: false,
        auto_recording: "none",
      },
    });
    return {
      externalId: String(j.id),
      joinUrl: j.join_url,
      startUrl: j.start_url,
      passcode: j.password ?? null,
      isDev: false,
    };
  }
  update(
    id: string,
    m: Pick<MeetingSpec, "startsAt" | "durationMin" | "topic">,
  ) {
    return this.call("PATCH", `/meetings/${id}`, {
      topic: m.topic,
      start_time: m.startsAt.toISOString().replace(/\.\d+Z$/, "Z"),
      duration: m.durationMin,
      timezone: "Asia/Colombo",
    });
  }
  remove(id: string) {
    return this.call("DELETE", `/meetings/${id}?schedule_for_reminder=false`);
  }
  private meeting(id: string) {
    return this.call<{
      start_url: string;
      settings?: { auto_recording?: "local" | "cloud" | "none" };
    }>("GET", `/meetings/${id}`);
  }
  async startUrl(id: string, recordingMode?: "cloud" | "none") {
    const current = await this.meeting(id);
    if (!recordingMode || current.settings?.auto_recording === recordingMode) {
      return current.start_url;
    }
    await this.call("PATCH", `/meetings/${id}`, {
      settings: { auto_recording: recordingMode },
    });
    const updated = await this.meeting(id);
    if (updated.settings?.auto_recording !== recordingMode) {
      throw Errors.conflict("ZOOM_RECORDING_MODE_NOT_APPLIED");
    }
    return updated.start_url;
  }
  me() {
    return this.call<{ id: string; email: string; account_id: string }>(
      "GET",
      "/users/me",
    );
  }
}

/**
 * Zoom integration. Without credentials a clearly labelled DEV adapter stores placeholder links on the
 * reserved `.invalid` domain so nothing ever looks like a real, joinable meeting.
 */
@Injectable()
export class ZoomService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger("Zoom");
  private timer?: NodeJS.Timeout;
  constructor(private db: PrismaService) {}

  onModuleInit() {
    if (process.env.ZOOM_SYNC_DISABLED === "true") return;
    // Reconcile every 10 minutes; a lease keeps multiple API instances from doing it twice.
    this.timer = setInterval(
      () => this.reconcile().catch((e) => this.log.error(e.message)),
      10 * 60_000,
    );
    setTimeout(
      () => this.reconcile().catch((e) => this.log.error(e.message)),
      15_000,
    );
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async integration() {
    return getIntegration<ZoomSecrets, ZoomConfig>(this.db, "ZOOM");
  }
  private async api() {
    const i = await this.integration();
    return { i, api: i.configured ? new ZoomApi(i.secrets) : null };
  }

  async health() {
    const { i, api } = await this.api();
    if (!api)
      return {
        mode: "DEV",
        configured: false,
        ok: true,
        message:
          "Development adapter: no Zoom credentials configured. Links are placeholders and cannot be joined.",
      };
    try {
      const me = await api.me();
      return {
        mode: "LIVE",
        configured: true,
        ok: true,
        source: i.source,
        account: me.account_id,
        user: me.email,
        webhookSecret: !!i.secrets.webhookSecret,
      };
    } catch (e) {
      return {
        mode: "LIVE",
        configured: true,
        ok: false,
        source: i.source,
        message: (e as Error).message,
      };
    }
  }

  /** Create meetings for upcoming online/hybrid sessions; drop meetings of cancelled sessions; follow time changes. */
  async reconcile(horizonDays = 7) {
    const run = await withLease(this.db, "zoom.reconcile.lease", () =>
      this.reconcileNow(horizonDays),
    );
    if (run) return run.result;
    this.log.warn("reconcile skipped: another run is still in progress");
    return { skipped: true };
  }

  private async reconcileNow(horizonDays: number) {
    const { i, api } = await this.api();
    const now = new Date(),
      until = new Date(Date.now() + horizonDays * 86_400_000);
    const sessions = await this.db.classSession.findMany({
      where: {
        startsAt: { gte: new Date(now.getTime() - 3600_000), lte: until },
        status: { in: ["SCHEDULED", "READY"] },
        zoomMeeting: null,
        class: { mode: { in: ["ONLINE", "HYBRID"] }, isActive: true },
      },
      include: {
        class: {
          select: {
            nameEn: true,
            teachers: {
              orderBy: { isPrimary: "desc" },
              select: { teacher: { select: { zoomUserEmail: true } } },
            },
          },
        },
      },
      take: 200,
    });
    let created = 0,
      failed = 0;
    for (const s of sessions) {
      const spec: MeetingSpec = {
        topic: `${s.class.nameEn} — Sipsara Knowledge Hub`,
        startsAt: s.startsAt,
        durationMin: Math.round(
          (s.endsAt.getTime() - s.startsAt.getTime()) / 60_000,
        ),
        host:
          s.class.teachers[0]?.teacher.zoomUserEmail ||
          i.config.defaultHost ||
          "me",
      };
      try {
        const m = api ? await api.create(spec) : this.devMeeting(s.id);
        await this.db.zoomMeeting.create({
          data: {
            sessionId: s.id,
            externalId: m.externalId,
            joinUrl: m.joinUrl,
            startUrlEnc: encrypt(m.startUrl),
            passcode: m.passcode,
            isDev: m.isDev,
            scheduledFor: s.startsAt,
            durationMin: spec.durationMin,
            hostUser: spec.host,
            lastSyncedAt: new Date(),
          },
        });
        created++;
      } catch (e) {
        failed++;
        this.log.warn(
          `create failed for session ${s.id}: ${(e as Error).message}`,
        );
      }
    }
    // Cancelled/rescheduled sessions: remove the Zoom meeting so nobody joins an abandoned room.
    const dead = await this.db.zoomMeeting.findMany({
      where: {
        status: { notIn: ["CANCELLED", "ENDED"] },
        isManualLink: false,
        session: { status: { in: ["CANCELLED", "RESCHEDULED"] } },
      },
    });
    for (const m of dead) {
      try {
        if (api && !m.isDev && m.externalId) await api.remove(m.externalId);
        await this.db.zoomMeeting.update({
          where: { id: m.id },
          data: { status: "CANCELLED", lastSyncedAt: new Date() },
        });
      } catch (e) {
        this.log.warn(`delete failed ${m.id}: ${(e as Error).message}`);
      }
    }
    // Classes switched off: their coming weekly sessions already have a meeting here, so both go together.
    // The weekly times remain, and the generator adds the sessions again when the class is switched on.
    const off = await this.db.zoomMeeting.findMany({
      where: {
        status: "SCHEDULED",
        isManualLink: false,
        session: {
          status: "SCHEDULED",
          startsAt: { gt: now },
          scheduleId: { not: null },
          attendanceOpen: false,
          attendanceEvents: { none: {} },
          class: { isActive: false },
        },
      },
    });
    for (const m of off) {
      try {
        if (api && !m.isDev && m.externalId) await api.remove(m.externalId);
        await this.db.classSession.deleteMany({
          where: { id: m.sessionId, status: "SCHEDULED" },
        });
      } catch (e) {
        this.log.warn(`delete failed ${m.id}: ${(e as Error).message}`);
      }
    }
    // Time changes on the same session (e.g. substitute arrangements edited in place).
    const moved = await this.db.zoomMeeting.findMany({
      where: {
        status: "SCHEDULED",
        isManualLink: false,
        session: {
          status: { in: ["SCHEDULED", "READY"] },
          startsAt: { gte: now },
        },
      },
      include: {
        session: { include: { class: { select: { nameEn: true } } } },
      },
    });
    let updated = 0;
    for (const m of moved.filter(
      (x) => x.scheduledFor?.getTime() !== x.session.startsAt.getTime(),
    )) {
      const durationMin = Math.round(
        (m.session.endsAt.getTime() - m.session.startsAt.getTime()) / 60_000,
      );
      try {
        if (api && !m.isDev && m.externalId)
          await api.update(m.externalId, {
            startsAt: m.session.startsAt,
            durationMin,
            topic: `${m.session.class.nameEn} — Sipsara Knowledge Hub`,
          });
        await this.db.zoomMeeting.update({
          where: { id: m.id },
          data: {
            scheduledFor: m.session.startsAt,
            durationMin,
            lastSyncedAt: new Date(),
          },
        });
        updated++;
      } catch (e) {
        this.log.warn(`update failed ${m.id}: ${(e as Error).message}`);
      }
    }
    if (created || dead.length || off.length || updated || failed)
      this.log.log(
        `reconcile: created ${created}, cancelled ${dead.length}, switched off ${off.length}, updated ${updated}, failed ${failed}`,
      );
    return {
      created,
      cancelled: dead.length,
      updated,
      failed,
      mode: api ? "LIVE" : "DEV",
    };
  }

  private devMeeting(sessionId: string): CreatedMeeting {
    const id = `DEV-${sessionId.slice(0, 8)}`;
    return {
      externalId: id,
      joinUrl: `https://zoom-dev.invalid/j/${id}`,
      startUrl: `https://zoom-dev.invalid/s/${id}`,
      passcode: null,
      isDev: true,
    };
  }

  /** Host link for the assigned teacher only. Real Zoom start URLs expire, so a fresh one is fetched. */
  async hostUrl(meetingId: string) {
    const m = await this.db.zoomMeeting.findUniqueOrThrow({
      where: { id: meetingId },
      include: { session: { select: { classId: true, status: true } } },
    });
    if (m.isManualLink) return m.joinUrl;
    if (m.isDev) return m.startUrlEnc ? decrypt(m.startUrlEnc) : null;
    const { i, api } = await this.api();
    if (!api || !m.externalId) throw Errors.conflict("ZOOM_NOT_CONFIGURED");
    if (
      m.status !== "SCHEDULED" ||
      !["SCHEDULED", "READY"].includes(m.session.status)
    ) {
      return api.startUrl(m.externalId);
    }
    const canRecord =
      i.config.autoRecording === "cloud" &&
      String(i.config.recordingConsentConfirmed) === "true" &&
      (await classHasRecordingConsent(this.db, m.session.classId));
    return api.startUrl(m.externalId, canRecord ? "cloud" : "none");
  }

  // ── Webhooks ────────────────────────────────────────────
  async verifyWebhook(
    raw: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const { i } = await this.api();
    const secret = i.secrets.webhookSecret;
    if (!secret) throw Errors.badRequest("ZOOM_WEBHOOK_NOT_CONFIGURED");
    const ts = String(headers["x-zm-request-timestamp"] ?? ""),
      sig = String(headers["x-zm-signature"] ?? "");
    if (!raw || !ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300)
      throw Errors.forbidden("BAD_SIGNATURE");
    const expected =
      "v0=" +
      createHmac("sha256", secret)
        .update(`v0:${ts}:${raw.toString("utf8")}`)
        .digest("hex");
    if (!safeEqual(expected, sig)) throw Errors.forbidden("BAD_SIGNATURE");
    return secret;
  }

  /** Process a verified event. Exact replays are dropped; the dedupe row is only written after verification. */
  async handleEvent(
    raw: Buffer,
    secret: string,
    body: { event: string; payload: any; event_ts?: number },
  ) {
    if (body.event === "endpoint.url_validation") {
      const plainToken = String(body.payload?.plainToken ?? "");
      return {
        plainToken,
        encryptedToken: createHmac("sha256", secret)
          .update(plainToken)
          .digest("hex"),
      };
    }
    const externalId = createHash("sha256").update(raw).digest("hex");
    const seen = await this.db.webhookEvent.findUnique({
      where: { provider_externalId: { provider: "ZOOM", externalId } },
    });
    if (seen) return { duplicate: true };
    // Read before the transaction: it needs its own query and never changes within one event.
    const recordingConfirmed =
      body.event === "recording.completed" &&
      String((await this.integration()).config.recordingConsentConfirmed) ===
        "true";
    try {
      // The "seen" row and the changes commit together, so when anything fails Zoom's retry is processed again.
      return await this.db.$transaction(async (tx) => {
        await tx.webhookEvent
          .create({
            data: {
              provider: "ZOOM",
              externalId,
              payload: {
                event: body.event,
                meetingId: String(body.payload?.object?.id ?? ""),
              },
              processedAt: new Date(),
            },
          })
          .catch((e) => {
            throw (e as { code?: string }).code === "P2002"
              ? new DuplicateEvent()
              : e;
          });
        return this.applyEvent(tx, body, recordingConfirmed);
      });
    } catch (e) {
      if (e instanceof DuplicateEvent) return { duplicate: true };
      throw e;
    }
  }

  private async applyEvent(
    tx: Tx,
    body: { event: string; payload: any; event_ts?: number },
    recordingConfirmed: boolean,
  ) {
    const obj = body.payload?.object ?? {};
    const m = obj.id
      ? await tx.zoomMeeting.findUnique({
          where: { externalId: String(obj.id) },
          include: { session: true },
        })
      : null;
    if (!m) return { ignored: true };
    // A cancelled or moved class stays so, and its meeting row is left for reconcile to remove the room.
    const activeMeeting = {
      id: m.id,
      session: { status: { notIn: [...INACTIVE] } },
    };
    switch (body.event) {
      case "meeting.started":
        await tx.zoomMeeting.updateMany({
          where: activeMeeting,
          data: { status: "LIVE" },
        });
        await tx.classSession.updateMany({
          where: { id: m.sessionId, status: { in: ["SCHEDULED", "READY"] } },
          data: { status: "LIVE" },
        });
        break;
      case "meeting.ended": {
        const endedAt = new Date(Number(body.event_ts) || Date.now());
        if (endedAt < m.session.startsAt) {
          // A test run before the class: it still has to take place.
          await tx.zoomMeeting.updateMany({
            where: activeMeeting,
            data: { status: "SCHEDULED" },
          });
          await tx.classSession.updateMany({
            where: { id: m.sessionId, status: "LIVE" },
            data: { status: "SCHEDULED" },
          });
          break;
        }
        await tx.zoomMeeting.updateMany({
          where: activeMeeting,
          data: { status: "ENDED" },
        });
        await tx.classSession.updateMany({
          where: {
            id: m.sessionId,
            status: { in: ["SCHEDULED", "READY", "LIVE"] },
          },
          data: { status: "COMPLETED" },
        });
        break;
      }
      case "meeting.participant_joined":
      case "meeting.participant_left": {
        const p = obj.participant ?? {};
        const who = `${p.participant_uuid ?? p.user_id ?? p.user_name}:`;
        const key = `${who}${p.join_time ?? ""}`;
        if (body.event === "meeting.participant_joined") {
          const user = p.email
            ? await tx.user.findFirst({
                where: { email: String(p.email).toLowerCase() },
                select: { student: { select: { id: true } } },
              })
            : null;
          await tx.onlineAttendance.upsert({
            where: { externalKey: key },
            create: {
              meetingId: m.id,
              externalKey: key,
              studentId: user?.student?.id ?? null,
              participantEmail: p.email ?? null,
              joinedAt: new Date(p.join_time ?? Date.now()),
            },
            update: {},
          });
        } else {
          // Leave events carry only leave_time, so the participant's latest open row is the one that ends.
          const row =
            (p.join_time
              ? await tx.onlineAttendance.findUnique({
                  where: { externalKey: key },
                })
              : null) ??
            (await tx.onlineAttendance.findFirst({
              where: {
                meetingId: m.id,
                leftAt: null,
                externalKey: { startsWith: who },
              },
              orderBy: { joinedAt: "desc" },
            }));
          if (row) {
            const left = new Date(p.leave_time ?? Date.now());
            await tx.onlineAttendance.update({
              where: { id: row.id },
              data: {
                leftAt: left,
                durationSec: Math.max(
                  0,
                  Math.round((left.getTime() - row.joinedAt.getTime()) / 1000),
                ),
              },
            });
          }
        }
        break;
      }
      case "recording.completed": {
        // The host can record by hand even when automatic recording is off, so consent is checked here too.
        const reason = !recordingConfirmed
          ? "NOT_CONFIRMED"
          : !(await classHasRecordingConsent(tx, m.session.classId))
            ? "CONSENT_MISSING"
            : null;
        if (reason) {
          await audit(
            tx,
            null,
            "meeting.recording_withheld",
            "ClassSession",
            m.sessionId,
            { reason },
          );
          break;
        }
        await tx.zoomMeeting.update({
          where: { id: m.id },
          data: {
            recordingUrl: obj.share_url ?? null,
            recordingPasscode:
              obj.recording_play_passcode ?? obj.password ?? null,
          },
        });
        // Zoom sends one event per recording part; families are told once and the newest link is kept.
        await tx.outboxEvent.createMany({
          data: [
            {
              type: "class.recording_ready",
              payload: { sessionId: m.sessionId },
              dedupeKey: `recording:${m.id}`,
            },
          ],
          skipDuplicates: true,
        });
        break;
      }
    }
    return { ok: true };
  }
}
