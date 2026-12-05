import { DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS } from "../constants/default-notice-members.js";
import { writeVerifiedCollection } from "./verified-storage.js";

export const NOTICE_PUSH_STORAGE_KEY = "prototype-notice-biz:notice-push-notifications";

function normalizePushNotification(record) {
  return {
    id: record.id || crypto.randomUUID(),
    notificationType: "notice",
    deliveryReason: record.deliveryReason === "resend" ? "resend" : "initial",
    senderType: "business",
    senderId: record.senderId || "",
    senderName: record.senderName || "",
    recipientType: "membership",
    recipientId: record.recipientId || "",
    title: record.title || "",
    body: record.body || "",
    metadata: record.metadata && typeof record.metadata === "object" ? { ...record.metadata } : {},
    sentAt: record.sentAt || new Date().toISOString(),
    displayedAt: record.displayedAt || null,
    openedAt: record.openedAt || null,
  };
}

export function loadNoticePushNotifications({ strict = false } = {}) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(NOTICE_PUSH_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) throw new Error("Invalid push collection");
    return parsed
      .filter((record) => record && typeof record === "object")
      .map(normalizePushNotification);
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

export function saveNoticePushNotifications(records) {
  writeVerifiedCollection(NOTICE_PUSH_STORAGE_KEY, records);
}

export function createNoticePushNotifications(notice, recipientIds = DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS, deliveryReason = "initial", sentAt = new Date().toISOString()) {
  return saveNoticePushDeliveries([{ notice, recipientIds, deliveryReason, sentAt }]);
}

export function saveNoticePushDeliveries(deliveries) {
  if (!deliveries.length) return [];
  const records = loadNoticePushNotifications({ strict: true });
  const created = [];
  for (const { notice, recipientIds, deliveryReason = "initial", sentAt = new Date().toISOString() } of deliveries) {
    const batch = buildNoticePushRecords(records, notice, recipientIds, deliveryReason, sentAt);
    records.push(...batch);
    created.push(...batch);
  }
  if (created.length) saveNoticePushNotifications(records);
  return created;
}

function buildNoticePushRecords(records, notice, recipientIds, deliveryReason, sentAt) {
  const resolvedRecipientIds = Array.isArray(recipientIds) && recipientIds.length
    ? recipientIds
    : DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS;
  const existingInitialRecipients = new Set(records
    .filter((record) => record.deliveryReason === "initial" && record.metadata.noticeId === notice.id)
    .map((record) => record.recipientId));
  return [...new Set(resolvedRecipientIds)].filter(Boolean)
    .filter((recipientId) => deliveryReason === "initial" ? !existingInitialRecipients.has(recipientId) : !records.some((record) => record.deliveryReason === "resend" && record.metadata.noticeId === notice.id && record.recipientId === recipientId && record.sentAt === sentAt))
    .map((recipientId) => normalizePushNotification({
      id: crypto.randomUUID(),
      deliveryReason,
      senderId: notice.businessId,
      senderName: notice.businessName,
      recipientId,
      title: notice.title,
      body: notice.content,
      metadata: {
        noticeId: notice.id,
        businessId: notice.businessId,
        targetPath: `notice-detail.html?id=${encodeURIComponent(notice.id)}`,
      },
      sentAt,
    }));
}
