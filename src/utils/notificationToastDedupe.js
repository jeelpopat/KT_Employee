const NOTIFICATION_REPEAT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_STORED_NOTIFICATION_KEYS = 100;

export const getNotificationContentKey = (notification, fallbackTitle = '') => {
  const title = String(notification?.title || fallbackTitle).trim().replace(/\s+/g, ' ').toLowerCase();
  const message = String(notification?.message || 'You have a new update.').trim().replace(/\s+/g, ' ').toLowerCase();
  const value = `${title}|${message}`;
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }

  return `content-${(hash >>> 0).toString(36)}`;
};

export const shouldShowNotificationToast = ({
  notification,
  fallbackTitle,
  userId,
  storage,
  now = Date.now(),
}) => {
  const key = getNotificationContentKey(notification, fallbackTitle);
  const storageKey = `kt_recent_notification_toasts_${userId || 'current-user'}`;
  let storedEntries = {};

  try {
    const storedValue = storage.getItem(storageKey);
    if (storedValue) {
      const parsed = JSON.parse(storedValue);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        storedEntries = parsed;
      }
    }
  } catch (error) {
    console.warn('Could not read recent notification toast history:', error);
    return true;
  }

  const cutoff = now - NOTIFICATION_REPEAT_WINDOW_MS;
  const recentEntries = Object.fromEntries(
    Object.entries(storedEntries)
      .filter(([, timestamp]) => Number.isFinite(timestamp) && timestamp > cutoff && timestamp <= now)
      .sort(([, firstTime], [, secondTime]) => secondTime - firstTime)
      .slice(0, MAX_STORED_NOTIFICATION_KEYS)
  );
  const wasRecentlyShown = Object.prototype.hasOwnProperty.call(recentEntries, key);

  if (!wasRecentlyShown) {
    recentEntries[key] = now;
  }

  try {
    storage.setItem(storageKey, JSON.stringify(recentEntries));
  } catch (error) {
    console.warn('Could not save recent notification toast history:', error);
  }

  return !wasRecentlyShown;
};
