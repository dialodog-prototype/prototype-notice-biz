import { getActivePlatform, observeActivePlatform } from "../shared/utils/platform.js";
import { createAppReportHome, createAppNoticeOverlays } from "../features/notice/app.js";
import { createNoticeState } from "../features/notice/notice-state.js";

const root = document.querySelector('[data-area="appRoot"]');
const state = createNoticeState();
state.screen = "report-home";
let platform = getActivePlatform();

function render() {
  if (platform !== "app") return;
  root.replaceChildren(createAppReportHome(state, render));
  root.append(...createAppNoticeOverlays(state, render));
  const dialogs = root.querySelectorAll('[role="dialog"]');
  if (dialogs.length) dialogs[dialogs.length - 1].focus();
}

observeActivePlatform((nextPlatform) => { platform = nextPlatform; render(); });
render();
