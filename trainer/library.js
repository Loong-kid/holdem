// 원본 177개를 모두 참고 가능. 의미 미확정 차트는 퀴즈에 섞지 않는다.
let libraryHand = "AA", libraryReturnFocus = null;
let libraryPath = "first";
const libraryColors = {...MINI_COLORS, fold: "#923d42", value4: "#e0ad46", bluff4: "#8858ba", none: "#112218", unknown: "#34483f"};
function libraryOptions(select, options) {
  select.replaceChildren(...options.map(([value, label]) => {
    const option = document.createElement("option");
    option.value = value; option.textContent = label;
    return option;
  }));
}
function librarySpot() { return DB.byId[$("library-spot").value]; }
// 차트 탐색은 파일명/알파벳순이 아니라 프리플랍 액션 순서로 한다.
function libraryPositionRank(position) {
  const rank = Core.POS_ORDER.indexOf(position);
  return rank < 0 ? Core.POS_ORDER.length : rank;
}
function compareLibrarySpots(a, b) {
  const tables = ["ring", "bvb", "hu"];
  const kinds = ["open", "vs_open", "vs_limp", "rejam", "call_rejam"];
  return libraryPositionRank(a.hero) - libraryPositionRank(b.hero)
    || tables.indexOf(a.table) - tables.indexOf(b.table)
    || kinds.indexOf(a.kind) - kinds.indexOf(b.kind)
    || libraryPositionRank(a.villain) - libraryPositionRank(b.villain)
    || (a.stack?.[0] ?? Infinity) - (b.stack?.[0] ?? Infinity)
    || (a.stack?.[1] ?? Infinity) - (b.stack?.[1] ?? Infinity)
    || a.title.localeCompare(b.title, "ko", { numeric: true })
    || a.id.localeCompare(b.id, "en", { numeric: true });
}
function searchLibrary() {
  const query = $("library-search").value.trim().toLowerCase();
  const current = $("library-spot").value;
  const matches = DB.spots.filter(s => {
    const shared = s.id.startsWith("vs_open/vs_bu_co/") ? "BB vs CO 오픈 공용" : "";
    return `${s.title} ${s.id} ${s.profile || ""} ${shared}`.toLowerCase().includes(query);
  }).sort(compareLibrarySpots);
  libraryOptions($("library-spot"), matches.map((s) => [s.id, s.title]));
  if (matches.some((s) => s.id === current)) $("library-spot").value = current;
  configureLibrary();
}
function configureLibrary() {
  const spot = librarySpot();
  libraryPath = "first";
  $("library-infer").checked = false;
  $("library-paths").replaceChildren();
  $("library-follow").classList.add("hidden");
  $("library-key").textContent = "";
  if (!spot) {
    $("library-grid").replaceChildren(); $("library-detail").replaceChildren(); $("library-combos").replaceChildren();
    $("library-note").textContent = "검색 결과 없음";
    libraryOptions($("library-stack"), []); libraryOptions($("library-size"), []);
    return;
  }
  // Include exact thresholds for reference, without changing quiz sampling.
  const stacks = [];
  if (spot.stack) {
    const [lo, hi] = spot.stack;
    const last = hi === 100 || lo === hi ? hi : hi - 1;
    for (let n = lo; n <= last; n++) stacks.push(n);
  } else stacks.push(null);
  libraryOptions($("library-stack"), stacks.map((n) => [n ?? "", n == null ? "원본 미표기" : `${n}bb`]));
  $("library-stack").disabled = !spot.stack;
  const sizes = spot.open_size != null ? [spot.open_size] : spot.kind === "vs_open" && spot.villain_range_pct == null ? [2, 2.2, 2.3, 2.7, 3] : [null];
  libraryOptions($("library-size"), sizes.map((n) => [n ?? "", n == null ? "원본 미표기 / 해당 없음" : `${n}bb`]));
  $("library-size").disabled = sizes.length === 1;
  $("library-size").closest("label").classList.toggle("hidden", sizes[0] == null);
  const stage = Core.STAGES.find((st) => st.match(spot, "all"));
  const coverage = spot.id === "vs_open/20bb/bb_vs_co" ? "BB vs CO 전용 원본은 20BB 탭만 있어요. 100bb 전용 자료는 없어요."
    : spot.id.startsWith("vs_open/vs_bu_co/") ? "BTN·CO 공용 자료로 100bb 전용 차트는 없어요." : "";
  $("library-note").textContent = [stage ? `퀴즈: ${stage.name}` : "참고 전용 — 상황 의미 확인 전까지 출제 제외",
    spot.profile, spot.review, coverage, !spot.stack ? "스택 미표기: 특정 스택의 정답으로 단정하지 않아요." : ""].filter(Boolean).join(" · ");
  renderLibrary();
}

function showLibraryPaths(spot, initial) {
  const paths = Core.libraryPaths(spot, initial);
  const path = paths.find(p => p.id === libraryPath);
  if (!path) libraryPath = "first";
  const first = {id: "first", label: spot.kind === "vs_open" ? "오픈에 대응" : spot.kind === "open" ? "오픈" : "첫 액션"};
  const buttons = paths.length ? [first, ...paths] : [];
  $("library-paths").replaceChildren(...buttons.map(p => {
    const button = document.createElement("button");
    button.className = "chip";
    button.textContent = p.label;
    button.dataset.path = p.id;
    button.setAttribute("aria-pressed", String(p.id === libraryPath));
    button.onclick = () => {
      libraryPath = p.id;
      renderLibrary();
      $("library-paths").querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    };
    return button;
  }));
  $("library-follow").classList.toggle("hidden", !path);
  $("library-ratio-field").classList.toggle("hidden", !path?.hasSize);
  if (path?.hasSize) $("library-ratio-label").textContent = path.after === "limp" ? "상대 레이즈 크기 (bb)" : "상대 3벳 크기 (내 오픈 배수)";
  return path;
}

function renderLibrary() {
  const spot = librarySpot();
  if (!spot) return;
  const stack = $("library-stack").value === "" ? null : Number($("library-stack").value);
  const size = $("library-size").value === "" ? null : Number($("library-size").value);
  const initial = new Map(Ranges.HANDS.map(hand => [hand, Ranges.resolve(spot, hand, { stack, size })]));
  const path = showLibraryPaths(spot, initial);
  const step = path?.step || "first";
  const infer = $("library-infer").checked;
  const follow = path && Core.libraryResponse(spot, initial, path, {
    stack, size: path.hasSize ? Number($("library-ratio").value) : size, infer,
  });
  const rules = follow?.rules || initial;
  const previous = path?.nested ? "4벳" : path?.after === "limp" ? "림프" : step === "vs4bet" ? "3벳" : spot.kind === "vs_limp" ? "아이솔레이션" : "오픈 레이즈";
  if (follow) {
    const pos = path.pos === "ip" ? "IP · 플랍에서 내가 나중에 행동" : path.pos === "oop" ? "OOP · 플랍에서 내가 먼저 행동" : "";
    const known = [...rules.values()].some(Boolean);
    const conditional = [...rules.values()].some(r => r?.alt?.fold);
    let raises = 0;
    for (const [hand,rule] of rules) raises += (rule?.act.raise || 0) * follow.weights.get(hand) * Ranges.comboCount(hand);
    $("library-follow-note").textContent = [
      pos, previous + " " + follow.total + "콤보 기준", follow.groups.size ? "일반 4벳 합계 " + raises + "콤보" : "",
      !known ? (infer ? "현재 조건에 대응 기록이 없어요." : "현재 조건에서 원본에 명시된 대응이 없어요.") : "",
      infer ? "점선은 맥락 추론을 포함해요." : known ? "원본에 명시된 대응만 집계해요." : "",
      conditional ? "일부 블러프 4벳은 작은 3벳에만 해당해요. 원본에 크기 기준은 없어요." : "",
    ].filter(Boolean).join(" · ");
  }
  $("library-key").textContent = follow
    ? "어두운 칸은 " + previous + " 범위 밖, 빗금은 대응 기록 없음, 두 색 줄무늬는 혼합 전략이에요. 칸을 눌러 원본 표기를 확인하세요."
    : "칸을 누르면 원본 범례와 대응 계획을 볼 수 있어요. 줄무늬는 혼합 전략, 어두운 빈 칸은 현재 조건에 기록 없음." +
      (!$("library-paths").childElementCount && ["open","vs_open"].includes(spot.kind) ? " 이 조건은 원본에 후속 대응이 없어요." : "");
  renderComboSummary($("library-combos"), rules, {step, spot, choices: path ? [] : spot.choices, hand: libraryHand, stack, groups: follow?.groups}, follow?.weights);
  const describe = hand => {
    const rule = rules.get(hand);
    if (follow && !rules.has(hand)) return previous + " 범위 밖";
    if (!rule) return "현재 조건에 기록 없음";
    const type = {value4:"밸류",bluff4:"블러프"}[follow?.groups.get(hand)];
    const inferred = follow ? follow.inferred.has(hand) : rule.src === "inferred";
    return (type ? type + " " : "") + Core.actText(rule.act, step, spot.kind) + (inferred ? " · 맥락 추론" : "");
  };
  $("library-grid").replaceChildren(...Ranges.HANDS.map((hand) => {
    const cell = document.createElement("button");
    const rule = rules.get(hand);
    const actions = (follow && rule ? Object.keys(rule.act) : Ranges.bestActions(rule))
      .map(a => a === "raise" ? follow?.groups.get(hand) || a : a);
    const cls = rule ? actions.length > 1 ? "mix" : actions[0] : follow && !rules.has(hand) ? "none" : "unknown";
    cell.className = cls + (hand === libraryHand ? " me" : "") + (follow?.inferred.has(hand) ? " inferred" : "");
    cell.textContent = hand;
    cell.title = hand + ": " + describe(hand);
    cell.setAttribute("aria-label", cell.title);
    const colors = follow ? libraryColors : MINI_COLORS;
    if (cls !== "unknown") cell.style.background = actions.length > 1
      ? `repeating-linear-gradient(45deg, ${colors[actions[0]]}, ${colors[actions[0]]} 3px, ${colors[actions[1]]} 3px, ${colors[actions[1]]} 6px)`
      : colors[cls];
    cell.onclick = () => { libraryHand = hand; renderLibrary(); };
    return cell;
  }));
  const rule = rules.get(libraryHand);
  const ex = Core.explain(spot, libraryHand);
  const heading = document.createElement("p");
  heading.textContent = `${libraryHand}: ${describe(libraryHand)} — 원본: ${ex.label}`;
  const lines = follow ? [rule?.note, ...Object.values(rule?.alt || {})].filter(Boolean) : ex.lines.concat(rule?.note ? [rule.note] : []);
  const list = document.createElement("ul");
  lines.forEach((line) => { const item = document.createElement("li"); item.textContent = line; list.appendChild(item); });
  $("library-detail").replaceChildren(heading, list);
}
function openLibrary() {
  libraryReturnFocus = document.activeElement;
  $("library-search").value = "";
  searchLibrary();
  if (q && $("home").classList.contains("hidden")) {
    $("library-spot").value = q.spot.id; configureLibrary();
    for (const [id, value] of [["library-stack", q.stack], ["library-size", q.facing]]) {
      if ([...$(id).options].some((o) => o.value === String(value ?? ""))) $(id).value = value ?? "";
    }
    libraryHand = q.hand;
    if (q.step !== "first") {
      const initial = new Map(Ranges.HANDS.map(h => [h, Ranges.resolve(q.spot,h,{stack:q.stack,size:q.facing})]));
      const path = Core.libraryPaths(q.spot,initial).find(p => !p.nested && p.after === (q.after || "raise")
        && p.situation === q.situation && (!p.pos || p.pos === q.pos));
      if (path) libraryPath = path.id;
      if (q.size != null) $("library-ratio").value = String(q.size);
    }
    renderLibrary();
  }
  $("library").classList.remove("hidden");
  $("library-search").focus();
}
function closeLibrary() { $("library").classList.add("hidden"); libraryReturnFocus?.focus(); }
$("library-open").onclick = openLibrary;
$("play-library-open").onclick = openLibrary;
$("library-close").onclick = closeLibrary;
$("library-search").oninput = searchLibrary;
$("library-spot").onchange = configureLibrary;
$("library-stack").onchange = renderLibrary;
$("library-size").onchange = renderLibrary;
libraryOptions($("library-ratio"), [2,2.5,2.8,3,3.2,3.4,3.5,3.8,4,4.2,4.5,5].map(n => [n,String(n)]));
$("library-ratio").value = "2.8";
$("library-ratio").onchange = renderLibrary;
$("library-infer").onchange = renderLibrary;
// 각 선택 항목 위에서 휠을 돌리면 해당 항목만 한 칸씩 변경한다.
function bindLibraryWheel(id) {
  const select = $(id);
  let pending = 0, lastWheel = 0;
  select.closest("label").addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    if (select.disabled || select.options.length < 2) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    const now = performance.now();
    if (now - lastWheel > 180 || Math.sign(pending) !== Math.sign(delta)) pending = 0;
    lastWheel = now;
    pending += delta;
    if (Math.abs(pending) < 40) return; // 트랙패드의 작은 움직임은 모아서 처리
    const next = Math.max(0, Math.min(select.options.length - 1, select.selectedIndex + Math.sign(pending)));
    pending = 0;
    if (next === select.selectedIndex) return;
    select.selectedIndex = next;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }, { passive: false });
}
bindLibraryWheel("library-spot");
bindLibraryWheel("library-stack");

document.addEventListener("keydown", (e) => {
  if ($("library").classList.contains("hidden")) return;
  if (e.key === "Escape") { e.preventDefault(); closeLibrary(); }
  if (e.key === "Tab") {
    const controls = [...$("library").querySelectorAll("button, input, select, summary")].filter((el) => !el.disabled);
    if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
  }
});
