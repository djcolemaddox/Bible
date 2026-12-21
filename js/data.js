// Books of the Bible, chapter references, and small helpers.

export const CFG = window.SELAH_CONFIG;

const RAW = [
  ["GEN","Genesis","Gen",50],["EXO","Exodus","Exod",40],["LEV","Leviticus","Lev",27],["NUM","Numbers","Num",36],
  ["DEU","Deuteronomy","Deut",34],["JOS","Joshua","Josh",24],["JDG","Judges","Judg",21],["RUT","Ruth","Ruth",4],
  ["1SA","1 Samuel","1 Sam",31],["2SA","2 Samuel","2 Sam",24],["1KI","1 Kings","1 Kgs",22],["2KI","2 Kings","2 Kgs",25],
  ["1CH","1 Chronicles","1 Chr",29],["2CH","2 Chronicles","2 Chr",36],["EZR","Ezra","Ezra",10],["NEH","Nehemiah","Neh",13],
  ["EST","Esther","Esth",10],["JOB","Job","Job",42],["PSA","Psalms","Ps",150],["PRO","Proverbs","Prov",31],
  ["ECC","Ecclesiastes","Eccl",12],["SNG","Song of Songs","Song",8],["ISA","Isaiah","Isa",66],["JER","Jeremiah","Jer",52],
  ["LAM","Lamentations","Lam",5],["EZK","Ezekiel","Ezek",48],["DAN","Daniel","Dan",12],["HOS","Hosea","Hos",14],
  ["JOL","Joel","Joel",3],["AMO","Amos","Amos",9],["OBA","Obadiah","Obad",1],["JON","Jonah","Jonah",4],
  ["MIC","Micah","Mic",7],["NAM","Nahum","Nah",3],["HAB","Habakkuk","Hab",3],["ZEP","Zephaniah","Zeph",3],
  ["HAG","Haggai","Hag",2],["ZEC","Zechariah","Zech",14],["MAL","Malachi","Mal",4],["MAT","Matthew","Matt",28],
  ["MRK","Mark","Mark",16],["LUK","Luke","Luke",24],["JHN","John","John",21],["ACT","Acts","Acts",28],
  ["ROM","Romans","Rom",16],["1CO","1 Corinthians","1 Cor",16],["2CO","2 Corinthians","2 Cor",13],["GAL","Galatians","Gal",6],
  ["EPH","Ephesians","Eph",6],["PHP","Philippians","Phil",4],["COL","Colossians","Col",4],["1TH","1 Thessalonians","1 Thess",5],
  ["2TH","2 Thessalonians","2 Thess",3],["1TI","1 Timothy","1 Tim",6],["2TI","2 Timothy","2 Tim",4],["TIT","Titus","Titus",3],
  ["PHM","Philemon","Phlm",1],["HEB","Hebrews","Heb",13],["JAS","James","Jas",5],["1PE","1 Peter","1 Pet",5],
  ["2PE","2 Peter","2 Pet",3],["1JN","1 John","1 John",5],["2JN","2 John","2 John",1],["3JN","3 John","3 John",1],
  ["JUD","Jude","Jude",1],["REV","Revelation","Rev",22],
];

export const BOOKS = RAW.map(([id, name, abbr, chapters], index) => ({ id, name, abbr, chapters, index }));
const BY_ID = Object.fromEntries(BOOKS.map(b => [b.id, b]));
export const TOTAL_CHAPTERS = BOOKS.reduce((n, b) => n + b.chapters, 0);

export const book = id => BY_ID[id] || BOOKS[0];
export const isBook = id => !!BY_ID[id];
export const refName = b => (b.id === "PSA" ? "Psalm" : b.name);

// A chapter reference is { b: "JHN", c: 3 }.
export const ref = (b, c) => ({ b, c });
export const refId = r => `${r.b}.${r.c}`;
export const refTitle = r => `${refName(book(r.b))} ${r.c}`;
export const sameRef = (a, b) => a && b && a.b === b.b && a.c === b.c;
export function parseRefId(id) {
  const [b, c] = String(id).split(".");
  return isBook(b) && +c ? ref(b, +c) : null;
}
export function nextRef(r) {
  const bk = book(r.b);
  if (r.c < bk.chapters) return ref(r.b, r.c + 1);
  return ref(BOOKS[(bk.index + 1) % BOOKS.length].id, 1);
}
export function prevRef(r) {
  if (r.c > 1) return ref(r.b, r.c - 1);
  const pb = BOOKS[(book(r.b).index - 1 + BOOKS.length) % BOOKS.length];
  return ref(pb.id, pb.chapters);
}
export function guzikURL(r) {
  const bk = book(r.b);
  const slug = bk.id === "PSA" ? "psalm" : bk.id === "SNG" ? "song-of-solomon" : bk.name.toLowerCase().replace(/ /g, "-");
  return `https://enduringword.com/bible-commentary/${slug}-${r.c}/`;
}

// Verses: { id: "JHN.3.16", b, c, n, text, heading }
export const verseRef = v => `${refName(book(v.b))} ${v.c}:${v.n}`;
export const copyText = v => `“${v.text}”\n${verseRef(v)} ${CFG.translation}`;

/** "Genesis 1–3", "Psalms 7, 27, 31", "2 Samuel 5 · 1 Chronicles 11–12" */
export function describe(refs) {
  const groups = [];
  for (const r of refs) {
    const last = groups[groups.length - 1];
    if (last && last.b === r.b) last.cs.push(r.c); else groups.push({ b: r.b, cs: [r.c] });
  }
  return groups.map(({ b, cs }) => {
    const bk = book(b);
    if (bk.chapters === 1) return bk.name;
    const runs = [];
    let start = cs[0], prev = cs[0];
    for (const c of [...cs.slice(1), null]) {
      if (c === prev + 1) { prev = c; continue; }
      runs.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = c; prev = c;
    }
    return `${cs.length === 1 ? refName(bk) : bk.name} ${runs.join(", ")}`;
  }).join(" · ");
}

/** Recognizes "John 3:16", "1 cor 13", "ps 23", "Gen 1". Returns { r, verse } or null. */
export function parseReference(text) {
  const q = text.trim().toLowerCase();
  const m = q.match(/^([1-3]?\s*[a-z][a-z .]*?)\s*(\d+)(?:\s*:\s*(\d+))?$/);
  if (!m) return null;
  const name = m[1].replace(/[ .]/g, "");
  const ch = +m[2], verse = m[3] ? +m[3] : 0;
  if (!name) return null;
  const norm = s => s.toLowerCase().replace(/ /g, "");
  const bk = BOOKS.find(b => [norm(b.name), norm(b.abbr), norm(refName(b)), b.id.toLowerCase()].includes(name))
    || BOOKS.find(b => norm(b.name).startsWith(name) || norm(refName(b)).startsWith(name));
  if (!bk || ch < 1 || ch > bk.chapters) return null;
  return { r: ref(bk.id, ch), verse };
}

// Bundled JSON data
export const DATA = { context: {}, plans: [], xrefs: null };

export async function loadData() {
  const [ctx, plans] = await Promise.all([
    fetch("data/BookContext.json").then(r => r.json()).catch(() => []),
    fetch("data/ReadingPlans.json").then(r => r.json()).catch(() => []),
  ]);
  DATA.context = Object.fromEntries(ctx.map(c => [c.id, c]));
  DATA.plans = plans;
}

let xrefPromise = null;
export function loadCrossRefs() {
  if (!xrefPromise) {
    xrefPromise = fetch("data/CrossReferences.json").then(r => r.json()).then(d => (DATA.xrefs = d)).catch(() => ({}));
  }
  return xrefPromise;
}

/** "ROM.5.8" / "1JN.4.9-10" → { r, from, to, label } */
export function parseCrossRef(raw) {
  const [b, c, vs] = raw.split(".");
  if (!isBook(b) || !vs) return null;
  const [from, to] = vs.split("-").map(Number);
  const r = ref(b, +c);
  const end = to && to > from ? to : from;
  return { raw, r, from, to: end, label: `${refName(book(b))} ${c}:${from}${end > from ? "–" + end : ""}` };
}

/** Background color for each section of the Bible: all deep navy, with a slight shift in tone per section. */
export function themeColors(bookID) {
  const i = book(bookID).index;
  if (i <= 4) return ["#142a57", "#060f22"];     // Law
  if (i <= 16) return ["#0f2f52", "#05101f"];    // History
  if (i <= 21) return ["#1b2c55", "#08112a"];    // Wisdom
  if (i <= 26) return ["#1d2550", "#070d24"];    // Major prophets
  if (i <= 38) return ["#1a2a4f", "#081024"];    // Minor prophets
  if (i <= 42) return ["#16336a", "#061229"];    // Gospels
  if (i === 43) return ["#123460", "#061428"];   // Acts
  if (i <= 56) return ["#142c5c", "#060f24"];    // Paul
  if (i <= 64) return ["#1a2858", "#070e26"];    // General letters
  return ["#1f2a5e", "#080c28"];                 // Revelation
}
export const bg = id => { const [a, b] = themeColors(id); return `radial-gradient(circle at 10% 0%, rgba(242,181,68,.10), transparent 45%), radial-gradient(circle at 100% 100%, rgba(90,140,255,.10), transparent 50%), linear-gradient(160deg, ${a}, ${b})`; };

export const dayKey = (d = new Date()) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
};
export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const isWeekend = d => d.getDay() === 0 || d.getDay() === 6;

// ---------- Guzik deep links ----------
// Guzik's pages have no verse anchors, but they quote each verse (NKJV) in bold.
// Safari can jump to a phrase on a page (#:~:text=...), so we pick a few distinctive
// phrases from the KJV wording of the verse (very close to the NKJV) and let Safari
// scroll to whichever it finds. If none match, the page simply opens at the top.
const ARCHAIC = /^(thee|thou|thy|thine|ye|hath|doth|saith|art|shalt|wilt|hast|dost|unto|wherefore|lo|behold|verily|spake|begat|wist|wot|hither|thither|whither|yea|nay)$/i;
const OLD_ENDING = /[a-z]{2,}(eth|est)$/i;

export function guzikPhrases(kjvText) {
  const clauses = String(kjvText).replace(/[\u2018\u2019\u201C\u201D"\[\]]/g, "")
    .split(/[,.;:!?()\u2014]+/).map(c => c.trim().split(/\s+/).filter(Boolean)).filter(c => c.length >= 3);
  const windows = [];
  clauses.forEach((words, ci) => {
    for (let size of [4, 3]) {
      for (let i = 0; i + size <= words.length; i++) {
        const w = words.slice(i, i + size);
        if (w.some(x => ARCHAIC.test(x) || OLD_ENDING.test(x))) continue;
        const score = w.reduce((s, x) => s + (x.length > 3 ? x.length : 0), 0) + (size === 4 ? 6 : 0);
        windows.push({ text: w.join(" "), score, pos: ci * 100 + i, ci, from: i, to: i + size - 1 });
      }
    }
  });
  windows.sort((a, b) => b.score - a.score || a.pos - b.pos);
  const picked = [];
  for (const w of windows) {
    // Spread the picks across the verse: no two phrases may share words.
    if (picked.some(p => p.ci === w.ci && w.from <= p.to && p.from <= w.to)) continue;
    picked.push(w);
    if (picked.length === 3) break;
  }
  return picked.map(p => p.text);
}

/** Phrases from both the CSB (v.text) and the KJV, alternating, then the "(n)" section heading as a last resort. */
export function guzikVerseURL(v, kjvText) {
  const enc = s => encodeURIComponent(s).replace(/-/g, "%2D");
  const csb = guzikPhrases(v.text || ""), kjv = guzikPhrases(kjvText || "");
  const phrases = [];
  for (let i = 0; i < 3; i++) {
    for (const p of [csb[i], kjv[i]]) {
      if (p && !phrases.some(q => q.toLowerCase() === p.toLowerCase())) phrases.push(p);
    }
  }
  const directives = [...phrases, `(${v.n})`].map(p => `text=${enc(p)}`);
  return `${guzikURL(v)}#:~:${directives.join("&")}`;
}
