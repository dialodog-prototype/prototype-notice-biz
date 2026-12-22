import { loadNotices, saveNotices, NOTICE_STORAGE_KEY } from "../../shared/storage/notice-storage.js";
import { loadNoticeNotifyPreference, saveNoticeNotifyPreference } from "../../shared/storage/notice-preference-storage.js";
import { isNoticeResendBlocked, sortNoticesByCreation, UNKNOWN_NOTICE_ERROR } from "../../shared/services/notice-service.js";
import { getCurrentNoticeRecipients } from "../../shared/services/notice-members-service.js";
import { DELETED_NOTICE_ALERT } from "./notice-entry.js";

export function createNoticeState() {
  let notices = [];
  let loadError = "";
  try { notices = loadNotices({ strict: true }); }
  catch { loadError = "정보를 불러오지 못했습니다. 다시 시도해 주세요."; }
  const state = { notices, screen: "notice-list", selectedId: "", modal: "", draft: { title: "", content: "", photos: [] }, validation: "", currentPage: 1, openWebMenu: "notice" };
  let baseline = structuredClone(state.notices);
  state.persist = (deliveries = []) => {
    const records = saveNotices(state.notices, baseline, deliveries);
    state.notices = records;
    baseline = structuredClone(records);
    state.storageError = "";
  };
  state.refreshNotices = ({ preserveDeletedDetail = false } = {}) => {
    const latest = loadNotices({ strict: true });
    if (preserveDeletedDetail && state.screen === "notice-detail" && !latest.some((notice) => notice.id === state.selectedId && notice.status === "sent")) return;
    state.notices = latest;
    baseline = structuredClone(state.notices);
  };
  state.observeStorage = (render, shouldRefresh = () => true) => {
    const handleStorage = (event) => {
      if (event.key !== NOTICE_STORAGE_KEY && event.key !== null) return;
      if (!shouldRefresh()) return;
      if (state.screen === "notice-create" || state.screen === "notice-edit") return;
      try {
        state.refreshNotices({ preserveDeletedDetail: true });
        state.selectedDraftIds = state.selectedDraftIds.filter((id) => state.drafts.some((draft) => draft.id === id));
        state.storageError = "";
      } catch {
        state.storageError = UNKNOWN_NOTICE_ERROR;

      }
      render();
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  };
  Object.defineProperty(state, "drafts", {
    get: () => sortNoticesByCreation(state.notices.filter((notice) => notice.status === "draft")),
    set: (drafts) => { state.notices = [...drafts.map((draft) => ({ ...draft, status: "draft" })), ...state.notices.filter((notice) => notice.status !== "draft")]; },
  });
  state.persistDrafts = state.persist;
  state.refreshDrafts = state.refreshNotices;
  const resendAttempts = new Map();
  state.getResendAttemptTime = (noticeId, memberIds) => {
    const key = JSON.stringify([noticeId, [...memberIds].sort()]);
    if (!resendAttempts.has(key)) resendAttempts.set(key, new Date().toISOString());
    return resendAttempts.get(key);
  };
  state.clearResendAttempt = (noticeId, memberIds) => resendAttempts.delete(JSON.stringify([noticeId, [...memberIds].sort()]));
  state.resendToSelectedMembers = (noticeId, members, { alimtalkRequested = false } = {}) => {
    state.storageError = "";
    try { state.refreshNotices(); }
    catch {
      state.resendMessage = UNKNOWN_NOTICE_ERROR;
      return false;
    }
    const notice = state.notices.find((item) => item.id === noticeId && item.status === "sent");
    if (!notice) {
      state.modal = DELETED_NOTICE_ALERT;
      return;
    }
    const selectedIds = new Set(state.resendSelectedMemberIds);
    const now = Date.now();
    const recipientIds = getCurrentNoticeRecipients(notice, members).filter(({ id }) => selectedIds.has(id)
      && !notice.readAtByMemberId?.[id] && !isNoticeResendBlocked(notice, id, now)).map(({ id }) => id);
    if (!recipientIds.length) {
      state.resendSelectedMemberIds = [];
      state.resendMessage = "재전송할 수 있는 회원이 없습니다.";
      return;
    }
    const previousSentAtByMemberId = notice.sentAtByMemberId;
    const sentAt = state.getResendAttemptTime(noticeId, recipientIds);
    notice.sentAtByMemberId = { ...previousSentAtByMemberId, ...Object.fromEntries(recipientIds.map((id) => [id, sentAt])) };
    try {
      state.persist([{ notice, recipientIds, deliveryReason: "resend", sentAt, alimtalkRequested }]);
      state.clearResendAttempt(noticeId, recipientIds);
      state.resendSelectedMemberIds = [];
      state.resendMessage = "";
    } catch {
      notice.sentAtByMemberId = previousSentAtByMemberId;
      state.resendMessage = UNKNOWN_NOTICE_ERROR;
      return false;
    }
  };
  state.setNotifyOnPublish = (enabled) => {
    state.notifyOnPublish = Boolean(enabled);
    try { saveNoticeNotifyPreference(state.notifyOnPublish); }
    catch { /* Keep the current selection available for this publication. */ }
  };
  Object.assign(state, {
    storageErrorVersion: 0,
    resendConfirmOpen: false,
    editingDraftId: "", editingNoticeId: "", draftLoadError: "", searchQuery: "", searchComposing: false,
    draftSelectionMode: false, selectedDraftIds: [], photoBusy: false,
    photoContext: "draft", photoIndex: 0, photoReturn: "", storageError: loadError, draftDirty: false, readerTab: "unread", resendSelectedMemberIds: [], resendMessage: "", toastMessage: "", toastTimer: null,
    notifyOnPublish: loadNoticeNotifyPreference(), submitting: false, submissionComplete: false, submissionPromise: null,
    photoToastMessage: "", photoToastTimer: null,
  });
  let storageError = state.storageError;
  Object.defineProperty(state, "storageError", {
    get: () => storageError,
    set(message) {
      storageError = message;
      state.storageErrorVersion += 1;
    },
  });
  state.selected = () => state.notices.find((notice) => notice.id === state.selectedId && ["sent", "draft"].includes(notice.status));
  return state;
}
