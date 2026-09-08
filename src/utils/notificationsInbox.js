import { query, where } from "firebase/firestore";
import {
  BROADCAST_NOTIFICATION_SOURCE,
  broadcastNotificationRequiresHouseId,
} from "../../functions/lib/policy.js";
import { CHAT_NOTIFICATION_SOURCE } from "../../functions/lib/chatNotifications.js";
import { countUnreadNotifications } from "./activityCounts.js";

export {
  BROADCAST_NOTIFICATION_SOURCE,
  broadcastNotificationRequiresHouseId,
  CHAT_NOTIFICATION_SOURCE,
};

export function isOwnedNotification(notification, uid) {
  return Boolean(uid) && String(notification?.userId || "").trim() === String(uid);
}

export function filterNotificationsForUser(notifications, uid) {
  if (!uid || !Array.isArray(notifications)) {
    return [];
  }
  return notifications.filter((item) => isOwnedNotification(item, uid));
}

export function notificationCreatedAtMs(notification) {
  const value = notification?.createdAt;
  if (!value) {
    return 0;
  }
  if (typeof value.toMillis === "function") {
    return value.toMillis();
  }
  if (typeof value.toDate === "function") {
    return value.toDate().getTime();
  }
  if (typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortNotificationsNewestFirst(notifications) {
  return [...(notifications || [])].sort(
    (left, right) => notificationCreatedAtMs(right) - notificationCreatedAtMs(left)
  );
}

export function ownedNotificationsQuery(collectionRef, uid) {
  return query(collectionRef, where("userId", "==", uid));
}

export function countOwnedUnreadNotifications(notifications, uid) {
  return countUnreadNotifications(filterNotificationsForUser(notifications, uid));
}

export function inboxIncludesBroadcast(notifications, uid) {
  return filterNotificationsForUser(notifications, uid).some(
    (item) => item?.source === BROADCAST_NOTIFICATION_SOURCE
  );
}
