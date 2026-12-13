// Full-ring opening chart drill. The normal single-hand quiz stays inactive (q === null).
(() => {
  const grid = $("draw-grid");
  const stack = $("draw-stack");
  const scope = $("draw-scope");
  const selected = new Set();
  const cells = new Map();
  let question, stroke, graded;
  const history = [];

  stack.add(new Option("전체 섞기", "all"));
  for (const [lo, hi] of Core.STACK_BANDS)
    stack.add(new Option(lo + "–" + hi + "bb 섞기", lo + "-" + hi));
  const fixed = document.createElement("optgroup");
  fixed.label = "스택 고정";
  for (let n = 10; n <= 100; n++) fixed.append(new Option(n + "bb", n));
  stack.append(fixed);
  stack.value = prog.settings.drawStack || "all";
  scope.value = prog.settings.drawScope || "raise";

  const positions = Core.OPEN_POSITIONS;
  const saved = prog.settings.drawPositions;
  const chosen = new Set(positions.filter(pos => Array.isArray(saved) && saved.includes(pos)));
  const picker = $("draw-positions");
  function updatePositions() {
    // Empty selection represents "all", so a single click can isolate one seat.
    if (chosen.size === positions.length) chosen.clear();
    for (const button of picker.children) {
      const pos = button.dataset.pos;
      button.setAttribute("aria-pressed", String(pos === "all" ? !chosen.size : chosen.has(pos)));
    }
    const [first] = chosen;
    $("draw-position-status").textContent = chosen.size === 0 ? "전체 섞기"
      : chosen.size === 1 ? Core.POS_LABEL[first] + " 고정" : chosen.size + "개 섞기";
  }
  for (const pos of ["all", ...positions]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.pos = pos;
    button.textContent = pos === "all" ? "전체" : Core.POS_LABEL[pos];
    button.onclick = () => {
      if (pos === "all") chosen.clear();
      else if (chosen.has(pos)) chosen.delete(pos);
      else chosen.add(pos);
      updatePositions();
    };
    picker.append(button);
  }
  updatePositions();

  function updateSelection() {
    let combos = 0;
    for (const hand of selected) combos += Ranges.comboCount(hand);
    $("draw-selected").textContent = "선택 " + combos + "콤보 · " + (100 * combos / 1326).toFixed(1) + "%";
    $("draw-submit").disabled = !selected.size;
    $("draw-clear").disabled = !selected.size;
    $("draw-undo").disabled = !history.length;
  }

  function mark(hand, on) {
    if (on) selected.add(hand);
    else selected.delete(hand);
    const cell = cells.get(hand);
    cell.classList.toggle("picked", on);
    cell.setAttribute("aria-pressed", String(on));
  }

  function paint(cell) {
    if (!cell || !grid.contains(cell) || !cell.dataset.hand) return;
    const hand = cell.dataset.hand;
    if (selected.has(hand) === stroke.on) return;
    stroke.changed.push(hand);
    mark(hand, stroke.on);
    updateSelection();
  }

  function finishStroke() {
    if (stroke?.changed.length) history.push(stroke);
    stroke = null;
    updateSelection();
  }

  grid.onpointerdown = e => {
    if (graded || stroke || !e.isPrimary || e.button !== 0 || !e.target.dataset.hand) return;
    grid.setPointerCapture(e.pointerId);
    stroke = {id: e.pointerId, on: !selected.has(e.target.dataset.hand), changed: [], x: e.clientX, y: e.clientY};
    paint(e.target);
  };
  // Sample between events so quick strokes don't skip whole cells.
  function extendStroke(e) {
    if (stroke?.id !== e.pointerId) return;
    const dx = e.clientX - stroke.x, dy = e.clientY - stroke.y;
    const steps = Math.ceil(Math.hypot(dx, dy) / 6);
    for (let i = 1; i <= steps; i++)
      paint(document.elementFromPoint(stroke.x + dx * i / steps, stroke.y + dy * i / steps));
    stroke.x = e.clientX;
    stroke.y = e.clientY;
  }
  // A fast paint stroke must not become a fling that consumes the next tap.
  grid.addEventListener("touchmove", e => {
    if (stroke && e.cancelable) e.preventDefault();
  }, {passive: false});
  grid.onpointermove = extendStroke;
  grid.onpointerup = e => {
    if (stroke?.id !== e.pointerId) return;
    extendStroke(e);
    finishStroke();
  };
  grid.onlostpointercapture = grid.onpointercancel = e => {
    if (stroke?.id === e.pointerId) finishStroke();
  };
  grid.onclick = e => {
    // Pointer clicks were handled above. Keyboard and accessibility clicks have detail 0.
    if (graded || stroke || e.detail || !e.target.dataset.hand) return;
    stroke = { on: !selected.has(e.target.dataset.hand), changed: [] };
    paint(e.target);
    finishStroke();
  };
  grid.onkeydown = e => {
    const i = Ranges.HANDS.indexOf(e.target.dataset.hand);
    const step = {ArrowUp: -13, ArrowDown: 13, ArrowLeft: -1, ArrowRight: 1}[e.key];
    if (i < 0 || !step) return;
    e.preventDefault();
    if (step === 1 && i % 13 === 12 || step === -1 && i % 13 === 0) return;
    grid.children[i + step]?.focus({preventScroll: true});
  };
  grid.onfocusin = e => {
    if (!e.target.dataset.hand) return;
    grid.querySelector('[tabindex="0"]')?.setAttribute("tabindex", "-1");
    e.target.tabIndex = 0;
  };
  $("draw-undo").onclick = () => {
    if (graded || stroke || !history.length) return;
    const change = history.pop();
    for (const h of change.changed) mark(h, !change.on);
    updateSelection();
  };
  $("draw-clear").onclick = () => {
    if (graded || stroke || !selected.size) return;
    const changed = [...selected];
    history.push({on: false, changed});
    for (const h of changed) mark(h, false);
    updateSelection();
  };

  const toggleTargets = $("draw-toggle-targets");
  function showTargets(show) {
    toggleTargets.setAttribute("aria-expanded", String(show));
    toggleTargets.textContent = show ? "정답 콤보 가리기" : "정답 콤보 보기";
    const targets = show ? Core.openingTargets(DB, question.stack, scope.value === "all") : null;
    $("draw-seats").replaceChildren(...positions.map(pos => {
      const seat = document.createElement("span");
      seat.textContent = Core.POS_LABEL[pos];
      if (pos === question.spot.hero) seat.setAttribute("aria-current", "true");
      if (targets) {
        const count = document.createElement("b");
        count.textContent = targets[pos];
        seat.append(" ", count);
      }
      return seat;
    }));
  }
  toggleTargets.onclick = () => showTargets(toggleTargets.getAttribute("aria-expanded") !== "true");

  function nextChart() {
    question = Core.drawOpeningChart(DB, stack.value, question?.spot.hero, Math.random, prog.settings.drawPositions);
    const hero = question.spot.hero;
    stroke = null;
    graded = false;
    history.length = 0;
    selected.clear();
    cells.clear();
    grid.replaceChildren();
    for (const h of Ranges.HANDS) {
      const cell = document.createElement("button");
      cell.textContent = h;
      cell.tabIndex = h === "AA" ? 0 : -1;
      cell.dataset.hand = h;
      cell.setAttribute("aria-pressed", "false");
      cell.title = h + " · " + Ranges.comboCount(h) + "콤보";
      cells.set(h, cell);
      grid.append(cell);
    }
    $("draw-mode").textContent = "풀링 오픈 · " + (stack.value === "all" || stack.value.includes("-") ? stack.selectedOptions[0].text : "스택 고정");
    $("draw-hero").textContent = Core.POS_LABEL[hero];
    $("draw-bb").textContent = "유효 " + question.stack + "bb";
    $("draw-instruction").textContent = (hero === "UTG" ? "첫 액션입니다. " : "앞에서 모두 폴드했어요. ") +
      (scope.value === "all" ? "오픈 레이즈와 올인 핸드를 모두 선택하세요." : "올인을 제외한 오픈 레이즈 핸드를 선택하세요.");
    showTargets(false);
    $("draw-legend").textContent = "선택한 핸드가 금색으로 표시돼요.";
    $("draw-result").replaceChildren();
    $("draw-play").classList.remove("graded");
    for (const id of ["draw-result", "draw-next"]) $(id).classList.add("hidden");
    for (const id of ["draw-help", "draw-tip", "draw-submit", "draw-undo", "draw-clear"]) $(id).classList.remove("hidden");
    updateSelection();
    window.scrollTo(0, 0);
    sfx("deal");
  }

  $("draw-form").onsubmit = e => {
    e.preventDefault();
    question = q = pendingFollow = null;
    stageId = Core.CHART_QUIZ.id;
    prog.settings.drawStack = stack.value;
    prog.settings.drawScope = scope.value;
    prog.settings.drawPositions = positions.filter(pos => !chosen.size || chosen.has(pos));
    saveProgress();
    $("stage-label").textContent = Core.CHART_QUIZ.name;
    document.body.classList.add("drawing");
    $("home").classList.add("hidden");
    updateTopbar();
    nextChart();
  };
  $("draw-next").onclick = () => { if (graded) nextChart(); };
  $("draw-submit").onclick = () => {
    if (graded || stroke || !selected.size) return;
    graded = true;
    const g = Core.gradeOpeningChart(question, selected, scope.value === "all");
    Core.record(prog, question, g);
    saveProgress();
    updateTopbar(true);
    sfx(g.errors ? "half" : "right");
    $("draw-play").classList.add("graded");
    for (const cell of cells.values()) cell.disabled = true;
    $("draw-legend").replaceChildren();
    const labels = {hit: "일치", missing: "누락", extra: "초과"};
    for (const [key, label] of Object.entries(labels)) {
      for (const h of g[key]) {
        const cell = cells.get(h);
        cell.className = key;
        cell.title += " · " + label;
        cell.setAttribute("aria-label", cell.title);
      }
      const tag = document.createElement("span");
      tag.className = key;
      tag.textContent = label + " " + ({hit: g.target - g.missed, missing: g.missed, extra: g.excess})[key];
      $("draw-legend").append(tag);
    }
    const result = $("draw-result");
    result.innerHTML = '<h3>' + (g.errors ? "오차 " + g.errors + "콤보" : "완벽해요!") +
      '</h3><strong>' + g.pts + '<small> / 100점</small></strong>' +
      '<p>정답 ' + g.target + '콤보 · ' + (100 * g.target / 1326).toFixed(1) + '%</p>';
    for (const [key, count] of [["missing", g.missed], ["extra", g.excess]]) {
      if (!count) continue;
      const list = document.createElement("details");
      list.open = g[key].length <= 12;
      const heading = document.createElement("summary");
      heading.textContent = labels[key] + " " + count + "콤보";
      list.append(heading, g[key].join(", "));
      result.append(list);
    }
    for (const id of ["draw-help", "draw-tip", "draw-submit", "draw-undo", "draw-clear"]) $(id).classList.add("hidden");
    for (const id of ["draw-result", "draw-next"]) $(id).classList.remove("hidden");
    $("draw-next").scrollIntoView({block:"nearest"});
  };
})();
