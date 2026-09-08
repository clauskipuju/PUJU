import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import ChatImageViewer from "../components/ChatImageViewer";
import { useLanguage } from "../context/LanguageContext";
import { db, storage } from "../firebase";
import "../styles/Chat.css";

import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  onSnapshot,
  addDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  deleteField,
  writeBatch,
} from "firebase/firestore";

import {
  resolveConversationDocument,
  isConversationParticipant,
  isPermissionDeniedError,
  startParticipantConversation,
  parseConversationId,
  isUserInParsedConversation,
  isReceivedUnreadForMarkRead,
  CHAT_MESSAGE_PAGE_SIZE,
} from "../utils/conversationId";
import {
  conversationOtherPartyName,
  counterpartyKindFromRole,
} from "../utils/conversationLabel";
import {
  createGenerationGuard,
  mergeMessagePages,
  retainAgedOutLiveMessages,
} from "../utils/chatGuards";
import { commitChunkedDocUpdates } from "../utils/chatBatches";
import {
  inspectChatImageFile,
  createChatMessageAfterOptionalImage,
} from "../utils/chatImagePath";

import { useAuth } from "../context/AuthContext";
import {
  buildChatOutgoingMessage,
  chatSendStageMessageKey,
  formatChatImageDiagnostic,
  formatChatSendFailureAlert,
  resolveChatSendFields,
  tagFirebaseOperation,
} from "../utils/chatSend";
import {
  describeFirestoreFailure,
  formatFirestoreFailure,
  logFirebaseError,
} from "../utils/firebaseError";
import { playMessageSentSound, unlockAudio } from "../utils/notificationSound";
import { collectChatImageMessages } from "../utils/chatImages";

import {
  ref,
  uploadBytes,
  getDownloadURL,
} from "firebase/storage";

function Chat() {
  const { conversationId } = useParams();
  const { t } = useLanguage();
  const { user, role, loading: authLoading } = useAuth();

  const bottomRef = useRef(null);
  const typingTimeout = useRef(null);

  const [messages, setMessages] = useState([]);
  const [olderMessages, setOlderMessages] = useState([]);
  const [oldestLiveDoc, setOldestLiveDoc] = useState(null);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const snapshotGuard = useRef(createGenerationGuard());
  const livePageRef = useRef([]);

  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [sending, setSending] = useState(false);
  const [imageViewer, setImageViewer] = useState(null);

  const [typingBy, setTypingBy] = useState("");

  const [selectedMessage, setSelectedMessage] =
    useState(null);

  const [showMenu, setShowMenu] = useState(false);

  const [showChatMenu, setShowChatMenu] =
    useState(false);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");

  const [ownerId, setOwnerId] = useState("");
  const [ownerName, setOwnerName] = useState("");

  const [tenantId, setTenantId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [counterpartyKind, setCounterpartyKind] = useState("");

  const [conversationDeletedAt, setConversationDeletedAt] =
    useState(null);

  const [houseTitle, setHouseTitle] = useState("");
  const [resolvedHouseId, setResolvedHouseId] = useState("");

  const [accessLoading, setAccessLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [accessFailure, setAccessFailure] = useState(null);
  const [conversationDocId, setConversationDocId] = useState("");

  // =====================================================
  // RESOLVE CONVERSATION + AUTHORIZATION
  // =====================================================

  useEffect(() => {
    if (authLoading) {
      setAccessLoading(true);
      return;
    }

    if (!conversationId || !user) {
      setAccessLoading(false);
      setAuthorized(false);
      setAccessFailure(null);
      return;
    }

    let cancelled = false;

    const denyAccess = () => {
      snapshotGuard.current.bump();
      setAuthorized(false);
      setConversationDocId("");
      setOwnerId("");
      setTenantId("");
      setAgentId("");
      setResolvedHouseId("");
      setMessages([]);
      setOlderMessages([]);
      livePageRef.current = [];
      setOldestLiveDoc(null);
      setHasOlderMessages(false);
      setOwnerName("");
      setTenantName("");
      setCounterpartyKind("");
      setHouseTitle("");
      setTypingBy("");
      setSelectedMessage(null);
      setImage(null);
    };

    const resolveAccess = async () => {
      setAccessLoading(true);
      setAccessFailure(null);

      try {
        const parsed = parseConversationId(conversationId);

        if (parsed.invalid) {
          denyAccess();
          setAccessFailure({
            kind: "invalid",
            operation: "parseConversationId",
            code: "invalid-argument",
            message:
              "Conversation ID must include houseId, ownerId, and the tenant or agent participant.",
            payload: { conversationId },
          });
          return;
        }

        if (!parsed.isLegacy) {
          if (!isUserInParsedConversation(user.uid, parsed)) {
            denyAccess();
            return;
          }

          const started = await startParticipantConversation({
            setDoc,
            updateDoc,
            doc,
            db,
            serverTimestamp,
            houseId: parsed.houseId,
            ownerId: parsed.ownerId,
            tenantId: parsed.tenantId,
            agentId: parsed.agentId,
            participantType: parsed.participantType,
            currentUserId: user.uid,
            extraCreateFields:
              user.uid !== parsed.ownerId
                ? {
                    counterpartyKind: counterpartyKindFromRole(role, {
                      isAgent: parsed.participantType === "agent",
                    }),
                  }
                : {},
          });

          if (cancelled) {
            return;
          }

          setAuthorized(true);
          setConversationDocId(started.conversationId);
          setOwnerId(started.ownerId);
          setTenantId(started.tenantId || "");
          setAgentId(started.agentId || "");
          setResolvedHouseId(started.houseId);
          setConversationDeletedAt(null);
          setMessages([]);
          setOlderMessages([]);
          return;
        }

        const result = await resolveConversationDocument(
          db,
          getDoc,
          doc,
          conversationId,
          user.uid
        );

        if (cancelled) {
          return;
        }

        if (!result.authorized) {
          denyAccess();
          return;
        }

        setAuthorized(true);
        setConversationDocId(result.ref.id);
        setOwnerId(result.ownerId || "");
        setTenantId(result.tenantId || "");
        setAgentId(result.agentId || "");
        setResolvedHouseId(result.houseId || "");

        if (result.data?.tenantName) {
          setTenantName(result.data.tenantName);
        }

        if (result.data?.counterpartyKind) {
          setCounterpartyKind(result.data.counterpartyKind);
        }

        if (result.data?.ownerName) {
          setOwnerName(result.data.ownerName);
        }

        if (result.data?.houseTitle) {
          setHouseTitle(result.data.houseTitle);
        }

        if (result.data?.deletedAt?.[user.uid]) {
          setConversationDeletedAt(result.data.deletedAt[user.uid]);
        } else {
          setConversationDeletedAt(null);
        }
      } catch (error) {
        logFirebaseError("Chat.resolveConversation", error);

        if (!cancelled) {
          denyAccess();
          setAccessFailure(
            describeFirestoreFailure(
              error,
              error?.pujuOperation || "setDoc.conversations"
            )
          );
        }
      } finally {
        if (!cancelled) {
          setAccessLoading(false);
        }
      }
    };

    resolveAccess();

    return () => {
      cancelled = true;
    };
  }, [conversationId, user, authLoading, role]);

  // =====================================================
  // LOAD HOUSE
  // =====================================================

  useEffect(() => {
    if (!resolvedHouseId || !authorized) {
      return;
    }

    const loadHouse = async () => {
      try {
        const houseSnap = await getDoc(
          doc(db, "houses", resolvedHouseId)
        );

        if (!houseSnap.exists()) {
          return;
        }

        const houseData = houseSnap.data();

        setHouseTitle(houseData.title || "");

        if (!ownerId && houseData.ownerId) {
          setOwnerId(houseData.ownerId);
        }

        if (houseData.ownerId) {
          const ownerSnap = await getDoc(
            doc(db, "userPublic", houseData.ownerId)
          );

          if (ownerSnap.exists()) {
            setOwnerName(
              ownerSnap.data().fullName || "Owner"
            );
          }
        }
      } catch (error) {
        console.error(
          "Error loading house:",
          error
        );
      }
    };

    loadHouse();
  }, [resolvedHouseId, authorized, ownerId]);

  // =====================================================
  // LOAD TENANT NAME IF MISSING
  // =====================================================

  useEffect(() => {
    const counterpartyId = agentId || tenantId;
    if (!authorized || !counterpartyId) {
      return;
    }

    const loadTenantName = async () => {
      try {
        const tenantSnap = await getDoc(
          doc(db, "userPublic", counterpartyId)
        );

        if (tenantSnap.exists()) {
          const publicData = tenantSnap.data() || {};
          const fullName = String(publicData.fullName || "").trim();
          if (fullName) {
            setTenantName(fullName);
          }
          setCounterpartyKind((current) =>
            current ||
            counterpartyKindFromRole(publicData.role, {
              isAgent: Boolean(agentId),
            })
          );
        }
      } catch (error) {
        console.error("Error loading tenant:", error);
      }
    };

    loadTenantName();
  }, [authorized, tenantId, agentId]);

  // =====================================================
  // LOAD CONVERSATION DATA
  // =====================================================

  useEffect(() => {
    if (!authorized || !conversationDocId || !user) {
      return;
    }

    const conversationRef = doc(
      db,
      "conversations",
      conversationDocId
    );

    const unsubscribe = onSnapshot(
      conversationRef,
      (snap) => {
        if (!snap.exists()) {
          setTypingBy("");
          setConversationDeletedAt(null);
          return;
        }

        const data = snap.data();

        if (!isConversationParticipant(user.uid, data)) {
          setAuthorized(false);
          setMessages([]);
          setOlderMessages([]);
          return;
        }

        setTypingBy(data.typingBy || "");

        if (data.tenantId) {
          setTenantId(data.tenantId);
        }

        if (data.agentId) {
          setAgentId(data.agentId);
        }

        if (data.tenantName) {
          setTenantName(data.tenantName);
        }

        if (data.counterpartyKind) {
          setCounterpartyKind(data.counterpartyKind);
        }

        if (data.ownerId) {
          setOwnerId(data.ownerId);
        }

        if (data.ownerName) {
          setOwnerName(data.ownerName);
        }

        const deletedAt =
          data.deletedAt?.[user.uid] || null;

        setConversationDeletedAt(deletedAt);
      },
      (error) => {
        logFirebaseError("Chat.conversationListener", error);
        setAccessFailure(
          describeFirestoreFailure(error, "onSnapshot.conversations")
        );
      }
    );

    return () => unsubscribe();
  }, [conversationDocId, user, authorized]);

  // =====================================================
  // ONLINE STATUS
  // =====================================================

  useEffect(() => {
    if (!user) return;

    const userRef = doc(
      db,
      "users",
      user.uid
    );

    updateDoc(userRef, {
      online: true,
      lastSeen: serverTimestamp(),
    }).catch((error) => {
      console.error(
        "Online status error:",
        error
      );
    });

    return () => {
      updateDoc(userRef, {
        online: false,
        lastSeen: serverTimestamp(),
      }).catch((error) => {
        console.error(
          "Offline status error:",
          error
        );
      });
    };
  }, [user]);

  // Presence lives on private users/{uid} docs (self/admin read only).
  // Do not listen to the other participant's user document.

  // =====================================================
  // LOAD MESSAGES (bounded live page + load older)
  // =====================================================

  useEffect(() => {
    if (!user || !authorized || !conversationDocId) {
      return;
    }

    const token = snapshotGuard.current.bump();
    livePageRef.current = [];
    const messagesRef = collection(
      db,
      "conversations",
      conversationDocId,
      "messages"
    );

    const liveQuery = query(
      messagesRef,
      orderBy("createdAt", "desc"),
      limit(CHAT_MESSAGE_PAGE_SIZE)
    );

    const unsubscribe = onSnapshot(
      liveQuery,
      (snapshot) => {
        if (snapshotGuard.current.isStale(token)) {
          return;
        }

        const list = snapshot.docs
          .slice()
          .reverse()
          .map((messageDoc) => ({
            id: messageDoc.id,
            ...messageDoc.data(),
          }));

        setOldestLiveDoc((current) => current || (
          snapshot.docs.length > 0
            ? snapshot.docs[snapshot.docs.length - 1]
            : null
        ));
        setHasOlderMessages((current) =>
          current || snapshot.docs.length >= CHAT_MESSAGE_PAGE_SIZE
        );
        const previousLive = livePageRef.current;
        livePageRef.current = list;
        setOlderMessages((current) =>
          previousLive.length === 0
            ? []
            : retainAgedOutLiveMessages(previousLive, list, current)
        );
        setMessages(list);

        setTimeout(() => {
          if (snapshotGuard.current.isCurrent(token)) {
            bottomRef.current?.scrollIntoView({
              behavior: "smooth",
            });
          }
        }, 100);
      },
      (error) => {
        if (snapshotGuard.current.isStale(token)) {
          return;
        }
        logFirebaseError("Chat.messagesListener", error);
        setAccessFailure(
          describeFirestoreFailure(error, "onSnapshot.messages")
        );
      }
    );

    return () => {
      snapshotGuard.current.bump();
      unsubscribe();
    };
  }, [
    conversationDocId,
    user,
    authorized,
  ]);

  useEffect(() => {
    if (!user || !authorized || !conversationDocId) {
      return;
    }

    let cancelled = false;
    const unreadQuery = query(
      collection(db, "conversations", conversationDocId, "messages"),
      where("receiverId", "==", user.uid),
      where("read", "==", false)
    );

    const markRead = async () => {
      try {
        const unreadSnap = await getDocs(unreadQuery);
        if (cancelled) {
          return;
        }

        const updates = unreadSnap.docs
          .filter((messageDoc) =>
            isReceivedUnreadForMarkRead(messageDoc.data(), user.uid)
          )
          .map((messageDoc) => ({
            ref: messageDoc.ref,
            data: { read: true },
          }));

        if (updates.length > 0) {
          await commitChunkedDocUpdates({
            writeBatch,
            db,
            updates,
          });
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Read update error:", error);
        }
      }
    };

    markRead();

    return () => {
      cancelled = true;
    };
  }, [conversationDocId, user, authorized]);

  const loadOlderMessages = async () => {
    if (
      !user ||
      !authorized ||
      !conversationDocId ||
      !oldestLiveDoc ||
      loadingOlder
    ) {
      return;
    }

    setLoadingOlder(true);
    const token = snapshotGuard.current.current();

    try {
      const olderSnap = await getDocs(
        query(
          collection(db, "conversations", conversationDocId, "messages"),
          orderBy("createdAt", "desc"),
          startAfter(oldestLiveDoc),
          limit(CHAT_MESSAGE_PAGE_SIZE)
        )
      );

      if (snapshotGuard.current.isStale(token)) {
        return;
      }

      const older = olderSnap.docs
        .slice()
        .reverse()
        .map((messageDoc) => ({
          id: messageDoc.id,
          ...messageDoc.data(),
        }));

      setOlderMessages((current) => mergeMessagePages(older, current));
      if (olderSnap.docs.length > 0) {
        setOldestLiveDoc(olderSnap.docs[olderSnap.docs.length - 1]);
      }
      setHasOlderMessages(olderSnap.docs.length >= CHAT_MESSAGE_PAGE_SIZE);
    } catch (error) {
      logFirebaseError("Chat.loadOlderMessages", error);
    } finally {
      if (snapshotGuard.current.isCurrent(token)) {
        setLoadingOlder(false);
      }
    }
  };

  // =====================================================
  // FORMAT DATE
  // =====================================================

  const formatDate = (timestamp) => {
    if (!timestamp?.toDate) return "";

    const date = timestamp.toDate();

    const today = new Date();

    const yesterday = new Date();

    yesterday.setDate(
      today.getDate() - 1
    );

    if (
      date.toDateString() ===
      today.toDateString()
    ) {
      return "Today";
    }

    if (
      date.toDateString() ===
      yesterday.toDateString()
    ) {
      return "Yesterday";
    }

    return date.toLocaleDateString();
  };

  // =====================================================
  // DELETE CHAT FOR CURRENT USER
  // =====================================================

  const deleteChatForMe = async () => {
    if (!user || !authorized || !conversationDocId) {
      return;
    }

    const ok = window.confirm(
      "Are you sure you want to delete this chat?"
    );

    if (!ok) return;

    try {
      const conversationRef = doc(
        db,
        "conversations",
        conversationDocId
      );

      // Get all messages
      const messagesSnapshot =
        await getDocs(
          collection(
            db,
            "conversations",
            conversationDocId,
            "messages"
          )
        );

      const unreadUpdates = [];
      messagesSnapshot.forEach((messageDoc) => {
        const data = messageDoc.data();
        if (
          data.receiverId === user.uid &&
          data.read === false
        ) {
          unreadUpdates.push({
            ref: messageDoc.ref,
            data: { read: true },
          });
        }
      });

      if (unreadUpdates.length > 0) {
        await commitChunkedDocUpdates({
          writeBatch,
          db,
          updates: unreadUpdates,
        });
      }

      // IMPORTANT:
      // deletedAt ni ya current user tu.
      // Hatufuti conversation ya mtu mwingine.
      await updateDoc(
        conversationRef,
        {
          deletedFor:
            arrayUnion(user.uid),

          [`deletedAt.${user.uid}`]:
            serverTimestamp(),

          typingBy: "",
        }
      );

      // Hide messages immediately
      setMessages([]);

      setConversationDeletedAt({
        toDate: () => new Date(),
      });

      setShowChatMenu(false);
    } catch (error) {
      console.error(
        "Delete chat error:",
        error
      );

      alert(
        "Failed to delete chat. Please try again."
      );
    }
  };

  // =====================================================
  // SEND MESSAGE
  // =====================================================

  const sendMessage = async () => {
    if (!user) {
      alert(t("chat.loginFirst"));
      return;
    }

    if (!authorized || !conversationDocId) {
      alert(t("chat.notAuthorized"));
      return;
    }

    // ===================================================
    // EDIT MESSAGE
    // ===================================================

    if (editing) {
      if (!editText.trim()) return;

      if (!selectedMessage) return;

      try {
        await updateDoc(
          doc(
            db,
            "conversations",
            conversationDocId,
            "messages",
            selectedMessage.id
          ),
          {
            text: editText,
            edited: true,
            editedAt:
              serverTimestamp(),
          }
        );

        setEditing(false);
        setEditText("");
        setSelectedMessage(null);
      } catch (error) {
        console.error(
          "Edit message error:",
          error
        );
      }

      return;
    }

    // ===================================================
    // EMPTY MESSAGE
    // ===================================================

    if (
      text.trim() === "" &&
      !image
    ) {
      return;
    }

    if (sending) {
      return;
    }

    if (image) {
      const imageCheck = await inspectChatImageFile(image);
      if (!imageCheck.ok) {
        alert(t("chat.imageRejected"));
        return;
      }
    }

    setSending(true);

    try {
      const conversationRef = doc(db, "conversations", conversationDocId);

      let conversationData = {};

      try {
        const conversationSnap = await getDoc(conversationRef);
        if (conversationSnap.exists()) {
          conversationData = conversationSnap.data() || {};
        }
      } catch (error) {
        tagFirebaseOperation(error, "getDoc.conversations");
        if (!isPermissionDeniedError(error)) {
          throw error;
        }
      }

      const sendFields = resolveChatSendFields({
        senderId: user.uid,
        conversationData,
        fallbacks: {
          ownerId,
          tenantId,
          agentId,
          houseId: resolvedHouseId,
        },
      });

      if (conversationData.ownerId && !sendFields.participant) {
        alert(t("chat.notAuthorized"));
        setAuthorized(false);
        return;
      }

      let currentTenantName =
        tenantName || conversationData.tenantName || "Tenant";
      const currentOwnerName =
        ownerName || conversationData.ownerName || "Owner";

      if (user.uid === sendFields.tenantId || user.uid === sendFields.agentId) {
        try {
          const myDoc = await getDoc(doc(db, "users", user.uid));
          if (myDoc.exists()) {
            currentTenantName = myDoc.data().fullName || "Tenant";
          }
        } catch (error) {
          logFirebaseError("Chat.senderProfile", error);
        }
      }

      if (!sendFields.receiverId) {
        if (!sendFields.participant) {
          alert(t("chat.notAuthorized"));
          setAuthorized(false);
          return;
        }

        alert(t("chat.receiverNotFound"));
        return;
      }

      const conversation = {
        houseId: sendFields.houseId,
        houseTitle: houseTitle || conversationData.houseTitle || "House",
        ownerId: sendFields.ownerId,
        ownerName: currentOwnerName,
        tenantId: sendFields.tenantId,
        agentId: sendFields.agentId,
        participantType: sendFields.agentId ? "agent" : "tenant",
        tenantName: currentTenantName,
        typingBy: "",
        updatedAt: serverTimestamp(),
      };

      const previewText = text.trim() || (image ? "📷 Image" : "");

      if (user.uid === sendFields.tenantId || user.uid === sendFields.agentId) {
        conversation.counterpartyKind = counterpartyKindFromRole(role, {
          isAgent: Boolean(sendFields.agentId),
        });
      }

      conversation.deletedFor = arrayRemove(user.uid);
      conversation[`deletedAt.${user.uid}`] = deleteField();

      try {
        await setDoc(conversationRef, conversation, { merge: true });
      } catch (error) {
        tagFirebaseOperation(error, "setDoc.conversations");
        throw error;
      }

      setConversationDeletedAt(null);

      await createChatMessageAfterOptionalImage({
        image,
        conversationId: conversationDocId,
        uploadBytesImpl: uploadBytes,
        getDownloadURLImpl: getDownloadURL,
        storageRefForPath: (path) => ref(storage, path),
        refreshIdTokenImpl: () => user.getIdToken(true),
        createMessageImpl: (imageUrl) =>
          addDoc(
            collection(db, "conversations", conversationDocId, "messages"),
            buildChatOutgoingMessage({
              text: text.trim(),
              imageUrl,
              senderId: user.uid,
              receiverId: sendFields.receiverId,
              houseId: sendFields.houseId,
              createdAt: serverTimestamp(),
            })
          ),
      });

      try {
        await updateDoc(conversationRef, {
          lastMessage: previewText,
          lastMessageTime: serverTimestamp(),
          typingBy: "",
        });
      } catch (error) {
        tagFirebaseOperation(error, "updateDoc.conversations.lastMessage");
        logFirebaseError("Chat.lastMessage", error);
        console.error(
          formatChatImageDiagnostic(error, "updateDoc.conversations.lastMessage")
        );
      }

      unlockAudio();
      playMessageSentSound();
      setText("");
      setImage(null);
    } catch (error) {
      logFirebaseError("Chat.sendMessage", error);
      const failure = describeFirestoreFailure(
        error,
        error?.pujuOperation || "addDoc.messages"
      );
      console.error(
        "[Chat.sendMessage.stage]",
        failure.operation,
        failure.code,
        failure.kind,
        error?.pujuReason || ""
      );
      const diagnostic = formatChatImageDiagnostic(error, failure.operation);
      console.error(diagnostic);
      alert(
        formatChatSendFailureAlert(
          t(chatSendStageMessageKey(failure.operation)),
          error,
          failure.operation
        )
      );
    } finally {
      setSending(false);
    }
  };

  // =====================================================
  // INPUT TYPING
  // =====================================================

  const handleTyping = async (e) => {
    if (editing) {
      setEditText(
        e.target.value
      );
      return;
    }

    if (!user || !authorized || !conversationDocId) {
      return;
    }

    setText(
      e.target.value
    );

    const conversationRef = doc(
      db,
      "conversations",
      conversationDocId
    );

    try {
      const conversationSnap = await getDoc(
        conversationRef
      );

      if (!conversationSnap.exists()) {
        return;
      }

      await updateDoc(conversationRef, {
        typingBy: user.uid,
      });

      clearTimeout(
        typingTimeout.current
      );

      typingTimeout.current =
        setTimeout(async () => {
          try {
            await updateDoc(
              conversationRef,
              {
                typingBy: "",
              }
            );
          } catch (error) {
            console.error(
              "Typing reset error:",
              error
            );
          }
        }, 1500);
    } catch (error) {
      console.error(
        "Typing error:",
        error
      );
    }
  };

  // =====================================================
  // OTHER PERSON NAME
  // =====================================================

  const visibleThreadMessages = mergeMessagePages(
    messages,
    olderMessages
  ).filter((message) => {
    if (message.deletedFor?.includes(user?.uid)) {
      return false;
    }

    if (!conversationDeletedAt) {
      return true;
    }

    if (!message.createdAt?.toDate) {
      return false;
    }

    return message.createdAt.toDate() > conversationDeletedAt.toDate();
  });
  const chatImageMessages = collectChatImageMessages(visibleThreadMessages);
  const closeImageViewer = useCallback(() => setImageViewer(null), []);
  const selectChatImage = useCallback((messageId) => {
    setImageViewer({ messageId, originRect: null });
  }, []);

  const otherPersonName = conversationOtherPartyName({
    conversation: {
      ownerId,
      tenantId,
      agentId,
      participantType: agentId ? "agent" : "tenant",
      tenantName,
      ownerName,
      counterpartyKind,
    },
    viewerUid: user?.uid,
    t,
  });

  // =====================================================
  // UI
  // =====================================================

  if (accessLoading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background:
            "linear-gradient(135deg, #eef2ff, #f8fafc)",
        }}
      >
        <p style={{ color: "#64748b", fontWeight: 600 }}>
          {t("chat.loading")}
        </p>
      </div>
    );
  }

  if (accessFailure) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background:
            "linear-gradient(135deg, #eef2ff, #f8fafc)",
          padding: "20px",
          boxSizing: "border-box",
        }}
      >
        <div style={{ maxWidth: "1000px", margin: "0 auto" }}>
          <Navbar />

          <div
            style={{
              marginTop: "40px",
              background: "#fff",
              borderRadius: "16px",
              padding: "40px 30px",
              textAlign: "left",
              boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
            }}
          >
            <h2 style={{ color: "#0f172a", marginBottom: "12px" }}>
              {t("chat.accessErrorTitle")}
            </h2>

            <p style={{ color: "#64748b", lineHeight: 1.7 }}>
              {t("chat.accessErrorText")}
            </p>

            <pre
              style={{
                marginTop: "20px",
                padding: "16px",
                background: "#f8fafc",
                borderRadius: "12px",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                color: "#0f172a",
                fontSize: "14px",
                lineHeight: 1.6,
              }}
            >
              {formatFirestoreFailure(accessFailure)}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background:
            "linear-gradient(135deg, #eef2ff, #f8fafc)",
          padding: "20px",
          boxSizing: "border-box",
        }}
      >
        <div style={{ maxWidth: "1000px", margin: "0 auto" }}>
          <Navbar />

          <div
            style={{
              marginTop: "40px",
              background: "#fff",
              borderRadius: "16px",
              padding: "40px 30px",
              textAlign: "center",
              boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
            }}
          >
            <div style={{ fontSize: "48px", marginBottom: "16px" }}>
              🔒
            </div>

            <h2 style={{ color: "#0f172a", marginBottom: "12px" }}>
              {t("chat.unauthorizedTitle")}
            </h2>

            <p style={{ color: "#64748b", lineHeight: 1.7 }}>
              {t("chat.unauthorizedText")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="puju-chat-page">
      <div className="puju-chat-container">
        <Navbar />

        <div className="puju-chat-app">

          {/* =================================================
              HEADER
          ================================================= */}

          <div className="puju-chat-header">

            <Link
              to="/messages"
              className="puju-chat-back"
              aria-label="Back to messages"
            >
              ←
            </Link>

            {/* AVATAR */}

            <div className="puju-chat-header-avatar">
              {otherPersonName
                .charAt(0)
                .toUpperCase()}
            </div>

            <div className="puju-chat-header-copy">
              <div className="puju-chat-header-name" title={otherPersonName}>
                {otherPersonName}
              </div>
              <div
                className="puju-chat-header-house"
                title={houseTitle || t("messages.house")}
              >
                {houseTitle || t("messages.house")}
              </div>
            </div>

            <div
              className="puju-chat-header-house-aside"
              title={houseTitle || t("messages.house")}
            >
              🏠 {houseTitle || t("messages.house")}
            </div>

            <div className="puju-chat-menu">
              <button
                type="button"
                className="puju-chat-menu-button"
                aria-label={t("messages.more")}
                onClick={() =>
                  setShowChatMenu(
                    !showChatMenu
                  )
                }
              >
                ⋮
              </button>

              {showChatMenu && (
                <div
                  style={{
                    position:
                      "absolute",
                    right: 0,
                    top: "45px",
                    width:
                      "180px",
                    background:
                      "#111827",
                    border:
                      "1px solid #263244",
                    borderRadius:
                      "14px",
                    padding:
                      "6px",
                    boxShadow:
                      "0 15px 40px rgba(0,0,0,0.4)",
                    zIndex: 100,
                  }}
                >
                  <button
                    onClick={
                      deleteChatForMe
                    }
                    style={{
                      width:
                        "100%",
                      border:
                        "none",
                      background:
                        "transparent",
                      color:
                        "#f87171",
                      textAlign:
                        "left",
                      padding:
                        "12px",
                      borderRadius:
                        "10px",
                      cursor:
                        "pointer",
                      fontSize:
                        "14px",
                    }}
                  >
                    🗑 Delete chat
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* =================================================
              MESSAGES
          ================================================= */}

          <div
            className="puju-chat-messages"
            style={{
              height: "540px",
              overflowY: "auto",
              overflowX: "hidden",
              padding:
                "24px 18px",
              background:
                "radial-gradient(circle at top,#172554 0%,#0b1220 45%,#050914 100%)",
              boxSizing:
                "border-box",
            }}
          >

            {hasOlderMessages && visibleThreadMessages.length > 0 && (
              <div style={{ textAlign: "center", marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={loadOlderMessages}
                  disabled={loadingOlder}
                  style={{
                    border: "none",
                    background: "rgba(255,255,255,0.08)",
                    color: "#93c5fd",
                    padding: "8px 14px",
                    borderRadius: "999px",
                    cursor: "pointer",
                    fontSize: "12px",
                  }}
                >
                  {loadingOlder ? t("chat.loadingOlder") : t("chat.loadOlder")}
                </button>
              </div>
            )}

            {visibleThreadMessages.length === 0 ? (
              <div
                style={{
                  height: "100%",
                  display: "flex",
                  alignItems:
                    "center",
                  justifyContent:
                    "center",
                  color:
                    "#64748b",
                  textAlign:
                    "center",
                }}
              >
                <div>

                  <div
                    style={{
                      fontSize:
                        "42px",
                      marginBottom:
                        "10px",
                    }}
                  >
                    💬
                  </div>

                  <div
                    style={{
                      fontSize:
                        "15px",
                    }}
                  >
                    {t("chat.empty")}
                  </div>

                  <div
                    style={{
                      fontSize:
                        "12px",
                      marginTop:
                        "5px",
                    }}
                  >
                    {t("chat.start")}
                  </div>

                </div>
              </div>
            ) : (
              visibleThreadMessages
                .map(
                  (
                    message,
                    index
                  ) => {

                    const previousMessage =
                      visibleThreadMessages[
                        index - 1
                      ];

                    const showDate =
                      !previousMessage ||
                      formatDate(
                        previousMessage.createdAt
                      ) !==
                        formatDate(
                          message.createdAt
                        );

                    const mine =
                      message.senderId ===
                      user?.uid;

                    return (
                      <div
                        key={
                          message.id
                        }
                      >

                        {/* DATE */}

                        {showDate &&
                          message.createdAt && (
                            <div
                              style={{
                                textAlign:
                                  "center",
                                margin:
                                  "8px 0 18px",
                              }}
                            >
                              <span
                                style={{
                                  background:
                                    "rgba(255,255,255,0.08)",
                                  color:
                                    "#94a3b8",
                                  padding:
                                    "5px 12px",
                                  borderRadius:
                                    "20px",
                                  fontSize:
                                    "11px",
                                }}
                              >
                                {formatDate(
                                  message.createdAt
                                )}
                              </span>
                            </div>
                          )}

                        {/* MESSAGE */}

                        <div
                          style={{
                            display:
                              "flex",
                            justifyContent:
                              mine
                                ? "flex-end"
                                : "flex-start",
                            marginBottom:
                              "10px",
                          }}
                        >

                          <div
                            className="puju-chat-bubble-wrap"
                            onClick={() => {
                              setSelectedMessage(
                                message
                              );

                              setShowMenu(
                                true
                              );
                            }}
                            style={{
                              cursor:
                                "pointer",
                            }}
                          >

                            {/* BUBBLE */}

                            <div
                              style={{
                                background:
                                  mine
                                    ? "linear-gradient(135deg,#2563eb,#1d4ed8)"
                                    : "#1e293b",
                                color:
                                  "#fff",
                                padding:
                                  "10px 13px",
                                borderRadius:
                                  mine
                                    ? "18px 18px 5px 18px"
                                    : "18px 18px 18px 5px",
                                boxShadow:
                                  "0 4px 12px rgba(0,0,0,0.15)",
                                overflowWrap:
                                  "anywhere",
                                wordBreak:
                                  "break-word",
                                whiteSpace:
                                  "pre-wrap",
                              }}
                            >

                              {/* IMAGE */}

                              {message.imageUrl && (
                                <button
                                  type="button"
                                  className="puju-chat-thumb-btn"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    const rect = event.currentTarget.getBoundingClientRect();
                                    setImageViewer({
                                      messageId: message.id,
                                      originRect: {
                                        left: rect.left,
                                        top: rect.top,
                                        width: rect.width,
                                        height: rect.height,
                                      },
                                    });
                                  }}
                                  aria-label={t("chat.imageOpen")}
                                >
                                  <img
                                    src={message.imageUrl}
                                    alt={t("chat.imageAlt")}
                                    className="puju-chat-thumb"
                                    loading="lazy"
                                    decoding="async"
                                  />
                                  <span className="puju-chat-thumb-hint" aria-hidden="true">
                                    ⤢
                                  </span>
                                </button>
                              )}

                              {/* TEXT */}

                              {message.text && (
                                <div
                                  style={{
                                    fontSize:
                                      "14px",
                                    lineHeight:
                                      "1.5",
                                  }}
                                >
                                  {
                                    message.text
                                  }
                                </div>
                              )}

                            </div>

                            {/* TIME */}

                            <div
                              style={{
                                display:
                                  "flex",
                                justifyContent:
                                  mine
                                    ? "flex-end"
                                    : "flex-start",
                                alignItems:
                                  "center",
                                gap:
                                  "5px",
                                marginTop:
                                  "4px",
                                padding:
                                  "0 4px",
                                color:
                                  "#64748b",
                                fontSize:
                                  "10px",
                              }}
                            >

                              {message.createdAt?.toDate &&
                                message.createdAt
                                  .toDate()
                                  .toLocaleTimeString(
                                    [],
                                    {
                                      hour:
                                        "2-digit",
                                      minute:
                                        "2-digit",
                                    }
                                  )}

                              {message.edited && (
                                <span>
                                  • Edited
                                </span>
                              )}

                              {mine && (
                                <span
                                  style={{
                                    color:
                                      message.read
                                        ? "#38bdf8"
                                        : "#64748b",
                                    fontWeight:
                                      "700",
                                  }}
                                >
                                  {message.read
                                    ? "✓✓"
                                    : "✓"}
                                </span>
                              )}

                            </div>

                          </div>
                        </div>
                      </div>
                    );
                  }
                )
            )}

            {/* TYPING */}

            {typingBy &&
              typingBy !==
                user?.uid && (
                <div
                  style={{
                    display:
                      "flex",
                    alignItems:
                      "center",
                    gap:
                      "8px",
                    color:
                      "#94a3b8",
                    fontSize:
                      "12px",
                    marginTop:
                      "10px",
                  }}
                >

                  <span
                    style={{
                      display:
                        "inline-flex",
                      gap:
                        "3px",
                      background:
                        "#1e293b",
                      padding:
                        "8px 11px",
                      borderRadius:
                        "14px",
                    }}
                  >
                    <span>
                      ●
                    </span>

                    <span>
                      ●
                    </span>

                    <span>
                      ●
                    </span>
                  </span>

                  <span>
                    {typingBy ===
                    ownerId
                      ? `${ownerName} is typing...`
                      : typingBy === tenantId || typingBy === agentId
                      ? `${tenantName} is typing...`
                      : "Typing..."}
                  </span>

                </div>
              )}

            <div
              ref={bottomRef}
            />
          </div>

          {/* =================================================
              INPUT
          ================================================= */}

          <div className="puju-chat-composer">

            {/* SELECTED FILE */}

            {image && (
              <div className="puju-chat-composer-file" title={image.name}>
                📷 {image.name}
              </div>
            )}

            <div className="puju-chat-composer-row">

              {/* FILE */}

              <label
                htmlFor="chat-image"
                style={{
                  width:
                    "38px",
                  height:
                    "38px",
                  borderRadius:
                    "50%",
                  display:
                    "flex",
                  alignItems:
                    "center",
                  justifyContent:
                    "center",
                  cursor:
                    "pointer",
                  background:
                    "#1e293b",
                  color:
                    "#93c5fd",
                  fontSize:
                    "18px",
                  flexShrink:
                    0,
                }}
                title="Send image"
              >
                📎
              </label>

              <input
                id="chat-image"
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                onChange={async (e) => {
                  const next = e.target.files?.[0] || null;
                  if (next) {
                    const check = await inspectChatImageFile(next);
                    if (!check.ok) {
                      alert(t("chat.imageRejected"));
                      e.target.value = "";
                      setImage(null);
                      return;
                    }
                  }
                  setImage(next);
                }}
                style={{
                  display:
                    "none",
                }}
              />

              {/* TEXT INPUT */}

              <input
                type="text"
                value={
                  editing
                    ? editText
                    : text
                }
                placeholder={
                  editing
                    ? t("chat.editPlaceholder")
                    : t("chat.placeholder")
                }
                onChange={
                  handleTyping
                }
                onKeyDown={(e) => {
                  if (
                    e.key ===
                      "Enter" &&
                    !e.shiftKey
                  ) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                style={{
                  flex: 1,
                  minWidth:
                    0,
                  border:
                    "none",
                  outline:
                    "none",
                  background:
                    "transparent",
                  color:
                    "#f8fafc",
                  fontSize:
                    "14px",
                  padding:
                    "10px 4px",
                }}
              />

              {/* SEND */}

              <button
                type="button"
                onClick={
                  sendMessage
                }
                disabled={sending}
                aria-busy={sending}
                style={{
                  width:
                    "42px",
                  height:
                    "42px",
                  borderRadius:
                    "50%",
                  border:
                    "none",
                  background:
                    "linear-gradient(135deg,#2563eb,#7c3aed)",
                  color:
                    "#fff",
                  cursor:
                    "pointer",
                  fontSize:
                    "17px",
                  display:
                    "flex",
                  alignItems:
                    "center",
                  justifyContent:
                    "center",
                  flexShrink:
                    0,
                  boxShadow:
                    "0 5px 15px rgba(37,99,235,0.3)",
                }}
                title={
                  editing
                    ? "Save"
                    : "Send"
                }
              >
                {editing
                  ? "✓"
                  : "➤"}
              </button>

            </div>

            {/* EDITING */}

            {editing && (
              <div
                style={{
                  display:
                    "flex",
                  justifyContent:
                    "space-between",
                  alignItems:
                    "center",
                  marginTop:
                    "7px",
                  padding:
                    "0 5px",
                  fontSize:
                    "11px",
                  color:
                    "#93c5fd",
                }}
              >

                <span>
                  ✏️ Editing message
                </span>

                <button
                  onClick={() => {
                    setEditing(
                      false
                    );

                    setEditText(
                      ""
                    );

                    setSelectedMessage(
                      null
                    );
                  }}
                  style={{
                    background:
                      "none",
                    border:
                      "none",
                    color:
                      "#f87171",
                    cursor:
                      "pointer",
                    fontSize:
                      "11px",
                  }}
                >
                  Cancel
                </button>

              </div>
            )}

          </div>
        </div>

        {/* =================================================
            MESSAGE MENU
        ================================================= */}

        {showMenu &&
          selectedMessage && (
            <div
              onClick={() =>
                setShowMenu(
                  false
                )
              }
              style={{
                position:
                  "fixed",
                inset: 0,
                background:
                  "rgba(0,0,0,0.55)",
                display:
                  "flex",
                alignItems:
                  "center",
                justifyContent:
                  "center",
                zIndex:
                  9999,
                padding:
                  "20px",
              }}
            >

              <div
                onClick={(e) =>
                  e.stopPropagation()
                }
                style={{
                  width:
                    "280px",
                  maxWidth:
                    "100%",
                  background:
                    "#111827",
                  border:
                    "1px solid #263244",
                  borderRadius:
                    "18px",
                  padding:
                    "10px",
                  boxShadow:
                    "0 20px 50px rgba(0,0,0,0.45)",
                }}
              >

                {/* COPY */}

                <button
                  onClick={() => {
                    navigator.clipboard.writeText(
                      selectedMessage.text ||
                        ""
                    );

                    setShowMenu(
                      false
                    );
                  }}
                  style={{
                    width:
                      "100%",
                    padding:
                      "13px",
                    border:
                      "none",
                    borderRadius:
                      "12px",
                    background:
                      "transparent",
                    color:
                      "#f8fafc",
                    textAlign:
                      "left",
                    cursor:
                      "pointer",
                    fontSize:
                      "14px",
                  }}
                >
                  📋 Copy message
                </button>

                {/* EDIT */}

                {selectedMessage.senderId ===
                  user?.uid && (
                  <button
                    onClick={() => {
                      setEditing(
                        true
                      );

                      setEditText(
                        selectedMessage.text ||
                          ""
                      );

                      setShowMenu(
                        false
                      );
                    }}
                    style={{
                      width:
                        "100%",
                      padding:
                        "13px",
                      border:
                        "none",
                      borderRadius:
                        "12px",
                      background:
                        "transparent",
                      color:
                        "#f8fafc",
                      textAlign:
                        "left",
                      cursor:
                        "pointer",
                      fontSize:
                        "14px",
                    }}
                  >
                    ✏️ Edit message
                  </button>
                )}

                {/* DELETE MESSAGE */}

                <button
                  onClick={async () => {
                    const ok =
                      window.confirm(
                        "Are you sure you want to delete this message?"
                      );

                    if (!ok)
                      return;

                    try {
                      await updateDoc(
                        doc(
                          db,
                          "conversations",
                          conversationDocId,
                          "messages",
                          selectedMessage.id
                        ),
                        {
                          deletedFor:
                            arrayUnion(
                              user.uid
                            ),
                        }
                      );

                      setShowMenu(
                        false
                      );

                      setSelectedMessage(
                        null
                      );
                    } catch (error) {
                      console.error(
                        "Delete message error:",
                        error
                      );
                    }
                  }}
                  style={{
                    width:
                      "100%",
                    padding:
                      "13px",
                    border:
                      "none",
                    borderRadius:
                      "12px",
                    background:
                      "transparent",
                    color:
                      "#f87171",
                    textAlign:
                      "left",
                    cursor:
                      "pointer",
                    fontSize:
                      "14px",
                  }}
                >
                  🗑 Delete message
                </button>

                {/* CANCEL */}

                <button
                  onClick={() =>
                    setShowMenu(
                      false
                    )
                  }
                  style={{
                    width:
                      "100%",
                    padding:
                      "13px",
                    border:
                      "none",
                    borderRadius:
                      "12px",
                    background:
                      "#1e293b",
                    color:
                      "#cbd5e1",
                    cursor:
                      "pointer",
                    fontSize:
                      "14px",
                    marginTop:
                      "5px",
                  }}
                >
                  Cancel
                </button>

              </div>
            </div>
          )}

      {imageViewer ? (
        <ChatImageViewer
          images={chatImageMessages}
          activeId={imageViewer.messageId}
          originRect={imageViewer.originRect}
          onClose={closeImageViewer}
          onSelect={selectChatImage}
          t={t}
        />
      ) : null}

      </div>
    </div>
  );
}

export default Chat;