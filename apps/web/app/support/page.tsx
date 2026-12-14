"use client";

import { useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n";
import { api, errorMessage } from "@/lib/api";
import { PortalShell, useMe } from "@/components/Portal";
import { WithChild } from "@/components/ChildPicker";
import { Input, Select, Textarea, useToast } from "@/components/Ui";
import { State, useLoad } from "@/components/Views";

const CATEGORIES = ["ACADEMIC", "PAYMENT", "TECHNICAL", "GENERAL"];

function Board({ studentId }: { studentId?: string }) {
  const t = useT();
  const l = useLocale();
  const me = useMe();
  const toast = useToast();
  const staff = me.permissions.includes("support.handle");
  const list = useLoad<any[]>("/support/tickets");
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<any>(open ? `/support/tickets/${open}` : null, [open]);
  const agents = useLoad<any[]>(staff ? "/support/agents" : null, [staff]);
  const [err, setErr] = useState("");
  const [detailErr, setDetailErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // React clears currentTarget once the handler waits for the network.
    const form = e.currentTarget;
    const fd = new FormData(form);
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
      form.reset();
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
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get("file");
    const body = String(fd.get("body") ?? "").trim();
    setReplyBusy(true);
    setDetailErr("");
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
      form.reset();
      detail.reload();
      list.reload();
    } catch (x) {
      setDetailErr(errorMessage(x, t));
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
    setDetailErr("");
    try {
      await api(`/support/tickets/${open}`, { method: "PATCH", body: change });
      detail.reload();
      list.reload();
    } catch (x) {
      setDetailErr(errorMessage(x, t));
    } finally {
      setStatusBusy(false);
    }
  }
  // The previous request stays in memory while the next one loads, so it must not be shown as the chosen one.
  const ticket = detail.data?.id === open ? detail.data : null;
  const authorName = (id: string) =>
    id === me.id
      ? t("adm.you")
      : staff && id === ticket?.createdById
        ? (list.data?.find((x) => x.id === open)?.createdBy ?? t("sp.title"))
        : (agents.data?.find((x) => x.id === id)?.displayName ?? t("sp.title"));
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
          loading={list.loading && !list.data}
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
                aria-pressed={open === x.id}
                onClick={() => {
                  setDetailErr("");
                  setOpen(x.id);
                }}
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
        {open && !ticket && (
          <State loading={detail.loading} error={detail.error}>
            {null}
          </State>
        )}
        {open && ticket && (
          <div className="support-detail" key={open}>
            {detailErr && (
              <div className="alert alert-bad" role="alert">
                {detailErr}
              </div>
            )}
            <div
              className="row"
              style={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <h3>{ticket.subject}</h3>
              {staff && (
                <div className="row" style={{ gap: ".5rem" }}>
                  <label className="field" style={{ margin: 0, minWidth: 150 }}>
                    <span className="sr-only">{t("sp.status")}</span>
                    <select
                      value={ticket.status}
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
                      value={ticket.assignedToId ?? ""}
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
              {ticket.messages.map((m: any) => (
                <article key={m.id} className="support-message">
                  <p>{m.body}</p>
                  {m.hasAttachment && (
                    <a className="btn btn-ghost btn-sm" href={m.attachmentUrl}>
                      {t("actions.download")}
                    </a>
                  )}
                  <small className="muted">
                    {new Date(m.createdAt).toLocaleString(
                      l === "si" ? "si-LK" : "en-LK",
                      {
                        timeZone: "Asia/Colombo",
                        dateStyle: "medium",
                        timeStyle: "short",
                      },
                    )}{" "}
                    · {authorName(m.authorId)}
                  </small>
                </article>
              ))}
            </div>
            {ticket.status !== "CLOSED" && (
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
            {ticket.status === "CLOSED" && (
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
