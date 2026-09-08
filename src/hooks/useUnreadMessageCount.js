import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  createArrivalGuard,
  shouldIgnoreEmptyCacheSnapshot,
} from "../utils/activityCounts";
import { logFirebaseError } from "../utils/firebaseError";
import { playMessageReceivedSound } from "../utils/notificationSound";
import { createParticipantUnreadTracker } from "../utils/unreadMessages";

export const UnreadMessagesContext = createContext(null);

export function useUnreadMessageCountSource(user) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadByConversation, setUnreadByConversation] = useState({});
  const trackerRef = useRef(null);
  const soundsArmedRef = useRef(false);

  useEffect(() => {
    if (!user) {
      trackerRef.current?.dispose();
      trackerRef.current = null;
      setUnreadCount(0);
      setUnreadByConversation({});
      return;
    }

    const arrivalGuard = createArrivalGuard();
    soundsArmedRef.current = false;
    const armTimer = setTimeout(() => {
      soundsArmedRef.current = true;
    }, 1200);

    const tracker = createParticipantUnreadTracker({
      currentUserId: user.uid,
      subscribeUnread: (conversationId, onDocs) => {
        const unreadQuery = query(
          collection(db, "conversations", conversationId, "messages"),
          where("receiverId", "==", user.uid),
          where("read", "==", false)
        );

        const unsubscribe = onSnapshot(
          unreadQuery,
          (snapshot) => {
            if (shouldIgnoreEmptyCacheSnapshot(
              snapshot,
              arrivalGuard.isPrimed(conversationId)
            )) {
              return;
            }

            const arrived = arrivalGuard.take(
              conversationId,
              snapshot.docs.map((messageDoc) => messageDoc.id),
              { firstSnapshotIsNew: soundsArmedRef.current }
            );
            if (arrived.length > 0) {
              playMessageReceivedSound();
            }

            onDocs(
              snapshot.docs.map((messageDoc) => ({
                conversationId,
                data: messageDoc.data(),
              }))
            );
          },
          (error) => {
            logFirebaseError(
              `useUnreadMessageCount.messages.${conversationId}`,
              error
            );
          }
        );

        return () => {
          arrivalGuard.forget(conversationId);
          unsubscribe();
        };
      },
      onChange: ({ total, counts }) => {
        setUnreadCount(total);
        setUnreadByConversation(counts);
      },
    });

    trackerRef.current = tracker;

    const ownerMap = new Map();
    const tenantMap = new Map();
    const agentMap = new Map();

    const publishConversations = () => {
      tracker.syncConversations(
        Object.fromEntries(
          new Map([
            ...ownerMap.entries(),
            ...tenantMap.entries(),
            ...agentMap.entries(),
          ])
        )
      );
    };

    const unsubscribeOwner = onSnapshot(
      query(
        collection(db, "conversations"),
        where("ownerId", "==", user.uid)
      ),
      (snapshot) => {
        ownerMap.clear();
        snapshot.docs.forEach((conversationDoc) => {
          ownerMap.set(conversationDoc.id, conversationDoc.data());
        });
        publishConversations();
      },
      (error) => {
        logFirebaseError("useUnreadMessageCount.ownerConversations", error);
      }
    );

    const unsubscribeTenant = onSnapshot(
      query(
        collection(db, "conversations"),
        where("tenantId", "==", user.uid)
      ),
      (snapshot) => {
        tenantMap.clear();
        snapshot.docs.forEach((conversationDoc) => {
          tenantMap.set(conversationDoc.id, conversationDoc.data());
        });
        publishConversations();
      },
      (error) => {
        logFirebaseError("useUnreadMessageCount.tenantConversations", error);
      }
    );

    const unsubscribeAgent = onSnapshot(
      query(
        collection(db, "conversations"),
        where("agentId", "==", user.uid)
      ),
      (snapshot) => {
        agentMap.clear();
        snapshot.docs.forEach((conversationDoc) => {
          agentMap.set(conversationDoc.id, conversationDoc.data());
        });
        publishConversations();
      },
      (error) => {
        logFirebaseError("useUnreadMessageCount.agentConversations", error);
      }
    );

    return () => {
      clearTimeout(armTimer);
      soundsArmedRef.current = false;
      unsubscribeOwner();
      unsubscribeTenant();
      unsubscribeAgent();
      tracker.dispose();
      arrivalGuard.reset();
      setUnreadCount(0);
      setUnreadByConversation({});
      if (trackerRef.current === tracker) {
        trackerRef.current = null;
      }
    };
  }, [user]);

  return { unreadCount, unreadByConversation };
}

export function useUnreadMessageCount(user) {
  const shared = useContext(UnreadMessagesContext);
  const local = useUnreadMessageCountSource(shared ? null : user);

  return shared || local;
}
