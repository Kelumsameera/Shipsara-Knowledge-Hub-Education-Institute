/**
 * Public contact details. Address, phone and WhatsApp were supplied by the institute; everything else
 * (email, hours, social links, map) shows only after an administrator saves it in Settings → General.
 */
export const SUPPLIED_CONTACT = {
  address: '275, Kudalunuka, Yawela, Mahiyanganaya, Sri Lanka',
  phone: '+94775031015',
  whatsapp: '+94772895859',
};

export type Contact = {
  phone?: string; whatsapp?: string; email?: string; address?: string; addressSi?: string; hours?: string; hoursSi?: string;
  facebook?: string; instagram?: string; youtube?: string; tiktok?: string;
  mapEmbedUrl?: string; mapLink?: string; whatsappMessage?: string;
};

export function contactFrom(settings: Record<string, any> | null | undefined): Contact {
  const saved = (settings?.['institute.contact'] ?? {}) as Contact;
  // Empty strings saved in the form must not hide the supplied defaults.
  const clean = Object.fromEntries(Object.entries(saved).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
  return { ...SUPPLIED_CONTACT, ...clean };
}

export const waLink = (c: Contact, text?: string) =>
  c.whatsapp ? `https://wa.me/${c.whatsapp.replace(/\D/g, '')}${text || c.whatsappMessage ? `?text=${encodeURIComponent(text || c.whatsappMessage || '')}` : ''}` : null;

/** Directions use the saved Maps link, else the verified address as the destination. */
export const directionsLink = (c: Contact) =>
  c.mapLink || (c.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.address)}` : null);

/** Embed uses the saved embed URL, else a keyless address search embed. */
export const mapEmbed = (c: Contact) =>
  c.mapEmbedUrl || (c.address ? `https://maps.google.com/maps?q=${encodeURIComponent(c.address)}&z=15&output=embed` : null);

export const socials = (c: Contact) =>
  (['facebook', 'instagram', 'tiktok', 'youtube'] as const).filter((k) => c[k]).map((k) => ({ key: k, href: c[k]! }));
