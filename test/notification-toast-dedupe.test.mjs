import assert from 'node:assert/strict';
import {
  getNotificationContentKey,
  shouldShowNotificationToast,
} from '../src/utils/notificationToastDedupe.js';

const createStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
};

const storage = createStorage();
const notification = {
  _id: 'first-id',
  title: 'Geofence checkout verification pending',
  message: 'No fresh GPS update is available for Patel Raj.',
};

assert.equal(shouldShowNotificationToast({
  notification,
  fallbackTitle: 'Kevalon Notification',
  userId: 'user-1',
  storage,
  now: 1_000_000,
}), true);

assert.equal(shouldShowNotificationToast({
  notification: { ...notification, _id: 'different-id', message: '  No fresh GPS update is available for Patel Raj. ' },
  fallbackTitle: 'Kevalon Notification',
  userId: 'user-1',
  storage,
  now: 1_000_001,
}), false);

assert.equal(shouldShowNotificationToast({
  notification,
  fallbackTitle: 'Kevalon Notification',
  userId: 'user-2',
  storage,
  now: 1_000_001,
}), true);

assert.equal(shouldShowNotificationToast({
  notification,
  fallbackTitle: 'Kevalon Notification',
  userId: 'user-1',
  storage,
  now: 1_000_000 + 24 * 60 * 60 * 1000 + 1,
}), true);

assert.notEqual(
  getNotificationContentKey(notification, 'Kevalon Notification'),
  getNotificationContentKey({ ...notification, message: 'A new GPS update is available.' }, 'Kevalon Notification')
);

console.log('Notification toast duplicate suppression checks passed.');
