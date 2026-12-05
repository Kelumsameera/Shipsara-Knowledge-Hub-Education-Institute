'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { normalizeLkPhone } from '@skh/validation';
import { useLocale, useT } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { Field } from '@/components/Forms';
import { LangSwitch } from '@/components/LangSwitch';
import { money } from '@/lib/format';

type Form = { branchId: string; fullNameEn: string; fullNameSi: string; dateOfBirth: string; school: string; gradeId: string; medium: string;
  gName: string; gPhone: string; gEmail: string; gRelation: string; classIds: string[]; consent: boolean };
const EMPTY: Form = { branchId: '', fullNameEn: '', fullNameSi: '', dateOfBirth: '', school: '', gradeId: '', medium: 'SINHALA', gName: '', gPhone: '', gEmail: '', gRelation: 'MOTHER', classIds: [], consent: false };
const KEY = 'skh_reg_draft';

function Register() {
  const t = useT(); const locale = useLocale(); const si = locale === 'si';
  const preselect = useSearchParams().get('class');
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(EMPTY);
  const [cat, setCat] = useState<any>(null); const [classes, setClasses] = useState<any[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);

  useEffect(() => {
    // Restore a draft saved before a connection drop (never includes consent).
    const saved = sessionStorage.getItem(KEY);
    if (saved) setF({ ...EMPTY, ...JSON.parse(saved), consent: false });
    api('/public/catalog').then((r) => { setCat(r.data); if (r.data.branches.length === 1) setF((x) => ({ ...x, branchId: x.branchId || r.data.branches[0].id })); }).catch(() => setErr(t('errors.offline')));
    api('/public/classes').then((r) => { setClasses(r.data); if (preselect) setF((x) => ({ ...x, classIds: x.classIds.includes(preselect) ? x.classIds : [...x.classIds, preselect] })); }).catch(() => {});
  }, [preselect, t]);
  useEffect(() => { const { consent, ...rest } = f; sessionStorage.setItem(KEY, JSON.stringify(rest)); }, [f]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  function validate(s: number) {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (f.fullNameEn.trim().length < 2) e.fullNameEn = t('validation.required');
      if (!f.dateOfBirth || new Date(f.dateOfBirth) >= new Date()) e.dateOfBirth = t('validation.dobPast');
      if (!f.branchId) e.branchId = t('validation.required');
    }
    if (s === 1) {
      if (f.gName.trim().length < 2) e.gName = t('validation.required');
      if (!normalizeLkPhone(f.gPhone)) e.gPhone = t('validation.phone');
    }
    if (s === 3 && !f.consent) e.consent = t('validation.consentRequired');
    setErrors(e); return !Object.keys(e).length;
  }
  const next = () => validate(step) && setStep(step + 1);
  async function submit() {
    if (!validate(3)) return;
    setBusy(true); setErr('');
    try {
      await api('/students/apply', { method: 'POST', body: {
        branchId: f.branchId, fullNameEn: f.fullNameEn, fullNameSi: f.fullNameSi || undefined, dateOfBirth: f.dateOfBirth, school: f.school || undefined,
        gradeId: f.gradeId || undefined, medium: f.medium, classIds: f.classIds, consentDataProcessing: true,
        guardian: { fullName: f.gName, phone: f.gPhone, email: f.gEmail || undefined, relation: f.gRelation },
      } });
      sessionStorage.removeItem(KEY); setDone(true);
    } catch (ex) { setErr(ex instanceof ApiError && ex.status === 429 ? t('auth.locked') : errorMessage(ex, t)); }
    setBusy(false);
  }
  const steps = [t('web.regStudent'), t('web.regGuardian'), t('web.regClasses'), t('web.regReview')];
  const visible = classes.filter((c) => (!f.gradeId || !c.grade || c.grade.id === f.gradeId));

  return (
    <main id="main" style={{ background: 'var(--lavender)', minHeight: '100vh', padding: '1.5rem 0' }}>
      <div className="wrap" style={{ maxWidth: 680 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}><Link href="/">← Sipsara Knowledge Hub</Link><LangSwitch /></div>
        <div className="panel" style={{ padding: '1.75rem' }}>
          <h1>{t('web.regTitle')}</h1>
          {done ? (<div role="status"><div className="alert alert-ok">✓ {t('web.regDone')}</div><p>{t('web.regDoneText')}</p><Link className="btn btn-primary" href="/">{t('nav.home')}</Link></div>) : (<>
            <ol className="row" aria-label="Steps" style={{ listStyle: 'none', padding: 0, marginBottom: '1.5rem' }}>
              {steps.map((s, i) => <li key={s} className={i === step ? 'chip' : 'chip'} aria-current={i === step ? 'step' : undefined} style={i === step ? { background: 'var(--purple)', color: '#fff' } : i < step ? { background: 'var(--ok-bg)', color: 'var(--ok)' } : {}}>{i < step ? '✓' : i + 1}. {s}</li>)}
            </ol>
            {err && <div className="alert alert-bad" role="alert">{err}</div>}

            {step === 0 && (<>
              <Field label={t('web.fullNameEn')} value={f.fullNameEn} onChange={set('fullNameEn')} error={errors.fullNameEn} autoComplete="name" required />
              <Field label={`${t('web.fullNameSi')} (${t('web.optional')})`} value={f.fullNameSi} onChange={set('fullNameSi')} lang="si" />
              <Field label={t('web.dob')} type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} error={errors.dateOfBirth} required />
              <Field label={`${t('web.school')} (${t('web.optional')})`} value={f.school} onChange={set('school')} />
              <div className="field"><label htmlFor="grade">{t('web.grade')}</label>
                <select id="grade" value={f.gradeId} onChange={set('gradeId')}><option value="">—</option>{cat?.grades.map((g: any) => <option key={g.id} value={g.id}>{si ? g.nameSi : g.nameEn}</option>)}</select></div>
              <div className="field"><label htmlFor="branch">{t('web.branch')}</label>
                <select id="branch" value={f.branchId} onChange={set('branchId')} aria-invalid={!!errors.branchId}><option value="">—</option>{cat?.branches.map((b: any) => <option key={b.id} value={b.id}>{si ? b.nameSi || b.name : b.name}</option>)}</select>
                {errors.branchId && <div className="error">{errors.branchId}</div>}</div>
              <div className="field"><label htmlFor="medium">{t('web.medium')}</label>
                <select id="medium" value={f.medium} onChange={set('medium')}><option value="SINHALA">සිංහල</option><option value="ENGLISH">English</option><option value="TAMIL">தமிழ்</option></select></div>
            </>)}

            {step === 1 && (<>
              <Field label={t('web.fullNameEn')} value={f.gName} onChange={set('gName')} error={errors.gName} autoComplete="name" />
              <Field label={t('web.phone')} type="tel" inputMode="tel" value={f.gPhone} onChange={set('gPhone')} error={errors.gPhone} hint="071 234 5678" autoComplete="tel" />
              <Field label={t('web.email')} type="email" value={f.gEmail} onChange={set('gEmail')} autoComplete="email" />
              <div className="field"><label htmlFor="rel">{t('web.relation')}</label>
                <select id="rel" value={f.gRelation} onChange={set('gRelation')}>{['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'].map((r) => <option key={r} value={r}>{t(`web.${r.toLowerCase()}`)}</option>)}</select></div>
            </>)}

            {step === 2 && (
              <fieldset style={{ border: 0, padding: 0 }}>
                <legend className="sr-only">{t('web.regClasses')}</legend>
                {visible.length === 0 && <p className="muted">{t('web.noClasses')}</p>}
                {visible.map((c) => (
                  <label key={c.id} className="check panel" style={{ marginBottom: '.6rem' }}>
                    <input type="checkbox" checked={f.classIds.includes(c.id)} onChange={(e) => setF({ ...f, classIds: e.target.checked ? [...f.classIds, c.id] : f.classIds.filter((x) => x !== c.id) })} />
                    <span><strong>{si ? c.nameSi || c.nameEn : c.nameEn}</strong><br /><span className="muted">{money(c.monthlyFee, locale)} {t('web.perMonth')} · {c.seatsLeft > 0 ? t('web.seatsLeft', { n: c.seatsLeft }) : t('web.full')}</span></span>
                  </label>
                ))}
              </fieldset>
            )}

            {step === 3 && (<>
              <dl className="panel-soft">
                <dt className="muted">{t('web.regStudent')}</dt><dd style={{ margin: '0 0 .75rem' }}><strong>{f.fullNameEn}</strong> {f.fullNameSi && `(${f.fullNameSi})`} · {f.dateOfBirth}</dd>
                <dt className="muted">{t('web.regGuardian')}</dt><dd style={{ margin: '0 0 .75rem' }}>{f.gName} · {f.gPhone}</dd>
                <dt className="muted">{t('web.regClasses')}</dt><dd style={{ margin: 0 }}>{classes.filter((c) => f.classIds.includes(c.id)).map((c) => (si ? c.nameSi || c.nameEn : c.nameEn)).join(', ') || '—'}</dd>
              </dl>
              <label className="check" style={{ marginTop: '1rem' }}>
                <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} aria-invalid={!!errors.consent} />
                <span>{t('web.consent')}</span>
              </label>
              {errors.consent && <div className="error" role="alert">{errors.consent}</div>}
            </>)}

            <div className="row" style={{ marginTop: '1.5rem', justifyContent: 'space-between' }}>
              {step > 0 ? <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>{t('actions.back')}</button> : <span />}
              {step < 3 ? <button type="button" className="btn btn-primary" onClick={next}>{t('actions.next')}</button>
                : <button type="button" className="btn btn-gold" onClick={submit} disabled={busy}>{busy ? t('web.sending') : t('actions.submit')}</button>}
            </div>
          </>)}
        </div>
      </div>
    </main>
  );
}
export default function Page() { return <Suspense><Register /></Suspense>; }
