import { restoreDeletedNoticeAlert } from "../features/notice/notice-entry.js";
import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createNoticeState } from "../features/notice/notice-state.js";
import { renderNotice } from "../features/notice/notice-renderer.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
restoreDeletedNoticeAlert(state);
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
