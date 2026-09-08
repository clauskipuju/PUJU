import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  startAfter,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { countQuery, logAdminActivity } from "../../utils/admin/adminData";
import {
  ADMIN_MODERATION_PAGE_SIZE,
  FLAG_REASONS,
  FLAG_REASON_MESSAGE_KEYS,
  REJECT_REASONS,
  REJECT_REASON_MESSAGE_KEYS,
  activityActionForListingDecision,
  activityActionForReportStatus,
  chunkIds,
  countReportsByProperty,
  emptyStateKeyForTab,
  formatReportCountLabel,
  getModerationSearchStrategy,
  matchesModerationSearch,
  uniquePropertyIdsFromReports,
  validateAdminModerationAction,
} from "../../utils/admin/moderationDashboard";
import { ADMIN_QUEUE_TABS, buildAdminQueueItem } from "../../utils/moderation/adminQueue";
import {
  ADMIN_LISTING_ACTIONS,
  ADMIN_REPORT_STATUSES,
  buildAdminListingUpdate,
  buildAdminReportUpdate,
} from "../../utils/moderation/admin";
import { getListingModerationStatus } from "../../utils/moderation/listingModeration";
import { REPORT_REASON_MESSAGE_KEYS } from "../../utils/moderation/reports";
import { buildModerationReviewRecord, sortModerationHistory } from "../../utils/moderation/reviews";
import { formatListingLocation, formatListingPostedAt } from "../../utils/listingDisplay";
import {
  describeFirestoreFailure,
  getAdminErrorMessageKey,
  logFirebaseError,
} from "../../utils/firebaseError";
import "../../styles/AdminModeration.css";

function toData(snap) {
  return { id: snap.id, ...snap.data() };
}

function formatWhen(value) {
  return formatListingPostedAt(value)?.date || "—";
}

export default function AdminModeration() {
  const { t } = useLanguage();
  const { user, isAdmin } = useAuth();
  const [tab, setTab] = useState("pending");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [listings, setListings] = useState([]);
  const [reports, setReports] = useState([]);
  const [inboxReports, setInboxReports] = useState([]);
  const [owners, setOwners] = useState({});
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState(null);
  const [pageStack, setPageStack] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [view, setView] = useState("queue");
  const [selected, setSelected] = useState(null);
  const [selectedReports, setSelectedReports] = useState([]);
  const [history, setHistory] = useState([]);
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState("");
  const [adminNote, setAdminNote] = useState("");

  useEffect(() => {
    loadCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadPage({ reset: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const fail = (context, err) => {
    logFirebaseError(context, err);
    setError(t(getAdminErrorMessageKey(err)));
  };

  const loadCounts = async () => {
    try {
      const houses = collection(db, "houses");
      const [pending, flagged, reported, rejected, approved] = await Promise.all([
        countQuery(query(houses, where("moderationStatus", "==", "pending"))),
        countQuery(query(houses, where("moderationStatus", "==", "flagged"))),
        countQuery(collection(db, "reports")),
        countQuery(query(houses, where("moderationStatus", "==", "rejected"))),
        countQuery(query(houses, where("moderationStatus", "==", "approved"))),
      ]);
      setCounts({ pending, flagged, reported, rejected, approved });
    } catch (err) {
      fail("admin.moderation.counts", err);
    }
  };

  const loadOwners = async (houses) => {
    const ids = [...new Set(houses.map((house) => house.ownerId).filter(Boolean))];
    const next = {};
    await Promise.all(
      ids.map(async (ownerId) => {
        try {
          const snap = await getDoc(doc(db, "users", ownerId));
          if (snap.exists()) {
            const data = snap.data();
            next[ownerId] = {
              fullName: data.fullName || "",
              role: data.role || "",
              phone: data.phone || "",
            };
            return;
          }
        } catch (err) {
          const kind = describeFirestoreFailure(err).kind;
          logFirebaseError("admin.moderation.owner", err);
          if (kind === "permission_denied" || kind === "failed_precondition") {
            throw err;
          }
        }
        const pub = await getDoc(doc(db, "userPublic", ownerId));
        if (pub.exists()) {
          next[ownerId] = {
            fullName: pub.data().fullName || "",
            role: pub.data().role || "",
            phone: "",
          };
        }
      })
    );
    setOwners(next);
  };

  const loadReportCounts = async (propertyIds) => {
    if (!propertyIds.length) {
      return [];
    }
    const found = [];
    for (const chunk of chunkIds(propertyIds, 10)) {
      const snap = await getDocs(
        query(collection(db, "reports"), where("propertyId", "in", chunk))
      );
      found.push(...snap.docs.map(toData));
    }
    return found;
  };

  const loadPage = async ({ reset = false, direction = "next" } = {}) => {
    try {
      setError("");
      setNotice("");
      setLoading(true);
      let stack = pageStack;
      let pageCursor = null;
      if (!reset) {
        if (direction === "next") {
          pageCursor = cursor;
        } else {
          stack = pageStack.slice(0, -1);
          pageCursor = stack.at(-1) || null;
        }
      }

      if (tab === "reported") {
        const constraints = [];
        if (pageCursor) {
          constraints.push(startAfter(pageCursor));
        }
        constraints.push(limit(ADMIN_MODERATION_PAGE_SIZE + 1));
        const snap = await getDocs(query(collection(db, "reports"), ...constraints));
        const docs = snap.docs;
        const hasExtra = docs.length > ADMIN_MODERATION_PAGE_SIZE;
        const pageDocs = hasExtra ? docs.slice(0, ADMIN_MODERATION_PAGE_SIZE) : docs;
        const pageReports = pageDocs.map(toData);
        const propertyIds = uniquePropertyIdsFromReports(pageReports, ADMIN_MODERATION_PAGE_SIZE);
        const houses = [];
        for (const propertyId of propertyIds) {
          const houseSnap = await getDoc(doc(db, "houses", propertyId));
          if (houseSnap.exists()) {
            houses.push(toData(houseSnap));
          }
        }
        setInboxReports(pageReports);
        setListings(houses);
        setReports(pageReports);
        setHasMore(hasExtra);
        setCursor(pageDocs.at(-1) || null);
        if (reset) {
          setPageStack([]);
        } else if (direction === "next") {
          setPageStack(pageCursor ? [...pageStack, pageCursor] : pageStack);
        } else {
          setPageStack(stack);
        }
        await loadOwners(houses);
        setLoading(false);
        return;
      }

      const housesRef = collection(db, "houses");
      const constraints = [];
      if (tab !== "all") {
        constraints.push(where("moderationStatus", "==", tab));
      }
      if (pageCursor) {
        constraints.push(startAfter(pageCursor));
      }
      constraints.push(limit(ADMIN_MODERATION_PAGE_SIZE + 1));

      const snap = await getDocs(query(housesRef, ...constraints));
      const docs = snap.docs;
      const hasExtra = docs.length > ADMIN_MODERATION_PAGE_SIZE;
      const pageDocs = hasExtra ? docs.slice(0, ADMIN_MODERATION_PAGE_SIZE) : docs;
      const houses = pageDocs.map(toData);
      const pageReports = await loadReportCounts(houses.map((house) => house.id));

      setListings(houses);
      setReports(pageReports);
      setInboxReports([]);
      setHasMore(hasExtra);
      setCursor(pageDocs.at(-1) || null);
      if (reset) {
        setPageStack([]);
      } else if (direction === "next") {
        setPageStack(pageCursor ? [...pageStack, pageCursor] : pageStack);
      } else {
        setPageStack(stack);
      }
      await loadOwners(houses);
    } catch (err) {
      fail("admin.moderation.page", err);
      setListings([]);
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    const strategy = getModerationSearchStrategy(searchInput);
    setSearch(searchInput);
    if (strategy.type !== "id") {
      return;
    }
    try {
      setError("");
      setLoading(true);
      const snap = await getDoc(doc(db, "houses", strategy.value));
      if (!snap.exists()) {
        setListings([]);
        setReports([]);
        setHasMore(false);
        return;
      }
      const house = toData(snap);
      const pageReports = await loadReportCounts([house.id]);
      setListings([house]);
      setReports(pageReports);
      await loadOwners([house]);
      setHasMore(false);
    } catch (err) {
      fail("admin.moderation.search", err);
    } finally {
      setLoading(false);
    }
  };

  const visibleListings = useMemo(() => {
    return listings.filter((listing) =>
      matchesModerationSearch(
        listing,
        search,
        owners[listing.ownerId]?.fullName || listing.ownerName || ""
      )
    );
  }, [listings, search, owners]);

  const items = visibleListings.map((listing) =>
    buildAdminQueueItem(listing, reports, owners[listing.ownerId] || {})
  );

  const reportCounts = countReportsByProperty(reports);

  const openDetail = async (listing, extraReports = []) => {
    try {
      setError("");
      setView("detail");
      setSelected(listing);
      const [reportSnap, reviewSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "reports"),
            where("propertyId", "==", listing.id),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, "moderationReviews"),
            where("propertyId", "==", listing.id),
            limit(50)
          )
        ),
      ]);
      const loadedReports = reportSnap.docs.map(toData);
      setSelectedReports(loadedReports.length ? loadedReports : extraReports);
      setHistory(sortModerationHistory(reviewSnap.docs.map(toData)));
      await loadOwners([listing]);
      await logAdminActivity({
        adminUid: user.uid,
        action: "PROPERTY_VIEWED",
        targetUserId: listing.ownerId || listing.id,
        targetPropertyId: listing.id,
        metadata: { propertyId: listing.id },
      });
    } catch (err) {
      fail("admin.moderation.detail", err);
    }
  };

  const applyListingAction = async (action, listing) => {
    try {
      setBusy(true);
      setError("");
      const tokenResult = await user.getIdTokenResult();
      const check = validateAdminModerationAction({
        action,
        reason,
        tokenResult,
        actorId: user.uid,
        ownerId: listing.ownerId,
      });
      if (!check.ok) {
        if (check.reason === "reason_required") {
          setError(t("admin.moderation.reasonRequired"));
        } else if (check.reason === "owner_self_approval") {
          setError(t("admin.selfApproveBlocked"));
        } else {
          setError(t("admin.actionDenied"));
        }
        return;
      }

      const previousStatus = getListingModerationStatus(listing);
      const update = buildAdminListingUpdate(action, {
        reason,
        adminId: user.uid,
        adminNote,
        now: new Date(),
      });
      if (!update) {
        return;
      }

      await updateDoc(doc(db, "houses", listing.id), update);
      await addDoc(
        collection(db, "moderationReviews"),
        buildModerationReviewRecord({
          propertyId: listing.id,
          propertyOwnerId: listing.ownerId,
          adminUid: user.uid,
          previousStatus,
          newStatus: update.moderationStatus,
          decision: update.moderationDecision,
          reason,
          adminNote,
          createdAt: new Date(),
        })
      );
      const activity = activityActionForListingDecision(action);
      if (activity) {
        await logAdminActivity({
          adminUid: user.uid,
          action: activity,
          targetUserId: listing.ownerId || listing.id,
          targetPropertyId: listing.id,
          metadata: { propertyId: listing.id, decision: action, reason },
        });
      }
      setModal(null);
      setReason("");
      setAdminNote("");
      setNotice(t("admin.actionOkProperty"));
      setView("queue");
      await loadCounts();
      await loadPage({ reset: true });
    } catch (err) {
      fail("admin.moderation.action", err);
    } finally {
      setBusy(false);
    }
  };

  const applyReportStatus = async (report, status) => {
    try {
      setBusy(true);
      setError("");
      const tokenResult = await user.getIdTokenResult();
      if (!tokenResult?.claims?.admin) {
        setError(t("admin.actionDenied"));
        return;
      }
      const update = buildAdminReportUpdate(status, {
        adminId: user.uid,
        now: new Date(),
      });
      if (!update) {
        return;
      }
      await updateDoc(doc(db, "reports", report.id), update);
      const activity = activityActionForReportStatus(status);
      if (activity) {
        await logAdminActivity({
          adminUid: user.uid,
          action: activity,
          targetUserId: report.reporterId || report.propertyId,
          targetPropertyId: report.propertyId,
          metadata: { reportId: report.id, status },
        });
      }
      setModal(null);
      setNotice(t("admin.actionOkReport"));
      if (view === "detail" && selected) {
        await openDetail(selected);
      } else {
        await loadPage({ reset: true });
      }
      await loadCounts();
    } catch (err) {
      fail("admin.moderation.report", err);
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return null;
  }

  const emptyKey = emptyStateKeyForTab(tab, Boolean(search) && items.length === 0);
  const selectedOwner = selected ? owners[selected.ownerId] || {} : {};

  return (
    <div className="admin-moderation-page">
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.moderationHeading")}</h1>

      {error ? <p className="admin-moderation-error" role="alert">{error}</p> : null}
      {notice ? <p className="admin-moderation-notice">{notice}</p> : null}

      <div className="admin-grid">
        {[
          ["pending", "admin.stat.pendingShort", counts?.pending],
          ["flagged", "admin.stat.flagged", counts?.flagged],
          ["reported", "admin.stat.reported", counts?.reported],
          ["rejected", "admin.stat.rejected", counts?.rejected],
          ["approved", "admin.stat.approved", counts?.approved],
        ].map(([id, key, value]) => (
          <button
            key={id}
            type="button"
            className={`admin-stat admin-moderation-stat${tab === id ? " is-active" : ""}`}
            onClick={() => {
              setView("queue");
              setTab(id);
            }}
          >
            <h3>{t(key)}</h3>
            <p>{counts ? value : "…"}</p>
          </button>
        ))}
      </div>

      {view === "detail" && selected ? (
        <PropertyDetail
          t={t}
          house={selected}
          owner={selectedOwner}
          reports={selectedReports}
          history={history}
          onBack={() => {
            setView("queue");
            setSelected(null);
          }}
          onApprove={() => {
            setReason("");
            setAdminNote("");
            setModal({ type: "approve", item: selected });
          }}
          onReject={() => {
            setReason("");
            setAdminNote("");
            setModal({ type: "reject", item: selected });
          }}
          onFlag={() => {
            setReason("");
            setAdminNote("");
            setModal({ type: "flag", item: selected });
          }}
          onReportStatus={(report, status) => setModal({ type: "report", item: selected, report, status })}
        />
      ) : (
        <>
          <div className="admin-moderation-tabs">
            {ADMIN_QUEUE_TABS.map((id) => (
              <button
                key={id}
                type="button"
                className={`admin-moderation-tab${tab === id ? " is-active" : ""}`}
                onClick={() => setTab(id)}
              >
                {t(`admin.tab.${id}`)}
              </button>
            ))}
          </div>

          <form
            className="admin-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch();
            }}
          >
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={t("admin.moderation.search")}
            />
            <button type="submit" className="puju-btn puju-btn--primary">
              {t("admin.search")}
            </button>
          </form>

          {loading ? <p>{t("common.loading")}</p> : null}

          {!loading && !error && tab === "reported" && inboxReports.length === 0 ? (
            <p className="admin-empty">{t("admin.moderation.emptyReports")}</p>
          ) : null}

          {!loading && !error && tab === "reported" && inboxReports.length > 0 ? (
            <div className="admin-moderation-grid">
              {inboxReports.map((report) => {
                const house = listings.find((item) => item.id === report.propertyId);
                return (
                  <article key={report.id} className="admin-moderation-card">
                    <h2>{house?.title || report.propertyId}</h2>
                    <p>{t("admin.moderation.reporter")}: {report.reporterId}</p>
                    <p>{t("admin.reason")}: {t(REPORT_REASON_MESSAGE_KEYS[report.reason] || "report.other")}</p>
                    <p>{t("admin.moderation.description")}: {report.description || "—"}</p>
                    <p>{t("admin.submitted")}: {formatWhen(report.createdAt)}</p>
                    <p>{t("admin.col.status")}: {report.status || "open"}</p>
                    <div className="puju-btn-row">
                      {house ? (
                        <button type="button" className="puju-btn puju-btn--primary" onClick={() => openDetail(house, [report])}>
                          {t("admin.view")}
                        </button>
                      ) : null}
                      <button type="button" className="puju-btn puju-btn--outline" onClick={() => house && setModal({ type: "flag", item: house })}>
                        {t("admin.flag")}
                      </button>
                      <button type="button" className="puju-btn puju-btn--danger" onClick={() => house && setModal({ type: "reject", item: house })}>
                        {t("admin.reject")}
                      </button>
                      <button type="button" className="puju-btn puju-btn--outline" onClick={() => setModal({ type: "report", report, status: "dismissed" })}>
                        {t("admin.moderation.markDismissed")}
                      </button>
                      <button type="button" className="puju-btn puju-btn--success" onClick={() => setModal({ type: "report", report, status: "resolved" })}>
                        {t("admin.moderation.markResolved")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {!loading && !error && tab !== "reported" && items.length === 0 ? (
            <p className="admin-empty">{t(emptyKey)}</p>
          ) : null}

          {!loading && !error && tab !== "reported" ? (
            <div className="admin-moderation-grid">
              {items.map((item) => (
                <article key={item.id} className="admin-moderation-card">
                  {item.image ? (
                    <img src={item.image} alt="" className="admin-moderation-image" />
                  ) : null}
                  <h2>{item.title}</h2>
                  <p>{t("admin.type")}: {item.type || "—"}</p>
                  <p>TZS {Number(item.price || 0).toLocaleString()}</p>
                  <p>{t("admin.location")}: {item.location || "—"}</p>
                  <p>{t("admin.owner")}: {item.owner || "—"}</p>
                  <p>{t("admin.col.role")}: {item.ownerRole || "—"}</p>
                  <p>{t("admin.moderation.phone")}: {item.ownerPhone || "—"}</p>
                  <p>{t("admin.moderation.created")}: {formatWhen(item.createdAt || item.submittedAt)}</p>
                  <p>{t("admin.moderation.status")}: {item.moderationStatus || "legacy"}</p>
                  <p>{t("admin.reason")}: {item.reason || item.categories.join(", ") || "—"}</p>
                  <p>{formatReportCountLabel(reportCounts[item.id] || item.reportsCount, t)}</p>
                  <div className="puju-btn-row">
                    <button type="button" className="puju-btn puju-btn--primary" onClick={() => openDetail(item.listing || listings.find((row) => row.id === item.id))}>
                      {t("admin.view")}
                    </button>
                    <button type="button" className="puju-btn puju-btn--success" onClick={() => { setReason(""); setAdminNote(""); setModal({ type: "approve", item: item.listing || listings.find((row) => row.id === item.id) }); }}>
                      {t("admin.approve")}
                    </button>
                    <button type="button" className="puju-btn puju-btn--danger" onClick={() => { setReason(""); setAdminNote(""); setModal({ type: "reject", item: item.listing || listings.find((row) => row.id === item.id) }); }}>
                      {t("admin.reject")}
                    </button>
                    <button type="button" className="puju-btn puju-btn--outline" onClick={() => { setReason(""); setAdminNote(""); setModal({ type: "flag", item: item.listing || listings.find((row) => row.id === item.id) }); }}>
                      {t("admin.flag")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          <div className="admin-pager">
            <button
              type="button"
              className="puju-btn puju-btn--outline"
              disabled={!pageStack.length || loading}
              onClick={() => loadPage({ direction: "prev" })}
            >
              {t("admin.prev")}
            </button>
            <button
              type="button"
              className="puju-btn puju-btn--outline"
              disabled={!hasMore || loading}
              onClick={() => loadPage({ direction: "next" })}
            >
              {t("admin.next")}
            </button>
          </div>
        </>
      )}

      {modal?.type === "approve" && modal.item ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-stat">
            <h2>{t("admin.moderation.approveTitle")}</h2>
            {modal.item.images?.[0] ? (
              <img src={modal.item.images[0]} alt="" className="admin-moderation-preview" />
            ) : null}
            <p>{modal.item.title}</p>
            <p>{t("admin.owner")}: {owners[modal.item.ownerId]?.fullName || modal.item.ownerName}</p>
            <p>{t("admin.type")}: {modal.item.type}</p>
            <div className="puju-btn-row">
              <button type="button" className="puju-btn puju-btn--outline" onClick={() => setModal(null)}>{t("common.cancel")}</button>
              <button type="button" className="puju-btn puju-btn--success" disabled={busy} onClick={() => applyListingAction(ADMIN_LISTING_ACTIONS.APPROVE, modal.item)}>
                {t("admin.approve")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {(modal?.type === "reject" || modal?.type === "flag") && modal.item ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-stat">
            <h2>{t(modal.type === "reject" ? "admin.moderation.rejectTitle" : "admin.moderation.flagTitle")}</h2>
            <p>{modal.item.title}</p>
            <label className="admin-moderation-label">
              {t("admin.reason")}
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="">{t("admin.moderation.chooseReason")}</option>
                {(modal.type === "reject" ? REJECT_REASONS : FLAG_REASONS).map((id) => (
                  <option key={id} value={id}>
                    {t((modal.type === "reject" ? REJECT_REASON_MESSAGE_KEYS : FLAG_REASON_MESSAGE_KEYS)[id])}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-moderation-label">
              {t("admin.moderation.adminNote")}
              <textarea value={adminNote} onChange={(event) => setAdminNote(event.target.value)} rows={3} />
            </label>
            <p className="admin-moderation-hint">{t("admin.moderation.adminNoteHint")}</p>
            <div className="puju-btn-row">
              <button type="button" className="puju-btn puju-btn--outline" onClick={() => setModal(null)}>{t("common.cancel")}</button>
              <button
                type="button"
                className={modal.type === "reject" ? "puju-btn puju-btn--danger" : "puju-btn puju-btn--primary"}
                disabled={busy}
                onClick={() => applyListingAction(modal.type, modal.item)}
              >
                {t(modal.type === "reject" ? "admin.reject" : "admin.flag")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal?.type === "report" && modal.report ? (
        <div className="admin-confirm">
          <div className="admin-confirm-card admin-stat">
            <h2>{t("admin.moderation.reportStatusTitle")}</h2>
            <p>{modal.report.reason}</p>
            <div className="puju-btn-row">
              {ADMIN_REPORT_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className="puju-btn puju-btn--outline"
                  disabled={busy}
                  onClick={() => applyReportStatus(modal.report, status)}
                >
                  {t(`admin.moderation.status.${status}`)}
                </button>
              ))}
            </div>
            <button type="button" className="puju-btn puju-btn--outline" onClick={() => setModal(null)}>
              {t("common.cancel")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PropertyDetail({
  t,
  house,
  owner,
  reports,
  history,
  onBack,
  onApprove,
  onReject,
  onFlag,
  onReportStatus,
}) {
  const images = house.images || [];
  return (
    <section className="admin-moderation-detail">
      <button type="button" className="puju-btn puju-btn--outline" onClick={onBack}>
        {t("admin.moderation.back")}
      </button>
      <h2>{house.title}</h2>
      <div className="admin-moderation-gallery">
        {images.map((src) => (
          <img key={src} src={src} alt="" />
        ))}
      </div>
      <div className="admin-moderation-meta">
        <p>{t("admin.type")}: {house.type || "—"}</p>
        <p>TZS {Number(house.price || 0).toLocaleString()}</p>
        <p>{t("admin.moderation.rooms")}: {house.rooms || "—"}</p>
        <p>{t("admin.moderation.bathrooms")}: {house.bathrooms || "—"}</p>
        <p>{t("admin.moderation.parking")}: {house.parking || "—"}</p>
        <p>{t("admin.location")}: {formatListingLocation(house, "—")}</p>
        <p>{t("admin.moderation.description")}: {house.description || "—"}</p>
        <p>{t("admin.owner")}: {owner.fullName || house.ownerName || "—"}</p>
        <p>{t("admin.col.role")}: {owner.role || "—"}</p>
        <p>{t("admin.moderation.contact")}: {owner.phone || house.phone || house.whatsapp || "—"}</p>
        <p>{t("admin.moderation.created")}: {formatWhen(house.createdAt)}</p>
        <p>{t("admin.moderation.status")}: {getListingModerationStatus(house)}</p>
        <p>{t("admin.reason")}: {house.moderationReason || (house.moderationCategories || []).join(", ") || "—"}</p>
        {house.moderationAdminNote ? (
          <p>{t("admin.moderation.adminNote")}: {house.moderationAdminNote}</p>
        ) : null}
      </div>
      <div className="puju-btn-row">
        <button type="button" className="puju-btn puju-btn--success" onClick={onApprove}>{t("admin.approve")}</button>
        <button type="button" className="puju-btn puju-btn--danger" onClick={onReject}>{t("admin.reject")}</button>
        <button type="button" className="puju-btn puju-btn--outline" onClick={onFlag}>{t("admin.flag")}</button>
      </div>

      <h3>{t("admin.reports")}</h3>
      {reports.length === 0 ? (
        <p>{t("admin.moderation.noReports")}</p>
      ) : (
        reports.map((report) => (
          <article key={report.id} className="admin-moderation-card">
            <p>{t("admin.moderation.reporter")}: {report.reporterId}</p>
            <p>{t("admin.reason")}: {t(REPORT_REASON_MESSAGE_KEYS[report.reason] || "report.other")}</p>
            <p>{t("admin.moderation.description")}: {report.description || "—"}</p>
            <p>{formatWhen(report.createdAt)}</p>
            <p>{t("admin.col.status")}: {report.status || "open"}</p>
            <div className="puju-btn-row">
              <button type="button" className="puju-btn puju-btn--outline" onClick={() => onReportStatus(report, "reviewing")}>
                {t("admin.moderation.markReviewing")}
              </button>
              <button type="button" className="puju-btn puju-btn--success" onClick={() => onReportStatus(report, "resolved")}>
                {t("admin.moderation.markResolved")}
              </button>
              <button type="button" className="puju-btn puju-btn--outline" onClick={() => onReportStatus(report, "dismissed")}>
                {t("admin.moderation.markDismissed")}
              </button>
            </div>
          </article>
        ))
      )}

      <h3>{t("admin.moderation.history")}</h3>
      {history.length === 0 ? (
        <p>{t("admin.moderation.noHistory")}</p>
      ) : (
        <ol className="admin-moderation-history">
          {history.map((item) => (
            <li key={item.id || `${item.previousStatus}-${item.newStatus}-${item.createdAt}`}>
              {t("admin.moderation.historyLine", {
                date: formatWhen(item.createdAt),
                from: item.previousStatus || "—",
                to: item.newStatus || item.status,
              })}
              {item.reason ? ` — ${t("admin.reason")}: ${item.reason}` : ""}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
