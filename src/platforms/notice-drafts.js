import { restoreDeletedNoticeAlert } from "../features/notice/notice-entry.js";
import { UNKNOWN_NOTICE_ERROR } from "../shared/services/notice-service.js";
import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { NOTICE_DRAFT_TTL } from "../shared/services/notice-draft-service.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";
import { createToast, showToast } from "../shared/components/toast.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-drafts";
restoreDeletedNoticeAlert(state);
let platform = getActivePlatform();
let expiryTimer;
const query = new URLSearchParams(window.location.search);
const savedMessage = query.get("saved") === "1" ? "임시 보관함에 저장되었습니다" : "";
let hasShownSavedToast = false;
if (savedMessage) {
  query.delete("saved");
  const suffix = query.size ? `?${query}` : "";
  window.history.replaceState({}, "", `${window.location.pathname}${suffix}`);
}

function shouldRefreshDrafts() {
  return platform !== "web" || !state.draftSelectionMode || !state.selectedDraftIds.length;
}

function render() {
  if (shouldRefreshDrafts()) {
    try { state.refreshDrafts(); }
    catch { state.storageError = UNKNOWN_NOTICE_ERROR; }
    state.selectedDraftIds = state.selectedDraftIds.filter((id) => state.drafts.some((draft) => draft.id === id));
  }
  renderNotice(root, state, platform, render);
  if (savedMessage && !hasShownSavedToast) {
    const toast = createToast({ message: savedMessage, area: "noticeDraftSavedToast", visible: true, platform });
    root.append(toast);
    showToast(toast, savedMessage, { onDismiss: () => toast.remove() });
    hasShownSavedToast = true;
  }
  clearTimeout(expiryTimer);
  const nextExpiry = Math.min(...state.drafts.map((draft) => Date.parse(draft.savedAt) + NOTICE_DRAFT_TTL));
  if (shouldRefreshDrafts() && Number.isFinite(nextExpiry)) expiryTimer = setTimeout(render, Math.max(1, nextExpiry - Date.now()));
}

observeActivePlatform((nextPlatform) => { platform = nextPlatform; render(); });
window.addEventListener("focus", render);
state.observeStorage(render, shouldRefreshDrafts);
render();
