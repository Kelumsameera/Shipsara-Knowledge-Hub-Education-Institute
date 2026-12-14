'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  GraduationCap, UserPlus, Presentation, Users, CalendarDays, LogIn, LogOut, Repeat, Wallet, AlertCircle, MailWarning, FileText,
  ScanLine, ClipboardCheck, School, Video, CreditCard, Receipt, TrendingUp, TrendingDown, CheckCircle2, Palette, X, Check, DatabaseBackup, Database, Cpu, PanelLeft, PanelLeftClose, type LucideIcon,
} from 'lucide-react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { money, fmtTime, modeKey } from '@/lib/format';
import { PortalShell, useMe, can } from '@/components/Portal';
import { useLoad } from '@/components/Views';
import { errorMessage } from '@/lib/api';
import { THEMES } from '@/lib/prefs';
import { usePrefs } from '@/lib/theme';

const skel = (h: number) => <div className="skel" style={{ height: h }} />;
const Charts = {
  StackedBars: dynamic(() => import('@/components/DashboardCharts').then((m) => m.StackedBars), { ssr: false, loading: () => skel(240) }),
  TrendArea: dynamic(() => import('@/components/DashboardCharts').then((m) => m.TrendArea), { ssr: false, loading: () => skel(240) }),
  HBars: dynamic(() => import('@/components/DashboardCharts').then((m) => m.HBars), { ssr: false, loading: () => skel(200) }),
  Donut: dynamic(() => import('@/components/DashboardCharts').then((m) => m.Donut), { ssr: false, loading: () => skel(240) }),
};

function Kpi({ icon: Icon, tone, value, label, sub, href, trend }: { icon: LucideIcon; tone?: string; value: React.ReactNode; label: string; sub?: React.ReactNode; href?: string; trend?: number | null }) {
  const body = (<>
    <span className={`ico ${tone ?? ''}`} aria-hidden><Icon size={20} /></span>
    <span style={{ minWidth: 0 }}>
      <span className="l" style={{ display: 'block' }}>{label}</span>
      <span className="v" style={{ display: 'block' }}>{value}</span>
      {(sub || trend != null) && <span className="sub" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {trend != null && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: trend >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 650 }}>
          {trend >= 0 ? <TrendingUp size={13} aria-hidden /> : <TrendingDown size={13} aria-hidden />}{trend >= 0 ? '+' : ''}{trend}%</span>}
        {sub}</span>}
    </span>
  </>);
  return href ? <Link href={href} className="kpi">{body}</Link> : <div className="kpi">{body}</div>;
}
function Card({ title, link, linkLabel, className, children }: { title: string; link?: string; linkLabel?: string; className?: string; children: React.ReactNode }) {
  return <section className={`card ${className ?? ''}`} aria-label={title}><div className="card-h"><h2>{title}</h2>{link && <Link href={link}>{linkLabel}</Link>}</div>{children}</section>;
}
const Empty = ({ text, icon: Icon = CheckCircle2 }: { text: string; icon?: LucideIcon }) => <div className="empty"><Icon size={22} aria-hidden />{text}</div>;
/** Month-on-month change from two real buckets; null when there is no previous bucket to compare. */
function change(series: { month: string }[], key: string) {
  if (series.length < 2) return null;
  const a = Number((series.at(-2) as any)[key]); const b = Number((series.at(-1) as any)[key]);
  return a > 0 ? Math.round(((b - a) / a) * 100) : null;
}

function Dashboard({ days }: { days: number }) {
  const t = useT(); const l = useLocale(); const me = useMe();
  const stats = useLoad<any>('/admin/stats');
  const dash = useLoad<any>(`/admin/dashboard?days=${days}`, [days]);
  const s = stats.data; const d = dash.data;
  const err = stats.error || dash.error;
  if (err) return <div className="alert alert-bad" role="alert">{errorMessage(err, t)}</div>;
  const fin = d?.finance;
  const day = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { month: 'short', day: 'numeric' });
  const mon = (ym: string) => new Date(ym + '-01T00:00:00').toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { month: 'short' });
  const lkr = (v: number) => money(v, l);
  const when = (x: string) => new Date(x).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  const loading = !s || !d;

  const alerts = s ? [
    s.pendingApprovals > 0 && { text: t('ui.w.alertPending', { n: s.pendingApprovals }), href: '/admin/admissions', tone: 'warn' },
    s.attendanceToday.missingCheckout > 0 && { text: t('ui.w.alertMissing', { n: s.attendanceToday.missingCheckout }), href: '/admin/attendance', tone: 'warn' },
    s.notifications.failed30d > 0 && can(me, 'notifications.send') && { text: t('ui.w.alertFailed', { n: s.notifications.failed30d }), href: '/admin/notifications', tone: 'bad' },
  ].filter(Boolean) as { text: string; href: string; tone: string }[] : [];

  return (
    <>
      <div className="kpis dashboard-primary-kpis" aria-busy={loading}>
        {loading ? Array.from({ length: 4 }, (_, i) => <div key={i} className="skel" style={{ height: 96 }} />) : (<>
          <Kpi icon={GraduationCap} value={s.activeStudents} label={t('web.statStudents')} sub={t('ui.k.newRegs', { n: s.newRegistrations30d })} href="/admin/students" trend={change(d.registrationsByMonth, 'count')} />
          <Kpi icon={CalendarDays} value={s.todayClasses} label={t('web.statToday')} href="/admin/attendance" />
          <Kpi icon={UserPlus} tone="gold" value={s.pendingApprovals} label={t('web.statApplicants')} href="/admin/admissions" />
          <Kpi icon={LogIn} tone="ok" value={s.attendanceToday.checkedIn} label={t('web.statInClass')} href="/admin/attendance" />
        </>)}
      </div>
      {!loading && fin && <div className="kpis" style={{ marginTop: '.75rem' }}>
        <Kpi icon={Wallet} tone="ok" value={lkr(fin.incomeThisMonth)} label={t('ui.k.income')} sub={t('fin.netRefunds')} href="/admin/finance" trend={change(fin.incomeByMonth, 'amount')} />
        <Kpi icon={AlertCircle} tone={fin.outstanding.amount ? 'warn' : ''} value={lkr(fin.outstanding.amount)} label={t('ui.k.outstanding')} sub={t('ui.k.invoicesN', { n: fin.outstanding.invoices })} href="/admin/finance" />
        <Kpi icon={Repeat} value={fin.activeSubscriptions} label={t('ui.k.activeSubs')} href="/admin/subscriptions" />
      </div>}
      {!loading && <details className="dashboard-extra-metrics">
        <summary>{t('ui.d.moreMetrics')}</summary>
        <div className="kpis">
          <Kpi icon={Presentation} value={s.teachers} label={t('web.statTeachers')} />
          <Kpi icon={Users} value={s.parents} label={t('web.statParents')} />
          <Kpi icon={LogOut} tone={s.attendanceToday.missingCheckout ? 'warn' : ''} value={s.attendanceToday.missingCheckout} label={t('web.missingCheckout')} href="/admin/attendance" />
          <Kpi icon={FileText} value={d.upcomingExamCount} label={t('ui.k.upcomingExams')} />
          {can(me, 'notifications.send') && <Kpi icon={MailWarning} tone={s.notifications.failed30d ? 'bad' : ''} value={s.notifications.failed30d} label={t('ui.k.failed')} href="/admin/notifications" />}
        </div>
      </details>}
      <section className="dashboard-quick" aria-labelledby="dashboard-quick-title">
        <h2 id="dashboard-quick-title">{t('ui.d.quick')}</h2>
        <QuickActions />
      </section>

      <div className="dash">
        <Card title={t('ui.c.attendance')} className="w8">
          {!d ? skel(240) : d.attendanceByDay.length ? <Charts.StackedBars data={d.attendanceByDay.map((r: any) => ({ ...r, day: day(r.day) }))} x="day" label={t('ui.c.attendance')}
            series={[{ key: 'present', label: t('ui.c.present'), colour: 3 }, { key: 'late', label: t('ui.c.late'), colour: 2 }, { key: 'absent', label: t('ui.c.absent'), colour: 4 }, { key: 'missingCheckout', label: t('ui.c.missingCheckout'), colour: 5 }]} />
            : <Empty text={t('ui.c.noData')} />}
        </Card>
        <Card title={t('ui.w.alerts')} className="w4">
          {!s ? skel(160) : alerts.length ? <ul className="mini">{alerts.map((a) => <li key={a.href + a.text}>
            <span className={`kpi`} style={{ all: 'unset', display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 8, background: `var(--${a.tone === 'bad' ? 'danger' : 'warning'}-bg)`, color: `var(--${a.tone === 'bad' ? 'danger' : 'warning'})` }} aria-hidden><AlertCircle size={16} /></span>
            <span className="grow">{a.text}</span><Link href={a.href} style={{ fontSize: '.82rem' }}>{t('ui.w.review')}</Link></li>)}</ul> : <Empty text={t('ui.w.allGood')} />}
        </Card>

        <Card title={t('ui.w.today')} link="/admin/attendance" linkLabel={t('ui.w.open')} className="w6">
          {!d ? skel(200) : d.todaySchedule.length ? <ul className="mini">{d.todaySchedule.map((x: any) => (
            <li key={x.id}><span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 650, width: 52 }}>{fmtTime(x.startsAt, l)}</span>
              <span className="grow"><b>{pick(x.class, 'name', l)}</b><small>{x.classroom?.name ?? t(modeKey(x.class.mode))}{x.status === 'CANCELLED' ? ` · ${t('online.blocked.CANCELLED')}` : ''}</small></span>
              <span className={`chip ${x.attendanceOpen ? 'chip-ok' : ''}`}>{t('ui.w.inClass', { n: x._count.attendanceSummaries })}</span></li>))}</ul>
            : <Empty text={t('ui.w.noClasses')} icon={CalendarDays} />}
        </Card>
        <Card title={t('ui.w.recentStudents')} link="/admin/students" linkLabel={t('ui.w.open')} className="w6">
          {!d ? skel(200) : d.recentStudents.length ? <ul className="mini">{d.recentStudents.map((x: any) => (
            <li key={x.id}><span className="avatar" style={{ width: 30, height: 30, fontSize: '.75rem' }} aria-hidden>{(pick(x, 'fullName', l) || '?')[0]}</span>
              <span className="grow"><b>{pick(x, 'fullName', l)}</b><small>{x.studentNo ?? '—'} · {new Date(x.registeredAt).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' })}</small></span>
              <span className={`chip ${x.status === 'ACTIVE' ? 'chip-ok' : x.status === 'APPLICANT' ? 'chip-warn' : ''}`}>{t(`ui.st.${x.status}`)}</span></li>))}</ul>
            : <Empty text={t('ui.w.nothing')} />}
        </Card>

        <Card title={t('ui.c.registrations')} className="w4">
          {!d ? skel(240) : d.registrationsByMonth.length ? <Charts.TrendArea data={d.registrationsByMonth.map((r: any) => ({ ...r, month: mon(r.month) }))} x="month" y="count" name={t('ui.c.students')} label={t('ui.c.registrations')} /> : <Empty text={t('ui.c.noData')} />}
        </Card>
        <Card title={t('ui.c.byGrade')} className="w4">
          {!d ? skel(240) : d.enrolmentByGrade.length ? <Charts.HBars data={d.enrolmentByGrade.map((r: any) => ({ name: (l === 'si' && r.nameSi) || (r.name === 'Other' ? t('ui.c.other') : r.name), count: r.count }))} name={t('ui.c.students')} label={t('ui.c.byGrade')} /> : <Empty text={t('ui.c.noData')} />}
        </Card>
        <Card title={t('ui.c.bySubject')} className="w4">
          {!d ? skel(240) : d.enrolmentBySubject.length ? <Charts.HBars data={d.enrolmentBySubject.map((r: any) => ({ name: (l === 'si' && r.nameSi) || r.name, count: r.count }))} name={t('ui.c.students')} label={t('ui.c.bySubject')} /> : <Empty text={t('ui.c.noData')} />}
        </Card>

        {d?.deliveries24h && <Card title={t('ui.w.deliveries24h')} link="/admin/notifications" linkLabel={t('ui.w.open')} className="w6">
          <ul className="mini">{([['sent', 'ui.c.sent', 'chip-ok'], ['queued', 'ui.c.queued', 'chip-warn'], ['failed', 'ui.c.failed', 'chip-bad'], ['notSent', 'ui.c.notSent', '']] as const).map(([k, label, tone]) => (
            <li key={k}><span className="grow"><b>{t(label)}</b></span><span className={`chip ${d.deliveries24h[k] ? tone : ''}`}>{d.deliveries24h[k]}</span></li>))}</ul>
        </Card>}
        {d?.system && <Card title={t('sh.title')} link="/admin/system" linkLabel={t('ui.w.open')} className="w6">
          <ul className="mini">
            <li><Database size={16} aria-hidden /><span className="grow"><b>{t('sh.database')}</b><small>{t('sh.latency')}: {d.system.database.latencyMs} ms</small></span><span className="chip chip-ok">{t(`sh.st.${d.system.database.status}`)}</span></li>
            <li><Cpu size={16} aria-hidden /><span className="grow"><b>{t('sh.worker')}</b><small>{t('sh.heartbeat')}: {d.system.worker.heartbeatAt ? when(d.system.worker.heartbeatAt) : t('sh.never')}</small></span><span className={`chip ${d.system.worker.status === 'RUNNING' ? 'chip-ok' : 'chip-bad'}`}>{t(`sh.st.${d.system.worker.status}`)}</span></li>
            {d.system.backup && <li><DatabaseBackup size={16} aria-hidden /><span className="grow"><b>{t('ui.w.newestBackup')}</b><small>{d.system.backup.at ? when(d.system.backup.at) : t('ui.w.noBackup')}{d.system.backup.lastFailedAt ? ` · ${t('ui.w.backupFailed')}` : ''}</small></span>
              <Link href="/admin/backup" className={`chip ${d.system.backup.at && !d.system.backup.lastFailedAt ? 'chip-ok' : 'chip-warn'}`}>{t('ui.w.review')}</Link></li>}
          </ul>
        </Card>}

        {fin ? (<>
          <Card title={t('ui.c.income')} link="/admin/finance" linkLabel={t('ui.w.open')} className="w4">
            {fin.incomeByMonth.length ? <Charts.TrendArea data={fin.incomeByMonth.map((r: any) => ({ ...r, month: mon(r.month) }))} x="month" y="amount" name={t('ui.c.paid')} label={t('ui.c.income')} format={lkr} /> : <Empty text={t('ui.c.noData')} />}
          </Card>
          <Card title={t('ui.c.paidVsDue')} className="w4">
            {fin.last30.billed ? <Charts.Donut label={t('ui.c.paidVsDue')} format={lkr} data={[{ name: t('ui.c.paid'), value: fin.last30.paid, colour: 3 }, { name: t('ui.c.due'), value: Math.max(fin.last30.billed - fin.last30.paid, 0), colour: 2 }]} /> : <Empty text={t('ui.c.noData')} />}
          </Card>
          <Card title={t('ui.c.subscriptions')} className="w4">
            {Object.keys(fin.subscriptions).length ? <Charts.Donut label={t('ui.c.subscriptions')} data={[
              { name: t('ui.c.active'), value: fin.subscriptions.ACTIVE ?? 0, colour: 3 }, { name: t('ui.c.grace'), value: fin.subscriptions.GRACE_PERIOD ?? 0, colour: 2 },
              { name: t('ui.c.expired'), value: fin.subscriptions.EXPIRED ?? 0, colour: 4 },
              { name: t('ui.c.other'), value: Object.entries(fin.subscriptions).filter(([k]) => !['ACTIVE', 'GRACE_PERIOD', 'EXPIRED'].includes(k)).reduce((n, [, v]) => n + Number(v), 0), colour: 5 },
            ].filter((x) => x.value > 0)} /> : <Empty text={t('ui.c.noData')} />}
          </Card>
          <Card title={t('ui.w.payments')} link="/admin/finance" linkLabel={t('ui.w.open')} className="w6">
            {fin.recentPayments.length ? <ul className="mini">{fin.recentPayments.map((p: any) => (
              <li key={p.id}><span className="kpi" style={{ all: 'unset', display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 8, background: 'var(--success-bg)', color: 'var(--success)' }} aria-hidden><CreditCard size={15} /></span>
                <span className="grow"><b>{pick(p.student, 'fullName', l)}</b><small>{p.receiptNo ?? '—'} · {t(`fin.methods.${p.method}`)}</small></span>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{lkr(p.amount)}</b></li>))}</ul> : <Empty text={t('ui.w.nothing')} />}
          </Card>
        </>) : can(me, 'students.read') && <p className="muted w12" style={{ gridColumn: 'span 12', fontSize: '.85rem', margin: 0 }}>{t('ui.d.finHidden')}</p>}

        <Card title={t('ui.w.exams')} className={fin ? 'w6' : 'w4'}>
          {!d ? skel(160) : d.upcomingExams.length ? <ul className="mini">{d.upcomingExams.map((x: any) => (
            <li key={x.id}><FileText size={16} aria-hidden style={{ color: 'var(--muted-fg)' }} /><span className="grow"><b>{pick(x, 'title', l)}</b><small>{pick(x.class, 'name', l)}</small></span>
              <small>{x.startsAt ? new Date(x.startsAt).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—'}</small></li>))}</ul>
            : <Empty text={t('ui.w.nothing')} />}
        </Card>
        {d?.deliveries.length > 0 && (
          <Card title={t('ui.c.deliveries')} link="/admin/notifications" linkLabel={t('ui.w.open')} className={fin ? 'w6' : 'w4'}>
            <Charts.StackedBars label={t('ui.c.deliveries')} x="channel" data={Object.values(d.deliveries.reduce((acc: any, r: any) => {
              const row = (acc[r.channel] ??= { channel: r.channel, sent: 0, failed: 0, queued: 0, notSent: 0 });
              if (r.status === 'FAILED') row.failed += r.count; else if (r.status === 'QUEUED' || r.status === 'PROCESSING') row.queued += r.count; else if (r.status === 'SENT' || r.status === 'DELIVERED') row.sent += r.count; else row.notSent += r.count; return acc;
            }, {}))} series={[{ key: 'sent', label: t('ui.c.sent'), colour: 3 }, { key: 'queued', label: t('ui.c.queued'), colour: 2 }, { key: 'failed', label: t('ui.c.failed'), colour: 4 }, { key: 'notSent', label: t('ui.c.notSent'), colour: 5 }]} />
          </Card>)}
        {d?.activity.length > 0 && (
          <Card title={t('ui.w.activity')} className={fin ? 'w6' : 'w4'}>
            <ul className="mini">{d.activity.map((x: any) => (
              <li key={x.id}><span className="grow"><b style={{ fontWeight: 550 }}>{x.action.replace(/[._]/g, ' ')}</b><small>{x.actor?.displayName ?? '—'} · {x.resource}</small></span>
                <small>{new Date(x.createdAt).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', timeStyle: 'short', dateStyle: 'short' })}</small></li>))}</ul>
          </Card>)}
        {d?.failedDeliveries.length > 0 && (
          <Card title={t('ui.w.failed')} link="/admin/notifications" linkLabel={t('ui.w.open')} className={fin ? 'w6' : 'w4'}>
            <ul className="mini">{d.failedDeliveries.map((x: any) => (
              <li key={x.id}><MailWarning size={16} aria-hidden style={{ color: 'var(--danger)' }} /><span className="grow"><b>{x.notification.event.replace(/_/g, ' ').toLowerCase()}</b><small>{x.channel} · {x.lastError ?? '—'}</small></span></li>))}</ul>
          </Card>)}
      </div>
    </>
  );
}

function DashboardHero() {
  const t = useT(); const me = useMe();
  return <section className="dashboard-hero" aria-label={t('nav.dashboard')}>
    <div className="dashboard-hero-copy"><span className="hero-kicker">SIPSARA KNOWLEDGE HUB</span><h2>{t('ui.d.welcome', { name: me.displayName })}</h2><p>{t('auth.subtitle')}</p></div>
    <div className="dashboard-hero-art" aria-hidden="true" />
  </section>;
}

function DashboardSettings() {
  const t = useT();
  const { prefs, update } = usePrefs();
  // Collapsed by default on phones and tablets so the dashboard itself comes first.
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (window.matchMedia('(max-width: 1199px)').matches) setClosed(true); }, []);
  const accents = ['#6d28d9', '#f5b301', '#ec4899', '#2563eb', '#22c55e', '#20b8c5'];
  if (closed) return <button type="button" className="dashboard-settings-reopen" onClick={() => setClosed(false)}><Palette size={16} aria-hidden />{t('ui.d.openSettings')}</button>;
  const themeLabels: Record<string, string> = { light: t('ui.d.themeLight'), dark: t('ui.d.themeDark'), system: t('ui.d.themeSystem') };
  const radiusLabels = { small: t('ui.d.radiusSmall'), medium: t('ui.d.radiusMedium'), large: t('ui.d.radiusLarge') };
  return <aside className="dashboard-settings" aria-label={t('ui.d.settingsPanel')}>
    <div className="dashboard-settings-head"><span><Palette size={19} aria-hidden /><b>{t('ui.d.settingsPanel')}</b></span><button type="button" className="icon-btn" aria-label={t('dt.close')} onClick={() => setClosed(true)}><X size={17} /></button></div>
    <p className="dashboard-settings-intro">{t('ui.d.settingsIntro')}</p>
    <div className="dashboard-setting"><b>{t('ui.d.theme')}</b><div className="theme-pills">{THEMES.slice(0, 3).map((theme) => <button key={theme} type="button" className={prefs.theme === theme ? 'selected' : ''} onClick={() => update({ theme })}>{prefs.theme === theme && <Check size={13} />}<span>{themeLabels[theme] ?? theme}</span></button>)}</div></div>
    <div className="dashboard-setting"><b>{t('ui.d.sidebarStyle')}</b><div className="theme-pills two"><button type="button" className={!prefs.sidebarCollapsed ? 'selected' : ''} onClick={() => update({ sidebarCollapsed: false })}><PanelLeft size={15} />{t('ui.d.expanded')}</button><button type="button" className={prefs.sidebarCollapsed ? 'selected' : ''} onClick={() => update({ sidebarCollapsed: true })}><PanelLeftClose size={15} />{t('ui.d.collapsed')}</button></div></div>
    <div className="dashboard-setting"><b>{t('ui.d.accentColor')}</b><div className="accent-picks">{accents.map((color) => <button key={color} type="button" aria-label={color} className={prefs.accentColour === color || (!prefs.accentColour && color === accents[0]) ? 'selected' : ''} style={{ background: color }} onClick={() => update({ accentColour: color })}>{(prefs.accentColour === color || (!prefs.accentColour && color === accents[0])) && <Check size={15} />}</button>)}</div></div>
    <div className="dashboard-setting"><b>{t('ui.d.cardRadius')}</b><div className="theme-pills three">{(['small', 'medium', 'large'] as const).map((radius) => <button key={radius} type="button" className={prefs.radius === radius ? 'selected' : ''} onClick={() => update({ radius })}>{prefs.radius === radius && <Check size={13} />}{radiusLabels[radius]}</button>)}</div></div>
  </aside>;
}

function QuickActions() {
  const t = useT(); const me = useMe();
  // Only actions whose screens exist, filtered by permission.
  const qa: [string, string, LucideIcon, string][] = [
    ['/register', 'ui.qa.register', UserPlus, 'students.manage'], ['/scan', 'ui.qa.scan', ScanLine, 'attendance.scan'], ['/admin/attendance/manual', 'ui.qa.manualAttendance', ClipboardCheck, 'attendance.scan'], ['/admin/classes', 'ui.qa.classNew', School, 'classes.manage'],
    ['/admin/online', 'ui.qa.online', Video, 'zoom.manage'], ['/admin/finance', 'ui.qa.payment', CreditCard, 'finance.collect'], ['/admin/finance', 'ui.qa.invoice', Receipt, 'finance.collect'],
  ];
  const list = qa.filter(([, , , p]) => can(me, p));
  if (!list.length) return null;
  return <div className="qa" aria-label={t('ui.d.quick')}>{list.map(([h, k, Icon]) => <Link key={k} href={h}><Icon size={24} strokeWidth={1.6} aria-hidden /><span>{t(k)}</span></Link>)}</div>;
}

function Welcome({ days, setDays }: { days: number; setDays: (n: number) => void }) {
  const t = useT(); const l = useLocale(); const me = useMe();
  const scope = me.roles.some((r) => r.branchId === null) ? t('ui.d.allBranches') : t('ui.d.branchN', { n: new Set(me.roles.map((r) => r.branchId)).size });
  const today = new Date().toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  return (
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem', alignItems: 'center', gap: '.75rem' }}>
      <div className="muted" style={{ fontSize: '.9rem' }}>{today} · {scope}</div>
      <div className="seg" role="group" aria-label={t('ui.d.lastDays', { n: days })}>
        {[7, 14, 30, 90].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{t('ui.d.lastDays', { n })}</button>)}
      </div>
    </div>
  );
}

function Page() {
  const [days, setDays] = useState(14);
  return <div className="dashboard-layout"><div><DashboardHero /><Welcome days={days} setDays={setDays} /><Dashboard days={days} /></div><DashboardSettings /></div>;
}
export default function AdminDashboard() {
  const t = useT();
  return <PortalShell title={t('nav.dashboard')} subtitle={<WelcomeName />} showPageHead={false}><Page /></PortalShell>;
}
function WelcomeName() { const t = useT(); const me = useMe(); return <>{t('ui.d.welcome', { name: me.displayName })}</>; }
