import { UNKNOWN_NOTICE_ERROR } from "../shared/services/notice-service.js";
import { returnFromMissingNotice } from "../features/notice/notice-entry.js";
import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-edit";
const query = new URLSearchParams(window.location.search);
state.editingNoticeId = query.get("id") || "";
const notice = state.notices.find((record) => record.id === state.editingNoticeId && record.status === "sent");
if (notice) {
  state.draft = { title: notice.title || "", content: notice.content || "", photos: structuredClone(notice.photos || []) };
} else if (state.editingNoticeId && !state.storageError && !state.notices.some((record) => record.id === state.editingNoticeId)) {
  returnFromMissingNotice("index.html", query);
} else {
  state.draftLoadError = UNKNOWN_NOTICE_ERROR;
  state.storageError = "";
}
if (notice || state.draftLoadError) {
  let platform = getActivePlatform();

  function render() {
    renderNotice(root, state, platform, render);
  }

  observeActivePlatform((nextPlatform) => {
    platform = nextPlatform;
    render();
  });

  state.observeStorage(render);
  render();
}
