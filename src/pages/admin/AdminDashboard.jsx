import { useEffect, useState } from "react";
import {
  collection,
  query,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useLanguage } from "../../context/LanguageContext";
import { logFirebaseError } from "../../utils/firebaseError";
import { countQuery } from "../../utils/admin/adminData";

export default function AdminDashboard() {
  const { t } = useLanguage();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const users = collection(db, "users");
        const houses = collection(db, "houses");
        const [
          usersCount,
          owners,
          agents,
          tenants,
          properties,
          pending,
        ] = await Promise.all([
          countQuery(users),
          countQuery(query(users, where("role", "==", "Mmiliki wa Nyumba"))),
          countQuery(query(users, where("role", "==", "Dalali"))),
          countQuery(query(users, where("role", "==", "Mpangaji"))),
          countQuery(houses),
          countQuery(query(houses, where("moderationStatus", "==", "pending"))),
        ]);

        setStats({
          usersCount,
          owners,
          agents,
          tenants,
          properties,
          pending,
        });
      } catch (err) {
        logFirebaseError("admin.dashboard", err);
        setError(t("admin.loadFail"));
      }
    };

    load();
  }, [t]);

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.dashboardTitle")}</h1>
      {error ? <p>{error}</p> : null}
      <p style={{ color: "#cbd5f5", maxWidth: 720 }}>{t("admin.mfaHint")}</p>
      <div className="admin-grid">
        {[
          ["admin.stat.users", stats?.usersCount],
          ["admin.stat.owners", stats?.owners],
          ["admin.stat.agents", stats?.agents],
          ["admin.stat.tenants", stats?.tenants],
          ["admin.stat.properties", stats?.properties],
          ["admin.stat.pending", stats?.pending],
        ].map(([key, value]) => (
          <article key={key} className="admin-stat">
            <h3>{t(key)}</h3>
            <p>{stats ? value : "…"}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
