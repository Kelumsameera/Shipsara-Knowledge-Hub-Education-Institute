import { z } from "zod";
import type { PrismaClient } from "@skh/database";
import { DEFAULTS } from "@skh/config";

/**
 * Institute-wide settings. Every section here changes real behaviour somewhere; nothing is stored "for show".
 * Values are validated on write and read with defaults, and cached for 30 seconds per process.
 */
const phone = z
  .string()
  .trim()
  .regex(/^\+94\d{9}$/)
  .or(z.literal(""))
  .optional();
export const SETTING_SCHEMAS = {
  // Shown in the public website footer and on receipts only when filled in. Never pre-filled with invented details.
  "institute.contact": z
    .object({
      phone,
      whatsapp: phone,
      email: z.string().trim().email().or(z.literal("")).optional(),
      address: z.string().trim().max(300).optional(),
      addressSi: z.string().trim().max(300).optional(),
      hours: z.string().trim().max(200).optional(),
      hoursSi: z.string().trim().max(200).optional(),
      facebook: z.string().trim().url().or(z.literal("")).optional(),
      instagram: z.string().trim().url().or(z.literal("")).optional(),
      youtube: z.string().trim().url().or(z.literal("")).optional(),
      tiktok: z.string().trim().url().or(z.literal("")).optional(),
      // Google Maps: an embed URL (Share → Embed a map → src) and a place link for "Get directions".
      mapEmbedUrl: z.string().trim().url().regex(/^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed\?/, "must be a Google Maps embed URL").or(z.literal("")).optional(),
      mapLink: z.string().trim().url().regex(/^https:\/\/((www\.)?google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/, "must be a Google Maps link").or(z.literal("")).optional(),
      whatsappMessage: z.string().trim().max(200).optional(),
    })
    .strict(),
  "institute.branding": z
    .object({
      tagline: z.string().trim().max(120).optional(),
      taglineSi: z.string().trim().max(120).optional(),
    })
    .strict(),
  "institute.seo": z
    .object({
      titleEn: z.string().trim().max(120).optional(),
      titleSi: z.string().trim().max(120).optional(),
      descriptionEn: z.string().trim().max(300).optional(),
      descriptionSi: z.string().trim().max(300).optional(),
      keywordsEn: z.string().trim().max(500).optional(),
      keywordsSi: z.string().trim().max(500).optional(),
      noIndex: z.boolean(),
    })
    .strict(),
  "settings.attendance": z
    .object({ lateGraceMinutes: z.number().int().min(0).max(60) })
    .strict(),
  "settings.visits": z
    .object({
      closingHour: z.number().int().min(0).max(23),
      closingMinute: z.number().int().min(0).max(59),
      /** Minutes after closing time before an unfinished visit is shown as a missing check-out. */
      alertAfterMinutes: z.number().int().min(0).max(720),
      /** Never silently close a visit: staff must confirm a check-out or correction. */
      autoCloseMissing: z.literal(false),
      extendedSms: z.boolean().default(false),
      minimumStayMinutes: z.number().int().min(0).max(120),
    })
    .strict(),
  "settings.notifications": z
    .object({
      quietStartHour: z.number().int().min(0).max(23),
      quietEndHour: z.number().int().min(0).max(23),
    })
    .strict(),
  "settings.academic": z
    .object({
      studentIdFormat: z
        .string()
        .regex(
          /^[A-Z0-9-]{0,10}(\{YYYY\})?[A-Z0-9-]{0,4}\{SEQ[4-8]\}$/,
          "FORMAT",
        ),
    })
    .strict(),
  "settings.finance": z
    .object({
      invoiceDueDays: z.number().int().min(1).max(365),
      monthlyDueDay: z.number().int().min(1).max(28),
      invoiceFormat: z
        .string()
        .regex(/^[A-Z0-9-]{1,20}\{YYYY\}[A-Z0-9-]*\{SEQ[4-8]\}$/, "FORMAT"),
      receiptFormat: z
        .string()
        .regex(/^[A-Z0-9-]{1,20}\{YYYY\}[A-Z0-9-]*\{SEQ[4-8]\}$/, "FORMAT"),
    })
    .strict(),
  "settings.security": z.object({ requireAdminMfa: z.boolean() }).strict(),
} as const;
export type SettingKey = keyof typeof SETTING_SCHEMAS;
export const SETTING_DEFAULTS: {
  [K in SettingKey]: z.infer<(typeof SETTING_SCHEMAS)[K]>;
} = {
  "institute.contact": {},
  "institute.branding": {},
  "institute.seo": { noIndex: false },
  "settings.attendance": {
    lateGraceMinutes: Number(
      process.env.LATE_GRACE_MINUTES ?? DEFAULTS.lateGraceMinutes,
    ),
  },
  "settings.visits": {
    closingHour: 20,
    closingMinute: 0,
    alertAfterMinutes: 15,
    autoCloseMissing: false,
    extendedSms: false,
    minimumStayMinutes: 2,
  },
  "settings.notifications": { quietStartHour: 21, quietEndHour: 7 },
  "settings.academic": {
    studentIdFormat: process.env.STUDENT_ID_FORMAT ?? DEFAULTS.studentIdFormat,
  },
  "settings.finance": {
    invoiceDueDays: 14,
    monthlyDueDay: 10,
    invoiceFormat: DEFAULTS.invoiceFormat,
    receiptFormat: DEFAULTS.receiptFormat,
  },
  "settings.security": {
    requireAdminMfa: process.env.REQUIRE_ADMIN_MFA === "true",
  },
};

const cache = new Map<string, { at: number; v: unknown }>();
export function invalidateSetting(key: string) {
  cache.delete(key);
}
export async function getSetting<K extends SettingKey>(
  db: PrismaClient | { systemSetting: PrismaClient["systemSetting"] },
  key: K,
): Promise<z.infer<(typeof SETTING_SCHEMAS)[K]>> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.v as never;
  const row = await db.systemSetting.findUnique({ where: { key } });
  const parsed = SETTING_SCHEMAS[key].safeParse(row?.value ?? {});
  const v = {
    ...SETTING_DEFAULTS[key],
    ...(parsed.success ? parsed.data : {}),
  };
  cache.set(key, { at: Date.now(), v });
  return v as never;
}
