import { createAppReportHome } from "../features/notice/app.js";

const root = document.querySelector('[data-area="appRoot"]');
root.replaceChildren(createAppReportHome());
