import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-create";
const query = new URLSearchParams(window.location.search);
const draftId = query.get("draftId");
const editId = query.get("editId");
const openSchedule = query.get("schedule") === "1";
if (draftId || editId) {
  const source = draftId ? state.drafts.find((draft) => draft.id === draftId) : state.notices.find((notice) => notice.id === editId);
  if (source) {
    state.draft = { title: source.title || "", content: source.content || "", photos: (source.photos || []).filter((photo) => photo.previewUrl).map((photo) => ({ ...photo })) };
    state.editingDraftId = draftId || "";
    state.editingNoticeId = editId || "";
} else state.draftLoadError = draftId ? "초안의 보관 기간이 지났거나 삭제되었습니다." : "수정할 공지사항을 찾을 수 없습니다.";
}
let platform = getActivePlatform();
if (openSchedule && platform === "web" && !editId) {
  state.scheduleRequested = true;
  state.modal = "notice-schedule-time";
}

function render() {
  renderNotice(root, state, platform, render);
}

observeActivePlatform((nextPlatform) => {
  platform = nextPlatform;
  render();
});

render();
