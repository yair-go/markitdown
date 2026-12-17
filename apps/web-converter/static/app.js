const $ = s => document.querySelector(s);
const results = [];
const drop = $("#drop"), fileInput = $("#file"), status = $("#status");

// Theme switcher: auto (follow system) / light / dark, remembered per browser.
const themeButtons = document.querySelectorAll("[data-theme-choice]");
function setTheme(choice) {
  if (choice === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  themeButtons.forEach(b => b.setAttribute("aria-pressed", b.dataset.themeChoice === choice));
  try { choice === "auto" ? localStorage.removeItem("theme") : localStorage.setItem("theme", choice); } catch (e) {}
}
themeButtons.forEach(b => b.onclick = () => setTheme(b.dataset.themeChoice));
setTheme(document.documentElement.dataset.theme || "auto");

// Files come in as {file, handle}. The handle (File System Access API, Chrome / Edge) lets
// an uploaded .md file be saved back in place; it is null when the browser can't give one.
drop.onclick = async () => {
  if (!("showOpenFilePicker" in window)) return fileInput.click();
  let handles;
  try { handles = await window.showOpenFilePicker({id: "md-in", multiple: true}); }
  catch (e) { if (e.name !== "AbortError") status.textContent = "שגיאה: " + e.message; return; }
  upload(await Promise.all(handles.map(async handle => ({file: await handle.getFile(), handle}))));
};
fileInput.onchange = () => { upload([...fileInput.files].map(file => ({file, handle: null}))); fileInput.value = ""; };
["dragenter", "dragover"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", ev => {
  // DataTransfer items are only readable during the event, so start every handle request now.
  const items = [...ev.dataTransfer.items].filter(i => i.kind === "file");
  const files = items.map(i => i.getAsFile());
  const handles = items.map(i => i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(() => null) : null);
  Promise.all(handles).then(hs => upload(files.map((file, i) => ({file, handle: hs[i]?.kind === "file" ? hs[i] : null}))
    .filter(e => e.file)));
});

const isMd = name => /\.(md|markdown)$/i.test(name);
const isMedia = name => /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|wma|webm|mp4|m4v|mkv|mov|avi|wmv|3gp)$/i.test(name);

$("#urlForm").onsubmit = async ev => {
  ev.preventDefault();
  const url = $("#url").value.trim();
  if (!url) return;
  await run(() => fetch("/api/convert-url", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({url})
  }), "ממיר כתובת…");
  $("#url").value = "";
};

// Pasted text: Markdown is opened as-is in the browser; anything else goes to MarkItDown.
$("#textForm").onsubmit = async ev => {
  ev.preventDefault();
  const text = $("#text").value, type = $("#textType").value;
  if (!text.trim()) return;
  if (type === "markdown") await run(null, "", [{source: "טקסט מודבק (Markdown)", name: "pasted.md", markdown: text}]);
  else await run(() => fetch("/api/convert-text", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({text, type})
  }), "ממיר טקסט…");
  // Keep the text when it failed, so it can be fixed and sent again.
  const last = results[results.length - 1];
  if (!status.textContent.startsWith("שגיאה") && last && !last.error) $("#text").value = "";
};
$("#text").addEventListener("keydown", ev => {
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); $("#textForm").requestSubmit(); }
});

// .md files are read as-is in the browser (so saving writes back exactly what you edited);
// everything else goes through MarkItDown on the server.
async function upload(entries) {
  // Audio and video go to Hebrew transcription (static/transcribe.js) instead of MarkItDown.
  const media = entries.filter(e => isMedia(e.file.name));
  if (media.length) { transcribeFiles(media.map(e => e.file)); entries = entries.filter(e => !media.includes(e)); }
  if (!entries.length) return;
  const local = await Promise.all(entries.filter(e => isMd(e.file.name)).map(async ({file, handle}) => {
    try {
      return {source: file.name, name: file.name.replace(/\.markdown$/i, ".md"), markdown: await file.text(),
              local: true, handle, lastModified: handle ? file.lastModified : null};
    } catch (e) { return {source: file.name, error: `${e.name}: ${e.message}`}; }
  }));
  const remote = entries.filter(e => !isMd(e.file.name));
  if (!remote.length) return run(null, "", local);
  const fd = new FormData();
  for (const e of remote) fd.append("files", e.file);
  await run(() => fetch("/api/convert", {method: "POST", body: fd}), `ממיר ${remote.length} קבצים…`, local);
}

async function run(req, msg, local = []) {
  status.textContent = msg;
  try {
    let list = local;
    if (req) {
      const res = await req();
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      list = local.concat(data.results);
    }
    list.forEach(r => { results.push(r); render(r); });
    const ok = list.filter(r => !r.error).length;
    status.textContent = `נטענו ${ok} מתוך ${list.length}`;
    if (dirHandle && $("#autoSave").checked && ok) {
      const n = await saveToFolder(list.filter(r => !r.error));
      status.textContent += ` · נשמרו ${n} לתיקייה ${dirHandle.name}`;
    }
  } catch (e) {
    status.textContent = "שגיאה: " + e.message;
  }
  refreshButtons();
}

function refreshButtons() {
  $("#zipAll").disabled = !results.some(r => !r.error);
  $("#saveAll").disabled = !results.some(r => !r.error);
  $("#clear").disabled = !results.length;
}

function render(r) {
  const card = document.createElement("article");
  card.className = "card";
  const header = document.createElement("header");
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = r.error || r.local ? r.source : `${r.source} ← ${r.name}`;
  header.append(name);
  card.append(header);

  if (r.error) {
    const e = document.createElement("div");
    e.className = "err"; e.textContent = r.error;
    card.append(e);
  } else {
    r.original = r.markdown;
    const body = document.createElement("div");
    body.className = "body";
    const raw = document.createElement("textarea");
    raw.className = "raw"; raw.dir = "auto"; raw.spellcheck = false; raw.value = r.markdown;
    raw.setAttribute("aria-label", "עריכת Markdown");
    const view = document.createElement("div");
    view.className = "rendered"; view.dir = "auto";
    const editor = lineNumbers(raw);  // static/gutter.js
    body.append(editor.el, view);
    const toolbar = mdToolbar(raw);  // static/toolbar.js

    const renderView = () => {
      view.innerHTML = DOMPurify.sanitize(marked.parse(r.markdown));
      // Explicit per-block direction (from the first strong letter) so Hebrew and English
      // paragraphs, tables and lists each lay out correctly, in the preview and in the PDF.
      view.dir = textDir(view.textContent);
      view.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,ul,ol,table,th,td,blockquote")
        .forEach(el => { const d = textDir(el.textContent, null); if (d) el.dir = d; });  // no letters: inherit
    };
    let timer;
    raw.addEventListener("input", () => {
      r.markdown = raw.value;
      setEdited(r.markdown !== r.original);
      if (!view.hidden) { clearTimeout(timer); timer = setTimeout(renderView, 150); }
    });

    // Views: Markdown editor / rendered preview / side by side.
    const tabs = document.createElement("span");
    tabs.className = "tabs";
    const modes = {edit: "עריכה", view: "תצוגה", split: "מפוצל"};
    const tabBtns = {};
    const setMode = m => {
      editor.el.hidden = toolbar.el.hidden = m === "view";
      view.hidden = m === "edit";
      body.classList.toggle("split", m === "split");
      if (!view.hidden) renderView();
      Object.entries(tabBtns).forEach(([k, b]) => b.classList.toggle("active", k === m));
    };
    Object.entries(modes).forEach(([k, label]) => { tabBtns[k] = btn(label, () => setMode(k)); tabs.append(tabBtns[k], " "); });
    setMode("edit");

    const edited = document.createElement("span");
    edited.className = "edited"; edited.textContent = r.local ? "לא נשמר" : "נערך"; edited.hidden = true;
    const revert = btn("בטל שינויים", () => {
      if (!confirm(r.local ? "לחזור לגרסה השמורה של הקובץ? השינויים שלך יימחקו."
                           : "לחזור לתוצאת ההמרה המקורית? השינויים שלך יימחקו.")) return;
      raw.value = r.markdown = r.original; editor.update(); setEdited(false); if (!view.hidden) renderView();
    });
    revert.hidden = true;
    function setEdited(on) { edited.hidden = revert.hidden = !on; }

    const copy = btn("העתק", async () => {
      await navigator.clipboard.writeText(r.markdown);
      copy.textContent = "הועתק ✓"; setTimeout(() => copy.textContent = "העתק", 1500);
    });
    const dl = btn("הורד .md", () => download(new Blob([r.markdown], {type: "text/markdown;charset=utf-8"}), r.name));
    const save = btn("שמור לתיקייה", async () => {
      try { if (await saveToFolder([r])) status.textContent = `נשמר: ${r.savedAs}`; }
      catch (e) { status.textContent = "שגיאה בשמירה: " + e.message; }
    });
    save.hidden = !folderSupported;
    r.badge = document.createElement("span");
    r.badge.className = "saved";
    const pdf = btn("הורד PDF", async () => {
      renderView();  // make sure the preview reflects the latest edits
      pdf.disabled = true; pdf.textContent = "יוצר PDF…";
      try {
        const res = await fetch("/api/pdf", {
          method: "POST", headers: {"Content-Type": "application/json"},
          body: JSON.stringify({name: r.name, title: r.title || r.name, html: view.innerHTML, dir: view.dir}),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        download(await res.blob(), r.name.replace(/\.md$/i, "") + ".pdf");
      } catch (e) { status.textContent = "שגיאה ביצירת PDF: " + e.message; }
      finally { pdf.disabled = false; pdf.textContent = "הורד PDF"; }
    });
    // .md uploads: save the edits back into the uploaded file (or "save as" when there's no handle).
    const saveSupported = r.local && (r.handle || "showSaveFilePicker" in window);
    const saveOrig = btn(r.handle ? "שמור" : "שמור בשם…", async () => {
      saveOrig.disabled = true;
      try {
        if (!(await saveOriginal(r))) return;
        r.original = r.markdown; setEdited(false); r.showExternal(null); r.ignoredModified = r.pendingModified = null; r.missing = false;
        saveOrig.textContent = "שמור";
        status.textContent = `נשמר: ${r.handle.name}`;
      } catch (e) { status.textContent = "שגיאה בשמירה: " + e.message; }
      finally { saveOrig.disabled = false; }
    });
    saveOrig.className = "primary";
    saveOrig.title = "שמור את השינויים בקובץ שהועלה (Ctrl+S)";
    saveOrig.hidden = !saveSupported;
    raw.addEventListener("keydown", ev => {
      if (toolbar.handleKey(ev)) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        (saveSupported ? saveOrig : folderSupported ? save : dl).click();
      }
    });
    header.append(tabs, edited, revert, saveOrig, copy, dl, pdf, save, r.badge);

    // Banner shown when the uploaded file changed (or vanished) on disk; see checkExternalChanges().
    const ext = document.createElement("div");
    ext.className = "external"; ext.hidden = true;
    const extMsg = document.createElement("span");
    const extReload = btn("טען מחדש", async () => {
      if (r.markdown !== r.original
          && !confirm("לטעון את הגרסה מהדיסק? השינויים שלא שמרת כאן יימחקו.")) return;
      try {
        const file = await r.handle.getFile();
        r.original = r.markdown = raw.value = await file.text();
        editor.update();
        r.lastModified = file.lastModified; r.ignoredModified = r.pendingModified = null;
        setEdited(false); if (!view.hidden) renderView();
        r.showExternal(null);
        status.textContent = `נטען מחדש: ${r.handle.name}`;
      } catch (e) { status.textContent = "שגיאה בטעינה מחדש: " + e.message; }
    });
    const extIgnore = btn("התעלם", () => { r.ignoredModified = r.pendingModified; r.showExternal(null); });
    ext.append(extMsg, extReload, extIgnore);
    // state: "changed" | "missing" | null (hide).
    r.showExternal = state => {
      ext.hidden = !state;
      extReload.hidden = extIgnore.hidden = state !== "changed";
      extMsg.textContent = state === "missing" ? "הקובץ נמחק או הועבר מהמקום שלו בדיסק."
        : r.markdown !== r.original ? "הקובץ השתנה מחוץ לאפליקציה. טעינה מחדש תמחק את השינויים שלא נשמרו כאן."
        : "הקובץ השתנה מחוץ לאפליקציה.";
    };
    card.append(ext, toolbar.el, body);
  }
  $("#results").prepend(card);
}

// "rtl" if the first strong letter is Hebrew/Arabic, "ltr" if Latin etc., else the fallback.
function textDir(text, fallback = "ltr") {
  const m = /[֐-ࣿיִ-﷿ﹰ-﻿]|[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/.exec(text);
  return m ? (/[A-Za-zÀ-ӿ]/.test(m[0]) ? "ltr" : "rtl") : fallback;
}

function btn(label, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = label; b.onclick = onClick;
  return b;
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Save directly to a folder on disk (File System Access API: Chrome / Edge).
const folderSupported = "showDirectoryPicker" in window;
let dirHandle = null;
if (!folderSupported) {
  $("#folderBox").innerHTML = '<span class="hint">שמירה ישירה לתיקייה נתמכת רק ב-Chrome או Edge. כאן אפשר להוריד קבצים או ZIP.</span>';
  $("#saveAll").hidden = true;
} else {
  $("#pickFolder").onclick = async () => {
    try {
      dirHandle = await window.showDirectoryPicker({id: "md-out", mode: "readwrite"});
    } catch (e) {
      if (e.name !== "AbortError") status.textContent = "שגיאה: " + e.message;
      return;
    }
    $("#folderName").textContent = dirHandle.name;
    $("#folderName").className = "path";
    $("#pickFolder").textContent = "החלף תיקייה";
    $("#autoSave").disabled = false;
  };
}

async function ensureFolder() {
  if (!dirHandle) await $("#pickFolder").onclick();
  if (!dirHandle) return false;
  const opts = {mode: "readwrite"};
  if ((await dirHandle.queryPermission(opts)) === "granted") return true;
  return (await dirHandle.requestPermission(opts)) === "granted";
}

async function exists(name) {
  try { await dirHandle.getFileHandle(name); return true; } catch { return false; }
}

// Writes each result as <name>.md, adding " (1)", " (2)"... instead of overwriting
// other files. A result already saved to this folder overwrites its own file (e.g. after edits).
async function saveToFolder(items) {
  if (!(await ensureFolder())) return 0;
  let n = 0;
  for (const r of items) {
    const stem = r.name.replace(/\.md$/i, "");
    let name = r.name, i = 1;
    if (r.savedAs && r.savedDir === dirHandle) name = r.savedAs;
    else while (await exists(name)) name = `${stem} (${i++}).md`;
    const fh = await dirHandle.getFileHandle(name, {create: true});
    const w = await fh.createWritable();
    await w.write(r.markdown);
    await w.close();
    r.savedAs = name; r.savedDir = dirHandle;
    if (r.badge) r.badge.textContent = `נשמר כ-${name}`;
    n++;
  }
  return n;
}

// Writes r.markdown back to the uploaded file. Returns false if the user cancelled.
async function saveOriginal(r) {
  if (!r.handle) {
    try {
      r.handle = await window.showSaveFilePicker({id: "md-in", suggestedName: r.source,
        types: [{description: "Markdown", accept: {"text/markdown": [".md", ".markdown"]}}]});
    } catch (e) { if (e.name === "AbortError") return false; throw e; }
    r.lastModified = null;  // a file the user just chose: nothing to compare against
  }
  const opts = {mode: "readwrite"};
  if ((await r.handle.queryPermission(opts)) !== "granted"
      && (await r.handle.requestPermission(opts)) !== "granted") throw new Error("אין הרשאת כתיבה לקובץ");
  if (r.lastModified != null && (await r.handle.getFile()).lastModified !== r.lastModified
      && !confirm(`הקובץ ${r.handle.name} השתנה בדיסק מאז שנפתח כאן. לדרוס אותו בגרסה הזו?`)) return false;
  r.saving = true;  // keep checkExternalChanges() from mistaking our own write for an outside one
  try {
    const w = await r.handle.createWritable();
    await w.write(r.markdown);
    await w.close();
    r.lastModified = (await r.handle.getFile()).lastModified;
  } finally { r.saving = false; }
  return true;
}

// Watch uploaded .md files for changes made by other programs (an editor, git, sync...).
// Polls each file's lastModified while the tab is visible, and right away when you come back to it.
let checking = false;
async function checkExternalChanges() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    for (const r of results) {
      if (!r.handle || r.lastModified == null || r.saving || r.missing || !r.showExternal) continue;
      let file;
      try { file = await r.handle.getFile(); }
      catch (e) {
        if (e.name === "NotFoundError") { r.missing = true; r.showExternal("missing"); }
        continue;  // e.g. lost read permission: try again next time
      }
      if (r.saving || file.lastModified === r.lastModified || file.lastModified === r.ignoredModified) continue;
      if (file.lastModified === r.pendingModified) { r.showExternal("changed"); continue; }  // already shown; refresh text
      // Touched but not changed (same text as what we last read or saved): just note the new time.
      if (await file.text() === r.original) { r.lastModified = file.lastModified; r.showExternal(null); continue; }
      r.pendingModified = file.lastModified;
      r.showExternal("changed");
    }
  } finally { checking = false; }
}
document.addEventListener("visibilitychange", checkExternalChanges);
window.addEventListener("focus", checkExternalChanges);
setInterval(checkExternalChanges, 2000);

const hasUnsaved = () => results.some(r => r.local && !r.error && r.markdown !== r.original);
window.addEventListener("beforeunload", ev => { if (hasUnsaved()) { ev.preventDefault(); ev.returnValue = ""; } });

$("#saveAll").onclick = async () => {
  try {
    const n = await saveToFolder(results.filter(r => !r.error));
    if (n) status.textContent = `נשמרו ${n} קבצים לתיקייה ${dirHandle.name}`;
  } catch (e) { status.textContent = "שגיאה בשמירה: " + e.message; }
};

$("#zipAll").onclick = async () => {
  const items = results.filter(r => !r.error).map(r => ({name: r.name, markdown: r.markdown}));
  const res = await fetch("/api/zip", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({items})});
  download(await res.blob(), "markdown.zip");
};

$("#clear").onclick = () => {
  if (hasUnsaved() && !confirm("יש קבצי md עם שינויים שלא נשמרו. לנקות בכל זאת?")) return;
  results.length = 0; $("#results").innerHTML = ""; status.textContent = ""; refreshButtons();
};
