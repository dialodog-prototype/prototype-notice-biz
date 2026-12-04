import { isNoticeDraftExpired } from "../services/notice-draft-service.js";
import { saveNoticePushDeliveries } from "./notice-push-storage.js";
import { writeVerifiedCollection } from "./verified-storage.js";
import {
  DEFAULT_NOTICE_BUSINESS,
  DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS,
} from "../constants/default-notice-members.js";

export const NOTICE_STORAGE_KEY = "prototype-notice-biz:notices";
const NOTICE_DRAFT_STORAGE_KEY = "prototype-notice-biz:notice-drafts";
const LEGACY_NOTICE_DRAFT_KEY = "prototype-notice-biz:notice-draft";

export function loadNotices({ strict = false } = {}) {
  try {
    const notices = JSON.parse(window.localStorage.getItem(NOTICE_STORAGE_KEY) || "[]");
    if (!Array.isArray(notices)) throw new Error("Invalid notice collection");
    const stored = notices;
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
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

export function saveNotices(notices, baseline = [], deliveries = []) {
  const latest = loadNotices({ strict: true });
  const previous = new Map(baseline.map((notice) => [notice.id, notice]));
  const localIds = new Set(notices.map((notice) => notice.id));
  const deletedIds = new Set(baseline.filter((notice) => !localIds.has(notice.id)).map((notice) => notice.id));
  const changed = notices.filter((notice) => JSON.stringify(notice) !== JSON.stringify(previous.get(notice.id)))
    .map((notice) => ({ ...notice, updatedAt: new Date().toISOString() }));
  const changedById = new Map(changed.map((notice) => [notice.id, notice]));
  const latestIds = new Set(latest.map((notice) => notice.id));
  const records = [...changed.filter((notice) => !latestIds.has(notice.id)), ...latest.filter((notice) => !deletedIds.has(notice.id)).map((notice) => changedById.get(notice.id) || notice)]
    .filter((notice) => notice.status !== "draft" || !isNoticeDraftExpired(notice));
  writeVerifiedCollection(NOTICE_STORAGE_KEY, records);
  try {
    const sent = saveNoticePushDeliveries(deliveries);
    if (sent.length && deliveries.every((delivery) => delivery.deliveryReason !== "resend")) {
      const withSendTimes = records.map((notice) => {
        const pushes = sent.filter((push) => push.metadata.noticeId === notice.id);
        return pushes.length ? { ...notice, sentAtByMemberId: { ...notice.sentAtByMemberId, ...Object.fromEntries(pushes.map((push) => [push.recipientId, push.sentAt])) } } : notice;
      });
      try { writeVerifiedCollection(NOTICE_STORAGE_KEY, withSendTimes); return withSendTimes; }
      catch { /* Registration already succeeded; delivery bookkeeping cannot undo it. */ }
    }
  }
  catch (error) {
    const resends = deliveries.filter((delivery) => delivery.deliveryReason === "resend");
    if (!resends.length) return records;
    restoreFailedResendTimes(resends, latest, changedById);
    throw error;
  }
  return records;
}

function restoreFailedResendTimes(resends, previousRecords, changedById) {
  // A later write may have changed or deleted the same notice, or saved another one.
  const current = loadNotices({ strict: true });
  const previousById = new Map(previousRecords.map((notice) => [notice.id, notice]));
  const restoredById = new Map();
  for (const { notice, recipientIds, sentAt } of resends) {
    const before = previousById.get(notice.id);
    const attempted = changedById.get(notice.id);
    const stored = restoredById.get(notice.id) || current.find((record) => record.id === notice.id);
    if (!before || !attempted || !stored) continue;
    const sentAtByMemberId = { ...stored.sentAtByMemberId };
    let changed = false;
    for (const memberId of recipientIds) {
      const previousTime = before.sentAtByMemberId?.[memberId];
      if (previousTime === sentAt || attempted.sentAtByMemberId?.[memberId] !== sentAt || sentAtByMemberId[memberId] !== sentAt) continue;
      if (previousTime === undefined) delete sentAtByMemberId[memberId];
      else sentAtByMemberId[memberId] = previousTime;
      changed = true;
    }
    if (!changed) continue;
    const restored = { ...stored, sentAtByMemberId };
    if (!Object.hasOwn(before, "sentAtByMemberId") && !Object.keys(sentAtByMemberId).length) delete restored.sentAtByMemberId;
    if (JSON.stringify(stored) === JSON.stringify(attempted)) restored.updatedAt = before.updatedAt;
    restoredById.set(notice.id, restored);
  }
  if (restoredById.size) writeVerifiedCollection(NOTICE_STORAGE_KEY, current.map((notice) => restoredById.get(notice.id) || notice));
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
  const { readMemberIds: _readMemberIds, ...notice } = record;
  return {
    ...notice,
    id: record.id || crypto.randomUUID(),
    status,
    photos: record.photos || [],
    businessId: record.businessId || DEFAULT_NOTICE_BUSINESS.id,
    businessName: record.businessName || DEFAULT_NOTICE_BUSINESS.name,
    recipientMemberIds: Array.isArray(record.recipientMemberIds) ? record.recipientMemberIds : [...DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS],
    readAtByMemberId: record.readAtByMemberId && typeof record.readAtByMemberId === "object" ? record.readAtByMemberId : {},
    createdAt: record.createdAt || record.savedAt || record.updatedAt || new Date().toISOString(),
    updatedAt: record.updatedAt || record.savedAt || record.createdAt || new Date().toISOString(),
    savedAt: status === "draft" ? (record.savedAt || new Date().toISOString()) : record.savedAt,
  };
}
