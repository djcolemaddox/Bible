// Progress, highlights, streaks, badges and reading plans — saved on this device.
import { CFG, BOOKS, TOTAL_CHAPTERS, DATA, book, refId, verseRef, dayKey, startOfDay, addDays, isWeekend, parseRefId, describe } from "./data.js";

const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => fn());

function load(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || "{}") }; } catch { return { ...fallback }; }
}

// ======================= Reading =======================
const READ_KEY = "selah.state.v1";
const blankReading = () => ({
  position: { b: "GEN", c: 1, v: 0 },
  highlights: [],          // { id, b, c, n, reference, text, createdAt }
  chaptersRead: [],        // ["JHN.3"]
  dayVerseCounts: {},      // { "2026-12-09": 12 }
  earnedBadges: {},        // { "streak-3": timestamp }
  dayTime: {},             // seconds spent reading, per day: { "2026-12-09": 840 }
  notes: {},               // journal notes per verse: { "ACT.14.7": { id, b, c, n, verseText, note, updatedAt } }
});
export const reading = load(READ_KEY, blankReading());
let readSet = new Set(reading.chaptersRead);
const seenThisSession = new Set();
export const badgeQueue = [];

function saveReading() {
  reading.chaptersRead = [...readSet];
  localStorage.setItem(READ_KEY, JSON.stringify(reading));
  emit();
}

export function updatePosition(r, v) {
  const p = reading.position;
  if (p.b === r.b && p.c === r.c && p.v === v) return;
  reading.position = { b: r.b, c: r.c, v };
  localStorage.setItem(READ_KEY, JSON.stringify(reading));   // quiet save, no re-render
}

export function recordView(verse) {
  if (seenThisSession.has(verse.id)) return;
  seenThisSession.add(verse.id);
  const k = dayKey();
  reading.dayVerseCounts[k] = (reading.dayVerseCounts[k] || 0) + 1;
  checkBadges();
  saveReading();
}

export function markChapterRead(r) {
  if (readSet.has(refId(r))) return;
  readSet.add(refId(r));
  checkBadges();
  saveReading();
}

// ---------- Time in the Word ----------
/** Adds reading time (seconds) for today. Saved quietly, no re-render. */
export function addReadingTime(seconds) {
  const k = dayKey();
  reading.dayTime[k] = (reading.dayTime[k] || 0) + seconds;
  localStorage.setItem(READ_KEY, JSON.stringify(reading));
}
export const totalSeconds = () => Object.values(reading.dayTime).reduce((a, b) => a + b, 0);
export const secondsToday = () => reading.dayTime[dayKey()] || 0;
/** Distinct days you opened the Word and read at least one verse (or spent time reading). */
export function daysInWord() {
  const days = new Set(Object.keys(reading.dayVerseCounts).filter(k => reading.dayVerseCounts[k] > 0));
  Object.keys(reading.dayTime).forEach(k => { if (reading.dayTime[k] >= 30) days.add(k); });
  return days.size;
}
export function formatDuration(sec) {
  const m = Math.floor(sec / 60), hrs = Math.floor(m / 60), mins = m % 60;
  if (hrs) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export const isRead = r => readSet.has(refId(r));
export const chaptersReadCount = () => readSet.size;
export function chaptersReadIn(bk) {
  let n = 0;
  for (let c = 1; c <= bk.chapters; c++) if (readSet.has(`${bk.id}.${c}`)) n++;
  return n;
}
export const isBookComplete = bk => chaptersReadIn(bk) === bk.chapters;
export const booksCompleted = () => BOOKS.filter(isBookComplete).length;

export const versesToday = () => reading.dayVerseCounts[dayKey()] || 0;
export const metGoalToday = () => versesToday() >= CFG.dailyVerseGoal;
const goalDays = () => new Set(Object.entries(reading.dayVerseCounts).filter(([, n]) => n >= CFG.dailyVerseGoal).map(([k]) => k));

export function currentStreak() {
  const days = goalDays();
  let d = startOfDay();
  if (!days.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return n;
}
export function bestStreak() {
  const dates = [...goalDays()].sort().map(k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); });
  if (!dates.length) return 0;
  let best = 1, run = 1;
  for (let i = 1; i < dates.length; i++) {
    const gap = Math.round((dates[i] - dates[i - 1]) / 86400000);
    run = gap === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

export const isHighlighted = id => reading.highlights.some(h => h.id === id);
export function toggleHighlight(v) {
  const i = reading.highlights.findIndex(h => h.id === v.id);
  if (i >= 0) reading.highlights.splice(i, 1);
  else {
    reading.highlights.push({ id: v.id, b: v.b, c: v.c, n: v.n, reference: verseRef(v), text: v.text, createdAt: Date.now() });
    checkBadges();
  }
  saveReading();
  return i < 0;
}
export function removeHighlight(id) {
  reading.highlights = reading.highlights.filter(h => h.id !== id);
  saveReading();
}
// ---------- Journal notes ----------
export const getNote = id => reading.notes[id] || null;
export function saveNote(v, text) {
  const note = text.trim();
  if (!note) { delete reading.notes[v.id]; }
  else reading.notes[v.id] = { id: v.id, b: v.b, c: v.c, n: v.n, verseText: v.text, note, updatedAt: Date.now() };
  saveReading();
}
export function deleteNote(id) { delete reading.notes[id]; saveReading(); }
/** Notes for one chapter, in verse order. */
export const notesForChapter = r => Object.values(reading.notes)
  .filter(x => x.b === r.b && x.c === r.c).sort((a, b) => a.n - b.n);
/** Chapters that have notes, most recently written first. */
export function chaptersWithNotes() {
  const latest = {};
  for (const x of Object.values(reading.notes)) {
    const k = `${x.b}.${x.c}`;
    latest[k] = Math.max(latest[k] || 0, x.updatedAt);
  }
  return Object.entries(latest).sort((a, b) => b[1] - a[1]).map(([k]) => parseRefId(k)).filter(Boolean);
}
export const noteCount = () => Object.keys(reading.notes).length;

export const highlightCopy = h => `“${h.text}”\n${h.reference} ${CFG.translation}`;
export const canonicalOrder = h => book(h.b).index * 1e6 + h.c * 1e3 + h.n;

export function resetAll() {
  Object.assign(reading, blankReading());
  readSet = new Set();
  seenThisSession.clear();
  badgeQueue.length = 0;
  saveReading();
}

// ======================= Badges =======================
const range = (a, b) => BOOKS.slice(book(a).index, book(b).index + 1).map(x => x.id);
const mk = (id, title, detail, icon, kind, n) => ({ id, title, detail, icon, kind, n });

export const BADGES = {
  milestones: [
    ...[[3, "Kindling"], [7, "One Week"], [14, "Steady"], [30, "Faithful"], [60, "Rooted"], [100, "Centurion"], [365, "A Year in the Word"]]
      .map(([n, t]) => mk(`streak-${n}`, t, `${n}-day streak`, "🔥", "streak", n)),
    ...[[1, "First Steps", "Finish a chapter"], [10, "Ten Chapters", "Finish 10 chapters"], [50, "Fifty", "Finish 50 chapters"],
      [100, "One Hundred", "Finish 100 chapters"], [250, "Deep Roots", "Finish 250 chapters"], [500, "Halfway Home", "Finish 500 chapters"],
      [TOTAL_CHAPTERS, "Cover to Cover", "Read every chapter"]]
      .map(([n, t, d]) => mk(`chapters-${n}`, t, d, "📖", "chapters", n)),
    mk("highlights-1", "Treasure", "Highlight a verse", "🖍️", "highlights", 1),
    mk("highlights-25", "Collector", "Highlight 25 verses", "🖍️", "highlights", 25),
    mk("set-law", "The Law", "Genesis – Deuteronomy", "📜", "books", range("GEN", "DEU")),
    mk("set-history", "The History", "Joshua – Esther", "🏛️", "books", range("JOS", "EST")),
    mk("set-wisdom", "Wisdom & Poetry", "Job – Song of Songs", "🎵", "books", range("JOB", "SNG")),
    mk("set-major", "Major Prophets", "Isaiah – Daniel", "📣", "books", range("ISA", "DAN")),
    mk("set-minor", "The Twelve", "Hosea – Malachi", "👥", "books", range("HOS", "MAL")),
    mk("set-gospels", "The Gospels", "Matthew – John", "✝️", "books", range("MAT", "JHN")),
    mk("set-paul", "Paul's Letters", "Romans – Philemon", "✉️", "books", range("ROM", "PHM")),
    mk("set-general", "General Letters", "Hebrews – Jude", "📨", "books", range("HEB", "JUD")),
    mk("set-ot", "Old Testament", "All 39 books", "⭐", "books", range("GEN", "MAL")),
    mk("set-nt", "New Testament", "All 27 books", "⭐", "books", range("MAT", "REV")),
  ],
  books: BOOKS.map(b => mk(`book-${b.id}`, b.name, `Finish ${b.name}`, "✅", "books", [b.id])),
};
export const ALL_BADGES = [...BADGES.milestones, ...BADGES.books];

export function badgeProgress(badge) {
  switch (badge.kind) {
    case "streak": return Math.min(1, Math.max(bestStreak(), currentStreak()) / badge.n);
    case "chapters": return Math.min(1, chaptersReadCount() / badge.n);
    case "highlights": return Math.min(1, reading.highlights.length / badge.n);
    case "books": {
      const bks = badge.n.map(book);
      const total = bks.reduce((s, b) => s + b.chapters, 0);
      const done = bks.reduce((s, b) => s + chaptersReadIn(b), 0);
      return total ? done / total : 0;
    }
  }
  return 0;
}
export const isEarned = badge => !!reading.earnedBadges[badge.id];

function checkBadges() {
  for (const badge of ALL_BADGES) {
    if (!reading.earnedBadges[badge.id] && badgeProgress(badge) >= 1) {
      reading.earnedBadges[badge.id] = Date.now();
      badgeQueue.push(badge);
    }
  }
}

// ======================= Plans =======================
const PLAN_KEY = "selah.plans.v1";
export const planState = load(PLAN_KEY, { activePlanID: null, progress: {}, customPlans: [] });
function savePlans() { localStorage.setItem(PLAN_KEY, JSON.stringify(planState)); emit(); }

export const allPlans = () => [...DATA.plans, ...planState.customPlans];
export const getPlan = id => allPlans().find(p => p.id === id) || null;
export const activePlan = () => (planState.activePlanID ? getPlan(planState.activePlanID) : null);
export const isCustom = plan => plan.id.startsWith("custom-");
export const scheduleOf = plan => plan.schedule || (plan.id === "nt260" ? "weekdays" : "daily");
export const dayRefs = day => day.chapters.map(parseRefId).filter(Boolean);
export const dayTitle = day => describe(dayRefs(day));

const prog = plan => planState.progress[plan.id] || null;
const ensure = plan => (planState.progress[plan.id] ||= { startedAt: startOfDay().getTime(), doneChapters: [], doneDays: [], memorizedWeeks: [] });

export const isStarted = plan => !!prog(plan);
export function startPlan(plan) { ensure(plan); planState.activePlanID = plan.id; savePlans(); }
export function stopPlan(plan) {
  delete planState.progress[plan.id];
  if (planState.activePlanID === plan.id) planState.activePlanID = null;
  savePlans();
}
export function addCustomPlan(plan) { planState.customPlans.push(plan); startPlan(plan); }
export function deleteCustomPlan(plan) {
  planState.customPlans = planState.customPlans.filter(p => p.id !== plan.id);
  stopPlan(plan);
}

export const completedCount = plan => prog(plan)?.doneDays.length || 0;
export const isDayDone = (plan, day) => !!prog(plan)?.doneDays.includes(day.day);
export const isPlanChapterDone = (planID, dayN, r) => !!planState.progress[planID]?.doneChapters.includes(`${dayN}|${refId(r)}`);
export function currentDay(plan) {
  const done = new Set(prog(plan)?.doneDays || []);
  return plan.days.find(d => !done.has(d.day)) || null;
}

export function markPlanChapter(planID, dayN, r) {
  const plan = getPlan(planID);
  const p = planState.progress[planID];
  if (!plan || !p) return;
  const key = `${dayN}|${refId(r)}`;
  if (!p.doneChapters.includes(key)) p.doneChapters.push(key);
  const day = plan.days.find(d => d.day === dayN);
  if (day && dayRefs(day).every(x => p.doneChapters.includes(`${dayN}|${refId(x)}`)) && !p.doneDays.includes(dayN)) p.doneDays.push(dayN);
  savePlans();
}

export function setDayDone(plan, day, done) {
  const p = ensure(plan);
  const keys = dayRefs(day).map(r => `${day.day}|${refId(r)}`);
  if (done) {
    if (!p.doneDays.includes(day.day)) p.doneDays.push(day.day);
    keys.forEach(k => { if (!p.doneChapters.includes(k)) p.doneChapters.push(k); });
  } else {
    p.doneDays = p.doneDays.filter(d => d !== day.day);
    p.doneChapters = p.doneChapters.filter(k => !keys.includes(k));
  }
  savePlans();
}

/** "I'm already on day N": earlier days get checked off and the schedule lines up with today. */
export function setCurrentDay(plan, n) {
  const p = ensure(plan);
  const before = plan.days.filter(d => d.day < n);
  p.doneDays = before.map(d => d.day);
  p.doneChapters = before.flatMap(d => dayRefs(d).map(r => `${d.day}|${refId(r)}`));
  p.startedAt = startDateFor(n, scheduleOf(plan)).getTime();
  planState.activePlanID = plan.id;
  savePlans();
}

export function toggleMemorized(plan, week) {
  const p = ensure(plan);
  p.memorizedWeeks = p.memorizedWeeks.includes(week) ? p.memorizedWeeks.filter(w => w !== week) : [...p.memorizedWeeks, week];
  savePlans();
}
export const isMemorized = (plan, week) => !!prog(plan)?.memorizedWeeks.includes(week);

export function expectedDay(plan) {
  const p = prog(plan);
  if (!p) return 1;
  const start = startOfDay(new Date(p.startedAt)), today = startOfDay();
  let n;
  if (scheduleOf(plan) === "daily") n = Math.round((today - start) / 86400000) + 1;
  else { n = 0; for (let d = start; d <= today; d = addDays(d, 1)) if (!isWeekend(d)) n++; }
  return Math.min(Math.max(n, 1), plan.days.length);
}

export function statusLine(plan) {
  const cur = currentDay(plan);
  if (!cur) return "Plan complete!";
  const expected = expectedDay(plan), next = cur.day;
  if (next > expected) return next - 1 === expected ? "You're caught up for today ✓" : `${next - 1 - expected} days ahead ✓`;
  if (next === expected) return `Today: Day ${next}`;
  const behind = expected - next;
  return `${behind} day${behind === 1 ? "" : "s"} behind. You've got this.`;
}

function startDateFor(n, schedule) {
  const today = startOfDay();
  if (schedule === "daily") return addDays(today, -(n - 1));
  let d = today, count = isWeekend(d) ? 0 : 1;
  while (count < n) { d = addDays(d, -1); if (!isWeekend(d)) count++; }
  return d;
}

export function makeCustomPlan(title, bookIDs, perDay) {
  const chapters = BOOKS.filter(b => bookIDs.includes(b.id)).flatMap(b => Array.from({ length: b.chapters }, (_, i) => `${b.id}.${i + 1}`));
  const size = Math.max(1, perDay);
  const days = [];
  for (let i = 0; i < chapters.length; i += size) days.push({ day: days.length + 1, chapters: chapters.slice(i, i + size) });
  return {
    id: `custom-${Math.random().toString(36).slice(2, 10)}`,
    title: title.trim() || "My Plan",
    subtitle: `${days.length} days · ${size} chapter${size === 1 ? "" : "s"} a day`,
    credit: "Your custom plan",
    schedule: "daily",
    days,
  };
}
