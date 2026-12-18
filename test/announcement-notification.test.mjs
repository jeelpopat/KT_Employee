import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/utils/announcementUtils.js', import.meta.url), 'utf8');
const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const dateOnly = module.filterAndSortAnnouncements([
  { title: 'A', status: 'published', createdAt: '2026-12-18T10:00:00+05:30', expiryDate: '2026-12-20' },
], Date.UTC(2026, 11, 20, 18, 29, 59));
assert.equal(dateOnly.length, 1);
assert.equal(module.filterAndSortAnnouncements([
  { title: 'A', status: 'published', createdAt: '2026-12-18T10:00:00+05:30', expiryDate: '2026-12-20' },
], Date.UTC(2026, 11, 20, 18, 30, 1)).length, 0);

const defaultExpiryAnnouncement = {
  title: 'Default expiry',
  status: 'published',
  createdAt: '2026-12-18T10:00:00+05:30',
};
assert.equal(module.filterAndSortAnnouncements(
  [defaultExpiryAnnouncement],
  Date.UTC(2026, 11, 18, 18, 29, 59)
).length, 1);
assert.equal(module.filterAndSortAnnouncements(
  [defaultExpiryAnnouncement],
  Date.UTC(2026, 11, 18, 18, 30, 0)
).length, 0);

const explicitTime = module.filterAndSortAnnouncements([
  { title: 'A', status: 'active', createdAt: '2026-12-18T10:00:00+05:30', expiryDate: '2026-12-20', expiryTime: '17:00' },
], Date.UTC(2026, 11, 20, 11, 29, 59));
assert.equal(explicitTime.length, 1);

const sorted = module.filterAndSortAnnouncements([
  { title: 'A', status: 'active', createdAt: '2026-12-18T10:00:00+05:30' },
  { title: 'D', status: 'active', createdAt: '2026-12-18T13:00:00+05:30' },
  { title: 'C', status: 'active', createdAt: '2026-12-18T12:00:00+05:30' },
], Date.UTC(2026, 11, 18, 12, 0, 0));
assert.deepEqual(sorted.map((item) => item.title), ['D', 'C', 'A']);

const navigationSource = await readFile(new URL('../src/utils/notificationNavigation.js', import.meta.url), 'utf8');
assert.match(navigationSource, /type\.includes\('LEAVE'\)/);
assert.match(navigationSource, /TEAM_LEAD/);

console.log('Announcement visibility/sorting and notification mapping tests passed.');
