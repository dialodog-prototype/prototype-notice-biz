import { createAppMoreScreen } from "../features/notice/app.js";

const root = document.querySelector('[data-area="appRoot"]');
root.replaceChildren(createAppMoreScreen());
