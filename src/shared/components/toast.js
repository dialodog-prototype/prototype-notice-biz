import { createElement as el } from "../utils/dom.js";

export function createToast({ message = "", area = "", visible = Boolean(message), platform } = {}) {
  return el("p", {
    className: "feedback-toast",
    role: "status",
    ariaLive: "polite",
    dataArea: area || null,
    dataPlatform: platform,
    dataState: visible ? "visible" : "hidden",
    hidden: !visible,
    text: message,
  });
}

export function showToast(toast, message, { duration = 3000, onDismiss = null } = {}) {
  toast.textContent = message;
  toast.hidden = false;
  toast.setAttribute("data-state", "visible");
  return scheduleToastDismiss(() => {
    toast.hidden = true;
    toast.setAttribute("data-state", "hidden");
    onDismiss?.();
  }, duration);
}

export function scheduleToastDismiss(onDismiss, duration = 3000) {
  return setTimeout(onDismiss, duration);
}
