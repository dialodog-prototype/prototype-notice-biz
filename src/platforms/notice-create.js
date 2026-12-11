import { UNKNOWN_NOTICE_ERROR } from "../shared/services/notice-service.js";
import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";
import { returnFromMissingNotice } from "../features/notice/notice-entry.js";

const query = new URLSearchParams(window.location.search);
const draftId = query.get("draftId");
const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-create";
const source = draftId ? state.drafts.find((draft) => draft.id === draftId) : null;

if (draftId && !source && !state.storageError && !state.notices.some((record) => record.id === draftId)) {
  returnFromMissingNotice("notice-drafts.html", query);
} else {
  if (draftId) {
    state.editingDraftId = draftId;
    if (source) {
      state.draft = { title: source.title || "", content: source.content || "", photos: (source.photos || []).filter((photo) => photo.previewUrl).map((photo) => ({ ...photo })) };
      state.draft.createdAt = source.createdAt;
    } else {
      state.draftLoadError = UNKNOWN_NOTICE_ERROR;
      state.storageError = "";
    }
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
