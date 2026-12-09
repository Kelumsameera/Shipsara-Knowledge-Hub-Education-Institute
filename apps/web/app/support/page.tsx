"use client";

import { useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { useT } from "@/lib/i18n";
import { api, errorMessage } from "@/lib/api";
import { PortalShell, useMe } from "@/components/Portal";
import { WithChild } from "@/components/ChildPicker";
import { Input, Select, Textarea, useToast } from "@/components/Ui";
import { State, useLoad } from "@/components/Views";

const CATEGORIES = ["ACADEMIC", "PAYMENT", "TECHNICAL", "GENERAL"];

function Board({ studentId }: { studentId?: string }) {
  const t = useT();
  const me = useMe();
  const toast = useToast();
  const staff = me.permissions.includes("support.handle");
  const list = useLoad<any[]>("/support/tickets");
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<any>(open ? `/support/tickets/${open}` : null, [open]);
  const agents = useLoad<any[]>(staff ? "/support/agents" : null, [staff]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setErr("");
    try {
      await api("/support/tickets", {
        method: "POST",
        body: {
          category: String(fd.get("category")),
          subject: String(fd.get("subject")).trim(),
          body: String(fd.get("body")).trim(),
          ...(studentId ? { studentId } : {}),
        },
      });
      (e.currentTarget as HTMLFormElement).reset();
      toast(true, t("sp.created"));
      list.reload();
    } catch (x) {
      setErr(errorMessage(x, t));
    } finally {
      setBusy(false);
    }
  }
  async function reply(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!open) return;
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    const body = String(fd.get("body") ?? "").trim();
    setReplyBusy(true);
    setErr("");
    try {
      if (file instanceof File && file.size > 0) {
        const data = new FormData();
        data.append("body", body);
        data.append("file", file);
        await api(`/support/tickets/${open}/messages/attachment`, {
          method: "POST",
          body: data,
        });
      } else
        await api(`/support/tickets/${open}/messages`, {
          method: "POST",
          body: { body },
        });
      (e.currentTarget as HTMLFormElement).reset();
      detail.reload();
      list.reload();
    } catch (x) {
      setErr(errorMessage(x, t));
    } finally {
      setReplyBusy(false);
    }
  }
  async function updateTicket(change: {
    status?: string;
    assignedToId?: string | null;
  }) {
    if (!open) return;
    setStatusBusy(true);
    setErr("");
    try {
      await api(`/support/tickets/${open}`, { method: "PATCH", body: change });
      detail.reload();
      list.reload();
    } catch (x) {
      setErr(errorMessage(x, t));
    } finally {
      setStatusBusy(false);
    }
  }
  return (
    <div className="dash" style={{ alignItems: "start" }}>
      <section className="card w4">
        <div className="card-h">
          <h2>
            <MessageCircle size={18} aria-hidden />
            {t("sp.newTicket")}
          </h2>
        </div>
        {err && (
          <div className="alert alert-bad" role="alert">
            {err}
          </div>
        )}
        <form onSubmit={create} className="stack">
          <Select
            name="category"
            label={t("sp.category")}
            options={CATEGORIES.map((x) => [x, t(`sp.categories.${x}`)])}
          />
          <Input
            name="subject"
            label={t("sp.subject")}
            required
            minLength={3}
            maxLength={160}
          />
          <Textarea
            name="body"
            label={t("sp.message")}
            required
            minLength={1}
            maxLength={5000}
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? t("web.loading") : t("sp.create")}
          </button>
        </form>
      </section>
      <section className="card w8">
        <div className="card-h">
          <h2>{t("sp.title")}</h2>
        </div>
        <State
          loading={list.loading}
          error={list.error}
          empty={!list.data?.length}
          emptyText={t("sp.empty")}
        >
          <div className="stack">
            {list.data?.map((x) => (
              <button
                type="button"
                key={x.id}
                className={`support-row ${open === x.id ? "selected" : ""}`}
                onClick={() => setOpen(x.id)}
              >
                <span>
                  <b>{x.subject}</b>
                  <small>
                    {t(`sp.categories.${x.category}`)} · {x.createdBy}
                  </small>
                </span>
                <span
                  className={`chip ${x.status === "OPEN" ? "chip-warn" : x.status === "RESOLVED" ? "chip-ok" : ""}`}
                >
                  {t(`sp.statuses.${x.status}`)}
                </span>
              </button>
            ))}
          </div>
        </State>
        {open && detail.data && (
          <div className="support-detail">
            <div
              className="row"
              style={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <h3>{detail.data.subject}</h3>
              {staff && (
                <div className="row" style={{ gap: ".5rem" }}>
                  <label className="field" style={{ margin: 0, minWidth: 150 }}>
                    <span className="sr-only">{t("sp.status")}</span>
                    <select
                      value={detail.data.status}
                      disabled={statusBusy}
                      onChange={(e) => updateTicket({ status: e.target.value })}
                    >
                      {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map(
                        (x) => (
                          <option key={x} value={x}>
                            {t(`sp.statuses.${x}`)}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label className="field" style={{ margin: 0, minWidth: 170 }}>
                    <span className="sr-only">{t("sp.assignedTo")}</span>
                    <select
                      value={detail.data.assignedToId ?? ""}
                      disabled={statusBusy || !agents.data}
                      onChange={(e) =>
                        updateTicket({ assignedToId: e.target.value || null })
                      }
                    >
                      <option value="">{t("sp.assignedTo")}</option>
                      {agents.data?.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>
            <div className="stack">
              {detail.data.messages.map((m: any) => (
                <article key={m.id} className="support-message">
                  <p>{m.body}</p>
                  {m.hasAttachment && (
                    <a className="btn btn-ghost btn-sm" href={m.attachmentUrl}>
                      {t("actions.download")}
                    </a>
                  )}
                  <small className="muted">
                    {new Date(m.createdAt).toLocaleString()} ·{" "}
                    {m.authorId === me.id
                      ? t("ui.p.name")
                      : staff
                        ? t("sp.assignedTo")
                        : t("sp.title")}
                  </small>
                </article>
              ))}
            </div>
            {detail.data.status !== "CLOSED" && (
              <form onSubmit={reply} className="row support-reply">
                <Textarea
                  name="body"
                  label={t("sp.reply")}
                  required
                  maxLength={5000}
                />
                <label className="field">
                  <span>{t("as.attachment")}</span>
                  <input
                    type="file"
                    name="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp,.docx"
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={replyBusy}>
                  <Send size={15} aria-hidden />
                  {t("sp.send")}
                </button>
              </form>
            )}
            {detail.data.status === "CLOSED" && (
              <p className="muted">{t("sp.closed")}</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function Page() {
  const t = useT();
  return <PortalShell title={t("sp.title")}><SupportBody /></PortalShell>;
}

/** Rendered inside PortalShell so the signed-in user (useMe) is available. */
function SupportBody() {
  const me = useMe();
  return (
    me.activeRole === "PARENT" ? (
      <WithChild>{(id) => <Board studentId={id} />}</WithChild>
    ) : (
      <Board
        studentId={me.activeRole === "STUDENT" ? me.studentId : undefined}
      />
    )
  );
}
