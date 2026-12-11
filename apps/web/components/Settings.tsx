"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  UserRound,
  ShieldCheck,
  Palette,
  Building2,
  Brush,
  BookOpen,
  ClipboardCheck,
  Bell,
  Plug,
  UserCog,
  DatabaseBackup,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useT } from "@/lib/i18n";
import { PortalShell, useMe } from "./Portal";

// Personal sections work for everyone. Institute sections are listed only for users with the permission,
// and are marked as not built yet rather than shown as working forms.
type Sec = {
  href: string;
  key: string;
  icon: LucideIcon;
  perm?: string;
  ready?: boolean;
};
const SECTIONS: Sec[] = [
  {
    href: "/settings/profile",
    key: "ui.s.profile",
    icon: UserRound,
    ready: true,
  },
  {
    href: "/settings/security",
    key: "ui.s.security",
    icon: ShieldCheck,
    ready: true,
  },
  {
    href: "/settings/appearance",
    key: "ui.n.appearance",
    icon: Palette,
    ready: true,
  },
  {
    href: "/settings/general",
    key: "ui.s.general",
    icon: Building2,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/branding",
    key: "ui.s.branding",
    icon: Brush,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/academic",
    key: "ui.s.academic",
    icon: BookOpen,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/finance",
    key: "ui.s.financial",
    icon: WalletCards,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/attendance",
    key: "ui.s.attendance",
    icon: ClipboardCheck,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/notifications",
    key: "ui.s.notifications",
    icon: Bell,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/security-policy",
    key: "st.securityPolicy",
    icon: ShieldCheck,
    perm: "settings.manage",
    ready: true,
  },
  {
    href: "/settings/integrations",
    key: "ui.s.integrations",
    icon: Plug,
    perm: "integrations.manage",
    ready: true,
  },
  {
    href: "/admin/users",
    key: "ui.s.users",
    icon: UserCog,
    perm: "users.read",
    ready: true,
  },
  {
    href: "/admin/backup",
    key: "ui.s.backup",
    icon: DatabaseBackup,
    perm: "backups.manage",
    ready: true,
  },
];
export function useSections() {
  const me = useMe();
  return SECTIONS.filter((s) => !s.perm || me.permissions.includes(s.perm));
}

function Nav() {
  const t = useT();
  const path = usePathname();
  const list = useSections();
  return (
    <nav className="set-nav" aria-label={t("ui.s.title")}>
      {list.map((s) =>
        s.ready ? (
          <Link
            key={s.href}
            href={s.href}
            aria-current={path === s.href ? "page" : undefined}
          >
            <s.icon size={16} aria-hidden />
            {t(s.key)}
          </Link>
        ) : (
          <span key={s.href} aria-disabled="true" title={t("ui.soonTitle")}>
            <s.icon size={16} aria-hidden />
            {t(s.key)}{" "}
            <small
              className="chip"
              style={{ fontSize: ".65rem", padding: "0 .4rem" }}
            >
              {t("ui.soon")}
            </small>
          </span>
        ),
      )}
    </nav>
  );
}
function Body({ children }: { children: React.ReactNode }) {
  return (
    <div className="set-layout">
      <Nav />
      <div style={{ minWidth: 0, display: "grid", gap: "1rem" }}>
        {children}
      </div>
    </div>
  );
}
export function SettingsShell({
  title,
  subtitle,
  children,
  help,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  help?: string;
}) {
  return (
    <PortalShell title={title} subtitle={subtitle} help={help}>
      <Body>{children}</Body>
    </PortalShell>
  );
}
