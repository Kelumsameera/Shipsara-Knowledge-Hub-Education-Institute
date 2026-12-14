'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, useToast, formData } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';
import { money } from '@/lib/format';

const TYPES = ['FREE', 'SINGLE_COURSE', 'MONTHLY', 'TERM', 'ANNUAL', 'PHYSICAL_CLASS', 'ONLINE_CLASS', 'HYBRID_CLASS', 'SUBJECT_BUNDLE', 'GRADE_BUNDLE', 'TRIAL', 'LIFETIME'];

function PackageDialog({ pkg, onClose, onDone }: { pkg: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const courses = useLoad<any[]>('/finance/package-courses');
  const [picked, setPicked] = useState<string[]>(() => (pkg.items ?? []).map((i: any) => i.course.id));
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  // A course archived after the package was made is no longer offered, but stays listed so that it is not dropped unseen.
  const listed = [...(courses.data ?? []), ...(pkg.items ?? []).map((i: any) => i.course).filter((c: any) => !courses.data?.some((x) => x.id === c.id))];
  const num = (v?: string) => (v === undefined ? undefined : Number(v));
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const b = formData(e);
    const isActive = (e.currentTarget.elements.namedItem('isActive') as HTMLInputElement).checked;
    setBusy(true);
    try {
      const body = { nameEn: b.nameEn, nameSi: b.nameSi ?? null, type: b.type, price: num(b.price), durationDays: num(b.durationDays) ?? null, graceDays: num(b.graceDays), isActive, courseIds: picked };
      await api(pkg.id ? `/finance/packages/${pkg.id}` : '/finance/packages', { method: pkg.id ? 'PATCH' : 'POST', body: pkg.id ? body : { ...body, code: b.code } });
      toast(true, pkg.id ? t('dt.saved') : t('dt.created')); onDone();
    } catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={pkg.id ? t('dt.edit') : t('dt.add')} wide
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="submit" form="pkg-form" className="btn btn-primary" disabled={busy || !courses.data}>{busy ? t('web.loading') : t('actions.save')}</button></>}>
      <form id="pkg-form" onSubmit={save} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">
          <Input name="code" label={t('dt.code')} required disabled={!!pkg.id} defaultValue={pkg.code ?? ''} />
          <Input name="nameEn" label={t('ref.nameEn')} required defaultValue={pkg.nameEn ?? ''} />
          <Input name="nameSi" label={t('ref.nameSi')} defaultValue={pkg.nameSi ?? ''} />
          <Select name="type" label={t('fin.pkgType')} required options={[['', '—'], ...TYPES.map((x): [string, string] => [x, t(`fin.pkgTypes.${x}`)])]} defaultValue={pkg.type ?? ''} />
          <Input name="price" type="number" label={t('fin.priceCents')} required hint={t('fin.amountHint')} defaultValue={pkg.price ?? ''} />
          <Input name="durationDays" type="number" label={t('fin.durationDays')} defaultValue={pkg.durationDays ?? ''} />
          <Input name="graceDays" type="number" label={t('fin.graceDays')} defaultValue={pkg.graceDays ?? ''} />
          <label className="opt-row" style={{ gap: '.5rem', justifyContent: 'flex-start' }}><input type="checkbox" name="isActive" defaultChecked={pkg.isActive ?? true} style={{ width: 'auto', minHeight: 0 }} />{t('dt.active')}</label>
        </div>
        <fieldset style={{ border: '1px solid var(--border)', borderRadius: 8, marginTop: '1rem', minWidth: 0 }}>
          <legend>{t('fin.pkgCourses')} ({picked.length})</legend>
          <p className="muted" style={{ marginTop: 0 }}>{t('fin.pkgCoursesHint')}</p>
          <State loading={courses.loading} error={courses.error} empty={!listed.length} emptyText={t('fin.pkgNoCourseList')}>
            <div style={{ maxHeight: 240, overflowY: 'auto' }}>
              {listed.map((c: any) => <label key={c.id} className="row" style={{ gap: '.5rem', padding: '.25rem 0', flexWrap: 'nowrap' }}>
                <input type="checkbox" checked={picked.includes(c.id)} style={{ width: 'auto', minHeight: 0 }}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />
                <span>{pick(c, 'title', l)}</span>{c.status === 'DRAFT' && <span className="chip chip-warn">{t('fin.statuses.DRAFT')}</span>}</label>)}
            </div>
          </State>
          {!!listed.length && !picked.length && <p className="muted" role="status">{t('fin.pkgNoCourses')}</p>}
        </fieldset>
      </form>
    </Dialog>
  );
}

function Packages() {
  const t = useT(); const l = useLocale(); const me = useMe(); const manage = can(me, 'packages.manage');
  const [edit, setEdit] = useState<any>(null); const [k, setK] = useState(0);
  return (<>
    <DataTable id="packages" title={t('ui.n.packages')} path="/finance/packages" client reloadKey={k}
      toolbar={manage && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEdit({})}><Plus size={15} aria-hidden />{t('dt.add')}</button>}
      columns={[{ key: 'code', header: t('dt.code'), cell: (r) => r.code, sortable: true }, { key: 'nameEn', header: t('dt.name'), cell: (r) => l === 'si' ? r.nameSi || r.nameEn : r.nameEn, sortable: true },
        { key: 'type', header: t('fin.pkgType'), cell: (r) => t(`fin.pkgTypes.${r.type}`), csv: (r) => r.type }, { key: 'price', header: t('fin.price'), cell: (r) => money(r.price, l), csv: (r) => (r.price / 100).toFixed(2), align: 'end' },
        { key: 'duration', header: t('fin.duration'), cell: (r) => r.durationDays ? t('fin.days', { n: r.durationDays }) : '—' }, { key: 'courses', header: t('fin.courses'), cell: (r) => r.items?.length ?? 0 },
        { key: 'active', header: t('dt.active'), cell: (r) => <span className={`chip ${r.isActive ? 'chip-ok' : ''}`}>{r.isActive ? t('sh.yes') : t('sh.no')}</span>, csv: (r) => String(r.isActive) },
        ...(manage ? [{ key: '_a', header: t('dt.actions'), align: 'end' as const, csv: () => '', cell: (r: any) => <button type="button" className="icon-btn" aria-label={`${t('dt.edit')} ${r.nameEn}`} onClick={() => setEdit(r)}><Pencil size={15} /></button> }] : [])]} />
    {edit && <PackageDialog key={edit.id ?? 'new'} pkg={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); setK(k + 1); }} />}
  </>);
}

export default function Page() {
  const t = useT();
  return <PortalShell title={t('ui.n.packages')} subtitle={t('fin.pkgHint')}><Packages /></PortalShell>;
}
