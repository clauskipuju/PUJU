import { ADMIN_QUEUE_TABS, filterAdminQueue } from "../../utils/moderation/adminQueue";
import { authorizeAdminListingAction } from "../../utils/moderation/adminAuth";
import "../../styles/AdminModeration.css";

function formatSubmittedAt(value) {
  if (!value) {
    return "";
  }

  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminModerationBoard({
  isAdmin = false,
  listings = [],
  reports = [],
  tab = "all",
  onTabChange,
  onApprove,
  onReject,
  onFlag,
  onView,
  actorId = "",
  tokenResult = null,
  t = (key) => key,
}) {
  if (!isAdmin) {
    return null;
  }

  const items = filterAdminQueue(listings, reports, tab);

  const runAction = (action, item, callback) => {
    const authz = authorizeAdminListingAction({
      action,
      tokenResult,
      actorId,
      ownerId: item.ownerId,
    });

    if (!authz.ok || typeof callback !== "function") {
      return;
    }

    callback(item);
  };

  return (
    <section className="admin-moderation puju-page">
      <h1 className="puju-page-title">{t("admin.moderationTitle")}</h1>
      <div className="admin-moderation-tabs">
        {ADMIN_QUEUE_TABS.map((id) => (
          <button
            key={id}
            type="button"
            className={`admin-moderation-tab${tab === id ? " is-active" : ""}`}
            onClick={() => onTabChange?.(id)}
          >
            {t(`admin.tab.${id}`)}
          </button>
        ))}
      </div>

      <div className="admin-moderation-grid">
        {items.map((item) => (
          <article key={item.id} className="admin-moderation-card puju-card puju-card--3d">
            {item.image ? (
              <img src={item.image} alt="" className="admin-moderation-image" />
            ) : null}
            <h2>{item.title}</h2>
            <p>{t("admin.owner")}: {item.owner}</p>
            <p>{t("admin.type")}: {item.type}</p>
            <p>{t("admin.location")}: {item.location || "—"}</p>
            <p>{t("admin.submitted")}: {formatSubmittedAt(item.submittedAt)}</p>
            <p>{t("admin.reason")}: {item.reason || item.categories.join(", ") || "—"}</p>
            <p>{t("admin.reports")}: {item.reportsCount}</p>
            <div className="puju-btn-row">
              <button
                type="button"
                className="puju-btn puju-btn--success"
                onClick={() => runAction("approve", item, onApprove)}
              >
                {t("admin.approve")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--danger"
                onClick={() => runAction("reject", item, onReject)}
              >
                {t("admin.reject")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                onClick={() => runAction("flag", item, onFlag)}
              >
                {t("admin.flag")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                onClick={() => onView?.(item)}
              >
                {t("admin.view")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
