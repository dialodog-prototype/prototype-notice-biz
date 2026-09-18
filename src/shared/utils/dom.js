export function createElement(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(options).forEach(([key, value]) => {
    if (value == null) return;
    if (key === "text") node.textContent = value;
    else if (key === "className") node.className = value;
    else if (key.startsWith("data") || key.startsWith("aria")) node.setAttribute(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value);
    else if (key === "role") node.setAttribute("role", value);
    else node[key] = value;
  });
  children.filter((child) => child != null && child !== false).forEach((child) => node.append(child));
  return node;
}
