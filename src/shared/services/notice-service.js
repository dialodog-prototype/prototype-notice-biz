import {
  DEFAULT_NOTICE_BUSINESS,
  DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS,
} from "../constants/default-notice-members.js";

export function validateNotice(draft) {
  return draft.title.trim() ? "" : "공지 제목을 입력해 주세요.";
}

export function createNotice(draft, status = "sent") {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: draft.title.trim(),
    content: draft.content.trim(),
    photos: (draft.photos || []).map((photo) => ({ name: photo.name, previewUrl: photo.previewUrl || "" })),
    businessId: DEFAULT_NOTICE_BUSINESS.id,
    businessName: DEFAULT_NOTICE_BUSINESS.name,
    recipientMemberIds: [...DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS],
    status,
    createdAt: now,
    updatedAt: now,
  };
}
