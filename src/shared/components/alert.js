import { createElement as el } from "../utils/dom.js";

export function createAlert({ modal, title, hostScreen, children = [] }) {
  const dialog = el("section", {
    className: "feedback-alert",
    dataModal: modal,
    dataHostScreen: hostScreen,
    role: "dialog",
    ariaModal: "true",
    ariaLabel: title,
    tabIndex: -1,
  }, children);
  return el("div", { className: "feedback-backdrop feedback-backdrop--alert", dataArea: "modalHost" }, [dialog]);
}
