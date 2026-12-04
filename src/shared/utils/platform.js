export const PLATFORM = Object.freeze({
  WEB: "web",
  APP: "app",
});

const APP_VIEWPORT_QUERY = "(max-width: 430px)";

export function getActivePlatform() {
  const declaredPlatform = getDeclaredPlatform();
  if (declaredPlatform) {
    return declaredPlatform;
  }

  return window.matchMedia?.(APP_VIEWPORT_QUERY).matches
    ? PLATFORM.APP
    : PLATFORM.WEB;
}

export function observeActivePlatform(onChange) {
  if (getDeclaredPlatform()) {
    return () => {};
  }

  const mediaQuery = window.matchMedia?.(APP_VIEWPORT_QUERY);
  if (!mediaQuery) {
    return () => {};
  }

  const handleChange = () => {
    onChange(getActivePlatform());
  };

  mediaQuery.addEventListener?.("change", handleChange);
  return () => mediaQuery.removeEventListener?.("change", handleChange);
}

export function isAppPlatform(platform = getActivePlatform()) {
  return platform === PLATFORM.APP;
}

export function getDeclaredPlatform() {
  const documentPlatform = normalizePlatform(document.documentElement?.dataset.runtimePlatform);
  if (documentPlatform) {
    return documentPlatform;
  }

  const queryPlatform = normalizePlatform(new URLSearchParams(window.location.search).get("platform"));
  return queryPlatform;
}

function normalizePlatform(value) {
  return value === PLATFORM.WEB || value === PLATFORM.APP ? value : "";
}
