import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import Navbar from "../components/Navbar";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { loadPublicPaymentSettings } from "../utils/payments/settingsClient";
import { formatSubscriptionPrice } from "../../functions/lib/payments/settings.js";
import { toMillis } from "../../functions/lib/payments/subscription.js";
import { resolveTenantSubscriptionCopy } from "../utils/payments/tenantCopy";
import {
  canStartTenantCheckout,
  startTenantCheckout,
} from "../utils/payments/subscribeClient";
import { logFirebaseError } from "../utils/firebaseError";

import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  Button,
  Chip,
} from "@mui/material";

import HomeWorkIcon from "@mui/icons-material/HomeWork";
import SearchIcon from "@mui/icons-material/Search";
import AssignmentIcon from "@mui/icons-material/Assignment";
import NotificationsIcon from "@mui/icons-material/Notifications";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { useLanguage } from "../context/LanguageContext";
import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";

const STATUS_LABELS = {
  FREE: "pay.statusFree",
  ACTIVE: "pay.statusActive",
  EXPIRED: "pay.statusExpired",
  PENDING: "pay.statusPending",
  FAILED: "pay.statusFailed",
  CANCELLED: "pay.statusCancelled",
  REFUNDED: "pay.statusRefunded",
};

export default function TenantDashboard() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const tenantAppearance = usePageAppearance("tenant");
  const tenantBackground = appearanceBackgroundStyle(tenantAppearance);
  const [paymentSettings, setPaymentSettings] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const settings = await loadPublicPaymentSettings();
        let nextSubscription = null;
        if (user?.uid) {
          const snap = await getDoc(doc(db, "subscriptions", user.uid));
          nextSubscription = snap.exists() ? snap.data() : null;
        }
        if (!cancelled) {
          setPaymentSettings(settings);
          setSubscription(nextSubscription);
        }
      } catch (error) {
        logFirebaseError("tenant.subscription", error);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const displayNow = Date.now();
  const copy = resolveTenantSubscriptionCopy({
    enforcementEnabled: paymentSettings?.enforcementEnabled === true,
    subscription,
    nowMs: displayNow,
  });
  const price = formatSubscriptionPrice(paymentSettings || {});
  const priceLabel = t("pay.pricePeriod", {
    currency: price.currency,
    price: price.price.toLocaleString("en-US"),
    days: price.periodDays,
  });
  const activeUntil = toMillis(subscription?.expiresAt);
  const subscribeEnabled = canStartTenantCheckout({
    acceptingPayments: paymentSettings?.acceptingPayments === true,
    signedIn: Boolean(user?.uid),
  });

  const handleSubscribe = async () => {
    if (!subscribeEnabled || checkoutBusy) {
      return;
    }
    setCheckoutBusy(true);
    setCheckoutMessage("");
    try {
      const result = await startTenantCheckout({
        acceptingPayments: paymentSettings?.acceptingPayments === true,
        signedIn: Boolean(user?.uid),
      });
      if (!result.ok) {
        setCheckoutMessage(
          result.error || t("pay.unavailable")
        );
        return;
      }
      const status = String(result.data?.status || "").toUpperCase();
      if (status === "PENDING" || status === "PROCESSING") {
        setCheckoutMessage(t("pay.paymentPending"));
      } else if (status === "SUCCESS") {
        setCheckoutMessage(t("pay.paymentStarted"));
        if (user?.uid) {
          const snap = await getDoc(doc(db, "subscriptions", user.uid));
          setSubscription(snap.exists() ? snap.data() : null);
        }
      } else {
        setCheckoutMessage(t("pay.unavailable"));
      }
    } catch (error) {
      logFirebaseError("tenant.checkout", error);
      setCheckoutMessage(t("pay.unavailable"));
    } finally {
      setCheckoutBusy(false);
    }
  };

  // =========================================================
  // DASHBOARD CARD COMPONENT
  // =========================================================

  const DashboardCard = ({
    icon,
    title,
    description,
    buttonText,
    to,
    gradient,
    iconColor,
    badge,
  }) => {
    return (
      <Card
        sx={{
          height: "100%",
          minHeight: 245,
          position: "relative",
          overflow: "hidden",

          borderRadius: 5,

          background:
            "linear-gradient(145deg, rgba(15,23,42,.96), rgba(30,41,59,.92))",

          border:
            "1px solid rgba(148,163,184,.14)",

          boxShadow:
            "0 25px 55px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.05)",

          transition:
            "all .3s ease",

          "&:hover": {
            transform:
              "translateY(-7px) scale(1.01)",

            boxShadow:
              "0 35px 75px rgba(0,0,0,.42), 0 0 35px rgba(59,130,246,.10)",

            borderColor:
              "rgba(96,165,250,.30)",

            "& .dashboard-icon": {
              transform:
                "rotate(-5deg) scale(1.12)",
            },

            "& .dashboard-arrow": {
              transform:
                "translateX(5px)",
            },
          },
        }}
      >

        {/* =================================================
            GLOW EFFECT
        ================================================= */}

        <Box
          sx={{
            position: "absolute",

            width: 180,
            height: 180,

            borderRadius: "50%",

            background: gradient,

            opacity: 0.18,

            filter:
              "blur(50px)",

            top: -80,
            right: -60,

            pointerEvents: "none",
          }}
        />


        {/* =================================================
            TOP SHINE
        ================================================= */}

        <Box
          sx={{
            position: "absolute",

            top: 0,
            left: 0,
            right: 0,

            height: "1px",

            background:
              "linear-gradient(90deg, transparent, rgba(255,255,255,.25), transparent)",
          }}
        />


        <CardContent
          sx={{
            position: "relative",
            zIndex: 2,

            p: 3,

            "&:last-child": {
              pb: 3,
            },
          }}
        >

          {/* =================================================
              ICON + BADGE
          ================================================= */}

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              mb: 2.5,
            }}
          >

            <Box
              className="dashboard-icon"
              sx={{
                width: 58,
                height: 58,

                borderRadius: 3,

                display: "flex",
                alignItems: "center",
                justifyContent: "center",

                background:
                  `linear-gradient(145deg, ${gradient}, rgba(15,23,42,.9))`,

                border:
                  "1px solid rgba(255,255,255,.12)",

                boxShadow:
                  "0 12px 25px rgba(0,0,0,.25), inset 0 1px 0 rgba(255,255,255,.18)",

                transition:
                  "all .3s ease",
              }}
            >

              {icon}

            </Box>


            {badge && (
              <Chip
                icon={
                  <AutoAwesomeIcon
                    sx={{
                      fontSize: 14,
                    }}
                  />
                }

                label={badge}

                size="small"

                sx={{
                  color: "#bfdbfe",

                  background:
                    "rgba(59,130,246,.10)",

                  border:
                    "1px solid rgba(96,165,250,.20)",

                  fontWeight: 800,

                  fontSize: 10,
                }}
              />
            )}

          </Box>


          {/* =================================================
              TITLE
          ================================================= */}

          <Typography
            variant="h6"
            fontWeight="900"
            sx={{
              color: "#f8fafc",
              letterSpacing: "-.3px",
            }}
          >
            {title}
          </Typography>


          {/* =================================================
              DESCRIPTION
          ================================================= */}

          <Typography
            sx={{
              mt: 1,

              color: "#94a3b8",

              fontSize: 13,

              lineHeight: 1.7,

              minHeight: 44,
            }}
          >
            {description}
          </Typography>


          {/* =================================================
              BUTTON
          ================================================= */}

          <Button
            component={Link}
            to={to}

            fullWidth

            variant="contained"

            endIcon={
              <ArrowForwardIcon
                className="dashboard-arrow"
                sx={{
                  transition:
                    "transform .25s ease",
                }}
              />
            }

            sx={{
              mt: 2.5,

              py: 1.15,

              borderRadius: 2.5,

              textTransform:
                "none",

              fontWeight: 900,

              color: "#fff",

              background:
                `linear-gradient(135deg, ${gradient}, #1e293b)`,

              border:
                "1px solid rgba(255,255,255,.10)",

              boxShadow:
                "0 8px 20px rgba(0,0,0,.20)",

              "&:hover": {
                background:
                  `linear-gradient(135deg, ${gradient}, #334155)`,

                boxShadow:
                  "0 12px 25px rgba(0,0,0,.30)",
              },
            }}
          >
            {buttonText}
          </Button>

        </CardContent>

      </Card>
    );
  };


  // =========================================================
  // PAGE
  // =========================================================

  return (
    <div>
      <Navbar />
    <Box
      sx={{
        minHeight: "100vh",

        px: {
          xs: 1.5,
          sm: 3,
        },

        py: {
          xs: 2,
          sm: 4,
        },

        background:
          "radial-gradient(circle at 10% 5%, rgba(37,99,235,.20), transparent 25%), radial-gradient(circle at 90% 15%, rgba(124,58,237,.18), transparent 28%), radial-gradient(circle at 50% 100%, rgba(14,165,233,.10), transparent 30%), linear-gradient(135deg,#020617,#0f172a 48%,#111827)",

        color: "#fff",
        ...(tenantBackground || {}),
      }}
    >

      {/* =====================================================
          MAIN CONTAINER
      ===================================================== */}

      <Box
        sx={{
          maxWidth: "1150px",
          mx: "auto",
        }}
      >


        {/* =====================================================
            HEADER
        ===================================================== */}

        <Card
          elevation={0}
          sx={{
            mb: 3.5,

            position: "relative",

            overflow: "hidden",

            borderRadius: 5,

            background:
              "linear-gradient(135deg, rgba(30,64,175,.95), rgba(79,70,229,.92), rgba(124,58,237,.88))",

            border:
              "1px solid rgba(255,255,255,.15)",

            boxShadow:
              "0 30px 75px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.20)",

            backdropFilter:
              "blur(18px)",
          }}
        >

          {/* =================================================
              HEADER LIGHT
          ================================================= */}

          <Box
            sx={{
              position: "absolute",

              width: 280,
              height: 280,

              borderRadius: "50%",

              background:
                "rgba(96,165,250,.25)",

              filter:
                "blur(55px)",

              right: -80,
              top: -120,
            }}
          />


          <Box
            sx={{
              position: "absolute",

              width: 200,
              height: 200,

              borderRadius: "50%",

              background:
                "rgba(192,132,252,.18)",

              filter:
                "blur(50px)",

              left: -80,
              bottom: -120,
            }}
          />


          <CardContent
            sx={{
              position: "relative",
              zIndex: 2,

              p: {
                xs: 2.5,
                sm: 4,
              },

              "&:last-child": {
                pb: {
                  xs: 2.5,
                  sm: 4,
                },
              },
            }}
          >

            {/* =================================================
                TITLE
            ================================================= */}

            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
              }}
            >

              <Box
                sx={{
                  width: 58,
                  height: 58,

                  borderRadius: 3,

                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",

                  background:
                    "rgba(255,255,255,.12)",

                  border:
                    "1px solid rgba(255,255,255,.18)",

                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,.22), 0 12px 25px rgba(0,0,0,.18)",
                }}
              >

                <HomeWorkIcon
                  sx={{
                    fontSize: 32,
                    color: "#dbeafe",
                  }}
                />

              </Box>


              <Box>

                <Typography
                  sx={{
                    fontSize: {
                      xs: 26,
                      sm: 34,
                    },

                    fontWeight: 900,

                    lineHeight: 1.1,

                    letterSpacing:
                      "-1px",

                    color: "#fff",
                  }}
                >
                  {t("tenant.welcome")}
                </Typography>


                <Typography
                  sx={{
                    mt: .6,

                    color: "#dbeafe",

                    fontSize: 13,

                    fontWeight: 600,
                  }}
                >
                  {t("tenant.brand")}
                </Typography>

              </Box>

            </Box>


            {/* =================================================
                DESCRIPTION
            ================================================= */}

            <Typography
              sx={{
                mt: 2,

                maxWidth: 760,

                color: "#dbeafe",

                fontSize: 14,

                lineHeight: 1.8,
              }}
            >
              {t("tenant.intro")}
            </Typography>


            {/* =================================================
                INFO BAR
            ================================================= */}

            <Box
              sx={{
                mt: 2.5,

                display: "inline-flex",

                alignItems: "center",

                gap: 1,

                px: 2,

                py: 1,

                borderRadius: 3,

                background:
                  "rgba(255,255,255,.10)",

                border:
                  "1px solid rgba(255,255,255,.14)",

                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,.10)",
              }}
            >

              <AutoAwesomeIcon
                sx={{
                  fontSize: 17,
                  color: "#fde68a",
                }}
              />

              <Typography
                sx={{
                  fontSize: 12,

                  fontWeight: 800,

                  color: "#e0e7ff",
                }}
              >
                {t("tenant.info")}
              </Typography>

            </Box>

          </CardContent>

        </Card>


        {/* =====================================================
            SECTION TITLE
        ===================================================== */}

        <Box
          sx={{
            mb: 2,

            display: "flex",

            alignItems: "center",

            justifyContent: "space-between",

            flexWrap: "wrap",

            gap: 1,
          }}
        >

          <Box>

            <Typography
              sx={{
                fontSize: 18,
                fontWeight: 900,
                color: "#f8fafc",
              }}
            >
              {t("tenant.quick")}
            </Typography>

            <Typography
              sx={{
                mt: .3,
                fontSize: 12,
                color: "#64748b",
              }}
            >
              {t("tenant.choose")}
            </Typography>

          </Box>


          <Chip
            label="KIPUJU"
            size="small"
            sx={{
              color: "#93c5fd",

              background:
                "rgba(37,99,235,.10)",

              border:
                "1px solid rgba(96,165,250,.18)",

              fontWeight: 900,
            }}
          />

        </Box>


        {/* =====================================================
            DASHBOARD CARDS
        ===================================================== */}

        <Box
          sx={{
            mb: 2.5,
            p: 2.5,
            borderRadius: 4,
            background:
              "linear-gradient(145deg, rgba(15,23,42,.96), rgba(30,41,59,.92))",
            border: "1px solid rgba(148,163,184,.14)",
          }}
        >
          <Typography sx={{ fontWeight: 900, color: "#f8fafc", mb: 0.5 }}>
            {t("pay.subscription")}
          </Typography>
          <Typography sx={{ color: "#e2e8f0", fontSize: 14, mb: 0.5 }}>
            {t(copy.headlineKey)}
          </Typography>
          <Typography sx={{ color: "#94a3b8", fontSize: 13, mb: 1 }}>
            {t("pay.status")}: {t(STATUS_LABELS[copy.status] || "pay.statusFree")}
          </Typography>
          <Typography sx={{ color: "#cbd5e1", fontSize: 13, mb: 1 }}>
            {t(copy.messageKey)}
          </Typography>
          <Typography sx={{ color: "#cbd5e1", fontSize: 13, mb: 1 }}>
            {priceLabel}
          </Typography>
          {copy.showExpires && activeUntil ? (
            <Typography sx={{ color: "#86efac", fontSize: 13, mb: 1 }}>
              {t("pay.expires")}:{" "}
              {new Date(activeUntil).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </Typography>
          ) : null}
          <Button
            disabled={!subscribeEnabled || checkoutBusy}
            onClick={handleSubscribe}
            variant="outlined"
            sx={{
              textTransform: "none",
              fontWeight: 800,
              color: "#93c5fd",
              borderColor: "rgba(147,197,253,.35)",
            }}
          >
            {checkoutBusy
              ? t("pay.startingPayment")
              : copy.expired
                ? t("pay.renew")
                : subscribeEnabled
                  ? t("pay.subscribe")
                  : t("pay.comingSoon")}
          </Button>
          {checkoutMessage ? (
            <Typography sx={{ color: "#fca5a5", fontSize: 13, mt: 1 }}>
              {checkoutMessage}
            </Typography>
          ) : null}
        </Box>

        <Grid
          container
          spacing={2.5}
        >

          {/* =================================================
              BROWSE HOUSES
          ================================================= */}

          <Grid
            item
            xs={12}
            sm={6}
            md={4}
          >

            <DashboardCard
              icon={
                <HomeWorkIcon
                  sx={{
                    fontSize: 30,
                    color: "#93c5fd",
                  }}
                />
              }

              title={t("tenant.browse")}

              description={t("tenant.browseText")}

              buttonText={t("tenant.browseBtn")}

              to="/"

              gradient="#2563eb"

              badge="EXPLORE"
            />

          </Grid>


          {/* =================================================
              FIND A HOUSE
          ================================================= */}

          <Grid
            item
            xs={12}
            sm={6}
            md={4}
          >

            <DashboardCard
              icon={
                <SearchIcon
                  sx={{
                    fontSize: 30,
                    color: "#bfdbfe",
                  }}
                />
              }

              title={t("tenant.find")}

              description={t("tenant.findText")}

              buttonText={t("tenant.findBtn")}

              to="/requests"

              gradient="#4f46e5"

              badge="REQUEST"
            />

          </Grid>


          {/* =================================================
              HOUSE OFFERS
          ================================================= */}

          <Grid
            item
            xs={12}
            sm={6}
            md={4}
          >

            <DashboardCard
              icon={
                <LocalOfferIcon
                  sx={{
                    fontSize: 30,
                    color: "#fde68a",
                  }}
                />
              }

              title={t("tenant.offers")}

              description={t("tenant.offersText")}

              buttonText={t("tenant.offersBtn")}

              to="/house-offers"

              gradient="#d97706"

              badge="NEW"
            />

          </Grid>


          {/* =================================================
              MY REQUESTS
          ================================================= */}

          <Grid
            item
            xs={12}
            sm={6}
            md={4}
          >

            <DashboardCard
              icon={
                <AssignmentIcon
                  sx={{
                    fontSize: 30,
                    color: "#86efac",
                  }}
                />
              }

              title={t("tenant.requests")}

              description={t("tenant.requestsText")}

              buttonText={t("tenant.requestsBtn")}

              to="/my-requests"

              gradient="#16a34a"

              badge="TRACK"
            />

          </Grid>


          {/* =================================================
              NOTIFICATIONS
          ================================================= */}

          <Grid
            item
            xs={12}
            sm={6}
            md={4}
          >

            <DashboardCard
              icon={
                <NotificationsIcon
                  sx={{
                    fontSize: 30,
                    color: "#fdba74",
                  }}
                />
              }

              title={t("tenant.notifications")}

              description={t("tenant.notificationsText")}

              buttonText={t("tenant.notificationsBtn")}

              to="/notifications"

              gradient="#ea580c"

              badge="ALERTS"
            />

          </Grid>

        </Grid>


        {/* =====================================================
            BOTTOM INFORMATION
        ===================================================== */}

        <Box
          sx={{
            mt: 3,
            p: 2.5,

            borderRadius: 4,

            background:
              "linear-gradient(135deg,rgba(30,41,59,.72),rgba(15,23,42,.86))",

            border:
              "1px solid rgba(148,163,184,.12)",

            boxShadow:
              "0 20px 45px rgba(0,0,0,.20), inset 0 1px 0 rgba(255,255,255,.04)",
          }}
        >

          <Box
            sx={{
              display: "flex",

              alignItems: {
                xs: "flex-start",
                sm: "center",
              },

              gap: 1.5,

              flexDirection: {
                xs: "column",
                sm: "row",
              },
            }}
          >

            <Box
              sx={{
                width: 42,
                height: 42,

                borderRadius: 2.5,

                display: "flex",
                alignItems: "center",
                justifyContent: "center",

                background:
                  "rgba(59,130,246,.12)",

                border:
                  "1px solid rgba(96,165,250,.18)",
              }}
            >

              <AutoAwesomeIcon
                sx={{
                  color: "#60a5fa",
                  fontSize: 22,
                }}
              />

            </Box>


            <Box>

              <Typography
                sx={{
                  color: "#e2e8f0",
                  fontWeight: 900,
                  fontSize: 13,
                }}
              >
                Jinsi KIPUJU inavyokusaidia
              </Typography>

              <Typography
                sx={{
                  mt: .4,
                  color: "#64748b",
                  fontSize: 12,
                  lineHeight: 1.6,
                }}
              >
                Tuma request moja, kisha wenye nyumba
                na agents wengi wanaweza kukuona na
                kukutumia offers za nyumba zinazolingana.
              </Typography>

            </Box>

          </Box>

        </Box>

      </Box>

    </Box>
    </div>
  );
}