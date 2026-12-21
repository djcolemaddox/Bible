// Journal: turns verse notes into bullets that paste cleanly into Notion (or any notes app).
import { CFG, book, refName } from "./data.js";
import { toast } from "./ui.js";

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ref = x => `${refName(book(x.b))} ${x.c}:${x.n} ${CFG.translation}`;
const oneLine = s => s.replace(/\s*\n\s*/g, " ").trim();

/**
 * • “verse text”
 *   Acts 14:7 CSB
 *     • your note
 */
export function journalText(notes) {
  return notes.map(x => {
    const paras = x.note.split(/\n\s*\n/).map(oneLine).filter(Boolean);
    return [`- \u201C${oneLine(x.verseText)}\u201D`, `  ${ref(x)}`, ...paras.map(p => `    - ${p}`)].join("\n");
  }).join("\n");
}

export function journalHTML(notes) {
  const items = notes.map(x => {
    const paras = x.note.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
      .map(p => `<li>${esc(p).replace(/\n/g, "<br>")}</li>`).join("");
    return `<li>\u201C${esc(oneLine(x.verseText))}\u201D<br>${esc(ref(x))}<ul>${paras}</ul></li>`;
  }).join("");
  return `<ul>${items}</ul>`;
}

/** Copies as rich text (bullets) with a plain-text fallback. */
export async function copyJournal(notes, label) {
  if (!notes.length) return;
  const text = journalText(notes), html = journalHTML(notes);
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
    } else {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
  }
  toast(label || `Copied ${notes.length} note${notes.length === 1 ? "" : "s"}`);
}
