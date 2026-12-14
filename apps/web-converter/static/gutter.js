// Line numbers beside a <textarea>.
// The textarea soft-wraps long lines, so each number gets the height its line really takes:
// a hidden "mirror" with the textarea's width and font lays the lines out the same way.
// Returns {el, update}: el wraps the gutter and the textarea (put it where the textarea was),
// update() re-numbers after a value change that fires no "input" event.
function lineNumbers(ta) {
  const el = document.createElement("div");
  el.className = "editor";
  const gutter = document.createElement("div");
  gutter.className = "gutter"; gutter.setAttribute("aria-hidden", "true");
  const nums = document.createElement("div");
  gutter.append(nums);
  const mirror = document.createElement("div");
  mirror.className = "gutter-mirror"; mirror.setAttribute("aria-hidden", "true");
  el.append(gutter, ta, mirror);

  let count = 0, current = -1, frame = 0;

  function layout() {
    frame = 0;
    if (!ta.isConnected || ta.offsetParent === null) return;  // hidden: no layout to measure
    // The gutter sits at the start side of the text, so it follows the textarea's direction.
    let rtl;
    try { rtl = ta.matches(":dir(rtl)"); } catch (e) { rtl = textDir(ta.value) === "rtl"; }
    el.dir = rtl ? "rtl" : "ltr";

    const cs = getComputedStyle(ta);
    const width = ta.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    Object.assign(mirror.style, {width: width + "px", font: cs.font, letterSpacing: cs.letterSpacing,
      tabSize: cs.tabSize, direction: cs.direction});
    const lines = ta.value.split("\n");
    mirror.replaceChildren(...lines.map(l => {
      const d = document.createElement("div");
      d.textContent = l || " ";  // empty line: still one row high
      return d;
    }));
    const heights = [...mirror.children].map(d => d.getBoundingClientRect().height);
    mirror.replaceChildren();

    nums.style.paddingTop = cs.paddingTop;
    nums.style.font = cs.font;
    nums.replaceChildren(...heights.map((h, i) => {
      const d = document.createElement("div");
      d.textContent = i + 1; d.style.height = h + "px";
      return d;
    }));
    count = lines.length; current = -1;
    gutter.style.minWidth = `calc(${String(count).length}ch + 18px)`;
    markCurrent(); scroll();
  }
  function update() { if (!frame) frame = requestAnimationFrame(layout); }

  function scroll() { nums.style.transform = `translateY(${-ta.scrollTop}px)`; }
  function markCurrent() {
    const i = ta.value.slice(0, ta.selectionStart).split("\n").length - 1;
    if (i === current) return;
    nums.children[current]?.classList.remove("current");
    nums.children[i]?.classList.add("current");
    current = i;
  }

  ta.addEventListener("input", update);
  ta.addEventListener("scroll", scroll);
  ["keyup", "mouseup", "focus"].forEach(t => ta.addEventListener(t, markCurrent));
  document.addEventListener("selectionchange", () => { if (document.activeElement === ta) markCurrent(); });
  new ResizeObserver(update).observe(ta);  // new width re-wraps lines; also fires when shown again
  update();
  return {el, update};
}
