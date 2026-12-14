"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  UserPlus,
  GraduationCap,
  Users,
  IdCard,
  Presentation,
  BookOpen,
  Layers,
  School,
  DoorOpen,
  CalendarRange,
  CalendarDays,
  ClipboardCheck,
  Activity,
  ScanLine,
  History,
  PencilLine,
  MonitorPlay,
  Video,
  PlaySquare,
  FolderOpen,
  Package,
  Repeat,
  FileQuestion,
  FileText,
  ClipboardList,
  Award,
  BadgeCheck,
  Wallet,
  Receipt,
  CreditCard,
  Undo2,
  Percent,
  LineChart,
  Megaphone,
  Bell,
  Send,
  MessageSquare,
  Mail,
  Globe,
  Image as ImageIcon,
  Home,
  Search as SearchIcon,
  UserCog,
  ShieldCheck,
  Building2,
  ScrollText,
  Plug,
  Settings,
  DatabaseBackup,
  Palette,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Sun,
  Moon,
  LogOut,
  UserRound,
  KeyRound,
  MonitorSmartphone,
  ArrowLeftRight,
  CheckCheck,
  CornerDownLeft,
  MessageCircle,
  LifeBuoy,
  BookMarked,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useT, setLocale } from "@/lib/i18n";
import { usePrefs } from "@/lib/theme";
import { HelpButton, OnboardingCard } from "@/components/Help";
import { api, ApiError, BRANCH_KEY, errorMessage } from "@/lib/api";
import { useToast } from "@/components/Ui";

export interface Me {
  id: string;
  displayName: string;
  activeRole: string;
  permissions: string[];
  studentId?: string;
  guardianId?: string;
  teacherId?: string;
  /** Branches this account may work with. */
  branches?: { id: string; name: string; nameSi?: string | null }[];
  roles: { branchId: string | null; role: { key: string; name: string } }[];
}
const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const can = (me: Me, p: string) => me.permissions.includes(p);

// ── Navigation ─────────────────────────────────────────────────────────────
// `soon` marks modules that are not built yet: shown greyed with a label, never as working links.
export type NavItem = {
  href: string;
  key: string;
  icon: LucideIcon;
  perm?: string | string[];
  soon?: boolean;
};
export type NavGroup = { key: string; items: NavItem[] };
const GROUP_ICON: Record<string, LucideIcon> = {
  "ui.g.students": Users,
  "ui.g.academics": BookOpen,
  "ui.g.attendance": ClipboardCheck,
  "ui.g.learning": PlaySquare,
  "ui.g.exams": FileQuestion,
  "ui.g.documents": FileText,
  "ui.g.finance": CreditCard,
  "ui.g.comms": MessageSquare,
  "ui.g.website": Globe,
  "ui.g.system": Settings,
  "ui.g.account": UserRound,
};

const STAFF: NavGroup[] = [
  {
    key: "ui.g.overview",
    items: [
      {
        href: "/admin",
        key: "nav.dashboard",
        icon: LayoutDashboard,
        perm: "students.read",
      },
    ],
  },
  {
    key: "ui.g.students",
    items: [
      {
        href: "/admin/admissions",
        key: "nav.admissions",
        icon: UserPlus,
        perm: "students.approve",
      },
      {
        href: "/admin/students",
        key: "nav.students",
        icon: GraduationCap,
        perm: "students.read",
      },
      {
        href: "/admin/parents",
        key: "ui.n.parents",
        icon: Users,
        perm: "guardians.read",
      },
      {
        href: "/admin/id-cards",
        key: "ui.n.idCards",
        icon: IdCard,
        perm: "students.manage",
      },
    ],
  },
  {
    key: "ui.g.academics",
    items: [
      {
        href: "/admin/teachers",
        key: "ui.n.teachers",
        icon: Presentation,
        perm: "teachers.read",
      },
      {
        href: "/admin/subjects",
        key: "ui.n.subjects",
        icon: BookOpen,
        perm: "academics.read",
      },
      {
        href: "/admin/grades",
        key: "ui.n.grades",
        icon: Layers,
        perm: "academics.read",
      },
      {
        href: "/admin/classes",
        key: "nav.classes",
        icon: School,
        perm: "classes.read",
      },
      {
        href: "/admin/classrooms",
        key: "ui.n.classrooms",
        icon: DoorOpen,
        perm: "academics.read",
      },
      {
        href: "/admin/years",
        key: "ui.n.years",
        icon: CalendarRange,
        perm: "academics.read",
      },
      {
        href: "/admin/timetable",
        key: "ui.n.timetable",
        icon: CalendarDays,
        perm: "classes.read",
      },
    ],
  },
  {
    key: "ui.g.attendance",
    items: [
      {
        href: "/visits", key: "visits.title", icon: Activity, perm: "visits.read",
      },
      {
        href: "/admin/attendance/manual",
        key: "ui.n.manualAttendance",
        icon: ClipboardCheck,
        perm: ["attendance.scan", "attendance.correct"],
      },
      {
        href: "/admin/attendance",
        key: "ui.n.liveMonitor",
        icon: Activity,
        perm: "attendance.read",
      },
      {
        href: "/scan",
        key: "nav.scan",
        icon: ScanLine,
        perm: "attendance.scan",
      },
      {
        href: "/admin/attendance/history",
        key: "ui.n.history",
        icon: History,
        perm: "attendance.read",
      },
      {
        href: "/admin/attendance/reports",
        key: "ui.n.attendanceReports",
        icon: LineChart,
        perm: "attendance.read",
      },
      {
        href: "/admin/attendance/corrections",
        key: "ui.n.corrections",
        icon: PencilLine,
        perm: "attendance.correct",
      },
    ],
  },
  {
    key: "ui.g.learning",
    items: [
      {
        href: "/admin/online",
        key: "ui.n.zoom",
        icon: Video,
        perm: "zoom.manage",
      },
      {
        href: "/teacher/courses",
        key: "nav.recordedCourses",
        icon: PlaySquare,
        perm: "courses.manage",
      },
      {
        href: "/admin/resources",
        key: "ui.n.resources",
        icon: FolderOpen,
        perm: "resources.manage",
      },
      {
        href: "/admin/packages",
        key: "ui.n.packages",
        icon: Package,
        perm: "packages.manage",
      },
      {
        href: "/admin/subscriptions",
        key: "ui.n.subscriptions",
        icon: Repeat,
        perm: "subscriptions.read",
      },
    ],
  },
  {
    key: "ui.g.exams",
    items: [
      {
        href: "/admin/question-bank",
        key: "ui.n.questionBank",
        icon: FileQuestion,
        perm: "exams.manage",
      },
      {
        href: "/admin/exams",
        key: "nav.exams",
        icon: FileText,
        perm: "exams.read",
      },
      {
        href: "/admin/assignments",
        key: "nav.assignments",
        icon: ClipboardList,
        perm: "assignments.manage",
      },
      {
        href: "/admin/exams?status=PUBLISHED",
        key: "ui.n.results",
        icon: Award,
        perm: "results.publish",
      },
      {
        href: "/admin/certificates",
        key: "ui.n.certificates",
        icon: BadgeCheck,
        perm: "certificates.issue",
      },
    ],
  },
  {
    key: "ui.g.documents",
    items: [
      {
        href: "/admin/documents",
        key: "ui.n.documents",
        icon: Palette,
        perm: ["documents.view", "documents.template.edit"],
      },
    ],
  },
  {
    key: "ui.g.finance",
    items: [
      {
        href: "/admin/finance",
        key: "ui.n.finOverview",
        icon: Wallet,
        perm: ["finance.read", "finance.collect"],
      },
      {
        href: "/admin/invoices",
        key: "ui.n.invoices",
        icon: Receipt,
        perm: "finance.read",
      },
      {
        href: "/admin/payments",
        key: "ui.n.payments",
        icon: CreditCard,
        perm: "finance.read",
      },
      {
        href: "/admin/refunds",
        key: "ui.n.refunds",
        icon: Undo2,
        perm: "finance.refund.request",
      },
      {
        href: "/admin/discounts",
        key: "ui.n.discounts",
        icon: Percent,
        perm: "packages.manage",
      },
      {
        href: "/admin/finance-reports",
        key: "ui.n.finReports",
        icon: LineChart,
        perm: "finance.read",
      },
    ],
  },
  {
    key: "ui.g.comms",
    items: [
      {
        href: "/admin/announcements",
        key: "ui.n.announcements",
        icon: Megaphone,
        perm: "announcements.manage",
      },
      { href: "/notifications", key: "nav.notifications", icon: Bell },
      {
        href: "/admin/notifications",
        key: "ui.n.delivery",
        icon: Send,
        perm: "notifications.send",
      },
      {
        href: "/admin/sms",
        key: "ui.n.smsHistory",
        icon: MessageSquare,
        perm: "notifications.send",
      },
      {
        href: "/admin/email",
        key: "ui.n.emailHistory",
        icon: Mail,
        perm: "notifications.send",
      },
      {
        href: "/support",
        key: "sp.title",
        icon: MessageCircle,
        perm: "support.handle",
      },
    ],
  },
  {
    key: "ui.g.website",
    items: [
      {
        href: "/admin/pages",
        key: "ui.n.pages",
        icon: Globe,
        perm: "cms.manage",
      },
      {
        href: "/admin/site",
        key: "web.siteAdmin",
        icon: ImageIcon,
        perm: "cms.manage",
      },
      {
        href: "/admin/messages",
        key: "adm.msgs",
        icon: Mail,
        perm: "cms.manage",
      },
      {
        href: "/admin/media",
        key: "ui.n.media",
        icon: ImageIcon,
        perm: "cms.manage",
      },
      {
        href: "/admin/homepage",
        key: "ui.n.homepage",
        icon: Home,
        perm: "cms.manage",
      },
      {
        href: "/admin/seo",
        key: "ui.n.seo",
        icon: SearchIcon,
        perm: "settings.manage",
      },
      {
        href: "/admin/documentation",
        key: "hc.adm.title",
        icon: BookMarked,
        perm: "docs.manage",
      },
    ],
  },
  {
    key: "ui.g.system",
    items: [
      {
        href: "/admin/users",
        key: "ui.n.users",
        icon: UserCog,
        perm: "users.read",
      },
      {
        href: "/admin/roles",
        key: "ui.n.roles",
        icon: ShieldCheck,
        perm: "roles.manage",
      },
      {
        href: "/admin/branches",
        key: "ui.n.branches",
        icon: Building2,
        perm: "branches.manage",
      },
      {
        href: "/admin/audit",
        key: "ui.n.audit",
        icon: ScrollText,
        perm: "audit.read",
      },
      {
        href: "/settings/integrations",
        key: "ui.n.integrations",
        icon: Plug,
        perm: "integrations.manage",
      },
      { href: "/settings", key: "ui.n.settings", icon: Settings },
      {
        href: "/admin/system",
        key: "sh.title",
        icon: Activity,
        perm: "settings.manage",
      },
      {
        href: "/admin/backup",
        key: "ui.n.backup",
        icon: DatabaseBackup,
        perm: "backups.manage",
      },
      { href: "/help", key: "hc.menu", icon: LifeBuoy },
    ],
  },
];
const ACCOUNT: NavGroup = {
  key: "ui.g.account",
  items: [
    { href: "/settings/appearance", key: "ui.n.appearance", icon: Palette },
    { href: "/settings", key: "ui.s.title", icon: Settings },
    { href: "/help", key: "hc.menu", icon: LifeBuoy },
  ],
};

// Students and parents get a short, flat menu: no admin complexity.
const SIMPLE: Record<string, NavGroup[]> = {
  STUDENT: [
    {
      key: "",
      items: [
        { href: "/student", key: "nav.home", icon: LayoutDashboard },
        {
          href: "/student/timetable",
          key: "nav.myClasses",
          icon: CalendarDays,
        },
        {
          href: "/student/online",
          key: "nav.onlineClasses",
          icon: MonitorPlay,
        },
        {
          href: "/student/courses",
          key: "nav.recordedCourses",
          icon: PlaySquare,
        },
        { href: "/student/exams", key: "nav.exams", icon: FileText },
        {
          href: "/student/assignments",
          key: "nav.assignments",
          icon: ClipboardList,
        },
        { href: "/student/results", key: "nav.results", icon: Award },
        {
          href: "/student/attendance",
          key: "nav.attendance",
          icon: ClipboardCheck,
        },
        { href: "/student/payments", key: "nav.payments", icon: Wallet },
        { href: "/notifications", key: "nav.notifications", icon: Bell },
        { href: "/support", key: "sp.title", icon: MessageCircle },
      ],
    },
    ACCOUNT,
  ],
  PARENT: [
    {
      key: "",
      items: [
        { href: "/parent", key: "nav.home", icon: LayoutDashboard },
        {
          href: "/parent/attendance",
          key: "nav.attendance",
          icon: ClipboardCheck,
        },
        { href: "/parent/timetable", key: "nav.schedule", icon: CalendarDays },
        { href: "/parent/online", key: "nav.onlineClasses", icon: MonitorPlay },
        { href: "/parent/results", key: "nav.results", icon: Award },
        { href: "/parent/payments", key: "nav.payments", icon: Wallet },
        { href: "/notifications", key: "nav.notifications", icon: Bell },
        { href: "/support", key: "sp.title", icon: MessageCircle },
      ],
    },
    ACCOUNT,
  ],
  TEACHER: [
    {
      key: "",
      items: [
        { href: "/teacher", key: "web.myTeaching", icon: CalendarDays },
        {
          href: "/teacher/courses",
          key: "lms.authoring",
          icon: PlaySquare,
          perm: "courses.manage",
        },
        {
          href: "/teacher/online",
          key: "nav.onlineClasses",
          icon: MonitorPlay,
          perm: "zoom.manage",
        },
        { href: "/scan", key: "nav.scan", icon: ScanLine },
        {
          href: "/admin/attendance/manual",
          key: "ui.n.manualAttendance",
          icon: ClipboardCheck,
        },
        {
          href: "/admin/attendance",
          key: "nav.attendance",
          icon: Activity,
        },
        {
          href: "/admin/attendance/reports",
          key: "ui.n.attendanceReports",
          icon: LineChart,
        },
        {
          href: "/admin/exams",
          key: "nav.exams",
          icon: FileText,
          perm: "exams.read",
        },
        {
          href: "/admin/question-bank",
          key: "ui.n.questionBank",
          icon: FileQuestion,
          perm: "exams.manage",
        },
        {
          href: "/admin/assignments",
          key: "nav.assignments",
          icon: ClipboardList,
          perm: "assignments.manage",
        },
        {
          href: "/admin/announcements",
          key: "ui.n.announcements",
          icon: Megaphone,
          perm: "announcements.manage",
        },
        { href: "/notifications", key: "nav.notifications", icon: Bell },
      ],
    },
    ACCOUNT,
  ],
};

const allowed = (me: Me, i: NavItem) =>
  !i.perm ||
  (Array.isArray(i.perm)
    ? i.perm.some((p) => me.permissions.includes(p))
    : me.permissions.includes(i.perm));
export function navGroupsFor(me: Me): NavGroup[] {
  const role =
    me.activeRole === "ASSISTANT_TEACHER" ? "TEACHER" : me.activeRole;
  const groups = SIMPLE[role] ?? STAFF;
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => allowed(me, i)) }))
    .filter((g) => g.items.length);
}
/** Kept for existing callers: flat list of working links for a role. */
export const navFor = (role: string) =>
  (SIMPLE[role === "ASSISTANT_TEACHER" ? "TEACHER" : role] ?? STAFF)
    .flatMap((g) => g.items)
    .filter((i) => !i.soon);
export function homeFor(role: string) {
  if (role === "STUDENT") return "/student";
  if (role === "PARENT") return "/parent";
  if (role === "TEACHER" || role === "ASSISTANT_TEACHER") return "/teacher";
  if (role === "ATTENDANCE_OFFICER") return "/scan";
  // The dashboard needs students.read, which this role does not have.
  if (role === "CONTENT_MANAGER") return "/admin/pages";
  return "/admin";
}
function activeItem(groups: NavGroup[], path: string) {
  let best: { g: NavGroup; i: NavItem } | null = null;
  for (const g of groups)
    for (const i of g.items) {
      if (i.soon) continue;
      if (
        (path === i.href || path.startsWith(i.href + "/")) &&
        (!best || i.href.length > best.i.href.length)
      )
        best = { g, i };
    }
  return best;
}
function useOutside(
  ref: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  open: boolean,
) {
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [ref, onClose, open]);
}
const initials = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";
const roleLabel = (k: string) =>
  k
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

/**
 * Ends the session and only then leaves the page. The session cookies can be cleared by the API alone, so after a
 * failed request the user is still signed in: they stay here, see why, and can try again.
 */
export function useSignOut() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  return async (path: "/auth/logout" | "/auth/logout-all" = "/auth/logout") => {
    try {
      await api(path, { method: "POST" });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) {
        toast(
          false,
          t(path === "/auth/logout" ? "ui.signOutFailed" : "ui.p.revokeAllFailed"),
        );
        return;
      }
    }
    try { localStorage.removeItem("skh_signed_in"); } catch {}
    router.replace("/login");
  };
}

// ── Sidebar ────────────────────────────────────────────────────────────────
function AdminSidebar({
  me,
  groups,
  path,
  onNavigate,
}: {
  me: Me;
  groups: NavGroup[];
  path: string;
  onNavigate: () => void;
}) {
  const t = useT();
  const { prefs, update } = usePrefs();
  const signOut = useSignOut();
  const [filter, setFilter] = useState("");
  // One section is open at a time: the current page's, until another is picked ("" = all shut).
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [path]);
  const f = filter.trim().toLowerCase();
  const shown = f
    ? groups
        .map((g) => ({
          ...g,
          items: g.items.filter((i) => t(i.key).toLowerCase().includes(f)),
        }))
        .filter((g) => g.items.length)
    : groups;
  const current = activeItem(groups, path);
  // A section with a single page is shown as that page, with nothing to open.
  const isFlat = (g: NavGroup) =>
    !g.key || groups.find((x) => x.key === g.key)?.items.length === 1;
  const showFind = groups.reduce((n, g) => n + g.items.length, 0) > 12;
  return (
    <aside className="sb" aria-label={t("web.menu")}>
      <Link
        href={homeFor(me.activeRole)}
        className="sb-brand"
        onClick={onNavigate}
      >
        <img
          className="logo-wide"
          src="/brand/logo.png"
          alt="Sipsara Knowledge Hub"
        />
        <img
          className="logo-icon"
          src="/brand/logo.png"
          alt="Sipsara Knowledge Hub"
        />
        <span className="sb-slogan" lang="si">හීන විතරක් අරන් එන්න</span>
      </Link>
      {showFind && (
        <div className="sb-find">
          <div style={{ position: "relative" }}>
            <SearchIcon size={15} className="ic" aria-hidden />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t("ui.findMenu")}
              aria-label={t("ui.findMenu")}
            />
          </div>
        </div>
      )}
      <nav className="sb-nav">
        {shown.map((g) => {
          const flat = isFlat(g);
          const active = current?.g.key === g.key;
          const open = flat || !!f || (picked === null ? active : picked === g.key);
          const GroupIcon = GROUP_ICON[g.key] ?? Layers;
          const id = `sb-${g.key.replace(/\W/g, "-")}`;
          return (
            <div
              key={g.key || "main"}
              className="sb-group"
              data-open={open}
              data-active={active}
              data-flat={flat}
            >
              {!flat && (
                <button
                  type="button"
                  onClick={() => setPicked(open ? "" : g.key)}
                  aria-expanded={open}
                  aria-controls={id}
                >
                  <GroupIcon size={20} aria-hidden />
                  <span>{t(g.key)}</span>
                  <ChevronDown size={16} className="chev" aria-hidden />
                </button>
              )}
              {/* Always rendered: the collapsed rail shows every page as an icon. */}
              <div className="sb-sub" id={id}>
                {g.items.map((i) => {
                  const Icon = i.icon;
                  if (i.soon)
                    return (
                      <span
                        key={i.href}
                        className="sb-item soon"
                        aria-disabled="true"
                        title={t("ui.soonTitle")}
                      >
                        <Icon size={18} aria-hidden />
                        <span className="lbl">{t(i.key)}</span>
                        <span className="tag">{t("ui.soon")}</span>
                        <span className="tip" role="tooltip">
                          {t(i.key)} · {t("ui.soon")}
                        </span>
                      </span>
                    );
                  return (
                    <Link
                      key={i.href}
                      href={i.href}
                      className="sb-item"
                      aria-current={current?.i === i ? "page" : undefined}
                      onClick={onNavigate}
                    >
                      <Icon size={18} aria-hidden />
                      <span className="lbl">{t(i.key)}</span>
                      <span className="tip" role="tooltip">
                        {t(i.key)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sb-logout">
        <button type="button" onClick={() => void signOut()} aria-label={t("ui.signOut")}>
          <LogOut size={18} aria-hidden />
          <span className="lbl">{t("ui.signOut")}</span>
        </button>
      </div>
      <div className="sb-foot collapse-btn">
        <button
          type="button"
          onClick={() => update({ sidebarCollapsed: !prefs.sidebarCollapsed })}
          aria-label={
            prefs.sidebarCollapsed ? t("ui.expand") : t("ui.collapse")
          }
        >
          {prefs.sidebarCollapsed ? (
            <PanelLeftOpen size={18} aria-hidden />
          ) : (
            <PanelLeftClose size={18} aria-hidden />
          )}
          <span className="lbl">
            {prefs.sidebarCollapsed ? t("ui.expand") : t("ui.collapse")}
          </span>
        </button>
      </div>
    </aside>
  );
}

// ── Command palette / global search ───────────────────────────────────────
type Hit = {
  group: string;
  label: string;
  sub?: string;
  href: string;
  icon: LucideIcon;
};
function CommandPalette({
  me,
  groups,
  onClose,
}: {
  me: Me;
  groups: NavGroup[];
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  const pages: Hit[] = useMemo(
    () =>
      groups.flatMap((g) =>
        g.items
          .filter((i) => !i.soon)
          .map((i) => ({
            group: t("ui.sPages"),
            label: t(i.key),
            sub: g.key ? t(g.key) : undefined,
            href: i.href,
            icon: i.icon,
          })),
      ),
    [groups, t],
  );
  const staff = !["STUDENT", "PARENT"].includes(me.activeRole);
  useEffect(() => {
    const term = q.trim();
    if (!staff || term.length < 2) {
      setRemote([]);
      return;
    }
    setBusy(true);
    const h = setTimeout(async () => {
      try {
        const r = await api<any>(`/search?q=${encodeURIComponent(term)}`);
        const si = locale === "si";
        const d = r.data;
        setRemote([
          ...d.students.map((s: any) => ({
            group: t("ui.sStudents"),
            label: (si && s.fullNameSi) || s.fullNameEn,
            sub: s.studentNo ?? "",
            href: `/admin/students?q=${encodeURIComponent(s.studentNo ?? s.fullNameEn)}`,
            icon: GraduationCap,
          })),
          ...d.classes.map((c: any) => ({
            group: t("ui.sClasses"),
            label: (si && c.nameSi) || c.nameEn,
            sub: c.code,
            href: `/admin/classes?q=${encodeURIComponent(c.code)}`,
            icon: School,
          })),
          ...d.teachers.map((x: any) => ({
            group: t("ui.sTeachers"),
            label: x.fullName,
            href: `/admin/classes`,
            icon: Presentation,
          })),
          ...d.invoices.map((x: any) => ({
            group: t("ui.sInvoices"),
            label: x.number,
            sub: x.status,
            href: `/admin/finance?q=${encodeURIComponent(x.number)}`,
            icon: Receipt,
          })),
          ...d.courses.map((x: any) => ({
            group: t("ui.sCourses"),
            label: (si && x.titleSi) || x.titleEn,
            href: `/teacher/courses`,
            icon: PlaySquare,
          })),
        ]);
      } catch {
        setRemote([]);
      }
      setBusy(false);
    }, 250);
    return () => clearTimeout(h);
  }, [q, staff, locale, t]);
  const term = q.trim().toLowerCase();
  const hits = [
    ...(term
      ? pages.filter(
          (p) =>
            p.label.toLowerCase().includes(term) ||
            p.sub?.toLowerCase().includes(term),
        )
      : pages.slice(0, 8)),
    ...remote,
  ];
  useEffect(() => {
    setIdx(0);
  }, [q, remote.length]);
  const go = (h: Hit) => {
    onClose();
    router.push(h.href);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIdx((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && hits[idx]) {
      e.preventDefault();
      go(hits[idx]);
    } else if (e.key === "Escape") onClose();
  };
  let last = "";
  return (
    <div
      className="cmdk-back"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cmdk"
        role="dialog"
        aria-modal="true"
        aria-label={t("ui.search")}
      >
        <div className="cmdk-in">
          <SearchIcon
            size={18}
            aria-hidden
            style={{ color: "var(--muted-fg)" }}
          />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={t("ui.searchPlaceholder")}
            aria-label={t("ui.search")}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={hits[idx] ? `cmdk-${idx}` : undefined}
          />
          <span className="kbd">Esc</span>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox">
          {hits.map((h, i) => {
            const head =
              h.group !== last ? (
                <div className="cmdk-sec" role="presentation">
                  {h.group}
                </div>
              ) : null;
            last = h.group;
            const Icon = h.icon;
            return (
              <div key={`${h.group}${h.href}${i}`}>
                {head}
                <button
                  id={`cmdk-${i}`}
                  role="option"
                  aria-selected={i === idx}
                  className="pop-item"
                  data-active={i === idx}
                  onMouseEnter={() => setIdx(i)}
                  onClick={() => go(h)}
                >
                  <Icon
                    size={16}
                    aria-hidden
                    style={{ color: "var(--muted-fg)" }}
                  />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {h.label}
                    {h.sub && <small>{h.sub}</small>}
                  </span>
                  {i === idx && (
                    <CornerDownLeft
                      size={14}
                      aria-hidden
                      style={{ color: "var(--muted-fg)" }}
                    />
                  )}
                </button>
              </div>
            );
          })}
          {!hits.length && (
            <div className="empty">
              {busy
                ? t("ui.searching")
                : term.length < 2 && staff
                  ? t("ui.searchHint")
                  : t("ui.noResults")}
            </div>
          )}
          {busy && hits.length > 0 && (
            <div className="cmdk-sec">{t("ui.searching")}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Notifications popover ─────────────────────────────────────────────────
function NotificationPopover() {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const load = useCallback(
    () =>
      api<any[]>("/notifications?pageSize=8")
        .then((r) => {
          setItems(r.data);
          setUnread(r.meta?.unread ?? 0);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    [],
  );
  // Live updates over Server-Sent Events; if the stream cannot be used, poll every 60 s instead.
  useEffect(() => {
    load();
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let fails = 0;
    let stopped = false;
    let last = "";
    const startPolling = () => {
      poll ??= setInterval(() => {
        if (document.visibilityState === "visible") load();
      }, 60_000);
    };
    const connect = () => {
      if (stopped || typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      es = new EventSource("/api/v1/notifications/stream", {
        withCredentials: true,
      });
      es.addEventListener("notifications", (e) => {
        fails = 0;
        if (poll) {
          clearInterval(poll);
          poll = null;
        }
        const d = JSON.parse((e as MessageEvent).data);
        setUnread(d.unread);
        if (d.latest !== last) {
          if (last) load();
          last = d.latest;
        }
      });
      // Token expired or stream dropped: refresh the session via a normal API call, then reconnect with backoff.
      const reconnect = () => {
        es?.close();
        es = null;
        fails++;
        startPolling();
        if (fails <= 6)
          retry = setTimeout(
            () => {
              load().finally(connect);
            },
            Math.min(60_000, 2_000 * 2 ** fails),
          );
      };
      es.addEventListener("expired", reconnect);
      es.onerror = reconnect;
    };
    connect();
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
      if (retry) clearTimeout(retry);
    };
  }, [load]);
  useOutside(ref, () => setOpen(false), open);
  const markAll = async () => {
    await api("/notifications/read-all", { method: "POST" }).catch(() => {});
    load();
  };
  const read = async (id: string) => {
    await api(`/notifications/${id}/read`, { method: "POST" }).catch(() => {});
    load();
  };
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className="icon-btn"
        aria-label={`${t("ui.notifications")}${unread ? ` — ${t("ui.unreadN", { n: unread })}` : ""}`}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
      >
        <Bell size={19} aria-hidden />
        {unread > 0 && (
          <span className="dot">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <div className="pop" role="dialog" aria-label={t("ui.notifications")}>
          <div className="pop-h">
            <span>{t("ui.notifications")}</span>
            {unread > 0 && (
              <button
                type="button"
                className="linklike"
                style={{
                  fontSize: ".8rem",
                  display: "inline-flex",
                  gap: 4,
                  alignItems: "center",
                }}
                onClick={markAll}
              >
                <CheckCheck size={14} aria-hidden />
                {t("ui.markAll")}
              </button>
            )}
          </div>
          <div className="pop-list">
            {items.length === 0 && failed && (
              <div className="empty" role="alert">
                {t("errors.generic")}
              </div>
            )}
            {items.length === 0 && !failed && (
              <div className="empty">
                <Bell size={22} aria-hidden />
                {t("ui.noNotifications")}
              </div>
            )}
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                className="pop-item"
                onClick={() => !n.readAt && read(n.id)}
                style={{ alignItems: "flex-start" }}
              >
                <span
                  className="unread"
                  style={{
                    marginTop: 7,
                    visibility: n.readAt ? "hidden" : "visible",
                  }}
                  aria-hidden
                />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b
                    style={{
                      fontWeight: n.readAt ? 500 : 650,
                      display: "block",
                    }}
                  >
                    {n.title}
                  </b>
                  <small>{n.body}</small>
                  <small>
                    {new Date(n.createdAt).toLocaleString(
                      locale === "si" ? "si-LK" : "en-LK",
                      {
                        timeZone: "Asia/Colombo",
                        dateStyle: "medium",
                        timeStyle: "short",
                      },
                    )}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <div style={{ borderTop: "1px solid var(--border)" }}>
            <Link
              href="/notifications"
              className="pop-item"
              style={{ justifyContent: "center", fontWeight: 600 }}
              onClick={() => setOpen(false)}
            >
              {t("ui.viewAll")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Profile menu ──────────────────────────────────────────────────────────
function UserProfileMenu({ me }: { me: Me }) {
  const t = useT();
  const toast = useToast();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  const roleKeys = [...new Set(me.roles.map((r) => r.role.key))];
  async function switchRole(role: string) {
    try {
      await api("/auth/switch-role", { method: "POST", body: { role } });
      location.href = homeFor(role);
    } catch (e) {
      toast(false, errorMessage(e, t));
    }
  }
  const Item = ({
    href,
    icon: Icon,
    label,
  }: {
    href: string;
    icon: LucideIcon;
    label: string;
  }) => (
    <Link
      href={href}
      className="pop-item"
      role="menuitem"
      onClick={() => setOpen(false)}
    >
      <Icon size={16} aria-hidden />
      {label}
    </Link>
  );
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className="menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        aria-label={t("ui.account")}
      >
        <span className="avatar" aria-hidden>
          {initials(me.displayName)}
        </span>
        <span className="who">
          <b>{me.displayName}</b>
          <small>{roleLabel(me.activeRole)}</small>
        </span>
        <ChevronDown
          size={15}
          aria-hidden
          style={{ color: "var(--muted-fg)" }}
        />
      </button>
      {open && (
        <div className="pop" role="menu" style={{ width: 260 }}>
          <div className="pop-h" style={{ display: "block" }}>
            <b style={{ display: "block" }}>{me.displayName}</b>
            <small className="muted" style={{ fontWeight: 500 }}>
              {roleLabel(me.activeRole)}
            </small>
          </div>
          <div style={{ padding: ".25rem 0" }}>
            <Item
              href="/settings/profile"
              icon={UserRound}
              label={t("ui.profile")}
            />
            <Item href="/settings" icon={Settings} label={t("ui.s.title")} />
            <Item
              href="/settings/appearance"
              icon={Palette}
              label={t("ui.appearance")}
            />
            <Item
              href="/settings/security"
              icon={KeyRound}
              label={t("ui.changePassword")}
            />
            <Item
              href="/settings/security"
              icon={MonitorSmartphone}
              label={t("ui.sessions")}
            />
            {roleKeys.length > 1 && (
              <>
                <div className="pop-sep" />
                <div
                  className="cmdk-sec"
                  style={{ display: "flex", gap: 6, alignItems: "center" }}
                >
                  <ArrowLeftRight size={13} aria-hidden />
                  {t("ui.switchRole")}
                </div>
                {roleKeys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="menuitemradio"
                    aria-checked={k === me.activeRole}
                    className="pop-item"
                    onClick={() => switchRole(k)}
                    disabled={k === me.activeRole}
                  >
                    <span
                      className="unread"
                      style={{
                        visibility: k === me.activeRole ? "visible" : "hidden",
                      }}
                      aria-hidden
                    />
                    {roleLabel(k)}
                  </button>
                ))}
              </>
            )}
            <div className="pop-sep" />
            <button
              type="button"
              role="menuitem"
              className="pop-item"
              onClick={() => void signOut()}
              style={{ color: "var(--danger)" }}
            >
              <LogOut size={16} aria-hidden />
              {t("ui.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Narrows lists and dashboards to one branch. Hidden when the user can see only one branch. */
function BranchSelector({ me }: { me: any }) {
  const t = useT();
  const l = useLocale();
  const branches: { id: string; name: string; nameSi?: string | null }[] =
    useMemo(() => me.branches ?? [], [me.branches]);
  const [cur, setCur] = useState<string>("");
  useEffect(() => {
    const v = localStorage.getItem(BRANCH_KEY) ?? "";
    if (v && !branches.some((b) => b.id === v)) {
      localStorage.removeItem(BRANCH_KEY);
      setCur("");
    } else setCur(v);
  }, [branches]);
  if (branches.length < 2) return null;
  function pick(v: string) {
    if (v) localStorage.setItem(BRANCH_KEY, v);
    else localStorage.removeItem(BRANCH_KEY);
    window.location.reload();
  }
  return (
    <label className="branch-sel">
      <Building2 size={16} aria-hidden />
      <span className="sr-only">{t("ui.branch")}</span>
      <select
        value={cur}
        onChange={(e) => pick(e.target.value)}
        aria-label={t("ui.branch")}
      >
        {me.branchWide && <option value="">{t("ui.allBranches")}</option>}
        {!me.branchWide && <option value="">{t("ui.myBranches")}</option>}
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {l === "si" ? b.nameSi || b.name : b.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function ThemeToggle() {
  const t = useT();
  const { prefs, update } = usePrefs();
  const dark = prefs.theme === "dark" || prefs.theme === "midnight";
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => update({ theme: dark ? "light" : "dark" })}
      aria-label={dark ? t("ui.themeToLight") : t("ui.themeToDark")}
      title={dark ? t("ui.themeToLight") : t("ui.themeToDark")}
    >
      {dark ? <Sun size={19} aria-hidden /> : <Moon size={19} aria-hidden />}
    </button>
  );
}
function LanguageSwitcher() {
  const locale = useLocale();
  const other = locale === "si" ? "en" : "si";
  return (
    <button
      type="button"
      className="icon-btn"
      style={{
        width: "auto",
        padding: "0 .6rem",
        fontWeight: 650,
        fontSize: ".85rem",
      }}
      lang={other}
      onClick={() => setLocale(other)}
      aria-label={other === "en" ? "Switch to English" : "සිංහලට මාරු වන්න"}
    >
      {other === "en" ? "EN" : "සිං"}
    </button>
  );
}

function Breadcrumbs({
  groups,
  path,
  title,
}: {
  groups: NavGroup[];
  path: string;
  title: string;
}) {
  const t = useT();
  const cur = activeItem(groups, path);
  const crumbs: { label: string; href?: string }[] = [];
  if (cur?.g.key) crumbs.push({ label: t(cur.g.key) });
  if (cur && cur.i.href !== path)
    crumbs.push({ label: t(cur.i.key), href: cur.i.href });
  crumbs.push({ label: title });
  return (
    <nav className="crumbs" aria-label={t("ui.breadcrumbs")}>
      {crumbs.map((c, i) => (
        <span key={i} style={{ display: "contents" }}>
          {i > 0 && <ChevronRight size={14} aria-hidden />}
          {i === crumbs.length - 1 ? (
            <span aria-current="page">{c.label}</span>
          ) : c.href ? (
            <Link href={c.href}>{c.label}</Link>
          ) : (
            <span>{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

// ── Shell ─────────────────────────────────────────────────────────────────
export function PortalShell({
  title,
  subtitle,
  actions,
  children,
  roles,
  showPageHead = true,
  help,
}: {
  title: string;
  /** Contextual help key (see HELP_CONTEXTS in @skh/config): shows a (?) button next to the title. */
  help?: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  roles?: string[];
  showPageHead?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const { prefs, syncFromAccount } = usePrefs();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    api<Me>("/auth/me")
      .then((r) => {
        if (roles && !roles.includes(r.data.activeRole))
          router.replace(homeFor(r.data.activeRole));
        else { setMe(r.data); setFailed(null); try { localStorage.setItem("skh_signed_in", "1"); } catch {} }
      })
      .catch((e) => {
        // Only a refused session means "signed out". After a lost connection or a server error the user stays here.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403))
          router.replace(`/login?next=${encodeURIComponent(path)}`);
        else setFailed(e);
      });
  }, [path, roles, router, attempt]);
  // Pull account preferences once per session so other devices' changes apply here.
  useEffect(() => {
    if (me && !sessionStorage.getItem("skh_prefs_synced")) {
      sessionStorage.setItem("skh_prefs_synced", "1");
      syncFromAccount();
    }
  }, [me, syncFromAccount]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    setDrawer(false);
  }, [path]);
  const groups = useMemo(() => (me ? navGroupsFor(me) : []), [me]);
  if (!me)
    return (
      <div className="app" data-collapsed={prefs.sidebarCollapsed}>
        <aside className="sb" aria-hidden />
        <main id="main" className="content" aria-busy={!failed}>
          {failed ? (
            <div className="alert alert-bad" role="alert">
              {failed instanceof ApiError ? errorMessage(failed, t) : t("ui.loadFailed")}{" "}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => { setFailed(null); setAttempt((n) => n + 1); }}
              >
                {t("actions.retry")}
              </button>
            </div>
          ) : (<>
          <div
            className="skel"
            style={{ height: 28, width: 220, marginBottom: 16 }}
          />
          <div className="kpis">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skel" style={{ height: 96 }} />
            ))}
          </div>
          </>)}
        </main>
      </div>
    );
  return (
    <MeCtx.Provider value={me}>
      <div
        className="app"
        data-collapsed={prefs.sidebarCollapsed}
        data-drawer={drawer}
      >
        <AdminSidebar
          me={me}
          groups={groups}
          path={path}
          onNavigate={() => setDrawer(false)}
        />
        <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
          <header className="hd">
            <button
              type="button"
              className="icon-btn drawer-btn"
              onClick={() => setDrawer(!drawer)}
              aria-label={drawer ? t("ui.closeMenu") : t("ui.openMenu")}
              aria-expanded={drawer}
            >
              {drawer ? (
                <X size={20} aria-hidden />
              ) : (
                <Menu size={20} aria-hidden />
              )}
            </button>
            <Breadcrumbs groups={groups} path={path} title={title} />
            <button
              type="button"
              className="search-trigger"
              onClick={() => setPalette(true)}
              aria-label={t("ui.search")}
              aria-keyshortcuts="Control+K Meta+K"
            >
              <SearchIcon size={16} aria-hidden />
              <span className="st-label">{t("ui.search")}…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <BranchSelector me={me} />
            <Link href="/" className="icon-btn site-home-btn" aria-label={t("ui.viewWebsite")} title={t("ui.viewWebsite")}>
              <Home size={18} aria-hidden />
              <span className="site-home-label">{t("ui.viewWebsite")}</span>
            </Link>
            <Link href="/help" className="icon-btn" aria-label={t("hc.menu")} title={t("hc.menu")}>
              <LifeBuoy size={18} aria-hidden />
            </Link>
            <LanguageSwitcher />
            <ThemeToggle />
            <NotificationPopover />
            <UserProfileMenu me={me} />
          </header>
          <main id="main" className="content">
            {showPageHead && (
              <div className="page-head">
                <div>
                  <h1 className="page-title-help">{title}{help && <HelpButton ctx={help} />}</h1>
                  {subtitle && <p>{subtitle}</p>}
                </div>
                {actions && <div className="actions">{actions}</div>}
              </div>
            )}
            {path === homeFor(me.activeRole) && <OnboardingCard role={me.activeRole} />}
            {children}
          </main>
        </div>
        {palette && (
          <CommandPalette
            me={me}
            groups={groups}
            onClose={() => setPalette(false)}
          />
        )}
      </div>
    </MeCtx.Provider>
  );
}
