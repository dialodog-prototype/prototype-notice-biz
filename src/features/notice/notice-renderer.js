import { DEFAULT_NOTICE_MEMBERS } from "../../shared/constants/default-notice-members.js";
import { getNoticeReaders as getReaders, getNoticeReadRate } from "../../shared/services/notice-members-service.js";
import { getNoticeSentAt, isNoticeResendBlocked, NOTICE_RESEND_COOLDOWN_HOURS, noticeSaveErrorMessage, sortNoticesByCreation, hasNoticeDraftValues, validateNotice } from "../../shared/services/notice-service.js";
import { createAlert } from "../../shared/components/alert.js";
import { createElement as el } from "../../shared/utils/dom.js";
import { NOTICE_PHOTO_LIMIT } from "../../shared/services/notice-photo-service.js";
import { createToast } from "../../shared/components/toast.js";
import { createAppNoticeScreen, createAppNoticeOverlays } from "./app.js";
import { attachNoticePhotos } from "./notice-photos.js";
import { createNoticePublishAlert, updateNoticePublishAlert, requestNoticePublish, saveNoticeDraftOnce, saveNoticeEditOnce } from "./notice-compose.js";
import { loadNoticeNotifyPreference } from "../../shared/storage/notice-preference-storage.js";
import { getDeclaredPlatform } from "../../shared/utils/platform.js";
import { createNoticeSearch, matchesNoticeSearch } from "./notice-search.js";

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

  const currentError = currentScreen.querySelector('[data-area="noticeStorageError"]');
  const nextError = nextScreen.querySelector('[data-area="noticeStorageError"]');
  if (currentError?.textContent !== nextError?.textContent) {
    currentError?.remove();
    if (nextError) currentList.before(nextError);
  }

  const currentMenu = currentScreen.querySelector('[data-action="toggle-notice-menu"]');
  const nextMenu = nextScreen.querySelector('[data-action="toggle-notice-menu"]');
  if (currentMenu && nextMenu && currentMenu.getAttribute("aria-expanded") !== nextMenu.getAttribute("aria-expanded")) {
    currentMenu.closest("li").replaceWith(nextMenu.closest("li"));
  }
}

export function renderNotice(root, state, platform, render) {
  document.title = state.screen === "notice-detail" ? (platform === "app" ? "공지 상세" : "공지사항 상세")
    : state.screen === "notice-edit" ? "공지사항 수정"
      : state.screen === "notice-create" ? "공지사항 등록"
      : state.screen === "notice-drafts" ? "임시 보관함" : "공지사항";
  const existingPublishAlert = state.modal === "notice-publish-alert" ? root.querySelector(`[data-modal="notice-publish-alert"][data-platform="${platform}"]`) : null;
  if (existingPublishAlert) {
    const screen = platform === "app" ? createAppNoticeScreen(state, render) : createScreen(state, platform, render);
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
  const nextScreen = platform === "app" ? createAppNoticeScreen(state, render) : createScreen(state, platform, render);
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

function createScreen(state, platform, render) {
  if (platform === "web" && (state.screen === "notice-create" || state.screen === "notice-edit")) return createWebComposeScreen(state, render);
  if (platform === "web" && state.screen === "notice-drafts") return createWebDraftList(state, render);
  if (state.screen === "notice-detail") return createDetailScreen(state, platform, render);
  return createListScreen(state, platform, render);
}

function createListScreen(state, platform, render) {
  const notices = sortNoticesByCreation(state.notices.filter((notice) => notice.status === "sent" && matchesNoticeSearch(notice, state.searchQuery)));
  const searching = Boolean(state.searchQuery.trim());
  const content = el("section", { className: "shell__content stack", dataArea: "noticeList", dataState: searching ? "filtered" : "all" }, [createNoticeSearch(state, render)]);
  if (!notices.length) {
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: searching ? "검색 결과가 없습니다." : "등록된 공지사항이 없습니다." }),
    ]));
  } else {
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
      const openDetail = () => navigateTo("notice-detail.html", platform, notice.id);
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
  if (!state.drafts.length) {
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: "임시 저장한 공지사항이 없습니다." }),
      el("span", { text: "등록 중인 공지사항을 임시저장해 주세요." }),
    ]));
  } else {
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
      const openDraft = () => navigateTo("notice-create.html", "web", "", { draftId: draft.id });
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
    try { state.refreshDrafts(); }
    catch (error) { state.storageError = noticeSaveErrorMessage(error); render(); return; }
    const selected = state.selectedDraftIds.map((id) => state.drafts.find((draft) => draft.id === id));
    if (!selected.length || selected.some((draft) => !draft || validateNotice(draft))) {
      state.storageError = "선택한 초안의 제목을 모두 입력해 주세요. 삭제되거나 보관 기간이 지난 초안은 선택을 다시 확인해 주세요.";
      render();
      return;
    }
    const now = new Date().toISOString();
    const alimtalkOnPublish = loadNoticeNotifyPreference();
    const ids = new Set(state.selectedDraftIds);
    if (!commit(state, render, () => {
      state.notices = state.notices.map((notice) => !ids.has(notice.id) ? notice : {
        ...notice,
        status: "sent",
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
        if (!commit(state, render, () => { state.notices = state.notices.filter((notice) => !state.selectedDraftIds.includes(notice.id)); })) return;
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

function createDetailScreen(state, platform, render) {
  const notice = state.selected();
  if (!notice) {
    const back = button("목록으로", "back-to-list", { dataTargetScreen: "notice-list" });
    back.addEventListener("click", () => navigateTo("index.html", platform));
    return createWebShell("notice-detail", "공지사항 상세", el("section", { className: "shell__content empty-state", dataState: "empty" }, [el("p", { text: "공지사항을 찾을 수 없습니다. 삭제되었거나 잘못된 주소입니다." }), back]), createWebRegisterButton(), state, render);
  }
  const edit = button("수정", "open-edit", { dataTargetScreen: "notice-edit" });
  edit.addEventListener("click", () => navigateTo("notice-edit.html", "web", notice.id));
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
    ? el("ul", { className: "notice-detail__photos", dataArea: "noticeDetailPhotos", dataCount: String(photos.length) }, photos.map((photo) => el("li", {}, [el("img", { src: photo.previewUrl, alt: photo.name })])))
    : null;
  const content = el("section", { className: "shell__content notice-detail", dataArea: "noticeDetail", dataEntity: "notice", dataEntityId: notice.id }, [
    el("article", { className: "notice-detail__card" }, [
      el("header", { className: "notice-detail__card-header" }, [
        el("time", { text: formatDate(notice.createdAt), dateTime: notice.createdAt }),
        platform === "web" ? el("div", { className: "cluster" }, [edit, remove]) : null,
      ]),
      el("div", { className: "notice-detail__meta" }, [
        el("h2", { text: notice.title }),
        openReaders,
      ]),
      photoGrid,
      notice.content ? el("p", { className: "notice-detail__content", text: notice.content }) : null,
      el("footer", { className: "notice-detail__author" }, [el("strong", { text: "T홍준 유치원" }), el("span", { text: formatDate(notice.createdAt) })]),
    ]),
  ]);
  const siblings = sortNoticesByCreation(state.notices.filter((item) => item.status === notice.status));
  const noticeIndex = siblings.findIndex((item) => item.id === notice.id);
  const previousNotice = siblings[noticeIndex - 1];
  const nextNotice = siblings[noticeIndex + 1];
  const previous = button("‹ 이전", "previous-notice", { className: "button button--secondary", disabled: !previousNotice, dataTargetScreen: "notice-detail" });
  previous.addEventListener("click", () => previousNotice && navigateTo("notice-detail.html", platform, previousNotice.id));
  const next = button("다음 ›", "next-notice", { className: "button button--secondary", disabled: !nextNotice, dataTargetScreen: "notice-detail" });
  next.addEventListener("click", () => nextNotice && navigateTo("notice-detail.html", platform, nextNotice.id));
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

function createWebShell(screen, title, content, footer, state, render, headerContent = null) {
  const hasHeaderAction = screen === "notice-list" || screen === "notice-create" || screen === "notice-edit" || screen === "notice-detail" || screen === "notice-drafts";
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
        el("header", { className: "web-workspace__header" }, [headerContent || el("h1", { text: title }), hasHeaderAction ? footer : null]),
        state.storageError && state.modal !== "notice-publish-alert" ? el("p", { className: "field__message", role: "alert", dataArea: "noticeStorageError", dataState: "error", text: state.storageError }) : null,
        content,
        hasHeaderAction || !footer ? null : el("footer", { className: "shell__footer" }, [footer]),
      ]),
    ]),
  ]);
}

function createWebComposeScreen(state, render) {
  const editing = state.screen === "notice-edit";
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, placeholder: "공지 제목을 입력해 주세요.", dataField: "noticeTitle" });
  const contentInput = el("textarea", { className: "field__control notice-compose__content", value: state.draft.content, placeholder: "공지 내용을 입력해 주세요.", maxLength: 1000, dataField: "noticeContent" });
  const characterCount = el("output", { className: "notice-compose__character-count", dataArea: "noticeCharacterCount", text: `${contentInput.value.length}/1000` });
  titleInput.addEventListener("input", () => { state.draft.title = titleInput.value; state.draftDirty = true; updateDraftButton(); });
  contentInput.addEventListener("input", () => {
    state.draft.content = contentInput.value;
    state.draftDirty = true;
    characterCount.textContent = `${contentInput.value.length}/1000`;
    updateDraftButton();
  });
  const titleField = el("label", { className: "field", dataState: state.validation ? "invalid" : "valid" }, [
    el("span", { className: "field__label", text: "공지 제목 (등록 시 필수)" }), titleInput,
    el("span", { className: "field__message", text: state.validation }),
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
    state.photoValidation = "";
    render();
  });
  const photoList = el("ul", { className: "notice-photo-grid", dataArea: "noticePhotoList", dataState: state.draft.photos.length ? "filled" : "empty" }, state.draft.photos.length < NOTICE_PHOTO_LIMIT ? [photoAdd] : []);
  state.draft.photos.forEach((photo, index) => {
    const remove = el("button", { className: "notice-photo-grid__remove", type: "button", dataAction: "remove-notice-photo", ariaLabel: `${photo.name} 삭제`, text: "×", disabled: state.photoBusy });
    remove.addEventListener("click", () => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
      state.draft.photos.splice(index, 1);
      state.draftDirty = true;
      state.photoValidation = "";
      render();
    });
    const preview = el("img", { className: "notice-photo-grid__image", src: photo.previewUrl, alt: photo.name });
    photoList.append(el("li", { className: "notice-photo-grid__item", dataEntity: "noticePhoto", dataEntityId: `draft-photo-${index}` }, [preview, remove]));
  });
  const photoField = el("section", { className: "notice-compose__media field", dataState: state.photoValidation ? "invalid" : "valid" }, [
    el("div", { className: "notice-compose__media-heading" }, [el("span", { className: "field__label", text: `사진 (${state.draft.photos.length}/${NOTICE_PHOTO_LIMIT})` }), clearPhotos]),
    photoInput, photoList,
    state.photoBusy ? el("p", { role: "status", dataState: "loading", text: "사진을 불러오는 중입니다." }) : null,
    state.photoValidation ? el("p", { className: "field__message", role: "alert", text: state.photoValidation }) : null,
  ]);
  const contentField = el("label", { className: "field" }, [el("span", { className: "field__label", text: "내용 (선택)" }), contentInput, characterCount]);
  const cancel = button("취소", "cancel-create");
  cancel.addEventListener("click", () => {
    if (state.draftDirty) { state.modal = "notice-leave-create"; render(); }
    else navigateTo(state.editingNoticeId ? "notice-detail.html" : state.editingDraftId ? "notice-drafts.html" : "index.html", "web", "", state.editingNoticeId ? { id: state.editingNoticeId } : {});
  });
  const saveDraft = button("임시저장", "save-notice-draft", { className: "button button--secondary" });
  const updateDraftButton = () => { saveDraft.disabled = state.submitting || state.submissionComplete || state.photoBusy || Boolean(state.draftLoadError) || !hasNoticeDraftValues(state.draft); };
  updateDraftButton();
  saveDraft.addEventListener("click", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    saveNoticeDraftOnce(state, render, () => navigateTo("notice-drafts.html", "web", "", { saved: "1" }));
  });
  const sendNow = button(editing ? "완료" : "등록", "send-notice-now", { disabled: state.submitting || state.submissionComplete || state.photoBusy || Boolean(state.draftLoadError), dataTargetModal: editing ? null : "notice-publish-alert", dataTargetScreen: editing ? "notice-detail" : null });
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
    state.draftLoadError ? el("p", { className: "field__message", role: "alert", text: state.draftLoadError }) : null,
    el("div", { className: "notice-compose__card" }, [titleField, photoField, contentField]),
    createToast({ message: state.photoToastMessage, area: "noticePhotoLimitToast", platform: "web" }),
  ]);
  return createWebShell(state.screen, editing ? "공지사항 수정" : "공지사항 등록", content, el("div", { className: "notice-compose__actions", dataArea: "noticeSendActions" }, [el("div", { className: "cluster" }, [cancel, editing ? null : saveDraft, sendNow])]), state, render);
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
  if (state.modal === "notice-publish-alert") return createNoticePublishAlert(state, platform, render, () => navigateTo("index.html", platform));
  if (state.modal === "notice-readers") return createNoticeReadersModal(state, platform, render);
  if (isLeave || isDelete) {
    const close = button(isLeave ? "닫기" : "취소", isLeave ? "close-leave-notice" : "cancel-delete", { className: "button button--secondary" });
    close.addEventListener("click", () => { state.modal = ""; render(); });
    const confirm = button(isLeave ? "등록 취소" : "삭제", isLeave ? "discard-notice-changes" : "confirm-delete");
    confirm.addEventListener("click", () => {
      if (isLeave) {
        navigateTo(state.editingNoticeId ? "notice-detail.html" : state.editingDraftId ? "notice-drafts.html" : "index.html", platform, "", state.editingNoticeId ? { id: state.editingNoticeId } : {});
        return;
      }
      if (commit(state, render, () => { state.notices = state.notices.filter((item) => item.id !== state.selectedId); })) navigateTo("index.html", platform);
    });
    const title = isLeave ? "공지 등록 취소" : "공지사항 삭제";
    return createAlert({ modal: state.modal, title, platform, hostScreen: state.screen, children: [
      el("h2", { text: title }),
      el("p", { text: isLeave ? "작성된 내용은 저장되지 않습니다." : `‘${state.selected()?.title || "공지사항"}’ 공지사항을 삭제할까요? 삭제 후 복구할 수 없습니다.` }),
      state.storageError ? el("p", { role: "alert", dataState: "error", text: state.storageError }) : null,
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
        ? `최근 알림 전송 ${formatDateTime(getNoticeSentAt(notice, member.id), "전송 일시 정보 없음")}`
        : `열람 일시 ${formatDateTime(getReadAt(member), "열람 일시 정보 없음")}`;
      const memberInfo = el("div", { className: "notice-readers__member-info" }, [
        el("strong", { text: member.name }),
        el("span", { text: member.petNames?.length ? member.petNames.join(", ") : "반려견 정보 없음" }),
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
  const selectedMembers = readers.unread.filter((member) => selectedIds.has(member.id));
  const hasRecentRecipient = selectedMembers.some((member) => isNoticeResendBlocked(notice, member.id));
  const close = button("닫기", "close-notice-readers", { className: "text-button notice-readers__close" });
  close.addEventListener("click", () => { state.resendSelectedMemberIds = []; state.resendMessage = ""; state.modal = ""; render(); });
  const resend = button("알림 재전송", "resend-notice", { disabled: !selectedMembers.length || hasRecentRecipient, dataState: hasRecentRecipient ? "blocked" : selectedMembers.length ? "enabled" : "disabled" });
  resend.addEventListener("click", () => {
    if (!selectedMembers.length || hasRecentRecipient) return;
    try { state.refreshNotices(); }
    catch { state.resendMessage = "최신 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."; render(); return; }
    const latestNotice = state.notices.find((item) => item.id === notice.id);
    if (!latestNotice) {
      state.resendMessage = "공지사항을 찾을 수 없습니다. 목록을 새로고침해 주세요.";
      render();
      return;
    }
    if (selectedMembers.some((member) => isNoticeResendBlocked(latestNotice, member.id) || latestNotice.readAtByMemberId?.[member.id])) {
      state.resendSelectedMemberIds = [];
      state.resendMessage = `이미 열람했거나 최근 ${NOTICE_RESEND_COOLDOWN_HOURS}시간 내에 전송된 회원이 있어 재전송할 수 없습니다.`;
      render();
      return;
    }
    const previousSentAtByMemberId = { ...(latestNotice.sentAtByMemberId || {}) };
    const sentAtByMemberId = { ...previousSentAtByMemberId };
    const resentAt = state.getResendAttemptTime(notice.id, selectedMembers.map((member) => member.id));
    selectedMembers.forEach((member) => { sentAtByMemberId[member.id] = resentAt; });
    latestNotice.sentAtByMemberId = sentAtByMemberId;
    try {
      state.persist([{ notice: latestNotice, recipientIds: selectedMembers.map((member) => member.id), deliveryReason: "resend", sentAt: resentAt }]);
      state.clearResendAttempt(notice.id, selectedMembers.map((member) => member.id));
      state.resendSelectedMemberIds = [];
      state.resendMessage = `${selectedMembers.length}명에게 알림을 재전송했습니다.`;
    } catch {
      latestNotice.sentAtByMemberId = previousSentAtByMemberId;
      state.resendMessage = "알림을 재전송하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    }
    render();
  });
  const overlay = el("section", { className: "overlay notice-readers", dataModal: "notice-readers", dataPlatform: platform, dataHostScreen: state.screen, role: "dialog", ariaModal: "true", ariaLabel: "열람 목록", tabIndex: -1 }, [
    el("header", { className: "overlay__header" }, [el("h2", { text: "열람 목록" }), close]),
    tabList,
    active.id === "unread" ? el("p", { className: "notice-readers__resend-guide", text: `${NOTICE_RESEND_COOLDOWN_HOURS}시간 안에 보낸 회원에게는 재전송 불가` }) : null,
    el("section", { className: "notice-readers__panel", role: "tabpanel", dataArea: "noticeReaderMembers", dataState: active.id }, [createMemberList(active.members, active.id)]),
    state.resendMessage ? el("p", { className: "notice-readers__message", role: "status", text: state.resendMessage }) : null,
    active.id === "unread" ? el("footer", { className: "overlay__actions" }, [resend]) : null,
  ]);
  return el("div", { className: "overlay-backdrop", dataArea: "modalHost" }, [overlay]);
}
