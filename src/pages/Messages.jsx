import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { db } from "../firebase";
import {
  logFirebaseError,
} from "../utils/firebaseError";
import {
  getConversationCounterpartyId,
  shouldShowConversationInList,
  CONVERSATION_LIST_PAGE_SIZE,
} from "../utils/conversationId";
import { visibleConversationsForUser } from "../utils/chatGuards";
import { conversationOtherPartyName } from "../utils/conversationLabel";
import { commitChunkedDocUpdates } from "../utils/chatBatches";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useUnreadMessageCount } from "../hooks/useUnreadMessageCount";

import {
  collection,
  onSnapshot,
  query,
  orderBy,
  where,
  doc,
  arrayUnion,
  getDocs,
  writeBatch,
  serverTimestamp,
  limit,
} from "firebase/firestore";

function Messages() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { unreadCount, unreadByConversation } = useUnreadMessageCount(user);

  const [conversations, setConversations] = useState([]);
  const [conversationsOwnerUid, setConversationsOwnerUid] = useState(null);
  const [listLimit, setListLimit] = useState(CONVERSATION_LIST_PAGE_SIZE);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [openMenu, setOpenMenu] = useState(null);

  useEffect(() => {
    setListLimit(CONVERSATION_LIST_PAGE_SIZE);
  }, [user?.uid]);

  // =====================================================
  // LOAD CONVERSATIONS (participant-scoped queries)
  // =====================================================

  useEffect(() => {
    setConversations([]);
    setConversationsOwnerUid(null);
    setOpenMenu(null);
    setHasMoreConversations(false);

    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);

    const ownerMap = new Map();
    const tenantMap = new Map();
    const agentMap = new Map();
    const inboxUid = user.uid;
    let ownerHitLimit = false;
    let tenantHitLimit = false;
    let agentHitLimit = false;

    const publishConversations = () => {
      const conversationMap = new Map([
        ...ownerMap.entries(),
        ...tenantMap.entries(),
        ...agentMap.entries(),
      ]);

      const chats = Array.from(conversationMap.values());

      chats.sort((a, b) => {
        const dateA = a.lastMessageTime?.toDate
          ? a.lastMessageTime.toDate()
          : new Date(0);

        const dateB = b.lastMessageTime?.toDate
          ? b.lastMessageTime.toDate()
          : new Date(0);

        return dateB - dateA;
      });

      setConversations(chats);
      setConversationsOwnerUid(inboxUid);
      setHasMoreConversations(ownerHitLimit || tenantHitLimit || agentHitLimit);
      setLoading(false);
    };

    const mergeSnapshot = (snapshot, role) => {
      if (role === "owner") {
        ownerHitLimit = snapshot.size >= listLimit;
      } else if (role === "agent") {
        agentHitLimit = snapshot.size >= listLimit;
      } else {
        tenantHitLimit = snapshot.size >= listLimit;
      }
      const targetMap =
        role === "owner" ? ownerMap : role === "agent" ? agentMap : tenantMap;

      targetMap.clear();

      snapshot.forEach((conversationDoc) => {
        const data = conversationDoc.data();

        if (
          !shouldShowConversationInList(
            data,
            user.uid
          )
        ) {
          return;
        }

        const counterpartyId = getConversationCounterpartyId(data);

        targetMap.set(conversationDoc.id, {
          id: conversationDoc.id,
          ...data,
          lastMessageTime: data.lastMessageTime,
          otherPerson: conversationOtherPartyName({
            conversation: data,
            viewerUid: user.uid,
            t,
          }),
          counterpartyId,
        });
      });

      publishConversations();
    };

    const ownerQuery = query(
      collection(db, "conversations"),
      where("ownerId", "==", user.uid),
      orderBy("lastMessageTime", "desc"),
      limit(listLimit)
    );

    const tenantQuery = query(
      collection(db, "conversations"),
      where("tenantId", "==", user.uid),
      orderBy("lastMessageTime", "desc"),
      limit(listLimit)
    );

    const agentQuery = query(
      collection(db, "conversations"),
      where("agentId", "==", user.uid),
      orderBy("lastMessageTime", "desc"),
      limit(listLimit)
    );

    const unsubscribeOwner = onSnapshot(
      ownerQuery,
      (snapshot) => {
        mergeSnapshot(snapshot, "owner");
      },
      (error) => {
        logFirebaseError("Messages.ownerConversations", error);
        setLoading(false);
      }
    );

    const unsubscribeTenant = onSnapshot(
      tenantQuery,
      (snapshot) => {
        mergeSnapshot(snapshot, "tenant");
      },
      (error) => {
        logFirebaseError("Messages.tenantConversations", error);
        setLoading(false);
      }
    );

    const unsubscribeAgent = onSnapshot(
      agentQuery,
      (snapshot) => {
        mergeSnapshot(snapshot, "agent");
      },
      (error) => {
        logFirebaseError("Messages.agentConversations", error);
        setLoading(false);
      }
    );

    return () => {
      unsubscribeOwner();
      unsubscribeTenant();
      unsubscribeAgent();
    };
  }, [user, listLimit]);

  // =====================================================
  // DELETE CHAT - FOR ME
  // =====================================================

  const deleteChat = async (chat) => {
    if (!user) return;

    setOpenMenu(null);

    const confirmed = window.confirm(
      t("messages.deleteConfirm", { name: chat.otherPerson })
    );

    if (!confirmed) return;

    try {
      // =================================================
      // CONVERSATION
      // =================================================

      const conversationRef = doc(
        db,
        "conversations",
        chat.id
      );

      // =================================================
      // GET ALL MESSAGES
      // =================================================

      const messagesRef = collection(
        db,
        "conversations",
        chat.id,
        "messages"
      );

      const messagesSnapshot =
        await getDocs(messagesRef);

      const messageUpdates = [];

      messagesSnapshot.forEach((messageDoc) => {
        const messageData = messageDoc.data();
        const updateData = {
          deletedFor: arrayUnion(user.uid),
        };

        if (messageData.receiverId === user.uid) {
          updateData.read = true;
        }

        messageUpdates.push({
          ref: messageDoc.ref,
          data: updateData,
        });
      });

      await commitChunkedDocUpdates({
        writeBatch,
        db,
        updates: messageUpdates,
      });

      const hideBatch = writeBatch(db);
      hideBatch.update(conversationRef, {
        deletedFor: arrayUnion(user.uid),
        [`deletedAt.${user.uid}`]: serverTimestamp(),
        typingBy: "",
      });
      await hideBatch.commit();

    } catch (error) {
      logFirebaseError("Messages.deleteChat", error);

      alert(
        t("messages.deleteFail")
      );
    }
  };

  // =====================================================
  // FORMAT TIME
  // =====================================================

  const formatTime = (timestamp) => {
    if (!timestamp?.toDate) {
      return "";
    }

    return timestamp
      .toDate()
      .toLocaleTimeString(
        [],
        {
          hour: "2-digit",
          minute: "2-digit",
        }
      );
  };

  // =====================================================
  // SEARCH
  // =====================================================

  const filteredConversations =
    visibleConversationsForUser(
      conversations,
      conversationsOwnerUid,
      user?.uid
    ).filter(
      (chat) => {
        const searchText =
          search
            .trim()
            .toLowerCase();

        if (!searchText) {
          return true;
        }

        const house =
          chat.houseTitle || "";

        const person =
          chat.otherPerson || "";

        const message =
          chat.lastMessage || "";

        return (
          house
            .toLowerCase()
            .includes(searchText) ||
          person
            .toLowerCase()
            .includes(searchText) ||
          message
            .toLowerCase()
            .includes(searchText)
        );
      }
    );

  // =====================================================
  // TOTAL UNREAD
  // =====================================================

  const totalUnread = unreadCount;

  // =====================================================
  // UI
  // =====================================================

  return (
    <>
      {/* =================================================
          PAGE STYLE
      ================================================= */}

      <style>
        {`

          /* ==============================================
             PAGE
          ============================================== */

          .kipuju-msg-page {
            min-height: 100vh;
            padding: 24px 18px 60px;

            background:
              radial-gradient(
                circle at 10% 0%,
                rgba(59, 130, 246, 0.35),
                transparent 30%
              ),

              radial-gradient(
                circle at 90% 20%,
                rgba(124, 58, 237, 0.25),
                transparent 30%
              ),

              linear-gradient(
                135deg,
                #0f172a 0%,
                #172554 50%,
                #1e3a8a 100%
              );
          }

          .kipuju-msg-page *,
          .kipuju-msg-page *::before,
          .kipuju-msg-page *::after {
            box-sizing: border-box;
          }


          /* ==============================================
             CONTAINER
          ============================================== */

          .kipuju-msg-container {
            width: 100%;
            max-width: 1050px;
            margin: 0 auto;
          }


          /* ==============================================
             MAIN PANEL
          ============================================== */

          .kipuju-msg-panel {
            margin-top: 22px;
            overflow: hidden;

            border-radius: 24px;

            background:
              rgba(248, 250, 252, 0.97);

            border:
              1px solid
              rgba(255,255,255,0.18);

            box-shadow:
              0 25px 70px
              rgba(0,0,0,0.30);
          }


          /* ==============================================
             HEADER
          ============================================== */

          .kipuju-msg-header {
            padding: 28px;

            background:
              linear-gradient(
                135deg,
                #eff6ff,
                #eef2ff
              );

            border-bottom:
              1px solid
              #dbeafe;
          }


          .kipuju-msg-title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;

            gap: 20px;
          }


          .kipuju-msg-title {
            margin: 0;

            color:
              #0f172a;

            font-size:
              30px;

            font-weight:
              800;

            letter-spacing:
              -0.7px;
          }


          .kipuju-msg-subtitle {
            margin:
              7px 0 0;

            color:
              #64748b;

            font-size:
              14px;
          }


          /* ==============================================
             TOTAL UNREAD
          ============================================== */

          .kipuju-msg-unread-total {
            display:
              inline-flex;

            align-items:
              center;

            gap:
              8px;

            padding:
              9px 14px;

            border-radius:
              999px;

            background:
              #dbeafe;

            color:
              #1d4ed8;

            font-size:
              13px;

            font-weight:
              800;

            white-space:
              nowrap;
          }


          .kipuju-msg-unread-dot {
            width:
              8px;

            height:
              8px;

            border-radius:
              50%;

            background:
              #2563eb;

            box-shadow:
              0 0 0 4px
              rgba(37,99,235,0.12);
          }


          /* ==============================================
             SEARCH
          ============================================== */

          .kipuju-msg-search-wrapper {
            position:
              relative;

            margin-top:
              22px;
          }


          .kipuju-msg-search-icon {
            position:
              absolute;

            left:
              16px;

            top:
              50%;

            transform:
              translateY(-50%);

            font-size:
              17px;

            color:
              #64748b;

            pointer-events:
              none;
          }


          .kipuju-msg-search-input {
            width:
              100%;

            height:
              50px;

            padding:
              0 48px;

            border:
              1px solid
              #cbd5e1;

            border-radius:
              15px;

            outline:
              none;

            background:
              #ffffff;

            color:
              #0f172a;

            font-size:
              14px;

            transition:
              all 0.2s ease;
          }


          .kipuju-msg-search-input::placeholder {
            color:
              #94a3b8;
          }


          .kipuju-msg-search-input:focus {
            border-color:
              #3b82f6;

            box-shadow:
              0 0 0 4px
              rgba(59,130,246,0.12);
          }


          .kipuju-msg-clear-search {
            position:
              absolute;

            right:
              12px;

            top:
              50%;

            transform:
              translateY(-50%);

            width:
              27px;

            height:
              27px;

            border:
              none;

            border-radius:
              50%;

            background:
              #e2e8f0;

            color:
              #475569;

            cursor:
              pointer;

            font-size:
              12px;

            font-weight:
              bold;
          }


          .kipuju-msg-clear-search:hover {
            background:
              #cbd5e1;
          }


          /* ==============================================
             CONVERSATION LIST
          ============================================== */

          .kipuju-msg-list {
            padding:
              14px;

            background:
              #f1f5f9;
          }


          /* ==============================================
             CONVERSATION CARD
          ============================================== */

          .kipuju-msg-card {
            position:
              relative;

            display:
              flex;

            align-items:
              center;

            gap:
              15px;

            width:
              100%;

            min-height:
              86px;

            margin-bottom:
              10px;

            padding:
              15px 16px;

            border-radius:
              18px;

            background:
              #ffffff;

            border:
              1px solid
              #e2e8f0;

            box-shadow:
              0 5px 16px
              rgba(15,23,42,0.05);

            transition:
              transform 0.18s ease,
              box-shadow 0.18s ease,
              border-color 0.18s ease;
          }


          .kipuju-msg-card:last-child {
            margin-bottom:
              0;
          }


          .kipuju-msg-card:hover {
            transform:
              translateY(-2px);

            border-color:
              #bfdbfe;

            box-shadow:
              0 12px 28px
              rgba(15,23,42,0.10);
          }


          .kipuju-msg-card.unread {
            border-color:
              #f87171;

            background:
              linear-gradient(
                90deg,
                #fef2f2,
                #ffffff
              );

            box-shadow:
              0 10px 24px
              rgba(239, 68, 68, 0.12);
          }


          /* ==============================================
             CHAT LINK
          ============================================== */

          .kipuju-msg-link {
            display:
              flex;

            align-items:
              center;

            gap:
              15px;

            flex:
              1;

            min-width:
              0;

            text-decoration:
              none;

            color:
              inherit;
          }


          /* ==============================================
             AVATAR
          ============================================== */

          .kipuju-msg-avatar {
            width:
              54px;

            height:
              54px;

            min-width:
              54px;

            border-radius:
              50%;

            display:
              flex;

            align-items:
              center;

            justify-content:
              center;

            color:
              #ffffff;

            font-size:
              19px;

            font-weight:
              800;

            background:
              linear-gradient(
                135deg,
                #2563eb,
                #7c3aed
              );

            box-shadow:
              0 7px 18px
              rgba(37,99,235,0.25);
          }


          /* ==============================================
             MAIN TEXT
          ============================================== */

          .kipuju-msg-main {
            flex:
              1;

            min-width:
              0;
          }


          .kipuju-msg-person {
            margin-bottom:
              3px;

            color:
              #2563eb;

            font-size:
              13px;

            font-weight:
              800;
          }


          .kipuju-msg-house {
            color:
              #0f172a;

            font-size:
              15px;

            font-weight:
              800;

            white-space:
              nowrap;

            overflow:
              hidden;

            text-overflow:
              ellipsis;
          }


          .kipuju-msg-last {
            margin-top:
              5px;

            color:
              #64748b;

            font-size:
              13px;

            white-space:
              nowrap;

            overflow:
              hidden;

            text-overflow:
              ellipsis;
          }


          .kipuju-msg-last.unread-text {
            color:
              #334155;

            font-weight:
              700;
          }

          .kipuju-msg-person.unread-name {
            font-weight:
              800;

            color:
              #0f172a;
          }


          /* ==============================================
             RIGHT SIDE
          ============================================== */

          .kipuju-msg-right {
            display:
              flex;

            flex-direction:
              column;

            align-items:
              flex-end;

            justify-content:
              center;

            gap:
              7px;

            min-width:
              75px;
          }


          .kipuju-msg-time {
            color:
              #94a3b8;

            font-size:
              11px;

            white-space:
              nowrap;
          }


          /* ==============================================
             UNREAD BADGE
          ============================================== */

          .kipuju-msg-badge {
            min-width:
              24px;

            height:
              24px;

            padding:
              0 7px;

            display:
              inline-flex;

            align-items:
              center;

            justify-content:
              center;

            border-radius:
              999px;

            background:
              #ef4444;

            color:
              #ffffff;

            font-size:
              11px;

            font-weight:
              800;

            box-shadow:
              0 4px 10px
              rgba(37,99,235,0.25);
          }


          /* ==============================================
             THREE DOT MENU
          ============================================== */

          .kipuju-msg-menu-button {
            width:
              32px;

            height:
              32px;

            padding:
              0;

            border:
              none;

            border-radius:
              10px;

            background:
              transparent;

            color:
              #94a3b8;

            cursor:
              pointer;

            font-size:
              20px;

            line-height:
              1;

            display:
              flex;

            align-items:
              center;

            justify-content:
              center;
          }


          .kipuju-msg-menu-button:hover {
            background:
              #e2e8f0;

            color:
              #334155;
          }


          /* ==============================================
             MENU
          ============================================== */

          .kipuju-msg-menu {
            position:
              absolute;

            top:
              62px;

            right:
              14px;

            z-index:
              1000;

            width:
              175px;

            padding:
              6px;

            border-radius:
              13px;

            background:
              #ffffff;

            border:
              1px solid
              #e2e8f0;

            box-shadow:
              0 18px 40px
              rgba(15,23,42,0.20);
          }


          .kipuju-msg-delete {
            width:
              100%;

            padding:
              10px 12px;

            border:
              none;

            border-radius:
              9px;

            background:
              transparent;

            color:
              #dc2626;

            text-align:
              left;

            cursor:
              pointer;

            font-size:
              13px;

            font-weight:
              700;
          }


          .kipuju-msg-delete:hover {
            background:
              #fef2f2;
          }


          /* ==============================================
             EMPTY
          ============================================== */

          .kipuju-msg-empty {
            padding:
              75px 20px;

            text-align:
              center;
          }


          .kipuju-msg-empty-icon {
            width:
              75px;

            height:
              75px;

            margin:
              0 auto 16px;

            border-radius:
              22px;

            display:
              flex;

            align-items:
              center;

            justify-content:
              center;

            background:
              #dbeafe;

            font-size:
              32px;
          }


          .kipuju-msg-empty-title {
            color:
              #0f172a;

            font-size:
              18px;

            font-weight:
              800;
          }


          .kipuju-msg-empty-text {
            margin-top:
              7px;

            color:
              #64748b;

            font-size:
              13px;
          }


          /* ==============================================
             LOADING
          ============================================== */

          .kipuju-msg-loading {
            height:
              86px;

            margin:
              8px 2px;

            border-radius:
              17px;

            background:
              linear-gradient(
                90deg,
                #e2e8f0 25%,
                #f8fafc 37%,
                #e2e8f0 63%
              );

            background-size:
              400% 100%;

            animation:
              kipujuMsgSkeleton
              1.4s ease infinite;
          }


          @keyframes kipujuMsgSkeleton {

            0% {
              background-position:
                100% 0;
            }

            100% {
              background-position:
                -100% 0;
            }

          }


          /* ==============================================
             MOBILE
          ============================================== */

          @media (max-width: 650px) {

            .kipuju-msg-page {
              padding:
                12px 9px 35px;
            }


            .kipuju-msg-panel {
              margin-top:
                14px;

              border-radius:
                19px;
            }


            .kipuju-msg-header {
              padding:
                20px 15px 16px;
            }


            .kipuju-msg-title {
              font-size:
                23px;
            }


            .kipuju-msg-subtitle {
              font-size:
                12px;
            }


            .kipuju-msg-unread-total {
              padding:
                7px 10px;

              font-size:
                11px;
            }


            .kipuju-msg-list {
              padding:
                8px;
            }


            .kipuju-msg-card {
              gap:
                10px;

              min-height:
                76px;

              padding:
                12px 10px;

              border-radius:
                15px;
            }


            .kipuju-msg-link {
              gap:
                10px;
            }


            .kipuju-msg-avatar {
              width:
                45px;

              height:
                45px;

              min-width:
                45px;

              font-size:
                16px;
            }


            .kipuju-msg-person {
              font-size:
                11px;
            }


            .kipuju-msg-house {
              font-size:
                13px;
            }


            .kipuju-msg-last {
              max-width:
                180px;

              font-size:
                11px;
            }


            .kipuju-msg-right {
              min-width:
                48px;

              gap:
                4px;
            }


            .kipuju-msg-time {
              font-size:
                9px;
            }


            .kipuju-msg-menu-button {
              width:
                28px;

              height:
                28px;
            }


            .kipuju-msg-menu {
              top:
                53px;

              right:
                7px;
            }


            .kipuju-msg-title-row {
              align-items:
                flex-start;
            }

          }

          @media (max-width: 390px) {
            .kipuju-msg-search input {
              font-size: 16px;
            }

            .kipuju-msg-last {
              max-width: 140px;
            }
          }

        `}
      </style>


      {/* =================================================
          PAGE
      ================================================= */}

      <div className="kipuju-msg-page">

        <div className="kipuju-msg-container">

          <Navbar />

          <div className="kipuju-msg-panel">

            {/* HEADER */}
            <div className="kipuju-msg-header">

              <div className="kipuju-msg-title-row">

                <div>
                  <h1 className="kipuju-msg-title">
                    💬 {t("messages.title")}
                  </h1>

                  <p className="kipuju-msg-subtitle">
                    {t("messages.subtitle")}
                  </p>
                </div>

                {totalUnread > 0 && (
                  <div className="kipuju-msg-unread-total">
                    <span className="kipuju-msg-unread-dot"></span>

                    {totalUnread > 99
                      ? "99+"
                      : totalUnread}{" "}
                    {t("messages.unread")}
                  </div>
                )}

              </div>

              {/* SEARCH */}
              <div className="kipuju-msg-search-wrapper">

                <span className="kipuju-msg-search-icon">
                  🔍
                </span>

                <input
                  className="kipuju-msg-search-input"
                  type="text"
                  value={search}
                  onChange={(e) =>
                    setSearch(e.target.value)
                  }
                  placeholder={t("messages.search")}
                />

                {search && (
                  <button
                    className="kipuju-msg-clear-search"
                    onClick={() => setSearch("")}
                  >
                    ✕
                  </button>
                )}

              </div>

            </div>


            {/* CONVERSATION LIST */}
            <div className="kipuju-msg-list">

              {/* LOADING */}
              {loading ? (
                <>
                  <div className="kipuju-msg-loading"></div>
                  <div className="kipuju-msg-loading"></div>
                  <div className="kipuju-msg-loading"></div>
                </>
              ) : filteredConversations.length === 0 ? (

                /* EMPTY */
                <div className="kipuju-msg-empty">

                  <div className="kipuju-msg-empty-icon">
                    {search ? "🔍" : "💬"}
                  </div>

                  <div className="kipuju-msg-empty-title">
                    {search
                      ? t("messages.emptySearch")
                      : t("messages.empty")}
                  </div>

                  <div className="kipuju-msg-empty-text">
                    {search
                      ? t("messages.emptySearchHint")
                      : t("messages.emptyHint")}
                  </div>

                </div>

              ) : (

                /* CHAT LIST */
                filteredConversations.map((chat) => {

                  const unread =
                    unreadByConversation[chat.id] || 0;

                  return (
                    <div
                      key={chat.id}
                      className={`kipuju-msg-card ${
                        unread > 0 ? "unread" : ""
                      }`}
                    >

                      {/* CHAT LINK */}
                      <Link
                        to={`/chat/${chat.id}`}
                        className="kipuju-msg-link"
                      >

                        {/* AVATAR */}
                        <div className="kipuju-msg-avatar">
                          {(chat.otherPerson || "?")
                            .charAt(0)
                            .toUpperCase()}
                        </div>

                        {/* CONTENT */}
                        <div className="kipuju-msg-main">

                          <div
                            className={`kipuju-msg-person ${
                              unread > 0 ? "unread-name" : ""
                            }`}
                          >
                            {chat.otherPerson}
                          </div>

                          <div className="kipuju-msg-house">
                            🏠{" "}
                            {chat.houseTitle || t("messages.house")}
                          </div>

                          <div
                            className={`kipuju-msg-last ${
                              unread > 0
                                ? "unread-text"
                                : ""
                            }`}
                          >
                            {chat.lastMessage || t("messages.noPreview")}
                          </div>

                        </div>

                      </Link>


                      {/* RIGHT SIDE */}
                      <div className="kipuju-msg-right">

                        {/* TIME */}
                        <div className="kipuju-msg-time">
                          {formatTime(
                            chat.lastMessageTime
                          )}
                        </div>


                        {/* UNREAD */}
                        {unread > 0 && (
                          <div className="kipuju-msg-badge">
                            {unread > 99
                              ? "99+"
                              : unread}
                          </div>
                        )}


                        {/* THREE DOT */}
                        <button
                          className="kipuju-msg-menu-button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();

                            setOpenMenu(
                              openMenu === chat.id
                                ? null
                                : chat.id
                            );
                          }}
                          title={t("messages.more")}
                        >
                          ⋮
                        </button>

                      </div>


                      {/* DELETE MENU */}
                      {openMenu === chat.id && (
                        <div
                          className="kipuju-msg-menu"
                          onClick={(e) =>
                            e.stopPropagation()
                          }
                        >

                          <button
                            className="kipuju-msg-delete"
                            onClick={() =>
                              deleteChat(chat)
                            }
                          >
                            🗑️ {t("messages.delete")}
                          </button>

                        </div>
                      )}

                    </div>
                  );

                })

              )}

              {hasMoreConversations && !loading && (
                <button
                  type="button"
                  className="kipuju-msg-clear-search"
                  style={{
                    display: "block",
                    width: "100%",
                    height: "44px",
                    marginTop: "8px",
                    borderRadius: "12px",
                    position: "static",
                    transform: "none",
                  }}
                  onClick={() =>
                    setListLimit(
                      (current) => current + CONVERSATION_LIST_PAGE_SIZE
                    )
                  }
                >
                  {t("messages.loadMore")}
                </button>
              )}

            </div>

          </div>

        </div>

      </div>
    </>
  );
}

export default Messages;