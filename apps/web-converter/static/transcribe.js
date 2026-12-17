// Hebrew transcription: uploads audio / video to /api/transcribe (transcription.py, which
// passes it to the transcriber service), polls the job, then opens the transcript as a
// regular result card through run() in app.js. Loaded after app.js.
const trEngine = $("#trEngine"), trModel = $("#trModel"), trStamps = $("#trStamps");
const trHint = $("#trHint"), trJobs = $("#trJobs");
const trActive = new Set();
const ENGINE_NAMES = {cpu: "מודל מקומי ivrit-ai (CPU)", gpu: "מודל מקומי ivrit-ai (GPU)", google: "Google החינמי"};
const MODEL_NAMES = {turbo: "טורבו", full: "מלא"};

// Remember the choices per browser.
try {
  for (const [el, key] of [[trEngine, "trEngine"], [trModel, "trModel"]]) {
    const v = localStorage.getItem(key);
    if (v && el.querySelector(`option[value="${v}"]`)) el.value = v;
  }
  trStamps.checked = localStorage.getItem("trStamps") !== "0";  // on unless turned off
} catch (e) {}
function trSave() {
  try {
    localStorage.setItem("trEngine", trEngine.value);
    localStorage.setItem("trModel", trModel.value);
    localStorage.setItem("trStamps", trStamps.checked ? "1" : "0");
  } catch (e) {}
}

// Model only for GPU (CPU runs turbo); no timestamps for Google.
function trSync() {
  $("#trModelBox").hidden = trEngine.value !== "gpu";
  $("#trStampsBox").hidden = trEngine.value === "google";
}
trEngine.onchange = trModel.onchange = trStamps.onchange = () => { trSync(); trSave(); };

// What the service can do: no GPU -> "GPU" disabled; small GPU -> "full" disabled.
async function trCheck() {
  try {
    const res = await fetch("/api/transcribe/health");
    const h = await res.json();
    if (!res.ok) throw new Error(h.error || `HTTP ${res.status}`);
    const gpuOpt = trEngine.querySelector('option[value="gpu"]');
    const fullOpt = trModel.querySelector('option[value="full"]');
    gpuOpt.disabled = !h.gpu;
    gpuOpt.textContent = h.gpu ? `מודל מקומי (GPU${h.name ? ": " + h.name : ""})` : "מודל מקומי (GPU) · לא זמין";
    fullOpt.disabled = !h.full_ok;
    fullOpt.textContent = h.full_ok ? "מלא (מדויק יותר)" : "מלא · צריך כרטיס עם 5GB ומעלה";
    if (gpuOpt.disabled && trEngine.value === "gpu") trEngine.value = "cpu";
    if (fullOpt.disabled && trModel.value === "full") trModel.value = "turbo";
  } catch (e) {
    trHint.textContent = "שירות התמלול לא פועל (" + e.message + "). קבצי אודיו ווידאו לא יתומללו.";
    trHint.classList.add("err-text");
  }
  trSync();
}
trCheck();

$("#trPick").onclick = () => $("#trFile").click();
$("#trFile").onchange = () => { transcribeFiles([...$("#trFile").files]); $("#trFile").value = ""; };

function transcribeFiles(files) { files.forEach(trStart); }

const trSleep = ms => new Promise(r => setTimeout(r, ms));
function trTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
}

function trRow(job) {
  const row = document.createElement("div");
  row.className = "tr-job";
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = job.file.name;
  const state = document.createElement("span");
  state.className = "state";
  const bar = document.createElement("progress");
  bar.max = 1; bar.value = 0;
  const cancel = btn("בטל", () => trCancel(job));
  row.append(name, state, bar, cancel);
  trJobs.append(row);
  return {row, state, bar, cancel};
}

// Upload with XMLHttpRequest, for a progress bar on large videos.
function trUpload(job, fd) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    xhr.open("POST", "/api/transcribe");
    xhr.responseType = "json";
    xhr.upload.onprogress = ev => {
      if (!ev.lengthComputable) return;
      job.ui.bar.value = ev.loaded / ev.total;
      job.ui.state.textContent = `מעלה… ${Math.round(100 * ev.loaded / ev.total)}%`;
    };
    xhr.onload = () => {
      const d = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300 && d.id) resolve(d.id);
      else reject(new Error(d.error || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("ההעלאה נכשלה"));
    xhr.onabort = () => reject(new Error("בוטל"));
    xhr.send(fd);
  });
}

async function trStart(file) {
  const engine = trEngine.value;
  const job = {
    file, engine, model: engine === "gpu" ? trModel.value : "turbo",
    stamps: engine !== "google" && trStamps.checked, segments: [], done: false,
  };
  job.ui = trRow(job);
  trActive.add(job);
  const fd = new FormData();
  fd.append("engine", job.engine);
  fd.append("model", job.model);
  fd.append("file", file);
  try {
    job.id = await trUpload(job, fd);
  } catch (e) {
    return trFinish(job, e.message === "בוטל" ? null : e.message);
  }
  job.ui.bar.removeAttribute("value");  // indeterminate until the first segment
  await trPoll(job);
}

async function trPoll(job) {
  let failures = 0;
  while (!job.done) {
    await trSleep(1500);
    let d;
    try {
      const res = await fetch(`/api/transcribe/${job.id}?since=${job.segments.length}`);
      d = await res.json();
      if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
      failures = 0;
    } catch (e) {
      if (++failures >= 5) return trFinish(job, "אין קשר לשירות התמלול: " + e.message);
      continue;
    }
    job.segments.push(...d.segments);
    job.duration = d.duration;
    if (d.status === "queued") {
      job.ui.state.textContent = d.position ? `בתור (${d.position} לפניו)` : "בתור";
    } else if (d.status === "running") {
      const where = d.duration && job.segments.length
        ? ` · ${trTime(job.segments[job.segments.length - 1].end)} מתוך ${trTime(d.duration)}` : "";
      job.ui.state.textContent = `${d.stage || "מתמלל"}${where}`;
      if (job.segments.length) job.ui.bar.value = d.progress;
    } else if (d.status === "done") {
      return trFinish(job);
    } else if (d.status === "cancelled") {
      return trFinish(job, null);
    } else {
      return trFinish(job, d.error || "התמלול נכשל");
    }
  }
}

async function trCancel(job) {
  job.ui.cancel.disabled = true;
  job.ui.state.textContent = "מבטל…";
  if (!job.id) { job.xhr?.abort(); return; }
  try { await fetch(`/api/transcribe/${job.id}`, {method: "DELETE"}); } catch (e) {}
  // The poll loop sees "cancelled" and removes the row.
}

// error: undefined = success, null = cancelled, string = failure message.
function trFinish(job, error) {
  job.done = true;
  trActive.delete(job);
  const name = job.file.name;
  if (error === null) {
    job.ui.state.textContent = "בוטל";
    job.ui.cancel.hidden = true;
    setTimeout(() => job.ui.row.remove(), 3000);
    return;
  }
  job.ui.row.remove();
  const source = `${name} (תמלול · ${ENGINE_NAMES[job.engine]}${job.engine === "gpu" ? ", " + MODEL_NAMES[job.model] : ""})`;
  if (error) return run(null, "", [{source, error}]);
  const stem = name.replace(/\.[^.]+$/, "") || "transcript";
  run(null, "", [{source, name: stem + ".md", title: stem, markdown: trMarkdown(job, stem)}]);
}

function trMarkdown(job, stem) {
  const head = `# תמלול: ${stem}\n\n`
    + `_${ENGINE_NAMES[job.engine]}${job.engine === "gpu" ? ` (${MODEL_NAMES[job.model]})` : ""}`
    + `${job.duration ? ` · משך ${trTime(job.duration)}` : ""}_\n\n`;
  if (!job.segments.length) return head + "_לא זוהה דיבור._\n";
  if (job.stamps) {
    return head + job.segments.map(s => `**[${trTime(s.start)}]** ${s.text}`).join("\n\n") + "\n";
  }
  // Paragraphs: break on a pause, or after a long stretch at the end of a sentence.
  const paras = [];
  let cur = "", lastEnd = 0;
  for (const s of job.segments) {
    const pause = s.start - lastEnd > 2;
    if (cur && (pause || (cur.length > 500 && /[.?!]$/.test(cur)))) { paras.push(cur); cur = ""; }
    cur = cur ? cur + " " + s.text : s.text;
    lastEnd = s.end;
  }
  if (cur) paras.push(cur);
  return head + paras.join("\n\n") + "\n";
}

window.addEventListener("beforeunload", ev => {
  if (trActive.size) { ev.preventDefault(); ev.returnValue = ""; }
});
