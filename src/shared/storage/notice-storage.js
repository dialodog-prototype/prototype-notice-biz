import { isNoticeDraftExpired } from "../services/notice-draft-service.js";
import {
  DEFAULT_NOTICE_BUSINESS,
  DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS,
} from "../constants/default-notice-members.js";

const NOTICE_STORAGE_KEY = "prototype-notice-biz:notices";
const NOTICE_DRAFT_STORAGE_KEY = "prototype-notice-biz:notice-drafts";
const LEGACY_NOTICE_DRAFT_KEY = "prototype-notice-biz:notice-draft";

export function loadNotices() {
  try {
    const notices = JSON.parse(window.localStorage.getItem(NOTICE_STORAGE_KEY) || "[]");
    const stored = Array.isArray(notices) ? notices : [];
    const legacyDrafts = loadLegacyDrafts();
    const records = [
      ...stored.map((notice) => normalizeNotice(notice)),
      ...legacyDrafts.map((draft) => normalizeNotice(draft, "draft")),
    ].filter((notice) => notice.status !== "draft" || !isNoticeDraftExpired(notice));
    const migrated = legacyDrafts.length > 0 || stored.length !== records.length || records.some((notice, index) => JSON.stringify(notice) !== JSON.stringify(stored[index]));
    if (migrated) {
      try {
        window.localStorage.setItem(NOTICE_STORAGE_KEY, JSON.stringify(records));
        window.localStorage.removeItem(NOTICE_DRAFT_STORAGE_KEY);
        window.localStorage.removeItem(LEGACY_NOTICE_DRAFT_KEY);
      } catch { /* Keep readable legacy records available when migration cannot persist. */ }
    }
    return records;
  } catch {
    return [];
  }
}

export function saveNotices(notices) {
  window.localStorage.setItem(NOTICE_STORAGE_KEY, JSON.stringify(notices.filter((notice) => notice.status !== "draft" || !isNoticeDraftExpired(notice))));
}

export function loadNoticeDrafts() {
  return loadNotices().filter((notice) => notice.status === "draft");
}

function loadLegacyDrafts() {
  try {
    const value = JSON.parse(window.localStorage.getItem(NOTICE_DRAFT_STORAGE_KEY) || "[]");
    const drafts = (Array.isArray(value) ? value : []).filter((draft) => draft && typeof draft === "object").map((draft) => ({ ...draft, id: draft.id || crypto.randomUUID(), photos: draft.photos || [] }));
    const legacy = JSON.parse(window.localStorage.getItem(LEGACY_NOTICE_DRAFT_KEY) || "null");
    if (legacy && typeof legacy === "object") drafts.unshift({ ...legacy, id: crypto.randomUUID(), savedAt: legacy.savedAt || new Date().toISOString(), photos: legacy.photos || [] });
    return drafts.filter((draft) => !isNoticeDraftExpired(draft));
  } catch { return []; }
}

function normalizeNotice(record, fallbackStatus = "") {
  const status = record.status || fallbackStatus || (record.scheduledAt ? "scheduled" : "sent");
  return {
    ...record,
    id: record.id || crypto.randomUUID(),
    status,
    photos: record.photos || [],
    businessId: record.businessId || DEFAULT_NOTICE_BUSINESS.id,
    businessName: record.businessName || DEFAULT_NOTICE_BUSINESS.name,
    recipientMemberIds: Array.isArray(record.recipientMemberIds) ? record.recipientMemberIds : [...DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS],
    readMemberIds: Array.isArray(record.readMemberIds) ? record.readMemberIds : [],
    readAtByMemberId: record.readAtByMemberId && typeof record.readAtByMemberId === "object" ? record.readAtByMemberId : {},
    updatedAt: record.updatedAt || record.savedAt || record.createdAt || new Date().toISOString(),
    savedAt: status === "draft" ? (record.savedAt || new Date().toISOString()) : record.savedAt,
  };
}
