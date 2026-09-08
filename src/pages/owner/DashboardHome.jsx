import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  getCountFromServer,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import {
  Box,
  Card,
  CardContent,
  CircularProgress,
  Grid,
  Typography,
} from "@mui/material";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import MeetingRoomIcon from "@mui/icons-material/MeetingRoom";
import AssignmentIcon from "@mui/icons-material/Assignment";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import ChatIcon from "@mui/icons-material/Chat";
import { db } from "../../firebase";
import { logFirebaseError } from "../../utils/firebaseError";
import { useUnreadMessageCount } from "../../hooks/useUnreadMessageCount";
import { useLanguage } from "../../context/LanguageContext";
import {
  ensureListingCoverage,
  uniqueListingRegions,
} from "../../utils/listingCoverage";

function StatCard({
  icon,
  value,
  label,
  gradient,
  to,
}) {
  const content = (
    <Card
      elevation={0}
      sx={{
        height: "100%",
        position: "relative",
        overflow: "hidden",
        borderRadius: 4,
        background:
          "linear-gradient(145deg, rgba(15,23,42,.96), rgba(30,41,59,.92))",
        border: "1px solid rgba(148,163,184,.14)",
        boxShadow:
          "0 22px 40px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.06)",
        transform: "translateZ(0)",
        transition: "transform .25s ease, box-shadow .25s ease",
        "&:hover": {
          transform: "translateY(-6px)",
          boxShadow:
            "0 32px 55px rgba(0,0,0,.38), 0 0 24px rgba(59,130,246,.12)",
        },
      }}
    >
      <Box
        sx={{
          position: "absolute",
          width: 150,
          height: 150,
          borderRadius: "50%",
          background: gradient,
          opacity: 0.2,
          filter: "blur(40px)",
          top: -50,
          right: -40,
          pointerEvents: "none",
        }}
      />
      <CardContent sx={{ position: "relative", zIndex: 1, p: 2.5 }}>
        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: 2.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            mb: 1.5,
            background: "rgba(255,255,255,.06)",
            border: "1px solid rgba(255,255,255,.08)",
            color: "#93c5fd",
          }}
        >
          {icon}
        </Box>
        <Typography
          sx={{
            fontSize: { xs: 28, md: 34 },
            fontWeight: 900,
            color: "#f8fafc",
            lineHeight: 1.1,
          }}
        >
          {value}
        </Typography>
        <Typography
          sx={{ mt: 0.7, color: "#94a3b8", fontWeight: 700, fontSize: 13 }}
        >
          {label}
        </Typography>
      </CardContent>
    </Card>
  );

  if (!to) {
    return content;
  }

  return (
    <Box
      component={Link}
      to={to}
      sx={{ textDecoration: "none", display: "block", height: "100%" }}
    >
      {content}
    </Box>
  );
}

export default function DashboardHome({ variant = "owner" }) {
  const isAgent = variant === "agent";
  const { t } = useLanguage();
  const user = getAuth().currentUser;
  const { unreadCount } = useUnreadMessageCount(user);
  const [stats, setStats] = useState({
    houses: 0,
    available: 0,
    occupied: 0,
    requests: 0,
    offers: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadStats = async () => {
      const currentUser = getAuth().currentUser;

      if (!currentUser) {
        setLoading(false);
        return;
      }

      try {
        const housesQuery = query(
          collection(db, "houses"),
          where("ownerId", "==", currentUser.uid)
        );
        const offersQuery = query(
          collection(db, "requestResponses"),
          where("ownerId", "==", currentUser.uid)
        );

        const [housesSnap, offersSnap] = await Promise.all([
          getDocs(housesQuery),
          getCountFromServer(offersQuery),
        ]);

        const houses = housesSnap.docs.map((houseDoc) => ({
          id: houseDoc.id,
          ...houseDoc.data(),
        }));

        await Promise.all(
          houses.map((house) =>
            ensureListingCoverage(db, {
              uid: currentUser.uid,
              region: house.region,
              houseId: house.id,
              house,
            }).catch((error) => {
              logFirebaseError("DashboardHome.coverage", error);
            })
          )
        );

        const regions = uniqueListingRegions(houses);
        const requestCounts = await Promise.all(
          regions.map((region) =>
            getCountFromServer(
              query(collection(db, "requests"), where("region", "==", region))
            )
          )
        );
        const requestCount = requestCounts.reduce(
          (total, snap) => total + (snap.data().count || 0),
          0
        );

        let available = 0;
        let occupied = 0;

        houses.forEach((house) => {
          const status = String(house.status || "available")
            .trim()
            .toLowerCase();

          if (status === "occupied" || status === "rented") {
            occupied += 1;
          } else {
            available += 1;
          }
        });

        setStats({
          houses: housesSnap.size,
          available,
          occupied,
          requests: requestCount,
          offers: offersSnap.data().count,
        });
      } catch (error) {
        logFirebaseError("DashboardHome.stats", error);
      } finally {
        setLoading(false);
      }
    };

    loadStats();
  }, []);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress sx={{ color: "#60a5fa" }} />
      </Box>
    );
  }

  return (
    <>
      <Typography
        sx={{
          fontSize: { xs: "1.5rem", md: "2rem" },
          fontWeight: 900,
          color: "#0f172a",
          mb: 0.5,
        }}
      >
        {t(isAgent ? "dash.welcomeAgent" : "dash.welcomeOwner")} 👋
      </Typography>
      <Typography sx={{ color: "#64748b", mb: 3, fontWeight: 600 }}>
        {t("dash.overview")}
      </Typography>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<HomeWorkIcon />}
            value={stats.houses}
            label={t("dash.myHouses")}
            gradient="#2563eb"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<CheckCircleIcon />}
            value={stats.available}
            label={t("dash.available")}
            gradient="#16a34a"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<MeetingRoomIcon />}
            value={stats.occupied}
            label={t("dash.occupied")}
            gradient="#f59e0b"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<AssignmentIcon />}
            value={stats.requests}
            label={t("dash.requests")}
            gradient="#7c3aed"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<LocalOfferIcon />}
            value={stats.offers}
            label={t("dash.offers")}
            gradient="#db2777"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            icon={<ChatIcon />}
            value={unreadCount}
            label={t("dash.unread")}
            gradient="#ef4444"
            to="/messages"
          />
        </Grid>
      </Grid>
    </>
  );
}
