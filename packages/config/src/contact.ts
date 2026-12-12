/**
 * Institute contact details: ONE source for the website, emails and documents.
 * Saved values (Settings → General → institute.contact) win; these institute-supplied defaults only fill
 * fields an administrator has left empty. Phone and WhatsApp stay separate fields.
 */
export const SUPPLIED_CONTACT = {
  address: '275, Kudalunuka, Yawela, Mahiyanganaya, Sri Lanka',
  phone: '+94775031015',
  whatsapp: '+94772895859',
  youtube: 'https://www.youtube.com/@sipsaraolenglish',
  tiktok: 'https://www.tiktok.com/@sipsaraknowledgehub',
} as const;

export type InstituteContact = {
  phone?: string; whatsapp?: string; email?: string; address?: string; addressSi?: string; hours?: string; hoursSi?: string;
  facebook?: string; instagram?: string; youtube?: string; tiktok?: string;
  mapEmbedUrl?: string; mapLink?: string; whatsappMessage?: string;
};

export function resolveContact(saved: unknown): InstituteContact {
  const raw = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const clean = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' && v.trim() !== '').map(([k, v]) => [k, (v as string).trim()]));
  return { ...SUPPLIED_CONTACT, ...clean };
}
