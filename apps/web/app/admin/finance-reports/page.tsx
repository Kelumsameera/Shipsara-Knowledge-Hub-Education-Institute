"use client";
import { useLocale, useT } from "@/lib/i18n";
import { PortalShell } from "@/components/Portal";
import { can, useMe } from "@/components/Portal";
import { useLoad, State } from "@/components/Views";
import { money } from "@/lib/format";
import { Download } from "lucide-react";
import dynamic from "next/dynamic";
const StackedBars = dynamic(
  () => import("@/components/DashboardCharts").then((m) => m.StackedBars),
  { ssr: false },
);

/** Every figure comes straight from recorded payments and invoices; nothing is estimated. */
function Reports() {
  const t = useT();
  const l = useLocale();
  const me = useMe();
  const s = useLoad<any>("/finance/summary");
  const d = useLoad<any>("/admin/dashboard?days=30");
  const f = d.data?.finance;
  function exportCsv() {
    if (!s.data) return;
    const lkr = (minor: unknown) => (Number(minor) / 100).toFixed(2);
    const lines = [
      ["Metric", "Value"],
      ["Collected today (LKR)", lkr(s.data.collectedToday)],
      ["Outstanding (LKR)", lkr(s.data.outstanding)],
      ["Open invoices", String(s.data.openInvoices)],
      ["Pending verification", String(s.data.pendingVerification)],
      ["Refund requests", String(s.data.refundRequests)],
    ];
    for (const [method, amount] of Object.entries(s.data.byMethod ?? {}))
      lines.push([`Today · ${method} (LKR)`, lkr(amount)]);
    for (const row of f?.incomeByMonth ?? [])
      lines.push([`Income · ${row.month} (LKR)`, lkr(row.amount)]);
    const esc = (v: string) =>
      /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const blob = new Blob(
      ["\ufeff" + lines.map((r) => r.map(esc).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `finance-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const canExport = can(me, "reports.export") || can(me, "finance.export");
  return (
    <State loading={s.loading || d.loading} error={s.error || d.error}>
      {s.data && (
        <>
          {canExport && (
            <div
              className="row no-print"
              style={{ justifyContent: "flex-end" }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={exportCsv}
              >
                <Download size={15} aria-hidden />
                {t("dt.export")}
              </button>
            </div>
          )}
          <div className="kpis">
            {[
              ["fin.collectedToday", money(s.data.collectedToday, l)],
              ["fin.outstanding", money(s.data.outstanding, l)],
              ["fin.openInvoices", String(s.data.openInvoices)],
              ["fin.pendingVerification", String(s.data.pendingVerification)],
              ["fin.refundRequests", String(s.data.refundRequests)],
            ].map(([k, v]) => (
              <div key={k} className="kpi">
                <span>
                  <span className="v" style={{ display: "block" }}>
                    {v}
                  </span>
                  <span className="l">{t(k)}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {f && (
        <div className="dash">
          <section className="card w8">
            <div className="card-h">
              <h2>{t("fin.incomeByMonth")}</h2>
              <small className="muted">{t("fin.netRefunds")}</small>
            </div>
            {f.incomeByMonth?.length ? (
              <StackedBars
                data={f.incomeByMonth.map((m: any) => ({
                  month: m.month,
                  a: m.amount / 100,
                }))}
                x="month"
                label={t("fin.incomeByMonth")}
                series={[{ key: "a", label: t("fin.amount") }]}
              />
            ) : (
              <p className="muted">{t("ui.w.nothing")}</p>
            )}
          </section>
          <section className="card w4">
            <div className="card-h">
              <h2>{t("fin.byMethodToday")}</h2>
            </div>
            <dl className="kv">
              {Object.entries(s.data?.byMethod ?? {}).map(([m, v]) => (
                <div key={m} style={{ display: "contents" }}>
                  <dt>{t(`fin.methods.${m}`)}</dt>
                  <dd>{money(v as number, l)}</dd>
                </div>
              ))}
            </dl>
            {!Object.keys(s.data?.byMethod ?? {}).length && (
              <p className="muted">{t("ui.w.nothing")}</p>
            )}
          </section>
        </div>
      )}
      <p className="muted" style={{ fontSize: ".85rem" }}>
        {t("fin.reportNote")}
      </p>
    </State>
  );
}
export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t("ui.n.finReports")}>
      <Reports />
    </PortalShell>
  );
}
