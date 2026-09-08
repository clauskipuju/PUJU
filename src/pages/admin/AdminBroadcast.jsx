import { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useLanguage } from "../../context/LanguageContext";
import {
  describeFirestoreFailure,
  formatFirestoreFailure,
  logFirebaseError,
} from "../../utils/firebaseError";
import { callAdminBroadcast } from "../../utils/admin/adminCallables";
import { countQuery } from "../../utils/admin/adminData";
import {
  broadcastSendMessageKey,
  deleteInAppAdminBroadcast,
  updateInAppAdminBroadcast,
} from "../../utils/admin/inAppBroadcast";
import {
  BROADCAST_RECIPIENTS,
  BROADCAST_RECIPIENT_LABEL_KEYS,
  BROADCAST_SEND_LABEL_KEYS,
  BROADCAST_TYPES,
  getBroadcastRecipientRole,
  validateBroadcastInput,
} from "../../../functions/lib/policy.js";

function formatTime(value) {
  if (!value) {
    return "—";
  }
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString("en-GB");
}

function recipientLabelKey(value) {
  return BROADCAST_RECIPIENT_LABEL_KEYS[value] || BROADCAST_RECIPIENT_LABEL_KEYS.all;
}

function historyRecipientKey(item) {
  if (BROADCAST_RECIPIENT_LABEL_KEYS[item?.recipient]) {
    return BROADCAST_RECIPIENT_LABEL_KEYS[item.recipient];
  }
  if (item?.recipientScope === "owners") {
    return BROADCAST_RECIPIENT_LABEL_KEYS.owner;
  }
  if (item?.recipientScope === "tenants") {
    return BROADCAST_RECIPIENT_LABEL_KEYS.tenant;
  }
  if (item?.recipientScope === "agents") {
    return BROADCAST_RECIPIENT_LABEL_KEYS.agent;
  }
  return BROADCAST_RECIPIENT_LABEL_KEYS.all;
}

export default function AdminBroadcast() {
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState("info");
  const [recipient, setRecipient] = useState("all");
  const [estimatedCount, setEstimatedCount] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [editingId, setEditingId] = useState("");
  const [deleteId, setDeleteId] = useState("");

  const loadHistory = async () => {
    try {
      const snap = await getDocs(
        query(collection(db, "broadcasts"), orderBy("createdAt", "desc"), limit(20))
      );
      setHistory(snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })));
      setHistoryError("");
    } catch (err) {
      logFirebaseError("admin.broadcastHistory", err);
      setHistoryError(t("admin.broadcast.historyFail"));
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadCount = async () => {
      try {
        const users = collection(db, "users");
        const role = getBroadcastRecipientRole(recipient);
        const count = await countQuery(
          role ? query(users, where("role", "==", role)) : users
        );
        if (!cancelled) {
          setEstimatedCount(count);
        }
      } catch (err) {
        logFirebaseError("admin.broadcastCount", err);
        if (!cancelled) {
          setEstimatedCount(null);
        }
      }
    };

    loadCount();
    return () => {
      cancelled = true;
    };
  }, [recipient]);

  const parsed = validateBroadcastInput({ title, message, type, recipient });
  const selectedRecipient = parsed.recipient || recipient;
  const selectedRecipientLabel = t(recipientLabelKey(selectedRecipient));
  const sendLabel = t(
    BROADCAST_SEND_LABEL_KEYS[selectedRecipient] || BROADCAST_SEND_LABEL_KEYS.all
  );

  const send = async () => {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = editingId
        ? await updateInAppAdminBroadcast({
            broadcastId: editingId,
            title,
            message,
            type,
          })
        : await callAdminBroadcast({
            title,
            message,
            type,
            recipient: selectedRecipient,
          });
      setConfirmOpen(false);
      if (!result.ok) {
        const detail = result.error
          ? formatFirestoreFailure(
              describeFirestoreFailure(result.error, "admin.broadcast.send")
            )
          : "";
        setError(
          detail
            ? `${t(broadcastSendMessageKey(result.reason))}\n${detail}`
            : t(broadcastSendMessageKey(result.reason))
        );
        loadHistory();
        return;
      }
      setStatus(
        t(
          editingId ? "admin.broadcast.updated" : "admin.broadcast.sent",
          {
            count: result.data?.recipientCount ?? result.data?.updatedCount ?? 0,
          }
        )
      );
      setTitle("");
      setMessage("");
      setType("info");
      setRecipient("all");
      setEditingId("");
      loadHistory();
    } catch (error) {
      logFirebaseError("admin.broadcast.send", error);
      setConfirmOpen(false);
      setError(
        `${t("admin.broadcast.sendFail")}\n${formatFirestoreFailure(
          describeFirestoreFailure(error, "admin.broadcast.send")
        )}`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.broadcast.title")}</h1>
      <p>{t("admin.broadcast.help")}</p>

      {error ? (
        <p className="puju-error" role="alert" style={{ whiteSpace: "pre-wrap" }}>
          {error}
        </p>
      ) : null}
      {status ? <p role="status">{status}</p> : null}

      <div className="admin-table-card" style={{ marginTop: 20 }}>
        <label>
          {t("admin.broadcast.fieldTitle")}
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            style={{ display: "block", width: "100%", margin: "8px 0 16px", minHeight: 40 }}
          />
        </label>
        <label>
          {t("admin.broadcast.fieldMessage")}
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={500}
            rows={5}
            style={{ display: "block", width: "100%", margin: "8px 0 16px" }}
          />
        </label>
        <label htmlFor="broadcast-recipients">
          {t("admin.broadcast.recipients")}
          <select
            id="broadcast-recipients"
            value={recipient}
            disabled={Boolean(editingId)}
            onChange={(event) => setRecipient(event.target.value)}
            style={{ display: "block", margin: "8px 0 16px", minHeight: 40, minWidth: 220 }}
          >
            {BROADCAST_RECIPIENTS.map((item) => (
              <option key={item} value={item}>
                {t(recipientLabelKey(item))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("admin.broadcast.fieldType")}
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
            style={{ display: "block", margin: "8px 0 16px", minHeight: 40 }}
          >
            {BROADCAST_TYPES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <h2>{t("admin.broadcast.preview")}</h2>
        <article className="admin-stat" style={{ marginBottom: 16 }}>
          <h3>{parsed.title || t("admin.broadcast.fieldTitle")}</h3>
          <p style={{ fontSize: "1rem" }}>{parsed.message || "—"}</p>
          <p style={{ fontSize: "1rem", fontWeight: 600 }}>
            {t("admin.broadcast.recipients")}: {selectedRecipientLabel}
          </p>
          <p style={{ fontSize: "1rem", fontWeight: 600 }}>
            {t("admin.broadcast.recipientsCount", {
              count: estimatedCount == null ? "—" : estimatedCount,
            })}
          </p>
          <p>{parsed.type}</p>
        </article>

        <button
          type="button"
          className="puju-btn puju-btn--primary"
          disabled={busy || !parsed.ok}
          onClick={() => setConfirmOpen(true)}
        >
          {editingId ? t("admin.broadcast.save") : sendLabel}
        </button>
        {editingId ? (
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={busy}
            style={{ marginLeft: 8 }}
            onClick={() => {
              setEditingId("");
              setTitle("");
              setMessage("");
              setType("info");
              setRecipient("all");
            }}
          >
            {t("common.cancel")}
          </button>
        ) : null}
      </div>

      <div className="admin-table-card" style={{ marginTop: 24 }}>
        <h2>{t("admin.broadcast.history")}</h2>
        {historyError ? (
          <p className="puju-error" role="alert">
            {historyError}
          </p>
        ) : history.length === 0 ? (
          <p>{t("admin.broadcast.historyEmpty")}</p>
        ) : (
          history.map((item) => (
            <article key={item.id} className="admin-user-card" style={{ marginTop: 12 }}>
              <h2>{item.title}</h2>
              <p>{item.message}</p>
              <p>
                {item.type} · {t(historyRecipientKey(item))} ·{" "}
                {item.recipientCount} · {formatTime(item.createdAt)}
              </p>
              <div className="admin-pager">
                <button
                  type="button"
                  className="puju-btn puju-btn--outline"
                  disabled={busy}
                  onClick={() => {
                    setEditingId(item.id);
                    setTitle(item.title || "");
                    setMessage(item.message || "");
                    setType(item.type || "info");
                    setRecipient(item.recipient || "all");
                    setError("");
                    setStatus("");
                  }}
                >
                  {t("admin.broadcast.edit")}
                </button>
                <button
                  type="button"
                  className="puju-btn puju-btn--outline"
                  disabled={busy}
                  onClick={() => setDeleteId(item.id)}
                >
                  {t("admin.broadcast.delete")}
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {confirmOpen ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-table-card">
            <h2>
              {editingId
                ? t("admin.broadcast.confirmEditTitle")
                : t("admin.broadcast.confirmTitle")}
            </h2>
            <p>
              {editingId
                ? t("admin.broadcast.confirmEditText")
                : t("admin.broadcast.confirmText")}
            </p>
            <p>
              <strong>{parsed.title}</strong>
            </p>
            <p>{parsed.message}</p>
            <p>
              {t("admin.broadcast.recipients")}: {selectedRecipientLabel}
            </p>
            <p>
              {t("admin.broadcast.recipientsCount", {
                count: editingId
                  ? history.find((item) => item.id === editingId)?.recipientCount ??
                    "—"
                  : estimatedCount == null
                    ? "—"
                    : estimatedCount,
              })}
            </p>
            <div className="admin-pager">
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                disabled={busy}
                onClick={send}
              >
                {busy ? t("admin.broadcast.sending") : t("common.yes")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
              >
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteId ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-table-card">
            <h2>{t("admin.broadcast.confirmDeleteTitle")}</h2>
            <p>{t("admin.broadcast.confirmDeleteText")}</p>
            <div className="admin-pager">
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                disabled={busy}
                onClick={async () => {
                  const targetId = deleteId;
                  setBusy(true);
                  setError("");
                  setStatus("");
                  try {
                    const result = await deleteInAppAdminBroadcast({
                      broadcastId: targetId,
                    });
                    setDeleteId("");
                    if (!result.ok) {
                      const detail = result.error
                        ? formatFirestoreFailure(
                            describeFirestoreFailure(
                              result.error,
                              "admin.broadcast.delete"
                            )
                          )
                        : "";
                      setError(
                        detail
                          ? `${t(broadcastSendMessageKey(result.reason))}\n${detail}`
                          : t(broadcastSendMessageKey(result.reason))
                      );
                      return;
                    }
                    setStatus(t("admin.broadcast.deleted"));
                    if (editingId === targetId) {
                      setEditingId("");
                    }
                    loadHistory();
                  } catch (error) {
                    logFirebaseError("admin.broadcast.delete", error);
                    setError(t("admin.broadcast.sendFail"));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? t("admin.broadcast.deleting") : t("common.yes")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                disabled={busy}
                onClick={() => setDeleteId("")}
              >
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
