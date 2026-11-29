(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const ui = Object.fromEntries([
    "actions", "camera-art", "camera-code", "camera-creep", "camera-location", "camera-quality",
    "camera-rec", "camera-shadow", "clock", "close-playback", "connection", "door-description",
    "door-state", "door-view", "end-label", "end-screen", "ending-count", "ending-text", "ending-title",
    "gentle", "lens", "log", "mute", "objective", "peephole", "playback", "progress", "restart",
    "rule-button", "rules", "scare", "settings", "settings-button", "standby", "start", "start-gentle",
    "start-muted", "system-status", "task-count", "transcript", "viewfinder", "volume", "volume-value",
    "chapter", "evidence-card", "evidence-count", "field-clue", "last-channel", "notes", "notes-button",
    "notes-list", "playback-label", "resume-shift", "signal-note",
  ].map((id) => [id, byId(id)]));
  const channels = Array.from(document.querySelectorAll("[data-camera]"));
  const dialogs = [ui.settings, ui.rules, ui.notes, ui["door-view"]];
  const audio = new window.ShiftAudio();
  const asset = (name) => 'url("assets/' + name + '.webp")';
  const prefersGentle = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cameras = [
    { location: "一楼门厅", image: "lobby", position: "center 48%" },
    { location: "四楼走廊", image: "hall", position: "center 39%" },
    { location: "电梯轿厢", image: "lift", position: "center 51%" },
    { location: "负一层", image: "basement", position: "center 45%" },
    { location: "配电间", image: "switchroom", position: "center 47%" },
    { location: "档案室", image: "archive", position: "center 46%" },
    { location: "天台", image: "rooftop", position: "center 46%" },
    { location: "备用楼梯", image: "service-stair", position: "center 45%" },
  ];
  const scares = {
    squeeze: { image: "wet-eye", caption: "猫眼信号已断开", duration: 830, position: "49%" },
    glass: { image: "rain-glass", caption: "画面源已断开", duration: 910, position: "49%" },
    overhead: { image: "ceiling-face", caption: "录像中断", duration: 900, position: "47%" },
  };
  const endings = {
    relieved: {
      title: "天亮了", label: "交接完成 · 已离岗", clock: "06:00",
      text: "六点整，真正的接班人用钥匙开了门。走过门厅时，你看见那把椅子还抵在里面。你明明已经站在楼外。",
    },
    filed: {
      title: "登记成功", label: "交接完成 · 工号保留", clock: "02:17",
      text: "交接单吐了出来。你的名字被填进「住户」一栏。第四楼的脚步声停在了你面前。登记时间：明晚 02:17。",
    },
    replaced: {
      title: "有人替你值班", label: "交接中断 · 账号重复", clock: "02:17",
      text: "门外的人领走了你的工牌。现在监控里唯一还在动的，是猫眼另一侧的你。",
    },
    witnessed: {
      title: "第四个证人", label: "异地值守中心 · 已签收", clock: "06:01",
      text: "外线那边把三份底稿逐一念给你听。最后她说，等天亮再走。你问她还有多久。她说，你那里天亮过三次了。",
    },
  };
  const recordings = {
    lift: { file: "intercom-lift", text: "「夜班交接，工号 041。别让门外的人知道，今晚轮到你。」", pan: -0.43 },
    basement: { file: "intercom-basement", text: "「查完了？现在，看看你身后。」", pan: -0.7 },
    door: { file: "intercom-door", text: "「041。是我。钥匙忘在里面了。」", pan: 0.75 },
    last: { file: "intercom-last", text: "「别开灯。它以为这里没人。」", pan: 0.23 },
    tape: { file: "tape-original", text: "「外线频率在底单右上角。听见回声，就别报你的名字。」", pan: -0.38, label: "磁带回放" },
    copy: { file: "tape-copied", text: "「听最响的那个。现在，把你的工号念一遍。」", pan: 0.4, label: "磁带回放" },
    witness: { file: "outside-line", text: "「白榆，听得见。先留底稿，我等你。」", pan: -0.3, label: "外线接通" },
    mimic: { file: "line-mimic", text: "「这里是白榆。……我等我。」", pan: 0.55, label: "本地回声" },
  };
  const objectives = [
    "门厅感应器报了两次进出。核对 01 号画面，确认入口情况。",
    "四楼尽头有人背对摄像头。切到 02 号，再决定怎样登记。",
    "空电梯自己停在了四楼。切到 03 号，回听轿厢对讲。",
    "对讲录音里出现了你的工号。切到 04 号，处理负一层分机。",
    "有人到了值班室门外。门禁记录说来的人是上一班。",
    "主电断了。去四楼走廊查巡检卡，再到配电间按次序合闸。",
    "档案室有两份底单。用配电间的移交条核对铅封末号。",
    "两面磁带都有同一副嗓音。听完两面，再判断哪一面是原声。",
    "用交接底单上的频率锁定外线。几路载波里，只有一路能通楼外。",
    "备用楼梯有两个回传源。对照画面和标记，留下真正的离线证据。",
    "外线在等你。回到门厅机位，再决定如何交接。",
  ];
  const actionSets = [
    [["inspect", "核对门厅画面"]],
    [["unidentified", "标记无法辨认"], ["resident", "登记为 404 住户", true]],
    [["replay", "回听轿厢对讲"]],
    [["cut", "切断负一层对讲"], ["answer", "接通并确认工号", true]],
    [["hold", "保持反锁，等回应"], ["open", "开门交接", true]],
  ];

  const requiredCamera = [0, 1, 2, 3, null, 4, 5, 5, 6, 7, 0];
  const chapterFor = (stage) => stage < 5 ? "夜间巡查" : stage < 8 ? "断电之后" : "天台回传";
  const breakerLabels = { hall: "走廊灯", archive: "档案灯", relay: "监控总机", intercom: "楼内对讲" };
  const frequencies = ["151.3", "153.7", "157.1"];
  const checkpointKey = "baiyu-night-shift-case-1";
  const clueLabels = {
    breaker: "四楼巡检卡", seal: "配电间移交条", stub: "盖铅封的交接底单",
    tapeA: "磁带 A 面", tapeB: "磁带 B 面", exit: "备用楼梯离线帧",
  };

  function newCase() {
    const breakerOrder = ["hall", "archive", "relay"];
    for (let i = breakerOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [breakerOrder[i], breakerOrder[j]] = [breakerOrder[j], breakerOrder[i]];
    }
    const serial = ["17", "26", "43", "61"];
    const seal = serial.splice(Math.floor(Math.random() * serial.length), 1)[0];
    return {
      breakerOrder, seal, falseSeal: serial[Math.floor(Math.random() * serial.length)],
      trueSlip: Math.random() < .5 ? "a" : "b",
      trueSide: Math.random() < .5 ? "a" : "b",
      frequency: frequencies[Math.floor(Math.random() * frequencies.length)],
      realFrame: Math.random() < .5 ? "a" : "b",
    };
  }

  function availableCameras(stage) {
    if (stage >= 9) return 8;
    if (stage >= 8) return 7;
    if (stage >= 6) return 6;
    return stage >= 5 ? 5 : 4;
  }

  function readStored(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { /* The shift still runs if storage is blocked. */ }
  }

  const stored = readStored("baiyu-night-shift-settings", {});
  const settings = {
    volume: Number.isFinite(stored.volume) ? Math.min(100, Math.max(0, stored.volume)) : 55,
    muted: stored.muted === true,
    gentle: typeof stored.gentle === "boolean" ? stored.gentle : prefersGentle.matches,
  };
  const previousEndings = readStored("baiyu-night-shift-endings", []);
  const discovered = new Set(Array.isArray(previousEndings)
    ? previousEndings.filter((key) => Object.hasOwn(endings, key))
    : []);
  let checkpoint = readStored(checkpointKey, null);
  if (!checkpoint || !Number.isInteger(checkpoint.stage) || checkpoint.stage < 5 || checkpoint.stage >= objectives.length
      || !frequencies.includes(checkpoint.caseFile?.frequency) || checkpoint.caseFile.breakerOrder?.length !== 3) {
    checkpoint = null;
  }
  let state;
  let queue = [];
  let nextJob = 0;
  let lastFrame = null;

  function resetState() {
    ui.scare.hidden = true;
    ui["end-screen"].hidden = true;
    ui.standby.hidden = false;
    ui.playback.hidden = true;
    ui["door-state"].removeAttribute("data-open");
    ui["door-state"].lastChild.textContent = " 已反锁";
    document.body.removeAttribute("data-alert");
    ui["system-status"].textContent = "本地信号正常";
    ui.connection.textContent = "4 路信号在线";
    ui["signal-note"].hidden = true;
    document.body.removeAttribute("data-chapter");
    ui.log.replaceChildren();
    updateResumeButton();
    for (const button of channels) button.removeAttribute("data-corrupt");

    state = {
      mode: "standby", elapsed: 0, stage: 0, camera: 0, cameraAt: 0,
      stageSignal: "", busy: false, doorCuePending: false, clockOverride: null,
      reportedUnknown: false, cutLine: false, knocks: 0, visits: cameras.map(() => 0),
      seen: new Set(), figures: cameras.map(() => ""), scareUntil: 0, peepholeVisit: 0,
      glitch: "", glitchUntil: 0, feedUntil: 0, signalUntil: 0, lastControlAt: 0, nextAmbient: 8500 + Math.random() * 5500,
      glimpseStyle: "reflection",
      ambientPrevious: null, rareConsumed: false, playbackVersion: 0,
      caseFile: newCase(), notes: {}, breakerAt: 0, tapeHeard: [], verifiedTape: false,
      archiveOpen: false, tuned: null, sampledStairs: false, reviewedFrames: [], exitRecorded: false,
    };
    queue = [];
    lastFrame = null;
    log("夜班终端进入待机。");
    renderClock();
    renderCamera();
    renderTasks();
    syncAudio();
  }

  function clockParts() {
    if (state.clockOverride) return [state.clockOverride, "00"];
    const total = 2 * 3600 + 17 * 60 + Math.floor(state.elapsed / 430);
    const pad = (n) => String(n).padStart(2, "0");
    return [pad(Math.floor(total / 3600) % 24) + ":" + pad(Math.floor(total / 60) % 60), pad(total % 60)];
  }

  function renderClock() {
    const [hours, seconds] = clockParts();
    const current = hours + ":" + seconds;
    if (ui.clock.textContent === current) return;
    const tail = document.createElement("span");
    tail.textContent = ":" + seconds;
    ui.clock.replaceChildren(hours, tail);
    ui.clock.dateTime = current;
  }

  function log(message, urgent = false) {
    const row = document.createElement("li");
    const time = document.createElement("time");
    const copy = document.createElement("span");
    time.textContent = time.dateTime = clockParts()[0];
    copy.textContent = message;
    row.append(time, copy);
    row.classList.toggle("urgent", urgent);
    ui.log.prepend(row);
    while (ui.log.children.length > 6) ui.log.lastElementChild.remove();
  }

  function alarm(message) {
    document.body.dataset.alert = "";
    ui["system-status"].textContent = message;
  }

  function running() { return state.mode === "running"; }
  function paused() { return document.hidden || ui.settings.open || ui.rules.open || ui.notes.open; }
  function interactive() { return running() && !paused() && !ui["door-view"].open && ui.scare.hidden; }

  function syncAudio() {
    const quiet = !running() || paused();
    document.body.toggleAttribute("data-gentle", settings.gentle);
    audio.mix({ volume: settings.volume / 100, muted: settings.muted, gentle: settings.gentle, paused: quiet });
  }

  function applySettings() {
    ui.volume.value = settings.volume;
    ui["volume-value"].value = settings.volume + "%";
    ui.mute.checked = settings.muted;
    ui.gentle.checked = settings.gentle;
    syncAudio();
    store("baiyu-night-shift-settings", settings);
  }

  function later(delay, run, stage = null) {
    queue.push({ at: state.elapsed + delay, run, stage, order: nextJob++ });
    queue.sort((a, b) => a.at - b.at || a.order - b.order);
  }

  function once(name, run) {
    if (state.seen.has(name)) return false;
    state.seen.add(name);
    run();
    return true;
  }

  function updateCameraEffects() {
    const view = ui.viewfinder;
    const figure = state.figures[state.camera];
    if (figure) view.dataset.figure = figure;
    else view.removeAttribute("data-figure");
    if (state.glitch) view.dataset.glitch = state.glitch;
    else view.removeAttribute("data-glitch");
    if (state.feedUntil > state.elapsed) view.dataset.watch = state.glimpseStyle;
    else view.removeAttribute("data-watch");
  }

  function renderCamera() {
    const current = cameras[state.camera];
    const count = availableCameras(state.stage);
    ui["last-channel"].textContent = count;
    const code = state.camera === 3 && state.stage >= 3 && running() ? "CAM --" : "CAM 0" + (state.camera + 1);
    ui["camera-art"].style.backgroundImage = asset(current.image);
    ui["camera-art"].style.backgroundPosition = current.position;
    ui.viewfinder.dataset.room = current.image;
    ui["camera-code"].textContent = code;
    ui["camera-location"].textContent = current.location;
    ui["camera-rec"].classList.toggle("feed-fault", code === "CAM --");
    ui["camera-quality"].textContent = state.camera === 3 && state.stage >= 3 ? "回传异常" : "夜间模式";
    for (const [index, button] of channels.entries()) {
      const selected = index === state.camera;
      button.classList.toggle("current", selected);
      button.setAttribute("aria-pressed", String(selected));
      button.hidden = index >= count;
      button.disabled = !running() || index >= count;
      button.toggleAttribute("data-corrupt", index === 3 && state.stage >= 3 && running());
    }
    ui.peephole.disabled = !running();
    renderEvidence();
    updateCameraEffects();
  }

  function renderTasks() {
    const n = state.mode === "ended" ? state.stage + 1 : state.stage;
    ui.chapter.textContent = chapterFor(state.stage);
    ui["task-count"].textContent = String(n).padStart(2, "0") + " / " + objectives.length;
    ui.progress.style.setProperty("--completion", n / objectives.length * 100 + "%");
    ui.progress.setAttribute("aria-valuenow", String(n));
    if (state.mode === "standby") {
      ui.objective.textContent = "接班后，按监控终端的提示完成这一轮巡查。";
    } else if (state.mode === "ended") {
      ui.objective.textContent = "本班记录已封存。";
    } else {
      ui.objective.textContent = state.stageSignal || objectives[state.stage];
    }

    const activeElement = document.activeElement;
    const restoreActionFocus = ui.actions.contains(activeElement) && !state.busy;
    const focusedAction = restoreActionFocus ? activeElement.dataset.action : null;
    const options = state.mode === "ended" ? [] : actionSets[state.stage] ?? extensionOptions();
    ui.actions.replaceChildren();
    for (const [id, label, risk, unavailable, pressed] of options) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-button";
      button.dataset.action = id;
      button.toggleAttribute("data-risk", Boolean(risk));
      button.textContent = label;
      button.disabled = !running() || state.busy || state.doorCuePending || unavailable === true
        || (requiredCamera[state.stage] !== null && state.camera !== requiredCamera[state.stage]);
      if (typeof pressed === "boolean") button.setAttribute("aria-pressed", String(pressed));
      ui.actions.append(button);
    }
    if (restoreActionFocus) {
      const matching = Array.from(ui.actions.querySelectorAll("button:enabled")).find((button) => button.dataset.action === focusedAction);
      (matching || ui.actions.querySelector("button:enabled"))?.focus({ preventScroll: true });
    }
  }

  function glitch(kind, duration) {
    state.glitch = kind;
    state.glitchUntil = state.elapsed + duration;
    updateCameraEffects();
  }

  function glimpse(name, duration = 2500, style = "reflection") {
    ui["camera-creep"].style.setProperty("--creep", asset(name));
    state.glimpseStyle = style;
    ui["camera-creep"].style.setProperty("--trace-length", duration + "ms");
    state.feedUntil = state.elapsed + duration;
    updateCameraEffects();
  }

  function clearScare() {
    ui.scare.hidden = true;
    state.scareUntil = 0;
  }

  function fright(form) {
    if (!running() || state.rareConsumed || settings.gentle || !ui.scare.hidden) return;
    state.rareConsumed = true;
    if (ui["door-view"].open) ui["door-view"].close();
    const scene = scares[form];
    ui.scare.dataset.form = form;
    ui.scare.style.setProperty("--entity", asset(scene.image));
    ui.scare.style.setProperty("--entity-y", scene.position);
    ui.scare.querySelector(".scare-caption").textContent = scene.caption;
    ui.scare.hidden = false;
    state.scareUntil = state.elapsed + scene.duration;
    audio.sting(form);
    saveCheckpoint();
  }

  function signal(message, duration = 3900) {
    ui["signal-note"].textContent = message;
    ui["signal-note"].hidden = false;
    state.signalUntil = state.elapsed + duration;
  }

  function playback(name, duration) {
    const recording = recordings[name];
    const version = ++state.playbackVersion;
    ui.playback.hidden = false;
    ui["playback-label"].textContent = recording.label || "对讲回放";
    ui.transcript.textContent = recording.text;
    audio.speak(recording.file, recording.pan);

    later(duration, () => {
      if (version === state.playbackVersion) hidePlayback();
    });
  }

  function hidePlayback() {
    state.playbackVersion++;
    ui.playback.hidden = true;
    audio.stopVoice();
  }

  function setStage(next) {
    state.stage = next;
    state.stageSignal = "";
    state.busy = false;
    document.body.dataset.chapter = next < 5 ? "patrol" : next < 8 ? "blackout" : "relay";
    if (next === 1) state.figures[1] = "distant";
    if (next === 2) state.figures[2] = "reflection";
    if (next === 3) {
      state.figures[3] = "distant";
      alarm("负一层回传异常");
      ui.connection.textContent = "3 路正常 · 1 路异常";
    }
    if (next === 4) {
      alarm("值班室门禁呼叫");
      state.knocks = Math.max(2, state.knocks);
      state.doorCuePending = true;
      state.stageSignal = "值班室门外有人。来者正在用对讲报工号。";
      state.figures[1] = "";
      state.figures[2] = "";
    }
    if (next >= 5) {
      ui.connection.textContent = availableCameras(next) + " 路 · 应急供电";
      if (next === 5) alarm("主电中断");
      if (next === 8) alarm("应急天线已接入");
      if (next === 10) alarm("交接需要人工确认");
      saveCheckpoint();
    }
    renderTasks();
    renderCamera();
    audio.room(state.camera, state.stage);
    enterCamera();
  }

  function enterCamera() {
    if (!running()) return;
    const room = state.camera;

    if (room === 1 && state.stage === 1) {
      once("hall-watch", () => {
        log("走廊感应灯亮了。尽头的人还没转身。");
        audio.effect("footsteps");
        later(1550, () => {
          if (state.camera !== room) return;
          state.figures[1] = "closer";
          glitch("drop", 540);
          log("两帧之间，尽头的人换到了灯下。", true);
        }, 1);
      });
    } else if (room === 2 && state.stage === 2) {
      once("lift-chime", () => {
        audio.effect("chime");
        log("空轿厢称重 71 kg。目标楼层为 04。");
        later(1600, () => {
          if (state.camera === room) {
            audio.effect("breath");
            log("轿厢镜面出现一道逆着镜头移动的反光。", true);
          }
        }, 2);
      });
    } else if (room === 3 && state.stage === 3) {
      once("basement-watch", () => {
        log("负一层摄像头编号从 04 变成了空白。", true);
        audio.effect("power");
        later(1780, () => {
          if (state.camera === room && !state.busy) {
            glitch("drop", 620);
            audio.effect("knock");
            log("那扇铁门被从镜头这侧敲了三下。", true);
          }
        }, 3);
      });
    }

    if (state.stage >= 1 && room === 0 && state.visits[0] > 1) {
      once("lobby-return", () => {
        if (state.stage === 4) {
          state.figures[0] = "closer";
          updateCameraEffects();
          log("门厅锁着。反光里那个人站在玻璃内侧。", true);
        } else {
          glimpse("wet-eye", 2800, "reflection");
          audio.effect("breath");
          log("门厅录像里，有张脸贴着玻璃掠过去。", true);
        }
      });
    }

    if (room === 3 && state.stage < 3) {
      once("early-basement", () => {
        glitch("drop", 750);
        audio.effect("knock");
        log("负一层是封闭区域，分机却发出了摘机声。");
      });
    }
  }

  function selectCamera(index) {
    if (!interactive() || index === state.camera || index >= availableCameras(state.stage)) return;
    state.camera = index;
    state.visits[index]++;
    state.cameraAt = state.elapsed;
    state.lastControlAt = state.elapsed;
    state.feedUntil = 0;
    state.signalUntil = 0;
    ui["signal-note"].hidden = true;
    glitch("swap", 280);
    audio.effect("switch");
    audio.room(index, state.stage);
    renderCamera();
    renderTasks();
    enterCamera();
  }

  function start(mode) {
    if (state.mode !== "standby") return;
    if (mode === "mute") settings.muted = true;
    if (mode === "gentle") settings.gentle = true;
    ui.standby.hidden = true;
    state.mode = "running";
    state.visits[0] = 1;
    audio.unlock();
    applySettings();
    if (mode === "resume" && checkpoint) {
      restoreCheckpoint();
      return;
    }
    checkpoint = null;
    store(checkpointKey, null);
    log("工号 041 已接班。门禁反锁。");
    audio.room(0, 0);
    audio.effect("confirm");
    renderCamera();
    renderTasks();
    ui.actions.querySelector("button:enabled")?.focus({ preventScroll: true });
    prepareRecordings();

    later(4200, () => {
      if (state.camera === 0 && !state.busy) {
        state.figures[0] = "distant";
        updateCameraEffects();
        audio.effect("footsteps");
        log("门厅出现脚步信号。门磁没有打开。");
      }
    }, 0);
  }

  function perform(message) {
    if (!interactive() || state.busy || state.doorCuePending) return false;
    state.busy = true;
    state.stageSignal = message;
    renderTasks();
    return true;
  }

  function inspectLobby() {
    if (!perform("正在审阅门厅的进出录像。")) return;
    signal("感应器记录了两次进出，录像只保存了一次。", 4100);
    later(570, () => {
      state.figures[0] = "distant";
      updateCameraEffects();
      audio.effect("footsteps");
      log("入口记录：进入 1，离开 0。门磁始终闭合。");
    }, 0);
    later(1970, () => {
      glitch("loop", 980);
      signal("倒放 1 秒。门厅里的脚步仍然向前。");
    }, 0);
    later(3900, () => {
      if (Math.random() < .55) state.figures[0] = "";
      setStage(1);
    }, 0);
  }

  function classifyHall(unknown) {
    if (!perform("正在保存四楼住户登记。")) return;
    state.reportedUnknown = unknown;
    log(unknown ? "四楼身份登记：无法辨认。" : "系统将走廊来人登记为 404 住户。", !unknown);
    audio.effect(unknown ? "confirm" : "line");
    later(970, () => {
      state.figures[1] = unknown ? "" : "distant";
      updateCameraEffects();
      signal(unknown ? "四楼感应灯熄灭，门还敞着。" : "走廊登记成功。对方也登记了你。");
    }, 1);
    later(2720, () => setStage(2), 1);
  }

  function replayLift() {
    if (!perform("正在回听轿厢对讲。注意说话人的工号。")) return;
    playback("lift", 11000);
    log("录音来自 03 号机位，录制时间在今晚之后。", true);
    later(4500, () => {
      audio.effect("chime");
      glitch("drop", 690);
      signal("当前楼层　4 · 4 · 4");
    }, 2);
    later(5950, () => {
      state.figures[2] = "";
      updateCameraEffects();
      signal("轿厢门还没打开。脚步已经出去了。");
    }, 2);
    later(6800, () => setStage(3), 2);
  }

  function handleBasement(cut) {
    if (!perform(cut ? "正在隔离负一层分机。" : "正在接通负一层分机。")) return;
    hidePlayback();
    state.cutLine = cut;
    audio.effect("power");
    glitch("outage", 950);
    log(cut ? "负一层分机已隔离。仍检测到回呼。" : "负一层分机已接通。对方已确认 041。", true);
    later(820, () => playback("basement", 8500), 3);
    later(4000, () => {
      state.figures[3] = "closer";
      updateCameraEffects();
      audio.effect("breath");
    }, 3);
    later(5150, () => {
      state.figures[3] = "";
      updateCameraEffects();
      signal(cut ? "断线后还收到了回声。来自门内。" : "对讲回声与原声之间没有延迟。");
    }, 3);
    later(6680, () => {
      hidePlayback();
      setStage(4);
      audio.effect("knock");
      log("门外传来敲击，门禁画面仍是空的。", true);
      later(780, () => playback("door", 7200), 4);
      later(4650, () => {
        state.doorCuePending = false;
        state.stageSignal = "";
        renderTasks();
      }, 4);
    }, 3);
  }

  function settleDoor(keepLocked) {
    if (!perform(keepLocked ? "门外的东西在等门锁响。你先等它走。" : "正在解除值班室反锁。")) return;
    hidePlayback();
    if (keepLocked) {
      log("反锁继续生效。");
      later(910, () => {
        glitch("outage", 3440);
        audio.effect("power");
        signal("主电中断。门锁仍闭合。", 4700);
        log("所有电器同时静音。门口的脚步还在。", true);
      }, 4);
      later(2200, () => playback("last", 5900), 4);
      later(5470, () => {
        log("应急供电已恢复。旧维修线路接入。");
        setStage(5);
      }, 4);
    } else {
      ui["door-state"].toggleAttribute("data-open", true);
      ui["door-state"].lastChild.textContent = " 已解锁";
      audio.effect("key");
      log("值班室已解锁。门外人员不在访客名单。", true);
      later(950, () => {
        glitch("outage", 3000);
        audio.effect("footsteps");
        signal("工号 041 已从另一台终端登录。");
      }, 4);
      later(3500, () => finish("replaced"), 4);
    }
  }

  function prepareRecordings() {
    for (const item of Object.values(recordings)) audio.loadVoice(item.file);
  }

  function updateResumeButton() {
    ui["resume-shift"].hidden = !checkpoint;
    if (checkpoint) ui["resume-shift"].textContent = "继续值守 · " + chapterFor(checkpoint.stage);
  }

  function saveCheckpoint() {
    if (!running() || state.stage < 5) return;
    const { stage, elapsed, reportedUnknown, cutLine, caseFile, notes, verifiedTape, exitRecorded, rareConsumed } = state;
    checkpoint = { stage, elapsed, reportedUnknown, cutLine, caseFile, notes: { ...notes }, verifiedTape, exitRecorded, rareConsumed };
    store(checkpointKey, checkpoint);
  }

  function restoreCheckpoint() {
    const { stage, elapsed, reportedUnknown, cutLine, caseFile, notes, verifiedTape, exitRecorded, rareConsumed } = checkpoint;
    Object.assign(state, {
      elapsed: Number.isFinite(elapsed) ? elapsed : 0, reportedUnknown, cutLine, caseFile,
      notes: Object.fromEntries(Object.entries(notes ?? {}).filter(([key, value]) => Object.hasOwn(clueLabels, key) && typeof value === "string")),
      verifiedTape, exitRecorded, rareConsumed,
    });
    state.camera = requiredCamera[stage];
    state.cameraAt = state.elapsed;
    state.nextAmbient = state.elapsed + 5200 + Math.random() * 6000;
    state.visits[state.camera] = 1;
    state.knocks = 2;
    log("缓存中的值守记录已恢复。");
    setStage(stage);
    prepareRecordings();
    channels[state.camera].focus({ preventScroll: true });
  }

  function currentFieldClue() {
    if (state.stage === 5 && state.camera === 1) return "breaker";
    if (state.stage >= 6 && state.camera === 4) return "seal";
    return null;
  }

  function remember(key, text) {
    state.notes[key] = text;
    renderEvidence();
    saveCheckpoint();
  }

  function renderEvidence() {
    const active = running() && state.stage >= 5;
    ui["evidence-card"].hidden = !active;
    if (!active) return;
    const found = Object.keys(state.notes).length;
    ui["evidence-count"].textContent = found ? "已记 " + found + " 条" : "暂无线索";
    ui["notes-button"].disabled = !found;
    const field = currentFieldClue();
    ui["field-clue"].hidden = !field;
    if (field) {
      ui["field-clue"].textContent = (state.notes[field] ? "复看" : "查看") + clueLabels[field];
    }
  }

  function showNotes() {
    if (!interactive() || !Object.keys(state.notes).length) return;
    ui["notes-list"].replaceChildren();
    for (const [key, text] of Object.entries(state.notes)) {
      const title = document.createElement("dt");
      const detail = document.createElement("dd");
      title.textContent = clueLabels[key];
      detail.textContent = text;
      ui["notes-list"].append(title, detail);
    }
    ui.notes.showModal();
    syncAudio();
  }

  function readFieldClue() {
    if (!interactive()) return;
    const key = currentFieldClue();
    if (!key) return;
    if (!state.notes[key]) {
      const file = state.caseFile;
      const text = key === "breaker"
        ? "应急合闸次序：" + file.breakerOrder.map((name) => breakerLabels[name]).join(" → ")
          + "。楼内对讲线路已经报废，跳过。"
        : "有效底单的铅封末两位：" + file.seal + "。近期发现有人用复印件替换空白底单。";
      remember(key, text);
      log("把" + clueLabels[key] + "抄到了桌面。");
    }
    showNotes();
  }

  function extensionOptions() {
    const file = state.caseFile;
    const side = (id) => id.toUpperCase() + " 面";
    switch (state.stage) {
      case 5: {
        const connected = file.breakerOrder.slice(0, state.breakerAt);
        return Object.entries(breakerLabels).map(([id, label]) =>
          ["breaker-" + id, (connected.includes(id) ? "已合闸 · " : "合闸 · ") + label, false, connected.includes(id)]
        );
      }
      case 6:
        if (!state.archiveOpen) return [["scan-shelf", "拉近档案架画面"]];
        return ["a", "b"].map((id) => [
          "stub-" + id, "取 " + id.toUpperCase() + " 联 · 铅封末号 " + (file.trueSlip === id ? file.seal : file.falseSeal),
        ]);
      case 7: {
        const choices = ["a", "b"].map((id) => ["listen-" + id, "回听磁带 " + side(id), false]);
        if (state.tapeHeard.length === 2) {
          choices.push(["trust-a", "将 A 面标为原带"], ["trust-b", "将 B 面标为原带"]);
        }
        return choices;
      }
      case 8:
        return [
          ...frequencies.map((freq) => ["tune-" + freq, freq + " MHz", false, false, state.tuned === freq]),
          ["lock-frequency", "锁定所选频率", false, !state.tuned],
        ];
      case 9:
        if (!state.sampledStairs) return [["sample-stairs", "提取两路楼梯画面"]];
        return [
          ["view-frame-a", "回放 A 路"],
          ["view-frame-b", "回放 B 路"],
          ["frame-a", "导出 A 路", false, state.reviewedFrames.length < 2],
          ["frame-b", "导出 B 路", false, state.reviewedFrames.length < 2],
          ["skip-frame", "放弃导出，回到门厅"],
        ];
      case 10:
        return [
          ["sign", "使用纸本交接单"],
          ["send", "向外线发出三份底稿", false, !canSend()],
          ["auto-sign", "接受系统代签", true],
        ];
      default:
        return [];
    }
  }

  function canSend() {
    return Boolean(state.notes.stub && state.verifiedTape && state.exitRecorded);
  }

  function switchBreaker(id) {
    const order = state.caseFile.breakerOrder;
    if (order[state.breakerAt] !== id) {
      state.breakerAt = 0;
      state.stageSignal = "顺序不对，保险跳回了初始位。去四楼走廊核对巡检卡后可以重试。";
      audio.effect("breaker");
      glitch("drop", 710);
      signal("保险跳闸。远端负载仍在变化。");
      log("配电次序错误，三个开关复位。", true);
      renderTasks();
      return;
    }

    state.breakerAt++;
    audio.effect("breaker");
    if (state.breakerAt < order.length) {
      state.stageSignal = "已恢复 " + state.breakerAt + " / " + order.length + " 路线路。";
      renderTasks();
      return;
    }
    if (!perform("线路合上了。监控总机正在读备用盘。")) return;
    signal("总机记录的最后一次供电：上一个雨夜。", 4900);
    later(850, () => {
      audio.effect("relay");
      state.figures[4] = "distant";
      updateCameraEffects();
    }, 5);
    later(2750, () => {
      log("档案室机位从旧主机中恢复。");
      setStage(6);
    }, 5);
  }

  function scanShelves() {
    if (!perform("镜头转向档案架。先找配电间的铅封末号。")) return;
    signal("档案桌上的灯亮着，椅子却正在往外挪。", 4800);
    audio.effect("paper");
    glitch("scan", 2600);
    later(2500, () => {
      state.archiveOpen = true;
      state.busy = false;
      state.stageSignal = "两份底单同样写着 041。按配电间移交条上的铅封末号取一份。";
      renderTasks();
    }, 6);
  }

  function takeStub(id) {
    const file = state.caseFile;
    if (id !== file.trueSlip) {
      state.stageSignal = "纸背是一张刚打印出来的值班照。把复印件放回去，核对铅封后再选。";
      audio.effect("paper");
      signal("复印时间：明晚 02:17。", 3300);
      once("false-stub", () => log("错拿复写联，档案照上多出了第二把椅子。", true));
      renderTasks();
      return;
    }
    if (!perform("铅封末号一致。底单背面夹着一小截磁带盒。")) return;
    remember("stub", "原始签收联 · 铅封尾号 " + file.seal + "。右上角手写外线频率 " + file.frequency + " MHz。");
    audio.effect("paper");
    later(1550, () => {
      log("取得底单及一盘双面磁带。");
      setStage(7);
    }, 6);
  }

  function playTape(side) {
    const name = state.caseFile.trueSide === side ? "tape" : "copy";
    if (!state.tapeHeard.includes(side)) state.tapeHeard.push(side);
    if (name === "copy") {
      signal("这面磁带的底噪里，有另一个声音先你半拍开口。", 5100);
      audio.effect("relay");
    } else {
      signal("磁带里有人敲桌。和门外的敲法不一样。", 5100);
    }
    playback(name, 6800);
    remember(side === "a" ? "tapeA" : "tapeB", recordings[name].text);
    state.stageSignal = state.tapeHeard.length === 2
      ? "上一班用底单记频率。两面的说法对不上，标记可信的一面。"
      : "翻到另一面。对照它提到的频段和工号。";
    renderTasks();
  }

  function trustTape(side) {
    if (state.tapeHeard.length !== 2 || !perform("正在从磁带盒取出楼顶应急天线的接线图。")) return;
    state.verifiedTape = state.caseFile.trueSide === side;
    hidePlayback();
    audio.effect("relay");
    signal(state.verifiedTape ? "磁带头的手写日期与底单一致。" : "磁带带头上印着白榆公寓今天的开机时间。", 3400);
    later(2050, () => {
      log("旧天线已接入。可以调到纸本标注的频率。");
      setStage(8);
    }, 7);
  }

  function tune(freq) {
    state.tuned = freq;
    const good = freq === state.caseFile.frequency;
    audio.radio(frequencies.indexOf(freq), good);
    state.stageSignal = good ? "听到很轻的载波。偶尔有一个人换气。" :
      "信号格几乎全满；这个声音比天台的雨还清楚。";
    renderTasks();
  }

  function lockFrequency() {
    if (!state.tuned) return;
    if (state.tuned !== state.caseFile.frequency) {
      playback("mimic", 4200);
      signal("回声先于你抵达。发射端仍在楼内。", 4200);
      state.stageSignal = "这路是楼内回送。翻看底单右上角的外线频率，重新调谐。";
      log("锁定失败。发射端回报：本地。", true);
      renderTasks();
      return;
    }
    if (!perform("外线正在应答。等它先说话。")) return;
    audio.radio(frequencies.indexOf(state.tuned), true);
    signal("有人在外面等你。雨声晚了两秒才传过来。", 5700);
    later(600, () => playback("witness", 5600), 8);
    later(2700, () => {
      state.figures[6] = "distant";
      updateCameraEffects();
    }, 8);
    later(4650, () => {
      log("外线应答。对方让你核对备用楼梯的原始画面。");
      setStage(9);
    }, 8);
  }

  function sampleStairs() {
    if (!perform("正在把两路画面拆开逐帧检查。")) return;
    signal("画面慢了七秒。脚步声却提早一层楼响起。", 4600);
    audio.effect("footsteps");
    later(770, () => {
      state.figures[7] = "distant";
      updateCameraEffects();
      glitch("loop", 2200);
    }, 9);
    later(2550, () => {
      state.sampledStairs = true;
      state.busy = false;
      state.stageSignal = "两路画面同时录了下来。逐一回放，找出时间持续向前的那一路。";
      renderTasks();
    }, 9);
  }

  function viewFrame(id) {
    if (!state.reviewedFrames.includes(id)) state.reviewedFrames.push(id);
    const real = id === state.caseFile.realFrame;
    const last = real ? "08" : "06";
    state.stageSignal = id.toUpperCase() + " 路时码　04:12:06 → 04:12:07 → 04:12:" + last;
    glitch(real ? "scan" : "loop", 2400);
    audio.effect(real ? "footsteps" : "rewind");
    signal(real ? "第三帧的声控灯已经灭了。" : "第三帧又回到了灯亮之前。");
    renderTasks();
  }

  function exportFrame(id) {
    if (id && state.reviewedFrames.length < 2) return;
    if (id && id !== state.caseFile.realFrame) {
      audio.effect("rewind");
      glitch("loop", 1200);
      signal("02:17:00　02:17:01　02:17:00");
      state.stageSignal = "这一路在循环同一秒。还有另一路，找时码有连续变化的。";
      renderTasks();
      return;
    }
    if (!perform(id ? "最后一帧已经写入离线档。" : "正在回收两路楼梯回传。")) return;
    if (id) {
      state.exitRecorded = true;
      remember("exit", id.toUpperCase() + " 路原始画面。时码连续，影子在照明落下以后仍然向楼外走动。");
    }
    later(1500, () => setStage(10), 9);
  }

  function closeShift(route) {
    const ending = route === "send" ? "witnessed"
      : route === "sign" && state.reportedUnknown && state.cutLine ? "relieved" : "filed";
    if (route === "send" && !canSend()) return;
    if (!perform(route === "send" ? "外线逐份核对底稿。屋里突然安静下来。" : "系统正在打印交接单。")) return;
    hidePlayback();
    audio.effect("paper");
    later(650, () => {
      signal(ending === "filed" ? "签名笔动了。你没有把手放过去。" : "门外有人把钥匙插进锁孔。");
      if (ending === "filed") {
        glitch("loop", 1500);
        audio.effect("rewind");
      } else {
        state.figures[0] = "distant";
        updateCameraEffects();
        audio.effect("key");
      }
    }, 10);
    later(3250, () => finish(ending), 10);
  }

  function extensionAction(id) {
    if (id.startsWith("breaker-")) return switchBreaker(id.slice(8));
    if (id.startsWith("stub-")) return takeStub(id.slice(5));
    if (id.startsWith("listen-")) return playTape(id.slice(7));
    if (id.startsWith("trust-")) return trustTape(id.slice(6));
    if (id.startsWith("tune-")) return tune(id.slice(5));
    if (id.startsWith("view-frame-")) return viewFrame(id.slice(11));
    if (id.startsWith("frame-")) return exportFrame(id.slice(6));
    switch (id) {
      case "scan-shelf": return scanShelves();
      case "lock-frequency": return lockFrequency();
      case "sample-stairs": return sampleStairs();
      case "skip-frame": return exportFrame(null);
      case "sign": case "auto-sign": case "send": return closeShift(id);
    }
  }

  const actions = {
    inspect: inspectLobby,
    unidentified: () => classifyHall(true),
    resident: () => classifyHall(false),
    replay: replayLift,
    cut: () => handleBasement(true),
    answer: () => handleBasement(false),
    hold: () => settleDoor(true),
    open: () => settleDoor(false),
  };

  function finish(id) {
    const ending = endings[id];
    hidePlayback();
    clearScare();
    if (ui["door-view"].open) ui["door-view"].close();
    state.mode = "ended";
    state.clockOverride = ending.clock;
    queue = [];
    checkpoint = null;
    store(checkpointKey, null);
    discovered.add(id);
    store("baiyu-night-shift-endings", [...discovered]);
    ui["end-label"].textContent = ending.label;
    ui["ending-title"].textContent = ending.title;
    ui["ending-text"].textContent = ending.text;
    ui["ending-count"].textContent = "已见结局 " + discovered.size + " / " + Object.keys(endings).length;
    ui["signal-note"].hidden = true;
    ui["end-screen"].hidden = false;
    ui["ending-title"].focus();
    ui.connection.textContent = "值守记录已封存";
    log(ending.label, id !== "relieved");
    renderClock();
    renderCamera();
    renderTasks();
    syncAudio();
  }

  function openPeephole() {
    if (!interactive() || state.busy) return;
    const danger = state.stage >= 2 || state.knocks >= 1;
    const opening = ++state.peepholeVisit;
    const lens = ui.lens;
    lens.removeAttribute("data-peer");
    lens.style.setProperty("--lens", asset(danger ? "service-stair" : "hall"));
    ui["door-description"].textContent = danger
      ? "声控灯亮着，楼梯门留了一道缝。门口没有人。"
      : "走廊的声控灯刚灭。猫眼外侧起了雾。";
    ui["door-view"].showModal();
    audio.effect(danger ? "breath" : "switch");
    if (!danger) return;

    const wait = 2200 + Math.random() * 3600;
    const portrait = state.stage >= 8 ? "rain-glass" : "threshold";
    later(wait, () => {
      if (!ui["door-view"].open || opening !== state.peepholeVisit) return;
      const surprise = state.stage >= 3 && Math.random() < .19 && !state.rareConsumed && !settings.gentle;
      if (surprise) {
        fright(state.stage >= 8 ? "glass" : "squeeze");
      } else {
        lens.style.setProperty("--peer", asset(portrait));
        lens.dataset.peer = "";
        ui["door-description"].textContent = Math.random() < .5
          ? "楼梯门缓慢合上，猫眼的玻璃内侧留了一指宽的雾。"
          : "外面的人影没动。它的反光在往门口走。";
        audio.effect("breath");
      }
      once("peephole-after", () => log("猫眼外的声控灯在同一秒内亮了两次。", true));
    }, state.stage);
  }

  const ambient = [
    {
      key: "steps", earliest: 0,
      run() {
        audio.effect("footsteps");
        signal("拾音记录：一步、两步、三步。还有一步在你这一侧。");
      },
    },
    {
      key: "knocks", earliest: 1,
      run() {
        state.knocks++;
        audio.effect("knock");
        log("门铃没有通电，门外却敲了三下。", true);
      },
    },
    {
      key: "shadow", earliest: 0, rooms: [0, 1, 3, 4, 6, 7],
      run() {
        const room = state.camera;
        state.figures[room] = state.figures[room] ? "" : "distant";
        updateCameraEffects();
        audio.effect("breath");
        signal(room === 6 ? "雨水只落在门槛外。门槛里有刚留下的脚印。" : "画面检测到遮挡，帧计数没有中断。");
      },
    },
    {
      key: "mirror", earliest: 2, rooms: [0, 2, 6, 7],
      run() {
        glimpse(state.stage >= 8 ? "rain-glass" : "wet-eye", 3600, "reflection");
        audio.effect("relay");
        signal("反光移动。画面里的物件没有移动。");
      },
    },
    {
      key: "clock", earliest: 2,
      run() {
        if (state.clockOverride) return;
        state.clockOverride = "02:17";
        glitch("loop", 2650);
        audio.effect("rewind");
        log("终端时间回到接班前。对讲声还没倒回去。", true);
        later(3750, () => { state.clockOverride = null; });
      },
    },
    {
      key: "electrical", earliest: 5, rooms: [1, 3, 4, 5],
      run() {
        audio.effect("breaker");
        glitch("outage", 1600);
        if (state.camera === 4) glimpse("panel-hand", 3200, "trace");
        signal("市电已经切断。总机仍监测到负载。");
      },
    },
    {
      key: "paper", earliest: 6, rooms: [4, 5, 7],
      run() {
        audio.effect("paper");
        if (state.camera === 5) glimpse("copier-face", 3400, "trace");
        signal("终端收到下一班的签收单，签收人的位置还空着。");
      },
    },
    {
      key: "waits", earliest: 8, rooms: [6, 7],
      run() {
        glimpse(state.camera === 7 ? "ceiling-face" : "rain-glass", 3500, "trace");
        audio.effect("breath");
        signal("信号源在屋内，天线却还在屋顶转动。");
      },
    },
    {
      key: "linger", earliest: 3, rooms: [1, 3, 6, 7], linger: true,
      run() {
        const camera = state.camera;
        signal("监控冻结。录像里的雨还在下。", 5200);
        audio.effect("rewind");
        glitch("loop", 2400);
        const canStartle = !state.rareConsumed && !settings.gentle && Math.random() < .29;
        later(1800 + Math.random() * 1350, () => {
          if (state.camera !== camera || state.busy || !interactive()
              || state.elapsed - state.lastControlAt < 3900) return;
          if (canStartle) fright(camera >= 6 ? "overhead" : "glass");
          else {
            state.figures[camera] = "closer";
            updateCameraEffects();
            log("冻结的两帧之间，监控里多了一道影子。", true);
          }
        }, state.stage);
      },
    },
  ];

  function nextAmbient() {
    const eligible = ambient.filter((cue) => cue.earliest <= state.stage
      && cue.key !== state.ambientPrevious
      && (!cue.rooms || cue.rooms.includes(state.camera))
      && (!cue.linger || state.elapsed - state.cameraAt > 10000));
    const unseen = eligible.filter((cue) => !state.seen.has("ambient-" + cue.key));
    const choices = unseen.length ? unseen : eligible;
    state.nextAmbient = state.elapsed + 7000 + Math.random() * 9800;
    if (!choices.length) return;
    const cue = choices[Math.floor(Math.random() * choices.length)];
    state.ambientPrevious = cue.key;
    state.seen.add("ambient-" + cue.key);
    cue.run();
  }

  function frame(now) {
    const delta = lastFrame === null ? 0 : Math.min(now - lastFrame, 120);
    lastFrame = now;
    if (running() && !paused()) {
      state.elapsed += delta;
      if (state.scareUntil && state.elapsed >= state.scareUntil) clearScare();
      if (state.signalUntil && state.elapsed >= state.signalUntil) {
        state.signalUntil = 0;
        ui["signal-note"].hidden = true;
      }
      if (state.glitch && state.elapsed >= state.glitchUntil) {
        state.glitch = "";
        updateCameraEffects();
      }
      if (state.feedUntil && state.elapsed >= state.feedUntil) {
        state.feedUntil = 0;
        updateCameraEffects();
      }
      while (queue.length && queue[0].at <= state.elapsed) {
        const job = queue.shift();
        if (job.stage === null || state.stage === job.stage) job.run();
      }
      if (interactive() && !state.busy && state.elapsed >= state.nextAmbient
          && state.elapsed - state.cameraAt > 2300 && state.elapsed - state.lastControlAt > 2800) {
        nextAmbient();
      }
      renderClock();
    }
    requestAnimationFrame(frame);
  }

  function showSettings() {
    if (ui.settings.open) return;
    if (ui.rules.open) ui.rules.close();
    if (ui["door-view"].open) ui["door-view"].close();
    if (!ui.scare.hidden) clearScare();
    ui.settings.showModal();
    syncAudio();
  }

  function showRules() {
    if (ui.rules.open || !ui.scare.hidden) return;
    ui.rules.showModal();
    syncAudio();
  }

  ui["start"].addEventListener("click", () => start());
  ui["resume-shift"].addEventListener("click", () => start("resume"));
  ui["field-clue"].addEventListener("click", readFieldClue);
  ui["notes-button"].addEventListener("click", showNotes);
  ui["start-muted"].addEventListener("click", () => start("mute"));
  ui["start-gentle"].addEventListener("click", () => start("gentle"));
  ui["settings-button"].addEventListener("click", showSettings);
  ui["rule-button"].addEventListener("click", showRules);
  ui.peephole.addEventListener("click", openPeephole);
  ui["close-playback"].addEventListener("click", hidePlayback);
  ui.restart.addEventListener("click", () => {
    resetState();
    ui.start.focus();
  });
  ui.volume.addEventListener("input", () => {
    settings.volume = Number(ui.volume.value);
    applySettings();
  });
  ui.mute.addEventListener("change", () => {
    settings.muted = ui.mute.checked;
    if (running() && !settings.muted) audio.unlock();
    applySettings();
  });
  ui.gentle.addEventListener("change", () => {
    settings.gentle = ui.gentle.checked;
    applySettings();
  });
  ui.actions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button || button.disabled || !interactive()) return;
    const id = button.dataset.action;
    state.lastControlAt = state.elapsed;
    if (Object.hasOwn(actions, id)) actions[id]();
    else extensionAction(id);
  });
  for (const button of channels) {
    button.addEventListener("click", () => selectCamera(Number(button.dataset.camera)));
  }
  for (const button of document.querySelectorAll("[data-close]")) {
    button.addEventListener("click", () => byId(button.dataset.close).close());
  }
  for (const dialog of dialogs) dialog.addEventListener("close", syncAudio);
  document.addEventListener("visibilitychange", () => {
    lastFrame = null;
    if (document.hidden && !ui.scare.hidden) clearScare();
    syncAudio();
  });
  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
    if (dialogs.some((dialog) => dialog.open)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      showSettings();
    } else if (/^[1-8]$/.test(event.key)) {
      selectCamera(Number(event.key) - 1);
    } else if (event.key.toLowerCase() === "v") {
      openPeephole();
    }
  });

  ui["camera-shadow"].style.setProperty("--shadow", asset("shadow"));
  resetState();
  applySettings();
  requestAnimationFrame(frame);
  for (const imageName of new Set([...cameras.map((room) => room.image), ...Object.values(scares).map((scene) => scene.image), "copier-face", "panel-hand", "threshold"])) {
    const image = new Image();
    image.src = "assets/" + imageName + ".webp";
  }
})();
