import { createElement as el } from "../../shared/utils/dom.js";
import { createAlert } from "../../shared/components/alert.js";
import { createToast, showToast } from "../../shared/components/toast.js";
import { createNotice, validateNotice } from "../../shared/services/notice-service.js";
import { upsertNoticeDraft } from "../../shared/services/notice-draft-service.js";
import { readNoticePhoto } from "../../shared/services/notice-photo-service.js";
import { DEFAULT_NOTICE_MEMBERS } from "../../shared/constants/default-notice-members.js";
import { createNoticePushNotifications } from "../../shared/storage/notice-push-storage.js";

function action(text, name, onClick, extra = {}, children = []) {
  const node = el("button", { className: "text-button notice-app__text-action", type: "button", text, dataAction: name, ...extra }, children);
  node.addEventListener("click", onClick);
  return node;
}

function compactAction(symbol, label, actionName, onClick, extra = {}) {
  const { className = "", ...buttonOptions } = extra;
  return action(symbol, actionName, onClick, { className: `text-button notice-app__compact-action ${className}`.trim(), ariaLabel: label, ...buttonOptions });
}

function go(path, params = {}) {
  const query = new URLSearchParams({ platform: "app", ...params });
  window.location.assign(`${path}?${query}`);
}

function localDate(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateText(value, full = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: full ? "short" : "long" }).format(date);
  return `${full ? `${date.getFullYear()}년 ` : ""}${date.getMonth() + 1}월 ${date.getDate()}일 ${full ? `(${weekday})` : weekday}`;
}

function dateTimeText(value, fallback) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : fallback;
}

function monthText(month) {
  const [year, value] = month.split("-");
  return `${year}년 ${Number(value)}월`;
}

function header(title, left = null, right = null, home = false, onTitleClick = null) {
  const titleNode = onTitleClick
    ? el("h1", {}, [action(title, "open-news-type-options", onTitleClick, { className: "text-button notice-app__header-title", dataTargetModal: "news-type-options" }, [el("span", { ariaHidden: "true", text: "▼" })])])
    : el("h1", { text: title });
  return el("header", { className: `notice-app__header${home ? " notice-app__header--home" : ""}`, dataArea: "appHeader" }, [
    home ? null : el("div", { className: "notice-app__header-start" }, [left]),
    titleNode,
    el("div", { className: "notice-app__header-end" }, [right]),
  ]);
}

const APP_SCREEN_PARENTS = {
  "notice-create": "notice-list",
  "notice-drafts": "notice-list",
  "notice-detail": "notice-list",
};

function screen(state, title, children, headerNode) {
  return el("div", { className: "notice-app", dataScreen: state.screen, dataPlatform: "app", dataParentScreen: APP_SCREEN_PARENTS[state.screen] || null, inert: Boolean(state.modal) }, [
    headerNode || header(title), ...children,
  ]);
}

function empty(text, detail = "") {
  return el("div", { className: "notice-app__empty", dataState: "empty" }, [el("strong", { text }), detail ? el("span", { text: detail }) : null]);
}

function errorMessage(state) {
  return state.storageError ? el("p", { className: "notice-app__error", role: "alert", text: state.storageError }) : null;
}

function reportStorageError(state) {
  state.storageError = "저장하지 못했습니다. 저장 공간을 확인하거나 사진 용량을 줄인 뒤 다시 시도해 주세요.";
}

const NOTICE_CONTENT_MAX_LENGTH = 1000;
const NOTICE_CONTENT_LIMIT_MESSAGE = "공지 내용은 최대 1,000자까지 입력할 수 있습니다.";

function showContentLimitToast(state, toast) {
  state.toastMessage = NOTICE_CONTENT_LIMIT_MESSAGE;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = showToast(toast, state.toastMessage, { onDismiss: () => {
    state.toastMessage = "";
    state.toastTimer = null;
  } });
}

export function createAppNoticeScreen(state, render) {
  if (state.screen === "notice-create") return createComposeScreen(state, render);
  if (state.screen === "notice-drafts") return createDraftScreen(state, render);
  if (state.screen === "notice-detail") return createDetailScreen(state, render);
  return createHomeScreen(state, render);
}

function createNavigation() {
  return el("nav", { className: "notice-app__navigation", dataArea: "appNavigation", ariaLabel: "하단 메뉴" }, [
    el("ul", {}, ["일정", "소식", "회원", "더보기"].map((label) => {
      const navigation = label === "소식"
        ? action(label, "open-report-home", () => go("report-home.html"), { className: "text-button notice-app__navigation-button", dataState: "active", ariaCurrent: "page" })
        : el("span", {
          className: "text-button notice-app__navigation-button", text: label,
          dataState: "unavailable", ariaDisabled: "true",
        });
      return el("li", {}, [navigation]);
    })),
  ]);
}

function createRecord(record, isDraft = false) {
  const preview = (record.photos || []).find((photo) => photo.previewUrl);
  return [
    el("div", { className: "notice-app__record-heading" }, [
      el("small", { text: isDraft ? `${dateText(record.savedAt).split(" ").slice(0, 2).join(" ")}에 저장` : dateText(record.createdAt) }),
      el("strong", { text: record.title || "제목 없음" }),
    ]),
    record.content ? el("p", { className: "notice-app__record-excerpt", text: record.content }) : null,
    preview ? el("img", { className: "notice-app__record-preview", src: preview.previewUrl, alt: preview.name }) : null,
  ];
}

function createHomeScreen(state, render) {
  const notices = state.notices.filter((notice) => notice.status === "sent").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const filtered = notices.filter((notice) => !state.dateFilter || localDate(notice.createdAt) === state.dateFilter);
  const groups = new Map();
  filtered.forEach((notice) => {
    const month = localDate(notice.createdAt).slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(notice);
  });
  if (!groups.size) groups.set(state.dateFilter?.slice(0, 7) || localDate(Date.now()).slice(0, 7), []);
  const content = el("main", { className: "notice-app__home", dataArea: "noticeList", dataState: state.dateFilter ? "filtered" : "all" });
  groups.forEach((items, month) => {
    const dateInput = el("input", { type: "date", value: state.dateFilter, ariaLabel: "공지사항 날짜 이동", dataField: "noticeFilterDate" });
    dateInput.addEventListener("change", () => { state.dateFilter = dateInput.value; render(); });
    const filter = el("label", { className: "notice-app__date-trigger" }, [
      el("strong", { text: state.dateFilter ? dateText(`${state.dateFilter}T00:00:00`, true).replace(/ \(.+\)$/, "") : monthText(month) }),
      dateInput,
    ]);
    const reset = state.dateFilter ? action("초기화", "reset-notice-date-filter", () => { state.dateFilter = ""; render(); }) : null;
    content.append(el("div", { className: "notice-app__month-bar", dataArea: "noticeDateFilter" }, [filter, reset]));
    const list = el("ul", { className: "notice-app__record-list", dataArea: "noticeRecords" });
    items.forEach((notice) => {
      const hasPhoto = notice.photos?.some((photo) => photo.previewUrl);
      const link = el("a", { className: `notice-app__record${hasPhoto ? " notice-app__record--with-photo" : ""}`, href: `notice-detail.html?platform=app&id=${encodeURIComponent(notice.id)}`, dataAction: "open-detail", dataTargetScreen: "notice-detail", dataHasPhoto: Boolean(hasPhoto) }, createRecord(notice));
      list.append(el("li", { dataEntity: "notice", dataEntityId: notice.id }, [link]));
    });
    content.append(items.length ? list : empty(state.dateFilter ? "선택한 날짜에 등록된 공지사항이 없습니다." : "등록된 공지사항이 없습니다.", "새 공지사항을 작성해 주세요."));
  });
  const drafts = action("보관함", "open-notice-drafts", () => go("notice-drafts.html"), { className: "text-button notice-app__header-action", dataTargetScreen: "notice-drafts" });
  const create = action("공지사항 작성", "open-create", () => go("notice-create.html"), { className: "notice-app__fab", dataTargetScreen: "notice-create" });
  return screen(state, "공지사항", [content, create, createNavigation()], header("공지사항", null, drafts, true, () => { state.modal = "news-type-options"; render(); }));
}

export function createAppReportHome(state, render) {
  const content = el("main", { className: "notice-app__home", dataArea: "reportHome", dataState: "empty" }, [
    el("div", { className: "notice-app__month-bar" }, [el("strong", { text: monthText(localDate(Date.now()).slice(0, 7)) })]),
    empty("등록된 알림장이 없습니다.", "알림장 기능은 준비 중입니다."),
  ]);
  const drafts = el("button", { className: "text-button notice-app__header-action", type: "button", text: "보관함", disabled: true, dataState: "unavailable" });
  const create = el("button", { className: "notice-app__fab", type: "button", text: "알림장 작성", disabled: true, dataState: "unavailable" });
  return screen({ ...state, screen: "report-home" }, "알림장", [content, create, createNavigation()], header("알림장", null, drafts, true, () => { state.modal = "news-type-options"; render(); }));
}

function createDraftScreen(state, render) {
  const selection = state.draftSelectionMode;
  const selected = new Set(state.selectedDraftIds);
  const allSelected = state.drafts.length > 0 && state.drafts.every((draft) => selected.has(draft.id));
  const back = compactAction("←", selection ? "선택 모드 종료" : "공지사항 홈", "back-from-notice-drafts", () => {
    if (selection) { state.draftSelectionMode = false; state.selectedDraftIds = []; render(); }
    else go("index.html");
  }, selection ? {} : { dataTargetScreen: "notice-list" });
  const select = action(selection ? (allSelected ? "전체 해제" : "전체 선택") : "선택", "select-notice-drafts", () => {
    if (!selection) state.draftSelectionMode = true;
    else state.selectedDraftIds = allSelected ? [] : state.drafts.map((draft) => draft.id);
    render();
  }, { className: "text-button notice-app__text-action notice-app__draft-select", disabled: !state.drafts.length });
  const list = el("ul", { className: "notice-app__record-list notice-app__draft-list", dataArea: "noticeDrafts", dataState: selection ? "selection" : "browsing" });
  state.drafts.forEach((draft) => {
    const isSelected = selected.has(draft.id);
    const hasPhoto = draft.photos?.some((photo) => photo.previewUrl);
    const row = action(null, selection ? "toggle-notice-draft" : "open-notice-draft", () => {
      if (selection) {
        state.selectedDraftIds = isSelected ? state.selectedDraftIds.filter((id) => id !== draft.id) : [...state.selectedDraftIds, draft.id];
        render();
      } else go("notice-create.html", { draftId: draft.id });
    }, { className: `notice-app__record${hasPhoto ? " notice-app__record--with-photo" : ""}`, ariaPressed: selection ? isSelected : null, dataTargetScreen: selection ? null : "notice-create", dataState: selection ? (isSelected ? "selected" : "unselected") : "browsing", dataHasPhoto: Boolean(hasPhoto) }, [
      ...createRecord(draft, true),
      selection ? el("span", { className: "notice-app__selection-mark", ariaHidden: "true" }, [isSelected ? el("span", { className: "notice-app__selection-check", text: "✓" }) : el("span", { className: "notice-app__selection-circle" })]) : null,
    ]);
    list.append(el("li", { dataEntity: "noticeDraft", dataEntityId: draft.id }, [row]));
  });
  const retention = !selection ? el("p", { className: "notice-app__retention", dataArea: "noticeDraftRetention", text: "저장일 기준 최대 7일까지 보관할 수 있습니다." }) : null;
  const remove = selection ? action("삭제", "delete-selected-notice-drafts", () => { state.modal = "notice-drafts-delete-alert"; render(); }, { className: "notice-app__primary notice-app__delete-drafts", disabled: !selected.size, dataTargetModal: "notice-drafts-delete-alert" }) : null;
  return screen(state, "임시 보관함", [el("main", { className: "notice-app__drafts", dataArea: "noticeDraftList" }, [retention, errorMessage(state), state.drafts.length ? list : empty("임시 저장한 공지사항이 없습니다.")]), remove], header("임시 보관함", back, select));
}

function composeHasValues(state) {
  return Boolean(state.draft.title.trim() || state.draft.content.trim() || state.draft.photos.length);
}

function saveDraft(state) {
  const drafts = upsertNoticeDraft(state.drafts, state.draft, state.editingDraftId);
  const previous = state.drafts;
  state.drafts = drafts;
  try { state.persistDrafts(); } catch (error) { state.drafts = previous; throw error; }
  state.editingDraftId = drafts[0].id;
}

function closeCompose(state, render) {
  if (state.draftDirty) { state.modal = "notice-leave-create"; render(); }
  else go(state.editingDraftId ? "notice-drafts.html" : state.editingNoticeId ? "notice-detail.html" : "index.html", state.editingNoticeId ? { id: state.editingNoticeId } : {});
}

function submitCompose(state, render) {
  state.storageError = "";
  if (state.composeMode === "draft" && !state.editingNoticeId) {
    try { saveDraft(state); go("notice-drafts.html"); } catch { reportStorageError(state); render(); }
    return;
  }
  state.validation = validateNotice(state.draft);
  if (state.validation) { render(); document.querySelector('[data-field="noticeTitle"]')?.focus(); return; }
  try {
    if (state.editingNoticeId) {
      const notice = state.notices.find((item) => item.id === state.editingNoticeId);
      if (!notice) { state.storageError = "수정할 공지사항을 찾을 수 없습니다."; render(); return; }
      const previous = { ...notice };
      Object.assign(notice, { title: state.draft.title.trim(), content: state.draft.content.trim(), photos: state.draft.photos.map((photo) => ({ ...photo })) });
      try { state.persist(); } catch (error) { Object.assign(notice, previous); throw error; }
      go("notice-detail.html", { id: notice.id });
    } else {
      const existingDraft = state.editingDraftId ? state.notices.find((item) => item.id === state.editingDraftId) : null;
      const createdNotice = createNotice(state.draft);
      const notice = existingDraft || createdNotice;
      const now = new Date().toISOString();
      Object.assign(notice, {
        title: state.draft.title.trim(), content: state.draft.content.trim(), photos: state.draft.photos.map((photo) => ({ ...photo })), status: "sent",
        businessId: notice.businessId || createdNotice.businessId, businessName: notice.businessName || createdNotice.businessName,
        recipientMemberIds: notice.recipientMemberIds || createdNotice.recipientMemberIds,
        createdAt: notice.createdAt || now, sentAt: now, updatedAt: now,
      });
      if (!existingDraft) state.notices.unshift(notice);
      try {
        state.persist();
        createNoticePushNotifications(notice, notice.recipientMemberIds || [], "initial", now);
      } catch (error) { if (!existingDraft) state.notices.shift(); throw error; }
      go("index.html");
    }
  } catch { reportStorageError(state); render(); }
}

function openPhoto(state, render, index, context = "draft", fromAll = false) {
  state.photoIndex = index;
  state.photoContext = context;
  state.photoReturn = fromAll ? "notice-photo-all" : "";
  state.modal = "notice-photo-detail";
  render();
}

function removePhoto(state, render, index) {
  state.draft.photos.splice(index, 1);
  state.draftDirty = true;
  state.photoValidation = "";
  render();
}

function createComposeScreen(state, render) {
  const editing = Boolean(state.editingNoticeId);
  const title = editing ? "공지사항 수정" : "공지사항 작성";
  const send = action(editing || state.composeMode === "draft" ? "저장" : "전송", "submit-app-notice", () => submitCompose(state, render), { disabled: state.photoBusy || Boolean(state.draftLoadError) || !composeHasValues(state) });
  const close = compactAction("×", "작성 화면 닫기", "close-notice-create", () => closeCompose(state, render));
  const tabs = !editing ? el("div", { className: "notice-app__compose-tabs", dataArea: "noticeComposeMode" }, [
    action("바로전송", "select-notice-send-mode", () => { state.composeMode = "send"; state.validation = ""; render(); }, { ariaPressed: state.composeMode === "send", dataState: state.composeMode === "send" ? "active" : "inactive" }),
    action("임시저장", "select-notice-draft-mode", () => { state.composeMode = "draft"; state.validation = ""; render(); }, { ariaPressed: state.composeMode === "draft", dataState: state.composeMode === "draft" ? "active" : "inactive" }),
  ]) : null;
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, placeholder: "공지 제목을 입력해 주세요.", dataField: "noticeTitle", ariaRequired: state.composeMode === "send", ariaInvalid: Boolean(state.validation) });
  const contentInput = el("textarea", { className: "notice-app__content-input", value: state.draft.content, placeholder: "회원들에게 전달할 공지 내용을 입력해 주세요.", dataField: "noticeContent" });
  const toast = createToast({ message: state.toastMessage, area: "noticeContentLimitToast" });
  const update = (field, value) => {
    state.draft[field] = value;
    state.draftDirty = true;
    send.disabled = state.photoBusy || Boolean(state.draftLoadError) || !composeHasValues(state);
  };
  titleInput.addEventListener("input", () => update("title", titleInput.value));
  contentInput.addEventListener("input", () => {
    if (contentInput.value.length > NOTICE_CONTENT_MAX_LENGTH) {
      contentInput.value = contentInput.value.slice(0, NOTICE_CONTENT_MAX_LENGTH);
      update("content", contentInput.value);
      showContentLimitToast(state, toast);
      return;
    }
    update("content", contentInput.value);
  });
  const input = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true, dataField: "noticePhotos" });
  const add = action("+", "add-notice-photos", () => input.click(), { className: "notice-app__add-photo", ariaLabel: "사진 추가", disabled: state.photoBusy || state.draft.photos.length >= 3 });
  input.addEventListener("change", async () => {
    const files = [...input.files];
    const images = files.filter((file) => file.type.startsWith("image/"));
    const remaining = 3 - state.draft.photos.length;
    state.photoBusy = true;
    state.photoValidation = "";
    render();
    try {
      const photos = await Promise.all(images.slice(0, remaining).map(readNoticePhoto));
      state.draft.photos.push(...photos);
      state.draftDirty = true;
      if (images.length > remaining) state.photoValidation = "사진은 최대 3장까지 첨부할 수 있습니다.";
      else if (images.length !== files.length) state.photoValidation = "사진만 첨부할 수 있습니다. 동영상은 지원하지 않습니다.";
    } catch (error) { state.photoValidation = error.message; }
    state.photoBusy = false;
    render();
  });
  const photoList = el("ul", { className: "notice-app__compose-photos", dataArea: "noticePhotoList", dataState: state.draft.photos.length ? "filled" : "empty" }, [el("li", {}, [add])]);
  state.draft.photos.forEach((photo, index) => {
    const thumbnail = action(null, "open-notice-photo", () => openPhoto(state, render, index), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })]);
    const remove = compactAction("×", `${photo.name} 삭제`, "remove-notice-photo", () => removePhoto(state, render, index), { className: "notice-app__photo-remove" });
    photoList.append(el("li", { dataEntity: "noticePhoto" }, [thumbnail, remove]));
  });
  const allPhotos = state.draft.photos.length ? action(`전체보기 (${state.draft.photos.length})`, "open-notice-photo-all", () => { state.photoContext = "draft"; state.modal = "notice-photo-all"; render(); }, { dataTargetModal: "notice-photo-all" }) : null;
  const content = el("main", { className: "notice-app__compose", dataArea: "noticeCreate" }, [
    tabs,
    state.draftLoadError ? el("p", { className: "notice-app__error", role: "alert", text: state.draftLoadError }) : null,
    errorMessage(state),
    el("label", { className: "notice-app__title-field field", dataState: state.validation ? "invalid" : "valid" }, [el("span", { className: "field__label", text: state.composeMode === "draft" && !editing ? "공지 제목" : "공지 제목 (필수)" }), titleInput, state.validation ? el("span", { className: "field__message", role: "alert", text: state.validation }) : null]),
    el("section", { className: "notice-app__media", dataArea: "noticeComposeMedia" }, [
      el("div", { className: "notice-app__media-heading" }, [el("span", { text: `사진 ${state.draft.photos.length}/3` }), allPhotos]),
      input, photoList,
      state.photoBusy ? el("p", { role: "status", text: "사진을 불러오는 중입니다." }) : null,
      state.photoValidation ? el("p", { className: "notice-app__error", role: "alert", text: state.photoValidation }) : null,
    ]),
    el("label", { className: "notice-app__content-field" }, [contentInput]),
  ]);
  return screen(state, title, [content, toast], header(title, close, send));
}

function getReaders(notice) {
  const ids = new Set(Object.keys(notice.readAtByMemberId || {}));
  return { read: DEFAULT_NOTICE_MEMBERS.filter((member) => ids.has(member.id)), unread: DEFAULT_NOTICE_MEMBERS.filter((member) => !ids.has(member.id)) };
}

function createDetailScreen(state, render) {
  const notice = state.selected();
  const back = compactAction("←", "공지사항 홈", "back-to-list", () => go("index.html"), { dataTargetScreen: "notice-list" });
  if (!notice) return screen(state, "공지 상세", [empty("공지사항을 찾을 수 없습니다.", "삭제되었거나 잘못된 주소입니다.")], header("공지 상세", back));
  const more = compactAction("⋯", "공지사항 메뉴", "open-notice-actions", () => { state.modal = "notice-actions"; render(); }, { dataTargetModal: "notice-actions" });
  const readers = getReaders(notice);
  const rate = DEFAULT_NOTICE_MEMBERS.length ? Math.round(readers.read.length / DEFAULT_NOTICE_MEMBERS.length * 100) : 0;
  const read = action(`열람률 ${rate}% 〉`, "open-notice-readers", () => { state.readerTab = "unread"; state.modal = "notice-readers"; render(); }, { className: "text-button notice-app__read-rate", dataTargetModal: "notice-readers" });
  const photos = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, 3);
  const photoList = photos.length ? el("ul", { className: "notice-app__detail-photos", dataArea: "noticeDetailPhotos", dataCount: photos.length }, photos.map((photo, index) => el("li", {}, [action(null, "open-notice-photo", () => openPhoto(state, render, index, "notice"), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })])]))) : null;
  const content = el("main", { className: "notice-app__detail", dataArea: "noticeDetail", dataEntity: "notice", dataEntityId: notice.id }, [
    el("div", { className: "notice-app__detail-meta" }, [el("time", { text: dateText(notice.createdAt, true), dateTime: notice.createdAt }), read]),
    el("section", { className: "notice-app__detail-title", dataArea: "noticeTitle" }, [el("h2", { text: notice.title })]),
    el("article", { className: "notice-app__detail-body" }, [photoList, el("p", { className: "notice-app__detail-text", text: notice.content || "내용이 없습니다.", dataState: notice.content ? "filled" : "empty" })]),
  ]);
  return screen(state, "공지 상세", [content], header("공지 상세", back, more));
}

function bottomSheet(state, modal, title, children, hostModal = "", fullscreen = false) {
  const readerVariant = modal === "notice-readers" ? " notice-app__bottomsheet--readers" : "";
  const sheet = el("section", { className: `notice-app__bottomsheet${readerVariant}${fullscreen ? " notice-app__bottomsheet--fullscreen" : ""}`, dataModal: modal, dataHostScreen: hostModal ? null : state.screen, dataHostModal: hostModal || null, role: "dialog", ariaModal: "true", ariaLabel: title, tabIndex: -1 }, children);
  return el("div", { className: `notice-app__backdrop${fullscreen ? " notice-app__backdrop--fullscreen" : ""}`, dataArea: "modalHost" }, [sheet]);
}

function cancelModal(state, render) { state.modal = ""; render(); }

function createDeleteDraftAlert(state, render) {
  return createAlert({ modal: "notice-drafts-delete-alert", title: "공지사항 삭제 확인", hostScreen: state.screen, children: [
    el("p", { text: `${state.selectedDraftIds.length}개의 공지사항을 삭제하시겠습니까?` }), errorMessage(state),
    el("div", { className: "feedback-alert__actions" }, [
      action("취소", "cancel-delete-notice-drafts", () => cancelModal(state, render)),
      action("삭제", "confirm-delete-notice-drafts", () => {
        const oldDrafts = state.drafts;
        state.drafts = state.drafts.filter((draft) => !state.selectedDraftIds.includes(draft.id));
        try { state.persistDrafts(); state.selectedDraftIds = []; state.draftSelectionMode = false; state.storageError = ""; cancelModal(state, render); }
        catch { state.drafts = oldDrafts; reportStorageError(state); render(); }
      }, { className: "notice-app__primary" }),
    ]),
  ] });
}

function createActionSheet(state, render) {
  return bottomSheet(state, "notice-actions", "공지사항 메뉴", [
    action("수정", "open-edit", () => go("notice-create.html", { editId: state.selectedId }), { className: "notice-app__sheet-action", dataTargetScreen: "notice-create" }),
    action("삭제", "open-delete-alert", () => { state.modal = "notice-delete-alert"; render(); }, { className: "notice-app__sheet-action", dataTargetModal: "notice-delete-alert" }),
    action("닫기", "close-notice-actions", () => cancelModal(state, render), { className: "notice-app__sheet-action" }),
  ]);
}

function createDeleteNoticeSheet(state, render) {
  return bottomSheet(state, "notice-delete-alert", "공지사항 삭제", [el("h2", { text: "공지사항 삭제" }), el("p", { text: "이 공지사항을 삭제할까요? 삭제 후 복구할 수 없습니다." }), errorMessage(state),
    el("div", { className: "notice-app__bottomsheet-actions" }, [action("취소", "cancel-delete", () => cancelModal(state, render)), action("삭제", "confirm-delete", () => {
      const oldNotices = state.notices;
      state.notices = state.notices.filter((notice) => notice.id !== state.selectedId);
      try { state.persist(); go("index.html"); } catch { state.notices = oldNotices; reportStorageError(state); render(); }
    }, { className: "notice-app__primary" })]),
  ]);
}

function createReadersSheet(state, render) {
  const notice = state.selected();
  const readers = getReaders(notice);
  const activeTab = state.readerTab === "read" ? "read" : "unread";
  const selectedIds = new Set(state.resendSelectedMemberIds);
  const sentAtFor = (member, sourceNotice = notice) => sourceNotice.sentAtByMemberId?.[member.id] || sourceNotice.createdAt;
  const sentWithinFourHours = (member, sourceNotice = notice) => {
    const sentAt = Date.parse(sentAtFor(member, sourceNotice));
    return Number.isFinite(sentAt) && sentAt >= Date.now() - 4 * 60 * 60 * 1000;
  };
  const tabs = [
    { id: "read", label: "열람", members: readers.read },
    { id: "unread", label: "미열람", members: readers.unread },
  ];
  const active = tabs.find((tab) => tab.id === activeTab);
  const tabList = el("div", { className: "notice-app__reader-tabs", role: "tablist", ariaLabel: "열람 상태" }, tabs.map((tab) => action(`${tab.label} (${tab.members.length})`, `select-notice-${tab.id}`, () => { state.readerTab = tab.id; render(); }, {
    className: "notice-app__reader-tab", role: "tab", ariaSelected: tab.id === activeTab, dataState: tab.id === activeTab ? "active" : "inactive",
  })));
  const members = active.members.length
    ? el("ul", { className: "notice-app__reader-list", dataState: active.id }, active.members.map((member) => {
      const selectable = active.id === "unread";
      const blocked = selectable && sentWithinFourHours(member);
      const isSelected = selectedIds.has(member.id) && !blocked;
      const detail = selectable
        ? `최근 알림 전송 ${dateTimeText(sentAtFor(member), "전송 일시 정보 없음")}`
        : `열람 일시 ${dateTimeText(notice.readAtByMemberId?.[member.id], "열람 일시 정보 없음")}`;
      const memberInfo = el("div", { className: "notice-app__reader-member-info" }, [
        el("strong", { text: member.name }),
        el("span", { text: member.petNames?.length ? member.petNames.join(", ") : "반려견 정보 없음" }),
        el("small", { text: detail }),
      ]);
      const contents = [el("span", { className: "notice-app__reader-member-avatar", text: member.name.slice(0, 1) }), memberInfo];
      if (!selectable) return el("li", { dataEntity: "member", dataEntityId: member.id }, [el("div", { className: "notice-app__reader-member" }, contents)]);
      const option = action(null, "toggle-resend-member", () => {
        state.resendSelectedMemberIds = isSelected
          ? state.resendSelectedMemberIds.filter((id) => id !== member.id)
          : [...state.resendSelectedMemberIds, member.id];
        state.resendMessage = "";
        render();
      }, {
        className: "notice-app__reader-member-option", disabled: blocked, dataEntity: "member", dataEntityId: member.id,
        dataState: blocked ? "blocked" : isSelected ? "selected" : "unselected", dataResendBlocked: blocked, ariaPressed: isSelected,
      }, contents);
      return el("li", {}, [option]);
    }))
    : el("p", { className: "notice-app__reader-empty", dataState: "empty", text: `${active.label} 회원이 없습니다.` });
  const panel = el("section", { className: "notice-app__reader-panel", role: "tabpanel", dataArea: "noticeReaderMembers", dataState: active.id }, [members]);
  const selectedMembers = readers.unread.filter((member) => selectedIds.has(member.id));
  const hasRecentRecipient = selectedMembers.some((member) => sentWithinFourHours(member));
  const resend = action("알림 재전송", "resend-notice", () => {
    if (!selectedMembers.length || hasRecentRecipient) return;
    state.refreshNotices();
    const latestNotice = state.notices.find((item) => item.id === notice.id);
    if (!latestNotice) {
      state.resendMessage = "공지사항을 찾을 수 없습니다. 목록을 새로고침해 주세요.";
      render();
      return;
    }
    if (selectedMembers.some((member) => sentWithinFourHours(member, latestNotice))) {
      state.resendSelectedMemberIds = [];
      state.resendMessage = "최근 4시간 내에 전송된 회원이 있어 재전송할 수 없습니다.";
      render();
      return;
    }
    const previousSentAtByMemberId = { ...(latestNotice.sentAtByMemberId || {}) };
    const sentAtByMemberId = { ...previousSentAtByMemberId };
    const resentAt = new Date().toISOString();
    selectedMembers.forEach((member) => { sentAtByMemberId[member.id] = resentAt; });
    latestNotice.sentAtByMemberId = sentAtByMemberId;
    try {
      state.persist();
      createNoticePushNotifications(latestNotice, selectedMembers.map((member) => member.id), "resend", resentAt);
      state.resendSelectedMemberIds = [];
      state.resendMessage = `${selectedMembers.length}명에게 알림을 재전송했습니다.`;
    } catch {
      latestNotice.sentAtByMemberId = previousSentAtByMemberId;
      state.resendMessage = "알림을 재전송하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    }
    render();
  }, { className: "notice-app__reader-resend", disabled: !selectedMembers.length || hasRecentRecipient, dataState: hasRecentRecipient ? "blocked" : selectedMembers.length ? "enabled" : "disabled" });
  const close = action("닫기", "close-notice-readers", () => { state.resendSelectedMemberIds = []; state.resendMessage = ""; cancelModal(state, render); }, { className: "notice-app__reader-close" });
  const sheetHeader = el("header", { className: "notice-app__reader-header" }, [close, el("h2", { text: "열람 목록" }), el("span", { ariaHidden: "true" })]);
  return bottomSheet(state, "notice-readers", "열람 목록", [
    sheetHeader,
    tabList,
    active.id === "unread" ? el("p", { className: "notice-app__reader-resend-guide", text: "4시간 안에 보낸 회원에게는 재전송 불가" }) : null,
    panel,
    state.resendMessage ? el("p", { className: "notice-app__reader-resend-message", role: "status", text: state.resendMessage }) : null,
    active.id === "unread" ? el("footer", { className: "notice-app__bottomsheet-actions" }, [resend]) : null,
  ]);
}

function createLeaveAlert(state, render) {
  return createAlert({ modal: "notice-leave-create", title: "작성 취소", hostScreen: state.screen, children: [el("h2", { text: "작성을 취소하시겠습니까?" }), el("p", { text: "작성된 내용은 저장되지 않습니다." }),
    el("div", { className: "feedback-alert__actions" }, [
      action("닫기", "close-leave-notice", () => cancelModal(state, render)),
      action("작성 취소", "discard-notice-changes", () => go(state.editingNoticeId ? "notice-detail.html" : state.editingDraftId ? "notice-drafts.html" : "index.html", state.editingNoticeId ? { id: state.editingNoticeId } : {})),
    ]),
  ] });
}

function createNewsTypeSheet(state, render) {
  return bottomSheet(state, "news-type-options", "소식 선택", [
    el("h2", { text: "소식 선택" }),
    action("알림장", "select-report-home", () => go("report-home.html"), { className: "notice-app__sheet-action", dataTargetScreen: "report-home" }),
    action("공지사항", "select-notice-home", () => go("index.html"), { className: "notice-app__sheet-action", dataTargetScreen: "notice-list" }),
    action("닫기", "close-news-type-options", () => cancelModal(state, render), { className: "notice-app__sheet-action" }),
  ]);
}

function getPhotos(state) { return (state.photoContext === "draft" ? state.draft.photos : state.selected()?.photos || []).filter((photo) => photo.previewUrl); }

function createPhotoAll(state, render) {
  const photos = getPhotos(state);
  const close = compactAction("←", "작성 화면으로", "close-notice-photo-all", () => cancelModal(state, render));
  const list = el("ul", { className: "notice-app__photo-grid", dataArea: "noticePhotoGallery" });
  photos.forEach((photo, index) => {
    const open = action(null, "open-notice-photo", () => openPhoto(state, render, index, state.photoContext, true), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })]);
    const remove = state.photoContext === "draft" ? compactAction("×", `${photo.name} 삭제`, "remove-notice-photo", () => removePhoto(state, render, index), { className: "notice-app__photo-remove" }) : null;
    list.append(el("li", { dataEntity: "noticePhoto" }, [open, remove]));
  });
  return bottomSheet(state, "notice-photo-all", `전체보기 (${photos.length})`, [header(`전체보기 (${photos.length})`, close), photos.length ? list : empty("첨부한 사진이 없습니다.")], "", true);
}

function createPhotoDetail(state, render) {
  const photos = getPhotos(state);
  state.photoIndex = Math.max(0, Math.min(state.photoIndex, photos.length - 1));
  const photo = photos[state.photoIndex];
  const close = compactAction("×", "사진 상세보기 닫기", "close-notice-photo-detail", () => { state.modal = state.photoReturn; render(); });
  const save = action("저장", "download-notice-photo", () => {
    if (!photo) return;
    const link = el("a", { href: photo.previewUrl, download: photo.name || "notice-photo" });
    document.body.append(link); link.click(); link.remove();
  }, { disabled: !photo });
  const body = el("div", { className: "notice-app__photo-stage", dataArea: "noticePhotoDetail" }, [photo ? el("img", { src: photo.previewUrl, alt: photo.name }) : empty("사진이 없습니다.")]);
  const move = (direction) => { const index = state.photoIndex + direction; if (index >= 0 && index < photos.length) { state.photoIndex = index; render(); } };
  let touchStart = 0;
  body.addEventListener("touchstart", (event) => { touchStart = event.changedTouches[0].clientX; }, { passive: true });
  body.addEventListener("touchend", (event) => { const distance = event.changedTouches[0].clientX - touchStart; if (Math.abs(distance) > 45) move(distance > 0 ? -1 : 1); }, { passive: true });
  const pager = photos.length > 1 ? el("nav", { className: "notice-app__photo-pagination", ariaLabel: "사진 이동" }, [compactAction("‹", "이전 사진", "previous-notice-photo", () => move(-1), { disabled: state.photoIndex === 0 }), compactAction("›", "다음 사진", "next-notice-photo", () => move(1), { disabled: state.photoIndex === photos.length - 1 })]) : null;
  const node = bottomSheet(state, "notice-photo-detail", "사진 상세보기", [header(`${photos.length ? state.photoIndex + 1 : 0}/${photos.length}`, close, save), body, pager], state.photoReturn, true);
  node.addEventListener("keydown", (event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); move(event.key === "ArrowLeft" ? -1 : 1); } });
  return node;
}

export function createAppNoticeOverlays(state, render) {
  if (!state.modal) return [];
  if (state.modal === "notice-photo-all") return [createPhotoAll(state, render)];
  if (state.modal === "notice-photo-detail") {
    const gallery = state.photoReturn ? createPhotoAll(state, render) : null;
    if (gallery) gallery.inert = true;
    return [...(gallery ? [gallery] : []), createPhotoDetail(state, render)];
  }
  const factories = {
    "notice-drafts-delete-alert": createDeleteDraftAlert,
    "notice-actions": createActionSheet, "notice-delete-alert": createDeleteNoticeSheet,
    "notice-readers": createReadersSheet, "notice-leave-create": createLeaveAlert, "news-type-options": createNewsTypeSheet,
  };
  return factories[state.modal] ? [factories[state.modal](state, render)] : [];
}
