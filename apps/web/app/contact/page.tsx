import type { Metadata } from 'next';
import { Navigation } from 'lucide-react';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter, ContactList, SocialLinks } from '@/components/SiteChrome';
import { ContactForm } from '@/components/ContactForm';
import { WhatsappIcon } from '@/components/SocialIcons';
import { contactFrom, directionsLink, mapEmbed, waLink } from '@/lib/contact';

export async function generateMetadata(): Promise<Metadata> {
  const si = (await getLocale()) === 'si';
  return { title: `${si ? 'අපව අමතන්න' : 'Contact us'}`, description: si ? 'Sipsara Knowledge Hub ලිපිනය, දුරකථන අංකය, ඊමේල් සහ සිතියම.' : 'Address, phone, email, opening hours and map for Sipsara Knowledge Hub, Mahiyanganaya.', alternates: { canonical: '/contact' } };
}

/** Contact page: details and map come from Settings → General; the form emails the institute. */
export default async function ContactPage() {
  const locale = await getLocale();
  const c = contactFrom(await publicGet<Record<string, any>>('/settings'));
  const dir = directionsLink(c); const wa = waLink(c); const embed = mapEmbed(c);
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <section className="cms-hero"><div className="wrap cms-hero-inner"><div className="cms-hero-text">
          <p className="cms-kicker">Sipsara Knowledge Hub · සිප්සාරා</p>
          <h1>{t(locale, 'web.contactTitle')}</h1>
          <p className="cms-lead">{t(locale, 'web.contactLead')}</p>
        </div></div></section>
        <section className="section"><div className="wrap">
          <div className="contact-grid">
            <div className="panel contact-card">
              <ContactList c={c} locale={locale} />
              <div className="row contact-actions">
                {dir && <a className="btn btn-primary" href={dir} target="_blank" rel="noopener noreferrer"><Navigation size={17} aria-hidden />{t(locale, 'web.getDirections')}</a>}
                {wa && <a className="btn btn-wa" href={wa} target="_blank" rel="noopener noreferrer"><WhatsappIcon size={18} />{t(locale, 'web.chatWhatsapp')}</a>}
              </div>
              <SocialLinks c={c} className="site-social site-social-light" />
            </div>
            <ContactForm locale={locale} />
          </div>
          {embed && <div className="contact-map" style={{ marginTop: "1.5rem" }}><iframe src={embed} title={t(locale, 'web.mapTitle')} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen /></div>}
        </div></section>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
