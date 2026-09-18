import { createElement as el } from "../utils/dom.js";

export function createToast({ message = "", area = "", visible = Boolean(message) } = {}) {
  return el("p", {
    className: "feedback-toast",
    role: "status",
    ariaLive: "polite",
    dataArea: area || null,
    dataState: visible ? "visible" : "hidden",
    hidden: !visible,
    text: message,
  });
}

export function showToast(toast, message, { duration = 3000, onDismiss = null } = {}) {
  toast.textContent = message;
  toast.hidden = false;
  toast.setAttribute("data-state", "visible");
  return setTimeout(() => {
    toast.hidden = true;
    toast.setAttribute("data-state", "hidden");
    onDismiss?.();
  }, duration);
}
