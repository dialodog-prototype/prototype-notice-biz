import { createElement as el } from "../utils/dom.js";

export function createAlert({ modal, title, platform, hostScreen, hostModal, children = [] }) {
  const dialog = el("section", {
    className: "feedback-alert",
    dataModal: modal,
    dataPlatform: platform,
    dataHostScreen: hostModal ? null : hostScreen,
    dataHostModal: hostModal,
    role: "dialog",
    ariaModal: "true",
    ariaLabel: title,
    tabIndex: -1,
  }, children);
  return el("div", { className: "feedback-backdrop feedback-backdrop--alert", dataArea: "modalHost" }, [dialog]);
}
