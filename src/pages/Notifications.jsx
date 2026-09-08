import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  onSnapshot,
  updateDoc,
  writeBatch,
} from "firebase/firestore";

import { db } from "../firebase";
import { formatFirestoreFailure } from "../utils/firebaseError";
import {
  canDeleteNotification,
  chunkIds,
  mapNotificationDocs,
  ownedIdsFromServerDocs,
  reportNotificationDeleteFailure,
  shouldApplyNotificationSnapshot,
  shouldShowDeleteAll,
} from "../utils/notificationDelete";
import { resolveNotificationTarget } from "../utils/notificationTarget";
import {
  ownedNotificationsQuery,
  sortNotificationsNewestFirst,
} from "../utils/notificationsInbox";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";

function notificationIcon(type) {
  if (type === "offer" || type === "success") {
    return "✅";
  }
  if (type === "error") {
    return "⚠️";
  }
  return "🔔";
}

export default function Notifications({ embedded = false }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    const unsubscribe = onSnapshot(
      ownedNotificationsQuery(collection(db, "notifications"), user.uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!shouldApplyNotificationSnapshot(snapshot)) {
          return;
        }

        setNotifications(
          sortNotificationsNewestFirst(mapNotificationDocs(snapshot.docs))
        );
        setLoading(false);
      },
      (error) => {
        reportNotificationDeleteFailure(
          "Notifications.load",
          error,
          "onSnapshot.notifications"
        );
        setActionError(t("notifications.loadFail"));
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, t]);

  const formatDate = (timestamp) => {
    if (!timestamp?.toDate) {
      return "";
    }

    return timestamp.toDate().toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const markAsRead = async (id) => {
    try {
      setActionError("");
      await updateDoc(doc(db, "notifications", id), {
        read: true,
      });
      return true;
    } catch (error) {
      reportNotificationDeleteFailure(
        "Notifications.markAsRead",
        error,
        "updateDoc.notifications"
      );
      setActionError(t("notifications.updateFail"));
      return false;
    }
  };

  const markAllAsRead = async () => {
    const unread = notifications.filter(
      (notification) => !notification.read
    );

    if (unread.length === 0) {
      return;
    }

    try {
      setMarkingAll(true);
      setActionError("");
      const batch = writeBatch(db);

      unread.forEach((notification) => {
        batch.update(doc(db, "notifications", notification.id), {
          read: true,
        });
      });

      await batch.commit();
    } catch (error) {
      reportNotificationDeleteFailure(
        "Notifications.markAllAsRead",
        error,
        "writeBatch.update.notifications"
      );
      setActionError(t("notifications.updateFail"));
    } finally {
      setMarkingAll(false);
    }
  };

  const deleteNotification = async (notification) => {
    const uid = user?.uid;
    if (!canDeleteNotification(notification, uid)) {
      return;
    }

    try {
      setDeletingId(notification.id);
      setActionError("");
      await deleteDoc(doc(db, "notifications", notification.id));
    } catch (error) {
      const failure = reportNotificationDeleteFailure(
        "Notifications.delete",
        error,
        "deleteDoc.notifications"
      );
      setActionError(
        `${t("notifications.deleteFail")}\n${formatFirestoreFailure(failure)}`
      );
    } finally {
      setDeletingId(null);
    }
  };

  const deleteAllNotifications = async () => {
    const uid = user?.uid;
    if (!uid) {
      return;
    }

    let operation = "getDocsFromServer.notifications";

    try {
      setDeletingAll(true);
      setActionError("");

      const snapshot = await getDocsFromServer(
        ownedNotificationsQuery(collection(db, "notifications"), uid)
      );
      const ids = ownedIdsFromServerDocs(snapshot.docs, uid);

      operation = "writeBatch.delete.notifications";
      for (const chunk of chunkIds(ids)) {
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.delete(doc(db, "notifications", id));
        });
        await batch.commit();
      }

      setConfirmDeleteAll(false);
    } catch (error) {
      const failure = reportNotificationDeleteFailure(
        "Notifications.deleteAll",
        error,
        operation
      );
      setActionError(
        `${t("notifications.deleteFail")}\n${formatFirestoreFailure(failure)}`
      );
    } finally {
      setDeletingAll(false);
    }
  };

  const unreadCount = notifications.filter(
    (notification) => !notification.read
  ).length;
  const showDeleteAll = shouldShowDeleteAll(notifications);
  const busy = markingAll || deletingAll;

  const openNotification = async (notification) => {
    if (!notification?.id || busy || deletingId === notification.id) {
      return;
    }

    const target = resolveNotificationTarget(notification);
    let marked = true;

    if (!notification.read) {
      marked = await markAsRead(notification.id);
    }

    if (marked && target.to) {
      navigate(target.to);
    }
  };

  return (
    <div className={embedded ? "puju-notif-embedded" : "puju-app-shell"}>
      {!embedded && <Navbar />}
      <div className={embedded ? "puju-notif-embedded-inner" : "puju-page puju-page--narrow"}>
        <section className="puju-card puju-card--3d puju-notif-page">
          <div className="puju-notif-header">
            <h1 className="puju-page-title">🔔 {t("notifications.title")}</h1>
            <div className="puju-notif-toolbar">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="puju-btn puju-btn--outline puju-notif-toolbar-btn"
                  disabled={busy}
                  onClick={markAllAsRead}
                >
                  {markingAll ? t("notifications.updating") : t("notifications.markAll")}
                </button>
              )}
              {showDeleteAll && (
                <button
                  type="button"
                  className="puju-btn puju-notif-delete-all"
                  disabled={busy}
                  onClick={() => setConfirmDeleteAll(true)}
                >
                  🗑️ {deletingAll ? t("notifications.deleting") : t("notifications.deleteAll")}
                </button>
              )}
            </div>
          </div>

          {actionError ? (
            <pre className="puju-error puju-notif-error">{actionError}</pre>
          ) : null}

          {loading ? (
            <div className="puju-loading">{t("notifications.loading")}</div>
          ) : notifications.length === 0 ? (
            <div className="puju-empty puju-notif-empty">
              <span className="puju-notif-empty-icon" aria-hidden="true">🔔</span>
              <p>{t("notifications.empty")}</p>
            </div>
          ) : (
            <ul className="puju-notif-list">
              {notifications.map((notification) => (
                <li
                  key={notification.id}
                  className={`puju-card puju-card--3d puju-notif-item ${
                    notification.read ? "is-read" : "is-unread"
                  }`}
                >
                  <button
                    type="button"
                    className="puju-notif-open"
                    disabled={busy || deletingId === notification.id}
                    onClick={() => openNotification(notification)}
                    aria-label={notification.title || t("notifications.title")}
                  >
                    <span className="puju-notif-item-icon" aria-hidden="true">
                      {notificationIcon(notification.type)}
                    </span>
                    <div className="puju-notif-item-body">
                      <h2 className="puju-notif-item-title">
                        {notification.title}
                      </h2>
                      <p className="puju-notif-item-message">
                        {notification.message}
                      </p>
                      {notification.createdAt && (
                        <p className="puju-notif-item-date">
                          {formatDate(notification.createdAt)}
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="puju-notif-item-actions">
                    {!notification.read && (
                      <button
                        type="button"
                        className="puju-notif-mark-read"
                        disabled={busy || deletingId === notification.id}
                        onClick={() => markAsRead(notification.id)}
                      >
                        {t("notifications.markRead")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="puju-notif-icon-btn"
                      disabled={busy || deletingId === notification.id}
                      aria-label={t("notifications.deleteAria")}
                      title={t("notifications.deleteAria")}
                      onClick={() => deleteNotification(notification)}
                    >
                      {deletingId === notification.id ? "…" : "🗑️"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {confirmDeleteAll ? (
        <div
          className="puju-modal-backdrop"
          role="presentation"
          onClick={() => !deletingAll && setConfirmDeleteAll(false)}
        >
          <div
            className="puju-card puju-card--3d puju-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="puju-notif-delete-all-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="puju-notif-delete-all-title" className="puju-section-title">
              {t("notifications.deleteAllTitle")}
            </h2>
            <p className="puju-modal-text">{t("notifications.deleteAllBody")}</p>
            {actionError ? (
              <pre className="puju-error puju-notif-error">{actionError}</pre>
            ) : null}
            <div className="puju-modal-actions">
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                disabled={deletingAll}
                onClick={() => setConfirmDeleteAll(false)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="puju-btn puju-notif-delete-all"
                disabled={deletingAll}
                onClick={deleteAllNotifications}
              >
                {deletingAll
                  ? t("notifications.deleting")
                  : t("notifications.deleteAllConfirmBtn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
