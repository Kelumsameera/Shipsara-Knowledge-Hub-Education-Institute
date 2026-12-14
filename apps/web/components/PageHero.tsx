import type { ReactNode } from 'react';

export function PageHero({ title, lead }: { title: string; lead?: ReactNode }) {
  return (
    <section className="cms-hero"><div className="wrap cms-hero-inner"><div className="cms-hero-text">
      <p className="cms-kicker">Sipsara Knowledge Hub · සිප්සාරා</p>
      <h1>{title}</h1>
      {lead && <p className="cms-lead">{lead}</p>}
    </div></div></section>
  );
}
