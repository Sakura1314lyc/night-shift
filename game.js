(() => {
  "use strict";

  const root = new URL("./", document.currentScript.src);
  document.querySelector("base").href = root.href;
  const { rooms, pages, tasks, clues, breakers, frequencies, voices, endings: originalEndings } = window.NightShiftData;
  const endings = { ...originalEndings, ...window.NightShiftDeepData.stories };
  const roomById = Object.fromEntries(rooms.map((room) => [room.id, room]));
  const taskIds = Object.keys(tasks);
  const byId = (id) => document.getElementById(id);
  const ui = Object.fromEntries([
    "boot", "resume-button", "workspace", "page-content", "page-kicker", "page-title", "page-description",
    "clock", "system", "system-status", "shift-status", "feedback", "recent-events", "outcome", "end-label",
    "end-title", "end-story", "end-count", "settings", "settings-button", "volume", "volume-value", "mute",
    "gentle", "detail", "detail-title", "detail-body", "scare",
  ].map((id) => [id, byId(id)]));
  const shiftAudio = new window.ShiftAudio();
  const oldKey = "baiyu-night-shift-case-1";
  const shiftKey = "baiyu-night-shift-field-1";
  const settingsKey = "baiyu-night-shift-settings";
  const completedKey = "baiyu-night-shift-last-result";
  const endingsKey = "baiyu-night-shift-endings";
  const preferGentle = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const asset = (name) => 'url("' + new URL("assets/" + name + ".webp", root).href + '")';
  const owns = (item, key) => Object.hasOwn(item, key);
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const pad = (value) => String(value).padStart(2, "0");
  const cameraCode = (id) => "CAM " + pad(rooms.indexOf(roomById[id]) + 1);
  const pick = (items) => items[Math.floor(Math.random() * items.length)];
  const span = (min, max) => min + Math.random() * (max - min);

  function mix(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* Closed storage does not interrupt play. */ }
  }

  const stored = read(settingsKey) || {};
  const preferences = {
    volume: Number.isFinite(stored.volume) ? Math.min(100, Math.max(0, stored.volume)) : 54,
    muted: stored.muted === true,
    gentle: typeof stored.gentle === "boolean" ? stored.gentle : preferGentle,
  };
  const oldEndings = read(endingsKey);
  const seenEndings = new Set(Array.isArray(oldEndings) ? oldEndings.filter((id) => owns(endings, id)) : []);
  let saved = read(shiftKey);
  const oldShift = read(oldKey);
  let route = routeFromLocation();
  let state = null;
  let ending = null;
  let lastFrame = null;
  let saveAt = 0;
  let sceneEffect = null;
  let pending = [];
  let scareUntil = 0;
  let finishesAt = 0;
  let resultQueued = null;
  let nextCue = 0;
  let lastControlAt = 0;
  let roomSince = 0;
  let recentCues = [];

  if (!saved?.caseFile || saved.caseFile.version !== 1 || !Array.isArray(saved.solved)) saved = null;

  function routeFromLocation() {
    const relative = location.pathname.slice(root.pathname.length).replace(/index\.html$/, "").replace(/^\/+|\/+$/g, "");
    return owns(pages, relative) && relative !== "monitor" ? relative : "monitor";
  }

  function routeHref(id) {
    return new URL(pages[id].path || "./", root).href;
  }

  function navigate(id, arg) {
    if (!owns(pages, id)) return;
    if (arg && owns(roomById, arg) && state && !ending) {
      if (id === "building") {
        state.room = arg;
        arrive();
      } else if (id === "monitor") {
        state.camera = arg;
      }
    }
    const changed = id !== route;
    route = id;
    if (changed && state && !ending && id === "building" && !arg) arrive();
    if (changed) history.pushState({ nightShift: id }, "", routeHref(id));
    if (state && (changed || arg)) {
      clearScene();
      roomSince = state.elapsed;
      if (!ending) lastControlAt = state.elapsed;
      setRoomSound();
      save();
    }
    render(changed);
    if (changed) window.scrollTo(0, 0);
  }

  function makeCase() {
    const roomFor = {};
    for (const id of mix(Object.keys(clues))) {
      roomFor[id] = pick(clues[id].rooms.filter((room) => !Object.values(roomFor).includes(room)));
    }
    const cameraSet = mix(rooms.map((room) => room.id)).slice(0, 4);
    const intrusion = pick(["hall", "basement", "stair", "room404", "laundry", "utility"]);
    const slips = mix(["17", "26", "43", "61", "73", "84"]).slice(0, 3);
    return {
      version: 1, roomFor, intrusion, cameraSet,
      falseFeed: pick(cameraSet),
      order: mix(["hall", "archive", "relay"]),
      slips,
      correctSeal: pick(slips),
      side: pick(["a", "b"]),
      frequency: pick(frequencies),
      clockOffset: Math.floor(span(5, 46)),
      paperSet: pick(["门磁存档", "应急通行", "值班移交"]),
    };
  }

  function fresh() {
    return {
      caseFile: makeCase(), elapsed: 0, camera: "lobby", room: "booth",
      visited: [], inspected: [], notes: {}, events: [],
      solved: [], sampled: [], samples: null, heard: [], listened: null, tuned: null,
      breakerAt: 0, quietLine: false, lampOff: false, heat: 0, manifestations: 0, fullCount: 0,
      nextScare: span(16000, 26500), discoveries: {},
      fieldText: "", radioText: "", paperText: "", deep: deepShift.fresh(),
    };
  }

  function restore(snapshot) {
    const clean = fresh();
    const merged = { ...clean, ...snapshot, deep: deepShift.restore(snapshot.deep, clean.deep) };
    if (!owns(roomById, merged.room)) merged.room = clean.room;
    if (!owns(roomById, merged.camera)) merged.camera = clean.camera;
    if (!Number.isFinite(merged.elapsed)) merged.elapsed = 0;
    merged.events = Array.isArray(merged.events) ? merged.events.slice(0, 36) : [];
    merged.solved = merged.solved.filter((id) => owns(tasks, id));
    return merged;
  }

  function migrate(snapshot) {
    const next = fresh();
    next.elapsed = Number.isFinite(snapshot.elapsed) ? snapshot.elapsed : 0;
    next.nextScare += next.elapsed;
    if (snapshot.stage >= 6) next.solved.push("power");
    if (snapshot.stage >= 7) next.solved.push("dossier");
    if (snapshot.stage >= 8 && snapshot.verifiedTape) next.solved.push("tape");
    if (snapshot.stage >= 9) next.solved.push("radio");
    if (snapshot.stage >= 10 && snapshot.exitRecorded) next.solved.push("feed");
    next.notes.legacy = {
      title: "旧终端移交记录", room: "booth",
      text: "应急终端接收了 " + next.solved.length + " 项此前的查验。未查验的线路已经重新分配。",
    };
    return next;
  }

  function begin(kind) {
    if (ui.settings.open) ui.settings.close();
    if (ui.detail.open) ui.detail.close();
    ending = null;
    if (kind === "mute") preferences.muted = true;
    if (kind === "gentle") preferences.gentle = true;
    const resumed = kind === "resume" && (saved || oldShift?.stage >= 5);
    state = resumed ? saved ? restore(saved) : migrate(oldShift) : fresh();
    if (!resumed || !saved) write(oldKey, null);
    ui.scare.hidden = true;
    scareUntil = 0;
    finishesAt = 0;
    resultQueued = null;
    pending = [];
    recentCues = [];
    roomSince = lastControlAt = state.elapsed;
    nextCue = state.elapsed + span(4900, 8500);
    clearScene();
    applySettings();
    shiftAudio.unlock();
    syncAudio();
    setRoomSound();
    updateFeedback(resumed ? "值守记录已恢复。你可以从任何页面继续。" : "今晚有三条深层调查。可以先下回水层，或去四楼敲门。");
    if (route === "building") arrive();
    log(resumed ? "备用记录已接入。" : "工号 041 签到，夜班开始。");
    shiftAudio.effect("confirm");
    if (!preferences.muted) warmVoices();
    warmEncounters();
    save();
    render();
    ui["page-title"].focus({ preventScroll: true });
  }

  async function warmVoices() {
    for (const voice of [voices.original, voices.duplicate, voices.outside, window.NightShiftDeepData.recordings.witness]) {
      await shiftAudio.loadVoice(voice.file);
    }
  }

  let artWarm = false;
  function warmEncounters() {
    if (artWarm) return;
    artWarm = true;
    const files = ["threshold", "rain-glass", "visitor", "ceiling-face", "wet-eye", "mask", "panel-hand", "copier-face",
      "tenant-glass", "return-face", "sub-fingers", "handset-face"];
    function warmNext() {
      if (!files.length) return;
      const img = new Image();
      img.onload = img.onerror = warmNext;
      img.src = new URL("assets/" + files.shift() + ".webp", root);
    }
    warmNext();
  }

  function save() {
    if (!state || ending) return;
    saved = state;
    write(shiftKey, state);
    saveAt = state.elapsed + 5000;
  }

  function paused() {
    return document.hidden || ui.settings.open;
  }

  function syncAudio() {
    shiftAudio.mix({
      volume: preferences.volume / 100, muted: preferences.muted, gentle: preferences.gentle,
      paused: !state || Boolean(ending) || paused(),
    });
  }

  function applySettings() {
    document.body.toggleAttribute("data-gentle", preferences.gentle);
    ui.volume.value = preferences.volume;
    ui["volume-value"].value = preferences.volume + "%";
    ui.mute.checked = preferences.muted;
    ui.gentle.checked = preferences.gentle;
    write(settingsKey, preferences);
    syncAudio();
  }

  function timeText() {
    if (ending) return endings[ending].time;
    if (sceneEffect?.rewind) return "02:17:00";
    const total = 8220 + Math.floor((state?.elapsed || 0) / 615);
    return pad(Math.floor(total / 3600) % 24) + ":" + pad(Math.floor(total / 60) % 60) + ":" + pad(total % 60);
  }

  function log(message, urgent = false) {
    if (!state) return;
    state.events.unshift({ time: timeText().slice(0, 5), message, urgent });
    state.events.length = Math.min(36, state.events.length);
    repaintEvents();
  }

  function updateFeedback(message) {
    ui.feedback.textContent = message;
  }

  function contextRoom() {
    const extra = deepShift.current(route);
    if (extra) return extra;
    if (route === "building") return state.room;
    if (route === "monitor") return state.camera;
    if (route === "archive") return "archive";
    if (route === "maintenance") return "switchroom";
    return "booth";
  }

  function setRoomSound() {
    if (!state) return;
    const index = deepShift.current(route) ? deepShift.audioRoom(route) : rooms.indexOf(roomById[contextRoom()]);
    shiftAudio.room(index, Math.floor(Math.min(7, state.heat)));
  }

  function arrive() {
    const room = roomById[state.room];
    state.fieldText = room.entrance;
    if (!state.visited.includes(room.id)) state.visited.push(room.id);
  }

  function button(id, title, arg = "", opts = {}) {
    const stateAttrs = typeof opts.pressed === "boolean" ? ' aria-pressed="' + opts.pressed + '"' : "";
    const flags = (opts.disabled ? " disabled" : "") + (opts.risk ? " data-risk" : "") + stateAttrs;
    return '<button class="' + (opts.className || "action-button") + '" type="button" data-command="' + id
      + '" data-arg="' + escape(arg) + '"' + flags + ">" + title + "</button>";
  }

  function link(page, title, room = "") {
    const roomAttr = room ? ' data-arg="' + escape(room) + '"' : "";
    return '<a class="secondary" data-page="' + page + '" href="' + routeHref(page) + '"' + roomAttr + ">" + title + "</a>";
  }

  function section(title, meta, content, className = "") {
    return '<section class="main-card ' + className + '"><div class="card-top"><h2>' + title + "</h2>"
      + (meta ? "<span>" + meta + "</span>" : "") + "</div>" + content + "</section>";
  }

  function eventList(entries) {
    if (!entries.length) return '<p>这一班的记录还没写下。</p>';
    return '<ol class="event-list">' + entries.map((entry) => '<li' + (entry.urgent ? ' class="urgent"' : "") + "><time>"
      + escape(entry.time) + "</time><span>" + escape(entry.message) + "</span></li>").join("") + "</ol>";
  }

  function repaintEvents() {
    if (!state) return;
    ui["recent-events"].innerHTML = '<h2>最近动静</h2>' + eventList(state.events.slice(0, 5));
    const ledger = byId("ledger-events");
    if (ledger) ledger.innerHTML = eventList(state.events);
  }

  function render(moved = false) {
    const page = pages[route];
    document.body.dataset.page = route;
    document.querySelector(".skip").href = location.href.split("#")[0] + "#main";
    document.title = "夜班交接 · " + page.name;
    ui["page-kicker"].textContent = state ? "白榆公寓 · 工号 041" : "白榆公寓夜间值守记录";
    ui["page-title"].innerHTML = route === "monitor" && !state ? "夜班<span>交接</span>" : escape(page.name);
    ui["page-description"].textContent = state || route !== "monitor" ? page.description : "凌晨 02:17，上一班的椅子还抵在门后。";
    ui.boot.hidden = Boolean(state);
    ui["resume-button"].hidden = !(saved || oldShift?.stage >= 5);
    ui.outcome.hidden = !ending || route === "logbook";
    ui.workspace.hidden = !state || Boolean(ending && route !== "logbook");
    if (!ui.system.hasAttribute("data-alarm")) {
      ui["system-status"].textContent = ending ? "交接记录已封存" : state ? "本班终端在线" : "值守终端待机";
    }
    ui.clock.textContent = timeText();
    for (const item of document.querySelectorAll("nav [data-page]")) {
      if (item.dataset.page === route) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    if (!ui.workspace.hidden) {
      const active = document.activeElement;
      const focusId = active?.dataset.command;
      const focusArg = active?.dataset.arg;
      const preserve = ui["page-content"].contains(active) && Boolean(focusId);
      const views = { monitor: renderMonitor, building: renderBuilding, archive: renderArchive,
        maintenance: renderMaintenance, dispatch: renderDispatch, logbook: renderLogbook };
      ui["page-content"].innerHTML = views[route] ? views[route]() : deepShift.render(route);
      if (preserve && !moved) {
        Array.from(ui["page-content"].querySelectorAll("button:enabled")).find((item) =>
          item.dataset.command === focusId && item.dataset.arg === focusArg)?.focus({ preventScroll: true });
      }
      renderStatus();
      repaintEvents();
      paintScene();
    }
    if (moved) ui["page-title"].focus({ preventScroll: true });
  }

  function renderStatus() {
    const done = state.solved.length;
    const check = taskIds.map((key) => '<li><b aria-hidden="true">' + (state.solved.includes(key) ? "✓" : "·") + '</b><a data-page="'
      + tasks[key].page + '" href="' + routeHref(tasks[key].page) + '">' + tasks[key].title
      + (state.solved.includes(key) ? '<span class="visually-hidden">（已核实）</span>' : "") + "</a></li>").join("");
    ui["shift-status"].innerHTML = '<div class="card-top"><h2>独立查验</h2><span>' + done + ' / ' + taskIds.length
      + '</span></div><div class="progress-track" aria-hidden="true" style="--coverage:' + done / taskIds.length * 100
      + '%"><div></div></div><p>任选两项即可从备用出口离岗。</p><ul class="checklist">' + check + "</ul>" + deepShift.leads();
  }


  function scene(room, status = "现场照明", compact = false, code = cameraCode(room.id)) {
    const style = "--room-image:" + asset(room.image) + ";--room-position:" + room.position;
    return '<figure class="scene' + (compact ? " compact-scene" : "") + '" data-room="' + room.id
      + '" style="' + escape(style) + '"><div class="scene-image"></div><div class="scene-shadow"></div>'
      + '<div class="scene-trace"></div><div class="scene-lines"></div><div class="scene-grain"></div>'
      + '<div class="scene-overlay scene-top"><span>' + escape(code)
      + '</span><span class="rec"><i></i> ' + status + '</span></div><div class="scene-message" hidden></div>'
      + '<figcaption class="scene-overlay scene-bottom"><span>' + room.name + "</span><span>" + room.floor + "</span></figcaption></figure>";
  }

  function already(id) {
    return state.solved.includes(id);
  }

  function clueTip(id) {
    const note = state.notes[id];
    if (note) return '<div class="field-reading">' + escape(note.text) + "</div>";
    return '<p>可以先解题，也可以去楼层巡查找' + clues[id].title + "。</p>";
  }

  function renderMonitor() {
    const room = roomById[state.camera];
    const choices = rooms.map((item) => button("camera", "<small>" + cameraCode(item.id) + "</small>" + item.name,
      item.id, { pressed: state.camera === item.id, className: "action-button" })).join("");
    const sampled = state.samples?.room === room.id;
    const packet = sampled ? '<div class="packet"><strong>' + cameraCode(room.id)
      + ' · 最近三帧</strong><p>' + state.samples.times.map(escape).join("　→　") + "</p></div>" : "";
    const controls = button("sample", "读取最近三帧", room.id)
      + button("mark-feed", already("feed") ? "已定位循环源" : "标记这路在循环", room.id, {
        disabled: already("feed") || !state.sampled.includes(room.id),
      }) + link("building", "去现场查看", room.id);
    return section("实时画面", "开放 " + rooms.length + " 路", scene(room, "REC")
      + '<div class="camera-grid" aria-label="切换摄像头">' + choices + '</div><div class="panel-footer">'
      + '<div class="controls">' + controls + "</div>" + packet + "</div>", "scene-card")
      + section("监控对时", already("feed") ? "已核实" : "待查",
        '<p>循环画面会在第三帧回到原点。任何机位都可以取样。</p>' + clueTip("feed"));
  }

  function renderBuilding() {
    const floors = ["RF", "4F", "1F", "B1"];
    const map = floors.map((floor) => '<div class="floor"><h3>' + floor + '</h3><div class="rooms">'
      + rooms.filter((room) => room.floor === floor).map((room) => {
        const found = Object.values(state.notes).some((note) => note.room === room.id && note.field === true);
        const status = found ? "已取得线索" : state.visited.includes(room.id) ? "已到访" : "可巡查";
        return '<button class="room-card" type="button" data-command="visit" data-arg="' + room.id + '" aria-pressed="'
          + (room.id === state.room) + '"' + (found ? " data-evidence" : "") + ">" + room.name + "<small>" + status + "</small></button>";
      }).join("") + "</div></div>").join("");
    const room = roomById[state.room];
    const clueId = Object.keys(clues).find((id) => state.caseFile.roomFor[id] === room.id);
    const clueAction = clueId
      ? button("field-clue", state.notes[clueId] ? "复看" + clues[clueId].title : "检查这里留下的" + clues[clueId].title, clueId)
      : "";
    const choices = room.hotspots.map(([id, label]) => button("inspect", label, id)).join("")
      + button("lamp", state.lampOff ? "开手电" : "关手电", "", { pressed: state.lampOff });
    const extra = room.id === "rooftop" || room.id === "booth" ? link("dispatch", "前往调度台")
      : room.id === "archive" ? link("archive", "打开档案终端")
      : room.id === "switchroom" ? link("maintenance", "打开维修终端")
        : room.id === "stair" ? button("finish", "从备用楼梯离岗", "relieved", { disabled: state.solved.length < 2 || Boolean(resultQueued) }) : "";
    return section("楼层图", state.visited.length + " / " + rooms.length + " 到访",
      '<div class="room-map">' + map + "</div>")
      + section(room.name, room.floor, scene(room, "现场")
        + '<div class="panel-footer"><div class="field-reading" id="field-reading">' + escape(state.fieldText || room.entrance)
        + '</div><div class="controls">' + choices + clueAction + extra + deepShift.entryLink(room.id) + "</div></div>", "scene-card");
  }

  function renderArchive() {
    const room = roomById.archive;
    const slips = state.caseFile.slips.map((id, index) =>
      button("check-slip", "<small>交接 " + String.fromCharCode(65 + index) + " 联</small><br>铅封末号 " + id,
        id, { disabled: already("dossier") })).join("");
    const notes = state.paperText ? '<div class="field-reading">' + escape(state.paperText) + "</div>" : "";
    const tapes = ["a", "b"].map((id) => button("listen", "回听 " + id.toUpperCase() + " 面", id,
      { pressed: state.listened === id })).join("");
    const playback = state.listened
      ? '<div class="recording"><strong>磁带 ' + state.listened.toUpperCase() + " 面</strong><p>"
        + escape(track(state.listened).text) + "</p></div>"
      : "";
    const votes = ["a", "b"].map((id) => button("trust", "确认 " + id.toUpperCase() + " 面是原带", id, {
      disabled: already("tape") || state.heard.length < 2,
    })).join("");
    return section("归档桌", "纸本 / 磁带", scene(room, "低照度", true), "scene-card photo-only")
      + section("被调包的底单", already("dossier") ? "已核实" : "待查",
        "<p>三份同工号的底单刚从机器出来。核对背面的铅封末号。</p>" + clueTip("dossier")
        + notes + '<div class="puzzle-options">' + slips + "</div>")
      + section("同声磁带", already("tape") ? "已核实" : "待查",
        "<p>两面像是同一个人录的。对照它们要求你做的事，找出原录音。</p>"
        + '<div class="controls">' + tapes + "</div>" + playback + '<div class="controls vote">' + votes + "</div>") + deepShift.cabinet();
  }

  function renderMaintenance() {
    const done = already("power");
    const completed = state.caseFile.order.slice(0, done ? 3 : state.breakerAt);
    const controls = Object.entries(breakers).map(([id, label]) => button("breaker", label + (completed.includes(id) ? " · 已合闸" : ""),
      id, { disabled: done || completed.includes(id), risk: id === "intercom" })).join("");
    return section("备用配电屏", "应急", scene(roomById.switchroom, "低照度", true), "scene-card photo-only")
      + section("恢复应急回路", done ? "已核实" : "待查",
        "<p>三路需要依次合闸。保险跳开后可以重新尝试。</p>" + clueTip("power")
        + '<p class="breaker-state">已恢复 ' + completed.length + ' / 3 路</p><div class="puzzle-options">' + controls + "</div>")
      + section("楼内回声线路", state.quietLine ? "已隔离" : "接通中",
        "<p>隔离它会让门口安静一阵。你仍然可以巡查并使用异地外线。</p>"
        + '<div class="controls">' + button("isolate", state.quietLine ? "回声线路已隔离" : "隔离楼内回声", "", { disabled: state.quietLine }) + "</div>");
  }

  function renderDispatch() {
    const channels = frequencies.map((freq) => button("tune", freq + " MHz", freq, { pressed: state.tuned === freq })).join("");
    const enough = state.solved.length >= 2;
    const outside = already("radio");
    const ready = resultQueued !== null;
    const dial = button("probe-line", "试听信号", "", { disabled: !state.tuned || outside })
      + button("connect", "锁定并接通", "", { disabled: !state.tuned || outside });
    const routeChoices = button("finish", "走备用楼梯离开", "relieved", { disabled: !enough || ready })
      + button("finish", "发底稿，请外线见证", "witnessed", { disabled: !outside || state.solved.length < 3 || ready })
      + button("finish", "使用系统签收", "filed", { disabled: !enough || ready, risk: true })
      + button("finish", "直接给门外的人开门", "replaced", { disabled: ready, risk: true });
    return section("外线调度屏", "远端待命", scene(roomById.booth, "室内", true), "scene-card photo-only")
      + section("异地联络", outside ? "已核实" : "待查", "<p>同一根天线上有四路声音。最响的回声来自楼内。</p>"
        + clueTip("radio") + '<div class="puzzle-options frequency-options">' + channels + "</div>"
        + '<div class="controls vote">' + dial + "</div>" + (state.radioText ? '<div class="recording"><strong>频道回应</strong><p>'
          + escape(state.radioText) + "</p></div>" : ""))
      + section("门禁与离岗", ready ? "正在交接" : "门锁闭合",
        "<p>任选两项查验即可走备用出口。接通外线并完成至少三项，可请楼外的人见证。</p>"
        + '<div class="controls">' + button("peephole", "查看门外") + link("building", "巡查值班室", "booth") + "</div>"
        + '<div class="puzzle-options">' + routeChoices + "</div>" + deepShift.exitOptions());
  }

  function renderLogbook() {
    const items = Object.values(state.notes);
    const notes = items.length ? '<dl class="notes-list">' + items.map((item) => "<div><dt>" + escape(item.title)
      + "</dt><dd>" + escape(item.text) + "</dd>" + (item.field && owns(roomById, item.room)
        ? '<dd>' + link("building", "回到" + escape(roomById[item.room].name), item.room) + "</dd>" : "") + "</div>").join("") + "</dl>"
      : "<p>这班还没抄录线索。可以去不同楼层现场检查。</p>";
    const opening = ending ? section("本班交接", "已封存",
      "<p>" + escape(endings[ending].title) + ' · 已见结局 ' + seenEndings.size + " / " + Object.keys(endings).length + "</p>"
      + '<div class="controls">' + button("restart", "接下一班", "", { className: "primary" }) + "</div>") : "";
    return opening + '<div class="logbook-grid">' + section("抄录线索", String(items.length), notes)
      + section("本班完整记录", "终端日志", '<div id="ledger-events">' + eventList(state.events) + "</div>") + "</div>"
      + (ending ? "" : section("继续巡查", "", '<div class="controls">' + link("building", "打开楼层图")
        + link("monitor", "回监控台") + link("dispatch", "前往调度台") + "</div>"));
  }


  function addNote(key, title, text, room, field = false) {
    state.notes[key] = { title, text, room, field };
    save();
  }

  function complete(id, message) {
    if (already(id)) return;
    state.solved.push(id);
    log(message);
    updateFeedback(message);
    shiftAudio.effect("confirm");
    save();
    render();
  }

  function pickup(id) {
    if (!owns(clues, id) || state.caseFile.roomFor[id] !== state.room) return;
    const file = state.caseFile;
    const room = roomById[state.room];
    const messages = {
      feed: "离线副盘检查范围：" + file.cameraSet.map(cameraCode).join("、") + "。其中一路每三帧回到原点。",
      dossier: "本班真底单的铅封末两位：" + file.correctSeal + "。章印在纸背，复写件没有压痕。",
      power: "应急合闸次序：" + file.order.map((key) => breakers[key]).join(" → ") + "。旧对讲已经报废，跳过。",
      radio: "本班备案的外线：" + file.frequency + " MHz。功放里最响的回声是楼内回送。",
    };
    if (!state.notes[id]) {
      addNote(id, clues[id].title, messages[id], room.id, true);
      log("在" + room.name + "抄下" + clues[id].title + "。");
      shiftAudio.effect("paper");
    }
    state.fieldText = messages[id];
    updateFeedback("已记下" + clues[id].title + "，之后可在值守记录里复看。");
    save();
    render();
  }

  const fieldVisuals = {
    "room404:tv": { trace: "reflection", image: "hall", message: "黑屏在重播你经过走廊时的画面。" },
    "laundry:washer": { trace: "reflection", image: "panel-hand", message: "滚筒转完一圈后，玻璃上多了一块指印。" },
    "utility:hatch": { distortion: "dark", message: "照明射进检修口。深处的东西挡住了回光。" },
    "booth:chair": { distortion: "hold", message: "你推回椅子，监控画面里的那把仍然挡着门。" },
    "lobby:boxes": { trace: "reflection", image: "copier-face", message: "某个投递格的玻璃里映着一张没有姓名的工牌照。" },
    "rooftop:rain": { trace: "reflection", image: "rain-glass", message: "玻璃上那道水痕向上积成了一小片。" },
    "stair:rail": { distortion: "zoom", message: "手电打到下方时，扶手还在轻微地晃。" },
  };

  function switchLamp() {
    state.lampOff = !state.lampOff;
    if (state.lampOff) {
      state.heat = Math.max(0, state.heat - 0.35);
      updateFeedback("手电熄灭。靠听声也能继续巡查。");
    } else {
      updateFeedback("手电照到近处。墙角的阴影往外缩了一点。");
    }
    shiftAudio.effect("switch");
    save();
    render();
  }

  function inspect(id) {
    const room = roomById[state.room];
    const action = room.hotspots.find(([key]) => key === id);
    if (!action) return;
    const [, label, report, sound] = action;
    const mark = room.id + ":" + id;
    const first = !state.inspected.includes(mark);
    if (first) {
      state.inspected.push(mark);
      state.heat = Math.min(12, state.heat + .72);
      addNote(mark, room.name + " · " + label, report, room.id);
      log(room.name + "留下了一条观察。");
    }
    state.fieldText = report;
    updateFeedback(label + " · 观察已记录。");
    shiftAudio.effect(sound);
    if (first && owns(fieldVisuals, mark)) sceneCue({ ...fieldVisuals[mark], duration: 4400 });
    if (id === "peephole") showPeephole();
    if (first && room.id === state.caseFile.intrusion) {
      later(span(2300, 4800), () => {
        if (contextRoom() !== room.id || route !== "building") return;
        shiftAudio.effect("breath");
        state.discoveries[room.id] = state.discoveries[room.id] ? "near" : "far";
        sceneCue({ message: "光落下之后，这里多出了一道影子。", duration: 3800 });
      });
    }
    save();
    render();
  }

  function collectFrames(room) {
    if (!owns(roomById, room) || room !== state.camera) return;
    const looping = room === state.caseFile.falseFeed;
    const offset = (state.caseFile.clockOffset + rooms.indexOf(roomById[room])) % 50;
    const base = 137 * 60 + offset;
    const number = (seconds) => pad(Math.floor(seconds / 3600)) + ":" + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
    state.samples = { room, times: [base, base + 1, base + (looping ? 0 : 2)].map(number) };
    if (!state.sampled.includes(room)) state.sampled.push(room);
    updateFeedback("三帧已取样。对照第一帧和第三帧的时码。");
    shiftAudio.effect(looping ? "rewind" : "switch");
    sceneCue({ distortion: looping ? "hold" : "zoom", duration: 2200,
      message: looping ? "灯灭过一次。画面却回到了灯亮那一帧。" : "三帧时间连续，拾音器里还有远处的风。" });
    save();
    render();
  }

  function flagFeed(room) {
    if (already("feed") || !state.sampled.includes(room) || !owns(roomById, room)) return;
    if (room !== state.caseFile.falseFeed) {
      updateFeedback(cameraCode(room) + " 的时码连续。可以继续查其他机位。");
      shiftAudio.effect("switch");
      log("排除了" + cameraCode(room) + " 的循环。");
      return;
    }
    addNote("verified-feed", "已保存的对时副盘", cameraCode(room) + "：" + roomById[room].name
      + "。第三帧回到了第一帧。已把原始数据保留到桌面。", room);
    complete("feed", "定位了循环监控。轮播列表仍可访问。");
  }

  function checkSlip(seal) {
    if (already("dossier") || !state.caseFile.slips.includes(seal)) return;
    shiftAudio.effect("paper");
    if (seal !== state.caseFile.correctSeal) {
      state.paperText = "纸背很平。工号相同，但底部的压印是印上去的。";
      state.heat = Math.min(12, state.heat + .2);
      updateFeedback("这份是复印件。把它放回原位，再查另一份。");
      sceneCue({ message: "纸背还印着一把椅子。", distortion: "hold", duration: 2500 });
      log("验出铅封末号 " + seal + " 是伪造的。", true);
      save();
      render();
      return;
    }
    state.paperText = "纸背有真实压痕，左上角抄着" + state.caseFile.paperSet + "。";
    addNote("verified-paper", "已验真的交接底单",
      "铅封 " + seal + "；记有紧急出口权限。右上抄着 " + state.caseFile.frequency + " MHz。", "archive");
    complete("dossier", "原始底单已封进值班袋。");
  }

  function track(side) {
    return side === state.caseFile.side ? voices.original : voices.duplicate;
  }

  function play(voice) {
    state.lastVoiceAt = state.elapsed;
    shiftAudio.speak(voice.file, voice.pan);
  }

  function listen(side) {
    if (side !== "a" && side !== "b") return;
    const voice = track(side);
    state.listened = side;
    if (!state.heard.includes(side)) state.heard.push(side);
    play(voice);
    updateFeedback(state.heard.length === 2 ? "两面都有存档。对照内容，标出原带。"
      : "本面已记录。可以翻到另一面比较。");
    if (voice === voices.duplicate) {
      sceneCue({ message: "另一口气先半拍进入了话筒。", duration: 4700 });
    }
    save();
    render();
  }

  function identifyTape(side) {
    if (already("tape") || state.heard.length < 2 || (side !== "a" && side !== "b")) return;
    if (side !== state.caseFile.side) {
      updateFeedback("这面带的证词与纸面守则冲突。核对后可以重新归档。");
      log("录音上的工号比说话声先出现。", true);
      shiftAudio.effect("rewind");
      return;
    }
    addNote("verified-tape", "原始磁带", side.toUpperCase() + " 面留有手写日期。"
      + "原声要求使用纸本频段，遇到回声时要保持沉默。", "archive");
    complete("tape", "真录音已标注，复写声道已分离。");
  }

  function toggleBreaker(id) {
    if (!owns(breakers, id) || already("power")) return;
    const order = state.caseFile.order;
    shiftAudio.effect("breaker");
    if (order[state.breakerAt] !== id) {
      state.breakerAt = 0;
      updateFeedback("保险跳了，三路已复位。可以再对照巡检卡尝试。"
        + (id === "intercom" ? " 旧对讲接通时，有人把话筒拿起来了。" : ""));
      sceneCue({ distortion: "dark", duration: 1450, message: "应急电表仍然显示出一笔负载。" });
      log(id === "intercom" ? "旧对讲在没通电时仍能摘机。" : "复位顺序不符，断路器回弹。", true);
      save();
      render();
      return;
    }
    state.breakerAt++;
    if (state.breakerAt === order.length) {
      addNote("verified-power", "已验真的应急回路", "走廊灯、档案灯和监控总机已按巡检卡顺序合闸。", "switchroom");
      complete("power", "应急灯依次亮起。备用楼梯有照明了。");
      return;
    }
    updateFeedback("已恢复 " + state.breakerAt + " 路。剩下的按维修顺序合闸。");
    save();
    render();
  }

  function isolate() {
    if (state.quietLine) return;
    state.quietLine = true;
    state.heat = Math.max(0, state.heat - 2.5);
    shiftAudio.effect("relay");
    log("隔离了楼内回声线路。");
    updateFeedback("值班室里只剩风扇和雨声。");
    save();
    render();
  }

  function tune(frequency) {
    if (!frequencies.includes(frequency)) return;
    state.tuned = frequency;
    state.radioText = "";
    shiftAudio.radio(frequencies.indexOf(frequency), false);
    updateFeedback("已转到 " + frequency + " MHz，可以试听或锁定。");
    save();
    render();
  }

  function checkRadio(lock = false) {
    if (!state.tuned || already("radio")) return;
    const clear = state.tuned === state.caseFile.frequency;
    shiftAudio.radio(frequencies.indexOf(state.tuned), clear);
    if (clear) {
      play(voices.outside);
      state.radioText = voices.outside.text;
    } else {
      if (lock || Math.random() < .5) play(voices.mimic);
      state.radioText = lock ? voices.mimic.text : "声音很近。中央声道拾取到一个与远端同步的回声。";
    }
    if (lock && clear) {
      addNote("verified-radio", "异地联络存根", state.tuned + " MHz 已应答。远端值守员要求留一份纸本或离线记录。", "booth");
      complete("radio", "外线已接通。它听得到雨之外的声音。");
    } else {
      updateFeedback(lock ? "这路回送来自公寓里，外线仍可重试。" : "可以对照回送声和记下的频率。");
      if (lock) {
        log("楼内回送源试图用同一工号应答。", true);
        sceneCue({ message: "发射端：值班室内。", duration: 4300 });
      }
      save();
      render();
    }
  }

  function showPeephole() {
    if (ui.detail.open || ending) return;
    const image = state.discoveries.booth ? "threshold" : "service-stair";
    ui["detail-title"].textContent = "门外猫眼";
    ui["detail-body"].innerHTML = '<div class="lens" style="--lens:' + escape(asset(image)) + '"></div>'
      + '<p id="peephole-note">声控灯只照到半面墙。门外没有人应答。</p>';
    ui.detail.showModal();
    const when = state.elapsed;
    later(span(2500, 5700), () => {
      const note = byId("peephole-note");
      if (!note || !ui.detail.open || state.lastPeek !== when) return;
      note.textContent = "猫眼的玻璃内侧起了雾。有人在另一头把手指贴上去。";
      note.previousElementSibling.style.setProperty("--lens", asset("threshold"));
      shiftAudio.effect("knock");
      if (!preferences.gentle && canManifest() && Math.random() < .58) manifest("lens");
    });
    state.lastPeek = when;
  }

  function scheduleEnding(id) {
    if (!owns(endings, id) || resultQueued) return;
    if ((id === "shelter" || id === "voided") && !deepShift.canEnd(id)) return;
    if ((id === "filed" || id === "relieved") && state.solved.length < 2) return;
    if (id === "witnessed" && (!already("radio") || state.solved.length < 3)) return;
    resultQueued = id;
    finishesAt = state.elapsed + (id === "voided" ? 8300 : 3000);
    const spooky = id === "replaced" || id === "filed";
    shiftAudio.effect(spooky ? "key" : "paper");
    if (id === "replaced") {
      updateFeedback("锁舌退回去。门外的人和你一起往后退了一步。");
      sceneCue({ distortion: "dark", message: "终端发现另一份 041 登录记录。", duration: 3000 });
    } else if (id === "filed") {
      updateFeedback("签名笔自己动了。落款的工号排在明天。");
      sceneCue({ distortion: "hold", trace: "reflection", image: "copier-face", duration: 2700 });
    } else if (id === "shelter") {
      updateFeedback("两盏灯沿楼梯向下。你们在最后一级听见楼上又响了一次铃。");
      shiftAudio.effect("water-step");
    } else if (id === "voided") {
      play(window.NightShiftDeepData.recordings.whole);
      sceneCue({ rewind: true, trace: "reflection", image: "return-face", message: "空工号正在覆盖 041。", duration: 8050 });
      updateFeedback("机座写入了空工号。开门的人晚了一步。");
    } else {
      updateFeedback(id === "witnessed" ? "楼外的人确认收到时间、地点和工号。" : "照明一路亮到出口。门缝下面能看到雨。");
    }
    render();
  }

  function endNow() {
    ending = resultQueued;
    resultQueued = null;
    finishesAt = 0;
    seenEndings.add(ending);
    write(endingsKey, [...seenEndings]);
    write(shiftKey, null);
    saved = null;
    ui.scare.hidden = true;
    if (ui.detail.open) ui.detail.close();
    log(endings[ending].label, ending !== "relieved");
    write(completedKey, { result: ending, record: state });
    updateEndingCopy();
    syncAudio();
    render();
    (route === "logbook" ? ui["page-title"] : ui["end-title"]).focus();
  }

  function updateEndingCopy() {
    ui["end-label"].textContent = endings[ending].label;
    ui["end-title"].textContent = endings[ending].title;
    ui["end-story"].textContent = endings[ending].story;
    ui["end-count"].textContent = "已见结局 " + seenEndings.size + " / " + Object.keys(endings).length
      + " · 回水层已勘查 " + state.deep.below.visited.length + " 处 · 证物 " + state.deep.items.length + " 件";
  }


  const incidents = [
    { id: "return-water", sound: "water-near", trace: "reflection", image: "sub-fingers", line: "积水消去后仍有一道水线沿着栅栏抬起来。", allow: () => route === "below" && state.deep.below.entered },
    { id: "sluice", sound: "under-pump", distortion: "dark", line: "泵停了，水槽还沿着管壁发响。", note: "回水层出现配电之外的水声。", allow: (room) => room.startsWith("sub-") },
    { id: "tenant-echo", sound: "knock", trace: "reflection", image: "handset-face", line: "两扇门同时贴近了锁。应答里只有一个人的呼吸。", allow: (room) => room.startsWith("resident-") },
    { id: "spliced", sound: "rewind", trace: "reflection", image: "return-face", line: "走带机掉下一截已经录完的空白。", allow: (room) => room === "workbench" },
    { id: "steps", sound: "footsteps", line: "拾音器录到三步。第四步落在离话筒最近的地方。", note: "脚步声从楼道转进了室内。" },
    { id: "knocks", sound: "knock", line: "门铃没有响应。门板响了三下。", note: "值班室门外有人敲门。", allow: () => !state.quietLine },
    { id: "dead-lamp", sound: "breaker", distortion: "dark", line: "应急照明暗下去时，有个东西还在原处反光。", note: "照明瞬降，电表无变化。" },
    { id: "offside", sound: "relay", trace: "reflection", image: "threshold", line: "右侧反光比实际动作慢了半拍。", allow: (room) => ["lobby", "lift", "rooftop", "stair", "room404", "laundry"].includes(room) },
    { id: "approach", sound: "breath", figure: true, line: "同一处遮挡在新一帧里离镜头更近。", note: "远端遮挡仍在移动。", allow: (room) => room !== "archive" },
    { id: "spool", sound: "rewind", distortion: "hold", rewind: true, line: "时钟回到了 02:17。楼道里的脚步还在向前。", note: "系统钟瞬间回到签到时间。" },
    { id: "behind", sound: "breath", line: "风从麦克风背面过来。麦克风另一面贴着墙。", allow: (room) => ["utility", "basement", "stair", "booth", "room404"].includes(room) },
    { id: "dryer", sound: "knock", figure: true, line: "晾衣绳绷直了。只有最后一个夹子还在晃。", allow: (room) => room === "laundry" },
    { id: "carbon", sound: "paper", trace: "reflection", image: "copier-face", line: "档案桌多出一份当天的纸。墨迹正在向里渗。", allow: (room) => room === "archive" },
    { id: "roof", sound: "relay", trace: "reflection", image: "rain-glass", line: "门上原本只有水痕。水从玻璃内侧流下去了。", allow: (room) => room === "rooftop" },
    { id: "low-voice", voice: "basement", line: "一条未登记分机从关机状态发出回呼。", note: "接收到未知分机。", allow: (room) => !state.quietLine && ["utility", "basement", "booth"].includes(room) },
    { id: "lift-bell", sound: "chime", voice: "lift", line: "电梯提示已到达第四层。轿厢里的人声还在一楼。", allow: (room) => room === "lift" },
    { id: "return", sound: "footsteps", line: "有人折回来，停在你刚才查过的那一处。", note: "已检查地点再次出现移动信号。", allow: () => state.visited.length >= 3 },
    { id: "quiet", sound: "power", distortion: "dark", line: "电器声都停了半拍。随后才听见门口还有人在走。", muteRoom: true, allow: () => state.heat > 3 },
    { id: "second-card", sound: "paper", line: "登记机记录了第二次签到。工号仍然是 041。", note: "同一工号出现在两个机位。" },
    { id: "key", sound: "key", line: "锁孔转动后，值班台上的那把钥匙自己歪了一点。", allow: (room) => room === "booth" },
    { id: "watch", sound: "breath", figure: true, line: "那个轮廓一直在雨里等你切回来。", allow: (room) => room === state.caseFile.intrusion },
  ];

  function later(delay, run) {
    pending.push({ due: state.elapsed + delay, run });
    pending.sort((a, b) => a.due - b.due);
  }

  function clearScene() {
    sceneEffect = null;
    ui.system.removeAttribute("data-alarm");
    if (state && !ending) ui["system-status"].textContent = "本班终端在线";
    paintScene();
  }

  function sceneCue(details) {
    if (!state || ending) return;
    sceneEffect = { ...details, room: contextRoom(), until: state.elapsed + (details.duration || 3800) };
    if (details.rewind || details.alert) {
      ui.system.dataset.alarm = "";
      ui["system-status"].textContent = details.rewind ? "终端时钟失步" : "监控信号异常";
    }
    paintScene();
  }

  function paintScene() {
    if (!state) return;
    const scene = ui["page-content"].querySelector(".scene");
    if (!scene) return;
    const room = scene.dataset.room;
    const effect = sceneEffect?.room === room ? sceneEffect : null;
    const figure = state.discoveries[room];
    scene.toggleAttribute("data-lamp-off", (route === "building" && state.lampOff) || deepShift.dimmed(route));
    if (figure) scene.dataset.figure = figure;
    else scene.removeAttribute("data-figure");
    if (effect?.distortion) scene.dataset.distortion = effect.distortion;
    else scene.removeAttribute("data-distortion");
    if (effect?.trace) {
      scene.dataset.trace = effect.trace;
      scene.style.setProperty("--trace-image", asset(effect.image));
      scene.style.setProperty("--trace-time", (effect.duration || 3600) + "ms");
    } else {
      scene.removeAttribute("data-trace");
      scene.style.removeProperty("--trace-image");
    }
    const message = scene.querySelector(".scene-message");
    message.hidden = !effect?.message;
    if (effect?.message) message.textContent = effect.message;
  }

  function canManifest() {
    return !preferences.gentle && !resultQueued && state.manifestations < 5 && state.elapsed >= state.nextScare;
  }

  function manifest(mode) {
    if (!canManifest()) return;
    const room = contextRoom();
    const entities = {
      lobby: ["rain-glass", "visitor"], hall: ["visitor", "wet-eye"], lift: ["mask", "wet-eye"],
      basement: ["ceiling-face", "mask"], switchroom: ["panel-hand", "ceiling-face"],
      archive: ["copier-face", "mask"], rooftop: ["rain-glass", "wet-eye"],
      stair: ["ceiling-face", "wet-eye"], laundry: ["rain-glass", "panel-hand"],
      room404: ["visitor", "ceiling-face"], booth: ["wet-eye", "rain-glass"], utility: ["panel-hand", "mask"],
    };
    const entity = pick(entities[room] || (route === "below" ? ["sub-fingers", "return-face", "ceiling-face"] : ["tenant-glass", "handset-face"]));
    const full = state.fullCount < 2 && Math.random() < (mode === "lens" ? .51 : .45);
    state.manifestations++;
    state.nextScare = state.elapsed + span(18000, 34500);
    state.discoveries[room] = mode === "lens" ? "far" : "near";
    const line = mode === "lens" ? "门外信号断开" : (owns(roomById, room) ? cameraCode(room) : pages[route].name) + " · 拾音过载";
    if (full) {
      state.fullCount++;
      if (ui.detail.open) ui.detail.close();
      ui.scare.dataset.form = mode === "lens" ? "lens" : entity === "ceiling-face" ? "overhead"
        : ["rain-glass", "tenant-glass", "return-face"].includes(entity) ? "glass" : "rush";
      ui.scare.style.setProperty("--entity", asset(entity));
      ui.scare.querySelector(".scare-caption").textContent = line;
      ui.scare.hidden = false;
      scareUntil = state.elapsed + 920;
    } else if (ui.detail.open) {
      const lens = ui["detail-body"].querySelector(".lens");
      if (lens) lens.style.setProperty("--lens", asset(entity));
    } else {
      sceneCue({ trace: Math.random() < .63 ? "edge" : "negative", image: entity, distortion: "drag",
        message: line, duration: 1150, alert: true });
    }
    shiftAudio.sting(entity === "ceiling-face" ? "overhead" : mode === "lens" ? "squeeze" : "glass");
    log("画面里有东西靠得太近，拾音器短暂失真。", true);
    save();
  }

  function director() {
    const room = contextRoom();
    const highRisk = room === state.caseFile.intrusion || ["basement", "stair", "room404", "utility"].includes(room)
      || (route === "below" && state.deep.below.room !== "gate");
    const cover = (route === "building" && state.lampOff) || deepShift.dimmed(route) ? .15 : 0;
    const tension = Math.min(.79, .32 + (highRisk ? .22 : 0) + state.heat * .045 - cover);
    nextCue = state.elapsed + span(4800, 9400);
    const safeGate = route === "below" && state.deep.below.room === "gate";
    if (route !== "logbook" && !safeGate && canManifest() && Math.random() < tension) {
      manifest("scene");
      return;
    }
    const relevant = incidents.filter((incident) => !incident.allow || incident.allow(room));
    const pool = relevant.filter(({ id }) => !recentCues.includes(id));
    const cue = pick(pool.length ? pool : relevant);
    recentCues = [...recentCues.slice(-4), cue.id];
    if (cue.figure) state.discoveries[room] = state.discoveries[room] === "far" ? "near" : "far";
    if (cue.sound) shiftAudio.effect(cue.sound);
    if (cue.muteRoom) shiftAudio.blackout();
    if (cue.voice && state.elapsed - (state.lastVoiceAt ?? -7000) >= 5700) play(voices[cue.voice]);
    sceneCue({ message: cue.line, distortion: cue.distortion, trace: cue.trace,
      image: cue.image, rewind: cue.rewind, duration: 3850 });
    if (cue.note) log(cue.note, Boolean(cue.rewind || cue.voice));
    else if (route === "logbook") log(cue.line);
  }

  function tick(now) {
    const delta = lastFrame === null ? 0 : Math.min(now - lastFrame, 140);
    lastFrame = now;
    if (state && !ending && !paused()) {
      state.elapsed += delta;
      if (scareUntil && state.elapsed >= scareUntil) {
        ui.scare.hidden = true;
        scareUntil = 0;
      }
      if (sceneEffect && state.elapsed >= sceneEffect.until) clearScene();
      while (pending.length && pending[0].due <= state.elapsed) pending.shift().run();
      if (resultQueued && state.elapsed >= finishesAt) {
        endNow();
      } else if (!resultQueued && !ui.detail.open && state.elapsed >= nextCue
          && state.elapsed - roomSince >= 2450 && state.elapsed - lastControlAt >= 2130 && ui.scare.hidden) {
        director();
      }
      const at = timeText();
      if (ui.clock.textContent !== at) {
        ui.clock.textContent = at;
        ui.clock.dateTime = at;
      }
      if (state.elapsed >= saveAt) save();
    }
    requestAnimationFrame(tick);
  }

  const deepShift = window.createDeepShift({
    state: () => state, route: () => route, finished: () => Boolean(ending),
    allowed: () => Boolean(state) && !ending && !resultQueued && !paused() && ui.scare.hidden && !ui.detail.open,
    esc: escape, href: routeHref, button, link, card: section, scene, feedback: updateFeedback,
    log, render, save, note: addNote, cue: sceneCue, play, later,
    sound: (id) => shiftAudio.effect(id), pulses: (count) => shiftAudio.pulse(count),
    sequence: (pattern) => shiftAudio.sequence(pattern),
    heat: (change) => { state.heat = Math.min(12, state.heat + change); },
    enterScene: () => {
      if (state) roomSince = lastControlAt = state.elapsed;
      clearScene();
      setRoomSound();
    },
  });

  const commands = {
    ...deepShift.commands,
    camera: (id) => navigate("monitor", id),
    visit: (id) => navigate("building", id),
    "field-clue": pickup,
    inspect,
    lamp: switchLamp,
    sample: collectFrames,
    "mark-feed": flagFeed,
    "check-slip": checkSlip,
    listen,
    trust: identifyTape,
    breaker: toggleBreaker,
    isolate,
    tune,
    "probe-line": () => checkRadio(),
    connect: () => checkRadio(true),
    peephole: showPeephole,
    finish: scheduleEnding,
  };

  ui["settings-button"].addEventListener("click", showSettings);
  ui.volume.addEventListener("input", () => {
    preferences.volume = Number(ui.volume.value);
    applySettings();
  });
  ui.mute.addEventListener("change", () => {
    preferences.muted = ui.mute.checked;
    if (!preferences.muted && state) shiftAudio.unlock();
    applySettings();
  });
  ui.gentle.addEventListener("change", () => {
    preferences.gentle = ui.gentle.checked;
    applySettings();
  });
  ui.settings.addEventListener("close", syncAudio);

  function showSettings() {
    if (ui.settings.open) return;
    if (ui.detail.open) ui.detail.close();
    ui.scare.hidden = true;
    scareUntil = 0;
    ui.settings.showModal();
    syncAudio();
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const page = event.target.closest("a[data-page]");
    if (page) {
      event.preventDefault();
      navigate(page.dataset.page, page.dataset.arg);
      return;
    }
    const item = event.target.closest("button[data-command]");
    if (!item || item.disabled) return;
    const { command, arg } = item.dataset;
    if (command === "close-dialog") {
      item.closest("dialog")?.close();
      return;
    }
    if (command === "start" || command === "resume" || command === "restart") {
      begin(command === "resume" ? "resume" : arg);
      return;
    }
    if (!state || ending || resultQueued || paused() || !ui.scare.hidden || ui.detail.open || !owns(commands, command)) return;
    lastControlAt = state.elapsed;
    commands[command](arg);
  });

  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || ui.settings.open || ui.detail.open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      showSettings();
    }
    if (!state || ending || resultQueued || !ui.scare.hidden || paused()) return;
    if (deepShift.handleKey(event.key)) { event.preventDefault(); return; }
    if (route === "monitor" && /^[1-9]$/.test(event.key)) navigate("monitor", rooms[Number(event.key) - 1].id);
    if (event.key.toLowerCase() === "v") showPeephole();
  });

  window.addEventListener("popstate", () => {
    route = routeFromLocation();
    if (state && !ending) {
      roomSince = lastControlAt = state.elapsed;
      if (route === "building") arrive();
      clearScene();
      setRoomSound();
      save();
    }
    render(true);
  });
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    lastFrame = null;
    if (document.hidden) {
      ui.scare.hidden = true;
      scareUntil = 0;
      save();
    }
    syncAudio();
  });

  if (route === "logbook" && !saved) {
    const completed = read(completedKey);
    if (completed?.record?.caseFile?.version === 1 && Array.isArray(completed.record.solved) && owns(endings, completed.result)) {
      state = restore(completed.record);
      ending = completed.result;
      updateEndingCopy();
    }
  }
  applySettings();
  render();
  requestAnimationFrame(tick);

})();
