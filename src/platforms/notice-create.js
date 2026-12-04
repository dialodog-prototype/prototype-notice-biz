import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const query = new URLSearchParams(window.location.search);
const draftId = query.get("draftId");
const legacyEditId = query.get("editId");

if (legacyEditId && !draftId) {
  const editQuery = new URLSearchParams({ id: legacyEditId });
  if (query.has("platform")) editQuery.set("platform", query.get("platform"));
  window.location.replace(`notice-edit.html?${editQuery}`);
} else {
  const root = document.querySelector('[data-area="appRoot"]');
  const state = createNoticeState();
  state.screen = "notice-create";
  if (draftId) {
    const source = state.drafts.find((draft) => draft.id === draftId);
    if (source) {
      state.draft = { title: source.title || "", content: source.content || "", photos: (source.photos || []).filter((photo) => photo.previewUrl).map((photo) => ({ ...photo })) };
      state.editingDraftId = draftId;
      state.draft.createdAt = source.createdAt;
    } else {
      state.draftLoadError = "초안의 보관 기간이 지났거나 삭제되었습니다.";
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
