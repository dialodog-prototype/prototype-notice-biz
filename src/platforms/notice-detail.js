import { UNKNOWN_NOTICE_ERROR } from "../shared/services/notice-service.js";
import { DELETED_NOTICE_ALERT, returnFromMissingNotice } from "../features/notice/notice-entry.js";
import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-detail";
const query = new URLSearchParams(window.location.search);
state.selectedId = query.get("id") || "";
const notice = state.notices.find((record) => record.id === state.selectedId);
const missingNotice = state.selectedId && !notice && !state.storageError;
const returningFromEdit = query.get("fromEdit") === "1";
if (missingNotice && !returningFromEdit) {
  returnFromMissingNotice("index.html", query);
} else {
  if (missingNotice) state.modal = DELETED_NOTICE_ALERT;
  else if (notice?.status !== "sent") {
    state.storageError = UNKNOWN_NOTICE_ERROR;
    if (notice) state.selectedId = "";
  }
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
