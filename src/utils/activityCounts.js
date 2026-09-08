export function isUnreadNotification(notification) {
  return Boolean(notification) && notification.read !== true;
}

export function countUnreadNotifications(notifications) {
  if (!Array.isArray(notifications)) {
    return 0;
  }

  return notifications.filter(isUnreadNotification).length;
}

export function createArrivalGuard() {
  const primed = new Set();
  const seen = new Map();

  return {
    isPrimed(key) {
      return primed.has(key);
    },
    take(key, ids, options = {}) {
      const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
      const current = new Set(list);

      if (!primed.has(key)) {
        primed.add(key);
        seen.set(key, current);
        return options.firstSnapshotIsNew ? list : [];
      }

      const previous = seen.get(key) || new Set();
      const arrived = list.filter((id) => !previous.has(id));
      seen.set(key, current);
      return arrived;
    },
    forget(key) {
      primed.delete(key);
      seen.delete(key);
    },
    reset() {
      primed.clear();
      seen.clear();
    },
  };
}

export function shouldIgnoreEmptyCacheSnapshot(snapshot, primed) {
  return !primed && Boolean(snapshot?.metadata?.fromCache) && snapshot.empty;
}

