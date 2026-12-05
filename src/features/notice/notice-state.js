import { loadNotices, saveNotices, NOTICE_STORAGE_KEY } from "../../shared/storage/notice-storage.js";
import { loadNoticeNotifyPreference, saveNoticeNotifyPreference } from "../../shared/storage/notice-preference-storage.js";
import { sortNoticesByCreation } from "../../shared/services/notice-service.js";

export function createNoticeState() {
  let notices = [];
  let loadError = "";
  try { notices = loadNotices({ strict: true }); }
  catch { loadError = "정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."; }
  const state = { notices, screen: "notice-list", selectedId: "", modal: "", draft: { title: "", content: "", photos: [] }, validation: "", photoValidation: "", currentPage: 1, openWebMenu: "notice" };
  let baseline = structuredClone(state.notices);
  state.persist = (deliveries = []) => {
    const records = saveNotices(state.notices, baseline, deliveries);
    state.notices = records;
    baseline = structuredClone(records);
    state.storageError = "";
  };
  state.refreshNotices = () => {
    state.notices = loadNotices({ strict: true });
    baseline = structuredClone(state.notices);
  };
  state.observeStorage = (render) => {
    const handleStorage = (event) => {
      if (event.key !== NOTICE_STORAGE_KEY && event.key !== null) return;
      if (state.screen === "notice-create" || state.screen === "notice-edit") return;
      try {
        state.refreshNotices();
        state.selectedDraftIds = state.selectedDraftIds.filter((id) => state.drafts.some((draft) => draft.id === id));
        if (state.screen === "notice-detail" && !state.selected()) state.modal = "";
        state.storageError = "";
      } catch { state.storageError = "최신 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."; }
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
  state.setNotifyOnPublish = (enabled) => {
    state.notifyOnPublish = Boolean(enabled);
    state.preferenceError = "";
    try { saveNoticeNotifyPreference(state.notifyOnPublish); }
    catch { state.preferenceError = "알림톡 설정을 저장하지 못했습니다. 이번 등록에는 선택한 설정이 적용됩니다."; }
  };
  Object.assign(state, {
    editingDraftId: "", editingNoticeId: "", draftLoadError: "", searchQuery: "", searchComposing: false,
    draftSelectionMode: false, selectedDraftIds: [], composeMode: "send", photoBusy: false,
    photoContext: "draft", photoIndex: 0, photoReturn: "", storageError: loadError, draftDirty: false, readerTab: "unread", resendSelectedMemberIds: [], resendMessage: "", toastMessage: "", toastTimer: null,
    notifyOnPublish: loadNoticeNotifyPreference(), preferenceError: "", submitting: false, submissionComplete: false, submissionPromise: null,
    photoToastMessage: "", photoToastTimer: null,
  });
  state.selected = () => state.notices.find((notice) => notice.id === state.selectedId && ["sent", "draft"].includes(notice.status));
  return state;
}
