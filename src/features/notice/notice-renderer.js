import { canOpenNotice, DELETED_NOTICE_ALERT } from "./notice-entry.js";
import { loadNotices } from "../../shared/storage/notice-storage.js";
import { DEFAULT_NOTICE_MEMBERS, DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS } from "../../shared/constants/default-notice-members.js";
import { getNoticeReaders as getReaders, getNoticeReadRate } from "../../shared/services/notice-members-service.js";
import { getNoticeSentAt, isNoticeResendBlocked, NOTICE_RESEND_COOLDOWN_HOURS, noticeSaveErrorMessage, sortNoticesByCreation, hasNoticeDraftValues, UNKNOWN_NOTICE_ERROR } from "../../shared/services/notice-service.js";
import { getBulkDraftPublishErrors } from "../../shared/services/notice-draft-service.js";
import { createAlert } from "../../shared/components/alert.js";
import { createElement as el } from "../../shared/utils/dom.js";
import { NOTICE_PHOTO_LIMIT } from "../../shared/services/notice-photo-service.js";
import { createToast, showToast } from "../../shared/components/toast.js";
import { createAppNoticeScreen, createAppNoticeOverlays } from "./app.js";
import { attachNoticePhotos } from "./notice-photos.js";
import { createNoticeNotificationConfirmation, clearNoticeTitleError, updateNoticePublishAlert, requestNoticePublish, saveNoticeDraftOnce, saveNoticeEditOnce } from "./notice-compose.js";
import { loadNoticeNotifyPreference } from "../../shared/storage/notice-preference-storage.js";
import { getDeclaredPlatform } from "../../shared/utils/platform.js";
import { createNoticeSearch, matchesNoticeSearch } from "./notice-search.js";
import { createSelectAllReadersButton } from "./notice-reader-selection.js";

const button = (text, action, extra = {}) => el("button", { className: "button", type: "button", dataAction: action, text, ...extra });

function commit(state, render, mutation) {
  const previous = structuredClone(state.notices);
  state.storageError = "";
  try { state.persist(mutation() || []); return true; }
  catch (error) {
    state.notices = previous;
    state.storageError = noticeSaveErrorMessage(error);
    render();
    return false;
  }
}

function formatDate(value) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(new Date(value));
}

function formatNoticeDate(value) {
  const date = new Date(value);
  const dateText = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric" }).format(date).replace(/\.$/, "");
  const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "long" }).format(date);
  return { dateText, weekday };
}

function noticeUrl(path, platform, noticeId = "", params = {}) {
  const query = new URLSearchParams();
  if (platform === "app" || getDeclaredPlatform() === "web") query.set("platform", platform);
  if (noticeId) query.set("id", noticeId);
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  const suffix = query.size ? `?${query}` : "";
  return `${path}${suffix}`;
}

function navigateTo(path, platform, noticeId, params) {
  window.location.assign(noticeUrl(path, platform, noticeId, params));
}

function refreshSearchResults(currentScreen, nextScreen) {
  const currentList = currentScreen.querySelector('[data-area="noticeList"]');
  const nextList = nextScreen.querySelector('[data-area="noticeList"]');
  // Keep the search input connected so the browser can finish IME composition.
  for (const child of [...currentList.children].slice(1)) child.remove();
  currentList.append(...[...nextList.children].slice(1));
  currentList.dataset.state = nextList.dataset.state;

  const currentMenu = currentScreen.querySelector('[data-action="toggle-notice-menu"]');
  const nextMenu = nextScreen.querySelector('[data-action="toggle-notice-menu"]');
  if (currentMenu && nextMenu && currentMenu.getAttribute("aria-expanded") !== nextMenu.getAttribute("aria-expanded")) {
    currentMenu.closest("li").replaceWith(nextMenu.closest("li"));
  }
}

const errorToasts = new WeakMap();

export function renderNotice(root, state, platform, render) {
  renderNoticeScreen(root, state, platform, render);
  const activePlatform = root.firstElementChild?.dataset.platform ?? platform;
  if (state.modal === "notice-readers" && state.resendConfirmOpen) {
    const readers = root.querySelector('[data-modal="notice-readers"]');
    if (readers) readers.inert = true;
    const resendForm = createNoticeNotificationConfirmation(state, activePlatform, render, null, {
      onResend: (alimtalkRequested) => state.resendToSelectedMembers(state.selectedId, DEFAULT_NOTICE_MEMBERS, { alimtalkRequested }),
    });
    root.append(resendForm);
    resendForm.focus();
  }
  const message = state.storageError && activePlatform === "web" && ["notice-list", "notice-drafts"].includes(state.screen) && !state.modal
    ? "알 수 없는 오류가 발생했습니다. 다시 시도해 주세요."
    : state.storageError || state.draftLoadError || "";
  const previous = errorToasts.get(root);
  if (previous && previous.version === state.storageErrorVersion && previous.message === message) {
    previous.toast.dataset.platform = activePlatform;
    return;
  }
  if (previous) {
    clearTimeout(previous.timer);
    previous.toast.remove();
    errorToasts.delete(root);
  }
  if (!message) return;
  const toast = createToast({ area: "noticeErrorToast", platform: activePlatform });
  root.after(toast);
  const timer = showToast(toast, message);
  errorToasts.set(root, { toast, timer, message, version: state.storageErrorVersion });
}

function renderNoticeScreen(root, state, platform, render) {
  document.title = state.screen === "notice-detail" ? (platform === "app" ? "공지 상세" : "공지사항 상세")
    : state.screen === "notice-edit" ? "공지사항 수정"
      : state.screen === "notice-create" ? "공지사항 등록"
      : state.screen === "notice-drafts" ? "임시 보관함" : "공지사항";
  const existingPublishAlert = state.modal === "notice-publish-alert" ? root.querySelector(`[data-modal="notice-publish-alert"][data-platform="${platform}"]`) : null;
  if (existingPublishAlert) {
    const screen = platform === "app" ? createAppNoticeScreen(state, render) : createWebNoticeScreen(state, render);
    screen.inert = true;
    root.firstElementChild.replaceWith(screen);
    updateNoticePublishAlert(existingPublishAlert, state);
    return;
  }
  const currentScreen = root.firstElementChild;
  const search = currentScreen?.querySelector('[data-field="noticeSearch"]');
  const searchActive = state.screen === "notice-list" && search && root.childElementCount === 1
    && !state.modal && (document.activeElement === search || state.searchComposing);
  const samePlatform = currentScreen?.dataset.platform === platform;
  if (searchActive && state.searchComposing && !samePlatform) return;
  const nextScreen = platform === "app" ? createAppNoticeScreen(state, render) : createWebNoticeScreen(state, render);
  if (searchActive && samePlatform) {
    refreshSearchResults(currentScreen, nextScreen);
    return;
  }
  root.replaceChildren(nextScreen);
  if (searchActive) {
    const replacement = nextScreen.querySelector('[data-field="noticeSearch"]');
    replacement.focus({ preventScroll: true });
    replacement.setSelectionRange(search.selectionStart, search.selectionEnd, search.selectionDirection);
  }
  if (state.modal === DELETED_NOTICE_ALERT) {
    const confirm = button("확인", "confirm-deleted-notice");
    confirm.addEventListener("click", () => {
      const currentId = state.selectedId || state.editingNoticeId || state.editingDraftId;
      if (currentId) {
        try {
          const status = state.editingDraftId ? "draft" : "sent";
          const currentExists = loadNotices({ strict: true }).some((notice) => notice.id === currentId && notice.status === status);
          if (!currentExists) {
            window.location.replace(noticeUrl(status === "draft" ? "notice-drafts.html" : "index.html", platform));
            return;
          }
        } catch {
          state.storageError = UNKNOWN_NOTICE_ERROR;
        }
      }
      state.modal = "";
      render();
    });
    root.firstElementChild.inert = true;
    root.append(createAlert({
      modal: DELETED_NOTICE_ALERT, title: "삭제된 알림장", platform, hostScreen: state.screen,
      children: [el("p", { text: "삭제된 공지사항입니다." }), el("footer", { className: "feedback-alert__actions" }, [confirm])],
    }));
    confirm.focus();
    return;
  }
  if (platform === "app") {
    root.append(...createAppNoticeOverlays(state, render));
    const dialogs = root.querySelectorAll('[role="dialog"]');
    if (dialogs.length) dialogs[dialogs.length - 1].focus();
    return;
  }
  if (state.modal) {
    const modal = createModal(state, platform, render);
    if (modal) {
      root.firstElementChild.inert = true;
      root.append(modal);
      root.querySelector('[role="dialog"]')?.focus();
    } else state.modal = "";
  }
}

function createWebNoticeScreen(state, render) {
  if (state.screen === "notice-create" || state.screen === "notice-edit") return createWebComposeScreen(state, render);
  if (state.screen === "notice-drafts") return createWebDraftList(state, render);
  if (state.screen === "notice-detail") return createDetailScreen(state, render);
  return createListScreen(state, render);
}

function createListScreen(state, render) {
  const notices = sortNoticesByCreation(state.notices.filter((notice) => notice.status === "sent" && matchesNoticeSearch(notice, state.searchQuery)));
  const searching = Boolean(state.searchQuery.trim());
  const content = el("section", { className: "shell__content stack", dataArea: "noticeList", dataState: searching ? "filtered" : "all" }, [createNoticeSearch(state, render)]);
  if (!notices.length && !state.storageError) {
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: searching ? "검색 결과가 없습니다." : "등록된 공지사항이 없습니다." }),
    ]));
  } else if (notices.length) {
    const pageSize = 10;
    const totalPages = Math.ceil(notices.length / pageSize);
    state.currentPage = Math.min(Math.max(state.currentPage, 1), totalPages);
    const pageStart = (state.currentPage - 1) * pageSize;
    const list = el("ul", { className: "list notice-record-list", dataArea: "noticeRecords" });
    notices.slice(pageStart, pageStart + pageSize).forEach((notice) => {
      const { dateText, weekday } = formatNoticeDate(notice.createdAt);
      const readRate = getNoticeReadRate(getNoticeReaders(notice));
      const previews = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, NOTICE_PHOTO_LIMIT);
      const photoList = previews.length
        ? el("ul", { className: "notice-record__photos", dataArea: "noticeRecordPhotos" }, previews.map((photo) => el("li", { className: "notice-record__photo" }, [el("img", { src: photo.previewUrl, alt: photo.name })])))
        : null;
      const record = el("li", { className: "list__item notice-record", role: "link", tabIndex: 0, dataAction: "open-detail", dataTargetScreen: "notice-detail", dataEntity: "notice", dataEntityId: notice.id }, [
        el("time", { className: "notice-record__date", dateTime: notice.createdAt }, [el("strong", { text: dateText }), el("span", { text: weekday })]),
        el("div", { className: "notice-record__body" }, [
          el("strong", { className: "notice-record__title", text: notice.title }),
          notice.content ? el("p", { className: "notice-record__content", text: notice.content }) : null,
          el("small", { className: "notice-record__read-rate", dataArea: "noticeRecordReadRate", text: `열람률 ${readRate}%` }),
        ]),
        photoList,
      ]);
      const openDetail = () => canOpenNotice(state, render, notice.id, "sent") && navigateTo("notice-detail.html", "web", notice.id);
      record.addEventListener("click", openDetail);
      record.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        openDetail();
      });
      list.append(record);
    });
    const previous = button("‹", "previous-notice-page", { className: "button button--secondary", disabled: state.currentPage === 1, ariaLabel: "이전 페이지" });
    previous.addEventListener("click", () => { state.currentPage -= 1; render(); });
    const page = el("span", { className: "button", text: String(state.currentPage), dataState: "current", ariaCurrent: "page" });
    const next = button("›", "next-notice-page", { className: "button button--secondary", disabled: state.currentPage === totalPages, ariaLabel: "다음 페이지" });
    next.addEventListener("click", () => { state.currentPage += 1; render(); });
    content.append(list, el("nav", { className: "notice-pagination", dataArea: "noticePagination", ariaLabel: "공지사항 페이지" }, [previous, page, next]));
  }
  return createWebShell("notice-list", "공지사항", content, createWebRegisterButton(), state, render);
}

function createWebDraftList(state, render) {
  const content = el("section", { className: "shell__content stack", dataArea: "noticeDraftList" });
  content.append(el("p", { className: "notice-draft-retention", dataArea: "noticeDraftRetention" }, [
    el("strong", { text: "저장일 기준 최대 7일까지만 보관할 수 있습니다." }),
  ]));
  const selection = state.draftSelectionMode;
  const selectedIds = new Set(state.selectedDraftIds);
  const toggleSelection = button(selection ? "취소" : "선택", "toggle-notice-draft-selection", { className: "button button--secondary notice-draft-selection-toggle", disabled: !state.drafts.length });
  toggleSelection.addEventListener("click", () => { state.draftSelectionMode = !selection; state.selectedDraftIds = []; render(); });
  content.append(toggleSelection);
  if (!state.drafts.length && !state.storageError) {
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: "임시 저장한 공지사항이 없습니다." }),
    ]));
  } else if (state.drafts.length) {
    const allSelected = state.drafts.every((draft) => selectedIds.has(draft.id));
    const table = el("table", { className: "notice-draft-table", dataArea: "noticeDrafts", dataState: selection ? "selection" : "browsing" });
    const selectAll = selection ? el("input", { type: "checkbox", checked: allSelected, ariaLabel: allSelected ? "전체 해제" : "전체 선택", dataAction: "toggle-all-notice-drafts", dataField: "noticeDraftSelectionAll" }) : null;
    selectAll?.addEventListener("change", () => { state.selectedDraftIds = allSelected ? [] : state.drafts.map((draft) => draft.id); render(); });
    table.append(el("thead", {}, [el("tr", {}, [
      el("th", { className: "notice-draft-table__select", scope: "col" }, [selectAll]),
      el("th", { scope: "col", text: "제목" }),
      el("th", { scope: "col", text: "내용" }),
      el("th", { scope: "col", text: "저장 일자" }),
    ])]));
    const body = el("tbody");
    state.drafts.forEach((draft) => {
      const selected = selectedIds.has(draft.id);
      const draftContent = draft.content || "";
      const contentPreview = draftContent.length > 20 ? `${draftContent.slice(0, 20)}…` : (draftContent || "내용 없음");
      const record = el("tr", { className: "notice-draft-table__row", role: selection ? null : "link", tabIndex: 0, dataAction: selection ? "toggle-notice-draft" : "open-notice-draft", dataTargetScreen: selection ? null : "notice-create", dataEntity: "noticeDraft", dataEntityId: draft.id, dataState: selection ? (selected ? "selected" : "unselected") : "browsing" }, [
        el("td", { className: "notice-draft-table__select" }, [selection ? el("input", { type: "checkbox", checked: selected, ariaLabel: `${draft.title || "제목 없음"} 선택`, dataField: "noticeDraftSelection" }) : null]),
        el("td", { className: "notice-draft-table__title", text: draft.title?.trim() || "제목 없음" }),
        el("td", { className: "notice-draft-table__content", text: contentPreview }),
        el("td", { className: "notice-draft-table__date" }, [el("time", { dateTime: draft.savedAt, text: formatDate(draft.savedAt) })]),
      ]);
      const toggleDraft = () => { state.selectedDraftIds = selected ? state.selectedDraftIds.filter((id) => id !== draft.id) : [...state.selectedDraftIds, draft.id]; render(); };
      const checkbox = record.querySelector('[data-field="noticeDraftSelection"]');
      checkbox?.addEventListener("click", (event) => event.stopPropagation());
      checkbox?.addEventListener("change", toggleDraft);
      const openDraft = () => canOpenNotice(state, render, draft.id, "draft") && navigateTo("notice-create.html", "web", "", { draftId: draft.id });
      record.addEventListener("click", selection ? toggleDraft : openDraft);
      record.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selection ? toggleDraft() : openDraft(); } });
      body.append(record);
    });
    table.append(body);
    content.append(table);
  }
  const bulkAction = (label, actionName, handler, extra = {}) => {
    const control = button(label, actionName, { ...extra, disabled: !state.selectedDraftIds.length });
    control.addEventListener("click", handler);
    return control;
  };
  const publishSelectedDrafts = () => {
    document.querySelector('[data-area="noticeDraftPublishToasts"]')?.remove();
    try { state.refreshDrafts(); }
    catch { state.storageError = UNKNOWN_NOTICE_ERROR; render(); return; }
    const selected = state.selectedDraftIds.map((id) => state.drafts.find((draft) => draft.id === id));
    const errors = getBulkDraftPublishErrors(selected);
    if (errors.length) {
      state.storageError = "";
      state.selectedDraftIds = selected.filter(Boolean).map((draft) => draft.id);
      render();
      const toasts = errors.map(() => createToast({ platform: "web" }));
      const stack = el("div", { className: "feedback-toast-stack", dataArea: "noticeDraftPublishToasts" }, toasts);
      document.body.append(stack);
      toasts.forEach((toast, index) => showToast(toast, errors[index], {
        onDismiss: () => {
          toast.remove();
          if (!stack.childElementCount) stack.remove();
        },
      }));
      return;
    }
    if (!selected.length) return;
    const now = new Date().toISOString();
    const alimtalkOnPublish = loadNoticeNotifyPreference();
    const ids = new Set(state.selectedDraftIds);
    if (!commit(state, render, () => {
      state.notices = state.notices.map((notice) => !ids.has(notice.id) ? notice : {
        ...notice,
        status: "sent",
        recipientMemberIds: [...DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS],
        alimtalkOnPublish,
        createdAt: notice.createdAt || now,
        sentAt: now,
        updatedAt: now,
      });
      return state.notices.filter((notice) => ids.has(notice.id)).map((notice) => ({ notice, recipientIds: notice.recipientMemberIds, sentAt: now }));
    })) return;
    state.selectedDraftIds = [];
    state.draftSelectionMode = false;
    render();
  };
  const headerActions = selection ? el("div", { className: "notice-draft-bulk-actions", dataArea: "noticeDraftBulkActions" }, [
    el("div", { className: "cluster" }, [
      bulkAction("삭제", "delete-selected-notice-drafts", () => {
        document.querySelector('[data-area="noticeDraftPublishToasts"]')?.remove();
        try { state.refreshDrafts(); }
        catch { state.storageError = UNKNOWN_NOTICE_ERROR; render(); return; }
        if (!commit(state, render, () => {
          state.notices = state.notices.filter((notice) => notice.status !== "draft" || !state.selectedDraftIds.includes(notice.id));
        })) return;
        state.selectedDraftIds = []; state.draftSelectionMode = false; render();
      }, { className: "button button--secondary" }),
      bulkAction("등록", "send-selected-notice-drafts", publishSelectedDrafts),
    ]),
  ]) : createWebRegisterButton();
  return createWebShell("notice-drafts", "임시 보관함", content, headerActions, state, render);
}

function createWebRegisterButton() {
  const register = button("등록", "open-create", { dataTargetScreen: "notice-create" });
  register.addEventListener("click", () => navigateTo("notice-create.html", "web"));
  return register;
}

function createDetailScreen(state, render) {
  const notice = state.selected();
  if (!notice) {
    const back = button("목록으로", "back-to-list", { dataTargetScreen: "notice-list" });
    back.addEventListener("click", () => navigateTo("index.html", "web"));
    return createWebShell("notice-detail", "공지사항 상세", el("section", { className: "shell__content empty-state", dataState: "empty" }, state.modal === DELETED_NOTICE_ALERT ? [] : [back]), createWebRegisterButton(), state, render);
  }
  const edit = button("수정", "open-edit", { dataTargetScreen: "notice-edit" });
  edit.addEventListener("click", () => canOpenNotice(state, render, notice.id, "sent") && navigateTo("notice-edit.html", "web", notice.id));
  const remove = button("삭제", "open-delete-alert", { dataTargetModal: "notice-delete-alert" });
  remove.addEventListener("click", () => { state.modal = "notice-delete-alert"; render(); });
  const readers = getNoticeReaders(notice);
  const readRate = getNoticeReadRate(readers);
  const openReaders = el("button", { className: "button button--quiet notice-detail__read-rate", type: "button", dataAction: "open-notice-readers", dataTargetModal: "notice-readers" }, [
    el("span", { text: `열람률 ${readRate}%` }),
    el("span", { className: "notice-detail__read-rate-icon", text: ">", ariaHidden: "true" }),
  ]);
  openReaders.addEventListener("click", () => { state.readerTab = "unread"; state.resendSelectedMemberIds = []; state.resendMessage = ""; state.modal = "notice-readers"; render(); });
  const photos = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, NOTICE_PHOTO_LIMIT);
  const photoGrid = photos.length
    ? el("ul", { className: "notice-detail-photos notice-detail__photos", dataArea: "noticeDetailPhotos", dataCount: String(photos.length) }, photos.map((photo) => el("li", {}, [el("img", { src: photo.previewUrl, alt: photo.name })])))
    : null;
  const content = el("section", { className: "shell__content notice-detail", dataArea: "noticeDetail", dataEntity: "notice", dataEntityId: notice.id }, [
    el("article", { className: "notice-detail__card" }, [
      el("header", { className: "notice-detail__card-header" }, [
        el("time", { text: formatDate(notice.createdAt), dateTime: notice.createdAt }),
        el("div", { className: "cluster" }, [edit, remove]),
      ]),
      el("div", { className: "notice-detail__meta" }, [
        el("h2", { text: notice.title }),
        openReaders,
      ]),
      photoGrid,
      notice.content ? el("p", { className: "notice-detail__content", text: notice.content }) : null,
    ]),
  ]);
  const siblings = sortNoticesByCreation(state.notices.filter((item) => item.status === notice.status));
  const noticeIndex = siblings.findIndex((item) => item.id === notice.id);
  const previousNotice = siblings[noticeIndex - 1];
  const nextNotice = siblings[noticeIndex + 1];
  const previous = button("‹ 이전", "previous-notice", { className: "button button--secondary", disabled: !previousNotice, dataTargetScreen: "notice-detail" });
  previous.addEventListener("click", () => previousNotice && canOpenNotice(state, render, previousNotice.id, "sent") && navigateTo("notice-detail.html", "web", previousNotice.id));
  const next = button("다음 ›", "next-notice", { className: "button button--secondary", disabled: !nextNotice, dataTargetScreen: "notice-detail" });
  next.addEventListener("click", () => nextNotice && canOpenNotice(state, render, nextNotice.id, "sent") && navigateTo("notice-detail.html", "web", nextNotice.id));
  content.append(el("nav", { className: "notice-detail__pagination", dataArea: "noticeDetailPagination", ariaLabel: "공지사항 이동" }, [previous, next]));
  const back = button("‹", "back-to-list", { className: "button button--quiet notice-detail__back", ariaLabel: "목록으로", dataTargetScreen: "notice-list" });
  back.addEventListener("click", () => navigateTo("index.html", "web"));
  const register = button("등록", "open-create", { dataTargetScreen: "notice-create" });
  register.addEventListener("click", () => navigateTo("notice-create.html", "web"));
  const heading = el("div", { className: "notice-detail__heading" }, [back, el("h1", { text: "공지사항 상세" })]);
  return createWebShell("notice-detail", "공지사항", content, register, state, render, heading);
}

function getNoticeReaders(notice) {
  return getReaders(notice, DEFAULT_NOTICE_MEMBERS);
}

function createWebShell(screen, title, content, headerAction, state, render, headerContent = null) {
  return el("div", { className: "shell shell--web", dataScreen: screen, dataPlatform: "web", dataParentScreen: screen === "notice-list" ? null : screen === "notice-edit" ? "notice-detail" : "notice-list", inert: state.submitting, dataSubmissionState: state.submitting ? "pending" : state.submissionComplete ? "saved" : "idle" }, [
    el("header", { className: "shell__header web-global-header", dataArea: "webHeader" }, [
      el("div", { className: "web-global-header__inner" }, [
        el("strong", { className: "text-logo", text: "다이얼독 비즈" }),
        el("div", { className: "header-actions", dataArea: "headerActions" }, [
          el("span", { className: "text-button header-action", text: "설정", dataState: "unavailable", ariaDisabled: "true" }),
          el("span", { className: "text-button header-action", text: "알림", dataState: "unavailable", ariaDisabled: "true" }),
          el("span", { className: "text-button header-action", text: "프로필", dataState: "unavailable", ariaDisabled: "true" }),
        ]),
      ]),
    ]),
    el("div", { className: "web-layout" }, [
      createWebNavigation(state, render),
      el("main", { className: "web-workspace" }, [
        el("header", { className: "web-workspace__header" }, [headerContent || el("h1", { text: title }), headerAction]),
        content,
      ]),
    ]),
  ]);
}

function createWebComposeScreen(state, render) {
  const editing = state.screen === "notice-edit";
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, placeholder: "공지 제목을 입력해 주세요.", dataField: "noticeTitle", ariaInvalid: Boolean(state.validation) });
  const contentInput = el("textarea", { className: "field__control notice-compose__content", value: state.draft.content, placeholder: "공지 내용을 입력해 주세요.", maxLength: 1000, dataField: "noticeContent" });
  const characterCount = el("output", { className: "notice-compose__character-count", dataArea: "noticeCharacterCount", text: `${contentInput.value.length}/1000` });
  titleInput.addEventListener("input", () => { state.draft.title = titleInput.value; state.draftDirty = true; clearNoticeTitleError(state, titleInput); updateDraftButton(); });
  contentInput.addEventListener("input", () => {
    state.draft.content = contentInput.value;
    state.draftDirty = true;
    characterCount.textContent = `${contentInput.value.length}/1000`;
    updateDraftButton();
  });
  const titleField = el("label", { className: "field", dataState: state.validation ? "invalid" : "valid" }, [
    el("span", { className: "field__label", text: "공지 제목 (등록 시 필수)" }), titleInput,
    state.validation ? el("span", { className: "field__message", dataArea: "noticeTitleError", text: state.validation }) : null,
  ]);
  const photoInput = el("input", { type: "file", accept: "image/*", multiple: true, dataField: "noticePhotos" });
  photoInput.hidden = true;
  const photoAdd = el("button", { className: "notice-photo-grid__add", type: "button", dataAction: "add-notice-photos", ariaLabel: "사진 추가", text: "+", disabled: state.photoBusy || state.draft.photos.length >= NOTICE_PHOTO_LIMIT });
  photoAdd.addEventListener("click", () => photoInput.click());
  photoInput.addEventListener("change", async () => {
    const files = [...photoInput.files];
    photoInput.value = "";
    await attachNoticePhotos(state, files, render);
  });
  const clearPhotos = button("전체 삭제", "clear-notice-photos", { className: "text-button", disabled: state.photoBusy || !state.draft.photos.length });
  clearPhotos.addEventListener("click", () => {
    state.draft.photos.forEach((photo) => photo.previewUrl && URL.revokeObjectURL(photo.previewUrl));
    state.draft.photos = [];
    state.draftDirty = true;
    render();
  });
  const photoList = el("ul", { className: "notice-photo-grid", dataArea: "noticePhotoList", dataState: state.draft.photos.length ? "filled" : "empty" }, state.draft.photos.length < NOTICE_PHOTO_LIMIT ? [photoAdd] : []);
  const canArrangePhotos = !state.photoBusy && !state.submitting && !state.submissionComplete
    && state.draft.photos.filter((photo) => photo.previewUrl).length > 1;
  let draggedPhotoIndex = null;
  state.draft.photos.forEach((photo, index) => {
    const remove = el("button", { className: "notice-photo-grid__remove", type: "button", dataAction: "remove-notice-photo", ariaLabel: `${photo.name} 삭제`, text: "×", disabled: state.photoBusy });
    remove.addEventListener("click", () => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
      state.draft.photos.splice(index, 1);
      state.draftDirty = true;
      render();
    });
    const preview = el("img", { className: "notice-photo-grid__image", src: photo.previewUrl, alt: photo.name, draggable: false });
    const item = el("li", { className: "notice-photo-grid__item", dataEntity: "noticePhoto", dataEntityId: `draft-photo-${index}` }, [preview, remove]);
    if (canArrangePhotos && photo.previewUrl) {
      item.draggable = true;
      item.addEventListener("dragstart", (event) => {
        draggedPhotoIndex = index;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("application/x-notice-photo", String(index));
      });
      item.addEventListener("dragend", () => { draggedPhotoIndex = null; });
      item.addEventListener("dragover", (event) => {
        if (draggedPhotoIndex === null || draggedPhotoIndex === index) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      });
      item.addEventListener("drop", (event) => {
        if (draggedPhotoIndex === null || draggedPhotoIndex === index) return;
        event.preventDefault();
        const [movedPhoto] = state.draft.photos.splice(draggedPhotoIndex, 1);
        state.draft.photos.splice(index, 0, movedPhoto);
        draggedPhotoIndex = null;
        state.draftDirty = true;
        render();
      });
    }
    photoList.append(item);
  });
  const photoField = el("section", { className: "notice-compose__media field" }, [
    el("div", { className: "notice-compose__media-heading" }, [el("span", { className: "field__label", text: `사진 (${state.draft.photos.length}/${NOTICE_PHOTO_LIMIT})` }), clearPhotos]),
    photoInput, photoList,
    state.photoBusy ? el("p", { role: "status", dataState: "loading", text: "사진을 불러오는 중입니다." }) : null,
  ]);
  photoField.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = state.photoBusy ? "none" : "copy";
  });
  photoField.addEventListener("drop", (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    attachNoticePhotos(state, event.dataTransfer.files, render);
  });
  const contentField = el("label", { className: "field" }, [el("span", { className: "field__label", text: "내용 (선택)" }), contentInput, characterCount]);
  const cancel = button("취소", "cancel-create");
  cancel.addEventListener("click", () => {
    if (state.draftDirty) { state.modal = "notice-leave-create"; render(); }
    else leaveWebCompose(state, render, "web");
  });
  const saveDraft = button("임시저장", "save-notice-draft", { className: "button button--secondary" });
  const updateDraftButton = () => { saveDraft.disabled = state.submitting || state.submissionComplete || state.photoBusy || Boolean(state.draftLoadError) || !hasNoticeDraftValues(state.draft); };
  updateDraftButton();
  saveDraft.addEventListener("click", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    saveNoticeDraftOnce(state, render, () => navigateTo("notice-drafts.html", "web", "", { saved: "1" }));
  });
  const sendNow = button(editing ? "완료" : "등록", "send-notice-now", { disabled: !editing && (state.submitting || state.submissionComplete || state.photoBusy || Boolean(state.draftLoadError)), dataTargetModal: editing ? null : "notice-publish-alert", dataTargetScreen: editing ? "notice-detail" : null });
  sendNow.addEventListener("click", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    if (editing) {
      saveNoticeEditOnce(state, render, state.editingNoticeId, () => navigateTo("notice-detail.html", "web", state.editingNoticeId));
      return;
    }
    requestNoticePublish(state, render);
  });
  const content = el("section", { className: "shell__content notice-compose", dataArea: editing ? "noticeEdit" : "noticeCreate", dataEntity: editing && !state.draftLoadError ? "notice" : null, dataEntityId: editing && !state.draftLoadError ? state.editingNoticeId : null }, [

    el("div", { className: "notice-compose__card" }, [titleField, photoField, contentField]),
    createToast({ message: state.photoToastMessage, area: "noticePhotoErrorToast", platform: "web" }),
  ]);
  return createWebShell(state.screen, editing ? "공지사항 수정" : "공지사항 등록", content, el("div", { className: "notice-compose__actions", dataArea: "noticeSendActions" }, [el("div", { className: "cluster" }, [cancel, editing ? null : saveDraft, sendNow])]), state, render);
}


function leaveWebCompose(state, render, platform) {
  if (state.editingNoticeId) {
    if (canOpenNotice(state, render, state.editingNoticeId, "sent")) {
      navigateTo("notice-detail.html", platform, state.editingNoticeId);
    }
    return;
  }
  navigateTo(state.editingDraftId ? "notice-drafts.html" : "index.html", platform);
}

function createWebNavigation(state, render) {
  const profile = el("div", { className: "profileWrap", dataArea: "businessProfile" }, [
    el("div", { className: "profileWrap__content" }, [
      el("div", { className: "profileWrap__image" }, [el("img", { src: "img/defaultProfile.svg", alt: "profile" })]),
      el("div", {}, [el("p", { text: "T홍준 유치원" }), el("span", { text: "유치원" })]),
    ]),
  ]);
  const dashboard = createMenuItem("dashboard", "대시보드");
  const booking = createMenuItem("booking", "유치원");
  const hotel = createMenuItem("hotel", "호텔링");
  const report = createMenuItem("report", "알림장");
  const isNoticeOpen = state.openWebMenu === "notice";
  const notice = createMenuItem("notice", "공지", isNoticeOpen, [
    { label: "공지 목록", href: noticeUrl("index.html", "web"), screen: "notice-list" },
    { label: "임시 보관함", href: noticeUrl("notice-drafts.html", "web"), screen: "notice-drafts" },
  ].map((item) => ({ ...item, active: state.screen === item.screen })), () => {
    state.openWebMenu = isNoticeOpen ? "" : "notice";
    render();
  });
  const members = createMenuItem("members", "회원");
  const tickets = createMenuItem("tickets", "이용권");
  return el("aside", { className: "web-navigation", dataArea: "webNavigation" }, [
    profile,
    el("nav", { className: "menuWrap", ariaLabel: "주요 메뉴" }, [
      el("ul", { className: "menuWrap__group" }, [dashboard]),
      el("ul", { className: "menuWrap__group" }, [booking, hotel]),
      el("ul", { className: "menuWrap__group" }, [report, notice, members, tickets]),
    ]),
    el("div", { className: "termsWrap", dataArea: "serviceTerms" }, [
      el("div", { className: "termsWrap__links", dataArea: "serviceLinks" }, [
        el("div", { className: "termsWrap__section", dataArea: "privacyPolicy" }, [el("p", { className: "termsWrap__label", text: "개인정보 처리방침" })]),
        el("div", { className: "termsWrap__section", dataArea: "termsOfService" }, [el("p", { className: "termsWrap__label", text: "이용약관" })]),
        el("div", { className: "termsWrap__section", dataArea: "supportInquiry" }, [el("p", { className: "termsWrap__label", text: "문의" })]),
      ]),
    ]),
    el("p", { className: "copyright", dataArea: "copyright", text: "© 2021 Kickcrab. All rights reserved." }),
  ]);
}

function createMenuItem(id, label, isActive = false, children = [], onSelect = null) {
  const linkChildren = [el("p", { text: label })];
  if (children.length) linkChildren.push(el("span", { className: "foldBtn", text: isActive ? "⌃" : "▼" }));
  const link = onSelect
    ? el("button", { className: "menuWrap__link", type: "button", dataAction: "toggle-notice-menu", ariaExpanded: isActive }, linkChildren)
    : id === "notice"
      ? el("a", { className: "menuWrap__link", href: "index.html" }, linkChildren)
      : el("span", { className: "menuWrap__link", dataState: "unavailable", ariaDisabled: "true" }, linkChildren);
  if (onSelect) link.addEventListener("click", onSelect);
  const item = el("li", { className: "menuWrap__item", id, dataState: isActive ? "active" : "inactive" }, [
    link,
  ]);
  if (children.length) {
    const nested = el("ul", { className: "menuWrap__sublist" });
    children.forEach((child) => {
      const itemContent = typeof child === "string"
        ? el("span", { text: child })
        : el("a", { className: "text-button menuWrap__subitem", href: child.href, text: child.label, dataTargetScreen: child.screen, dataState: child.active ? "active" : "inactive" });
      nested.append(el("li", {}, [itemContent]));
    });
    item.append(nested);
  }
  return item;
}

function createModal(state, platform, render) {
  const isDelete = state.modal === "notice-delete-alert";
  const isLeave = state.modal === "notice-leave-create";
  if (state.modal === "notice-publish-alert") return createNoticeNotificationConfirmation(state, platform, render, () => navigateTo("index.html", platform));
  if (state.modal === "notice-readers") return createNoticeReadersModal(state, platform, render);
  if (isLeave || isDelete) {
    const close = button(isLeave ? "닫기" : "취소", isLeave ? "close-leave-notice" : "cancel-delete", { className: "button button--secondary" });
    close.addEventListener("click", () => { state.modal = ""; render(); });
    const confirm = button(isLeave ? "등록 취소" : "삭제", isLeave ? "discard-notice-changes" : "confirm-delete");
    confirm.addEventListener("click", () => {
      if (isLeave) {
        leaveWebCompose(state, render, platform);
        return;
      }
      if (commit(state, render, () => { state.notices = state.notices.filter((item) => item.id !== state.selectedId); })) navigateTo("index.html", platform);
    });
    const title = isLeave ? "공지 등록 취소" : "공지사항 삭제";
    return createAlert({ modal: state.modal, title, platform, hostScreen: state.screen, children: [
      el("h2", { text: title }),
      el("p", { text: isLeave ? "작성된 내용은 저장되지 않습니다." : "이 공지사항을 삭제할까요? 삭제 후 복구할 수 없습니다." }),

      el("footer", { className: "feedback-alert__actions" }, [close, confirm]),
    ] });
  }
  return null;
}

function createNoticeReadersModal(state, platform, render) {
  const notice = state.selected();
  const readers = getNoticeReaders(notice);
  const getReadAt = (member) => notice.readAtByMemberId?.[member.id] || "";
  const formatDateTime = (value, fallback) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(date)
      : fallback;
  };
  const selectedIds = new Set(state.resendSelectedMemberIds);
  const createMemberList = (members, stateName) => members.length
    ? el("ul", { className: "notice-readers__list", dataState: stateName }, members.map((member) => {
      const selectable = stateName === "unread";
      const blocked = selectable && isNoticeResendBlocked(notice, member.id);
      const isSelected = selectedIds.has(member.id) && !blocked;
      const detail = selectable
        ? `최근 알림 전송 ${formatDateTime(getNoticeSentAt(notice, member.id), "일시 정보 없음")}`
        : `열람 일시 ${formatDateTime(getReadAt(member), "열람 일시 정보 없음")}`;
      const memberInfo = el("div", { className: "notice-readers__member-info" }, [
        el("strong", { text: member.name }),
        el("span", { text: member.petNames.join(", ") }),
        el("small", { text: detail }),
      ]);
      const contents = [el("span", { className: "notice-readers__avatar", text: member.name.slice(0, 1) }), memberInfo];
      if (!selectable) return el("li", { dataEntity: "member", dataEntityId: member.id }, [el("div", { className: "notice-readers__member" }, contents)]);
      const option = el("button", { className: "notice-readers__member-option", type: "button", disabled: blocked, dataAction: "toggle-resend-member", dataEntity: "member", dataEntityId: member.id, dataState: blocked ? "blocked" : isSelected ? "selected" : "unselected", dataResendBlocked: blocked, ariaPressed: isSelected }, contents);
      option.addEventListener("click", () => {
        state.resendSelectedMemberIds = isSelected
          ? state.resendSelectedMemberIds.filter((id) => id !== member.id)
          : [...state.resendSelectedMemberIds, member.id];
        state.resendMessage = "";
        render();
      });
      return el("li", {}, [option]);
    }))
    : el("p", { className: "notice-readers__empty", dataState: "empty", text: stateName === "read" ? "확인한 회원이 없습니다." : "확인하지 않은 회원이 없습니다." });
  const activeTab = state.readerTab === "read" ? "read" : "unread";
  const tabs = [
    { id: "read", label: "열람", members: readers.read },
    { id: "unread", label: "미열람", members: readers.unread },
  ];
  const active = tabs.find((tab) => tab.id === activeTab);
  const tabList = el("div", { className: "notice-readers__tabs", role: "tablist", ariaLabel: "열람 상태" }, tabs.map((tab) => {
    const tabButton = el("button", { className: "notice-readers__tab", type: "button", text: `${tab.label} (${tab.members.length})`, dataAction: `select-notice-${tab.id}`, dataState: tab.id === activeTab ? "active" : "inactive", ariaSelected: tab.id === activeTab });
    tabButton.addEventListener("click", () => { state.readerTab = tab.id; render(); });
    return tabButton;
  }));
  const canResend = readers.unread.some((member) => selectedIds.has(member.id) && !isNoticeResendBlocked(notice, member.id));
  const close = button("닫기", "close-notice-readers", { className: "text-button notice-readers__close" });
  close.addEventListener("click", () => { state.resendSelectedMemberIds = []; state.resendMessage = ""; state.modal = ""; render(); });
  const resend = button("알림 재전송", "resend-notice", { disabled: !canResend, dataState: canResend ? "enabled" : "disabled", dataTargetModal: "notice-resend-form" });
  resend.addEventListener("click", () => {
    state.resendConfirmOpen = true;
    state.resendMessage = "";
    render();
  });
  const overlay = el("section", { className: "overlay notice-readers", dataModal: "notice-readers", dataPlatform: platform, dataHostScreen: state.screen, role: "dialog", ariaModal: "true", ariaLabel: "열람 목록", tabIndex: -1 }, [
    el("header", { className: "overlay__header" }, [el("h2", { text: "열람 목록" }), close]),
    tabList,
    active.id === "unread" ? el("p", { className: "notice-readers__resend-guide", text: `${NOTICE_RESEND_COOLDOWN_HOURS}시간 안에 보낸 회원에게는 재전송 불가` }) : null,
    el("section", { className: "notice-readers__panel", role: "tabpanel", dataArea: "noticeReaderMembers", dataState: active.id }, [
      active.id === "unread" ? createSelectAllReadersButton(notice, readers.unread, state, render) : null,
      createMemberList(active.members, active.id),
    ]),
    state.resendMessage ? el("p", { className: "notice-readers__message", role: "status", text: state.resendMessage }) : null,
    active.id === "unread" ? el("footer", { className: "overlay__actions" }, [resend]) : null,
  ]);
  return el("div", { className: "overlay-backdrop", dataArea: "modalHost" }, [overlay]);
}
