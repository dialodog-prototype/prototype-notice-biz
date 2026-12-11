import {
  DEFAULT_NOTICE_BUSINESS,
  DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS,
} from "../constants/default-notice-members.js";

export const NOTICE_RESEND_COOLDOWN_HOURS = 24;
const NOTICE_RESEND_COOLDOWN_MS = NOTICE_RESEND_COOLDOWN_HOURS * 60 * 60 * 1000;

export function getNoticeSentAt(notice, memberId) {
  return notice.sentAtByMemberId?.[memberId] || "";
}

export function sortNoticesByCreation(notices) {
  return [...notices].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function hasNoticeDraftValues(draft) {
  return Boolean(draft.title.trim() || draft.content.trim() || draft.photos?.length);
}

export function isNoticeResendBlocked(notice, memberId, now = Date.now()) {
  const sentAt = Date.parse(getNoticeSentAt(notice, memberId));
  return Number.isFinite(sentAt) && sentAt >= now - NOTICE_RESEND_COOLDOWN_MS;
}

export function validateNotice(draft) {
  return draft.title.trim() ? "" : "공지 제목을 입력해 주세요.";
}

export const UNKNOWN_NOTICE_ERROR = "알 수 없는 오류가 발생했습니다. 다시 시도해 주세요.";

export function noticeSaveErrorMessage(error) {
  if (error?.name === "QuotaExceededError") return "브라우저 저장 공간이 부족합니다. 첨부 사진의 용량을 줄인 뒤 다시 시도해 주세요.";
  if (error?.name === "SecurityError") return "브라우저에서 데이터 저장이 차단되었습니다. 저장소 설정을 확인한 뒤 다시 시도해 주세요.";
  if (error instanceof SyntaxError) return "저장된 데이터를 읽지 못했습니다. 데이터 상태를 확인한 뒤 다시 시도해 주세요.";
  return UNKNOWN_NOTICE_ERROR;
}

export function createNotice(draft) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: draft.title.trim(),
    content: draft.content.trim(),
    photos: (draft.photos || []).map((photo) => ({ name: photo.name, size: photo.size, previewUrl: photo.previewUrl || "" })),
    businessId: DEFAULT_NOTICE_BUSINESS.id,
    businessName: DEFAULT_NOTICE_BUSINESS.name,
    recipientMemberIds: [...DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS],
    status: "sent",
    createdAt: now,
    updatedAt: now,
  };
}
