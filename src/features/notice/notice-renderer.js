import { createNotice, validateNotice } from "../../shared/services/notice-service.js";
import { DEFAULT_NOTICE_MEMBERS } from "../../shared/constants/default-notice-members.js";
import { createNoticePushNotifications } from "../../shared/storage/notice-push-storage.js";
import { createAppNoticeScreen, createAppNoticeOverlays } from "./app.js";
import { upsertNoticeDraft } from "../../shared/services/notice-draft-service.js";
import { createScheduleTimeForm } from "../../shared/components/schedule-time-form.js";

const el = (tag, options = {}, children = []) => {
  const node = document.createElement(tag);
  Object.entries(options).forEach(([key, value]) => {
    if (value == null) return;
    if (key === "text") node.textContent = value;
    else if (key === "className") node.className = value;
    else if (key.startsWith("data")) node.setAttribute(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value);
    else if (key === "type") node.type = value;
    else node[key] = value;
  });
  children.filter(Boolean).forEach((child) => node.append(child));
  return node;
};

const button = (text, action, extra = {}) => el("button", { className: "button", type: "button", dataAction: action, text, ...extra });

function formatDate(value) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(new Date(value));
}

function formatNoticeDate(value) {
  const date = new Date(value);
  const dateText = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric" }).format(date).replace(/\.$/, "");
  const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "long" }).format(date);
  return { dateText, weekday };
}

function readPhotoPreview(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve({ name: file.name, previewUrl: reader.result }));
    reader.readAsDataURL(file);
  });
}

function navigateTo(path, platform, noticeId = "", params = {}) {
  const query = new URLSearchParams();
  if (platform === "app") query.set("platform", "app");
  if (noticeId) query.set("id", noticeId);
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  const suffix = query.size ? `?${query}` : "";
  window.location.assign(`${path}${suffix}`);
}

export function renderNotice(root, state, platform, render) {
  document.title = state.screen === "notice-detail" ? "공지사항 상세"
    : state.screen === "notice-create" ? "공지사항 작성"
      : state.screen === "notice-scheduled" ? "예약 발송함"
        : state.screen === "notice-drafts" ? "임시 보관함" : "공지사항";
  if (platform === "app") {
    if (state.modal === "notice-schedule-time") state.modal = "";
    root.replaceChildren(createAppNoticeScreen(state, render));
    root.append(...createAppNoticeOverlays(state, render));
    const dialogs = root.querySelectorAll('[role="dialog"]');
    if (dialogs.length) dialogs[dialogs.length - 1].focus();
    return;
  }
  root.replaceChildren(createScreen(state, platform, render));
  if (state.modal) root.append(createModal(state, platform, render));
}

function createScreen(state, platform, render) {
  if (platform === "web" && state.screen === "notice-create") return createWebCreateScreen(state, render);
  if (platform === "web" && state.screen === "notice-drafts") return createWebDraftList(state, render);
  if (platform === "web" && state.screen === "notice-scheduled") return createWebScheduledList(state, render);
  if (state.screen === "notice-detail") return createDetailScreen(state, platform, render);
  return createListScreen(state, platform, render);
}

function createListScreen(state, platform, render) {
  const notices = state.notices.filter((notice) => notice.status === "sent");
  const content = el("section", { className: "shell__content stack", dataArea: "noticeList" });
  if (!notices.length) {
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: "등록된 공지사항이 없습니다." }),
      el("span", { text: "새 공지사항을 등록해 주세요." }),
    ]));
  } else {
    const pageSize = 10;
    const totalPages = Math.ceil(notices.length / pageSize);
    state.currentPage = Math.min(Math.max(state.currentPage, 1), totalPages);
    const pageStart = (state.currentPage - 1) * pageSize;
    const list = el("ul", { className: "list notice-record-list", dataArea: "noticeRecords" });
    notices.slice(pageStart, pageStart + pageSize).forEach((notice) => {
      const { dateText, weekday } = formatNoticeDate(notice.createdAt);
      const previews = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, 3);
      const photoList = previews.length
        ? el("ul", { className: "notice-record__photos", dataArea: "noticeRecordPhotos" }, previews.map((photo) => el("li", { className: "notice-record__photo" }, [el("img", { src: photo.previewUrl, alt: photo.name })])))
        : null;
      const record = el("li", { className: "list__item notice-record", role: "link", tabIndex: 0, dataAction: "open-detail", dataTargetScreen: "notice-detail", dataEntity: "notice", dataEntityId: notice.id }, [
        el("time", { className: "notice-record__date", dateTime: notice.createdAt }, [el("strong", { text: dateText }), el("span", { text: weekday })]),
        el("div", { className: "notice-record__body" }, [
          el("strong", { className: "notice-record__title", text: notice.title }),
          notice.content ? el("p", { className: "notice-record__content", text: notice.content }) : null,
          el("small", { className: "notice-record__author", text: "T홍준 유치원" }),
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
  const create = button("등록", "open-create", platform === "web" ? { dataTargetScreen: "notice-create" } : { dataTargetModal: "notice-create" });
  create.addEventListener("click", () => {
    state.draft = { title: "", content: "", photos: [] };
    state.validation = "";
    state.photoValidation = "";
    state.scheduleRequested = false;
    state.scheduleOption = "";
    state.scheduleDate = "";
    state.scheduleTime = "";
    state.scheduleDisplay = "";
    state.scheduleAt = "";
    state.scheduleValidation = "";
    if (platform === "web") navigateTo("notice-create.html", platform);
    else { state.screen = "notice-create"; render(); }
  });
  return shell(platform, "notice-list", "공지사항", content, create, state, render);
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
      el("span", { text: "작성 중인 공지사항을 임시저장해 주세요." }),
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
        el("td", { className: "notice-draft-table__title", text: draft.title || "제목 없음" }),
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
  const transitionSelectedDrafts = (status) => {
    const now = new Date().toISOString();
    const ids = new Set(state.selectedDraftIds);
    state.notices = state.notices.map((notice) => !ids.has(notice.id) ? notice : {
      ...notice,
      status,
      createdAt: notice.createdAt || now,
      sentAt: status === "sent" ? now : notice.sentAt,
      scheduledAt: status === "scheduled" ? state.scheduleAt : notice.scheduledAt,
      scheduleDisplay: status === "scheduled" ? state.scheduleDisplay : notice.scheduleDisplay,
      updatedAt: now,
    });
    state.persist();
    if (status === "sent") {
      state.notices.filter((notice) => ids.has(notice.id)).forEach((notice) => {
        createNoticePushNotifications(notice, notice.recipientMemberIds || [], "initial", now);
      });
    }
    state.selectedDraftIds = [];
    state.draftSelectionMode = false;
    state.scheduleContext = "";
    render();
  };
  const headerActions = selection ? el("div", { className: "notice-draft-bulk-actions", dataArea: "noticeDraftBulkActions" }, [
    el("div", { className: "cluster" }, [
      bulkAction("삭제", "delete-selected-notice-drafts", () => { state.notices = state.notices.filter((notice) => !state.selectedDraftIds.includes(notice.id)); state.persist(); state.selectedDraftIds = []; state.draftSelectionMode = false; render(); }, { className: "button button--secondary" }),
      bulkAction("바로전송", "send-selected-notice-drafts", () => transitionSelectedDrafts("sent")),
    ]),
    el("label", { className: "notice-draft-bulk-actions__schedule" }, [
      el("input", { type: "checkbox", disabled: !state.selectedDraftIds.length, dataField: "noticeDraftSchedule" }),
      el("span", { text: "예약 전송" }),
    ]),
  ]) : createWebRegisterButton();
  const scheduleCheckbox = headerActions.querySelector('[data-field="noticeDraftSchedule"]');
  scheduleCheckbox?.addEventListener("change", () => { state.scheduleContext = "draft-bulk"; state.modal = "notice-schedule-time"; render(); });
  state.completeDraftTransition = transitionSelectedDrafts;
  return createWebShell("notice-drafts", "임시 보관함", content, headerActions, state, render);
}

function createWebScheduledList(state, render) {
  const scheduled = state.notices.filter((notice) => notice.status === "scheduled");
  const content = el("section", { className: "shell__content stack", dataArea: "noticeScheduledList" });
  if (!scheduled.length) {
    const schedule = button("예약 발송", "open-scheduled-notice-create", { dataTargetScreen: "notice-create" });
    schedule.addEventListener("click", () => navigateTo("notice-create.html", "web", "", { schedule: "1" }));
    content.append(el("div", { className: "empty-state", dataState: "empty" }, [
      el("strong", { text: "예약 발송한 공지사항이 없습니다." }),
      el("span", { text: "공지사항 작성에서 예약전송을 선택해 주세요." }),
      schedule,
    ]));
  } else {
    const list = el("ul", { className: "list notice-record-list", dataArea: "noticeScheduledRecords" });
    scheduled.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)).forEach((notice) => {
      const previews = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, 3);
      const record = el("li", { className: "list__item notice-record", role: "link", tabIndex: 0, dataAction: "open-scheduled-notice", dataTargetScreen: "notice-detail", dataEntity: "notice", dataEntityId: notice.id }, [
        el("time", { className: "notice-record__date", dateTime: notice.scheduledAt }, [el("strong", { text: "예약 발송" }), el("span", { text: notice.scheduleDisplay || formatDate(notice.scheduledAt) })]),
        el("div", { className: "notice-record__body" }, [
          el("strong", { className: "notice-record__title", text: notice.title }),
          notice.content ? el("p", { className: "notice-record__content", text: notice.content }) : null,
          el("small", { className: "notice-record__author", text: "T홍준 유치원" }),
        ]),
        previews.length ? el("ul", { className: "notice-record__photos" }, previews.map((photo) => el("li", { className: "notice-record__photo" }, [el("img", { src: photo.previewUrl, alt: photo.name })]))) : null,
      ]);
      const openNotice = () => navigateTo("notice-detail.html", "web", notice.id);
      record.addEventListener("click", openNotice);
      record.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openNotice(); } });
      list.append(record);
    });
    content.append(list);
  }
  return createWebShell("notice-scheduled", "예약 발송함", content, createWebRegisterButton(), state, render);
}

function createWebRegisterButton() {
  const register = button("등록", "open-create", { dataTargetScreen: "notice-create" });
  register.addEventListener("click", () => navigateTo("notice-create.html", "web"));
  return register;
}

function createDetailScreen(state, platform, render) {
  const notice = state.selected();
  if (!notice) { state.screen = "notice-list"; return createListScreen(state, platform, render); }
  const edit = button("수정", "open-edit", { dataTargetModal: "notice-edit" });
  edit.addEventListener("click", () => { state.draft = { title: notice.title, content: notice.content, photos: notice.photos || [] }; state.validation = ""; state.modal = "notice-edit"; render(); });
  const remove = button("삭제", "open-delete-alert", { dataTargetModal: "notice-delete-alert" });
  remove.addEventListener("click", () => { state.modal = "notice-delete-alert"; render(); });
  const readers = getNoticeReaders(notice);
  const readRate = DEFAULT_NOTICE_MEMBERS.length ? Math.round((readers.read.length / DEFAULT_NOTICE_MEMBERS.length) * 100) : 0;
  const openReaders = el("button", { className: "button button--quiet notice-detail__read-rate", type: "button", dataAction: "open-notice-readers", dataTargetModal: "notice-readers" }, [
    el("span", { text: `열람률 ${readRate}%` }),
    el("span", { className: "notice-detail__read-rate-icon", text: ">", ariaHidden: "true" }),
  ]);
  openReaders.addEventListener("click", () => { state.readerTab = "unread"; state.resendSelectedMemberIds = []; state.resendMessage = ""; state.modal = "notice-readers"; render(); });
  const photos = (notice.photos || []).filter((photo) => photo.previewUrl).slice(0, 4);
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
  const noticeIndex = state.notices.findIndex((item) => item.id === notice.id);
  const previousNotice = state.notices[noticeIndex - 1];
  const nextNotice = state.notices[noticeIndex + 1];
  const previous = button("‹ 이전", "previous-notice", { className: "button button--secondary", disabled: !previousNotice });
  previous.addEventListener("click", () => previousNotice && navigateTo("notice-detail.html", platform, previousNotice.id));
  const next = button("다음 ›", "next-notice", { className: "button button--secondary", disabled: !nextNotice });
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
  const readMemberIdSet = new Set(Object.keys(notice.readAtByMemberId || {}));
  return {
    read: DEFAULT_NOTICE_MEMBERS.filter((member) => readMemberIdSet.has(member.id)),
    unread: DEFAULT_NOTICE_MEMBERS.filter((member) => !readMemberIdSet.has(member.id)),
  };
}

function shell(platform, screen, title, content, footer, state, render) {
  return createWebShell(screen, title, content, footer, state, render);
}

function createWebShell(screen, title, content, footer, state, render, headerContent = null) {
  const hasHeaderAction = screen === "notice-list" || screen === "notice-create" || screen === "notice-detail" || screen === "notice-scheduled" || screen === "notice-drafts";
  return el("div", { className: "shell shell--web", dataScreen: screen, dataPlatform: "web", dataParentScreen: screen === "notice-create" ? "notice-list" : null }, [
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
        el("header", { className: "web-workspace__header" }, [headerContent || el("h1", { text: title }), hasHeaderAction ? footer : null]), content,
        hasHeaderAction || !footer ? null : el("footer", { className: "shell__footer" }, [footer]),
      ]),
    ]),
  ]);
}

function createWebCreateScreen(state, render) {
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, placeholder: "공지 제목을 입력해 주세요.", dataField: "noticeTitle" });
  const contentInput = el("textarea", { className: "field__control notice-compose__content", value: state.draft.content, placeholder: "공지 내용을 입력해 주세요.", maxLength: 1000, dataField: "noticeContent" });
  const characterCount = el("output", { className: "notice-compose__character-count", dataArea: "noticeCharacterCount", text: `${contentInput.value.length}/1000` });
  titleInput.addEventListener("input", () => { state.draft.title = titleInput.value; state.draftDirty = true; });
  contentInput.addEventListener("input", () => {
    state.draft.content = contentInput.value;
    state.draftDirty = true;
    characterCount.textContent = `${contentInput.value.length}/1000`;
  });
  const titleField = el("label", { className: "field", dataState: state.validation ? "invalid" : "valid" }, [
    el("span", { className: "field__label", text: "공지 제목 (필수)" }), titleInput,
    el("span", { className: "field__message", text: state.validation }),
  ]);
  const photoInput = el("input", { type: "file", accept: "image/*", multiple: true, dataField: "noticePhotos" });
  photoInput.hidden = true;
  const photoAdd = el("button", { className: "notice-photo-grid__add", type: "button", dataAction: "add-notice-photos", ariaLabel: "사진 추가", text: "+" });
  photoAdd.addEventListener("click", () => photoInput.click());
  photoInput.addEventListener("change", async () => {
    const remaining = 3 - state.draft.photos.length;
    const imageFiles = [...photoInput.files].filter((file) => file.type.startsWith("image/"));
    const selected = await Promise.all(imageFiles.slice(0, Math.max(remaining, 0)).map(readPhotoPreview));
    state.draft.photos = [...state.draft.photos, ...selected];
    if (selected.length) state.draftDirty = true;
    state.photoValidation = imageFiles.length > remaining ? "사진은 최대 3장까지 첨부할 수 있습니다." : "";
    photoInput.value = "";
    render();
  });
  const clearPhotos = button("전체 삭제", "clear-notice-photos", { className: "text-button", disabled: !state.draft.photos.length });
  clearPhotos.addEventListener("click", () => {
    state.draft.photos.forEach((photo) => photo.previewUrl && URL.revokeObjectURL(photo.previewUrl));
    state.draft.photos = [];
    state.draftDirty = true;
    state.photoValidation = "";
    render();
  });
  const photoList = el("ul", { className: "notice-photo-grid", dataArea: "noticePhotoList", dataState: state.draft.photos.length ? "filled" : "empty" }, [photoAdd]);
  state.draft.photos.forEach((photo, index) => {
    const remove = el("button", { className: "notice-photo-grid__remove", type: "button", dataAction: "remove-notice-photo", ariaLabel: `${photo.name} 삭제`, text: "×" });
    remove.addEventListener("click", () => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
      state.draft.photos.splice(index, 1);
      state.draftDirty = true;
      state.photoValidation = "";
      render();
    });
    const preview = el("img", { className: "notice-photo-grid__image", src: photo.previewUrl, alt: photo.name });
    photoList.append(el("li", { className: "notice-photo-grid__item", dataEntity: "noticePhoto" }, [preview, remove]));
  });
  const photoField = el("section", { className: "notice-compose__media field", dataState: state.photoValidation ? "invalid" : "valid" }, [
    el("div", { className: "notice-compose__media-heading" }, [el("span", { className: "field__label", text: `사진 (${state.draft.photos.length}/3)` }), clearPhotos]),
    photoInput, photoList,
  ]);
  const contentField = el("label", { className: "field" }, [el("span", { className: "field__label", text: "내용 (선택)" }), contentInput, characterCount]);
  const cancel = button("취소", "cancel-create");
  cancel.addEventListener("click", () => {
    if (state.draftDirty) { state.modal = "notice-leave-create"; render(); }
    else navigateTo(state.editingNoticeId ? "notice-detail.html" : state.editingDraftId ? "notice-drafts.html" : "index.html", "web", "", state.editingNoticeId ? { id: state.editingNoticeId } : {});
  });
  const saveDraft = button("임시저장", "save-notice-draft", { className: "button button--secondary" });
  saveDraft.addEventListener("click", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    const previous = state.drafts;
    state.drafts = upsertNoticeDraft(state.drafts, state.draft, state.editingDraftId);
    try { state.persistDrafts(); state.editingDraftId = state.drafts[0].id; navigateTo("notice-drafts.html", "web", "", { saved: "1" }); }
    catch { state.drafts = previous; state.validation = "임시저장하지 못했습니다. 저장 공간을 확인해 주세요."; render(); }
  });
  const sendNow = button(state.scheduleOption ? "예약전송" : "바로전송", "send-notice-now");
  sendNow.addEventListener("click", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    state.validation = validateNotice(state.draft);
    if (state.validation) return render();
    const status = state.scheduleRequested && state.scheduleAt ? "scheduled" : "sent";
    const existingDraft = state.editingDraftId ? state.notices.find((item) => item.id === state.editingDraftId) : null;
    const createdNotice = createNotice(state.draft, status);
    const notice = existingDraft || createdNotice;
    const now = new Date().toISOString();
    Object.assign(notice, {
      title: state.draft.title.trim(), content: state.draft.content.trim(), photos: state.draft.photos.map((photo) => ({ ...photo })), status,
      businessId: notice.businessId || createdNotice.businessId, businessName: notice.businessName || createdNotice.businessName,
      recipientMemberIds: notice.recipientMemberIds || createdNotice.recipientMemberIds,
      createdAt: notice.createdAt || now, sentAt: status === "sent" ? now : notice.sentAt, updatedAt: now,
    });
    if (state.scheduleRequested && state.scheduleAt) {
      notice.scheduledAt = state.scheduleAt;
      notice.scheduleDisplay = state.scheduleDisplay;
    }
    if (!existingDraft) state.notices.unshift(notice);
    state.persist();
    if (status === "sent") createNoticePushNotifications(notice, notice.recipientMemberIds || [], "initial", now);
    navigateTo("index.html", "web");
  });
  const scheduleCheckbox = el("input", { type: "checkbox", checked: state.scheduleRequested, dataField: "noticeSchedule" });
  scheduleCheckbox.addEventListener("change", () => {
    state.draft.title = titleInput.value;
    state.draft.content = contentInput.value;
    state.scheduleRequested = scheduleCheckbox.checked;
    state.draftDirty = true;
    state.scheduleValidation = "";
    if (scheduleCheckbox.checked) {
      state.modal = "notice-schedule-time";
    } else {
      state.scheduleOption = "";
      state.scheduleDate = "";
      state.scheduleTime = "";
      state.scheduleDisplay = "";
      state.scheduleAt = "";
      state.modal = "";
    }
    render();
  });
  const scheduleToggle = el("label", { className: "notice-compose__schedule" }, [scheduleCheckbox, el("span", { text: "예약전송" })]);
  const scheduleCopy = el("button", { className: "notice-compose__schedule-copy", type: "button", dataAction: "open-schedule-time", dataTargetModal: "notice-schedule-time" }, [
    el("strong", { text: "예약전송일시" }),
    el("span", { text: state.scheduleDisplay || "예약 시간을 설정해 주세요." }),
    el("span", { className: "notice-compose__schedule-more", ariaHidden: "true", text: ">" }),
  ]);
  const openScheduleTime = () => { state.modal = "notice-schedule-time"; render(); };
  scheduleCopy.addEventListener("click", openScheduleTime);
  const scheduleRegion = el("section", { className: "notice-compose__schedule-panel", dataArea: "noticeSchedule", dataState: state.scheduleRequested ? "active" : "inactive" }, [
    scheduleCopy,
    scheduleToggle,
  ]);
  const content = el("section", { className: "shell__content notice-compose", dataArea: "noticeCreate" }, [
    scheduleRegion,
    el("div", { className: "notice-compose__card" }, [titleField, photoField, contentField]),
  ]);
  return createWebShell("notice-create", "공지사항 작성", content, el("div", { className: "notice-compose__actions", dataArea: "noticeSendActions" }, [el("div", { className: "cluster" }, [cancel, saveDraft, sendNow])]), state, render);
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
  const isNoticeOpen = state.openWebMenu === "notice";
  const notice = createMenuItem("notice", "공지", isNoticeOpen, [
    { label: "공지 목록", href: "index.html", active: state.screen === "notice-list" },
    { label: "예약 발송함", href: "notice-scheduled.html", active: state.screen === "notice-scheduled" },
    { label: "임시 보관함", href: "notice-drafts.html", active: state.screen === "notice-drafts" },
  ], () => {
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
      el("ul", { className: "menuWrap__group" }, [notice, members, tickets]),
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
    ? el("button", { className: "menuWrap__link", type: "button", dataAction: "toggle-notice-menu" }, linkChildren)
    : id === "notice"
      ? el("a", { className: "menuWrap__link", href: "index.html" }, linkChildren)
      : el("span", { className: "menuWrap__link" }, linkChildren);
  if (onSelect) link.addEventListener("click", onSelect);
  const item = el("li", { className: "menuWrap__item", id, dataState: isActive ? "active" : "inactive" }, [
    link,
  ]);
  if (children.length) {
    const nested = el("ul", { className: "menuWrap__sublist" });
    children.forEach((child) => {
      const itemContent = typeof child === "string"
        ? el("span", { text: child })
        : el("a", { className: "text-button menuWrap__subitem", href: child.href, text: child.label, dataState: child.active ? "active" : "inactive" });
      nested.append(el("li", {}, [itemContent]));
    });
    item.append(nested);
  }
  return item;
}

function createModal(state, platform, render) {
  const isDelete = state.modal === "notice-delete-alert";
  const isSchedule = state.modal === "notice-schedule-time";
  const isLeave = state.modal === "notice-leave-create";
  const notice = state.selected();
  if (isSchedule) return createScheduleTimeModal(state, platform, render);
  if (state.modal === "notice-readers") return createNoticeReadersModal(state, platform, render);
  const overlay = el("section", { className: "overlay", dataModal: state.modal, dataPlatform: platform, dataHostScreen: state.screen }, [
    el("header", { className: "overlay__header" }, [el("h2", { text: isLeave ? "작성을 취소하시겠습니까?" : isDelete ? "공지사항 삭제" : state.modal === "notice-edit" ? "공지사항 수정" : "공지사항 등록" })]),
  ]);
  if (isLeave) {
    overlay.append(el("p", { text: "작성된 내용은 저장되지 않습니다." }));
    const close = button("닫기", "close-leave-notice", { className: "button button--secondary" });
    close.addEventListener("click", () => { state.modal = ""; render(); });
    const discard = button("작성 취소", "discard-notice-changes");
    discard.addEventListener("click", () => navigateTo(state.editingNoticeId ? "notice-detail.html" : state.editingDraftId ? "notice-drafts.html" : "index.html", platform, "", state.editingNoticeId ? { id: state.editingNoticeId } : {}));
    overlay.append(el("footer", { className: "overlay__actions" }, [close, discard]));
  } else if (isDelete) {
    overlay.append(el("p", { text: `‘${notice.title}’ 공지사항을 삭제할까요? 삭제 후 복구할 수 없습니다.` }));
    const cancel = button("취소", "cancel-delete");
    cancel.addEventListener("click", () => { state.modal = ""; render(); });
    const confirm = button("삭제", "confirm-delete");
    confirm.addEventListener("click", () => { state.notices = state.notices.filter((item) => item.id !== notice.id); state.persist(); navigateTo("index.html", platform); });
    overlay.append(el("footer", { className: "overlay__actions" }, [cancel, confirm]));
  } else {
    overlay.append(createForm(state, render));
  }
  return el("div", { className: "overlay-backdrop", dataArea: "modalHost" }, [overlay]);
}

function createNoticeReadersModal(state, platform, render) {
  const notice = state.selected();
  const readers = getNoticeReaders(notice);
  const getSentAt = (member) => notice.sentAtByMemberId?.[member.id] || notice.createdAt;
  const getReadAt = (member) => notice.readAtByMemberId?.[member.id] || "";
  const formatDateTime = (value, fallback) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(date)
      : fallback;
  };
  const sentWithinFourHours = (member, sourceNotice = notice) => {
    const sentAt = Date.parse(sourceNotice.sentAtByMemberId?.[member.id] || sourceNotice.createdAt);
    return Number.isFinite(sentAt) && sentAt >= Date.now() - 4 * 60 * 60 * 1000;
  };
  const selectedIds = new Set(state.resendSelectedMemberIds);
  const createMemberList = (members, stateName, emptyText) => members.length
    ? el("ul", { className: "notice-readers__list", dataState: stateName }, members.map((member) => {
      const selectable = stateName === "unread";
      const blocked = selectable && sentWithinFourHours(member);
      const isSelected = selectedIds.has(member.id) && !blocked;
      const detail = selectable
        ? `최근 알림 전송 ${formatDateTime(getSentAt(member), "전송 일시 정보 없음")}`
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
    : el("p", { className: "notice-readers__empty", dataState: "empty", text: emptyText });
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
  const hasRecentRecipient = selectedMembers.some((member) => sentWithinFourHours(member));
  const close = button("닫기", "close-notice-readers", { className: "text-button notice-readers__close" });
  close.addEventListener("click", () => { state.resendSelectedMemberIds = []; state.resendMessage = ""; state.modal = ""; render(); });
  const resend = button("알림 재전송", "resend-notice", { disabled: !selectedMembers.length || hasRecentRecipient, dataState: hasRecentRecipient ? "blocked" : selectedMembers.length ? "enabled" : "disabled" });
  resend.addEventListener("click", () => {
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
  });
  const overlay = el("section", { className: "overlay notice-readers", dataModal: "notice-readers", dataPlatform: platform, dataHostScreen: state.screen }, [
    el("header", { className: "overlay__header" }, [el("h2", { text: "열람 목록" }), close]),
    tabList,
    active.id === "unread" ? el("p", { className: "notice-readers__resend-guide", text: "4시간 안에 보낸 회원에게는 재전송 불가" }) : null,
    el("section", { className: "notice-readers__panel", role: "tabpanel", dataArea: "noticeReaderMembers", dataState: active.id }, [createMemberList(active.members, active.id, `${active.label} 회원이 없습니다.`)]),
    state.resendMessage ? el("p", { className: "notice-readers__message", role: "status", text: state.resendMessage }) : null,
    active.id === "unread" ? el("footer", { className: "overlay__actions" }, [resend]) : null,
  ]);
  return el("div", { className: "overlay-backdrop", dataArea: "modalHost" }, [overlay]);
}

function createScheduleTimeModal(state, platform, render) {
  const options = getScheduleOptions();
  const selected = state.scheduleOption || options[0].id;
  const overlay = el("section", { className: "overlay notice-schedule-modal", dataModal: "notice-schedule-time", dataPlatform: platform, dataHostScreen: state.screen }, [
    el("header", { className: "notice-schedule-modal__header" }, [
      el("h2", { text: "예약시간 설정" }),
      el("p", { text: "예약 메시지가 많은 시간대에는 약간의 시간 오차가 발생할 수 있어요." }),
    ]),
  ]);
  const form = createScheduleTimeForm({ options, selectedId: selected, date: state.scheduleDate, time: state.scheduleTime, validation: state.scheduleValidation,
    onSelect: (id) => { state.scheduleOption = id; state.scheduleValidation = ""; render(); },
    onDateInput: (value) => { state.scheduleDate = value; state.scheduleValidation = ""; },
    onTimeInput: (value) => { state.scheduleTime = value; state.scheduleValidation = ""; },
  });
  const close = button("닫기", "close-schedule-time", { className: "button button--secondary" });
  close.addEventListener("click", () => { state.scheduleRequested = false; state.scheduleOption = ""; state.scheduleDate = ""; state.scheduleTime = ""; state.scheduleDisplay = ""; state.scheduleAt = ""; state.scheduleValidation = ""; state.modal = ""; render(); });
  const confirm = button("확인", "confirm-schedule-time");
  confirm.addEventListener("click", () => {
    if (selected === "manual" && (!state.scheduleDate || !state.scheduleTime)) {
      state.scheduleValidation = "예약 날짜와 시간을 모두 선택해 주세요.";
      render();
      return;
    }
    state.scheduleRequested = true;
    state.scheduleOption = selected;
    state.scheduleDisplay = selected === "manual"
      ? formatManualSchedule(state.scheduleDate, state.scheduleTime)
      : options.find((option) => option.id === selected)?.date || "";
    state.scheduleAt = selected === "manual"
      ? new Date(`${state.scheduleDate}T${state.scheduleTime}`).toISOString()
      : options.find((option) => option.id === selected)?.scheduledAt || "";
    if (state.scheduleContext === "draft-bulk") state.completeDraftTransition?.("scheduled");
    else { state.modal = ""; render(); }
  });
  overlay.append(...form);
  overlay.append(el("footer", { className: "overlay__actions" }, [close, confirm]));
  return el("div", { className: "overlay-backdrop", dataArea: "modalHost" }, [overlay]);
}

function formatManualSchedule(date, time) {
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(`${date}T${time}`));
}

function getScheduleOptions() {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const dateText = (date, hour, minute) => new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute));
  const preset = (id, label, date, hour, minute) => ({ id, label, date: dateText(date, hour, minute), hour, minute, scheduledAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute).toISOString() });
  const presets = [
    preset("today-morning", "오늘 오전", today, 8, 0),
    preset("today-afternoon", "오늘 오후", today, 14, 30),
    preset("today-evening", "오늘 저녁", today, 20, 0),
    preset("tomorrow-morning", "내일 오전", tomorrow, 8, 0),
    preset("tomorrow-afternoon", "내일 오후", tomorrow, 14, 30),
    preset("tomorrow-evening", "내일 저녁", tomorrow, 20, 0),
  ];
  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const startIndex = nowMinutes < 8 * 60 ? 0 : nowMinutes < 14 * 60 + 30 ? 1 : nowMinutes < 20 * 60 ? 2 : 3;
  return [...presets.slice(startIndex, startIndex + 3), { id: "manual", label: "직접 입력", date: "" }];
}

function createForm(state, render) {
  const titleInput = el("input", { className: "field__control", type: "text", value: state.draft.title, dataField: "noticeTitle" });
  const contentInput = el("textarea", { className: "field__control", value: state.draft.content, dataField: "noticeContent" });
  const titleField = el("label", { className: "field", dataState: state.validation ? "invalid" : "valid" }, [el("span", { className: "field__label", text: "공지 제목 (필수)" }), titleInput, el("span", { className: "field__message", text: state.validation })]);
  const contentField = el("label", { className: "field" }, [el("span", { className: "field__label", text: "내용 (선택)" }), contentInput]);
  const cancel = button("취소", "cancel-form");
  cancel.addEventListener("click", () => { state.modal = ""; render(); });
  const save = button(state.modal === "notice-edit" ? "수정 완료" : "등록", "save-notice");
  save.addEventListener("click", () => {
    state.draft = { title: titleInput.value, content: contentInput.value };
    state.validation = validateNotice(state.draft);
    if (state.validation) return render();
    if (state.modal === "notice-edit") Object.assign(state.selected(), { title: state.draft.title.trim(), content: state.draft.content.trim() });
    else { state.notices.unshift(createNotice(state.draft)); state.currentPage = 1; }
    state.persist();
    if (state.modal !== "notice-edit") {
      const notice = state.notices[0];
      createNoticePushNotifications(notice, notice.recipientMemberIds || [], "initial", notice.sentAt || notice.createdAt);
    }
    state.modal = ""; render();
  });
  return el("form", { className: "form", dataArea: "noticeForm" }, [titleField, contentField, el("footer", { className: "overlay__actions" }, [cancel, save])]);
}
