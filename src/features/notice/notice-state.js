import { loadNotices, saveNotices } from "../../shared/storage/notice-storage.js";

export function createNoticeState() {
  const state = { notices: loadNotices(), screen: "notice-list", selectedId: "", modal: "", draft: { title: "", content: "", photos: [] }, validation: "", photoValidation: "", scheduleRequested: false, scheduleOption: "", scheduleDate: "", scheduleTime: "", scheduleDisplay: "", scheduleAt: "", scheduleValidation: "", currentPage: 1, openWebMenu: "notice" };
  state.persist = () => saveNotices(state.notices);
  state.refreshNotices = () => { state.notices = loadNotices(); };
  Object.defineProperty(state, "drafts", {
    get: () => state.notices.filter((notice) => notice.status === "draft"),
    set: (drafts) => { state.notices = [...drafts.map((draft) => ({ ...draft, status: "draft" })), ...state.notices.filter((notice) => notice.status !== "draft")]; },
  });
  state.persistDrafts = state.persist;
  state.refreshDrafts = state.refreshNotices;
  Object.assign(state, {
    editingDraftId: "", editingNoticeId: "", draftLoadError: "", dateFilter: "",
    draftSelectionMode: false, selectedDraftIds: [], scheduleContext: "", composeMode: "send", photoBusy: false,
    photoContext: "draft", photoIndex: 0, photoReturn: "", storageError: "", draftDirty: false, readerTab: "unread", resendSelectedMemberIds: [], resendMessage: "", toastMessage: "", toastTimer: null,
  });
  state.selected = () => state.notices.find((notice) => notice.id === state.selectedId);
  return state;
}
