// Small DOM helpers: element builder, icons, bottom sheets, toasts.

/** h("div.card", { onclick }, child, "text", [children]) */
export function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name || "div");
  if (classes.length) el.className = classes.join(" ");
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "class") el.className += (el.className ? " " : "") + v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, children);
  return el;
}
function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const P = {
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  highlighter: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  flame: '<path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  quote: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4M12 2v13"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  branch: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 8v8M18 10c0 4-6 3-10 6"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  sort: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  seal: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  wifi: '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0M12 20h.01"/>',
};
export function icon(name, cls = "") {
  const span = document.createElement("span");
  span.className = `icon ${cls}`;
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name] || ""}</svg>`;
  return span;
}

// ---------- Toast ----------
let toastTimer;
export function toast(text, ms = 1800) {
  const el = document.getElementById("toast");
  el.textContent = "";
  el.append(...(Array.isArray(text) ? text : [text]));
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

export async function copyToClipboard(text, label = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h("textarea", { style: { position: "fixed", opacity: "0" } });
    ta.value = text;
    document.body.append(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
  }
  toast(label);
}

// ---------- Bottom sheets ----------
const stack = [];

/**
 * openSheet({ title, body: Node, full, left: Node, right: Node, onClose })
 * Returns { el, close, setBody, setTitle }.
 */
export function openSheet({ title = "", body, full = false, left = null, right = null, onClose } = {}) {
  const root = document.getElementById("sheets");
  const titleEl = h("div.sheet-title", title);
  const bodyEl = h("div.sheet-body");
  const closeBtn = h("button.sheet-done", { onclick: () => api.close() }, "Done");
  const panel = h(`div.sheet${full ? ".full" : ""}`,
    h("div.sheet-grabber"),
    h("div.sheet-head", h("div.sheet-left", left), titleEl, h("div.sheet-right", right, closeBtn)),
    bodyEl);
  const backdrop = h("div.sheet-backdrop", { onclick: () => api.close() });
  const wrap = h("div.sheet-wrap", backdrop, panel);
  if (body) bodyEl.append(body);
  root.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("open"));

  // Swipe down on the header to close.
  let startY = null;
  const head = panel.querySelector(".sheet-head");
  const grab = panel.querySelector(".sheet-grabber");
  for (const el of [head, grab]) {
    el.addEventListener("touchstart", e => { startY = e.touches[0].clientY; }, { passive: true });
    el.addEventListener("touchmove", e => {
      if (startY == null) return;
      const dy = Math.max(0, e.touches[0].clientY - startY);
      panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    el.addEventListener("touchend", e => {
      const dy = (e.changedTouches[0].clientY - (startY ?? 0));
      startY = null;
      panel.style.transform = "";
      if (dy > 90) api.close();
    });
  }

  const api = {
    el: panel,
    body: bodyEl,
    closed: false,
    close() {
      if (api.closed) return;
      api.closed = true;
      wrap.classList.remove("open");
      setTimeout(() => wrap.remove(), 280);
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      onClose && onClose();
    },
    setBody(node) { bodyEl.textContent = ""; bodyEl.append(node); bodyEl.scrollTop = 0; },
    setTitle(t) { titleEl.textContent = t; },
    setLeft(node) { const l = panel.querySelector(".sheet-left"); l.textContent = ""; if (node) l.append(node); },
  };
  stack.push(api);
  return api;
}
export const closeAllSheets = () => [...stack].reverse().forEach(s => s.close());

/** A simple segmented control. */
export function segmented(options, value, onChange) {
  const wrap = h("div.segmented");
  const render = v => {
    wrap.textContent = "";
    options.forEach(([key, label]) => wrap.append(
      h(`button${key === v ? ".on" : ""}`, { onclick: () => { render(key); onChange(key); } }, label)));
  };
  render(value);
  return wrap;
}

export function confirmBox(message, okLabel, onOK) {
  const s = openSheet({
    title: "",
    body: h("div.confirm",
      h("p", message),
      h("button.btn.danger", { onclick: () => { s.close(); onOK(); } }, okLabel),
      h("button.btn.ghost", { onclick: () => s.close() }, "Cancel")),
  });
}

export const ring = (fraction, size = 54, stroke = 5, color = "var(--accent)") => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const span = document.createElement("span");
  span.className = "ring";
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" opacity="${fraction > 0 ? 1 : 0}"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, fraction)))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
  return span;
};
