// App start-up: tabs, wiring, badge banners, offline support.
import { loadData } from "./data.js";
import * as S from "./store.js";
import * as Feed from "./feed.js";
import * as V from "./views.js";
import { h, icon, toast } from "./ui.js";

const TABS = { home: "home", read: "book", plans: "calendar", highlights: "pencil", progress: "flame" };
let currentTab = "home";

function showTab(name) {
  currentTab = name;
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll("#tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  renderTab();
}

function renderTab() {
  if (currentTab === "home") V.renderHome(document.getElementById("view-home"));
  if (currentTab === "plans") V.renderPlans(document.getElementById("view-plans"));
  if (currentTab === "highlights") V.renderJournal(document.getElementById("view-highlights"));
  if (currentTab === "progress") V.renderProgress(document.getElementById("view-progress"));
}

function showBadges() {
  const b = S.badgeQueue.shift();
  if (!b) return;
  toast([h("span.toast-icon", b.icon), h("span", h("small", "Badge earned!"), h("br"), h("b", b.title))], 2800);
  if (S.badgeQueue.length) setTimeout(showBadges, 3000);
}

async function boot() {
  // Tab bar icons
  document.querySelectorAll("#tabbar button").forEach(b => {
    b.querySelector(".ti").replaceWith(icon(TABS[b.dataset.tab]));
    b.addEventListener("click", () => showTab(b.dataset.tab));
  });

  await loadData();
  Feed.initFeed();
  Feed.setHooks({
    onContext: v => V.openVerseSheet(v),
    onNote: (v, done) => V.openNoteEditor(v, done),
    onBook: r => V.openBookSheet(r),
    onPicker: () => V.openPicker(),
    onSearch: () => V.openSearch(),
    onTab: name => showTab(name),
    showBadges,
  });
  S.onChange(() => {
    if (currentTab !== "read") renderTab();
    Feed.renderTopbar();
  });
  Feed.renderTopbar();
  renderTab();
  startTimeTracking();
  await Feed.start();
  if (currentTab === "home") renderTab();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

// Time in the Word: counts while you're reading (feed or a verse sheet open),
// the app is on screen, and you've touched it in the last 2 minutes.
function startTimeTracking() {
  let lastActive = Date.now();
  const mark = () => { lastActive = Date.now(); };
  ["pointerdown", "touchstart", "keydown", "wheel"].forEach(t => document.addEventListener(t, mark, { passive: true, capture: true }));
  document.getElementById("feed").addEventListener("scroll", mark, { passive: true });
  const TICK = 10;
  setInterval(() => {
    const reading = currentTab === "read" || document.getElementById("sheets").children.length > 0;
    if (document.visibilityState === "visible" && reading && Date.now() - lastActive < 120000) S.addReadingTime(TICK);
  }, TICK * 1000);
}

boot();
