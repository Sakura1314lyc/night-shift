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
  ].map((id) => [id, byId(id)]));
  const channels = Array.from(document.querySelectorAll("[data-camera]"));
  const dialogs = [ui.settings, ui.rules, ui["door-view"]];
  const audio = new window.ShiftAudio();
  const asset = (name) => 'url("assets/' + name + '.webp")';
  const prefersGentle = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cameras = [
    { location: "一楼门厅", image: "lobby", position: "center 48%" },
    { location: "四楼走廊", image: "hall", position: "center 39%" },
    { location: "电梯轿厢", image: "lift", position: "center 51%" },
    { location: "负一层", image: "basement", position: "center 45%" },
  ];
  const scares = {
    lunge: { image: "visitor", caption: "已进入门厅", duration: 940, position: "42%" },
    shutter: { image: "wet-eye", caption: "04:04", duration: 1000, position: "42%" },
    mask: { image: "mask", caption: "层站识别失败", duration: 890, position: "37%" },
    doorway: { image: "threshold", caption: "信号来自值班室内", duration: 1230, position: "51%" },
    broadcast: { image: "visitor", caption: "交 接 人：0 4 1", duration: 1040, position: "38%" },
    breach: { image: "visitor", caption: "你开了门", duration: 1140, position: "46%" },
    squeeze: { image: "wet-eye", caption: "我看见你了", duration: 960, position: "49%" },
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
  };
  const recordings = {
    lift: { file: "intercom-lift", text: "「夜班交接，工号 041。别让门外的人知道，今晚轮到你。」", pan: -0.43 },
    basement: { file: "intercom-basement", text: "「查完了？现在，看看你身后。」", pan: -0.7 },
    door: { file: "intercom-door", text: "「041。是我。钥匙忘在里面了。」", pan: 0.75 },
    last: { file: "intercom-last", text: "「别开灯。它以为这里没人。」", pan: 0.23 },
  };
  const objectives = [
    "门厅感应器报了两次进出。核对 01 号画面，确认入口情况。",
    "四楼尽头有人背对摄像头。切到 02 号，再决定怎样登记。",
    "空电梯自己停在了四楼。切到 03 号，回听轿厢对讲。",
    "对讲录音里出现了你的工号。切到 04 号，处理负一层分机。",
    "有人到了值班室门外。门禁记录说来的人是上一班。",
  ];
  const actionSets = [
    [["inspect", "核对门厅画面"]],
    [["unidentified", "标记无法辨认"], ["resident", "登记为 404 住户", true]],
    [["replay", "回听轿厢对讲"]],
    [["cut", "切断负一层对讲"], ["answer", "接通并确认工号", true]],
    [["hold", "保持反锁，提交交接"], ["open", "开门交接", true]],
  ];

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
    ui.log.replaceChildren();
    for (const button of channels) button.removeAttribute("data-corrupt");

    state = {
      mode: "standby", elapsed: 0, stageAt: 0, stage: 0, camera: 0, cameraAt: 0,
      stageSignal: "", busy: false, doorCuePending: false, clockOverride: null,
      reportedUnknown: false, cutLine: false, knocks: 0, visits: [0, 0, 0, 0],
      seen: new Set(), figures: ["", "", "", ""], scareUntil: 0,
      glitch: "", glitchUntil: 0, feedUntil: 0, nextAmbient: 11500,
      ambientPrevious: null, lastScare: -6000, playbackVersion: 0,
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
  function paused() { return document.hidden || ui.settings.open || ui.rules.open; }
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
    view.toggleAttribute("data-watch", state.feedUntil > state.elapsed);
  }

  function renderCamera() {
    const current = cameras[state.camera];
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
      button.disabled = !running();
      button.toggleAttribute("data-corrupt", index === 3 && state.stage >= 3 && running());
    }
    ui.peephole.disabled = !running();
    updateCameraEffects();
  }

  function renderTasks() {
    const n = state.mode === "ended" ? 5 : state.stage;
    ui["task-count"].textContent = String(n).padStart(2, "0") + " / 05";
    ui.progress.style.setProperty("--completion", n * 20 + "%");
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
    const options = state.mode === "ended" ? [] : actionSets[state.stage];
    ui.actions.replaceChildren();
    for (const [id, label, risk] of options) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-button";
      button.dataset.action = id;
      button.toggleAttribute("data-risk", Boolean(risk));
      button.textContent = label;
      button.disabled = !running() || state.busy || state.doorCuePending || (state.stage < 4 && state.camera !== state.stage);
      ui.actions.append(button);
    }
    if (restoreActionFocus) ui.actions.querySelector("button:enabled")?.focus({ preventScroll: true });
  }

  function glitch(kind, duration) {
    state.glitch = kind;
    state.glitchUntil = state.elapsed + duration;
    updateCameraEffects();
  }

  function glimpse(name, duration = 900) {
    ui["camera-creep"].style.setProperty("--creep", asset(name));
    state.feedUntil = state.elapsed + duration;
    updateCameraEffects();
  }

  function clearScare() {
    ui.scare.hidden = true;
    state.scareUntil = 0;
  }

  function fright(form, key = form) {
    if (!running() || state.seen.has(key)) return;
    const delay = Math.max(0, state.lastScare + 1750 - state.elapsed);
    if (delay || !ui.scare.hidden) {
      later(Math.max(delay, 120), () => fright(form, key), state.stage);
      return;
    }

    state.seen.add(key);
    state.lastScare = state.elapsed;
    if (ui["door-view"].open) ui["door-view"].close();
    const scene = scares[form];
    ui.scare.dataset.form = form;
    ui.scare.style.setProperty("--entity", asset(scene.image));
    ui.scare.style.setProperty("--entity-y", scene.position);
    ui.scare.querySelector(".scare-caption").textContent = scene.caption;
    ui.scare.hidden = false;
    state.scareUntil = state.elapsed + scene.duration;
    audio.sting(form);
  }

  function playback(name, duration) {
    const recording = recordings[name];
    const version = ++state.playbackVersion;
    ui.playback.hidden = false;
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
    state.stageAt = state.elapsed;
    state.stageSignal = "";
    state.busy = false;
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
          glimpse("wet-eye");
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
    if (!interactive() || index === state.camera) return;
    state.camera = index;
    state.visits[index]++;
    state.cameraAt = state.elapsed;
    state.feedUntil = 0;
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
    log("工号 041 已接班。门禁反锁。");
    audio.room(0, 0);
    audio.effect("confirm");
    renderCamera();
    renderTasks();
    ui.actions.querySelector("button:enabled")?.focus({ preventScroll: true });
    for (const item of Object.values(recordings)) audio.loadVoice(item.file);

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
    if (!perform("正在逐帧核对门厅录像。")) return;
    audio.effect("confirm");
    later(430, () => {
      state.figures[0] = "distant";
      updateCameraEffects();
      audio.effect("footsteps");
      log("入口记录：进入 1，离开 0。");
    }, 0);
    later(1850, () => {
      state.figures[0] = "closer";
      glitch("drag", 690);
      log("系统开始回放下一帧。", true);
    }, 0);
    later(3050, () => {
      state.figures[0] = "";
      fright("lunge");
    }, 0);
    later(4100, () => {
      log("门厅录像最后一帧已损坏。");
      setStage(1);
    }, 0);
  }

  function classifyHall(unknown) {
    if (!perform("正在保存四楼住户登记。")) return;
    state.reportedUnknown = unknown;
    log(unknown ? "四楼身份登记：无法辨认。" : "系统将走廊来人登记为 404 住户。", !unknown);
    audio.effect(unknown ? "confirm" : "line");
    later(940, () => {
      state.figures[1] = "closer";
      glitch("drag", 630);
    }, 1);
    later(1890, () => {
      state.figures[1] = "";
      fright("shutter");
    }, 1);
    later(3050, () => {
      if (!unknown) log("四楼登记册写着两个相同的名字。", true);
      setStage(2);
    }, 1);
  }

  function replayLift() {
    if (!perform("正在回听轿厢对讲。注意说话人的工号。")) return;
    playback("lift", 11000);
    log("录音来自 03 号机位，录制时间在今晚之后。", true);
    later(4400, () => {
      audio.effect("chime");
      glitch("drop", 690);
      log("电梯在两层楼之间停住了。");
    }, 2);
    later(6200, () => {
      state.figures[2] = "";
      fright("mask");
    }, 2);
    later(7290, () => setStage(3), 2);
  }

  function handleBasement(cut) {
    if (!perform(cut ? "正在隔离负一层分机。" : "正在接通负一层分机。")) return;
    hidePlayback();
    state.cutLine = cut;
    audio.effect("power");
    glitch("black", 950);
    log(cut ? "负一层分机已隔离。仍检测到回呼。" : "负一层分机已接通。对方已确认 041。", true);
    later(820, () => playback("basement", 8500), 3);
    later(4000, () => {
      state.figures[3] = "closer";
      updateCameraEffects();
      audio.effect("breath");
    }, 3);
    later(5150, () => {
      state.figures[3] = "";
      fright(cut ? "doorway" : "broadcast");
    }, 3);
    later(6680, () => {
      hidePlayback();
      setStage(4);
      audio.effect("knock");
      log("有人敲了现实这一侧的门。", true);
      later(780, () => playback("door", 7200), 4);
      later(4650, () => {
        state.doorCuePending = false;
        state.stageSignal = "";
        renderTasks();
      }, 4);
    }, 3);
  }

  function settleDoor(keepLocked) {
    if (!perform(keepLocked ? "正在提交离岗记录。先别碰门把手。" : "正在解除值班室反锁。")) return;
    hidePlayback();
    if (keepLocked) {
      log("反锁继续生效。");
      audio.effect("knock");
      later(1280, () => {
        glitch("black", 1070);
        audio.effect("power");
        log("停电。机械锁仍在反锁位置。", true);
        if (!state.reportedUnknown || !state.cutLine) fright("broadcast", "filing-overwrite");
      }, 4);
      later(3450, () => {
        if (state.reportedUnknown && state.cutLine) playback("last", 7000);
      }, 4);
      later(6900, () => finish(state.reportedUnknown && state.cutLine ? "relieved" : "filed"), 4);
    } else {
      ui["door-state"].toggleAttribute("data-open", true);
      ui["door-state"].lastChild.textContent = " 已解锁";
      audio.effect("confirm");
      log("值班室已解锁。门外人员不在访客名单。", true);
      later(940, () => {
        glitch("black", 1800);
        audio.effect("breath");
      }, 4);
      later(2120, () => fright("breach"), 4);
      later(3530, () => finish("replaced"), 4);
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
    discovered.add(id);
    store("baiyu-night-shift-endings", [...discovered]);
    ui["end-label"].textContent = ending.label;
    ui["ending-title"].textContent = ending.title;
    ui["ending-text"].textContent = ending.text;
    ui["ending-count"].textContent = "已见结局 " + discovered.size + " / " + Object.keys(endings).length;
    ui["end-screen"].hidden = false;
    ui["ending-title"].focus();
    ui.connection.textContent = "值守记录已封存";
    log(ending.label, id !== "relieved");
    renderClock();
    renderCamera();
    renderTasks();
    syncAudio();
  }

  function disturbIdleWatch() {
    if (state.stage < 2 || state.elapsed - state.cameraAt < 13500) return;
    once("long-watch", () => {
      glitch("black", 930);
      audio.effect("power");
      log("录像冻结。有人在死掉的那一帧里动了。", true);
      const current = state.camera;
      later(850, () => {
        if (state.camera === current && !state.busy && !ui["door-view"].open) {
          fright("broadcast", "long-watch-broadcast");
        }
      }, state.stage);
    });
  }

  function openPeephole() {
    if (!interactive() || state.busy) return;
    const danger = state.stage >= 2 || state.knocks >= 1;
    ui.lens.style.setProperty("--lens", asset(danger ? "threshold" : "hall"));
    ui["door-description"].textContent = danger
      ? "走廊尽头站着一个人。你眨眼时，他没有动。"
      : "走廊的声控灯刚灭。猫眼外侧起了雾。";
    ui["door-view"].showModal();
    audio.effect(danger ? "breath" : "switch");
    if (danger && !state.seen.has("squeeze")) {
      later(1520, () => {
        if (!ui["door-view"].open) return;
        log("猫眼从外面被碰了一下。", true);
        fright("squeeze");
      }, state.stage);
    }
  }

  const ambient = [
    {
      key: "steps", earliestStage: 0,
      run() {
        audio.effect("footsteps");
        log("拾音器录到四步，最后一步来自值班室。");
      },
    },
    {
      key: "three-knocks", earliestStage: 0,
      run() {
        state.knocks++;
        audio.effect("knock");
        log("门禁没有响。有人在敲门。", true);
      },
    },
    {
      key: "light", earliestStage: 1,
      run() {
        glitch("drop", 880);
        audio.effect("power");
        log("走廊与值班室的灯同时暗了一拍。");
      },
    },
    {
      key: "double-record", earliestStage: 1,
      run() {
        glimpse("wet-eye", 960);
        audio.effect("breath");
        log("画面前景出现未知反光。");
      },
    },
    {
      key: "clock-loops", earliestStage: 2,
      run() {
        if (state.clockOverride) return;
        state.clockOverride = "02:17";
        glitch("drag", 690);
        log("系统时间回到了接班前。", true);
        later(4300, () => { state.clockOverride = null; });
      },
    },
    {
      key: "corrupt", earliestStage: 3,
      run() {
        glitch("black", 650);
        audio.effect("line");
        log("检测到未经登记的画面源。", true);
        if (state.camera !== 3) glimpse("mask", 950);
      },
    },
  ];

  function nextAmbient() {
    const eligible = ambient.filter((cue) => cue.earliestStage <= state.stage && cue.key !== state.ambientPrevious);
    const unseen = eligible.filter((cue) => !state.seen.has("ambient-" + cue.key));
    const choices = unseen.length ? unseen : eligible;
    const cue = choices[Math.floor(Math.random() * choices.length)];
    state.ambientPrevious = cue.key;
    state.seen.add("ambient-" + cue.key);
    state.nextAmbient = state.elapsed + 11000 + Math.random() * 6500;
    cue.run();
  }

  function frame(now) {
    const delta = lastFrame === null ? 0 : Math.min(now - lastFrame, 120);
    lastFrame = now;
    if (running() && !paused()) {
      state.elapsed += delta;
      if (state.scareUntil && state.elapsed >= state.scareUntil) clearScare();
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
      if (interactive() && !state.busy && state.elapsed >= state.nextAmbient && state.elapsed - state.cameraAt > 1800) {
        nextAmbient();
        disturbIdleWatch();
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
    if (button && !button.disabled) actions[button.dataset.action]();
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
    } else if (/^[1-4]$/.test(event.key)) {
      selectCamera(Number(event.key) - 1);
    } else if (event.key.toLowerCase() === "v") {
      openPeephole();
    }
  });

  ui["camera-shadow"].style.setProperty("--shadow", asset("shadow"));
  resetState();
  applySettings();
  requestAnimationFrame(frame);
  for (const imageName of new Set([...cameras.map((room) => room.image), ...Object.values(scares).map((scene) => scene.image)])) {
    const image = new Image();
    image.src = "assets/" + imageName + ".webp";
  }
})();
