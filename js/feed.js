// The swipe feed: loads chapters in order, keeps your place, and renders the cards.
import { CFG, DATA, book, refId, refTitle, sameRef, nextRef, prevRef, bg, guzikURL, guzikVerseURL, verseRef, copyText } from "./data.js";
import { copyJournal } from "./journal.js";
import * as API from "./api.js";
import * as S from "./store.js";
import { h, icon, toast, copyToClipboard } from "./ui.js";

const hooks = {};   // set by main.js: onContext(verse), onNote(verse, done), onBook(ref), onPicker(), onSearch(), onTab(name), showBadges()
export const setHooks = o => Object.assign(hooks, o);

const feed = {
  items: [],              // { type: "title"|"verse"|"end"|"planDone", id, ref?, verse? }
  loaded: [],             // chapter refs in the feed
  current: null,          // chapter ref shown
  currentId: null,
  session: null,          // { planID, day, chapters: [ref] } while reading a plan day
  lastVerse: {},          // highest verse number per chapter id
  loadingNext: false,
  nextFailed: false,
};
export const session = () => feed.session;
export const currentRef = () => feed.current;

let el, status, observer;
const noteUpdaters = new Map();   // verse id → redraws that card's note
export const refreshNotes = () => noteUpdaters.forEach(fn => fn());

export function initFeed() {
  el = document.getElementById("feed");
  status = document.getElementById("feed-status");
  observer = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) didScroll(e.target.dataset.id);
  }, { root: el, threshold: 0.6 });
}

// ---------- Starting points ----------
export async function start() {
  const p = S.reading.position;
  await load({ b: p.b, c: p.c }, p.v);
}
export async function jump(r, verse = 0) {
  feed.session = null;
  hooks.onTab?.("read");
  await load(r, verse);
}
export async function startPlanDay(plan, day) {
  const refs = S.dayRefs(day);
  if (!refs.length) return;
  const first = refs.find(r => !S.isPlanChapterDone(plan.id, day.day, r)) || refs[0];
  if (S.planState.activePlanID !== plan.id || !S.isStarted(plan)) S.startPlan(plan);
  feed.session = { planID: plan.id, day: day.day, chapters: refs };
  hooks.onTab?.("read");
  await load(first, 0);
}
export async function exitPlan() {
  feed.session = null;
  const p = S.reading.position;
  await load({ b: p.b, c: p.c }, p.v);
}

async function load(r, verse) {
  showStatus("loading");
  feed.nextFailed = false;
  try {
    const content = await API.chapter(r);
    API.trackView(content.fumsToken);
    feed.items = makeItems(r, content);
    feed.loaded = [r];
    feed.current = r;
    if (!feed.session) S.updatePosition(r, verse);
    const target = verse > 0 ? (content.verses.find(v => v.n >= verse)?.id || `title-${refId(r)}`) : `title-${refId(r)}`;
    renderAll(target);
    showStatus(null);
    const nx = nextAfter(r);
    if (nx) API.prefetch(nx);
  } catch (e) {
    showStatus("error", e.message || "Couldn't load this chapter.", () => load(r, verse));
  }
  renderTopbar();
}

export function nextAfter(r) {
  if (feed.session) {
    const i = feed.session.chapters.findIndex(x => sameRef(x, r));
    return i >= 0 && i + 1 < feed.session.chapters.length ? feed.session.chapters[i + 1] : null;
  }
  return nextRef(r);
}

function makeItems(r, content) {
  feed.lastVerse[refId(r)] = content.verses[content.verses.length - 1]?.n || content.verses.length;
  return [
    { type: "title", id: `title-${refId(r)}`, ref: r },
    ...content.verses.map(v => ({ type: "verse", id: v.id, ref: r, verse: v })),
    { type: "end", id: `end-${refId(r)}`, ref: r },
  ];
}

async function appendNext() {
  if (feed.loadingNext) return;
  const last = feed.loaded[feed.loaded.length - 1];
  if (!last) return;
  const nx = nextAfter(last);
  if (!nx) {
    if (feed.session && !feed.items.some(i => i.type === "planDone")) {
      const item = { type: "planDone", id: `plandone-${feed.session.planID}-${feed.session.day}`, planID: feed.session.planID, day: feed.session.day };
      feed.items.push(item);
      appendCards([item]);
    }
    return;
  }
  feed.loadingNext = true;
  feed.nextFailed = false;
  refreshEndCard(last);
  try {
    const content = await API.chapter(nx);
    if (feed.loaded[feed.loaded.length - 1] === last) {
      const items = makeItems(nx, content);
      feed.items.push(...items);
      feed.loaded.push(nx);
      appendCards(items);
      const after = nextAfter(nx);
      if (after) API.prefetch(after);
    }
  } catch {
    feed.nextFailed = true;
  }
  feed.loadingNext = false;
  refreshEndCard(last);
}

// ---------- Scrolling ----------
function didScroll(id) {
  if (!id || id === feed.currentId) return;
  feed.currentId = id;
  const index = feed.items.findIndex(i => i.id === id);
  if (index < 0) return;
  const item = feed.items[index];
  if (item.type === "title") {
    feed.current = item.ref;
    if (!feed.session) S.updatePosition(item.ref, 0);
  } else if (item.type === "verse") {
    feed.current = item.ref;
    if (!feed.session) S.updatePosition(item.ref, item.verse.n);
    S.recordView(item.verse);
    API.chapter(item.ref).then(c => API.trackView(c.fumsToken)).catch(() => {});
  } else if (item.type === "end") {
    feed.current = item.ref;
    refreshEndCard(item.ref);
    S.markChapterRead(item.ref);
    if (feed.session) S.markPlanChapter(feed.session.planID, feed.session.day, item.ref);
    else S.updatePosition(nextRef(item.ref), 0);
  } else if (item.type === "planDone") {
    const card = el.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
    if (card) fillPlanDone(card, item.planID, item.day);
  }
  renderTopbar();
  hooks.showBadges?.();
  if (index >= feed.items.length - 4) appendNext();
}

export function scrub(r, n) {
  const item = feed.items.find(i => i.type === "verse" && sameRef(i.ref, r) && i.verse.n >= n);
  if (item) scrollToId(item.id, true);
}

function scrollToId(id, smooth = false) {
  const card = el.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (card) el.scrollTo({ top: card.offsetTop, behavior: smooth ? "smooth" : "instant" });
}

// ---------- Rendering ----------
function renderAll(targetId) {
  observer.disconnect();
  noteUpdaters.clear();
  el.textContent = "";
  feed.currentId = null;
  appendCards(feed.items);
  requestAnimationFrame(() => {
    scrollToId(targetId);
    didScroll(targetId);
  });
}

function appendCards(items) {
  const frag = document.createDocumentFragment();
  for (const item of items) {
    const card = renderCard(item);
    card.dataset.id = item.id;
    frag.append(card);
  }
  el.append(frag);
  for (const item of items) {
    const c = el.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
    if (c) observer.observe(c);
  }
}

function renderCard(item) {
  switch (item.type) {
    case "title": return titleCard(item.ref);
    case "verse": return verseCard(item.verse);
    case "end": return endCard(item.ref);
    case "planDone": return planDoneCard(item.planID, item.day);
  }
}

function showStatus(kind, message, retry) {
  status.textContent = "";
  status.className = `feed-status ${kind || ""}`;
  if (kind === "loading" && !feed.items.length) status.append(h("div.spinner"));
  if (kind === "error") {
    if (feed.items.length) { toast(message, 3000); status.className = "feed-status"; return; }
    status.append(h("div.error-state", icon("wifi", "big"), h("p", message), h("button.btn", { onclick: retry }, "Try Again")));
  }
}

// Verse card -------------------------------------------------------
function fontSize(text) {
  const n = text.length;
  return n < 90 ? 34 : n < 180 ? 29 : n < 300 ? 25 : n < 450 ? 22 : 19;
}

function verseCard(v) {
  const highlighted = S.isHighlighted(v.id);
  const textEl = h("div.verse-text", { style: { fontSize: fontSize(v.text) + "px" } }, renderVerseText(v.text, highlighted));
  const hlBtn = railButton("highlighter", highlighted ? "Saved" : "Highlight", highlighted, () => toggle());
  const copyBtn = railButton("copy", "Copy", false, () => {
    copyToClipboard(copyText(v), `Copied ${verseRef(v)}`);
    setRail(copyBtn, "check", "Copied", true);
    setTimeout(() => setRail(copyBtn, "copy", "Copy", false), 1500);
  });
  const noteEl = h("div.note-slot");
  const noteBtn = railButton("pencil", "Note", false, () => openNote());
  const showNote = () => {
    const n = S.getNote(v.id);
    setRail(noteBtn, "pencil", n ? "Noted" : "Note", !!n);
    noteEl.textContent = "";
    if (n) noteEl.append(h("button.note-preview", { onclick: e => { e.stopPropagation(); openNote(); } },
      icon("pencil"), h("span", n.note.length > 140 ? n.note.slice(0, 140).trim() + "…" : n.note)));
  };
  const openNote = () => hooks.onNote?.(v, showNote);
  noteUpdaters.set(v.id, showNote);
  showNote();
  const card = h("article.card.verse-card", { style: { background: bg(v.b) } },
    h("div.verse-body",
      v.heading && h("div.verse-heading", v.heading),
      textEl,
      h("div.verse-ref", h("span", verseRef(v)), h("span.pill", CFG.translation)),
      noteEl),
    h("div.rail", hlBtn, noteBtn, copyBtn,
      railButton("book", "Context", false, () => hooks.onContext?.(v)),
      railButton("quote", "Guzik", false, () => openGuzik(v))),
    progressBar(v),
    h("div.burst"));

  function toggle() {
    const on = S.toggleHighlight(v);
    textEl.textContent = "";
    textEl.append(renderVerseText(v.text, on));
    setRail(hlBtn, "highlighter", on ? "Saved" : "Highlight", on);
    const burst = card.querySelector(".burst");
    burst.textContent = on ? "🖍️" : "✕";
    burst.classList.remove("go"); void burst.offsetWidth; burst.classList.add("go");
    hooks.showBadges?.();
  }

  // Single tap → context, double tap → highlight.
  let tapTimer = null;
  card.addEventListener("click", e => {
    if (e.target.closest(".rail, .progress, .note-preview")) return;
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; toggle(); return; }
    tapTimer = setTimeout(() => { tapTimer = null; hooks.onContext?.(v); }, 260);
  });
  return card;
}

/** Opens Guzik's commentary for the chapter, jumping to this verse when Safari can find it. */
export function openGuzik(v) {
  const now = API.kjvVerseNow(v);
  if (now) { window.open(guzikVerseURL(v, now), "_blank"); return; }
  // Open the window right away (Safari only allows it during the tap), then point it at the verse.
  const w = window.open("about:blank", "_blank");
  const done = url => {
    if (w && !w.closed) { try { w.location.href = url; return; } catch { /* fall through */ } }
    window.open(url, "_blank");
  };
  Promise.race([API.kjvVerse(v), new Promise(r => setTimeout(() => r(null), 4000))])
    .then(t => done(guzikVerseURL(v, t)))
    .catch(() => done(guzikVerseURL(v, null)));   // no KJV? the CSB phrases still give it a shot
}

function renderVerseText(text, highlighted) {
  const frag = document.createDocumentFragment();
  text.split("\n").forEach((line, i) => {
    if (i) frag.append(document.createElement("br"));
    frag.append(highlighted ? h("mark", line) : document.createTextNode(line));
  });
  return frag;
}

function railButton(iconName, label, active, onclick) {
  const b = h("button.rail-btn", { onclick: e => { e.stopPropagation(); onclick(); } });
  setRail(b, iconName, label, active);
  return b;
}
function setRail(b, iconName, label, active) {
  b.textContent = "";
  b.classList.toggle("on", !!active);
  b.append(h("span.rail-circle", icon(iconName)), h("span.rail-label", label));
}

// Progress bar on the left edge: shows where you are in the chapter; drag or tap to jump.
function progressBar(v) {
  const total = Math.max(feed.lastVerse[refId(v)] || v.n, v.n);
  const fill = h("div.progress-fill", { style: { height: `${(v.n / total) * 100}%` } });
  const bubble = h("div.progress-bubble");
  const bar = h("div.progress", h("div.progress-track", fill), bubble);
  let dragging = null;
  const at = e => {
    const rect = bar.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { n: Math.min(total, Math.max(1, Math.ceil(f * total))), f };
  };
  const show = ({ n }) => {
    dragging = n;
    fill.style.height = `${(n / total) * 100}%`;
    bubble.textContent = `v. ${n}`;
    bubble.style.top = `${(n / total) * 100}%`;
    bubble.classList.add("show");
  };
  bar.addEventListener("pointerdown", e => { e.stopPropagation(); bar.setPointerCapture(e.pointerId); show(at(e)); });
  bar.addEventListener("pointermove", e => { if (dragging != null) show(at(e)); });
  const end = () => {
    if (dragging == null) return;
    const n = dragging; dragging = null;
    bubble.classList.remove("show");
    fill.style.height = `${(v.n / total) * 100}%`;
    if (n !== v.n) scrub(v, n);
  };
  bar.addEventListener("pointerup", end);
  bar.addEventListener("pointercancel", end);
  bar.addEventListener("click", e => e.stopPropagation());
  return bar;
}

// Chapter title card -------------------------------------------------
function titleCard(r) {
  const bk = book(r.b);
  const ctx = DATA.context[r.b];
  return h("article.card.title-card", { style: { background: bg(r.b) } },
    h("div.title-inner",
      h("div.spacer"),
      h("div.eyebrow", bk.name.toUpperCase()),
      h("div.big-title", `Chapter ${r.c}`),
      r.c === 1 && ctx && h("p.title-summary", ctx.summary),
      h("button.chip", { onclick: () => hooks.onBook?.(r) }, icon("info"), ` About ${bk.name}`),
      h("div.spacer"),
      h("div.swipe-hint", icon("chevronUp"), h("span", "Swipe up to read")),
      !feed.session && h("button.link-quiet", { onclick: () => jump(prevRef(r)) }, "← Previous chapter")));
}

// Chapter end card -----------------------------------------------------
function endCard(r) {
  const card = h("article.card.end-card", { style: { background: bg(r.b) } });
  fillEndCard(card, r);
  return card;
}
function fillEndCard(card, r) {
  const bk = book(r.b);
  const isLast = sameRef(feed.loaded[feed.loaded.length - 1], r);
  const nx = nextAfter(r);
  let footer;
  if (isLast && feed.nextFailed) footer = h("button.link-accent", { onclick: () => appendNext() }, `Couldn't load ${nx ? refTitle(nx) : "the next chapter"}. Tap to retry.`);
  else if (isLast && nx) footer = h("div.spinner.small");
  else footer = h("div.swipe-hint", icon("chevronUp"), h("span", nx ? `Swipe up for ${refTitle(nx)}` : "Swipe up to finish today's reading"));
  const notes = S.notesForChapter(r);
  card.textContent = "";
  card.append(h("div.title-inner",
    h("div.spacer"),
    h("div.seal", "✓"),
    h("div.big-title.smaller", `${refTitle(r)} complete`),
    notes.length ? h("button.btn.journal-btn", { onclick: () => copyJournal(notes, `Copied your ${refTitle(r)} journal`) },
      icon("copy"), ` Copy Journal · ${notes.length} note${notes.length === 1 ? "" : "s"}`) : null,
    h("div.stats",
      stat(S.chaptersReadCount(), "chapters read"),
      stat(S.currentStreak(), "day streak"),
      stat(`${S.chaptersReadIn(bk)}/${bk.chapters}`, bk.abbr)),
    h("a.chip", { href: guzikURL(r), target: "_blank", rel: "noopener" }, icon("quote"), ` Guzik's commentary on ${refTitle(r)}`),
    h("div.spacer"),
    footer,
    h("div.gap")));
}
function refreshEndCard(r) {
  const card = el.querySelector(`[data-id="${CSS.escape(`end-${refId(r)}`)}"]`);
  if (card) fillEndCard(card, r);
}
const stat = (value, label) => h("div.stat", h("b", String(value)), h("span", label));

// Plan day complete -----------------------------------------------------
function planDoneCard(planID, dayN) {
  const card = h("article.card.plan-done");
  fillPlanDone(card, planID, dayN);
  return card;
}
function fillPlanDone(card, planID, dayN) {
  const plan = S.getPlan(planID);
  card.textContent = "";
  if (!plan) return;
  const next = S.currentDay(plan);
  const day = plan.days.find(d => d.day === dayN);
  card.append(h("div.title-inner",
    h("div.spacer"),
    h("div.seal.gold", "✓"),
    h("div.big-title", `Day ${dayN} complete`),
    h("div.plan-name", plan.title),
    h("div.bar", h("div", { style: { width: `${(S.completedCount(plan) / plan.days.length) * 100}%` } })),
    h("div.muted", `${S.completedCount(plan)} of ${plan.days.length} days`),
    day?.memorize && h("div.muted", `This week's memory verse: ${day.memorize.label}`),
    (() => {
      const notes = day ? S.dayRefs(day).flatMap(r => S.notesForChapter(r)) : [];
      return notes.length ? h("button.btn.journal-btn", { onclick: () => copyJournal(notes, `Copied today's journal`) },
        icon("copy"), ` Copy Today's Journal · ${notes.length} note${notes.length === 1 ? "" : "s"}`) : null;
    })(),
    h("div.spacer"),
    next && next.day !== dayN && h("button.btn.wide", { onclick: () => startPlanDay(plan, next) }, `Keep going: Day ${next.day}`),
    h("button.btn.wide.ghost", { onclick: () => hooks.onTab?.("plans") }, "Back to Plans"),
    h("button.link-quiet", { onclick: () => exitPlan() }, "Return to Read Through"),
    h("div.gap")));
}

// ---------- Top bar ----------
export function renderTopbar() {
  const bar = document.getElementById("topbar");
  bar.textContent = "";
  const r = feed.current || { b: S.reading.position.b, c: S.reading.position.c };
  const left = feed.session
    ? h("div.pill-btn.plan", icon("calendar"), h("span", `Day ${feed.session.day} · ${refTitle(r)}`),
        h("button.pill-x", { onclick: () => exitPlan(), "aria-label": "Exit plan" }, icon("x")))
    : h("button.pill-btn", { onclick: () => hooks.onPicker?.() }, h("span", refTitle(r)), icon("chevronDown"));
  bar.append(left, h("div.grow"),
    h("button.round-btn", { onclick: () => hooks.onSearch?.(), "aria-label": "Search" }, icon("search")),
    h("div.pill-btn.streak", h("span", { class: S.metGoalToday() ? "lit" : "" }, "🔥"), h("span", String(S.currentStreak()))));
}

/** Re-draw highlight state on visible verse cards (after changes elsewhere). */
export function refreshHighlights() {
  for (const item of feed.items) {
    if (item.type !== "verse") continue;
    const card = el.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
    if (!card) continue;
    const on = S.isHighlighted(item.id);
    const textEl = card.querySelector(".verse-text");
    if (!!textEl.querySelector("mark") !== on) {
      textEl.textContent = "";
      textEl.append(renderVerseText(item.verse.text, on));
      setRail(card.querySelector(".rail-btn"), "highlighter", on ? "Saved" : "Highlight", on);
    }
  }
}
