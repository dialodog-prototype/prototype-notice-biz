import { createElement as el } from "../../shared/utils/dom.js";
import { createAlert } from "../../shared/components/alert.js";
import { createNotice, validateNotice, hasNoticeDraftValues, noticeSaveErrorMessage } from "../../shared/services/notice-service.js";
import { upsertNoticeDraft } from "../../shared/services/notice-draft-service.js";

export function clearNoticeTitleError(state, input) {
  if (!state.validation || !input.value.trim()) return;
  state.validation = "";
  input.setAttribute("aria-invalid", "false");
  const field = input.closest("label");
  field.dataset.state = "valid";
  field.querySelector('[data-area="noticeTitleError"]')?.remove();
}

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

function renderNoticeTitleError(render) {
  render();
  document.querySelector('[data-field="noticeTitle"]')?.focus();
}

export function saveNoticeEditOnce(state, render, noticeId, onSuccess) {
  state.validation = validateNotice(state.draft);
  if (state.validation) {
    renderNoticeTitleError(render);
    return Promise.resolve(false);
  }
  if (state.draftLoadError) {
    state.storageError = state.draftLoadError;
    render();
    return Promise.resolve(false);
  }
  return submitNoticeOnce(state, render, () => {
    const notice = state.notices.find((record) => record.id === noticeId);
    Object.assign(notice, { title: state.draft.title.trim(), content: state.draft.content.trim(), photos: structuredClone(state.draft.photos), updatedAt: new Date().toISOString() });
    state.persist();
  }, onSuccess);
}

export function requestNoticePublish(state, render) {
  if (state.submitting || state.submissionComplete || state.photoBusy || state.draftLoadError) return;
  state.validation = validateNotice(state.draft);
  if (state.validation) {
    renderNoticeTitleError(render);
    return;
  }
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
      recipientMemberIds: source && source.status !== "draft" ? source.recipientMemberIds : created.recipientMemberIds,
      sentAt: now,
    });
    if (!source) state.notices.unshift(notice);
    state.persist([{ notice, recipientIds: notice.recipientMemberIds, sentAt: now }]);
  }, onSuccess);
}

export function createNoticeNotificationConfirmation(state, platform, render, onSuccess, { onResend } = {}) {
  const resending = Boolean(onResend);
  const title = resending ? "공지 알림 전송" : "공지 등록";
  const checkbox = resending || platform === "web"
    ? el("input", { type: "checkbox", checked: state.notifyOnPublish, dataField: "noticeNotifyOnPublish" })
    : null;
  checkbox?.addEventListener("change", () => {
    state.setNotifyOnPublish(checkbox.checked);
    checkbox.parentElement.dataset.state = checkbox.checked ? "checked" : "unchecked";
  });
  const close = el("button", { className: "button button--secondary", type: "button", text: "닫기", dataAction: resending ? "close-resend-notice" : "close-publish-notice" });
  close.addEventListener("click", () => {
    if (resending) {
      state.resendConfirmOpen = false;
      state.storageError = "";
    } else state.modal = "";
    render();
  });
  const publish = el("button", { className: "button", type: resending ? "submit" : "button", text: resending ? "재전송" : "등록", dataAction: resending ? "confirm-resend-notice" : "confirm-publish-notice" });
  const children = [
    el("h2", { text: title }),
    resending ? el("p", { text: "선택한 회원에게 앱 푸시 알림을 요청합니다." }) : null,
    checkbox ? el("label", { className: "notice-publish-alert__option", dataState: state.notifyOnPublish ? "checked" : "unchecked" }, [checkbox, el("span", { text: "알림톡도 함께 전송할게요. (선택)" })]) : null,
    el("footer", { className: resending ? "overlay__actions" : "feedback-alert__actions" }, [close, publish]),
  ];
  if (!resending) {
    publish.addEventListener("click", () => publishNoticeOnce(state, render, onSuccess));
    return createAlert({ modal: "notice-publish-alert", title, platform, hostScreen: state.screen, children });
  }
  const form = el("form", { className: "overlay", dataModal: "notice-resend-form", dataPlatform: platform, dataHostModal: "notice-readers", ariaLabel: "공지 알림 전송" }, children);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!state.resendConfirmOpen) return;
    state.resendConfirmOpen = false;
    if (onResend(state.notifyOnPublish) === false) {
      state.resendConfirmOpen = true;
      state.storageError = state.resendMessage;
      state.resendMessage = "";
    }
    render();
  });
  const dialog = el("div", { className: "overlay-backdrop notice-resend-form-host", dataArea: "modalHost", role: "dialog", ariaModal: "true", ariaLabel: "공지 알림 전송", tabIndex: -1 }, [form]);
  return dialog;
}

export function updateNoticePublishAlert(dialog, state) {
  const checkbox = dialog.querySelector('[data-field="noticeNotifyOnPublish"]');
  if (checkbox) {
    checkbox.checked = state.notifyOnPublish;
    checkbox.parentElement.setAttribute("data-state", state.notifyOnPublish ? "checked" : "unchecked");
  }

}
