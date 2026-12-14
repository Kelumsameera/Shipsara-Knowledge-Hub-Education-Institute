"use client";
import { useEffect, useState } from "react";
import { XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useT } from "@/lib/i18n";
import { money } from "@/lib/format";
import { api, errorMessage } from "@/lib/api";
import { PortalShell, can, useMe } from "@/components/Portal";
import { DataTable } from "@/components/DataTable";
import { Dialog, Input, Select, Textarea, useToast } from "@/components/Ui";

const ST = [
  "PENDING",
  "ACTIVE",
  "GRACE_PERIOD",
  "EXPIRED",
  "CANCELLED",
  "SUSPENDED",
  "REFUNDED",
];
const TONE: Record<string, string> = {
  ACTIVE: "chip-ok",
  GRACE_PERIOD: "chip-warn",
  PENDING: "chip-warn",
  EXPIRED: "",
  CANCELLED: "chip-bad",
  SUSPENDED: "chip-bad",
  REFUNDED: "",
};

function StartSubscription({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [packages, setPackages] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<any[]>("/packages")
      .then((r) => setPackages(r.data.filter((x) => x.isActive)))
      .catch((e) => setErr(errorMessage(e, t)));
  }, [t]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const student = String(fd.get("student") ?? "").trim();
    const packageId = String(fd.get("packageId") ?? "");
    setBusy(true);
    setErr("");
    try {
      const found = (
        await api<any[]>(
          `/students?q=${encodeURIComponent(student)}&pageSize=5`,
        )
      ).data.filter((s) => ["ACTIVE", "ALUMNI"].includes(s.status));
      const match =
        found.find(
          (s) => s.studentNo?.toLowerCase() === student.toLowerCase(),
        ) ?? (found.length === 1 ? found[0] : null);
      if (!match) {
        setErr(t("ce.studentNotFound"));
        setBusy(false);
        return;
      }
      await api(`/students/${match.id}/subscriptions`, {
        method: "POST",
        body: { packageId },
      });
      toast(true, t("fin.subStarted"));
      onDone();
    } catch (e) {
      setErr(errorMessage(e, t));
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("fin.subStart")}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("actions.cancel")}
          </button>
          <button type="submit"
            form="start-sub"
            className="btn btn-primary"
            disabled={busy || !packages.length}
          >
            {t("fin.subStart")}
          </button>
        </>
      }
    >
      <form id="start-sub" onSubmit={submit} noValidate>
        {err && (
          <div className="alert alert-bad" role="alert">
            {err}
          </div>
        )}
        <Input
          name="student"
          label={t("ce.studentPick")}
          required
          placeholder="SKH-2026-000001"
        />
        <Select
          name="packageId"
          label={t("ce.package")}
          required
          options={packages.map((p) => [
            p.id,
            `${p.nameEn} · ${money(p.price, "en")}`,
          ])}
        />
        {!packages.length && !err && (
          <p className="muted">{t("fin.pkgHint")}</p>
        )}
      </form>
    </Dialog>
  );
}

function CancelSubscription({
  sub,
  onClose,
  onDone,
}: {
  sub: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(
      new FormData(e.currentTarget).get("reason") ?? "",
    ).trim();
    setBusy(true);
    setErr("");
    try {
      await api(`/subscriptions/${sub.id}/cancel`, {
        method: "POST",
        body: { reason },
      });
      toast(true, t("dt.saved"));
      onDone();
    } catch (e) {
      setErr(errorMessage(e, t));
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("fin.subCancel")}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("fin.subKeep")}
          </button>
          <button type="submit" form="cancel-sub" className="btn btn-danger" disabled={busy}>
            {t("fin.subCancel")}
          </button>
        </>
      }
    >
      <form id="cancel-sub" onSubmit={submit} noValidate>
        {err && (
          <div className="alert alert-bad" role="alert">
            {err}
          </div>
        )}
        <p className="muted">
          {sub.student.fullNameEn} · {sub.package.nameEn}
        </p>
        <Textarea
          name="reason"
          label={t("ath.reason")}
          required
          minLength={3}
          maxLength={300}
        />
      </form>
    </Dialog>
  );
}

function Subscriptions() {
  const t = useT();
  const l = useLocale();
  const router = useRouter();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [cancel, setCancel] = useState<any>(null);
  const [reload, setReload] = useState(0);
  const d = (x?: string | null) =>
    x
      ? new Date(x).toLocaleDateString(l === "si" ? "si-LK" : "en-LK", {
          timeZone: "Asia/Colombo",
          dateStyle: "medium",
        })
      : "—";
  return (
    <>
      <DataTable
        id="subs"
        title={t("ui.n.subscriptions")}
        path="/admin/subscriptions"
        reloadKey={reload}
        searchable
        onRow={(r) =>
          router.push(
            `/admin/students?q=${encodeURIComponent(r.student.studentNo ?? r.student.fullNameEn)}`,
          )
        }
        filters={[
          {
            key: "status",
            label: t("dt.status"),
            options: ST.map((s) => [s, t(`ce.sst.${s}`)]),
          },
        ]}
        columns={[
          {
            key: "student",
            header: t("fin.student"),
            cell: (r) => (
              <span>
                {l === "si"
                  ? r.student.fullNameSi || r.student.fullNameEn
                  : r.student.fullNameEn}{" "}
                <span className="muted">{r.student.studentNo}</span>
              </span>
            ),
            csv: (r) => `${r.student.fullNameEn} (${r.student.studentNo})`,
          },
          {
            key: "package",
            header: t("ce.package"),
            cell: (r) =>
              l === "si"
                ? r.package.nameSi || r.package.nameEn
                : r.package.nameEn,
            csv: (r) => r.package.nameEn,
          },
          {
            key: "price",
            header: t("fin.amount"),
            cell: (r) => money(r.package.price, l),
            csv: (r) => (r.package.price / 100).toFixed(2),
            align: "end",
          },
          {
            key: "period",
            header: t("ce.period"),
            cell: (r) => `${d(r.startsAt)} – ${d(r.endsAt)}`,
            csv: (r) => `${r.startsAt ?? ""} - ${r.endsAt ?? ""}`,
          },
          {
            key: "invoice",
            header: t("ce.invoice"),
            cell: (r) => r.invoice?.number ?? "—",
            hidden: true,
          },
          {
            key: "status",
            header: t("dt.status"),
            cell: (r) => (
              <span className={`chip ${TONE[r.status] ?? ""}`}>
                {t(`ce.sst.${r.status}`)}
              </span>
            ),
            csv: (r) => r.status,
          },
          {
            key: "_a",
            header: t("dt.actions"),
            align: "end",
            csv: () => "",
            cell: (r) =>
              (can(me, "subscriptions.manage") || can(me, "finance.collect")) &&
              ["PENDING", "ACTIVE", "GRACE_PERIOD"].includes(r.status) ? (
                <button
                  type="button"
                  className="icon-btn"
                  title={t("fin.subCancel")}
                  aria-label={`${t("fin.subCancel")} — ${r.student.fullNameEn}`}
                  onClick={() => setCancel(r)}
                >
                  <XCircle size={15} />
                </button>
              ) : null,
          },
        ]}
        toolbar={
          can(me, "subscriptions.manage") || can(me, "finance.collect") ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setOpen(true)}
            >
              + {t("fin.subStart")}
            </button>
          ) : null
        }
      />
      {open && (
        <StartSubscription
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            setReload((x) => x + 1);
          }}
        />
      )}
      {cancel && (
        <CancelSubscription
          sub={cancel}
          onClose={() => setCancel(null)}
          onDone={() => {
            setCancel(null);
            setReload((x) => x + 1);
          }}
        />
      )}
    </>
  );
}
export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t("ui.n.subscriptions")} subtitle={t("ce.subHint")}>
      <Subscriptions />
    </PortalShell>
  );
}
