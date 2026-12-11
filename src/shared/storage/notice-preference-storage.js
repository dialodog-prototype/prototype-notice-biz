const NOTICE_NOTIFY_PREFERENCE_KEY = "prototype-notice-biz:notice-notify-on-publish";

export function loadNoticeNotifyPreference() {
  try { return window.localStorage.getItem(NOTICE_NOTIFY_PREFERENCE_KEY) !== "false"; }
  catch { return true; }
}

export function saveNoticeNotifyPreference(enabled) {
  window.localStorage.setItem(NOTICE_NOTIFY_PREFERENCE_KEY, String(Boolean(enabled)));
}
