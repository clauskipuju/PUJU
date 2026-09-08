import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { useLanguage } from "../context/LanguageContext";
import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";

export const ABOUT_FEATURE_KEYS = [
  { icon: "🔎", key: "about.feature.search" },
  { icon: "🏠", key: "about.feature.view" },
  { icon: "❤️", key: "about.feature.favorites" },
  { icon: "💬", key: "about.feature.chat" },
  { icon: "📩", key: "about.feature.requests" },
  { icon: "🔔", key: "about.feature.notifications" },
  { icon: "🏘️", key: "about.feature.owners" },
  { icon: "👨‍💼", key: "about.feature.agents" },
  { icon: "📊", key: "about.feature.dashboards" },
  { icon: "🌍", key: "about.feature.language" },
];

function AboutPuju() {
  const { t } = useLanguage();
  const aboutAppearance = usePageAppearance("about");
  const aboutBackground = appearanceBackgroundStyle(aboutAppearance);

  return (
    <div className="puju-app-shell">
      <div className="puju-page puju-page--narrow">
        <Navbar />

        <section
          className={`puju-card puju-card--3d about-puju-hero${
            aboutBackground ? " page-appearance-active" : ""
          }`}
          style={aboutBackground || undefined}
        >
          <div className="about-puju-logo" aria-hidden="true">
            🏠
          </div>
          <h1 className="about-puju-title">{t("about.title")}</h1>
          <p className="about-puju-lead">{t("about.description")}</p>
        </section>

        <section className="about-puju-section">
          <h2 className="puju-section-title">{t("about.whatYouCanDo")}</h2>
          <ul className="about-puju-features">
            {ABOUT_FEATURE_KEYS.map((feature) => (
              <li key={feature.key} className="puju-card puju-card--3d about-puju-feature">
                <span className="about-puju-feature-icon" aria-hidden="true">
                  {feature.icon}
                </span>
                <p>{t(feature.key)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="puju-card puju-card--3d about-puju-goal">
          <h2 className="puju-section-title">{t("about.goalTitle")}</h2>
          <p>{t("about.goalText")}</p>
        </section>

        <div className="about-puju-back">
          <Link to="/settings" className="puju-btn puju-btn--outline">
            ⬅ {t("about.back")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default AboutPuju;
