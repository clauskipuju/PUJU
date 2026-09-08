import { useEffect, useMemo, useState } from "react";
import { getAuth } from "firebase/auth";

import {
  collection,
  query,
  where,
  onSnapshot,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  getDocs,
} from "firebase/firestore";

import { db } from "../../firebase";
import { logFirebaseError } from "../../utils/firebaseError";
import { formatPhoneForTel, isSafeTelHref } from "../../utils/phone";
import { omitOwnerContactFromOffer } from "../../utils/payments/listingContacts";
import { notifyTenantOfOffer } from "../../utils/notifications";
import { useLanguage } from "../../context/LanguageContext";
import LocationSelects from "../../components/LocationSelects";
import {
  emptyRequestInboxFilters,
  filterAndSortInboxRequests,
  formatRequestCompactLocation,
  formatRequestResultCount,
  formatRequestSubmittedAt,
  getRequestRequirements as getInboxRequirements,
  REQUEST_DATE_FILTERS,
  REQUEST_SORT,
} from "../../utils/requestInbox";
import { nextLocationAfterRegionChange } from "../../data/tanzaniaLocations";
import {
  chunkListingRegions,
  ensureListingCoverage,
  uniqueListingRegions,
} from "../../utils/listingCoverage";
import "../../styles/OwnerRequests.css";

import {
  Box,
  Typography,
  Paper,
  Stack,
  Chip,
  Button,
  Divider,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
} from "@mui/material";

import LocationOnIcon from "@mui/icons-material/LocationOn";
import PersonIcon from "@mui/icons-material/Person";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import MeetingRoomIcon from "@mui/icons-material/MeetingRoom";
import BathtubIcon from "@mui/icons-material/Bathtub";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import LocalParkingIcon from "@mui/icons-material/LocalParking";
import WaterDropIcon from "@mui/icons-material/WaterDrop";
import BoltIcon from "@mui/icons-material/Bolt";
import ShowerIcon from "@mui/icons-material/Shower";
import PhoneIcon from "@mui/icons-material/Phone";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import DeleteIcon from "@mui/icons-material/Delete";
import HomeIcon from "@mui/icons-material/Home";
import SendIcon from "@mui/icons-material/Send";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";


export default function Requests() {

  const auth = getAuth();
  const { t } = useLanguage();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const [deletingId, setDeletingId] =
    useState(null);

  const [respondingId, setRespondingId] =
    useState(null);

  const [message, setMessage] =
    useState("");

  const [selectedRequest, setSelectedRequest] =
    useState(null);
  const [detailsRequest, setDetailsRequest] =
    useState(null);
  const [draftFilters, setDraftFilters] = useState(emptyRequestInboxFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyRequestInboxFilters);
    const [myHouses, setMyHouses] = useState([]);
const [selectedHouseId, setSelectedHouseId] = useState("");
const [loadingHouses, setLoadingHouses] = useState(false);


  // =====================================================
  // LOAD TENANT REQUESTS
  // =====================================================

  useEffect(() => {
    const owner = auth.currentUser;
    if (!owner) {
      setRequests([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsubscribers = [];

    const mergeByCreatedAt = (docsByChunk) => {
      const merged = [];
      docsByChunk.forEach((chunkMap) => {
        chunkMap.forEach((item) => merged.push(item));
      });
      merged.sort((a, b) => {
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(0);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(0);
        return dateB - dateA;
      });
      return merged;
    };

    const start = async () => {
      try {
        const housesSnap = await getDocs(
          query(collection(db, "houses"), where("ownerId", "==", owner.uid))
        );
        const houses = housesSnap.docs.map((houseDoc) => ({
          id: houseDoc.id,
          ...houseDoc.data(),
        }));

        await Promise.all(
          houses.map((house) =>
            ensureListingCoverage(db, {
              uid: owner.uid,
              region: house.region,
              houseId: house.id,
              house,
            }).catch((error) => {
              logFirebaseError("owner.Requests.coverage", error);
            })
          )
        );

        if (cancelled) {
          return;
        }

        const regions = uniqueListingRegions(houses);
        if (regions.length === 0) {
          setRequests([]);
          setLoading(false);
          return;
        }

        const chunks = chunkListingRegions(regions);
        const docsByChunk = chunks.map(() => new Map());

        chunks.forEach((chunk, index) => {
          const requestsQuery =
            chunk.length === 1
              ? query(
                  collection(db, "requests"),
                  where("region", "==", chunk[0])
                )
              : query(
                  collection(db, "requests"),
                  where("region", "in", chunk)
                );

          const unsubscribe = onSnapshot(
            requestsQuery,
            (snapshot) => {
              if (cancelled) {
                return;
              }
              docsByChunk[index] = new Map(
                snapshot.docs.map((requestDoc) => [
                  requestDoc.id,
                  { id: requestDoc.id, ...requestDoc.data() },
                ])
              );
              setRequests(mergeByCreatedAt(docsByChunk));
              setLoading(false);
            },
            (error) => {
              logFirebaseError("owner.Requests.load", error);
              setLoading(false);
            }
          );
          unsubscribers.push(unsubscribe);
          if (cancelled) {
            unsubscribe();
          }
        });
      } catch (error) {
        logFirebaseError("owner.Requests.load", error);
        if (!cancelled) {
          setRequests([]);
          setLoading(false);
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [auth]);

  const filteredRequests = useMemo(
    () => filterAndSortInboxRequests(requests, appliedFilters),
    [requests, appliedFilters]
  );


  // =====================================================
  // FORMAT PRICE
  // =====================================================

  const formatPrice = (price) => {

    if (
      price === undefined ||
      price === null ||
      price === ""
    ) {
      return "";
    }

    return Number(price).toLocaleString();
  };


  // =====================================================
  // FORMAT DATE
  // =====================================================

  const formatDate = (timestamp) => {

    if (!timestamp) {
      return "";
    }

    try {

      if (timestamp.toDate) {

        return timestamp
          .toDate()
          .toLocaleDateString(
            "en-GB",
            {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }
          );
      }

      return "";

    } catch {

      return "";
    }
  };

  const formatRequestLocation = (request) => {
    const parts = [
      request.street,
      request.ward,
      request.district,
      request.region,
    ].filter(Boolean);

    if (parts.length > 0) {
      return parts.join(", ");
    }

    return request.location || "Eneo halijaainishwa";
  };

  const getRequestRooms = (request) => {
    const rooms = request.rooms ?? request.bedrooms;

    if (!rooms) {
      return "Any";
    }

    return `${rooms} ${
      Number(rooms) === 1 ? "Bedroom" : "Bedrooms"
    }`;
  };

  const getRequestRequirements = (request) =>
    request.requirements || request.description || "";


  // =====================================================
  // CALL TENANT
  // =====================================================

  const callTenant = (request) => {

    if (!request.tenantPhone) {

      alert(
        "Tenant hajaweka namba ya simu kwenye request hii."
      );

      return;
    }

    if (!isSafeTelHref(request.tenantPhone)) {

      alert(
        "Tenant hajaweka namba ya simu kwenye request hii."
      );

      return;
    }

    window.location.href =
      `tel:${formatPhoneForTel(request.tenantPhone)}`;
  };


  // =====================================================
  // WHATSAPP TENANT
  // =====================================================

  const whatsappTenant = (request) => {

    if (!request.tenantPhone) {

      alert(
        "Tenant hajaweka namba ya simu kwenye request hii."
      );

      return;
    }

    let phone =
      request.tenantPhone
        .toString()
        .replace(/\D/g, "");


    // Tanzania
    // 0712345678
    // becomes
    // 255712345678

    if (phone.startsWith("0")) {

      phone =
        "255" +
        phone.substring(1);
    }


    window.open(
      `https://wa.me/${phone}`,
      "_blank"
    );
  };


  // =====================================================
  // DELETE REQUEST
  // =====================================================

  const handleDeleteRequest =
    async (requestId) => {

      const confirmDelete =
        window.confirm(
          "Una uhakika unataka kufuta request hii?"
        );

      if (!confirmDelete) {
        return;
      }

      try {

        setDeletingId(requestId);

        await deleteDoc(
          doc(
            db,
            "requests",
            requestId
          )
        );

        if (detailsRequest?.id === requestId) {
          setDetailsRequest(null);
        }

        alert(
          "✅ Request imefutwa kwa mafanikio."
        );

      } catch (error) {

        logFirebaseError(
          "owner.Requests.delete",
          error
        );

        alert(
          "❌ Imeshindikana kufuta request."
        );

      } finally {

        setDeletingId(null);
      }
    };


  // =====================================================
// OPEN RESPONSE DIALOG
// =====================================================

const openResponseDialog = async (request) => {

  setDetailsRequest(null);

  setSelectedRequest(request);

  setMessage("");

  setSelectedHouseId("");

  await loadMyHouses();
};


  // =====================================================
  // CLOSE RESPONSE DIALOG
  // =====================================================

  const closeResponseDialog = () => {

    if (respondingId) {
      return;
    }

    setSelectedRequest(null);
    setMessage("");
  };
// =====================================================
// LOAD MY HOUSES
// =====================================================

const loadMyHouses = async () => {
  const owner = auth.currentUser;

  if (!owner) {
    alert("Tafadhali login kwanza.");
    return;
  }

  try {
    setLoadingHouses(true);

    const q = query(
      collection(db, "houses"),
      where("ownerId", "==", owner.uid)
    );

    const snapshot = await getDocs(q);

    const houses = snapshot.docs.map((houseDoc) => ({
      id: houseDoc.id,
      ...houseDoc.data(),
    }));

    setMyHouses(houses);

  } catch (error) {
    logFirebaseError("owner.Requests.loadMyHouses", error);

    alert(
      "Imeshindikana kupakia nyumba zako."
    );
  } finally {
    setLoadingHouses(false);
  }
};

  // =====================================================
// SEND MATCHING HOUSE RESPONSE
// =====================================================

const sendMatchingHouseResponse = async () => {

  if (!selectedRequest) {
    return;
  }

  const owner = auth.currentUser;

  if (!owner) {
    alert("Tafadhali login kwanza.");
    return;
  }

  // Must select a house
  if (!selectedHouseId) {
    alert(
      "Tafadhali chagua nyumba unayompa mpangaji."
    );
    return;
  }

  const selectedHouse = myHouses.find(
    (house) =>
      house.id === selectedHouseId
  );

  if (!selectedHouse) {
    alert(
      "Nyumba uliyochagua haijapatikana."
    );
    return;
  }

  try {

    setRespondingId(
      selectedRequest.id
    );

    const profileSnap = await getDoc(
      doc(db, "users", owner.uid)
    );

    const profile = profileSnap.exists()
      ? profileSnap.data()
      : {};

    const responseId =
      `${selectedRequest.id}_${owner.uid}`;

    await setDoc(
      doc(
        db,
        "requestResponses",
        responseId
      ),
      omitOwnerContactFromOffer({

        requestId:
          selectedRequest.id,

        tenantId:
          selectedRequest.tenantId || "",

        tenantName:
          selectedRequest.tenantName ||
          "Tenant",

        tenantEmail:
          selectedRequest.tenantEmail ||
          "",

        ownerId:
          owner.uid,

        ownerName:
          profile.fullName ||
          owner.displayName ||
          "Property Owner",

        responderRole:
          profile.role || "",

        houseId:
          selectedHouse.id,

        houseTitle:
          selectedHouse.title ||
          "House",

        message:
          message.trim() ||
          "Nina nyumba inayoweza kukidhi mahitaji yako.",

        responseType:
          "matching_house",

        status:
          "New",

        createdAt:
          serverTimestamp(),

        updatedAt:
          serverTimestamp(),

      }),
      {
        merge: true,
      }
    );

    await notifyTenantOfOffer({
      tenantId: selectedRequest.tenantId,
      requestId: selectedRequest.id,
      houseId: selectedHouse.id,
      houseTitle: selectedHouse.title,
      ownerName:
        profile.fullName ||
        owner.displayName ||
        "Property Owner",
    });

    alert(
      "✅ Offer ya nyumba imetumwa kwa mpangaji."
    );

    // CLEAR
    setSelectedRequest(null);

    setSelectedHouseId("");

    setMessage("");

  } catch (error) {

    logFirebaseError(
      "owner.Requests.sendOffer",
      error
    );

    alert(
      "❌ Imeshindikana kutuma offer. Tafadhali jaribu tena."
    );

  } finally {

    setRespondingId(null);

  }
};


  // =====================================================
  // REQUIREMENT
  // =====================================================

  const Requirement = ({
    icon,
    label,
    active,
  }) => {

    if (!active) {
      return null;
    }

    return (

      <Chip
        icon={icon}
        label={label}
        size="small"

        sx={{
          borderRadius: 2,
          fontWeight: 800,

          background:
            "rgba(59,130,246,0.12)",

          color:
            "#93c5fd",

          border:
            "1px solid rgba(96,165,250,0.25)",

          "& .MuiChip-icon": {
            color: "#60a5fa",
          },
        }}
      />

    );
  };


  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {

    return (

      <Box
        sx={{
          minHeight: "70vh",

          display: "flex",
          justifyContent: "center",
          alignItems: "center",

          background:
            "radial-gradient(circle at top,#172554,#020617 60%)",
        }}
      >

        <CircularProgress
          sx={{
            color: "#60a5fa",
          }}
        />

      </Box>
    );
  }


  // =====================================================
  // UI
  // =====================================================

  return (

    <Box
      sx={{
        minHeight: "100vh",

        px: {
          xs: 1.5,
          sm: 3,
        },

        py: 3,

        background:
          "radial-gradient(circle at 15% 10%, rgba(37,99,235,0.22), transparent 28%), radial-gradient(circle at 90% 20%, rgba(124,58,237,0.20), transparent 30%), linear-gradient(135deg,#020617,#0f172a 50%,#111827)",
      }}
    >


      {/* =================================================
          PAGE HEADER
      ================================================= */}

      <Box
        sx={{
          maxWidth: "1150px",
          mx: "auto",
          mb: 4,
        }}
      >

        <Paper
          elevation={0}

          sx={{
            p: {
              xs: 2.5,
              sm: 4,
            },

            borderRadius: 5,

            color: "#fff",

            background:
              "linear-gradient(135deg,rgba(30,64,175,.95),rgba(79,70,229,.92),rgba(124,58,237,.88))",

            border:
              "1px solid rgba(255,255,255,.16)",

            boxShadow:
              "0 25px 70px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.18)",

            backdropFilter:
              "blur(18px)",

            position: "relative",

            overflow: "hidden",
          }}
        >

          {/* 3D LIGHT */}

          <Box
            sx={{
              position: "absolute",
              width: 220,
              height: 220,
              borderRadius: "50%",
              background:
                "rgba(96,165,250,.22)",
              filter: "blur(45px)",
              right: -60,
              top: -80,
            }}
          />


          <Box
            sx={{
              position: "relative",
              zIndex: 2,
            }}
          >

            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
              }}
            >

              <HomeIcon
                sx={{
                  fontSize: 34,
                  color: "#bfdbfe",
                }}
              />

              <Typography
                variant="h4"
                fontWeight="900"
                sx={{
                  fontSize: {
                    xs: 25,
                    sm: 34,
                  },
                }}
              >
                {t("ownerRequests.title")}
              </Typography>

            </Box>


            <Typography
              sx={{
                mt: 1.5,
                maxWidth: 780,
                color: "#dbeafe",
                lineHeight: 1.7,
                fontSize: 14,
              }}
            >

              Hapa unaweza kuona mahitaji ya
              wapangaji wanaotafuta nyumba.
              Ukiona request inayolingana na
              nyumba uliyonayo, unaweza
              kumtumia mpangaji offer yako
              moja kwa moja.

            </Typography>


            {/* INFO */}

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
              }}
            >

              <CheckCircleIcon
                sx={{
                  fontSize: 18,
                  color: "#86efac",
                }}
              />

              <Typography
                sx={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#e0e7ff",
                }}
              >
                Request inaweza kupokelewa na
                owners na agents wengi
              </Typography>

            </Box>

          </Box>

        </Paper>

      </Box>


      <Box className="owner-request-search">
        <form
          className="owner-request-filters"
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedFilters({ ...draftFilters });
          }}
        >
          <label className="owner-request-filter-field owner-request-filter-field--wide">
            <span>{t("home.search")}</span>
            <input
              type="search"
              value={draftFilters.query}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  query: event.target.value,
                }))
              }
              placeholder={t("ownerRequests.search")}
              aria-label={t("ownerRequests.search")}
            />
          </label>

          <LocationSelects
            allowAll
            labeled
            region={draftFilters.region}
            district={draftFilters.district}
            onChange={({ region, district }) => {
              setDraftFilters((current) => {
                if (region !== current.region) {
                  const next = nextLocationAfterRegionChange(region);
                  return {
                    ...current,
                    region: next.region,
                    district: next.district,
                  };
                }
                return { ...current, region, district };
              });
            }}
            regionLabel={t("home.region")}
            districtLabel={t("home.district")}
            allRegionsLabel={t("home.allRegions")}
            allDistrictsLabel={t("home.allDistricts")}
            fieldClassName="owner-request-filter-field"
            regionClassName="owner-request-filter-select"
            districtClassName="owner-request-filter-select"
            regionId="owner-request-region"
            districtId="owner-request-district"
          />

          <label className="owner-request-filter-field">
            <span>{t("ownerRequests.dateFilter")}</span>
            <select
              className="owner-request-filter-select"
              value={draftFilters.dateFilter}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  dateFilter: event.target.value,
                }))
              }
              aria-label={t("ownerRequests.dateFilter")}
            >
              <option value={REQUEST_DATE_FILTERS.ALL}>
                {t("ownerRequests.dateAll")}
              </option>
              <option value={REQUEST_DATE_FILTERS.TODAY}>
                {t("home.dateToday")}
              </option>
              <option value={REQUEST_DATE_FILTERS.WEEK}>
                {t("home.dateWeek")}
              </option>
              <option value={REQUEST_DATE_FILTERS.LAST_WEEK}>
                {t("home.dateLastWeek")}
              </option>
              <option value={REQUEST_DATE_FILTERS.MONTH}>
                {t("home.dateMonth")}
              </option>
              <option value={REQUEST_DATE_FILTERS.LAST_MONTH}>
                {t("home.dateLastMonth")}
              </option>
              <option value={REQUEST_DATE_FILTERS.CUSTOM}>
                {t("home.dateCustom")}
              </option>
            </select>
          </label>

          <label className="owner-request-filter-field">
            <span>{t("home.sort")}</span>
            <select
              className="owner-request-filter-select"
              value={draftFilters.sortOrder}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,
                  sortOrder: event.target.value,
                }))
              }
              aria-label={t("home.sort")}
            >
              <option value={REQUEST_SORT.NEWEST}>{t("home.sortNewest")}</option>
              <option value={REQUEST_SORT.OLDEST}>{t("home.sortOldest")}</option>
            </select>
          </label>

          <div className="owner-request-filter-actions">
            <button type="submit" className="owner-request-filter-submit">
              {t("ownerRequests.searchAction")}
            </button>
            <button
              type="button"
              className="owner-request-filter-clear"
              onClick={() => {
                const cleared = emptyRequestInboxFilters();
                setDraftFilters(cleared);
                setAppliedFilters(cleared);
              }}
            >
              {t("home.clearFilters")}
            </button>
          </div>

          {draftFilters.dateFilter === REQUEST_DATE_FILTERS.CUSTOM ? (
            <div className="owner-request-date-range">
              <label className="owner-request-filter-field">
                <span>{t("home.dateFrom")}</span>
                <input
                  type="date"
                  value={draftFilters.customFrom}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      customFrom: event.target.value,
                    }))
                  }
                  aria-label={t("home.dateFrom")}
                />
              </label>
              <label className="owner-request-filter-field">
                <span>{t("home.dateTo")}</span>
                <input
                  type="date"
                  value={draftFilters.customTo}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      customTo: event.target.value,
                    }))
                  }
                  aria-label={t("home.dateTo")}
                />
              </label>
            </div>
          ) : null}
        </form>

        {requests.length > 0 ? (
          <p className="owner-request-result-count">
            {formatRequestResultCount(filteredRequests.length, t)}
          </p>
        ) : null}
      </Box>

      {requests.length === 0 ? (

        <Paper
          elevation={0}
          sx={{
            maxWidth: 1150,
            mx: "auto",
            p: { xs: 4, sm: 7 },
            textAlign: "center",
            borderRadius: 5,
            background: "rgba(15,23,42,.82)",
            color: "#fff",
            border: "1px solid rgba(148,163,184,.14)",
          }}
        >
          <HomeWorkIcon sx={{ fontSize: 70, color: "#64748b", mb: 2 }} />
          <Typography variant="h6" fontWeight="900">
            {t("ownerRequests.empty")}
          </Typography>
          <Typography sx={{ mt: 1, color: "#94a3b8" }}>
            Kwa sasa hakuna mpangaji aliyetuma request ya kutafuta nyumba.
          </Typography>
        </Paper>

      ) : filteredRequests.length === 0 ? (

        <Paper
          elevation={0}
          sx={{
            maxWidth: 1150,
            mx: "auto",
            p: 4,
            textAlign: "center",
            borderRadius: 4,
            background: "rgba(15,23,42,.82)",
            color: "#fff",
            border: "1px solid rgba(148,163,184,.14)",
          }}
        >
          <Typography fontWeight="800">{t("ownerRequests.noMatches")}</Typography>
        </Paper>

      ) : (

        <Stack spacing={1.25} sx={{ maxWidth: 1150, mx: "auto" }}>
          {filteredRequests.map((request) => {
            const submittedAt = formatRequestSubmittedAt(request.createdAt);
            const location = formatRequestCompactLocation(
              request,
              formatRequestLocation(request)
            );
            const snippet = getInboxRequirements(request);
            const areaLabel =
              request.ward ||
              request.street ||
              request.district ||
              request.region ||
              "";

            return (
              <Paper
                key={request.id}
                component="button"
                type="button"
                className="owner-request-item"
                onClick={() => setDetailsRequest(request)}
                aria-label={t("ownerRequests.openDetails")}
                elevation={0}
                sx={{
                  p: { xs: 1.5, sm: 1.8 },
                  borderRadius: 3,
                  color: "#e2e8f0",
                  background:
                    "linear-gradient(145deg,rgba(15,23,42,.96),rgba(30,41,59,.92))",
                  border: "1px solid rgba(148,163,184,.16)",
                  boxShadow: "0 10px 24px rgba(0,0,0,.22)",
                  transition: "transform .18s ease, box-shadow .18s ease",
                  "&:hover": {
                    transform: "translateY(-2px)",
                    boxShadow: "0 16px 32px rgba(0,0,0,.32)",
                  },
                }}
              >
                <Box className="owner-request-item-title">
                  <Box className="owner-request-item-copy">
                    <Typography fontWeight="900" sx={{ fontSize: { xs: 15, sm: 16 } }}>
                      🏠 {request.propertyType || "House needed"}
                      {areaLabel ? ` — ${areaLabel}` : ""}
                    </Typography>
                    {snippet ? (
                      <Typography
                        className="owner-request-item-snippet"
                        sx={{ mt: 0.4, color: "#cbd5e1", fontSize: 13 }}
                      >
                        {snippet}
                      </Typography>
                    ) : null}
                    <Typography sx={{ mt: 0.7, color: "#94a3b8", fontSize: 12 }}>
                      📍 {location || "Eneo halijaainishwa"}
                    </Typography>
                    <Typography sx={{ mt: 0.3, color: "#64748b", fontSize: 12 }}>
                      🕒 {submittedAt || t("ownerRequests.dateUnknown")}
                    </Typography>
                  </Box>
                  <Chip
                    label={request.status || "Pending"}
                    size="small"
                    sx={{
                      fontWeight: 800,
                      color: "#86efac",
                      background: "rgba(34,197,94,.12)",
                      border: "1px solid rgba(74,222,128,.25)",
                    }}
                  />
                </Box>
              </Paper>
            );
          })}
        </Stack>

      )}

      <Dialog
        open={Boolean(detailsRequest)}
        onClose={() => setDetailsRequest(null)}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: 4,
            color: "#e2e8f0",
            background: "linear-gradient(145deg,#0f172a,#1e293b)",
            border: "1px solid rgba(148,163,184,.18)",
          },
        }}
      >
        {detailsRequest ? (
          <>
            <DialogTitle sx={{ fontWeight: 900, color: "#f8fafc", pr: 2 }}>
              🏠 {detailsRequest.propertyType || "House needed"}
            </DialogTitle>
            <DialogContent>
              <Typography sx={{ color: "#94a3b8", fontSize: 13, mb: 2 }}>
                {formatRequestSubmittedAt(detailsRequest.createdAt) ||
                  t("ownerRequests.dateUnknown")}
                {" · "}
                {detailsRequest.status || "Pending"}
              </Typography>

              <Box className="owner-request-details-grid">
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    AINA YA NYUMBA
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.propertyType || "Haijaainishwa"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    ENEO
                  </Typography>
                  <Typography fontWeight="900">
                    📍 {formatRequestLocation(detailsRequest)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    BAJETI
                  </Typography>
                  <Typography fontWeight="900">
                    {formatPrice(detailsRequest.minPrice) || formatPrice(detailsRequest.maxPrice)
                      ? `TZS ${formatPrice(detailsRequest.minPrice) || "0"} - ${
                          formatPrice(detailsRequest.maxPrice) || "0"
                        }`
                      : "Haijaainishwa"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    BEDROOMS
                  </Typography>
                  <Typography fontWeight="900">{getRequestRooms(detailsRequest)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    BATHROOMS
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.bathrooms
                      ? `${detailsRequest.bathrooms} ${
                          Number(detailsRequest.bathrooms) === 1
                            ? "Bathroom"
                            : "Bathrooms"
                        }`
                      : "Any"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    ANAHITAJI KUHAMIA
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.moveInDate || "Wakati wowote"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    PARKING
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.parking ? "Yes" : "No"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    WATER
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.water ? "Yes" : "No"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    ELECTRICITY
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.electricity ? "Yes" : "No"}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    SELF-CONTAINED
                  </Typography>
                  <Typography fontWeight="900">
                    {detailsRequest.selfContained ? "Yes" : "No"}
                  </Typography>
                </Box>
              </Box>

              {getInboxRequirements(detailsRequest) ? (
                <Box sx={{ mt: 2 }}>
                  <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                    ADDITIONAL REQUIREMENTS
                  </Typography>
                  <Typography sx={{ mt: 0.6, color: "#cbd5e1", fontSize: 13, lineHeight: 1.6 }}>
                    {getInboxRequirements(detailsRequest)}
                  </Typography>
                </Box>
              ) : null}

              <Box sx={{ mt: 2 }}>
                <Typography sx={{ fontSize: 11, color: "#64748b", fontWeight: 800 }}>
                  MPANGAJI
                </Typography>
                <Typography sx={{ mt: 0.4 }}>
                  {detailsRequest.tenantName || "KIPUJU User"}
                </Typography>
                {detailsRequest.tenantEmail ? (
                  <Typography sx={{ mt: 0.3, color: "#cbd5e1", fontSize: 13 }}>
                    {detailsRequest.tenantEmail}
                  </Typography>
                ) : null}
              </Box>

              <Box className="owner-request-actions" sx={{ mt: 2.5 }}>
                <Button
                  variant="contained"
                  startIcon={<HomeIcon />}
                  onClick={() => openResponseDialog(detailsRequest)}
                  sx={{
                    borderRadius: 2.5,
                    textTransform: "none",
                    fontWeight: 900,
                    background: "linear-gradient(135deg,#2563eb,#7c3aed)",
                  }}
                >
                  I Have a Matching House
                </Button>
                <Button
                  variant="contained"
                  startIcon={<PhoneIcon />}
                  onClick={() => callTenant(detailsRequest)}
                  sx={{
                    borderRadius: 2.5,
                    textTransform: "none",
                    fontWeight: 900,
                    background: "linear-gradient(135deg,#16a34a,#15803d)",
                  }}
                >
                  Call
                </Button>
                <Button
                  variant="contained"
                  startIcon={<WhatsAppIcon />}
                  onClick={() => whatsappTenant(detailsRequest)}
                  sx={{
                    borderRadius: 2.5,
                    textTransform: "none",
                    fontWeight: 900,
                    background: "linear-gradient(135deg,#22c55e,#16a34a)",
                  }}
                >
                  WhatsApp
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<DeleteIcon />}
                  disabled={deletingId === detailsRequest.id}
                  onClick={() => handleDeleteRequest(detailsRequest.id)}
                  sx={{
                    borderRadius: 2.5,
                    textTransform: "none",
                    fontWeight: 900,
                    color: "#f87171",
                    borderColor: "rgba(248,113,113,.30)",
                  }}
                >
                  {deletingId === detailsRequest.id ? "Deleting..." : "Delete"}
                </Button>
              </Box>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2 }}>
              <Button
                onClick={() => setDetailsRequest(null)}
                sx={{ color: "#94a3b8", fontWeight: 800, textTransform: "none" }}
              >
                {t("ownerRequests.closeDetails")}
              </Button>
            </DialogActions>
          </>
        ) : null}
      </Dialog>


{/* =========================================================
          MATCHING HOUSE RESPONSE DIALOG
      ========================================================= */}

      <Dialog
        open={
          Boolean(selectedRequest)
        }

        onClose={
          closeResponseDialog
        }

        fullWidth

        maxWidth="sm"

        PaperProps={{
          sx: {

            borderRadius: 4,

            color: "#e2e8f0",

            background:
              "linear-gradient(145deg,#0f172a,#1e293b)",

            border:
              "1px solid rgba(148,163,184,.18)",

            boxShadow:
              "0 30px 90px rgba(0,0,0,.55)",

          },
        }}
      >

        <DialogTitle
          sx={{
            fontWeight: 900,
            color: "#f8fafc",
          }}
        >

          🏠 I Have a Matching House

        </DialogTitle>


        <DialogContent>

          <Typography
            sx={{
              color: "#94a3b8",
              fontSize: 13,
              lineHeight: 1.7,
              mb: 2,
            }}
          >

            Mwambie mpangaji kwamba una nyumba
            inayoweza kukidhi mahitaji yake.
            Unaweza kuongeza ujumbe mfupi
            kabla ya kutuma.

          </Typography>


          {selectedRequest && (

            <Box
              sx={{
                mb: 2,

                p: 2,

                borderRadius: 3,

                background:
                  "rgba(2,6,23,.55)",

                border:
                  "1px solid rgba(148,163,184,.12)",
              }}
            >
            {/* =================================================
    SELECT MATCHING HOUSE
================================================= */}

<Box sx={{ mt: 2, mb: 2 }}>

  <Typography
    sx={{
      color: "#bfdbfe",
      fontWeight: 900,
      fontSize: 14,
      mb: 1,
    }}
  >
    🏠 Select Your Matching House
  </Typography>

  {loadingHouses ? (

    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        py: 2,
      }}
    >
      <CircularProgress
        size={22}
        sx={{
          color: "#60a5fa",
        }}
      />

      <Typography
        sx={{
          color: "#94a3b8",
          fontSize: 13,
        }}
      >
        Loading your houses...
      </Typography>
    </Box>

  ) : myHouses.length === 0 ? (

    <Box
      sx={{
        p: 2,
        borderRadius: 3,
        background:
          "rgba(127,29,29,.15)",
        border:
          "1px solid rgba(248,113,113,.20)",
      }}
    >

      <Typography
        sx={{
          color: "#fca5a5",
          fontWeight: 800,
          fontSize: 13,
        }}
      >
        ⚠️ You don't have any houses posted.
      </Typography>

      <Typography
        sx={{
          mt: 0.5,
          color: "#94a3b8",
          fontSize: 12,
        }}
      >
        Tafadhali post nyumba kwanza
        ndipo uweze kuituma kama offer.
      </Typography>

    </Box>

  ) : (

    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1,
        maxHeight: 230,
        overflowY: "auto",
        pr: 0.5,
      }}
    >

      {myHouses.map((house) => {

        const selected =
          selectedHouseId === house.id;

        return (

          <Box
            key={house.id}

            onClick={() =>
              setSelectedHouseId(
                house.id
              )
            }

            sx={{
              p: 1.8,

              borderRadius: 3,

              cursor: "pointer",

              background: selected
                ? "linear-gradient(135deg,rgba(37,99,235,.35),rgba(124,58,237,.30))"
                : "rgba(2,6,23,.45)",

              border: selected
                ? "1px solid #60a5fa"
                : "1px solid rgba(148,163,184,.15)",

              boxShadow: selected
                ? "0 0 20px rgba(59,130,246,.18)"
                : "none",

              transition:
                "all .2s ease",

              "&:hover": {
                borderColor:
                  "#60a5fa",
              },
            }}
          >

            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.2,
              }}
            >

              {/* RADIO */}

              <Box
                sx={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  border:
                    selected
                      ? "6px solid #60a5fa"
                      : "2px solid #64748b",
                  flexShrink: 0,
                }}
              />

              <Box
                sx={{
                  minWidth: 0,
                  flex: 1,
                }}
              >

                <Typography
                  sx={{
                    color: "#f8fafc",
                    fontWeight: 900,
                    fontSize: 14,
                  }}
                >
                  {house.title ||
                    "Untitled House"}
                </Typography>

                {house.location && (

                  <Typography
                    sx={{
                      mt: 0.3,
                      color: "#94a3b8",
                      fontSize: 11,
                    }}
                  >
                    📍 {house.location}
                  </Typography>

                )}

              </Box>

              {selected && (

                <CheckCircleIcon
                  sx={{
                    color: "#4ade80",
                    fontSize: 22,
                  }}
                />

              )}

            </Box>

          </Box>

        );
      })}

    </Box>
  )}

</Box>

              <Typography
                sx={{
                  color: "#60a5fa",
                  fontWeight: 900,
                }}
              >
                {selectedRequest.propertyType}
              </Typography>

              <Typography
                sx={{
                  mt: .5,
                  color: "#cbd5e1",
                  fontSize: 13,
                }}
              >
                📍{" "}
                {selectedRequest.location}
              </Typography>

              <Typography
                sx={{
                  mt: .5,
                  color: "#86efac",
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                💰 TZS{" "}
                {formatPrice(
                  selectedRequest.minPrice
                )}{" "}
                -{" "}
                {formatPrice(
                  selectedRequest.maxPrice
                )}
              </Typography>

            </Box>

          )}


          <TextField
            fullWidth

            multiline

            minRows={4}

            value={message}

            onChange={(e) =>
              setMessage(
                e.target.value
              )
            }

            placeholder="Mfano: Nina nyumba ya aina hii Mtwara mjini. Ikiwa unahitaji, naweza kukutumia details na picha."

            sx={{
              "& .MuiOutlinedInput-root": {

                color: "#f8fafc",

                background:
                  "rgba(2,6,23,.45)",

                borderRadius: 3,

                "& fieldset": {
                  borderColor:
                    "rgba(148,163,184,.20)",
                },

                "&:hover fieldset": {
                  borderColor:
                    "rgba(96,165,250,.45)",
                },

                "&.Mui-focused fieldset": {
                  borderColor:
                    "#60a5fa",
                },
              },

              "& .MuiInputBase-input::placeholder": {
                color: "#64748b",
                opacity: 1,
              },
            }}
          />

        </DialogContent>


        <DialogActions
          sx={{
            p: 2.5,
            gap: 1,
          }}
        >

          <Button
            onClick={
              closeResponseDialog
            }

            disabled={
              Boolean(respondingId)
            }

            sx={{
              color: "#94a3b8",
              fontWeight: 800,
              textTransform: "none",
            }}
          >
            Cancel
          </Button>


          <Button
            variant="contained"

            startIcon={
              <SendIcon />
            }

            onClick={
              sendMatchingHouseResponse
            }

            disabled={
              Boolean(respondingId)
            }

            sx={{
              borderRadius: 2.5,

              textTransform:
                "none",

              fontWeight: 900,

              px: 2.5,

              background:
                "linear-gradient(135deg,#2563eb,#7c3aed)",

              "&:hover": {
                background:
                  "linear-gradient(135deg,#1d4ed8,#6d28d9)",
              },
            }}
          >

            {respondingId
  ? "Sending Offer..."
  : "Send House Offer"}

          </Button>

        </DialogActions>

      </Dialog>

    </Box>
  );
}