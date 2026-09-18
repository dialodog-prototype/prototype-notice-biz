import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { NOTICE_DRAFT_TTL } from "../shared/services/notice-draft-service.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";
import { createToast, showToast } from "../shared/components/toast.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-drafts";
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

function render() {
  state.refreshDrafts();
  state.selectedDraftIds = state.selectedDraftIds.filter((id) => state.drafts.some((draft) => draft.id === id));
  renderNotice(root, state, platform, render);
  if (savedMessage && !hasShownSavedToast) {
    const toast = createToast({ message: savedMessage, area: "noticeDraftSavedToast", visible: true });
    root.append(toast);
    showToast(toast, savedMessage, { onDismiss: () => toast.remove() });
    hasShownSavedToast = true;
  }
  clearTimeout(expiryTimer);
  const nextExpiry = Math.min(...state.drafts.map((draft) => Date.parse(draft.savedAt) + NOTICE_DRAFT_TTL));
  if (Number.isFinite(nextExpiry)) expiryTimer = setTimeout(render, Math.max(1, nextExpiry - Date.now()));
}

observeActivePlatform((nextPlatform) => { platform = nextPlatform; render(); });
window.addEventListener("focus", render);
render();
