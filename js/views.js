// Sheets and tabs: verse context, book picker, search, plans, highlights, progress.
import { CFG, BOOKS, DATA, TOTAL_CHAPTERS, book, refId, refTitle, verseRef, guzikURL, guzikVerseURL, parseReference, loadCrossRefs, parseCrossRef, bg } from "./data.js";
import { copyJournal } from "./journal.js";
import * as API from "./api.js";
import * as S from "./store.js";
import * as Feed from "./feed.js";
import { h, icon, openSheet, segmented, toast, copyToClipboard, confirmBox, ring, closeAllSheets } from "./ui.js";

// =====================================================================
// Verse sheet: Chapter · Study · Book · Guzik
// =====================================================================
export function openVerseSheet(v, { onReadHere } = {}) {
  const sheet = openSheet({
    title: `${verseRef(v)} ${CFG.translation}`,
    full: true,
    left: onReadHere ? h("button.sheet-link", { onclick: () => { closeAllSheets(); onReadHere(); } }, "Read Here") : null,
  });
  const content = h("div.tab-content");
  const tabs = segmented([["chapter", "Chapter"], ["study", "Study"], ["book", "Book"], ["guzik", "Guzik"]], "chapter", show);
  sheet.setBody(h("div", h("div.seg-wrap", tabs), content));

  function show(tab) {
    content.textContent = "";
    if (tab === "chapter") content.append(chapterReader(v));
    if (tab === "study") content.append(studyView(v));
    if (tab === "book") content.append(bookBackground(v.b));
    if (tab === "guzik") content.append(guzikView(v));
  }
  show("chapter");
}

function chapterReader(v) {
  const wrap = h("div.reader", h("div.spinner"));
  API.chapter({ b: v.b, c: v.c }).then(c => {
    API.trackView(c.fumsToken);
    wrap.textContent = "";
    for (const x of c.verses) {
      if (x.heading) wrap.append(h("h3.reader-heading", x.heading));
      const row = h(`p.reader-verse${x.id === v.id ? ".current" : ""}${S.isHighlighted(x.id) ? ".hl" : ""}`,
        h("sup", String(x.n)), " ", x.text.replace(/\n/g, " "));
      let t = null;
      row.addEventListener("click", () => {
        if (t) { clearTimeout(t); t = null; S.toggleHighlight(x); row.classList.toggle("hl", S.isHighlighted(x.id)); Feed.refreshHighlights(); return; }
        t = setTimeout(() => (t = null), 280);
      });
      wrap.append(row);
      const note = S.getNote(x.id);
      if (note) wrap.append(h("button.reader-note", { onclick: () => openNoteEditor(x) }, icon("pencil"), h("span", note.note)));
    }
    wrap.append(h("p.hint", "Double-tap a verse to highlight it."));
    requestAnimationFrame(() => wrap.querySelector(".current")?.scrollIntoView({ block: "center" }));
  }).catch(e => { wrap.textContent = e.message; });
  return wrap;
}

function studyView(v) {
  const list = h("div.xref-list", h("div.spinner"));
  loadCrossRefs().then(table => {
    list.textContent = "";
    const raw = (table || {})[`${v.b}.${v.c}.${v.n}`];
    const refs = raw ? raw.split(";").map(parseCrossRef).filter(Boolean) : [];
    if (!refs.length) list.append(h("p.muted", "No cross-references for this verse."));
    refs.forEach(x => list.append(crossRefRow(x)));
  });
  return h("div.study",
    h("div.section-title", icon("branch"), " Cross-References"),
    h("p.muted.small", `Other passages that connect to ${verseRef(v)}. Tap one to read it.`),
    list,
    h("p.credit", "Cross-references from OpenBible.info (CC BY), ranked by reader votes."));
}

function crossRefRow(x) {
  const body = h("div.xref-body");
  let open = false, loaded = false;
  const chev = icon("chevronDown");
  const row = h("div.xref",
    h("button.xref-head", { onclick: toggle }, h("span", x.label), chev),
    body);
  function toggle() {
    open = !open;
    row.classList.toggle("open", open);
    if (open && !loaded) {
      loaded = true;
      body.append(h("div.spinner.small"));
      API.passage(x.r, x.from, x.to).then(vs => {
        body.textContent = "";
        vs.forEach(vv => body.append(h(`p.reader-verse${S.isHighlighted(vv.id) ? ".hl" : ""}`, h("sup", String(vv.n)), " ", vv.text.replace(/\n/g, " "))));
        if (!vs.length) body.append(h("p.muted", "Couldn't find this passage."));
      }).catch(() => { body.textContent = "Couldn't load this passage."; loaded = false; });
    }
  }
  return row;
}

export function bookBackground(bookID) {
  const ctx = DATA.context[bookID];
  if (!ctx) return h("p.muted", "No background notes for this book yet.");
  const row = (label, value) => h("div.bg-row", h("div.bg-label", label), h("div", value));
  return h("div.background",
    h("p.serif", ctx.summary),
    row("Written by", ctx.author),
    row("When", ctx.written),
    row("Setting", ctx.setting),
    row("Key people", ctx.people.join(" · ")),
    row("Key places", ctx.places.join(" · ")),
    row("Where it fits", ctx.fits),
    h("p.credit", "Background notes written for this app as a quick orientation. Dates and authorship reflect traditional and commonly held views."));
}

function guzikView(v) {
  const r = { b: v.b, c: v.c };
  const toVerse = h("a.btn", { href: guzikVerseURL(v, null), target: "_blank", rel: "noopener" }, `Jump to ${v.c}:${v.n} in Guzik `, icon("external"));
  API.kjvVerse(v).then(t => { if (t) toVerse.href = guzikVerseURL(v, t); }).catch(() => {});
  return h("div.guzik",
    h("div.guzik-icon", icon("quote", "big")),
    h("h3", `David Guzik on ${refTitle(r)}`),
    h("p.muted", "Opens the Enduring Word Bible Commentary and tries to scroll straight to this verse. If it can't find it, you'll land at the top of the chapter."),
    toVerse,
    h("a.link-accent", { href: guzikURL(r), target: "_blank", rel: "noopener" }, `Start at the top of ${refTitle(r)}`),
    h("p.credit", "The Enduring Word Bible Commentary by David Guzik · enduringword.com"));
}

export function openBookSheet(r) {
  openSheet({ title: book(r.b).name, body: bookBackground(r.b) });
}

// =====================================================================
// Book & chapter picker
// =====================================================================
export function openPicker() {
  const sheet = openSheet({ title: "Choose a Chapter", full: true });
  const showBooks = () => {
    sheet.setTitle("Choose a Chapter");
    sheet.setLeft(null);
    const p = S.reading.position;
    const list = h("div.list",
      h("button.list-row.accent", { onclick: () => { sheet.close(); Feed.jump({ b: p.b, c: p.c }, p.v); } },
        icon("bookmark"), h("span", `Continue: ${refTitle({ b: p.b, c: p.c })}`)),
      h("div.list-header", "Old Testament"),
      ...BOOKS.slice(0, 39).map(bookRow),
      h("div.list-header", "New Testament"),
      ...BOOKS.slice(39).map(bookRow));
    sheet.setBody(list);
  };
  const bookRow = bk => {
    const read = S.chaptersReadIn(bk);
    return h("button.list-row", { onclick: () => showChapters(bk) },
      h("span.grow", bk.name),
      read === bk.chapters ? h("span.gold", "✓") : read ? h("span.muted.small", `${read}/${bk.chapters}`) : null,
      icon("chevronRight", "dim"));
  };
  const showChapters = bk => {
    sheet.setTitle(bk.name);
    sheet.setLeft(h("button.sheet-link", { onclick: showBooks }, icon("chevronLeft"), "Books"));
    const cur = Feed.currentRef();
    const grid = h("div.chapter-grid");
    for (let c = 1; c <= bk.chapters; c++) {
      const r = { b: bk.id, c };
      grid.append(h(`button.ch${S.isRead(r) ? ".read" : ""}${cur && cur.b === bk.id && cur.c === c ? ".current" : ""}`,
        { onclick: () => { sheet.close(); Feed.jump(r); } }, String(c)));
    }
    const ctx = DATA.context[bk.id];
    sheet.setBody(h("div", grid, ctx && h("p.muted.small.pad", ctx.summary)));
  };
  showBooks();
}

// =====================================================================
// Search
// =====================================================================
export function openSearch() {
  const input = h("input.search-input", { type: "search", placeholder: "Words or a reference, like John 3:16", enterkeyhint: "search", autocomplete: "off" });
  const goto = h("div");
  const results = h("div.results");
  const sheet = openSheet({ title: `Search the ${CFG.translation}`, full: true, body: h("div", h("form.search-form", { onsubmit: e => { e.preventDefault(); run(); } }, input), goto, results) });
  setTimeout(() => input.focus(), 300);

  input.addEventListener("input", () => {
    goto.textContent = "";
    const hit = parseReference(input.value);
    if (hit) goto.append(h("button.list-row.accent", { onclick: () => { sheet.close(); Feed.jump(hit.r, hit.verse); } },
      icon("chevronRight"), h("span", `Go to ${refTitle(hit.r)}${hit.verse ? ":" + hit.verse : ""}`)));
  });

  async function run() {
    const q = input.value.trim();
    if (q.length < 2) return;
    const hit = parseReference(q);
    if (hit) { sheet.close(); Feed.jump(hit.r, hit.verse); return; }
    input.blur();
    results.textContent = "";
    results.append(h("div.spinner"));
    try {
      const verses = await API.search(q);
      results.textContent = "";
      if (!verses.length) results.append(h("p.muted.pad", `No verses found for “${q}”.`));
      verses.forEach(v => results.append(h("button.result", {
        onclick: () => openVerseSheet(v, { onReadHere: () => Feed.jump({ b: v.b, c: v.c }, v.n) }),
      }, h("div.result-ref", verseRef(v)), h("div.result-text", v.text))));
    } catch (e) {
      results.textContent = "";
      results.append(h("p.muted.pad", e.message));
    }
  }
}

// =====================================================================
// Plans tab
// =====================================================================
export function renderPlans(root) {
  root.textContent = "";
  const active = S.activePlan();
  root.append(h("h1.page-title", "Plans"));
  if (active) root.append(todayCard(active));
  else root.append(h("div.panel",
    h("h3", "Pick a plan to get started"),
    h("p.muted", "Each day you'll see exactly which chapters to read. Tap Read and the feed takes you straight there.")));
  root.append(h("h2.section", "Reading Plans"));
  S.allPlans().forEach(p => root.append(planRow(p)));
  root.append(h("button.panel-btn", { onclick: openBuilder }, icon("plus"), " Create Your Own Plan"));
}

function todayCard(plan) {
  const today = S.currentDay(plan);
  const done = S.completedCount(plan);
  const card = h("div.today",
    h("div.row",
      h("div.grow", h("div.today-plan", plan.title), h("div.muted.small", S.statusLine(plan))),
      h("button.link-accent", { onclick: () => openPlanDetail(plan) }, "All days")),
    h("div.bar", h("div", { style: { width: `${(done / plan.days.length) * 100}%` } })),
    h("div.muted.small", `${done} of ${plan.days.length} days complete`));
  if (!today) {
    card.append(h("div.finished", "🎉 You finished this plan!"));
    return card;
  }
  const refs = S.dayRefs(today);
  const started = refs.some(r => S.isPlanChapterDone(plan.id, today.day, r));
  card.append(
    h("div.eyebrow.accent", `DAY ${today.day}${today.week ? ` · WEEK ${today.week}` : ""}`),
    h("div.today-title", S.dayTitle(today)),
    h("div.checklist", ...refs.map(r => {
      const ok = S.isPlanChapterDone(plan.id, today.day, r);
      return h(`div.check${ok ? ".ok" : ""}`, icon(ok ? "seal" : "circle"), h("span", refTitle(r)));
    })),
    h("button.btn.wide", { onclick: () => Feed.startPlanDay(plan, today) }, started ? "Continue Today's Reading" : "Read Today's Plan"));
  if (today.memorize) card.append(memoryCard(plan, today));
  return card;
}

function memoryCard(plan, day) {
  const m = day.memorize;
  const week = day.week || 0;
  const text = h("p.serif", h("span.spinner.small"));
  const memBtn = () => h("button.link-accent.small", { onclick: () => { S.toggleMemorized(plan, week); } },
    S.isMemorized(plan, week) ? "✓ Memorized" : "Mark memorized");
  let verseText = "";
  const [b, c] = m.chapter.split(".");
  API.passage({ b, c: +c }, m.from, m.to).then(vs => {
    verseText = vs.map(v => v.text.replace(/\n/g, " ")).join(" ");
    text.textContent = verseText;
  }).catch(() => { text.textContent = "Couldn't load the verse. Check your connection."; });
  return h("div.memory",
    h("div.row", h("div.grow.eyebrow.gold", "MEMORIZE THIS WEEK"), memBtn()),
    text,
    h("div.row",
      h("div.grow.small.accent", `${m.label} ${CFG.translation}`),
      h("button.link-accent.small", { onclick: () => verseText && copyToClipboard(`“${verseText}”\n${m.label} ${CFG.translation}`) }, "Copy")));
}

function planRow(plan) {
  const active = S.planState.activePlanID === plan.id;
  const cur = S.currentDay(plan);
  return h("button.plan-row", { onclick: () => openPlanDetail(plan) },
    ring(S.completedCount(plan) / plan.days.length, 46, 4),
    h("div.grow",
      h("div.plan-title", plan.title, active && h("span.badge-pill", "ACTIVE")),
      h("div.muted.small", plan.subtitle),
      S.isStarted(plan) && h("div.muted.tiny", `Day ${cur ? cur.day : plan.days.length} of ${plan.days.length}`)),
    icon("chevronRight", "dim"));
}

export function openPlanDetail(plan) {
  const sheet = openSheet({ title: plan.title, full: true });
  const render = () => {
    const active = S.planState.activePlanID === plan.id;
    const started = S.isStarted(plan);
    const days = h("div.days");
    // Render in chunks so long plans open quickly.
    const addDays = (from) => {
      const slice = plan.days.slice(from, from + 60);
      slice.forEach(d => days.append(dayRow(d)));
      if (from + 60 < plan.days.length) requestAnimationFrame(() => addDays(from + 60));
    };
    const dayRow = d => {
      const done = S.isDayDone(plan, d);
      const check = h(`button.day-check${done ? ".on" : ""}`, { "aria-label": done ? "Mark not done" : "Mark done",
        onclick: e => { e.stopPropagation(); S.setDayDone(plan, d, !S.isDayDone(plan, d)); check.classList.toggle("on", S.isDayDone(plan, d)); check.textContent = ""; check.append(icon(S.isDayDone(plan, d) ? "seal" : "circle")); } },
        icon(done ? "seal" : "circle"));
      return h("div.day-row", check,
        h("button.day-main", { onclick: () => { closeAllSheets(); Feed.startPlanDay(plan, d); } },
          h("div.muted.tiny", `Day ${d.day}${d.week ? ` · Week ${d.week}` : ""}`),
          h("div", S.dayTitle(d))),
        icon("book", "dim"));
    };
    sheet.setBody(h("div",
      h("div.panel",
        h("p", plan.subtitle),
        h("p.muted.small", plan.credit),
        started && h("p.accent.small", S.statusLine(plan)),
        !active && h("button.btn.wide", { onclick: () => { S.startPlan(plan); render(); } }, started ? "Make This My Active Plan" : "Start This Plan Today"),
        h("button.btn.wide.ghost", { onclick: () => openSetDay(plan, render) }, "I'm already partway through…"),
        started && h("button.link-danger", { onclick: () => confirmBox(
          S.isCustom(plan) ? "Delete this plan?" : "Reset your progress for this plan?",
          S.isCustom(plan) ? "Delete Plan" : "Reset Progress",
          () => { if (S.isCustom(plan)) { S.deleteCustomPlan(plan); sheet.close(); } else { S.stopPlan(plan); render(); } }) },
          S.isCustom(plan) ? "Delete plan" : "Reset plan progress")),
      h("div.list-header", "Days"),
      days));
    addDays(0);
  };
  render();
}

function openSetDay(plan, after) {
  let n = S.currentDay(plan)?.day || 1;
  const num = h("div.big-num", `Day ${n}`);
  const title = h("div.muted", "");
  const slider = h("input.slider", { type: "range", min: 1, max: plan.days.length, value: n });
  const update = () => {
    num.textContent = `Day ${n}`;
    const d = plan.days.find(x => x.day === n);
    title.textContent = d ? S.dayTitle(d) : "";
    slider.value = n;
  };
  slider.addEventListener("input", () => { n = +slider.value; update(); });
  const step = d => h("button.step", { onclick: () => { n = Math.min(plan.days.length, Math.max(1, n + d)); update(); } }, d > 0 ? "+" : "−");
  const sheet = openSheet({
    title: "Where are you?",
    body: h("div.setday",
      h("div.row.center", step(-1), num, step(1)),
      title, slider,
      h("p.muted.small", "Pick the day you're reading today. Earlier days get checked off, and the schedule lines up so today is that day."),
      h("button.btn.wide", { onclick: () => { S.setCurrentDay(plan, n); sheet.close(); after(); } }, "Set")),
  });
  update();
}

function openBuilder() {
  const selected = new Set();
  let perDay = 1;
  const title = h("input.text-input", { placeholder: "Plan name", maxlength: 40 });
  const summary = h("div.accent.small");
  const perLabel = h("span");
  const createBtn = h("button.btn.wide", { onclick: create, disabled: true }, "Create Plan");
  const bookList = h("div.list");
  const presets = [
    ["Whole Bible", BOOKS.map(b => b.id)], ["Old Testament", BOOKS.slice(0, 39).map(b => b.id)],
    ["New Testament", BOOKS.slice(39).map(b => b.id)], ["Gospels", ["MAT", "MRK", "LUK", "JHN"]],
    ["Psalms", ["PSA"]], ["Proverbs", ["PRO"]],
    ["Paul's Letters", ["ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL", "1TH", "2TH", "1TI", "2TI", "TIT", "PHM"]],
  ];
  const update = () => {
    const chapters = BOOKS.filter(b => selected.has(b.id)).reduce((s, b) => s + b.chapters, 0);
    perLabel.textContent = `${perDay} chapter${perDay === 1 ? "" : "s"} a day`;
    summary.textContent = chapters ? `${chapters} chapters · ${Math.ceil(chapters / perDay)} days` : "Choose some books below.";
    createBtn.disabled = !selected.size;
    bookList.textContent = "";
    BOOKS.forEach(b => bookList.append(h(`button.list-row${selected.has(b.id) ? ".picked" : ""}`,
      { onclick: () => { selected.has(b.id) ? selected.delete(b.id) : selected.add(b.id); update(); } },
      h("span.grow", b.name), h("span.muted.small", String(b.chapters)), icon(selected.has(b.id) ? "seal" : "circle"))));
  };
  const sheet = openSheet({
    title: "New Plan", full: true,
    body: h("div.builder",
      title,
      h("div.row.pace", perLabel, h("div.grow"),
        h("button.step", { onclick: () => { perDay = Math.max(1, perDay - 1); update(); } }, "−"),
        h("button.step", { onclick: () => { perDay = Math.min(10, perDay + 1); update(); } }, "+")),
      summary,
      h("div.list-header", "Quick picks"),
      h("div.chips", ...presets.map(([name, ids]) => h("button.chip", { onclick: () => {
        selected.clear(); ids.forEach(i => selected.add(i)); if (!title.value) title.value = name; update(); } }, name))),
      createBtn,
      h("div.list-header", "Books (read in Bible order)"),
      bookList),
  });
  function create() {
    if (!selected.size) return;
    const plan = S.makeCustomPlan(title.value, [...selected], perDay);
    S.addCustomPlan(plan);
    sheet.close();
    toast(`Created ${plan.title}`);
  }
  update();
}

// =====================================================================
// Highlights tab
// =====================================================================
let hlSort = localStorage.getItem("selah.hlSort") || "newest";
export function renderHighlights(root, embedded = false) {
  root.textContent = "";
  const list = [...S.reading.highlights].sort(hlSort === "bible"
    ? (a, b) => S.canonicalOrder(a) - S.canonicalOrder(b)
    : (a, b) => b.createdAt - a.createdAt);
  const all = list.map(S.highlightCopy).join("\n\n");
  root.append(h("div.page-head",
    embedded ? h("div.grow") : h("h1.page-title", "Highlights"),
    list.length && h("div.row",
      h("button.round-btn.small", { onclick: () => { hlSort = hlSort === "bible" ? "newest" : "bible"; localStorage.setItem("selah.hlSort", hlSort); renderHighlights(root, embedded); }, "aria-label": "Sort" }, icon("sort")),
      h("button.round-btn.small", { onclick: () => copyToClipboard(all, `Copied ${list.length} verses`), "aria-label": "Copy all" }, icon("copy")),
      navigator.share && h("button.round-btn.small", { onclick: () => navigator.share({ text: all }).catch(() => {}), "aria-label": "Share" }, icon("share")))));
  if (!list.length) {
    root.append(h("div.empty", h("div.empty-icon", "🖍️"), h("h3", "No Highlights Yet"),
      h("p.muted", "Double-tap any verse while you read to highlight it. Your highlights collect here, ready to copy.")));
    return;
  }
  root.append(h("p.muted.small.center", `${hlSort === "bible" ? "Bible order" : "Newest first"} · Tap a highlight to copy it`));
  list.forEach(hl => root.append(h("div.hl-row",
    h("button.hl-main", { onclick: () => copyToClipboard(S.highlightCopy(hl), `Copied ${hl.reference}`) },
      h("p.serif", hl.text), h("div.accent.small", hl.reference)),
    h("button.hl-del", { onclick: () => confirmBox(`Remove the highlight on ${hl.reference}?`, "Remove", () => { S.removeHighlight(hl.id); Feed.refreshHighlights(); renderHighlights(root, embedded); }), "aria-label": "Remove" }, icon("trash")))));
}

// =====================================================================
// Progress tab
// =====================================================================
export function renderProgress(root) {
  root.textContent = "";
  const streak = S.currentStreak();
  const today = S.versesToday();
  const goal = CFG.dailyVerseGoal;
  const pct = (S.chaptersReadCount() / TOTAL_CHAPTERS) * 100;
  const earned = S.BADGES.milestones.filter(S.isEarned).length;
  root.append(
    h("h1.page-title", "Progress"),
    h("div.streak-card",
      h("div.streak-flame", { class: S.metGoalToday() ? "lit" : "" }, "🔥"),
      h("div.streak-num", `${streak}-day streak`),
      h("div.bar.wide", h("div", { style: { width: `${Math.min(1, today / goal) * 100}%` } })),
      h("div.muted.small", S.metGoalToday() ? `Today's done! ${today} verses read.` : `Read ${goal - today} more verse${goal - today === 1 ? "" : "s"} today to keep it going.`),
      h("div.muted.tiny", `Best streak: ${S.bestStreak()} day${S.bestStreak() === 1 ? "" : "s"}`)),
    h("div.stats-row",
      statBox(S.chaptersReadCount(), "Chapters"),
      statBox(pct > 0 && pct < 1 ? "<1%" : `${Math.floor(pct)}%`, "of the Bible"),
      statBox(S.booksCompleted(), "Books"),
      statBox(S.reading.highlights.length, "Highlights")),
    h("div.row.section", h("h2.grow", "Milestones"), h("span.muted.small", `${earned} of ${S.BADGES.milestones.length} earned`)),
    h("div.badge-grid", ...S.BADGES.milestones.map(badgeTile)),
    h("div.row.section", h("h2.grow", "Books"), h("span.muted.small", `${S.booksCompleted()} of 66 finished`)),
    h("div.book-grid", ...BOOKS.map(bookTile)),
    h("button.panel-btn", { onclick: openAbout }, icon("info"), " About & Credits"));
}
const statBox = (v, l) => h("div.stat-box", h("b", String(v)), h("span", l));

function badgeTile(b) {
  const earned = S.isEarned(b);
  const r = ring(earned ? 1 : S.badgeProgress(b), 64, 5);
  r.append(h("span.ring-icon", b.icon));
  return h(`div.badge${earned ? ".earned" : ""}`, r, h("div.badge-title", b.title), h("div.badge-detail", b.detail));
}
function bookTile(bk) {
  const read = S.chaptersReadIn(bk);
  const done = read === bk.chapters;
  const r = ring(read / bk.chapters, 50, 4, done ? "var(--gold)" : "var(--accent)");
  r.append(h("span.ring-icon.small", done ? "✓" : bk.abbr));
  return h("div.book-tile", r, h("div.muted.tiny", done ? bk.abbr : `${read}/${bk.chapters}`));
}

function openAbout() {
  const sec = (title, ...kids) => h("div.about-sec", h("h3", title), ...kids);
  openSheet({
    title: "About & Credits", full: true,
    body: h("div.about",
      sec("Scripture",
        h("p.small", "Scripture quotations marked CSB have been taken from the Christian Standard Bible®, Copyright © 2017 by Holman Bible Publishers. Used by permission. Christian Standard Bible® and CSB® are federally registered trademarks of Holman Bible Publishers."),
        API.lastCopyright && h("p.small.muted", API.lastCopyright),
        h("a.link-accent", { href: "https://api.bible", target: "_blank", rel: "noopener" }, "Scripture text provided by API.Bible")),
      sec("Commentary",
        h("p.small", "The Enduring Word Bible Commentary by David Guzik. Commentary opens on enduringword.com; it isn't copied into this app."),
        h("a.link-accent", { href: "https://enduringword.com", target: "_blank", rel: "noopener" }, "enduringword.com")),
      sec("Cross-References",
        h("p.small", "Cross-reference data from OpenBible.info, licensed under Creative Commons Attribution (CC BY)."),
        h("a.link-accent", { href: "https://www.openbible.info/labs/cross-references/", target: "_blank", rel: "noopener" }, "openbible.info")),
      sec("Reading Plans",
        h("p.small", "The Bible Recap reading plan © The Bible Recap (thebiblerecap.com). NT260 Foundations New Testament reading plan. Included for personal use.")),
      sec("Book Background", h("p.small", "Book background notes were written for this app as a short orientation to each book.")),
      sec("Your Data",
        h("p.small.muted", "Your streak, highlights and plan progress are saved on this phone only."),
        h("button.btn.wide.ghost", { onclick: async () => { await API.clearCache(); toast("Downloaded chapters cleared"); } }, "Clear Downloaded Chapters"),
        h("button.link-danger", { onclick: () => confirmBox("Reset your streak, chapters read, badges and highlights?", "Reset Everything", () => { S.resetAll(); toast("Progress reset"); }) }, "Reset all progress"))),
  });
}

// =====================================================================
// Home tab
// =====================================================================
const VOTD = [
  "JHN.3.16", "ROM.8.28", "PHP.4.13", "JER.29.11", "PSA.23.1-3", "PRO.3.5-6", "ISA.40.31", "MAT.11.28-29", "ROM.12.2", "JOS.1.9",
  "PSA.46.10", "2CO.5.17", "GAL.2.20", "EPH.2.8-9", "HEB.11.1", "PHP.4.6-7", "MAT.6.33", "1PE.5.7", "PSA.119.105", "ISA.41.10",
  "ROM.5.8", "1JN.1.9", "MIC.6.8", "LAM.3.22-23", "PSA.37.4", "MAT.5.16", "JHN.14.6", "ROM.10.9", "2TI.1.7", "PSA.27.1",
  "PRO.16.3", "COL.3.23", "HEB.12.1-2", "JAS.1.5", "PSA.34.8", "ISA.26.3", "JHN.15.5", "1CO.13.4-7", "GAL.5.22-23", "PSA.139.14",
  "ROM.15.13", "PHP.1.6", "MAT.28.19-20", "EPH.3.20-21", "PSA.16.11", "ZEP.3.17", "JHN.16.33", "2CO.12.9", "PSA.51.10", "DEU.31.6",
  "NUM.6.24-26", "PSA.121.1-2", "ISA.53.5", "JHN.1.1", "JHN.8.12", "JHN.11.25", "ROM.6.23", "ROM.8.1", "ROM.8.38-39", "1TH.5.16-18",
  "HEB.4.12", "HEB.13.8", "JAS.1.22", "1JN.4.19", "REV.21.4", "PSA.103.12", "PSA.145.18", "PRO.4.23", "ECC.3.1", "ISA.55.8-9",
  "MAT.6.34", "MAT.7.7", "LUK.1.37", "JHN.13.34", "ACT.1.8", "ROM.12.12", "1CO.10.13", "2CO.4.16-17", "EPH.4.32", "EPH.6.10",
  "PHP.4.8", "COL.3.2", "1TI.4.12", "TIT.3.5", "1PE.2.9", "2PE.3.9", "PSA.19.14", "PSA.90.12", "HAB.3.19", "PSA.62.1-2",
  "ISA.43.2", "JHN.10.10", "ROM.12.10", "GAL.6.9", "PSA.73.26", "PRO.18.10", "MAT.5.8", "JHN.14.27", "1JN.3.1", "PSA.118.24",
];
function todaysVerseRef() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const doy = Math.floor((now - start) / 86400000);
  return parseCrossRef(VOTD[(doy + now.getFullYear()) % VOTD.length]);
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? "Good evening" : hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
}

export function renderHome(root) {
  const keepScroll = root.scrollTop;
  root.textContent = "";
  const dateText = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  // Header
  root.append(h("div.home-head",
    h("div.grow", h("div.muted.small", dateText), h("h1.home-title", greeting())),
    h("div.pill-btn.streak.home-streak", h("span", { class: S.metGoalToday() ? "lit" : "" }, "🔥"), h("span", String(S.currentStreak())))));

  // Verse of the day
  root.append(votdWidget());

  // Time & days in the Word
  root.append(h("div.widget-row",
    h("div.widget.stat-widget",
      h("div.widget-label", icon("sun"), " Days in the Word"),
      h("div.widget-big", String(S.daysInWord())),
      h("div.muted.tiny", S.currentStreak() ? `${S.currentStreak()}-day streak going` : "Read today to start a streak")),
    h("div.widget.stat-widget",
      h("div.widget-label", icon("clock"), " Time in the Word"),
      h("div.widget-big", S.formatDuration(S.totalSeconds())),
      h("div.muted.tiny", `${S.formatDuration(S.secondsToday())} today`))));

  // Continue reading
  const p = S.reading.position;
  const posLabel = p.v > 0 ? `${refTitle({ b: p.b, c: p.c })}:${p.v}` : refTitle({ b: p.b, c: p.c });
  root.append(h("button.widget.continue", { onclick: () => Feed.jump({ b: p.b, c: p.c }, p.v) },
    h("div.grow",
      h("div.widget-label", icon("book"), " Read Through"),
      h("div.widget-mid", `Pick up at ${posLabel}`),
      h("div.muted.tiny", `${S.chaptersReadIn(book(p.b))} of ${book(p.b).chapters} chapters of ${book(p.b).name} read`)),
    h("span.go", icon("arrowRight"))));

  // Plans
  const started = S.allPlans().filter(S.isStarted)
    .sort((a, b) => (b.id === S.planState.activePlanID) - (a.id === S.planState.activePlanID));
  root.append(h("div.row.home-section", h("h2.grow", "Your Plans"),
    h("button.link-accent.small", { onclick: () => document.querySelector('#tabbar [data-tab="plans"]').click() }, "See all")));
  if (!started.length) {
    root.append(h("button.widget.continue", { onclick: () => document.querySelector('#tabbar [data-tab="plans"]').click() },
      h("div.grow", h("div.widget-mid", "Start a reading plan"),
        h("div.muted.tiny", "The Bible Recap, NT260, or build your own")),
      h("span.go", icon("arrowRight"))));
  }
  started.forEach(plan => root.append(planWidget(plan)));

  // Progress
  const pct = (S.chaptersReadCount() / TOTAL_CHAPTERS) * 100;
  const goal = CFG.dailyVerseGoal, today = S.versesToday();
  const lastBadge = S.ALL_BADGES.filter(S.isEarned).sort((a, b) => S.reading.earnedBadges[b.id] - S.reading.earnedBadges[a.id])[0];
  root.append(h("div.row.home-section", h("h2.grow", "Progress"),
    h("button.link-accent.small", { onclick: () => document.querySelector('#tabbar [data-tab="progress"]').click() }, "Details")));
  root.append(h("div.widget.progress-widget",
    h("div.row",
      ring(S.chaptersReadCount() / TOTAL_CHAPTERS, 64, 6),
      h("div.grow",
        h("div.widget-mid", `${pct > 0 && pct < 1 ? "<1" : Math.floor(pct)}% of the Bible`),
        h("div.muted.tiny", `${S.chaptersReadCount()} of ${TOTAL_CHAPTERS} chapters · ${S.booksCompleted()} books finished`))),
    h("div.goal",
      h("div.row", h("div.grow.small", S.metGoalToday() ? "Today's goal met ✓" : `Today: ${today} of ${goal} verses`),
        h("span.muted.tiny", `Best streak ${S.bestStreak()}`)),
      h("div.bar", h("div", { style: { width: `${Math.min(1, today / goal) * 100}%` } }))),
    lastBadge && h("div.latest-badge", h("span.badge-emoji", lastBadge.icon),
      h("div", h("div.muted.tiny", "Latest badge"), h("div.small", h("b", lastBadge.title))))));

  // Most recent highlight
  const recent = [...S.reading.highlights].sort((a, b) => b.createdAt - a.createdAt)[0];
  if (recent) {
    root.append(h("div.row.home-section", h("h2.grow", "Recent Highlight")));
    root.append(h("button.widget.highlight-widget", { onclick: () => copyToClipboard(S.highlightCopy(recent), `Copied ${recent.reference}`) },
      h("p.serif", h("mark", recent.text.replace(/\n/g, " "))),
      h("div.row", h("div.grow.accent.small", recent.reference), h("span.muted.tiny", "Tap to copy"))));
  }
  root.append(h("div.gap"));
  root.scrollTop = keepScroll;
}

let votdCache = null;
function votdWidget() {
  const x = todaysVerseRef();
  const textEl = h("p.votd-text", h("span.spinner.small"));
  const verses = [];
  const show = vs => {
    verses.splice(0, verses.length, ...vs);
    textEl.textContent = vs.map(v => v.text.replace(/\n/g, " ")).join(" ");
    hl.classList.toggle("on", vs.length && vs.every(v => S.isHighlighted(v.id)));
  };
  const hl = h("button.mini-btn", { onclick: () => {
    if (!verses.length) return;
    const allOn = verses.every(v => S.isHighlighted(v.id));
    verses.forEach(v => { if (S.isHighlighted(v.id) === allOn) S.toggleHighlight(v); });
    Feed.refreshHighlights();
    toast(allOn ? "Highlight removed" : `Highlighted ${x.label}`);
  } }, icon("highlighter"), " Highlight");
  if (votdCache && votdCache.raw === x.raw) setTimeout(() => show(votdCache.vs));
  else API.passage(x.r, x.from, x.to).then(vs => { votdCache = { raw: x.raw, vs }; show(vs); })
    .catch(() => { textEl.textContent = "Connect to the internet to load today's verse."; });
  return h("div.widget.votd", { style: { background: bg(x.r.b) } },
    h("div.widget-label.gold", "VERSE OF THE DAY"),
    textEl,
    h("div.votd-ref", `${x.label} `, h("span.pill", CFG.translation)),
    h("div.row.votd-actions",
      h("button.mini-btn", { onclick: () => verses.length && copyToClipboard(`“${verses.map(v => v.text.replace(/\n/g, " ")).join(" ")}”\n${x.label} ${CFG.translation}`, `Copied ${x.label}`) }, icon("copy"), " Copy"),
      hl,
      h("button.mini-btn", { onclick: () => Feed.jump(x.r, x.from) }, icon("book"), " Read")));
}

function planWidget(plan) {
  const today = S.currentDay(plan);
  const done = S.completedCount(plan);
  const active = plan.id === S.planState.activePlanID;
  const body = h("div.grow",
    h("div.widget-label", plan.title, active && h("span.badge-pill", "ACTIVE")),
    today ? h("div.widget-mid", `Day ${today.day}: ${S.dayTitle(today)}`) : h("div.widget-mid", "Plan complete 🎉"),
    h("div.muted.tiny", `${S.statusLine(plan)} · ${done}/${plan.days.length} days`));
  return h("div.widget.plan-widget",
    h("div.row", ring(done / plan.days.length, 52, 5), body),
    today && h("button.btn.wide.slim", { onclick: () => Feed.startPlanDay(plan, today) },
      S.dayRefs(today).some(r => S.isPlanChapterDone(plan.id, today.day, r)) ? "Continue" : "Read Today's Plan"));
}

// =====================================================================
// Journal: note editor and Journal tab
// =====================================================================
export function openNoteEditor(v, onDone) {
  const existing = S.getNote(v.id);
  const area = h("textarea.note-input", { placeholder: "What stands out to you? What is God saying here?", rows: 7 });
  area.value = existing?.note || "";
  const finish = () => { onDone && onDone(); Feed.refreshNotes?.(); };
  const sheet = openSheet({
    title: `Note on ${verseRef(v)}`,
    full: true,
    left: existing ? h("button.sheet-link.danger", { onclick: () => { S.deleteNote(v.id); sheet.close(); toast("Note deleted"); } }, "Delete") : null,
    onClose: finish,
    body: h("div.note-editor",
      h("div.note-verse", h("p.serif", `\u201C${v.text.replace(/\n/g, " ")}\u201D`), h("div.accent.small", `${verseRef(v)} ${CFG.translation}`)),
      area,
      h("button.btn.wide", { onclick: () => { S.saveNote(v, area.value); sheet.close(); toast(area.value.trim() ? "Note saved" : "Note removed"); } }, "Save Note"),
      h("p.muted.tiny.center", "At the end of the chapter, tap Copy Journal to paste every note into Notion as bullets.")),
  });
  setTimeout(() => { area.focus(); area.setSelectionRange(area.value.length, area.value.length); }, 320);
}

let journalSeg = localStorage.getItem("selah.journalSeg") || "notes";
export function renderJournal(root) {
  const keep = root.scrollTop;
  root.textContent = "";
  root.append(h("h1.page-title", "Journal"),
    h("div.seg-page", segmented([["notes", "Notes"], ["highlights", "Highlights"]], journalSeg, k => {
      journalSeg = k; localStorage.setItem("selah.journalSeg", k); renderJournal(root);
    })));
  const body = h("div");
  root.append(body);
  if (journalSeg === "highlights") renderHighlights(body, true);
  else renderNotes(body);
  root.scrollTop = keep;
}

function renderNotes(root) {
  const chapters = S.chaptersWithNotes();
  if (!chapters.length) {
    root.append(h("div.empty", h("div.empty-icon", "📝"), h("h3", "No Notes Yet"),
      h("p.muted", "While you read, tap Note on any verse to write what stands out. At the end of the chapter, Copy Journal puts them all on your clipboard as bullets, ready for Notion.")));
    return;
  }
  root.append(h("p.muted.small.center", "Tap a note to edit it · Copy a chapter to paste into Notion"));
  for (const r of chapters) {
    const notes = S.notesForChapter(r);
    root.append(h("div.journal-group",
      h("div.row.journal-head",
        h("div.grow", h("div.journal-title", refTitle(r)), h("div.muted.tiny", `${notes.length} note${notes.length === 1 ? "" : "s"}`)),
        h("button.mini-btn.gold-btn", { onclick: () => copyJournal(notes, `Copied your ${refTitle(r)} journal`) }, icon("copy"), " Copy")),
      ...notes.map(x => h("button.journal-entry", { onclick: () => openNoteEditor({ id: x.id, b: x.b, c: x.c, n: x.n, text: x.verseText }, () => renderJournal(document.getElementById("view-highlights"))) },
        h("p.serif.small-serif", `\u201C${x.verseText.replace(/\n/g, " ")}\u201D`),
        h("div.accent.tiny", `${verseRef(x)} ${CFG.translation}`),
        h("div.journal-note", icon("pencil"), h("span", x.note))))));
  }
}
