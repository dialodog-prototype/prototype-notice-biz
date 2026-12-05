import { createElement as el } from "../../shared/utils/dom.js";
import { createAlert } from "../../shared/components/alert.js";
import { createNotice, validateNotice, hasNoticeDraftValues, noticeSaveErrorMessage } from "../../shared/services/notice-service.js";
import { upsertNoticeDraft } from "../../shared/services/notice-draft-service.js";

export function submitNoticeOnce(state, render, operation, onSuccess) {
  if (state.submissionPromise) return state.submissionPromise;
  if (state.photoBusy || state.draftLoadError) return Promise.resolve(false);
  const previous = structuredClone(state.notices);
  state.submitting = true;
  state.storageError = "";
  state.submissionPromise = Promise.resolve().then(operation).then((result) => {
    state.submitting = false;
    state.submissionComplete = true;
    onSuccess(result);
    return true;
  }).catch((error) => {
    state.notices = previous;
    state.submitting = false;
    state.submissionComplete = false;
    state.submissionPromise = null;
    state.storageError = noticeSaveErrorMessage(error);
    state.storageErrorCode = error?.name || "Error";
    render();
    return false;
  });
  render();
  return state.submissionPromise;
}

export function saveNoticeDraftOnce(state, render, onSuccess) {
  if (!hasNoticeDraftValues(state.draft)) return Promise.resolve(false);
  state.editingDraftId ||= crypto.randomUUID();
  state.draft.createdAt ||= state.drafts.find((draft) => draft.id === state.editingDraftId)?.createdAt || new Date().toISOString();
  return submitNoticeOnce(state, render, () => {
    const drafts = upsertNoticeDraft(state.drafts, state.draft, state.editingDraftId);
    state.drafts = drafts;
    state.persistDrafts();
  }, onSuccess);
}

export function saveNoticeEditOnce(state, render, noticeId, onSuccess) {
  state.validation = validateNotice(state.draft);
  if (state.validation) { render(); return Promise.resolve(false); }
  return submitNoticeOnce(state, render, () => {
    const notice = state.notices.find((record) => record.id === noticeId);
    Object.assign(notice, { title: state.draft.title.trim(), content: state.draft.content.trim(), photos: structuredClone(state.draft.photos), updatedAt: new Date().toISOString() });
    state.persist();
  }, onSuccess);
}

export function requestNoticePublish(state, render) {
  if (state.submitting || state.submissionComplete || state.photoBusy || state.draftLoadError) return;
  state.validation = validateNotice(state.draft);
  if (state.validation) { render(); document.querySelector('[data-field="noticeTitle"]')?.focus(); return; }
  state.storageError = "";
  state.modal = "notice-publish-alert";
  render();
}

export function publishNoticeOnce(state, render, onSuccess) {
  state.validation = validateNotice(state.draft);
  if (state.validation) { render(); return Promise.resolve(false); }
  state.publicationNoticeId ||= state.editingDraftId || crypto.randomUUID();
  return submitNoticeOnce(state, render, () => {
    const source = state.notices.find((record) => record.id === state.publicationNoticeId);
    const created = createNotice(state.draft);
    const notice = source || { ...created, createdAt: state.draft.createdAt || created.createdAt };
    notice.id = state.publicationNoticeId;
    const now = new Date().toISOString();
    Object.assign(notice, {
      title: state.draft.title.trim(), content: state.draft.content.trim(), photos: structuredClone(state.draft.photos), status: "sent",
      alimtalkOnPublish: state.notifyOnPublish, updatedAt: now, createdAt: notice.createdAt || state.draft.createdAt || now,
      businessId: notice.businessId || created.businessId, businessName: notice.businessName || created.businessName,
      recipientMemberIds: notice.recipientMemberIds || created.recipientMemberIds,
      sentAt: now,
    });
    if (!source) state.notices.unshift(notice);
    state.persist([{ notice, recipientIds: notice.recipientMemberIds, sentAt: now }]);
  }, onSuccess);
}

export function createNoticePublishAlert(state, platform, render, onSuccess) {
  const checkbox = platform === "web" ? el("input", { type: "checkbox", checked: state.notifyOnPublish, disabled: state.submitting, dataField: "noticeNotifyOnPublish" }) : null;
  checkbox?.addEventListener("change", () => { state.setNotifyOnPublish(checkbox.checked); render(); });
  const close = el("button", { className: "button button--secondary", type: "button", text: "닫기", dataAction: "close-publish-notice", disabled: state.submitting });
  close.addEventListener("click", () => { if (!state.submitting) { state.modal = ""; render(); } });
  const publish = el("button", { className: "button", type: "button", text: "등록", dataAction: "confirm-publish-notice", disabled: state.submitting || state.submissionComplete, dataState: state.submitting ? "pending" : "idle" });
  publish.addEventListener("click", () => publishNoticeOnce(state, render, onSuccess));
  return createAlert({ modal: "notice-publish-alert", title: "공지 알림 전송", platform, hostScreen: state.screen, children: [
    el("h2", { text: "공지 알림 전송" }),
    el("p", { text: "전회원에게 앱 푸시 알림을 요청합니다." }),
    platform === "web" ? el("label", { className: "notice-publish-alert__option", dataState: state.notifyOnPublish ? "checked" : "unchecked" }, [checkbox, el("span", { text: "알림톡도 함께 전송할게요. (선택)" })]) : null,
    el("p", { role: "alert", dataArea: "noticePublishPreferenceError", hidden: !state.preferenceError, text: state.preferenceError }),
    el("p", { role: "alert", dataArea: "noticePublishStorageError", dataErrorCode: state.storageErrorCode || null, hidden: !state.storageError, text: state.storageError }),
    el("p", { role: "status", dataArea: "noticePublishProgress", dataState: state.submitting ? "pending" : "idle", hidden: !state.submitting, text: "등록 중입니다." }),
    el("footer", { className: "feedback-alert__actions" }, [close, publish]),
  ] });
}

export function updateNoticePublishAlert(dialog, state) {
  const checkbox = dialog.querySelector('[data-field="noticeNotifyOnPublish"]');
  if (checkbox) {
    checkbox.checked = state.notifyOnPublish;
    checkbox.disabled = state.submitting;
    checkbox.parentElement.setAttribute("data-state", state.notifyOnPublish ? "checked" : "unchecked");
  }
  dialog.querySelector('[data-action="close-publish-notice"]').disabled = state.submitting;
  const publish = dialog.querySelector('[data-action="confirm-publish-notice"]');
  publish.disabled = state.submitting || state.submissionComplete;
  publish.setAttribute("data-state", state.submitting ? "pending" : "idle");
  const preferenceError = dialog.querySelector('[data-area="noticePublishPreferenceError"]');
  preferenceError.hidden = !state.preferenceError;
  preferenceError.textContent = state.preferenceError;
  const storageError = dialog.querySelector('[data-area="noticePublishStorageError"]');
  storageError.hidden = !state.storageError;
  storageError.textContent = state.storageError;
  storageError.setAttribute("data-error-code", state.storageErrorCode || "");
  const progress = dialog.querySelector('[data-area="noticePublishProgress"]');
  progress.hidden = !state.submitting;
  progress.setAttribute("data-state", state.submitting ? "pending" : "idle");
  dialog.setAttribute("aria-busy", String(state.submitting));
}
