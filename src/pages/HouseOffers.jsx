import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth } from "firebase/auth";

import {
  collection,
  query,
  where,
  onSnapshot,
  deleteDoc,
  doc,
} from "firebase/firestore";

import { db } from "../firebase";
import { logFirebaseError } from "../utils/firebaseError";
import Navbar from "../components/Navbar";
import { useLanguage } from "../context/LanguageContext";
import {
  formatPhoneForTel,
  formatPhoneForWhatsApp,
  isSafeTelHref,
} from "../utils/phone";
import { resolveListingContactForDisplay } from "../utils/payments/revealClient";
import { omitOwnerContactFromOffer } from "../utils/payments/listingContacts";
import { useAuth } from "../context/AuthContext";
import { formatSubscriptionPrice } from "../../functions/lib/payments/settings.js";
import { resolveLockedContactCopy } from "../utils/payments/tenantCopy";

import {
  Box,
  Typography,
  Paper,
  Stack,
  Button,
  Chip,
  CircularProgress,
  Divider,
} from "@mui/material";

import HomeIcon from "@mui/icons-material/Home";
import PersonIcon from "@mui/icons-material/Person";
import PhoneIcon from "@mui/icons-material/Phone";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import DeleteIcon from "@mui/icons-material/Delete";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";


export default function HouseOffers() {

  const auth = getAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { role } = useAuth();

  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [contactingId, setContactingId] = useState("");
  const [contactLock, setContactLock] = useState(null);


  // =====================================================
  // LOAD MY HOUSE OFFERS
  // =====================================================

  useEffect(() => {

    const user = auth.currentUser;

    if (!user) {
      setOffers([]);
      setLoading(false);
      return;
    }

    const q = query(
      collection(
        db,
        "requestResponses"
      ),
      where(
        "tenantId",
        "==",
        user.uid
      )
    );

    const unsubscribe = onSnapshot(
      q,

      (snapshot) => {

        const data =
          snapshot.docs.map(
            (responseDoc) => omitOwnerContactFromOffer({
              id: responseDoc.id,
              ...responseDoc.data(),
            })
          );


        // =================================================
        // NEWEST FIRST
        // =================================================

        data.sort((a, b) => {

          const dateA =
            a.createdAt?.toDate
              ? a.createdAt.toDate()
              : new Date(0);

          const dateB =
            b.createdAt?.toDate
              ? b.createdAt.toDate()
              : new Date(0);

          return dateB - dateA;

        });


        setOffers(data);
        setLoading(false);

      },

      (error) => {
        logFirebaseError("HouseOffers.load", error);
        setLoading(false);
      }
    );


    return () =>
      unsubscribe();

  }, []);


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


  // =====================================================
  // FORMAT TIME
  // =====================================================

  const formatTime = (timestamp) => {

    if (!timestamp) {
      return "";
    }

    try {

      if (timestamp.toDate) {

        return timestamp
          .toDate()
          .toLocaleTimeString(
            "en-GB",
            {
              hour: "2-digit",
              minute: "2-digit",
            }
          );

      }

      return "";

    } catch {

      return "";

    }

  };


  const openRevealedContact = async (offer, channel) => {
    if (!offer?.houseId) {
      alert(t("pay.contactMissing"));
      return;
    }

    setContactingId(`${offer.id}:${channel}`);
    setContactLock(null);

    const result = await resolveListingContactForDisplay({
      houseId: offer.houseId,
      viewerRole: role,
      isListingOwner: false,
    });
    setContactingId("");

    if (!result.ok) {
      alert(result.error || t("pay.unavailable"));
      return;
    }

    if (result.data?.locked) {
      setContactLock({ offerId: offer.id, ...result.data });
      return;
    }

    const phone = result.data?.phone || "";
    const whatsapp = result.data?.whatsapp || phone;

    if (channel === "call") {
      if (!isSafeTelHref(phone)) {
        alert(t("details.phoneUnavailable"));
        return;
      }
      window.location.href = `tel:${formatPhoneForTel(phone)}`;
      return;
    }

    const whatsappNumber = formatPhoneForWhatsApp(whatsapp);
    if (!whatsappNumber) {
      alert(t("details.whatsappUnavailable"));
      return;
    }
    window.open(`https://wa.me/${whatsappNumber}`, "_blank");
  };

  const callOwner = (offer) => {
    openRevealedContact(offer, "call");
  };

  const whatsappOwner = (offer) => {
    openRevealedContact(offer, "whatsapp");
  };


  // =====================================================
  // DELETE OFFER
  // =====================================================

  const deleteOffer =
    async (offerId) => {

      const confirmDelete =
        window.confirm(
          "Una uhakika unataka kuondoa offer hii?"
        );


      if (!confirmDelete) {
        return;
      }


      try {

        setDeletingId(
          offerId
        );


        await deleteDoc(
          doc(
            db,
            "requestResponses",
            offerId
          )
        );


      } catch (error) {
        logFirebaseError("HouseOffers.delete", error);

        alert(
          "❌ Imeshindikana kuondoa offer."
        );

      } finally {

        setDeletingId(null);

      }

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

          justifyContent:
            "center",

          alignItems:
            "center",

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
      </>

    );
  }

  // =====================================================

  return (

    <>
    <Navbar />
    <Box
      sx={{
        minHeight: "100vh",

        px: {
          xs: 1.2,
          sm: 2.5,
          md: 3,
        },

        py: {
          xs: 2,
          sm: 3,
        },

        background:
          "radial-gradient(circle at 10% 5%, rgba(37,99,235,.20), transparent 25%), radial-gradient(circle at 90% 15%, rgba(124,58,237,.18), transparent 28%), linear-gradient(135deg,#020617,#0f172a 50%,#111827)",

        color: "#fff",
      }}
    >

      <Box
        sx={{
          maxWidth: 1100,
          mx: "auto",
        }}
      >

        {/* =================================================
            HEADER
        ================================================= */}

        <Paper
          elevation={0}

          sx={{
            p: {
              xs: 2.3,
              sm: 3.5,
              md: 4,
            },

            mb: 3,

            borderRadius: {
              xs: 4,
              sm: 5,
            },

            color: "#fff",

            position: "relative",

            overflow: "hidden",

            background:
              "linear-gradient(135deg,rgba(30,64,175,.95),rgba(79,70,229,.92),rgba(124,58,237,.88))",

            border:
              "1px solid rgba(255,255,255,.15)",

            boxShadow:
              "0 30px 75px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.18)",
          }}
        >

          {/* GLOW */}

          <Box
            sx={{
              position: "absolute",

              width: {
                xs: 180,
                sm: 260,
              },

              height: {
                xs: 180,
                sm: 260,
              },

              borderRadius: "50%",

              background:
                "rgba(96,165,250,.22)",

              filter:
                "blur(55px)",

              right: {
                xs: -90,
                sm: -80,
              },

              top: {
                xs: -70,
                sm: -100,
              },
            }}
          />


          <Box
            sx={{
              position: "relative",
              zIndex: 2,
            }}
          >

            {/* HEADER TITLE */}

            <Box
              sx={{
                display: "flex",

                alignItems:
                  "center",

                gap: 1.5,
              }}
            >

              <Box
                sx={{
                  width: {
                    xs: 50,
                    sm: 58,
                  },

                  height: {
                    xs: 50,
                    sm: 58,
                  },

                  borderRadius: 3,

                  display: "flex",

                  alignItems:
                    "center",

                  justifyContent:
                    "center",

                  background:
                    "rgba(255,255,255,.12)",

                  border:
                    "1px solid rgba(255,255,255,.18)",

                  boxShadow:
                    "0 12px 25px rgba(0,0,0,.20)",

                  flexShrink: 0,
                }}
              >

                <LocalOfferIcon
                  sx={{
                    fontSize: {
                      xs: 28,
                      sm: 32,
                    },

                    color: "#fde68a",
                  }}
                />

              </Box>


              <Box>

                <Typography
                  sx={{
                    fontSize: {
                      xs: 25,
                      sm: 34,
                    },

                    fontWeight: 900,

                    lineHeight: 1.1,
                  }}
                >
                  {t("offers.title")}
                </Typography>


                <Typography
                  sx={{
                    mt: .6,

                    color: "#dbeafe",

                    fontSize: {
                      xs: 12,
                      sm: 13,
                    },

                    fontWeight: 600,
                  }}
                >
                  {t("offers.subtitle")}
                  na agents
                </Typography>

              </Box>

            </Box>


            {/* DESCRIPTION */}

            <Typography
              sx={{
                mt: 2,

                maxWidth: 760,

                color: "#dbeafe",

                lineHeight: 1.8,

                fontSize: 14,
              }}
            >
              Hapa utaona owners na agents
              ambao wameona request yako na
              wanaamini wana nyumba inayoweza
              kukidhi mahitaji yako.
            </Typography>


            {/* OFFER COUNT */}

            <Box
              sx={{
                mt: 2.5,

                display: "inline-flex",

                alignItems:
                  "center",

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
                {offers.length}{" "}
                {offers.length === 1
                  ? "Offer"
                  : "Offers"}{" "}
                zimepatikana
              </Typography>

            </Box>

          </Box>

        </Paper>


        {/* =================================================
            EMPTY
        ================================================= */}

        {offers.length === 0 ? (

          <Paper
            elevation={0}

            sx={{
              p: {
                xs: 4,
                sm: 7,
              },

              textAlign: "center",

              borderRadius: {
                xs: 4,
                sm: 5,
              },

              background:
                "linear-gradient(145deg,rgba(15,23,42,.96),rgba(30,41,59,.92))",

              border:
                "1px solid rgba(148,163,184,.14)",

              boxShadow:
                "0 25px 60px rgba(0,0,0,.35)",
            }}
          >

            <LocalOfferIcon
              sx={{
                fontSize: 70,

                color: "#475569",

                mb: 2,
              }}
            />


            <Typography
              variant="h6"
              fontWeight="900"
              color="#f8fafc"
            >
              {t("offers.empty")}
            </Typography>


            <Typography
              sx={{
                mt: 1,

                color: "#94a3b8",

                maxWidth: 550,

                mx: "auto",

                lineHeight: 1.7,
              }}
            >
              Kwa sasa hakuna owner au agent
              aliyekutumia offer. Endelea kusubiri
              au tuma request mpya yenye mahitaji
              yako.
            </Typography>

          </Paper>

        ) : (

          <Stack
            spacing={{
              xs: 2,
              sm: 2.5,
            }}
          >

            {offers.map((offer) => (

              <Paper
                key={offer.id}

                elevation={0}

                sx={{
                  p: {
                    xs: 1.7,
                    sm: 2.5,
                    md: 3,
                  },

                  borderRadius: {
                    xs: 4,
                    sm: 5,
                  },

                  background:
                    "linear-gradient(145deg,rgba(15,23,42,.97),rgba(30,41,59,.94))",

                  border:
                    "1px solid rgba(148,163,184,.15)",

                  boxShadow:
                    "0 25px 60px rgba(0,0,0,.32), inset 0 1px 0 rgba(255,255,255,.05)",

                  transition:
                    "all .25s ease",

                  "&:hover": {
                    transform:
                      {
                        xs: "none",
                        sm: "translateY(-4px)",
                      },

                    boxShadow:
                      "0 35px 80px rgba(0,0,0,.42)",
                  },
                }}
              >

                {/* =================================================
                    OFFER HEADER
                ================================================= */}

                <Box
                  sx={{
                    display: "flex",

                    justifyContent:
                      "space-between",

                    alignItems: {
                      xs: "flex-start",
                      sm: "center",
                    },

                    gap: 1.5,

                    flexWrap: "wrap",
                  }}
                >

                  <Box
                    sx={{
                      display: "flex",

                      alignItems:
                        "center",

                      gap: 1.3,

                      minWidth: 0,

                      flex: 1,
                    }}
                  >

                    {/* HOUSE ICON */}

                    <Box
                      sx={{
                        width: {
                          xs: 46,
                          sm: 52,
                        },

                        height: {
                          xs: 46,
                          sm: 52,
                        },

                        borderRadius: 3,

                        display: "flex",

                        alignItems:
                          "center",

                        justifyContent:
                          "center",

                        background:
                          "linear-gradient(145deg,#2563eb,#4f46e5)",

                        boxShadow:
                          "0 10px 25px rgba(37,99,235,.25)",

                        flexShrink: 0,
                      }}
                    >

                      <HomeIcon
                        sx={{
                          color: "#fff",

                          fontSize: {
                            xs: 23,
                            sm: 25,
                          },
                        }}
                      />

                    </Box>


                    {/* OFFER TITLE */}

                    <Box
                      sx={{
                        minWidth: 0,
                      }}
                    >

                      <Typography
                        sx={{
                          fontWeight: 900,

                          color: "#f8fafc",

                          fontSize: {
                            xs: 15,
                            sm: 17,
                          },

                          lineHeight: 1.3,
                        }}
                      >
                        🏠 Owner Amekujibu
                        Request Yako
                      </Typography>


                      <Typography
                        sx={{
                          mt: .5,

                          color: "#94a3b8",

                          fontSize: 12,

                          lineHeight: 1.6,
                        }}
                      >
                        {offer.ownerName ||
                          "Property Owner"}{" "}
                        ana nyumba inayoweza
                        kukidhi mahitaji yako.
                      </Typography>

                    </Box>

                  </Box>


                  {/* STATUS */}

                  <Chip
                    label={
                      offer.status === "New"
                        ? "🟢 NEW"
                        : offer.status ||
                          "NEW"
                    }

                    size="small"

                    sx={{
                      color: "#86efac",

                      background:
                        "rgba(34,197,94,.10)",

                      border:
                        "1px solid rgba(74,222,128,.22)",

                      fontWeight: 900,

                      flexShrink: 0,
                    }}
                  />

                </Box>


                <Divider
                  sx={{
                    my: 2.5,

                    borderColor:
                      "rgba(148,163,184,.12)",
                  }}
                />


                {/* =================================================
                    OWNER INFORMATION
                ================================================= */}

                <Box
                  sx={{
                    p: {
                      xs: 1.8,
                      sm: 2.2,
                    },

                    borderRadius: 4,

                    background:
                      "linear-gradient(135deg,rgba(30,64,175,.20),rgba(79,70,229,.13))",

                    border:
                      "1px solid rgba(96,165,250,.16)",
                  }}
                >

                  {/* SECTION TITLE */}

                  <Box
                    sx={{
                      display: "flex",

                      alignItems:
                        "center",

                      gap: 1,

                      mb: 1.5,
                    }}
                  >

                    <PersonIcon
                      sx={{
                        color: "#60a5fa",
                      }}
                    />

                    <Typography
                      sx={{
                        fontWeight: 900,

                        color: "#f8fafc",

                        fontSize: {
                          xs: 14,
                          sm: 15,
                        },
                      }}
                    >
                      Property Owner / Agent
                    </Typography>

                  </Box>


                  {/* OWNER NAME */}

                  <Typography
                    sx={{
                      color: "#f8fafc",

                      fontSize: 14,

                      lineHeight: 1.6,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        fontWeight: 900,
                        color: "#bfdbfe",
                      }}
                    >
                      Jina:
                    </Box>{" "}
                    {offer.ownerName ||
                      "Property Owner"}
                  </Typography>


                  {/* MATCHING HOUSE */}

                  {offer.houseTitle && (

                    <Box
                      sx={{
                        mt: 1.5,

                        p: 1.5,

                        borderRadius: 2.5,

                        background:
                          "rgba(2,6,23,.30)",

                        border:
                          "1px solid rgba(147,197,253,.12)",
                      }}
                    >

                      <Typography
                        sx={{
                          fontSize: 10,

                          color: "#64748b",

                          fontWeight: 900,

                          letterSpacing:
                            ".06em",
                        }}
                      >
                        MATCHING HOUSE
                      </Typography>


                      <Typography
                        sx={{
                          mt: .5,

                          color: "#f8fafc",

                          fontSize: {
                            xs: 14,
                            sm: 15,
                          },

                          fontWeight: 900,

                          lineHeight: 1.5,
                        }}
                      >
                        🏠 {offer.houseTitle}
                      </Typography>

                    </Box>

                  )}


                  {contactLock?.offerId === offer.id ? (
                    <Typography
                      sx={{
                        mt: 1.2,
                        color: "#fde68a",
                        fontSize: 13,
                        lineHeight: 1.6,
                      }}
                    >
                      🔒 {t("pay.lockedTitle")}{" "}
                      {t(resolveLockedContactCopy({ expiresAt: contactLock.expiresAt }))}{" "}
                      {t("pay.pricePeriod", {
                        currency: formatSubscriptionPrice(contactLock).currency,
                        price: formatSubscriptionPrice(contactLock).price.toLocaleString("en-US"),
                        days: formatSubscriptionPrice(contactLock).periodDays,
                      })}
                      .{" "}
                      {contactLock.acceptingPayments
                        ? t("pay.subscribe")
                        : t("pay.unavailable")}
                    </Typography>
                  ) : null}

                </Box>


                {/* =================================================
                    MESSAGE
                ================================================= */}

                <Box
                  sx={{
                    mt: 2.5,

                    p: {
                      xs: 1.8,
                      sm: 2.3,
                    },

                    borderRadius: 4,

                    background:
                      "rgba(2,6,23,.50)",

                    border:
                      "1px solid rgba(148,163,184,.12)",
                  }}
                >

                  <Typography
                    sx={{
                      fontSize: 11,

                      color: "#93c5fd",

                      fontWeight: 900,

                      letterSpacing:
                        ".05em",
                    }}
                  >
                    💬 MESSAGE FROM OWNER
                  </Typography>


                  <Typography
                    sx={{
                      mt: 1,

                      color: "#e2e8f0",

                      lineHeight: 1.8,

                      fontSize: 14,

                      whiteSpace:
                        "pre-wrap",

                      wordBreak:
                        "break-word",
                    }}
                  >
                    {offer.message ||
                      "Mwenye nyumba ana nyumba inayoweza kukidhi mahitaji yako."}
                  </Typography>

                </Box>


                {/* =================================================
                    DATE
                ================================================= */}

                {offer.createdAt && (

                  <Box
                    sx={{
                      mt: 2,

                      display: "flex",

                      alignItems:
                        "center",

                      gap: .7,
                    }}
                  >

                    <AccessTimeIcon
                      sx={{
                        fontSize: 16,

                        color: "#64748b",
                      }}
                    />

                    <Typography
                      sx={{
                        color: "#64748b",

                        fontSize: 11,
                      }}
                    >
                      {formatDate(
                        offer.createdAt
                      )}{" "}
                      •{" "}
                      {formatTime(
                        offer.createdAt
                      )}
                    </Typography>

                  </Box>

                )}


                {/* =================================================
                    ACTIONS
                ================================================= */}

                <Box
                  sx={{
                    mt: 2.5,

                    display: "grid",

                    gridTemplateColumns: {
                      xs: "1fr 1fr",
                      sm: "repeat(3, auto)",
                      md: "repeat(6, auto)",
                    },

                    gap: 1.1,

                    justifyContent:
                      "flex-end",
                  }}
                >

                  {/* VIEW HOUSE */}

                  <Button
                    variant="contained"

                    startIcon={
                      <HomeIcon />
                    }

                    onClick={() =>
                      navigate(
                        `/house/${offer.houseId}`
                      )
                    }

                    disabled={
                      !offer.houseId
                    }

                    sx={{
                      gridColumn: {
                        xs: "1 / -1",
                        sm: "auto",
                      },

                      minHeight: 44,

                      borderRadius: 2.5,

                      textTransform:
                        "none",

                      fontWeight: 900,

                      px: {
                        xs: 1.5,
                        sm: 2,
                      },

                      background:
                        "linear-gradient(135deg,#2563eb,#4f46e5)",

                      boxShadow:
                        "0 8px 20px rgba(37,99,235,.20)",

                      "&:hover": {
                        background:
                          "linear-gradient(135deg,#1d4ed8,#4338ca)",

                        transform:
                          "translateY(-1px)",
                      },
                    }}
                  >
                    View House
                  </Button>


                  {/* CALL */}

                  <Button
                    variant="outlined"

                    startIcon={
                      <PhoneIcon />
                    }

                    onClick={() =>
                      callOwner(offer)
                    }

                    disabled={
                      contactingId === `${offer.id}:call`
                    }

                    sx={{
                      minHeight: 44,

                      borderRadius: 2.5,

                      textTransform:
                        "none",

                      fontWeight: 900,

                      color: "#86efac",

                      borderColor:
                        "rgba(34,197,94,.30)",

                      background:
                        "rgba(34,197,94,.06)",

                      "&:hover": {
                        borderColor:
                          "#22c55e",

                        background:
                          "rgba(34,197,94,.12)",
                      },
                    }}
                  >
                    Call
                  </Button>


                  {/* WHATSAPP */}

                  <Button
                    variant="outlined"

                    startIcon={
                      <WhatsAppIcon />
                    }

                    onClick={() =>
                      whatsappOwner(offer)
                    }

                    disabled={
                      contactingId === `${offer.id}:whatsapp`
                    }

                    sx={{
                      minHeight: 44,

                      borderRadius: 2.5,

                      textTransform:
                        "none",

                      fontWeight: 900,

                      color: "#4ade80",

                      borderColor:
                        "rgba(74,222,128,.30)",

                      background:
                        "rgba(22,163,74,.06)",

                      "&:hover": {
                        borderColor:
                          "#16a34a",

                        background:
                          "rgba(22,163,74,.12)",
                      },
                    }}
                  >
                    WhatsApp
                  </Button>


                  {/* DELETE */}

                  <Button
                    variant="outlined"

                    startIcon={
                      <DeleteIcon />
                    }

                    disabled={
                      deletingId ===
                      offer.id
                    }

                    onClick={() =>
                      deleteOffer(
                        offer.id
                      )
                    }

                    sx={{
                      minHeight: 44,

                      borderRadius: 2.5,

                      textTransform:
                        "none",

                      fontWeight: 900,

                      color: "#f87171",

                      borderColor:
                        "rgba(248,113,113,.25)",

                      background:
                        "rgba(127,29,29,.05)",

                      "&:hover": {
                        borderColor:
                          "#ef4444",

                        background:
                          "rgba(127,29,29,.15)",
                      },
                    }}
                  >
                    {deletingId ===
                    offer.id
                      ? "Deleting..."
                      : "Remove"}
                  </Button>

                </Box>

              </Paper>

            ))}

          </Stack>

        )}

      </Box>

    </Box>
    </>

  );

}