import { DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS } from "../constants/default-notice-members.js";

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

export function loadNoticePushNotifications() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(NOTICE_PUSH_STORAGE_KEY) || "[]");
    return (Array.isArray(parsed) ? parsed : [])
      .filter((record) => record && typeof record === "object")
      .map(normalizePushNotification);
  } catch {
    return [];
  }
}

export function saveNoticePushNotifications(records) {
  window.localStorage.setItem(NOTICE_PUSH_STORAGE_KEY, JSON.stringify(records));
}

export function createNoticePushNotifications(notice, recipientIds = DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS, deliveryReason = "initial", sentAt = new Date().toISOString()) {
  const records = loadNoticePushNotifications();
  const resolvedRecipientIds = Array.isArray(recipientIds) && recipientIds.length
    ? recipientIds
    : DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS;
  const existingInitialRecipients = new Set(records
    .filter((record) => record.deliveryReason === "initial" && record.metadata.noticeId === notice.id)
    .map((record) => record.recipientId));
  const created = [...new Set(resolvedRecipientIds)].filter(Boolean)
    .filter((recipientId) => deliveryReason === "resend" || !existingInitialRecipients.has(recipientId))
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
  if (created.length) saveNoticePushNotifications([...records, ...created]);
  return created;
}
