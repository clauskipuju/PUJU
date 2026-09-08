import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { logFirebaseError } from "../../utils/firebaseError";
import { ACCOUNT_STATUSES } from "../../utils/moderation/admin";
import {
  canUserChangeAccountStatus,
  getAccountStatus,
  removalKeepsHistoricalRecords,
} from "../../utils/admin/accountStatus";
import {
  formatUserLocation,
  summarizeOwnerProperties,
} from "../../utils/admin/userManagement";
import { formatListingLocation } from "../../utils/listingDisplay";
import { getListingModerationStatus } from "../../utils/moderation/listingModeration";
import { ADMIN_ACTIVITY_ACTIONS } from "../../utils/admin/adminActivity";
import { logAdminActivity } from "../../utils/admin/adminData";
import {
  callAdminRemoveUser,
  callAdminRestoreUser,
  callAdminSuspendUser,
} from "../../utils/admin/adminCallables";

function formatDate(value) {
  if (!value) {
    return "—";
  }
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminUserDetails() {
  const { userId } = useParams();
  const { user, isAdmin } = useAuth();
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);
  const [houses, setHouses] = useState([]);
  const [confirm, setConfirm] = useState(null);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const snap = await getDoc(doc(db, "users", userId));
        if (snap.exists()) {
          setProfile({ id: snap.id, ...snap.data() });
        }
        const houseSnap = await getDocs(
          query(collection(db, "houses"), where("ownerId", "==", userId))
        );
        setHouses(houseSnap.docs.map((houseDoc) => ({ id: houseDoc.id, ...houseDoc.data() })));
        if (user?.uid) {
          await logAdminActivity({
            adminUid: user.uid,
            action: ADMIN_ACTIVITY_ACTIONS.USER_VIEWED,
            targetUserId: userId,
          });
        }
      } catch (error) {
        logFirebaseError("admin.userDetails", error);
      }
    };

    load();
  }, [userId, user?.uid]);

  const applyStatus = async (nextStatus) => {
    const allowed = canUserChangeAccountStatus({
      actorIsAdmin: isAdmin,
      actorId: user?.uid,
      targetId: userId,
    });
    if (!allowed) {
      setMessage(t("admin.actionDenied"));
      setConfirm(null);
      return;
    }

    const result =
      nextStatus === ACCOUNT_STATUSES.SUSPENDED
        ? await callAdminSuspendUser({ targetUid: userId, reason })
        : nextStatus === ACCOUNT_STATUSES.REMOVED
          ? await callAdminRemoveUser({ targetUid: userId, reason })
          : await callAdminRestoreUser({ targetUid: userId, reason });

    if (!result.ok) {
      setMessage(result.error || t("admin.actionFail"));
      setConfirm(null);
      return;
    }

    try {
      const snap = await getDoc(doc(db, "users", userId));
      if (snap.exists()) {
        setProfile({ id: snap.id, ...snap.data() });
      }
      setMessage(t("admin.actionOk"));
    } catch (error) {
      logFirebaseError("admin.userStatus", error);
      setMessage(t("admin.actionOk"));
    }
    setConfirm(null);
    setReason("");
  };

  if (!profile) {
    return <p>{t("common.loading")}</p>;
  }

  const stats = summarizeOwnerProperties(houses, userId);
  const status = getAccountStatus(profile);
  const historical = removalKeepsHistoricalRecords();

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{profile.fullName || t("admin.userDetails")}</h1>
      {message ? <p>{message}</p> : null}

      <div className="admin-grid">
        <article className="admin-stat">
          <h3>{t("admin.profile")}</h3>
          <p style={{ fontSize: "1rem", fontWeight: 600 }}>
            {profile.fullName || "—"}
            <br />
            {profile.email || "—"}
            <br />
            {profile.phone || "—"}
            <br />
            {formatUserLocation(profile, t("admin.locationMissing"))}
            <br />
            {profile.role || "—"}
            <br />
            {formatDate(profile.createdAt)}
            <br />
            {status}
            <br />
            {t("admin.suspendReason")}:{" "}
            {profile.accountStatusReason || profile.suspensionReason || "—"}
            <br />
            {t("admin.suspendedAt")}: {formatDate(profile.suspendedAt)}
            <br />
            {t("admin.suspendedBy")}: {profile.suspendedBy || "—"}
          </p>
        </article>
        <article className="admin-stat">
          <h3>{t("admin.stat.properties")}</h3>
          <p>{stats.total}</p>
        </article>
        <article className="admin-stat">
          <h3>{t("houses.statusApproved")}</h3>
          <p>{stats.approved}</p>
        </article>
        <article className="admin-stat">
          <h3>{t("houses.statusPending")}</h3>
          <p>{stats.pending}</p>
        </article>
        <article className="admin-stat">
          <h3>{t("houses.statusRejected")}</h3>
          <p>{stats.rejected}</p>
        </article>
        <article className="admin-stat">
          <h3>{t("houses.statusFlagged")}</h3>
          <p>{stats.flagged}</p>
        </article>
      </div>

      <div className="admin-pager" style={{ marginBottom: 20 }}>
        {status !== ACCOUNT_STATUSES.SUSPENDED && status !== ACCOUNT_STATUSES.REMOVED ? (
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            onClick={() => setConfirm("suspend")}
          >
            {t("admin.suspend")}
          </button>
        ) : (
          <button
            type="button"
            className="puju-btn puju-btn--success"
            onClick={() => setConfirm("unsuspend")}
          >
            {t("admin.unsuspend")}
          </button>
        )}
        {status !== ACCOUNT_STATUSES.REMOVED ? (
          <button
            type="button"
            className="puju-btn puju-btn--danger"
            onClick={() => setConfirm("remove")}
          >
            {t("admin.remove")}
          </button>
        ) : null}
      </div>

      <div className="admin-table-card">
        <h2>{t("admin.userProperties")}</h2>
        {houses.length === 0 ? (
          <p>{t("admin.noProperties")}</p>
        ) : (
          houses.map((house) => (
            <p key={house.id}>
              <Link to={`/house/${house.id}`}>{house.title || "—"}</Link>
              {" · "}
              {house.type || "—"}
              {" · "}
              {house.price ?? "—"}
              {" · "}
              {formatListingLocation(house, t("admin.locationMissing"))}
              {" · "}
              {getListingModerationStatus(house)}
              {" · "}
              {formatDate(house.createdAt)}
            </p>
          ))
        )}
      </div>

      {confirm ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-table-card">
            {confirm === "remove" ? (
              <>
                <h2>{t("admin.removeTitle")}</h2>
                <p>
                  {profile.fullName} · {profile.role} · {stats.total}{" "}
                  {t("admin.col.properties")}
                </p>
                <p>{t("admin.removeWarning")}</p>
                <p>
                  Auth delete: {String(historical.deletesAuthAccount)} / cascade houses:{" "}
                  {String(historical.cascadeDeletesHouses)}
                </p>
              </>
            ) : (
              <>
                <h2>
                  {confirm === "suspend"
                    ? t("admin.suspendConfirm")
                    : t("admin.unsuspendConfirm")}
                </h2>
              </>
            )}
            <label style={{ display: "block", marginTop: 12 }}>
              {t("admin.suspendReason")}
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={240}
                rows={3}
                style={{ display: "block", width: "100%", marginTop: 8 }}
              />
            </label>
            <div className="admin-pager">
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                onClick={() =>
                  applyStatus(
                    confirm === "suspend"
                      ? ACCOUNT_STATUSES.SUSPENDED
                      : confirm === "remove"
                        ? ACCOUNT_STATUSES.REMOVED
                        : ACCOUNT_STATUSES.ACTIVE
                  )
                }
              >
                {t("common.yes")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                onClick={() => setConfirm(null)}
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
