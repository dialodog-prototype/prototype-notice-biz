import { UNKNOWN_NOTICE_ERROR } from "../../shared/services/notice-service.js";
import { loadNotices } from "../../shared/storage/notice-storage.js";

export const DELETED_NOTICE_ALERT = "notice-deleted-alert";

export function canOpenNotice(state, render, id, status) {
  try {
    const notice = id && loadNotices({ strict: true }).find((record) => record.id === id);
    if (notice?.status === status) return true;
    if (id && !notice) {
      state.storageError = "";
      state.modal = DELETED_NOTICE_ALERT;
    } else {
      state.storageError = UNKNOWN_NOTICE_ERROR;
    }
  } catch {
    state.storageError = UNKNOWN_NOTICE_ERROR;
  }
  render();
  return false;
}

export function returnFromMissingNotice(path, query) {
  const params = new URLSearchParams({ deletedNotice: "1" });
  if (query.has("platform")) params.set("platform", query.get("platform"));
  window.location.replace(`${path}?${params}`);
}

export function restoreDeletedNoticeAlert(state) {
  const url = new URL(window.location.href);
  if (url.searchParams.get("deletedNotice") !== "1") return;
  state.modal = DELETED_NOTICE_ALERT;
  url.searchParams.delete("deletedNotice");
  window.history.replaceState(window.history.state, "", url);
}
