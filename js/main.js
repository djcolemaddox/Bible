// App start-up: tabs, wiring, badge banners, offline support.
import { loadData } from "./data.js";
import * as S from "./store.js";
import * as Feed from "./feed.js";
import * as V from "./views.js";
import { h, icon, toast } from "./ui.js";

const TABS = { read: "book", plans: "calendar", highlights: "highlighter", progress: "flame" };
let currentTab = "read";

function showTab(name) {
  currentTab = name;
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll("#tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  renderTab();
}

function renderTab() {
  if (currentTab === "plans") V.renderPlans(document.getElementById("view-plans"));
  if (currentTab === "highlights") V.renderHighlights(document.getElementById("view-highlights"));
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
  await Feed.start();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

boot();
