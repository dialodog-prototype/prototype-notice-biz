import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "notice-edit";
state.editingNoticeId = new URLSearchParams(window.location.search).get("id") || "";
const notice = state.notices.find((record) => record.id === state.editingNoticeId && record.status === "sent");
if (notice) {
  state.draft = { title: notice.title || "", content: notice.content || "", photos: structuredClone(notice.photos || []) };
} else {
  state.draftLoadError = "수정할 공지사항을 찾을 수 없습니다.";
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
