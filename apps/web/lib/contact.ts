/**
 * Public contact details. Address, phone and WhatsApp were supplied by the institute; everything else
 * (email, hours, social links, map) shows only after an administrator saves it in Settings → General.
 */
import { SUPPLIED_CONTACT, resolveContact, type InstituteContact } from '@skh/config';
export { SUPPLIED_CONTACT };
export type Contact = InstituteContact;

/** Same resolution as the email templates (packages/config resolveContact). */
export function contactFrom(settings: Record<string, any> | null | undefined): Contact {
  return resolveContact(settings?.['institute.contact']);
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
