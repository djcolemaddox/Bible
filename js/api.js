// Loads Scripture from API.Bible, with a memory + on-device cache (refreshed every 14 days).
import { CFG, refId, sameRef } from "./data.js";

const BIBLE_KEY = "selah.bibleID";
const CACHE_NAME = "selah-chapters-v1";
const MAX_AGE = CFG.cacheDays * 24 * 3600 * 1000;

const memory = new Map();
const inflight = new Map();
let triedDiscovery = false;
export let lastCopyright = "";

const bibleID = () => localStorage.getItem(BIBLE_KEY) || CFG.bibleID;

export class ApiError extends Error {
  constructor(kind, status) {
    const messages = {
      badKey: "API.Bible didn't accept the API key. Check the key in config.js.",
      notInPlan: "The CSB isn't enabled for your API.Bible app yet. On api.bible, open your app and add the CSB as one of your Bibles.",
      notFound: "That chapter couldn't be found.",
      server: `API.Bible had a problem (error ${status}). Try again in a moment.`,
      empty: "The chapter came back empty.",
      offline: "You're offline. Connect to the internet to load this chapter.",
    };
    super(messages[kind] || "Something went wrong.");
    this.kind = kind;
  }
  get isAccess() { return this.kind === "notInPlan" || this.kind === "notFound"; }
}

async function request(path, params) {
  const url = new URL(CFG.baseURL + path);
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, { headers: { "api-key": CFG.apiKey } });
  } catch {
    throw new ApiError("offline");
  }
  if (res.status === 401) throw new ApiError("badKey");
  if (res.status === 403) throw new ApiError("notInPlan");
  if (res.status === 404) throw new ApiError("notFound");
  if (!res.ok) throw new ApiError("server", res.status);
  try { return await res.json(); } catch { throw new ApiError("empty"); }
}

// ---------- FUMS (required by API.Bible for web apps) ----------
const reported = new Set();
export function trackView(token) {
  if (!token || reported.has(token)) return;
  reported.add(token);
  try { window.fums("trackView", token); } catch { /* tracker not available */ }
}

// ---------- Chapter cache ----------
const cacheKey = r => `https://selah.cache/${bibleID()}/${refId(r)}`;

async function readDisk(r) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(cacheKey(r));
    return hit ? await hit.json() : null;
  } catch { return null; }
}
async function writeDisk(c) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(cacheKey(c.ref), new Response(JSON.stringify(c), { headers: { "Content-Type": "application/json" } }));
  } catch { /* storage full or unavailable */ }
}
export async function clearCache() {
  memory.clear();
  try { await caches.delete(CACHE_NAME); } catch { /* ignore */ }
}

const fresh = c => c && Date.now() - c.fetchedAt < MAX_AGE;

/** Returns { ref, verses, copyright, fumsToken, fetchedAt } */
export async function chapter(r) {
  const id = refId(r);
  const mem = memory.get(id);
  if (fresh(mem)) return mem;
  const disk = await readDisk(r);
  if (fresh(disk)) { memory.set(id, disk); remember(disk); return disk; }
  if (inflight.has(id)) return inflight.get(id);

  const p = (async () => {
    try {
      const c = await fetchWithFallback(r);
      memory.set(id, c);
      remember(c);
      writeDisk(c);
      return c;
    } catch (e) {
      if (disk) { memory.set(id, disk); return disk; }   // stale copy beats nothing
      throw e;
    } finally {
      inflight.delete(id);
    }
  })();
  inflight.set(id, p);
  return p;
}

export const prefetch = r => chapter(r).catch(() => null);

function remember(c) { if (c.copyright) lastCopyright = c.copyright; }

async function fetchWithFallback(r) {
  try {
    return await fetchChapter(r, bibleID());
  } catch (e) {
    if (!(e instanceof ApiError) || !e.isAccess || triedDiscovery) throw e;
    triedDiscovery = true;
    const found = await discoverBibleID().catch(() => null);
    if (!found || found === bibleID()) throw e;
    localStorage.setItem(BIBLE_KEY, found);
    return fetchChapter(r, found);
  }
}

async function fetchChapter(r, id) {
  const path = `/bibles/${id}/chapters/${refId(r)}`;
  const json = await request(path, {
    "content-type": "json", "include-notes": "false", "include-titles": "true",
    "include-chapter-numbers": "false", "include-verse-numbers": "true", "include-verse-spans": "false",
  });
  const data = json.data || {};
  let fumsToken = json.meta?.fumsToken || null;
  let verses = Array.isArray(data.content) ? parseChapter(data.content, r) : [];
  if (!verses.length) {
    const tj = await request(path, {
      "content-type": "text", "include-notes": "false", "include-titles": "false",
      "include-chapter-numbers": "false", "include-verse-numbers": "true",
    });
    if (typeof tj.data?.content === "string") verses = parseText(tj.data.content, r);
    fumsToken = tj.meta?.fumsToken || fumsToken;
  }
  if (!verses.length) throw new ApiError("empty");
  return { ref: r, verses, copyright: stripTags(data.copyright || ""), fumsToken, fetchedAt: Date.now() };
}

async function discoverBibleID(abbr = CFG.translation) {
  const json = await request("/bibles", { language: "eng" });
  const target = abbr.toUpperCase();
  const match = (json.data || []).find(b =>
    (b.abbreviation || "").toUpperCase() === target || (b.abbreviationLocal || "").toUpperCase() === target);
  return match?.id || null;
}

// ---------- KJV (only used to find a verse inside Guzik's commentary) ----------
const KJV_KEY = "selah.bibleID.KJV";
const KJV_DEFAULT = "de4e12af7f28f599-02";
const kjvMem = new Map();
let kjvDiscovery = false;

/** KJV text of a verse, if already loaded (no network). */
export const kjvVerseNow = v => kjvMem.get(refId(v))?.verses.find(x => x.n === v.n)?.text || null;

export async function kjvVerse(v) {
  const id = refId(v);
  if (!kjvMem.has(id)) {
    const key = `https://selah.cache/kjv/${id}`;
    let c = null;
    try { const hit = await (await caches.open(CACHE_NAME)).match(key); if (hit) c = await hit.json(); } catch { /* ignore */ }
    if (!fresh(c)) {
      const bid = localStorage.getItem(KJV_KEY) || KJV_DEFAULT;
      try {
        c = await fetchChapter({ b: v.b, c: v.c }, bid);
      } catch (e) {
        if (!(e instanceof ApiError) || !e.isAccess || kjvDiscovery) throw e;
        kjvDiscovery = true;
        const found = await discoverBibleID("KJV").catch(() => null);
        if (!found) throw e;
        localStorage.setItem(KJV_KEY, found);
        c = await fetchChapter({ b: v.b, c: v.c }, found);
      }
      trackView(c.fumsToken);
      try { await (await caches.open(CACHE_NAME)).put(key, new Response(JSON.stringify(c))); } catch { /* ignore */ }
    }
    kjvMem.set(id, c);
  }
  return kjvVerseNow(v);
}

/** Full-text search in the CSB. */
export async function search(query) {
  const json = await request(`/bibles/${bibleID()}/search`, { query, limit: "40" });
  trackView(json.meta?.fumsToken);
  return (json.data?.verses || []).map(v => {
    const [b, c, n] = String(v.id).split(".");
    return { id: `${b}.${+c}.${parseInt(n, 10)}`, b, c: +c, n: parseInt(n, 10), text: stripTags(v.text || ""), heading: null };
  }).filter(v => v.b && v.c && v.n);
}

/** Verses from a cached/fetched chapter, between two verse numbers. */
export async function passage(r, from, to) {
  const c = await chapter(r);
  trackView(c.fumsToken);
  return c.verses.filter(v => v.n >= from && v.n <= to);
}

// ---------- Parsing ----------
const HEADING = new Set(["s", "s1", "s2", "s3", "s4", "ms", "ms1", "ms2", "ms3", "d", "qa", "sp"]);
const SKIP = new Set(["r", "mr", "sr", "cl", "cp", "rem", "h", "toc1", "toc2", "toc3", "mt", "mt1", "mt2", "mt3"]);

export function parseChapter(content, r) {
  const order = [], texts = {}, headings = {}, lastPara = {};
  let pending = [];
  content.forEach((para, pi) => {
    if (!para || typeof para !== "object") return;
    const style = para.attrs?.style || "";
    if (SKIP.has(style)) return;
    if (HEADING.has(style)) {
      const t = collect(para).trim();
      if (t) pending.push(t);
      return;
    }
    const poetry = style.startsWith("q");
    walk(para, (vid, text) => {
      if (texts[vid] === undefined) {
        order.push(vid); texts[vid] = "";
        if (pending.length) { headings[vid] = pending.join(" · "); pending = []; }
      } else if (lastPara[vid] !== pi && texts[vid]) {
        texts[vid] += poetry ? "\n" : " ";
      }
      lastPara[vid] = pi;
      texts[vid] += text;
    });
  });
  const seen = new Set();
  return order.map((vid, i) => {
    const parts = vid.split(".");
    const n = parseInt(parts[2], 10) || i + 1;
    return { id: `${refId(r)}.${n}`, b: r.b, c: r.c, n, text: clean(texts[vid]), heading: headings[vid] || null };
  }).filter(v => v.text && !seen.has(v.id) && seen.add(v.id));
}

export function parseText(s, r) {
  const re = /\[(\d+)\]/g;
  const marks = [...s.matchAll(re)];
  const seen = new Set();
  return marks.map((m, i) => {
    const n = +m[1];
    const end = i + 1 < marks.length ? marks[i + 1].index : s.length;
    return { id: `${refId(r)}.${n}`, b: r.b, c: r.c, n, text: clean(s.slice(m.index + m[0].length, end)), heading: null };
  }).filter(v => v.text && !seen.has(v.id) && seen.add(v.id));
}

function walk(node, visit) {
  if (Array.isArray(node)) { node.forEach(n => walk(n, visit)); return; }
  if (!node || typeof node !== "object") return;
  const style = node.attrs?.style || "";
  if (["note", "verse", "chapter"].includes(node.name) || ["v", "f", "x"].includes(style)) return;
  if (node.type === "text") {
    if (typeof node.text === "string" && node.attrs?.verseId) visit(node.attrs.verseId, node.text);
    return;
  }
  if (node.items) walk(node.items, visit);
}

function collect(node) {
  if (Array.isArray(node)) return node.map(collect).join("");
  if (!node || typeof node !== "object" || node.name === "note") return "";
  if (node.type === "text") return node.text || "";
  return node.items ? collect(node.items) : "";
}

const clean = s => (s || "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
export const stripTags = s => String(s).replace(/<[^>]+>/g, "").trim();
export { sameRef };
