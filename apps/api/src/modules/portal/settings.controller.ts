import { publicSiteUrl } from "@skh/config/dist/siteUrl";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import {
  Auth,
  AuthContext,
  PrismaService,
  ZodPipe,
  Errors,
  RequirePermissions,
  audit,
  encrypt,
  decrypt,
} from "../../common/core";
import {
  SETTING_SCHEMAS,
  SettingKey,
  getSetting,
  invalidateSetting,
} from "../../common/settings";
import { maskSecret, getIntegration } from "../../common/integrations";
import { invalidateStorage, resolveStorage, runStorageTest } from "../../common/storage";
import { validateStorageSettings } from "../../common/objectStore";
import { randomToken } from "../../common/core";
import { relayPost, sealSmtp, smtpSecure } from "@skh/config/dist/mailRelay";

/** Integration field definitions. Secret fields are write-only: the API only ever returns a mask. */
const KINDS = {
  SMS: {
    providers: ["notifylk"],
    pub: ["userId", "senderId"],
    secret: ["apiKey"],
    required: ["userId", "senderId", "apiKey"],
  },
  SMTP: {
    providers: ["smtp"],
    pub: ["host", "port", "secure", "user", "from", "fromName", "replyTo"],
    secret: ["pass"],
    required: ["host", "port", "from"],
  },
  ZOOM: {
    providers: ["zoom"],
    pub: ["defaultHost", "autoRecording", "recordingConsentConfirmed"],
    secret: ["accountId", "clientId", "clientSecret", "webhookSecret"],
    required: ["accountId", "clientId", "clientSecret"],
  },
  /** Durable private object storage (Cloudflare R2, Backblaze B2 or any S3-compatible service). */
  STORAGE: {
    providers: ["r2", "b2", "s3"],
    pub: ["endpoint", "region", "bucket", "forcePathStyle"],
    secret: ["accessKeyId", "secretAccessKey"],
    required: ["bucket", "accessKeyId", "secretAccessKey"],
  },
  PAYHERE: {
    providers: ["payhere"],
    pub: ["merchantId"],
    secret: ["merchantSecret"],
    required: ["merchantId", "merchantSecret"],
  },
} as const;
type Kind = keyof typeof KINDS;
const kindOf = (k: string): Kind => {
  if (!(k in KINDS)) throw Errors.notFound();
  return k as Kind;
};
/** Values that are obviously placeholders must never be accepted for live (non-sandbox) production use. */
const PLACEHOLDER =
  /^(x+|test|demo|dev|sample|example|changeme|placeholder|your[-_ ]?.*|dummy|fake|local-.*|.*-dev-only|.*example\.com)$/i;

const intBody = z
  .object({
    provider: z.string().max(40),
    isEnabled: z.boolean(),
    isSandbox: z.boolean(),
    config: z.record(z.string(), z.string().max(300)).default({}),
    /** Omit a secret (or send empty) to keep the stored value. */
    secrets: z.record(z.string(), z.string().max(500)).default({}),
  })
  .strict();

@ApiTags("settings")
@Controller("admin")
export class SettingsController {
  constructor(private db: PrismaService) {}

  @Get("settings")
  @RequirePermissions("settings.manage")
  async all() {
    const keys = Object.keys(SETTING_SCHEMAS) as SettingKey[];
    const data: Record<string, unknown> = {};
    for (const k of keys) data[k] = await getSetting(this.db, k);
    return { data };
  }

  @Put("settings/:key")
  @RequirePermissions("settings.manage")
  async save(
    @Auth() a: AuthContext,
    @Param("key") key: string,
    @Body() body: unknown,
  ) {
    if (!(key in SETTING_SCHEMAS)) throw Errors.badRequest("UNKNOWN_SETTING");
    const parsed = SETTING_SCHEMAS[key as SettingKey].safeParse(body);
    if (!parsed.success)
      throw Errors.badRequest(
        "VALIDATION",
        parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      );
    const before = await this.db.systemSetting.findUnique({ where: { key } });
    await this.db.systemSetting.upsert({
      where: { key },
      create: { key, value: parsed.data as never },
      update: { value: parsed.data as never },
    });
    invalidateSetting(key);
    await audit(this.db, a, "settings.updated", "SystemSetting", key, {
      before: before?.value ?? null,
      after: parsed.data,
    });
    return { data: parsed.data };
  }

  // ── Integrations ───────────────────────────────────────
  private async view(kind: Kind) {
    const row = await this.db.integrationConfig.findUnique({ where: { kind } });
    const eff = await getIntegration(this.db, kind);
    const sec: Record<string, string> = row?.secretsEnc
      ? JSON.parse(decrypt(row.secretsEnc))
      : {};
    const test = await this.db.systemSetting.findUnique({
      where: { key: `integration.test.${kind}` },
    });
    return {
      kind,
      fields: KINDS[kind],
      provider: row?.provider ?? KINDS[kind].providers[0],
      isEnabled: row?.isEnabled ?? false,
      isSandbox: row?.isSandbox ?? true,
      config: (row?.publicConfig ?? {}) as Record<string, string>,
      secrets: Object.fromEntries(
        KINDS[kind].secret.map((f) => [f, maskSecret(sec[f])]),
      ),
      active: {
        source: eff.source,
        configured: eff.configured,
        sandbox: eff.sandbox,
      },
      lastTest: test?.value ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  @Get("integrations")
  @RequirePermissions("integrations.manage")
  async integrations() {
    return {
      data: await Promise.all(
        (Object.keys(KINDS) as Kind[]).map((k) => this.view(k)),
      ),
    };
  }

  @Put("integrations/:kind")
  @RequirePermissions("integrations.manage")
  async saveIntegration(
    @Auth() a: AuthContext,
    @Param("kind") k: string,
    @Body(new ZodPipe(intBody)) b: z.infer<typeof intBody>,
  ) {
    const kind = kindOf(k);
    const def = KINDS[kind];
    if (!(def.providers as readonly string[]).includes(b.provider))
      throw Errors.badRequest("UNKNOWN_PROVIDER");
    const unknown = [
      ...Object.keys(b.config).filter(
        (f) => !(def.pub as readonly string[]).includes(f),
      ),
      ...Object.keys(b.secrets).filter(
        (f) => !(def.secret as readonly string[]).includes(f),
      ),
    ];
    if (unknown.length) throw Errors.badRequest("UNKNOWN_FIELD", unknown);
    const row = await this.db.integrationConfig.findUnique({ where: { kind } });
    const old: Record<string, string> = row?.secretsEnc
      ? JSON.parse(decrypt(row.secretsEnc))
      : {};
    const secrets = {
      ...old,
      ...Object.fromEntries(
        Object.entries(b.secrets)
          .filter(([, v]) => v.trim() !== "")
          .map(([f, v]) => [f, v.trim()]),
      ),
    };
    const config = Object.fromEntries(
      Object.entries(b.config)
        .map(([f, v]) => [f, v.trim()])
        .filter(([, v]) => v !== ""),
    );
    const all: Record<string, string> = { ...config, ...secrets };
    if (b.isEnabled) {
      const missing = def.required.filter((f) => !all[f]);
      if (missing.length) throw Errors.badRequest("MISSING_FIELDS", missing);
      if (
        process.env.NODE_ENV === "production" &&
        !b.isSandbox &&
        Object.values(all).some((v) => PLACEHOLDER.test(v))
      )
        throw Errors.badRequest("PLACEHOLDER_CREDENTIALS");
    }
    if (kind === "SMTP" && config.port && !/^\d{2,5}$/.test(config.port))
      throw Errors.badRequest("PORT");
    if (kind === "STORAGE" && (b.isEnabled || config.bucket)) {
      const bad = validateStorageSettings({ provider: b.provider, endpoint: config.endpoint, region: config.region, bucket: config.bucket ?? "", forcePathStyle: config.forcePathStyle === "true", accessKeyId: secrets.accessKeyId ?? "x", secretAccessKey: secrets.secretAccessKey ?? "x" });
      if (bad) throw Errors.badRequest("STORAGE_" + bad);
    }
    await this.db.integrationConfig.upsert({
      where: { kind },
      create: {
        kind,
        provider: b.provider,
        isEnabled: b.isEnabled,
        isSandbox: b.isSandbox,
        publicConfig: config,
        secretsEnc: Object.keys(secrets).length
          ? encrypt(JSON.stringify(secrets))
          : null,
      },
      update: {
        provider: b.provider,
        isEnabled: b.isEnabled,
        isSandbox: b.isSandbox,
        publicConfig: config,
        secretsEnc: Object.keys(secrets).length
          ? encrypt(JSON.stringify(secrets))
          : null,
      },
    });
    if (kind === "STORAGE") invalidateStorage();
    // Audit which fields changed — never their values.
    await audit(this.db, a, "integration.updated", "IntegrationConfig", kind, {
      provider: b.provider,
      isEnabled: b.isEnabled,
      isSandbox: b.isSandbox,
      config,
      secretsChanged: Object.keys(b.secrets).filter(
        (f) => b.secrets[f].trim() !== "",
      ),
    });
    return { data: await this.view(kind) };
  }

  /**
   * Send one branded test email through the Vercel email service. Only to the configured From/Reply-to address or
   * the signed-in administrator's own email, so this can never be used to mail arbitrary people.
   */
  @Post("integrations/SMTP/test-email")
  @HttpCode(200)
  @RequirePermissions("integrations.manage")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async testEmail(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ to: z.string().trim().toLowerCase().max(254) }))) b: { to: string }) {
    const i = await getIntegration<Record<string, string>, Record<string, string>>(this.db, "SMTP");
    if (!i.configured) throw Errors.badRequest("NOT_CONFIGURED");
    const me = await this.db.user.findUnique({ where: { id: a.userId }, select: { email: true } });
    const allowed = [i.config.from, i.config.replyTo, me?.email].filter(Boolean).map((x) => String(x).toLowerCase());
    if (!allowed.includes(b.to)) throw Errors.badRequest("RECIPIENT_NOT_ALLOWED");
    const relay = await getIntegration<{ secret: string }, { url: string }>(this.db, "EMAIL_RELAY");
    let result: { ok: boolean; code: string; messageId?: string };
    if (!relay.configured || !relay.config.url || !relay.secrets.secret) result = { ok: false, code: "RELAY_NOT_CONFIGURED" };
    else {
      const port = Number(i.config.port ?? 587);
      const smtp = { host: i.config.host, port, secure: smtpSecure(i.config.secure, port), user: i.config.user || undefined, pass: i.secrets.pass, from: i.config.from, fromName: i.config.fromName, replyTo: i.config.replyTo };
      const subject = "Sipsara Knowledge Hub — test email · පරීක්ෂණ ඊමේල්";
      const text = `This is a test email from Sipsara Knowledge Hub, sent ${new Date().toISOString()}.\nමෙය Sipsara Knowledge Hub වෙතින් යවන ලද පරීක්ෂණ ඊමේල් පණිවිඩයකි.\n${publicSiteUrl()}`;
      try {
        const { emailHtml } = await import("@skh/worker/dist/adapters");
        const r = await relayPost(relay.config.url, relay.secrets.secret, "send", { id: `test-${randomToken(8)}`, to: b.to, subject, text, html: emailHtml(subject, text), smtp: sealSmtp(relay.secrets.secret, smtp) }, 45_000);
        result = { ok: r.ok, code: r.code ?? (r.ok ? "ACCEPTED" : `RELAY_${r.status}`), messageId: r.messageId };
      } catch (e) {
        result = { ok: false, code: /timeout|abort/i.test((e as Error).message) ? "TIMEOUT" : "RELAY_UNREACHABLE" };
      }
    }
    await audit(this.db, a, "integration.test_email", "IntegrationConfig", "SMTP", { ok: result.ok, code: result.code });
    return { data: { ...result, to: b.to, at: new Date().toISOString() } };
  }

  /** Real connection test against the provider. Results are recorded honestly; nothing is assumed to work. */
  @Post("integrations/:kind/test")
  @HttpCode(200)
  @RequirePermissions("integrations.manage")
  async test(@Auth() a: AuthContext, @Param("kind") k: string) {
    const kind = kindOf(k);
    const i = await getIntegration<
      Record<string, string>,
      Record<string, string>
    >(this.db, kind);
    let result: { ok: boolean; code: string; detail?: string; [k: string]: unknown };
    if (!i.configured) result = { ok: false, code: "NOT_CONFIGURED" };
    else {
      try {
        if (kind === "SMS") {
          const r = await fetch(
            `https://app.notify.lk/api/v1/status?${new URLSearchParams({ user_id: i.config.userId ?? "", api_key: i.secrets.apiKey ?? "" })}`,
            { signal: AbortSignal.timeout(10_000) },
          );
          const j = (await r.json().catch(() => ({}))) as {
            status?: string;
            data?: { active?: boolean; acc_balance?: number };
          };
          result =
            j.status === "success"
              ? {
                  ok: true,
                  code: "CONNECTED",
                  detail:
                    j.data?.acc_balance != null
                      ? `balance ${j.data.acc_balance}`
                      : undefined,
                }
              : { ok: false, code: "REJECTED", detail: `HTTP ${r.status}` };
        } else if (kind === "SMTP") {
          // The API never opens SMTP itself: Render blocks mail ports, so the Vercel email service connects.
          const relay = await getIntegration<{ secret: string }, { url: string }>(this.db, "EMAIL_RELAY");
          if (!relay.configured || !relay.config.url || !relay.secrets.secret) result = { ok: false, code: "RELAY_NOT_CONFIGURED" };
          else {
            const port = Number(i.config.port ?? 587);
            const smtp = { host: i.config.host, port, secure: smtpSecure(i.config.secure, port), user: i.config.user || undefined, pass: i.secrets.pass, from: i.config.from, fromName: i.config.fromName, replyTo: i.config.replyTo };
            const r = await relayPost(relay.config.url, relay.secrets.secret, "test", { smtp: sealSmtp(relay.secrets.secret, smtp) }, 30_000);
            result = { ok: r.ok, code: r.code ?? (r.ok ? "CONNECTED" : `RELAY_${r.status}`), detail: r.detail ? `via Vercel · ${r.detail}` : "via Vercel" };
          }
        } else if (kind === "STORAGE") {
          invalidateStorage();
          const r = await resolveStorage(this.db);
          if (!r.store) result = { ok: false, code: "NOT_CONFIGURED" };
          else {
            const t = await runStorageTest(r.store, process.env.WEB_ORIGIN?.split(",")[0]?.trim());
            result = { ok: t.ok, code: t.code, detail: t.steps.filter((x) => !x.ok).map((x) => `${x.step}: ${x.detail ?? "failed"}`).join("; ") || undefined };
            (result as Record<string, unknown>).steps = t.steps;
            (result as Record<string, unknown>).fingerprint = r.fingerprint;
          }
        } else if (kind === "ZOOM") {
          const r = await fetch(
            `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(i.secrets.accountId ?? "")}`,
            {
              method: "POST",
              headers: {
                authorization: `Basic ${Buffer.from(`${i.secrets.clientId}:${i.secrets.clientSecret}`).toString("base64")}`,
              },
              signal: AbortSignal.timeout(10_000),
            },
          );
          result = r.ok
            ? { ok: true, code: "CONNECTED" }
            : { ok: false, code: "REJECTED", detail: `HTTP ${r.status}` };
        } else {
          // PayHere has no credential-check endpoint; only a real sandbox checkout proves it works.
          result = { ok: false, code: "NOT_VERIFIABLE" };
        }
      } catch (e) {
        result = {
          ok: false,
          code: "UNREACHABLE",
          detail: (e as Error).message.slice(0, 120),
        };
      }
    }
    const value = {
      ...result,
      at: new Date().toISOString(),
      source: i.source,
      sandbox: i.sandbox,
    };
    await this.db.systemSetting.upsert({
      where: { key: `integration.test.${kind}` },
      create: { key: `integration.test.${kind}`, value },
      update: { value },
    });
    if (kind === "STORAGE") invalidateStorage();
    await audit(this.db, a, "integration.tested", "IntegrationConfig", kind, {
      ok: result.ok,
      code: result.code,
    });
    return { data: value };
  }
}
