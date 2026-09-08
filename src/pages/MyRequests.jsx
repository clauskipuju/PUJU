import { useEffect, useState } from "react";
import { getAuth, onAuthStateChanged } from "firebase/auth";

import {
  collection,
  query,
  where,
  onSnapshot,
  deleteDoc,
  doc,
} from "firebase/firestore";

import { useNavigate } from "react-router-dom";

import { db } from "../firebase";
import Navbar from "../components/Navbar";
import { useLanguage } from "../context/LanguageContext";

import {
  Box,
  Typography,
  Paper,
  Stack,
  Chip,
  Divider,
  CircularProgress,
  Button,
} from "@mui/material";

import LocationOnIcon from "@mui/icons-material/LocationOn";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import MeetingRoomIcon from "@mui/icons-material/MeetingRoom";
import BathtubIcon from "@mui/icons-material/Bathtub";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import DeleteIcon from "@mui/icons-material/Delete";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import PeopleIcon from "@mui/icons-material/People";

export default function MyRequests() {
  const auth = getAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);

  // =====================================================
  // LOAD MY REQUESTS
  // =====================================================

  useEffect(() => {
    let unsubscribeRequests = null;

    const unsubscribeAuth = onAuthStateChanged(
      auth,
      (user) => {
        if (!user) {
          setRequests([]);
          setLoading(false);
          return;
        }

        const q = query(
          collection(db, "requests"),
          where("tenantId", "==", user.uid)
        );

        unsubscribeRequests = onSnapshot(
          q,
          (snapshot) => {
            const data = snapshot.docs.map(
              (requestDoc) => ({
                id: requestDoc.id,
                ...requestDoc.data(),
              })
            );

            // Newest first
            data.sort((a, b) => {
              const dateA = a.createdAt?.toDate
                ? a.createdAt.toDate()
                : new Date(0);

              const dateB = b.createdAt?.toDate
                ? b.createdAt.toDate()
                : new Date(0);

              return dateB - dateA;
            });

            setRequests(data);
            setLoading(false);
          },
          (error) => {
            console.error(
              "ERROR LOADING MY REQUESTS:",
              error
            );

            setLoading(false);
          }
        );
      }
    );

    return () => {
      unsubscribeAuth();

      if (unsubscribeRequests) {
        unsubscribeRequests();
      }
    };
  }, [auth]);

  // =====================================================
  // DELETE REQUEST
  // =====================================================

  const handleDelete = async (requestId) => {
    const confirmDelete = window.confirm(
      "Una uhakika unataka kufuta request hii?"
    );

    if (!confirmDelete) {
      return;
    }

    try {
      setDeletingId(requestId);

      await deleteDoc(
        doc(db, "requests", requestId)
      );

      alert(
        "✅ Request imefutwa kwa mafanikio."
      );
    } catch (error) {
      console.error(
        "ERROR DELETING REQUEST:",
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
          .toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          });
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
  // STATUS
  // =====================================================

  const getStatus = (request) => {
    if (request.status === "Closed") {
      return {
        label: "🔴 Closed",
        color: "error",
      };
    }

    return {
      label: "🟢 Active",
      color: "success",
    };
  };

  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return (
      <>
        <Navbar />

        <Box
          sx={{
            minHeight: "70vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            background:
              "radial-gradient(circle at top,#172554,#020617 65%)",
          }}
        >
          <CircularProgress
            sx={{ color: "#60a5fa" }}
          />
        </Box>
      </>
    );
  }

  // =====================================================
  // UI
  // =====================================================

  return (
    <>
      <Navbar />

      <Box
        sx={{
          minHeight: "100vh",
          py: 4,
          px: {
            xs: 1.5,
            sm: 3,
          },

          background:
            "radial-gradient(circle at 10% 10%, rgba(37,99,235,.22), transparent 25%), radial-gradient(circle at 90% 20%, rgba(124,58,237,.18), transparent 25%), linear-gradient(135deg,#020617,#0f172a 50%,#111827)",
        }}
      >
        <Box
          sx={{
            width: "100%",
            maxWidth: "1100px",
            mx: "auto",
          }}
        >

          {/* =================================================
              HERO
          ================================================= */}

          <Paper
            elevation={0}
            sx={{
              position: "relative",
              overflow: "hidden",

              p: {
                xs: 2.5,
                sm: 4,
              },

              borderRadius: 5,

              background:
                "linear-gradient(135deg,rgba(30,64,175,.95),rgba(79,70,229,.95),rgba(124,58,237,.90))",

              border:
                "1px solid rgba(255,255,255,.15)",

              boxShadow:
                "0 25px 70px rgba(0,0,0,.35)",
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
                  "rgba(255,255,255,.08)",
                top: -100,
                right: -70,
                filter: "blur(2px)",
              }}
            />

            <Box
              sx={{
                position: "relative",
                zIndex: 1,
              }}
            >

              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  mb: 1,
                }}
              >

                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 3,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",

                    background:
                      "rgba(255,255,255,.15)",

                    border:
                      "1px solid rgba(255,255,255,.2)",

                    boxShadow:
                      "inset 0 1px 1px rgba(255,255,255,.25),0 8px 20px rgba(0,0,0,.18)",
                  }}
                >
                  <SearchIcon
                    sx={{
                      color: "#fff",
                      fontSize: 28,
                    }}
                  />
                </Box>

                <Box>

                  <Typography
                    sx={{
                      color: "#bfdbfe",
                      fontSize: 12,
                      fontWeight: 800,
                      letterSpacing: 1,
                    }}
                  >
                    KIPUJU • HOUSE SEARCH
                  </Typography>

                  <Typography
                    sx={{
                      color: "#fff",
                      fontSize: {
                        xs: 25,
                        sm: 34,
                      },
                      fontWeight: 900,
                      lineHeight: 1.15,
                    }}
                  >
                    {t("myRequests.title")}
                  </Typography>

                </Box>

              </Box>

              <Typography
                sx={{
                  mt: 2,
                  color: "#dbeafe",
                  maxWidth: 720,
                  lineHeight: 1.7,
                  fontSize: 14,
                }}
              >
                Hapa unaweza kuona mahitaji yote
                ya nyumba uliyowasilisha. Request
                yako inaweza kuonekana na property
                owners na agents wengi ambao wanaweza
                kuwa na nyumba inayokufaa.
              </Typography>

              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() =>
                  navigate("/requests/new")
                }
                sx={{
                  mt: 3,
                  px: 2.5,
                  py: 1.2,
                  borderRadius: 3,
                  textTransform: "none",
                  fontWeight: 900,

                  background:
                    "#ffffff",

                  color: "#3730a3",

                  boxShadow:
                    "0 10px 25px rgba(0,0,0,.20)",

                  "&:hover": {
                    background: "#eef2ff",
                  },
                }}
              >
                Make New Request
              </Button>

            </Box>
          </Paper>

          {/* =================================================
              SUMMARY
          ================================================= */}

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "1fr 1fr",
              },
              gap: 2,
              mt: 2.5,
            }}
          >

            {/* ACTIVE REQUESTS */}

            <Paper
              elevation={0}
              sx={{
                p: 2.2,
                borderRadius: 4,

                background:
                  "linear-gradient(135deg,rgba(15,23,42,.96),rgba(30,41,59,.92))",

                border:
                  "1px solid rgba(255,255,255,.08)",

                boxShadow:
                  "0 15px 35px rgba(0,0,0,.25)",
              }}
            >

              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                }}
              >

                <CheckCircleIcon
                  sx={{
                    color: "#4ade80",
                    fontSize: 35,
                  }}
                />

                <Box>

                  <Typography
                    sx={{
                      color: "#94a3b8",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    ACTIVE REQUESTS
                  </Typography>

                  <Typography
                    sx={{
                      color: "#fff",
                      fontSize: 25,
                      fontWeight: 900,
                    }}
                  >
                    {
                      requests.filter(
                        (r) =>
                          r.status !== "Closed"
                      ).length
                    }
                  </Typography>

                </Box>

              </Box>

            </Paper>

            {/* TOTAL */}

            <Paper
              elevation={0}
              sx={{
                p: 2.2,
                borderRadius: 4,

                background:
                  "linear-gradient(135deg,rgba(15,23,42,.96),rgba(30,41,59,.92))",

                border:
                  "1px solid rgba(255,255,255,.08)",

                boxShadow:
                  "0 15px 35px rgba(0,0,0,.25)",
              }}
            >

              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                }}
              >

                <PeopleIcon
                  sx={{
                    color: "#60a5fa",
                    fontSize: 35,
                  }}
                />

                <Box>

                  <Typography
                    sx={{
                      color: "#94a3b8",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    TOTAL REQUESTS
                  </Typography>

                  <Typography
                    sx={{
                      color: "#fff",
                      fontSize: 25,
                      fontWeight: 900,
                    }}
                  >
                    {requests.length}
                  </Typography>

                </Box>

              </Box>

            </Paper>

          </Box>

          {/* =================================================
              EMPTY
          ================================================= */}

          {requests.length === 0 ? (

            <Paper
              elevation={0}
              sx={{
                mt: 3,
                p: {
                  xs: 4,
                  sm: 7,
                },

                textAlign: "center",

                borderRadius: 5,

                background:
                  "linear-gradient(135deg,#0f172a,#1e293b)",

                border:
                  "1px solid rgba(255,255,255,.08)",

                boxShadow:
                  "0 20px 50px rgba(0,0,0,.30)",
              }}
            >

              <HomeWorkIcon
                sx={{
                  fontSize: 70,
                  color: "#64748b",
                  mb: 2,
                }}
              />

              <Typography
                variant="h6"
                fontWeight="900"
                color="#fff"
              >
                Bado hujatuma request
              </Typography>

              <Typography
                sx={{
                  mt: 1,
                  mb: 3,
                  color: "#94a3b8",
                  lineHeight: 1.7,
                }}
              >
                Eleza aina ya nyumba unayoitafuta
                na KIPUJU itawaruhusu property
                owners na agents kuona mahitaji yako.
              </Typography>

              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() =>
                  navigate("/requests/new")
                }
                sx={{
                  borderRadius: 3,
                  px: 3,
                  py: 1.3,
                  fontWeight: 900,
                  textTransform: "none",

                  background:
                    "linear-gradient(135deg,#2563eb,#7c3aed)",
                }}
              >
                Make Your First Request
              </Button>

            </Paper>

          ) : (

            <Stack spacing={3} mt={3}>

              {requests.map((request) => {

                const status =
                  getStatus(request);

                const minPrice =
                  formatPrice(
                    request.minPrice
                  );

                const maxPrice =
                  formatPrice(
                    request.maxPrice
                  );

                return (

                  <Paper
                    key={request.id}
                    elevation={0}
                    sx={{
                      position: "relative",
                      overflow: "hidden",

                      p: {
                        xs: 2,
                        sm: 3,
                      },

                      borderRadius: 5,

                      background:
                        "linear-gradient(145deg,#0f172a,#172554 55%,#1e1b4b)",

                      border:
                        "1px solid rgba(255,255,255,.09)",

                      boxShadow:
                        "0 20px 55px rgba(0,0,0,.32)",

                      transition:
                        "all .25s ease",

                      "&:hover": {
                        transform:
                          "translateY(-3px)",

                        boxShadow:
                          "0 28px 70px rgba(0,0,0,.42)",
                      },
                    }}
                  >

                    {/* GLOW */}

                    <Box
                      sx={{
                        position: "absolute",
                        width: 180,
                        height: 180,
                        borderRadius: "50%",
                        background:
                          "rgba(59,130,246,.08)",
                        top: -90,
                        right: -60,
                      }}
                    />

                    {/* =================================================
                        HEADER
                    ================================================= */}

                    <Box
                      sx={{
                        position: "relative",
                        zIndex: 1,

                        display: "flex",
                        justifyContent:
                          "space-between",

                        alignItems: {
                          xs: "flex-start",
                          sm: "center",
                        },

                        gap: 2,
                        flexWrap: "wrap",
                      }}
                    >

                      <Box>

                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1,
                          }}
                        >

                          <SearchIcon
                            sx={{
                              color: "#60a5fa",
                            }}
                          />

                          <Typography
                            sx={{
                              color: "#fff",
                              fontSize: {
                                xs: 18,
                                sm: 21,
                              },
                              fontWeight: 900,
                            }}
                          >
                            House Search Request
                          </Typography>

                        </Box>

                        <Typography
                          sx={{
                            mt: 0.6,
                            color: "#94a3b8",
                            fontSize: 12,
                          }}
                        >
                          Request yako ya kutafuta
                          nyumba
                        </Typography>

                      </Box>

                      <Chip
                        label={status.label}
                        color={status.color}
                        sx={{
                          fontWeight: 900,
                          borderRadius: 2,
                        }}
                      />

                    </Box>

                    <Divider
                      sx={{
                        my: 2.5,
                        borderColor:
                          "rgba(255,255,255,.08)",
                      }}
                    />

                    {/* =================================================
                        DETAILS
                    ================================================= */}

                    <Box
                      sx={{
                        position: "relative",
                        zIndex: 1,

                        display: "grid",

                        gridTemplateColumns: {
                          xs: "1fr",
                          sm: "1fr 1fr",
                        },

                        gap: 1.5,
                      }}
                    >

                      {/* PROPERTY */}

                      <Detail
                        icon={
                          <HomeWorkIcon />
                        }
                        color="#60a5fa"
                        label="Aina ya nyumba"
                        value={
                          request.propertyType ||
                          "Haijaainishwa"
                        }
                      />

                      {/* LOCATION */}

                      <Detail
                        icon={
                          <LocationOnIcon />
                        }
                        color="#f87171"
                        label="Eneo"
                        value={formatRequestLocation(request)}
                      />

                      {/* PRICE */}

                      <Detail
                        icon={
                          <AttachMoneyIcon />
                        }
                        color="#4ade80"
                        label="Bajeti"
                        value={
                          minPrice || maxPrice
                            ? `TZS ${
                                minPrice || "0"
                              } - ${
                                maxPrice || "0"
                              }`
                            : "Haijaainishwa"
                        }
                      />

                      {/* BEDROOMS */}

                      <Detail
                        icon={
                          <MeetingRoomIcon />
                        }
                        color="#c084fc"
                        label="Bedrooms"
                        value={getRequestRooms(request)}
                      />

                      {/* BATHROOMS */}

                      <Detail
                        icon={
                          <BathtubIcon />
                        }
                        color="#22d3ee"
                        label="Bathrooms"
                        value={
                          request.bathrooms
                            ? `${request.bathrooms} ${
                                Number(
                                  request.bathrooms
                                ) === 1
                                  ? "Bathroom"
                                  : "Bathrooms"
                              }`
                            : "Any"
                        }
                      />

                      {/* MOVE IN */}

                      <Detail
                        icon={
                          <CalendarMonthIcon />
                        }
                        color="#fb923c"
                        label="Anahitaji kuhamia"
                        value={
                          request.moveInDate ||
                          "Wakati wowote"
                        }
                      />

                    </Box>

                    {/* =================================================
                        REQUIREMENTS
                    ================================================= */}

                    <Box
                      sx={{
                        mt: 3,
                        p: 2,
                        borderRadius: 3,

                        background:
                          "rgba(255,255,255,.035)",

                        border:
                          "1px solid rgba(255,255,255,.07)",
                      }}
                    >

                      <Typography
                        sx={{
                          color: "#94a3b8",
                          fontSize: 11,
                          fontWeight: 900,
                          letterSpacing: .5,
                        }}
                      >
                        ⭐ IMPORTANT REQUIREMENTS
                      </Typography>

                      <Typography
                        sx={{
                          mt: 1.3,
                          color: "#cbd5e1",
                          fontSize: 13,
                          lineHeight: 1.7,
                        }}
                      >
                        {getRequestRequirements(request) ||
                          "Hakuna requirement maalum."}
                      </Typography>

                    </Box>

                    {/* =================================================
                        RESPONSE AREA
                    ================================================= */}

                    <Box
                      sx={{
                        mt: 2.5,
                        p: 2.2,

                        borderRadius: 3,

                        background:
                          "linear-gradient(135deg,rgba(37,99,235,.10),rgba(124,58,237,.10))",

                        border:
                          "1px solid rgba(96,165,250,.15)",
                      }}
                    >

                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                        }}
                      >

                        <PeopleIcon
                          sx={{
                            color: "#60a5fa",
                          }}
                        />

                        <Typography
                          sx={{
                            color: "#dbeafe",
                            fontWeight: 900,
                          }}
                        >
                          Owner / Agent Responses
                        </Typography>

                      </Box>

                      <Typography
                        sx={{
                          mt: .8,
                          color: "#94a3b8",
                          fontSize: 12,
                          lineHeight: 1.6,
                        }}
                      >
                        Wenye nyumba na madalali
                        wanaweza kuona request hii
                        na kukutumia nyumba inayolingana
                        na mahitaji yako.
                      </Typography>

                      <Box
                        sx={{
                          mt: 1.5,
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                        }}
                      >

                        <Chip
                          size="small"
                          label="Responses coming soon"
                          sx={{
                            background:
                              "rgba(96,165,250,.12)",
                            color: "#93c5fd",
                            border:
                              "1px solid rgba(96,165,250,.20)",
                            fontWeight: 800,
                          }}
                        />

                      </Box>

                    </Box>

                    {/* =================================================
                        FOOTER
                    ================================================= */}

                    <Box
                      sx={{
                        mt: 3,
                        pt: 2,

                        borderTop:
                          "1px solid rgba(255,255,255,.08)",

                        display: "flex",
                        justifyContent:
                          "space-between",

                        alignItems: {
                          xs: "flex-start",
                          sm: "center",
                        },

                        gap: 2,
                        flexWrap: "wrap",
                      }}
                    >

                      <Box>

                        <Typography
                          sx={{
                            color: "#64748b",
                            fontSize: 10,
                            fontWeight: 700,
                          }}
                        >
                          REQUEST SUBMITTED
                        </Typography>

                        <Typography
                          sx={{
                            mt: .3,
                            color: "#94a3b8",
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          {formatDate(
                            request.createdAt
                          )}
                        </Typography>

                      </Box>

                      <Button
                        variant="outlined"
                        startIcon={
                          <DeleteIcon />
                        }
                        disabled={
                          deletingId ===
                          request.id
                        }
                        onClick={() =>
                          handleDelete(
                            request.id
                          )
                        }
                        sx={{
                          borderRadius: 2.5,
                          textTransform: "none",
                          fontWeight: 900,

                          color: "#f87171",

                          borderColor:
                            "rgba(248,113,113,.35)",

                          "&:hover": {
                            borderColor:
                              "#f87171",

                            background:
                              "rgba(239,68,68,.08)",
                          },
                        }}
                      >
                        {deletingId === request.id
                          ? "Deleting..."
                          : "Delete Request"}
                      </Button>

                    </Box>

                  </Paper>

                );
              })}

            </Stack>

          )}

        </Box>
      </Box>
    </>
  );
}


// =====================================================
// DETAIL COMPONENT
// =====================================================

function Detail({
  icon,
  color,
  label,
  value,
}) {
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1.5,
        p: 1.8,

        borderRadius: 3,

        background:
          "rgba(255,255,255,.035)",

        border:
          "1px solid rgba(255,255,255,.06)",

        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,.04)",
      }}
    >

      <Box
        sx={{
          width: 40,
          height: 40,
          minWidth: 40,

          display: "flex",
          alignItems: "center",
          justifyContent: "center",

          borderRadius: 2.5,

          background:
            `${color}18`,

          border:
            `1px solid ${color}30`,

          color,
        }}
      >
        {icon}
      </Box>

      <Box
        sx={{
          minWidth: 0,
        }}
      >

        <Typography
          sx={{
            color: "#64748b",
            fontSize: 10,
            fontWeight: 800,
          }}
        >
          {label}
        </Typography>

        <Typography
          sx={{
            mt: .3,
            color: "#f8fafc",
            fontSize: 13,
            fontWeight: 900,
            wordBreak: "break-word",
          }}
        >
          {value}
        </Typography>

      </Box>

    </Box>
  );
}


// =====================================================
// REQUIREMENT CHIP
// =====================================================

function RequirementChip({ children }) {
  return (
    <Chip
      label={children}
      size="small"
      sx={{
        borderRadius: 2,
        fontWeight: 800,

        background:
          "rgba(59,130,246,.10)",

        color: "#93c5fd",

        border:
          "1px solid rgba(96,165,250,.18)",
      }}
    />
  );
}