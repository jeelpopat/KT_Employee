const INDIA_OFFSET_MS = 330 * 60 * 1000;

const isRecordActive = (announcement) => {
  const status = String(
    announcement?.status ??
    announcement?.publishStatus ??
    announcement?.state ??
    ''
  ).trim().toLowerCase();

  if (status && !['active', 'published', 'live', 'approved'].includes(status)) return false;
  if (announcement?.isActive === false || announcement?.published === false) return false;
  return true;
};

export const parseIndiaWallTime = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }

  const text = String(value).trim();
  if (!text) return null;

  const isoWithZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  if (isoWithZone) {
    const timestamp = new Date(text).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }

  const dateTimeMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dateTimeMatch) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = dateTimeMatch;
    return Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    ) - INDIA_OFFSET_MS;
  }

  const timestamp = new Date(text).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
};

const getEndOfIndiaDate = (timestamp) => {
  const indiaDate = new Date(timestamp + INDIA_OFFSET_MS);
  return Date.UTC(
    indiaDate.getUTCFullYear(),
    indiaDate.getUTCMonth(),
    indiaDate.getUTCDate() + 1
  ) - INDIA_OFFSET_MS;
};

export const getAnnouncementExpiryTimestamp = (announcement) => {
  if (!announcement) return null;

  const explicitExpiry = announcement.expiryAt ||
    announcement.expiryTimeAt ||
    announcement.expiresAt ||
    announcement.expiryDateTime ||
    announcement.endAt;

  if (explicitExpiry) {
    const dateOnly = String(explicitExpiry).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (dateOnly) {
      const [, year, month, day] = dateOnly;
      return Date.UTC(Number(year), Number(month) - 1, Number(day) + 1, 0, 0, 0) - INDIA_OFFSET_MS;
    }
    const parsed = parseIndiaWallTime(explicitExpiry);
    return parsed;
  }

  const expiryDate = announcement.expiryDate ||
    announcement.expiry_date ||
    announcement.expirationDate ||
    announcement.endDate ||
    announcement.validUntil;
  if (!expiryDate) {
    const announcementDate = parseIndiaWallTime(
      announcement.createdAt || announcement.created_at || announcement.date
    );
    return announcementDate === null ? null : getEndOfIndiaDate(announcementDate);
  }

  const dateMatch = String(expiryDate).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!dateMatch) {
    return parseIndiaWallTime(expiryDate);
  }

  const [, year, month, day] = dateMatch;
  let hour = 0;
  let minute = 0;
  const expiryTime = announcement.expiryTime || announcement.expiry_time || announcement.endTime;

  if (expiryTime) {
    const timeMatch = String(expiryTime).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (timeMatch) {
      hour = Number(timeMatch[1]);
      minute = Number(timeMatch[2]);
    } else {
      const timeTimestamp = parseIndiaWallTime(`${year}-${month}-${day} ${expiryTime}`);
      if (timeTimestamp !== null) return timeTimestamp;
    }
  } else {
    // Date-only expiry remains valid through the selected date.
    return Date.UTC(Number(year), Number(month) - 1, Number(day) + 1, 0, 0, 0) - INDIA_OFFSET_MS;
  }

  return Date.UTC(Number(year), Number(month) - 1, Number(day), hour, minute, 0) - INDIA_OFFSET_MS;
};

export const getAnnouncementStartTimestamp = (announcement) => {
  if (!announcement) return null;
  const start = announcement.startAt ||
    announcement.startDateTime ||
    announcement.startDate ||
    announcement.start_date ||
    announcement.validFrom;
  if (!start) return null;

  const time = announcement.startTime || announcement.start_time;
  if (time && /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.test(String(start))) {
    const datePart = String(start).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (datePart) {
      const [, year, month, day] = datePart;
      return parseIndiaWallTime(`${year}-${month}-${day} ${time}`);
    }
  }
  return parseIndiaWallTime(start);
};

export const isAnnouncementVisibleNow = (announcement, now = Date.now()) => {
  if (!isRecordActive(announcement)) return false;

  const start = getAnnouncementStartTimestamp(announcement);
  if (start !== null && now < start) return false;

  const expiry = getAnnouncementExpiryTimestamp(announcement);
  if (expiry !== null && now >= expiry) return false;

  return true;
};

export const filterAndSortAnnouncements = (announcements, now = Date.now()) => {
  if (!Array.isArray(announcements)) return [];
  return announcements
    .filter((announcement) => isAnnouncementVisibleNow(announcement, now))
    .map((announcement, index) => ({ announcement, index }))
    .sort((a, b) => {
      const timestampA = parseIndiaWallTime(a.announcement.createdAt || a.announcement.created_at || a.announcement.date) ?? 0;
      const timestampB = parseIndiaWallTime(b.announcement.createdAt || b.announcement.created_at || b.announcement.date) ?? 0;
      if (timestampB !== timestampA) return timestampB - timestampA;
      return a.index - b.index;
    })
    .map(({ announcement }) => announcement);
};

export const getNextAnnouncementExpiry = (announcements, now = Date.now()) => {
  if (!Array.isArray(announcements)) return null;
  return announcements
    .map((announcement) => getAnnouncementExpiryTimestamp(announcement))
    .filter((timestamp) => timestamp !== null && timestamp > now)
    .sort((a, b) => a - b)[0] ?? null;
};
