import { canOpenNotice } from "./notice-entry.js";
import { createElement as el } from "../../shared/utils/dom.js";
import { getNoticeSentAt, hasNoticeDraftValues, isNoticeResendBlocked, NOTICE_RESEND_COOLDOWN_HOURS, noticeSaveErrorMessage } from "../../shared/services/notice-service.js";
import { createAlert } from "../../shared/components/alert.js";
import { createToast, showToast } from "../../shared/components/toast.js";
import { NOTICE_PHOTO_LIMIT } from "../../shared/services/notice-photo-service.js";
import { attachNoticePhotos } from "./notice-photos.js";
import { createNoticeNotificationConfirmation, clearNoticeTitleError, requestNoticePublish, saveNoticeDraftOnce, saveNoticeEditOnce } from "./notice-compose.js";
import { DEFAULT_NOTICE_MEMBERS } from "../../shared/constants/default-notice-members.js";
import { getNoticeReaders, getNoticeReadRate } from "../../shared/services/notice-members-service.js";
import { createNoticeSearch, matchesNoticeSearch } from "./notice-search.js";
import { createSelectAllReadersButton } from "./notice-reader-selection.js";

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

function header(title, left = null, right = null, home = false) {
  const homeClass = home ? " notice-app__header--home" : "";
  const backClass = home && left ? " notice-app__header--with-back" : "";
  return el("header", { className: `notice-app__header${homeClass}${backClass}`, dataArea: "appHeader" }, [
    home && !left ? null : el("div", { className: "notice-app__header-start" }, [left]),
    title ? el("h1", { text: title }) : null,
    el("div", { className: "notice-app__header-end" }, [right]),
  ]);
}

const APP_SCREEN_PARENTS = {
  "notice-create": "notice-list",
  "notice-edit": "notice-detail",
  "notice-drafts": "notice-list",
  "notice-detail": "notice-list",
};

function screen(state, title, children, headerNode) {
  return el("div", { className: "notice-app", dataScreen: state.screen, dataPlatform: "app", dataParentScreen: APP_SCREEN_PARENTS[state.screen] || null, inert: Boolean(state.modal) || state.submitting, dataSubmissionState: state.submitting ? "pending" : state.submissionComplete ? "saved" : "idle" }, [
    headerNode || header(title),
    ...children,
  ]);
}

function empty(text, detail = "") {
  return el("div", { className: "notice-app__empty", dataState: "empty" }, [el("strong", { text }), detail ? el("span", { text: detail }) : null]);
}

function reportStorageError(state, error) {
  state.storageError = noticeSaveErrorMessage(error);
}

const NOTICE_CONTENT_MAX_LENGTH = 1000;
const NOTICE_CONTENT_LIMIT_MESSAGE = "최대 1,000자까지 입력할 수 있습니다.";

function showContentLimitToast(state, toast) {
  state.toastMessage = NOTICE_CONTENT_LIMIT_MESSAGE;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = showToast(toast, state.toastMessage, { onDismiss: () => {
    state.toastMessage = "";
    state.toastTimer = null;
  } });
}

export function createAppNoticeScreen(state, render) {
  if (state.screen === "notice-create" || state.screen === "notice-edit") return createComposeScreen(state, render);
  if (state.screen === "notice-drafts") return createDraftScreen(state, render);
  if (state.screen === "notice-detail") return createDetailScreen(state, render);
  return createHomeScreen(state, render);
}

function createNavigation(activeTab = "알림장") {
  const destinations = {
    "알림장": { path: "report-home.html", target: "report-home" },
    "더보기": { path: "more.html", target: "more" },
  };
  return el("nav", { className: "app__navigation", dataArea: "appNavigation", ariaLabel: "하단 메뉴" }, [
    el("ul", {}, ["일정", "알림장", "회원", "더보기"].map((label) => {
      const destination = destinations[label];
      const active = label === activeTab;
      const className = "text-button app__navigation-button";
      const navigation = destination && !(active && activeTab === "더보기")
        ? action(label, `open-${destination.target}`, () => go(destination.path), { className, dataState: active ? "active" : "available", ariaCurrent: active ? "page" : null, dataTargetScreen: destination.target })
        : activeTab === "더보기"
        ? el("button", { type: "button", text: label, className, dataState: active ? "active" : null, ariaCurrent: active ? "page" : null })
        : el("span", {
          className, text: label,
          dataState: "unavailable", ariaDisabled: "true",
        });
      return el("li", {}, [navigation]);
    })),
  ]);
}

function staticButton(text, className) {
  return el("button", { type: "button", text, className });
}

function moreMenu(labels, area) {
  return el("ul", { className: "notice-app__more-menu", dataArea: area }, labels.map((label) =>
    el("li", {}, [staticButton(label, "text-button notice-app__more-row")])
  ));
}

export function createAppMoreScreen() {
  const notifications = staticButton("알림", "text-button notice-app__header-action");
  const profile = el("section", { className: "notice-app__more-profile", dataArea: "moreProfile", ariaLabel: "계정 정보" }, [
    el("img", { src: "./img/defaultProfile.svg", alt: "", width: 64, height: 64 }),
    el("div", {}, [el("span", { text: "아이디" }), el("strong", { text: "chohj1948" })]),
  ]);
  const shortcuts = el("ul", { className: "notice-app__more-shortcuts", dataArea: "moreShortcuts" }, [
    el("li", {}, [staticButton("이용권", "button button--secondary")]),
    el("li", {}, [staticButton("태그 관리", "button button--secondary")]),
    el("li", {}, [action("공지 관리", "open-notice-list", () => go("index.html"), {
      className: "button button--secondary", dataTargetScreen: "notice-list",
    })]),
  ]);
  const content = el("section", { className: "notice-app__more-content", dataArea: "moreContent" }, [
    profile,
    shortcuts,
    moreMenu(["자주 묻는 질문", "카톡 문의"], "moreSupport"),
    moreMenu(["공지사항 & 새소식", "개인정보 처리 방침", "서비스 이용약관"], "moreInformation"),
    staticButton("로그아웃", "text-button notice-app__more-logout"),
  ]);
  return screen({ screen: "more" }, "더보기", [content, createNavigation("더보기")],
    header("", null, notifications, true));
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
  const notices = state.notices
    .filter((notice) => notice.status === "sent" && matchesNoticeSearch(notice, state.searchQuery))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const searching = Boolean(state.searchQuery.trim());
  const list = el("ul", { className: "notice-app__record-list", dataArea: "noticeRecords" });
  notices.forEach((notice) => {
    const hasPhoto = notice.photos?.some((photo) => photo.previewUrl);
    const link = el("a", { className: `notice-app__record${hasPhoto ? " notice-app__record--with-photo" : ""}`, href: `notice-detail.html?platform=app&id=${encodeURIComponent(notice.id)}`, dataAction: "open-detail", dataTargetScreen: "notice-detail", dataHasPhoto: Boolean(hasPhoto) }, createRecord(notice));
    link.addEventListener("click", (event) => {
      if (!canOpenNotice(state, render, notice.id, "sent")) event.preventDefault();
    });
    list.append(el("li", { dataEntity: "notice", dataEntityId: notice.id }, [link]));
  });
  const content = el("main", { className: "notice-app__home", dataArea: "noticeList", dataState: searching ? "filtered" : "all" }, [
    createNoticeSearch(state, render),
    notices.length ? list : state.storageError ? null : empty(searching ? "검색 결과가 없습니다." : "등록된 공지사항이 없습니다."),
  ]);
  const drafts = action("보관함", "open-notice-drafts", () => go("notice-drafts.html"), { className: "text-button notice-app__header-action", dataTargetScreen: "notice-drafts" });
  const create = action("공지사항 등록", "open-create", () => go("notice-create.html"), { className: "notice-app__fab", dataTargetScreen: "notice-create" });
  const back = action("뒤로가기", "return-to-more", () => go("more.html"), {
    className: "text-button notice-app__header-action", dataTargetScreen: "more",
  });
  return screen(state, "공지사항", [content, create], header("공지사항", back, drafts, true));
}

export function createAppReportHome() {
  const content = el("main", { className: "notice-app__home", dataArea: "reportHome", dataState: "empty" }, [
    empty("작성된 알림장이 없습니다."),
  ]);
  const drafts = el("button", { className: "text-button notice-app__header-action", type: "button", text: "보관함", disabled: true, dataState: "unavailable" });
  const create = el("button", { className: "notice-app__fab", type: "button", text: "알림장 등록", disabled: true, dataState: "unavailable" });
  return screen({ screen: "report-home" }, "알림장", [content, create, createNavigation()], header("알림장", null, drafts, true));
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
      } else if (canOpenNotice(state, render, draft.id, "draft")) go("notice-create.html", { draftId: draft.id });
    }, { className: `notice-app__record${hasPhoto ? " notice-app__record--with-photo" : ""}`, ariaPressed: selection ? isSelected : null, dataTargetScreen: selection ? null : "notice-create", dataState: selection ? (isSelected ? "selected" : "unselected") : "browsing", dataHasPhoto: Boolean(hasPhoto) }, [
      ...createRecord(draft, true),
      selection ? el("span", { className: "notice-app__selection-mark", ariaHidden: "true" }, [isSelected ? el("span", { className: "notice-app__selection-check", text: "✓" }) : el("span", { className: "notice-app__selection-circle" })]) : null,
    ]);
    list.append(el("li", { dataEntity: "noticeDraft", dataEntityId: draft.id }, [row]));
  });
  const retention = !selection ? el("p", { className: "notice-app__retention", dataArea: "noticeDraftRetention", text: "저장일 기준 최대 7일까지 보관할 수 있습니다." }) : null;
  const remove = selection ? action("삭제", "delete-selected-notice-drafts", () => { state.modal = "notice-drafts-delete-alert"; render(); }, { className: "notice-app__primary notice-app__delete-drafts", disabled: !selected.size, dataTargetModal: "notice-drafts-delete-alert" }) : null;
  const draftContent = state.drafts.length ? list : state.storageError ? null : empty("임시 저장한 공지사항이 없습니다.");
  return screen(state, "임시 보관함", [el("main", { className: "notice-app__drafts", dataArea: "noticeDraftList" }, [retention, draftContent]), remove], header("임시 보관함", back, select));
}

function closeCompose(state, render) {
  if (state.draftDirty) { state.modal = "notice-leave-create"; render(); }
  else leaveCompose(state, render);
}

function leaveCompose(state, render) {
  if (state.editingNoticeId) {
    if (canOpenNotice(state, render, state.editingNoticeId, "sent")) {
      go("notice-detail.html", { id: state.editingNoticeId });
    }
    return;
  }
  go(state.editingDraftId ? "notice-drafts.html" : "index.html");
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
  render();
}

function createComposeScreen(state, render) {
  const editing = state.screen === "notice-edit";
  const title = editing ? "공지사항 수정" : "공지사항 등록";
  const submissionBlocked = () => state.submitting || state.submissionComplete || state.photoBusy || Boolean(state.draftLoadError);
  const draftSaveBlocked = () => submissionBlocked() || !hasNoticeDraftValues(state.draft);
  const submit = action(editing ? "완료" : "등록", "submit-app-notice", () => {
    if (submissionBlocked()) return;
    if (editing) {
      saveNoticeEditOnce(state, render, state.editingNoticeId, () => go("notice-detail.html", { id: state.editingNoticeId }));
    } else {
      requestNoticePublish(state, render);
    }
  }, {
    className: editing ? "text-button notice-app__header-action" : "button",
    disabled: submissionBlocked(),
    dataTargetModal: editing ? null : "notice-publish-alert",
    dataTargetScreen: editing ? "notice-detail" : null,
  });
  const saveDraft = editing ? null : action("임시 저장", "save-notice-draft", () => {
    if (!draftSaveBlocked()) saveNoticeDraftOnce(state, render, () => go("notice-drafts.html", { saved: "1" }));
  }, { className: "button button--secondary", disabled: draftSaveBlocked(), dataTargetScreen: "notice-drafts" });
  const close = compactAction("×", "등록 화면 닫기", "close-notice-create", () => closeCompose(state, render));
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, placeholder: "공지 제목을 입력해 주세요.", dataField: "noticeTitle", ariaRequired: editing, ariaInvalid: Boolean(state.validation) });
  const contentInput = el("textarea", { className: "notice-app__content-input", value: state.draft.content, placeholder: "최대 1000자까지 입력할 수 있어요.", dataField: "noticeContent" });
  const toast = createToast({ message: state.toastMessage, area: "noticeContentLimitToast" });
  const update = (field, value) => {
    state.draft[field] = value;
    state.draftDirty = true;
    if (saveDraft) saveDraft.disabled = draftSaveBlocked();
  };
  titleInput.addEventListener("input", () => {
    update("title", titleInput.value);
    clearNoticeTitleError(state, titleInput);
  });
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
  const add = action("+", "add-notice-photos", () => input.click(), { className: "notice-app__add-photo", ariaLabel: "사진 추가", disabled: state.photoBusy || state.draft.photos.length >= NOTICE_PHOTO_LIMIT });
  input.addEventListener("change", async () => {
    const files = [...input.files];
    input.value = "";
    await attachNoticePhotos(state, files, render);
  });
  const photoList = el("ul", { className: "notice-app__compose-photos", dataArea: "noticePhotoList", dataState: state.draft.photos.length ? "filled" : "empty" }, state.draft.photos.length < NOTICE_PHOTO_LIMIT ? [el("li", {}, [add])] : []);
  state.draft.photos.forEach((photo, index) => {
    const thumbnail = action(null, "open-notice-photo", () => openPhoto(state, render, index), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })]);
    const remove = compactAction("×", `${photo.name} 삭제`, "remove-notice-photo", () => removePhoto(state, render, index), { className: "notice-app__photo-remove" });
    photoList.append(el("li", { dataEntity: "noticePhoto", dataEntityId: `draft-photo-${index}` }, [thumbnail, remove]));
  });
  const allPhotos = state.draft.photos.length ? action(`전체보기 (${state.draft.photos.length})`, "open-notice-photo-all", () => { state.photoContext = "draft"; state.modal = "notice-photo-all"; render(); }, { dataTargetModal: "notice-photo-all" }) : null;
  const content = el("main", {
    className: "notice-app__compose", dataArea: editing ? "noticeEdit" : "noticeCreate",
    dataEntity: editing && !state.draftLoadError ? "notice" : null,
    dataEntityId: editing && !state.draftLoadError ? state.editingNoticeId : null,
  }, [
    el("label", { className: "notice-app__title-field field", dataState: state.validation ? "invalid" : "valid" }, [el("span", { className: "field__label", text: editing ? "공지 제목 (필수)" : "공지 제목 (등록 시 필수)" }), titleInput, state.validation ? el("span", { className: "field__message", dataArea: "noticeTitleError", role: "alert", text: state.validation }) : null]),
    el("section", { className: "notice-app__media", dataArea: "noticeComposeMedia" }, [
      el("div", { className: "notice-app__media-heading" }, [el("span", { text: `사진 ${state.draft.photos.length}/${NOTICE_PHOTO_LIMIT}` }), allPhotos]),
      input, photoList,
      state.photoBusy ? el("p", { role: "status", text: "사진을 불러오는 중입니다." }) : null,
    ]),
    el("label", { className: "notice-app__content-field" }, [contentInput]),
    editing ? null : createComposeOptions(state, render),
  ]);
  const footer = editing ? null : el("footer", { className: "notice-app__compose-actions", dataArea: "noticeSendActions" }, [saveDraft, submit]);
  return screen(state, title, [content, footer, toast, createToast({ message: state.photoToastMessage, area: "noticePhotoErrorToast", platform: "app" })], header(title, close, editing ? submit : null));
}

function createComposeOptions(state, render) {
  const toggle = el("input", { className: "notice-app__option-toggle", type: "checkbox", role: "switch", checked: state.notifyOnPublish, ariaChecked: state.notifyOnPublish, ariaLabel: "알림톡 전송", disabled: state.submitting || state.submissionComplete, dataField: "noticeNotifyOnPublish" });
  toggle.addEventListener("change", () => { state.setNotifyOnPublish(toggle.checked); render(); document.querySelector('[data-field="noticeNotifyOnPublish"]')?.focus({ preventScroll: true }); });
  return el("section", { className: "notice-app__options", dataArea: "noticeComposeOptions", ariaLabel: "공지사항 옵션" }, [
    el("label", { className: "notice-app__option", dataState: state.notifyOnPublish ? "enabled" : "disabled" }, [
      el("span", { text: state.notifyOnPublish ? "알림톡 전송" : "알림톡 미전송" }),
      toggle,
    ]),
  ]);
}

function getReaders(notice) {
  return getNoticeReaders(notice, DEFAULT_NOTICE_MEMBERS);
}

function createDetailScreen(state, render) {
  const notice = state.selected();
  const back = compactAction("←", "공지사항 홈", "back-to-list", () => go("index.html"), { dataTargetScreen: "notice-list" });
  if (!notice) return screen(state, "공지 상세", [], header("공지 상세", back));
  const more = compactAction("⋯", "공지사항 메뉴", "open-notice-actions", () => { state.modal = "notice-actions"; render(); }, { dataTargetModal: "notice-actions" });
  const readers = getReaders(notice);
  const rate = getNoticeReadRate(readers);
  const read = action(`열람률 ${rate}% 〉`, "open-notice-readers", () => { state.readerTab = "unread"; state.modal = "notice-readers"; render(); }, { className: "text-button notice-app__read-rate", dataTargetModal: "notice-readers" });
  const photos = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, NOTICE_PHOTO_LIMIT);
  const photoList = photos.length ? el("ul", { className: "notice-detail-photos notice-app__detail-photos", dataArea: "noticeDetailPhotos", dataCount: photos.length }, photos.map((photo, index) => el("li", {}, [action(null, "open-notice-photo", () => openPhoto(state, render, index, "notice"), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })])]))) : null;
  const content = el("main", { className: "notice-app__detail", dataArea: "noticeDetail", dataEntity: "notice", dataEntityId: notice.id }, [
    el("div", { className: "notice-app__detail-meta" }, [el("time", { text: dateText(notice.createdAt, true), dateTime: notice.createdAt }), read]),
    el("section", { className: "notice-app__detail-title", dataArea: "noticeTitle" }, [el("h2", { text: notice.title })]),
    el("article", { className: "notice-app__detail-body" }, [photoList, el("p", { className: "notice-app__detail-text", text: notice.content || "내용이 없습니다.", dataState: notice.content ? "filled" : "empty" })]),
  ]);
  return screen(state, "공지 상세", [content], header("공지 상세", back, more));
}

function bottomSheet(state, modal, title, children, hostModal = "", fullscreen = false) {
  const readerVariant = modal === "notice-readers" ? " notice-app__bottomsheet--readers" : "";
  const sheet = el("section", { className: `notice-app__bottomsheet${readerVariant}${fullscreen ? " notice-app__bottomsheet--fullscreen" : ""}`, dataModal: modal, dataPlatform: "app", dataHostScreen: hostModal ? null : state.screen, dataHostModal: hostModal || null, role: "dialog", ariaModal: "true", ariaLabel: title, tabIndex: -1 }, children);
  return el("div", { className: `notice-app__backdrop${fullscreen ? " notice-app__backdrop--fullscreen" : ""}`, dataArea: "modalHost" }, [sheet]);
}

function cancelModal(state, render) { state.modal = ""; render(); }

function createDeleteDraftAlert(state, render) {
  return createAlert({ modal: "notice-drafts-delete-alert", title: "공지사항 삭제 확인", platform: "app", hostScreen: state.screen, children: [
    el("h2", { text: "공지사항 삭제 확인" }),
    el("p", { text: `${state.selectedDraftIds.length}개의 공지사항을 삭제하시겠습니까?` }),
    el("div", { className: "feedback-alert__actions" }, [
      action("취소", "cancel-delete-notice-drafts", () => cancelModal(state, render)),
      action("삭제", "confirm-delete-notice-drafts", () => {
        const oldDrafts = state.drafts;
        state.drafts = state.drafts.filter((draft) => !state.selectedDraftIds.includes(draft.id));
        try { state.persistDrafts(); state.selectedDraftIds = []; state.draftSelectionMode = false; state.storageError = ""; cancelModal(state, render); }
        catch (error) { state.drafts = oldDrafts; reportStorageError(state, error); render(); }
      }, { className: "notice-app__primary" }),
    ]),
  ] });
}

function createActionSheet(state, render) {
  return bottomSheet(state, "notice-actions", "공지사항 메뉴", [
    action("수정", "open-edit", () => canOpenNotice(state, render, state.selectedId, "sent") && go("notice-edit.html", { id: state.selectedId }), { className: "notice-app__sheet-action", dataTargetScreen: "notice-edit" }),
    action("삭제", "open-delete-alert", () => { state.modal = "notice-delete-alert"; render(); }, { className: "notice-app__sheet-action notice-app__sheet-action--destructive", dataTargetModal: "notice-delete-alert" }),
    action("닫기", "close-notice-actions", () => cancelModal(state, render), { className: "notice-app__sheet-action" }),
  ]);
}


function createDeleteNoticeAlert(state, render) {
  return createAlert({ modal: "notice-delete-alert", title: "공지사항 삭제", platform: "app", hostScreen: state.screen, children: [el("h2", { text: "공지사항 삭제" }), el("p", { text: "이 공지사항을 삭제할까요? 삭제 후 복구할 수 없습니다." }),
    el("div", { className: "feedback-alert__actions" }, [action("취소", "cancel-delete", () => cancelModal(state, render)), action("삭제", "confirm-delete", () => {
      const oldNotices = state.notices;
      state.notices = state.notices.filter((notice) => notice.id !== state.selectedId);
      try { state.persist(); go("index.html"); } catch (error) { state.notices = oldNotices; reportStorageError(state, error); render(); }
    }, { className: "notice-app__primary" })]),
  ] });
}

function createReadersSheet(state, render) {
  const notice = state.selected();
  const readers = getReaders(notice);
  const activeTab = state.readerTab === "read" ? "read" : "unread";
  const selectedIds = new Set(state.resendSelectedMemberIds);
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
      const blocked = selectable && isNoticeResendBlocked(notice, member.id);
      const isSelected = selectedIds.has(member.id) && !blocked;
      const detail = selectable
        ? `최근 알림 전송 ${dateTimeText(getNoticeSentAt(notice, member.id), "일시 정보 없음")}`
        : `열람 일시 ${dateTimeText(notice.readAtByMemberId?.[member.id], "열람 일시 정보 없음")}`;
      const petNames = member.petNames.join(", ");
      const memberInfo = el("div", { className: "notice-app__reader-member-info" }, [
        el("strong", { text: selectable ? petNames : member.name }),
        el("span", { text: selectable ? member.name : petNames }),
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
    : el("p", { className: "notice-app__reader-empty", dataState: "empty", text: active.id === "read" ? "확인한 회원이 없습니다." : "확인하지 않은 회원이 없습니다." });
  const panel = el("section", { className: "notice-app__reader-panel", role: "tabpanel", dataArea: "noticeReaderMembers", dataState: active.id }, [
    active.id === "unread" ? createSelectAllReadersButton(notice, readers.unread, state, render) : null,
    members,
  ]);
  const canResend = readers.unread.some((member) => selectedIds.has(member.id) && !isNoticeResendBlocked(notice, member.id));
  const resend = action("알림 재전송", "resend-notice", () => {
    state.resendConfirmOpen = true;
    state.resendMessage = "";
    render();
  }, { className: "notice-app__reader-resend", disabled: !canResend, dataState: canResend ? "enabled" : "disabled", dataTargetModal: "notice-resend-form" });
  const close = action("닫기", "close-notice-readers", () => { state.resendSelectedMemberIds = []; state.resendMessage = ""; cancelModal(state, render); }, { className: "notice-app__reader-close" });
  const sheetHeader = el("header", { className: "notice-app__reader-header" }, [close, el("h2", { text: "열람 목록" }), el("span", { ariaHidden: "true" })]);
  return bottomSheet(state, "notice-readers", "열람 목록", [
    sheetHeader,
    tabList,
    active.id === "unread" ? el("p", { className: "notice-app__reader-resend-guide", text: `${NOTICE_RESEND_COOLDOWN_HOURS}시간 안에 보낸 회원에게는 재전송 불가` }) : null,
    panel,
    state.resendMessage ? el("p", { className: "notice-app__reader-resend-message", role: "status", text: state.resendMessage }) : null,
    active.id === "unread" ? el("footer", { className: "notice-app__bottomsheet-actions" }, [resend]) : null,
  ]);
}

function createLeaveAlert(state, render) {
  const title = "공지 등록 취소";
  return createAlert({ modal: "notice-leave-create", title, platform: "app", hostScreen: state.screen, children: [
    el("h2", { text: title }),
    el("p", { text: "작성된 내용은 저장되지 않습니다." }),
    el("div", { className: "feedback-alert__actions" }, [
      action("닫기", "close-leave-notice", () => cancelModal(state, render), { className: "button button--secondary" }),
      action("등록 취소", "discard-notice-changes", () => leaveCompose(state, render), { className: "button" }),
    ]),
  ] });
}

function getPhotos(state) { return (state.photoContext === "draft" ? state.draft.photos : state.selected()?.photos || []).filter((photo) => photo.previewUrl); }

function createPhotoAll(state, render) {
  const photos = getPhotos(state);
  const close = compactAction("←", "등록 화면으로", "close-notice-photo-all", () => cancelModal(state, render));
  const list = el("ul", { className: "notice-app__photo-grid", dataArea: "noticePhotoGallery" });
  photos.forEach((photo, index) => {
    const open = action(null, "open-notice-photo", () => openPhoto(state, render, index, state.photoContext, true), { className: "notice-app__thumbnail", ariaLabel: `${photo.name} 상세보기`, dataTargetModal: "notice-photo-detail" }, [el("img", { src: photo.previewUrl, alt: photo.name })]);
    const remove = state.photoContext === "draft" ? compactAction("×", `${photo.name} 삭제`, "remove-notice-photo", () => removePhoto(state, render, index), { className: "notice-app__photo-remove" }) : null;
    list.append(el("li", { dataEntity: "noticePhoto", dataEntityId: `${state.photoContext === "draft" ? "draft" : state.selectedId}-photo-${index}` }, [open, remove]));
  });
  return bottomSheet(state, "notice-photo-all", `전체보기 (${photos.length})`, [header(`전체보기 (${photos.length})`, close), photos.length ? list : empty("첨부한 사진이 없습니다.")], "", true);
}

function createPhotoDetail(state, render) {
  const photos = getPhotos(state);
  state.photoIndex = Math.max(0, Math.min(state.photoIndex, photos.length - 1));
  const photo = photos[state.photoIndex];
  const close = compactAction("×", "사진 상세보기 닫기", "close-notice-photo-detail", () => { state.modal = state.photoReturn; render(); });
  const save = action("저장", "open-notice-photo-save-options", () => {
    state.modal = "notice-photo-save-options";
    render();
  }, { disabled: !photo, dataTargetModal: "notice-photo-save-options" });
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

function createPhotoSaveOptions(state, render) {
  const photos = getPhotos(state);
  const currentPhoto = photos[state.photoIndex];
  const close = () => {
    state.modal = "notice-photo-detail";
    render();
  };
  const download = (selection) => {
    for (const photo of selection) {
      const link = el("a", { href: photo.previewUrl, download: photo.name || "notice-photo" });
      document.body.append(link);
      link.click();
      link.remove();
    }
    close();
  };
  const sheet = bottomSheet(state, "notice-photo-save-options", "사진 저장 옵션", [
    action("이 사진만 저장", "download-notice-photo", () => download([currentPhoto]), { className: "notice-app__sheet-action", disabled: !currentPhoto }),
    action("모두 저장", "download-all-notice-photos", () => download(photos), { className: "notice-app__sheet-action", disabled: !photos.length }),
    action("닫기", "close-notice-photo-save-options", close, { className: "button button--secondary notice-app__photo-save-close" }),
  ], "notice-photo-detail");
  sheet.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  return sheet;
}

export function createAppNoticeOverlays(state, render) {
  if (!state.modal) return [];
  if (state.modal === "notice-publish-alert") return [createNoticeNotificationConfirmation(state, "app", render, () => go("index.html"))];
  if (state.modal === "notice-photo-all") return [createPhotoAll(state, render)];
  const savingPhoto = state.modal === "notice-photo-save-options";
  if (state.modal === "notice-photo-detail" || savingPhoto) {
    const gallery = state.photoReturn ? createPhotoAll(state, render) : null;
    if (gallery) gallery.inert = true;
    const viewer = createPhotoDetail(state, render);
    if (savingPhoto) viewer.inert = true;
    return [gallery, viewer, savingPhoto ? createPhotoSaveOptions(state, render) : null].filter(Boolean);
  }
  const factories = {
    "notice-drafts-delete-alert": createDeleteDraftAlert,
    "notice-actions": createActionSheet, "notice-delete-alert": createDeleteNoticeAlert,
    "notice-readers": createReadersSheet, "notice-leave-create": createLeaveAlert,
  };
  return factories[state.modal] ? [factories[state.modal](state, render)] : [];
}
