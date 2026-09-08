import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useLanguage } from "../../context/LanguageContext";
import { logFirebaseError } from "../../utils/firebaseError";
import {
  ADMIN_USERS_PAGE_SIZE,
  formatUserLocation,
  getUserSearchStrategy,
  matchesUserSearch,
} from "../../utils/admin/userManagement";
import { getAccountStatus } from "../../utils/admin/accountStatus";

function toUser(docSnap) {
  return { id: docSnap.id, ...docSnap.data() };
}

export default function AdminUsers() {
  const { t } = useLanguage();
  const [users, setUsers] = useState([]);
  const [counts, setCounts] = useState({});
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [cursor, setCursor] = useState(null);
  const [pageStack, setPageStack] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadPage({ reset: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const loadPage = async ({ reset = false, direction = "next" } = {}) => {
    try {
      setError("");
      const usersRef = collection(db, "users");
      const constraints = [];

      if (filter === "tenant") {
        constraints.push(where("role", "==", "Mpangaji"));
      } else if (filter === "owner") {
        constraints.push(where("role", "==", "Mmiliki wa Nyumba"));
      } else if (filter === "agent") {
        constraints.push(where("role", "==", "Dalali"));
      } else if (filter === "suspended") {
        constraints.push(where("accountStatus", "==", "suspended"));
      }

      const pageCursor = reset ? null : direction === "next" ? cursor : pageStack.at(-1);
      if (pageCursor) {
        constraints.push(startAfter(pageCursor));
      }
      constraints.push(limit(ADMIN_USERS_PAGE_SIZE + 1));

      const snap = await getDocs(query(usersRef, ...constraints));
      const docs = snap.docs;
      const hasExtra = docs.length > ADMIN_USERS_PAGE_SIZE;
      const pageDocs = hasExtra ? docs.slice(0, ADMIN_USERS_PAGE_SIZE) : docs;
      setHasMore(hasExtra);
      setCursor(pageDocs.at(-1) || null);
      if (reset) {
        setPageStack([]);
      } else if (direction === "next" && pageDocs[0]) {
        setPageStack((prev) => [...prev, pageDocs[0]]);
      }
      setUsers(pageDocs.map(toUser));

      const nextCounts = {};
      await Promise.all(
        pageDocs.map(async (userDoc) => {
          const countSnap = await getCountFromServer(
            query(collection(db, "houses"), where("ownerId", "==", userDoc.id))
          );
          nextCounts[userDoc.id] = countSnap.data().count || 0;
        })
      );
      setCounts(nextCounts);
    } catch (err) {
      logFirebaseError("admin.users", err);
      setError(t("admin.loadFail"));
    }
  };

  const strategy = getUserSearchStrategy(search);
  const visible = users.filter((user) => {
    if (strategy.type === "page") {
      return true;
    }
    return matchesUserSearch(user, search);
  });

  const runSearch = async () => {
    if (strategy.type === "email" || strategy.type === "phone") {
      try {
        const field = strategy.type === "email" ? "email" : "phone";
        const snap = await getDocs(
          query(
            collection(db, "users"),
            where(field, "==", strategy.value),
            limit(ADMIN_USERS_PAGE_SIZE)
          )
        );
        setUsers(snap.docs.map(toUser));
        setHasMore(false);
      } catch (err) {
        logFirebaseError("admin.users.search", err);
        setError(t("admin.loadFail"));
      }
    } else {
      loadPage({ reset: true });
    }
  };

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.usersTitle")}</h1>
      <div className="admin-toolbar">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("admin.searchUsers")}
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">{t("admin.filter.all")}</option>
          <option value="tenant">{t("admin.filter.tenant")}</option>
          <option value="owner">{t("admin.filter.owner")}</option>
          <option value="agent">{t("admin.filter.agent")}</option>
          <option value="suspended">{t("admin.filter.suspended")}</option>
        </select>
        <button type="button" className="puju-btn puju-btn--primary" onClick={runSearch}>
          {t("admin.search")}
        </button>
      </div>
      {error ? <p>{error}</p> : null}

      <div className="admin-table-card admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("admin.col.name")}</th>
              <th>{t("admin.col.email")}</th>
              <th>{t("admin.col.phone")}</th>
              <th>{t("admin.col.role")}</th>
              <th>{t("admin.col.location")}</th>
              <th>{t("admin.col.status")}</th>
              <th>{t("admin.col.properties")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((user) => (
              <tr key={user.id}>
                <td>
                  <Link to={`/admin/users/${user.id}`}>{user.fullName || "—"}</Link>
                </td>
                <td>{user.email || "—"}</td>
                <td>{user.phone || "—"}</td>
                <td>{user.role || "—"}</td>
                <td>{formatUserLocation(user, t("admin.locationMissing"))}</td>
                <td>{getAccountStatus(user)}</td>
                <td>{counts[user.id] ?? "…"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="admin-user-list">
        {visible.map((user) => (
          <article key={user.id} className="admin-user-card">
            <h2>
              <Link to={`/admin/users/${user.id}`}>{user.fullName || "—"}</Link>
            </h2>
            <p>{user.email || "—"}</p>
            <p>{user.phone || "—"}</p>
            <p>{user.role || "—"}</p>
            <p>{formatUserLocation(user, t("admin.locationMissing"))}</p>
            <p>{getAccountStatus(user)}</p>
            <p>
              {t("admin.col.properties")}: {counts[user.id] ?? "…"}
            </p>
          </article>
        ))}
      </div>

      <div className="admin-pager">
        <button
          type="button"
          className="puju-btn puju-btn--outline"
          disabled={pageStack.length === 0}
          onClick={() => loadPage({ direction: "prev" })}
        >
          {t("admin.prev")}
        </button>
        <button
          type="button"
          className="puju-btn puju-btn--outline"
          disabled={!hasMore}
          onClick={() => loadPage({ direction: "next" })}
        >
          {t("admin.next")}
        </button>
      </div>
    </div>
  );
}
