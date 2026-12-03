// Markdown formatting toolbar for an editor <textarea>.
// mdToolbar(textarea) returns {el, handleKey}: el is the toolbar element, handleKey(ev) runs
// Ctrl+B / Ctrl+I / Ctrl+K from a keydown handler and returns true when it handled the key.
//
// Edits go through document.execCommand("insertText") so each one lands in the textarea's own
// undo history (Ctrl+Z) and fires a normal "input" event.
//
// Icons: SVG paths from StackEdit (https://github.com/benweet/stackedit, Apache License 2.0);
// several of them come from Material Design Icons (https://pictogrammers.com, Apache License 2.0).

const MD_ICONS = {
  undo: ["0 0 24 24", "M12.5,8C9.85,8 7.45,9 5.6,10.6L2,7V16H11L7.38,12.38C8.77,11.22 10.54,10.5 12.5,10.5C16.04,10.5 19.05,12.81 20.1,16L22.47,15.22C21.08,11.03 17.15,8 12.5,8Z"],
  redo: ["0 0 24 24", "M18.4,10.6C16.55,9 14.15,8 11.5,8C6.85,8 2.92,11.03 1.54,15.22L3.9,16C4.95,12.81 7.95,10.5 11.5,10.5C13.45,10.5 15.23,11.22 16.62,12.38L13,16H22V7L18.4,10.6Z"],
  bold: ["0 0 24 24", "M13.35,17.401l-4.201,0l0,-3.601l4.201,0c0.997,0 1.801,0.805 1.801,1.801c0,0.996 -0.804,1.8 -1.801,1.8m-4.201,-10.802l3.601,0c0.996,0 1.801,0.804 1.801,1.8c0,0.996 -0.805,1.801 -1.801,1.801l-3.601,0m6.722,1.548c1.164,-0.816 1.98,-2.149 1.98,-3.349c0,-2.712 -2.1,-4.801 -4.801,-4.801l-7.502,0l0,16.804l8.45,0c2.521,0 4.454,-2.04 4.454,-4.549c0,-1.825 -1.033,-3.385 -2.581,-4.105Z"],
  italic: ["0 0 24 24", "M8.617,3.658l0,3.575l2.633,0l-2.075,9.534l-3.325,0l0,3.575l9.533,0l0,-3.575l-2.633,0l2.075,-9.534l3.325,0l0,-3.575l-9.533,0Z"],
  heading: ["0 0 24 24", "M2.007,12.526l3.156,0l0,7.363l3.155,0l0,-7.363l3.156,0l0,-3.156l-9.467,0m6.311,-5.259l0,3.155l5.26,0l0,12.623l3.156,0l0,-12.623l5.259,0l0,-3.155l-13.675,0Z"],
  strike: ["0 0 24 24", "M20.874,12.059l0,1.729l-3.541,0c0.806,1.851 0.766,6.918 -5.026,6.918c-6.721,0.043 -6.463,-5.621 -6.463,-5.621l3.203,0.044c0.024,2.914 2.55,2.914 3.05,2.879c0.516,-0.043 2.444,-0.034 2.598,-2.058c0.064,-0.942 -0.823,-1.66 -1.791,-2.162l-9.778,0l0,-1.729l17.748,0m-2.896,-3.554l-3.211,-0.026c0,0 0.137,-2.395 -2.646,-2.404c-2.783,-0.017 -2.541,1.902 -2.541,2.144c0.032,0.243 0.274,1.436 2.42,2.007l-5.074,0c0,0 -2.816,-5.82 4.057,-6.814c7.027,-1.038 7.011,5.11 6.995,5.093Z"],
  ul: ["0 0 24 24", "M7.043,4.695l14.61,0l0,2.087l-14.61,0l0,-2.087m0,8.349l0,-2.088l14.61,0l0,2.088l-14.61,0m-3.131,-8.871c0.866,0 1.566,0.699 1.566,1.565c0,0.867 -0.7,1.566 -1.566,1.566c-0.866,0 -1.565,-0.699 -1.565,-1.566c0,-0.866 0.699,-1.565 1.565,-1.565m0,6.262c0.866,0 1.566,0.699 1.566,1.565c0,0.866 -0.7,1.565 -1.566,1.565c-0.866,0 -1.565,-0.699 -1.565,-1.565c0,-0.866 0.699,-1.565 1.565,-1.565m3.131,8.87l0,-2.087l14.61,0l0,2.087l-14.61,0m-3.131,-2.609c0.866,0 1.566,0.699 1.566,1.566c0,0.866 -0.7,1.565 -1.566,1.565c-0.866,0 -1.565,-0.699 -1.565,-1.565c0,-0.867 0.699,-1.566 1.565,-1.566Z"],
  ol: ["0 0 24 24", "M7.235,13.059l14.825,0l0,-2.118l-14.825,0m0,8.471l14.825,0l0,-2.117l-14.825,0m0,-10.59l14.825,0l0,-2.117l-14.825,0m-5.295,6.353l1.906,0l-1.906,2.224l0,0.953l3.177,0l0,-1.059l-1.906,0l1.906,-2.224l0,-0.953l-3.177,0m1.059,-2.118l1.059,0l0,-4.235l-2.118,0l0,1.059l1.059,0m-1.059,12.707l2.118,0l0,0.529l-1.059,0l0,1.059l1.059,0l0,0.529l-2.118,0l0,1.059l3.177,0l0,-4.235l-3.177,0l0,1.059Z"],
  task: ["0 0 24 24", "M3,5H9V11H3V5M5,7V9H7V7H5M11,7H21V9H11V7M11,15H21V17H11V15M5,20L1.5,16.5L2.91,15.09L5,17.17L9.59,12.59L11,14L5,20Z"],
  quote: ["0 0 24 24", "M14.446,18.235l2.92,0l1.946,-4.988l0,-7.482l-5.839,0l0,7.482l2.92,0m-10.732,4.988l2.919,0l1.947,-4.988l0,-7.482l-5.839,0l0,7.482l2.919,0l-1.946,4.988Z"],
  code: ["2 2 20 20", "M14.6,16.6L19.2,12L14.6,7.4L16,6L22,12L16,18L14.6,16.6Z M9.4,16.6L4.8,12L9.4,7.4L8,6L2,12L8,18L9.4,16.6Z"],
  table: ["0 0 24 24", "M5,4L19,4C20.1046,4 21,4.89543 21,6L21,18C21,19.1046 20.1046,20 19,20L5,20C3.89543,20 3,19.1046 3,18L3,6C3,4.89543 3.89543,4 5,4Z M5,8L5,12L11,12L11,8L5,8Z M13,8L13,12L19,12L19,8L13,8Z M5,14L5,18L11,18L11,14L5,14Z M13,14L13,18L19,18L19,14L13,14Z"],
  link: ["0 0 24 24", "M10.5858,13.4142C10.9763,13.8047 10.9763,14.4379 10.5858,14.8284C10.1952,15.2189 9.56207,15.2189 9.17154,14.8284C7.21892,12.8758 7.21892,9.70995 9.17154,7.75733L9.17157,7.75736L12.707,4.2219C14.6596,2.26928 17.8255,2.26929 19.7781,4.2219C21.7307,6.17452 21.7307,9.34034 19.7781,11.293L18.2925,12.7785C18.3008,11.9583 18.1659,11.1368 17.8876,10.355L18.3639,9.87865C19.5355,8.70708 19.5355,6.80759 18.3639,5.63602C17.1923,4.46445 15.2929,4.46445 14.1213,5.63602L10.5858,9.17155C9.41419,10.3431 9.41419,12.2426 10.5858,13.4142Z M13.4142,9.17155C13.8047,8.78103 14.4379,8.78103 14.8284,9.17155C16.781,11.1242 16.781,14.29 14.8284,16.2426L14.8284,16.2426L11.2929,19.7782C9.34026,21.7308 6.17444,21.7308 4.22182,19.7782C2.26921,17.8255 2.2692,14.6597 4.22182,12.7071L5.70744,11.2215C5.69913,12.0417 5.8341,12.8631 6.11234,13.645L5.63601,14.1213C4.46444,15.2929 4.46444,17.1924 5.63601,18.3639C6.80758,19.5355 8.70708,19.5355 9.87865,18.3639L13.4142,14.8284C14.5858,13.6568 14.5858,11.7573 13.4142,10.5858C13.0237,10.1952 13.0237,9.56207 13.4142,9.17155Z"],
  image: ["0 0 24 24", "M12.9994,8.99807L18.4994,8.99807L12.9994,3.49807L12.9994,8.99807Z M5.99938,1.99809L13.9994,1.99809L19.9994,7.99808L19.9994,19.9981C19.9994,21.1021 19.1034,21.9981 17.9994,21.9981L5.98937,21.9981C4.88537,21.9981 3.99939,21.1021 3.99939,19.9981L4.0094,3.99808C4.0094,2.89407 4.89437,1.99809 5.99938,1.99809Z M6,20L15,20L18,20L18,12L14,16L12,14L6,20Z M8,9C6.89543,9 6,9.89543 6,11C6,12.1046 6.89543,13 8,13C9.10457,13 10,12.1046 10,11C10,9.89543 9.10457,9 8,9Z"],
};

// Replace ta.value[from, to) with text (undoably), then select [selFrom, selTo).
function mdReplace(ta, from, to, text, selFrom, selTo) {
  ta.focus();
  ta.setSelectionRange(from, to);
  const ok = text ? document.execCommand("insertText", false, text)
                  : from === to || document.execCommand("delete");
  if (!ok) {  // no execCommand: still edit, without undo history
    ta.setRangeText(text, from, to, "end");
    ta.dispatchEvent(new Event("input", {bubbles: true}));
  }
  ta.setSelectionRange(selFrom, selTo ?? selFrom);
}

// Count consecutive `ch` characters going left from i (dir -1) or right from i (dir 1).
function mdRun(v, i, ch, dir) {
  let n = 0;
  if (dir < 0) while (i - n - 1 >= 0 && v[i - n - 1] === ch) n++;
  else while (i + n < v.length && v[i + n] === ch) n++;
  return n;
}

// Wrap the selection in `m` (e.g. "**"), or unwrap it if it is already wrapped.
// The selection without spaces at its edges. Double-clicking a word on Windows also selects the
// space after it; wrapping that ("**word **") would glue the marker to the next word and break
// the formatting, since Markdown doesn't allow a space just inside the closing marker.
function mdTrimmedSelection(ta) {
  const v = ta.value;
  let s = ta.selectionStart, e = ta.selectionEnd;
  while (s < e && /\s/.test(v[s])) s++;
  while (e > s && /\s/.test(v[e - 1])) e--;
  return {v, s, e, sel: v.slice(s, e)};
}

function mdWrap(ta, m, placeholder) {
  const {v, s, e, sel} = mdTrimmedSelection(ta);
  // "*" (italic) must not be confused with half of "**" (bold): count the run of marker chars.
  const before = mdRun(v, s, m[0], -1), after = mdRun(v, e, m[0], 1);
  const wrapped = m === "*" ? before % 2 === 1 && after % 2 === 1 : before >= m.length && after >= m.length;
  if (wrapped) return mdReplace(ta, s - m.length, e + m.length, sel, s - m.length, e - m.length);
  const inner = sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m)
    && !(m === "*" && sel.startsWith("**") && !sel.startsWith("***"));
  if (inner) { const t = sel.slice(m.length, -m.length); return mdReplace(ta, s, e, t, s, s + t.length); }
  const t = sel || placeholder;
  mdReplace(ta, s, e, m + t + m, s + m.length, s + m.length + t.length);
}

// The full lines touched by the selection: [start, end) and the lines themselves.
function mdLines(ta) {
  const v = ta.value, s = ta.selectionStart;
  let e = ta.selectionEnd;
  if (e > s && v[e - 1] === "\n") e--;  // a selection ending at a line start doesn't include that line
  const start = v.lastIndexOf("\n", s - 1) + 1;
  let end = v.indexOf("\n", e);
  if (end < 0) end = v.length;
  return {start, end, lines: v.slice(start, end).split("\n")};
}

// Apply a new text for the lines block; keep a caret at the end of the line, or select the block.
function mdSetLines(ta, block, lines) {
  const text = lines.join("\n"), caret = ta.selectionStart === ta.selectionEnd && lines.length === 1;
  mdReplace(ta, block.start, block.end, text,
            caret ? block.start + text.length : block.start, block.start + text.length);
}

const MD_LIST = {
  ul: {re: /^(\s*)[-*+] (?!\[[ xX]\] )/, mark: () => "- "},
  ol: {re: /^(\s*)\d+[.)] /, mark: i => `${i}. `},
  task: {re: /^(\s*)[-*+] \[[ xX]\] /, mark: () => "- [ ] "},
  quote: {re: /^(\s*)> ?/, mark: () => "> "},
};
const MD_ANY_LIST = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/;

// Toggle a per-line prefix (lists, quote). Blank lines are skipped unless every line is blank.
function mdPrefix(ta, kind) {
  const {re, mark} = MD_LIST[kind];
  const block = mdLines(ta);
  const allBlank = block.lines.every(l => !l.trim());
  const used = block.lines.filter(l => allBlank || l.trim());
  if (!allBlank && used.every(l => re.test(l))) {
    return mdSetLines(ta, block, block.lines.map(l => l.replace(re, "$1")));
  }
  let n = 0;
  mdSetLines(ta, block, block.lines.map(l => {
    if (!allBlank && !l.trim()) return l;
    const strip = kind === "quote" ? l : l.replace(MD_ANY_LIST, "$1");
    const indent = /^\s*/.exec(strip)[0];
    return indent + mark(++n) + strip.slice(indent.length);
  }));
}

// Heading: # → ## → ### → none, from the level of the first line.
function mdHeading(ta) {
  const block = mdLines(ta);
  if (block.lines.length === 1 && !block.lines[0].trim()) {
    const t = "כותרת";
    return mdReplace(ta, block.start, block.end, "# " + t, block.start + 2, block.start + 2 + t.length);
  }
  const level = (/^(#{1,6}) /.exec(block.lines[0]) || ["", ""])[1].length;
  const next = level >= 3 ? 0 : level + 1;
  mdSetLines(ta, block, block.lines.map(l => {
    if (!l.trim()) return l;
    const body = l.replace(/^#{1,6} /, "");
    return next ? "#".repeat(next) + " " + body : body;
  }));
}

// Inline `code` for a selection within one line, a ``` block for several lines.
function mdCode(ta) {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  if (!v.slice(s, e).includes("\n")) return mdWrap(ta, "`", "קוד");
  const block = mdLines(ta), lines = block.lines;
  if (lines.length >= 2 && /^```/.test(lines[0]) && /^```\s*$/.test(lines.at(-1))) {
    return mdSetLines(ta, block, lines.slice(1, -1));
  }
  mdSetLines(ta, block, ["```", ...lines, "```"]);
}

// Insert a block (table) on lines of its own, with a blank line before it.
function mdBlock(ta, text, selOffset, selLength) {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  const pre = s === 0 ? "" : v[s - 1] !== "\n" ? "\n\n" : s > 1 && v[s - 2] !== "\n" ? "\n" : "";
  const post = e < v.length && v[e] !== "\n" ? "\n" : "";
  const at = s + pre.length + selOffset;
  mdReplace(ta, s, e, pre + text + post, at, at + selLength);
}

// [text](url) or ![alt](url), asking for the URL.
function mdLink(ta, image) {
  const {s, e, sel} = mdTrimmedSelection(ta);
  const isUrl = /^(https?:\/\/|www\.)\S+$/.test(sel);
  const url = prompt(image ? "כתובת התמונה:" : "כתובת הקישור:", isUrl ? sel : "https://");
  ta.focus();
  if (url == null || !url.trim()) return;
  const t = isUrl || !sel ? (image ? "תיאור התמונה" : "טקסט הקישור") : sel;
  const open = image ? "![" : "[";
  mdReplace(ta, s, e, `${open}${t}](${url.trim()})`, s + open.length, s + open.length + t.length);
}

function mdToolbar(ta) {
  const table = "| עמודה 1 | עמודה 2 |\n| --- | --- |\n| תא | תא |\n";
  const groups = [
    [["undo", "בטל (Ctrl+Z)", () => { ta.focus(); document.execCommand("undo"); }],
     ["redo", "בצע שוב (Ctrl+Y)", () => { ta.focus(); document.execCommand("redo"); }]],
    [["bold", "מודגש (Ctrl+B)", () => mdWrap(ta, "**", "טקסט מודגש")],
     ["italic", "נטוי (Ctrl+I)", () => mdWrap(ta, "*", "טקסט נטוי")],
     ["heading", "כותרת (לחיצה חוזרת משנה את הרמה)", () => mdHeading(ta)],
     ["strike", "קו חוצה", () => mdWrap(ta, "~~", "טקסט מחוק")]],
    [["ul", "רשימה", () => mdPrefix(ta, "ul")],
     ["ol", "רשימה ממוספרת", () => mdPrefix(ta, "ol")],
     ["task", "רשימת משימות", () => mdPrefix(ta, "task")]],
    [["quote", "ציטוט", () => mdPrefix(ta, "quote")],
     ["code", "קוד", () => mdCode(ta)],
     ["table", "טבלה", () => mdBlock(ta, table, 2, "עמודה 1".length)],
     ["link", "קישור (Ctrl+K)", () => mdLink(ta, false)],
     ["image", "תמונה", () => mdLink(ta, true)]],
  ];
  const el = document.createElement("div");
  el.className = "md-toolbar";
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "עיצוב Markdown");
  const actions = {};
  groups.forEach((group, gi) => {
    if (gi) { const sep = document.createElement("span"); sep.className = "sep"; el.append(sep); }
    for (const [icon, label, run] of group) {
      const b = document.createElement("button");
      b.type = "button"; b.title = label; b.setAttribute("aria-label", label);
      const [box, path] = MD_ICONS[icon];
      b.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" aria-hidden="true"><path d="${path}"/></svg>`;
      b.addEventListener("mousedown", ev => ev.preventDefault());  // keep the editor's selection
      b.onclick = run;
      actions[icon] = run;
      el.append(b);
    }
  });
  const keys = {b: "bold", i: "italic", k: "link"};
  const handleKey = ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey) return false;
    const action = keys[ev.key.toLowerCase()];
    if (!action) return false;
    ev.preventDefault();
    actions[action]();
    return true;
  };
  return {el, handleKey};
}
