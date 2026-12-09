"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, PlugZap } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n";
import { api, errorMessage } from "@/lib/api";
import { SettingsShell } from "@/components/Settings";
import { useToast } from "@/components/Ui";

/** One integration. Secret inputs are always empty: the stored value is shown only as a mask and kept unless replaced. */
function Integration({ x, onSaved }: { x: any; onSaved: (v: any) => void }) {
  const t = useT();
  const l = useLocale();
  const toast = useToast();
  const [cfg, setCfg] = useState<Record<string, string>>(x.config ?? {});
  const [sec, setSec] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState<boolean>(x.isEnabled);
  const [sandbox, setSandbox] = useState<boolean>(x.isSandbox);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await api(`/admin/integrations/${x.kind}`, {
        method: "PUT",
        body: {
          provider: x.provider,
          isEnabled: enabled,
          isSandbox: sandbox,
          config: cfg,
          secrets: sec,
        },
      });
      setSec({});
      onSaved(r.data);
      toast(true, t("dt.saved"));
    } catch (ex) {
      setErr(errorMessage(ex, t));
    }
    setBusy(false);
  }
  async function test() {
    setBusy(true);
    try {
      const r = await api(`/admin/integrations/${x.kind}/test`, {
        method: "POST",
      });
      onSaved({ ...x, lastTest: r.data });
      toast(r.data.ok, t(`st.test.${r.data.code}`));
    } catch (ex) {
      toast(false, errorMessage(ex, t));
    }
    setBusy(false);
  }
  const lt = x.lastTest;
  return (
    <section className="card" aria-labelledby={`h-${x.kind}`}>
      <div className="card-h">
        <h2 id={`h-${x.kind}`}>{t(`st.kinds.${x.kind}`)}</h2>
        <span
          className={`chip ${x.active.configured ? (x.active.sandbox ? "chip-warn" : "chip-ok") : ""}`}
        >
          {x.active.configured
            ? `${t(`st.src.${x.active.source}`)}${x.active.sandbox ? ` · ${t("st.sandbox")}` : ""}`
            : t("st.notConfigured")}
        </span>
      </div>
      <p className="muted" style={{ marginTop: 0, fontSize: ".88rem" }}>
        {t(`st.kindHint.${x.kind}`)}
      </p>
      {lt && (
        <p
          className={`alert ${lt.ok ? "alert-ok" : "alert-bad"}`}
          style={{ display: "flex", gap: ".5rem", alignItems: "center" }}
        >
          {lt.ok ? (
            <CheckCircle2 size={16} aria-hidden />
          ) : (
            <AlertTriangle size={16} aria-hidden />
          )}
          {t(`st.test.${lt.code}`)}
          {lt.detail ? ` (${lt.detail})` : ""} ·{" "}
          {new Date(lt.at).toLocaleString(l === "si" ? "si-LK" : "en-LK", {
            timeZone: "Asia/Colombo",
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      )}
      {err && (
        <div className="alert alert-bad" role="alert">
          {err}
        </div>
      )}
      <form onSubmit={save} noValidate autoComplete="off">
        <div className="form-grid">
          {x.fields.pub.map((f: string) => (
            <div key={f} className="field">
              {f === "recordingConsentConfirmed" ? (
                <label
                  className="opt-row"
                  style={{ gap: ".6rem", justifyContent: "flex-start" }}
                >
                  <input
                    id={`${x.kind}-${f}`}
                    type="checkbox"
                    checked={cfg[f] === "true"}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        [f]: e.target.checked ? "true" : "false",
                      })
                    }
                    style={{ width: "auto", minHeight: 0 }}
                  />
                  {t(`st.f.${f}`)}
                </label>
              ) : (
                <>
                  <label htmlFor={`${x.kind}-${f}`}>
                    {t(`st.f.${f}`)}
                    {x.fields.required.includes(f) && (
                      <span className="req" aria-hidden>
                        {" "}
                        *
                      </span>
                    )}
                  </label>
                  {f === "autoRecording" ? (
                    <select
                      id={`${x.kind}-${f}`}
                      value={cfg[f] ?? "none"}
                      onChange={(e) => setCfg({ ...cfg, [f]: e.target.value })}
                    >
                      <option value="none">{t("st.recordingNone")}</option>
                      <option value="cloud">{t("st.recordingCloud")}</option>
                    </select>
                  ) : (
                    <input
                      id={`${x.kind}-${f}`}
                      value={cfg[f] ?? ""}
                      onChange={(e) => setCfg({ ...cfg, [f]: e.target.value })}
                    />
                  )}
                </>
              )}
            </div>
          ))}
          {x.fields.secret.map((f: string) => (
            <div key={f} className="field">
              <label htmlFor={`${x.kind}-${f}`}>
                {t(`st.f.${f}`)}
                {x.fields.required.includes(f) && (
                  <span className="req" aria-hidden>
                    {" "}
                    *
                  </span>
                )}
              </label>
              <input
                id={`${x.kind}-${f}`}
                type="password"
                autoComplete="new-password"
                value={sec[f] ?? ""}
                placeholder={x.secrets[f] ?? t("st.notSet")}
                onChange={(e) => setSec({ ...sec, [f]: e.target.value })}
                aria-describedby={`${x.kind}-${f}-h`}
              />
              <small id={`${x.kind}-${f}-h`} className="muted">
                {x.secrets[f] ? t("st.keepSecret") : t("st.secretHint")}
              </small>
            </div>
          ))}
        </div>
        <label
          className="opt-row"
          style={{ gap: ".6rem", justifyContent: "flex-start" }}
        >
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            style={{ width: "auto", minHeight: 0 }}
          />
          {t("st.enabled")}
        </label>
        <label
          className="opt-row"
          style={{ gap: ".6rem", justifyContent: "flex-start" }}
        >
          <input
            type="checkbox"
            checked={sandbox}
            onChange={(e) => setSandbox(e.target.checked)}
            style={{ width: "auto", minHeight: 0 }}
          />
          {t("st.sandboxLabel")}
        </label>
        <div className="row">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {t("actions.save")}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={test}
          >
            <PlugZap size={15} aria-hidden />
            {t("st.testBtn")}
          </button>
        </div>
      </form>
    </section>
  );
}

function Integrations() {
  const t = useT();
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    api<any[]>("/admin/integrations")
      .then((r) => setList(r.data))
      .catch(setErr);
  }, []);
  if (err)
    return (
      <div className="alert alert-bad" role="alert">
        {errorMessage(err, t)}
      </div>
    );
  if (!list)
    return (
      <p className="muted" aria-busy="true">
        {t("web.loading")}
      </p>
    );
  return (
    <>
      {list.map((x) => (
        <Integration
          key={x.kind}
          x={x}
          onSaved={(v) => setList(list.map((y) => (y.kind === v.kind ? v : y)))}
        />
      ))}
    </>
  );
}
export default function Page() {
  const t = useT();
  return (
    <SettingsShell title={t("ui.s.integrations")} subtitle={t("st.intDesc")}>
      <Integrations />
    </SettingsShell>
  );
}
