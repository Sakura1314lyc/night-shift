window.createDeepShift = (game) => {
  "use strict";

  const data = window.NightShiftDeepData;
  const { levels, slots, doors, rainSigns, stamps, inserts, recordings } = data;
  const { esc, button, link, card, scene } = game;
  const own = (obj, key) => Object.hasOwn(obj, key);
  const state = () => game.state().deep;
  const flowNames = ["冷水", "回水", "排水"];
  const fields = [["meter", "gauge"], ["breaker", "tag"], ["drain", "pulse"]];
  const floorId = (room) => "sub-" + room;
  const doorId = (number) => "resident-" + number;
  const owned = (id) => state().items.includes(id);
  const modes = { slow: "贴墙慢行", fast: "快步穿过" };
  const headerTalk = {
    rain: "问门外的雨往哪边落",
    seal: "问回执背面的压痕",
    memory: "问上一次接班发生了什么",
  };
  const sourceLabels = ["冷水表", "回水刻牌", "排水栈道"];
  const taskTitles = ["查清回水层", "核验住户身份", "复原无名磁带"];

  function fresh() {
    const world = data.make();
    return {
      world, items: [], cabinetOpened: false,
      below: {
        entered: false, room: "gate", visited: ["gate"], checked: [],
        steps: 0, battery: 5, lamp: true, pace: "slow", noise: 0,
        shadow: world.shadow, warned: false, losses: 0,
        observed: [false, false, false], dials: [null, null, null],
        drained: false, powered: false, ladder: false,
        stateLine: "", aiming: false, pumpReport: "", markers: [],
      },
      resident: {
        door: doors[0].id, questions: {}, seal: false, rain: false, verified: null,
        prepared: false, tryDoor: [], greeted: [], report: "",
      },
      tape: { slots: ["", "", ""], playback: "", complete: false, tested: 0, decoys: 0, made: false,
        calibration: [], reference: false, tuned: false, spliceReport: "", echoReport: "" },
    };
  }

  function validWorld(world) {
    return world?.version === 1
      && Array.isArray(world.layout) && world.layout.length === slots.length
      && world.layout[0] === "gate" && new Set(world.layout).size === slots.length
      && world.layout.every((room) => own(levels, room))
      && Array.isArray(world.dials) && world.dials.length === 3
      && Array.isArray(world.claims) && world.claims.length === doors.length
      && Array.isArray(world.splice) && world.splice.length === 3
      && Array.isArray(world.colors) && world.colors.length === 2
      && Number.isInteger(world.witness) && world.witness >= 0 && world.witness < doors.length;
  }

  function restore(snapshot, initial = fresh()) {
    if (!validWorld(snapshot?.world)) return initial;
    const value = {
      ...initial,
      ...snapshot,
      items: Array.isArray(snapshot.items) ? [...new Set(snapshot.items.filter((item) => own(inserts, item)))] : [],
      below: { ...initial.below, ...snapshot.below },
      resident: { ...initial.resident, ...snapshot.resident },
      tape: { ...initial.tape, ...snapshot.tape },
    };
    if (!Array.isArray(value.world.echoPattern)) value.world.echoPattern = initial.world.echoPattern;
    if (!own(levels, value.below.room)) value.below.room = "gate";
    if (!own(levels, value.below.shadow) || value.below.shadow === "gate") value.below.shadow = value.world.shadow;
    if (!doors.some((entry) => entry.id === value.resident.door)) value.resident.door = doors[0].id;
    if (!Array.isArray(value.tape.slots) || value.tape.slots.length !== 3) value.tape.slots = ["", "", ""];
    return value;
  }

  function room() {
    return levels[state().below.room];
  }

  function activeDoor() {
    return doors.find((entry) => entry.id === state().resident.door);
  }

  function current(route) {
    if (route === "below") return floorId(state().below.room);
    if (route === "residents") return doorId(state().resident.door);
    if (route === "workbench") return "workbench";
    return null;
  }

  function audioRoom(route) {
    if (route === "below") return ({ gate: 3, pump: 4, lockers: 11, breaker: 4, drain: 7, meter: 8, projection: 5, well: 3 })[state().below.room];
    return route === "residents" ? 9 : 10;
  }

  function dimmed(route) {
    const below = state().below;
    return route === "below" && below.entered && (!below.battery || !below.lamp);
  }

  function change(message, sound) {
    if (message) game.feedback(message);
    if (sound) game.sound(sound);
    game.save();
    game.render();
  }

  function give(id) {
    if (owned(id)) return false;
    state().items.push(id);
    const item = inserts[id];
    game.note("deep-item-" + id, item.title, item.from + "。 " + item.text);
    return true;
  }

  function leadChecks() {
    return [state().below.drained && state().below.powered && owned("b"),
      Boolean(state().resident.verified), state().tape.complete];
  }

  function leads() {
    if (game.finished()) return "";
    const nav = [["below", taskTitles[0]], ["residents", taskTitles[1]], ["workbench", taskTitles[2]]];
    const checked = leadChecks();
    return '<div class="deep-leads"><div class="card-top"><h2>深层调查</h2><span>' + checked.filter(Boolean).length + ' / 3</span></div>'
      + '<ul class="checklist">' + nav.map(([page, title], i) => '<li><b aria-hidden="true">' + (checked[i] ? '✓' : '·') + '</b><a data-page="' + page
        + '" href="' + game.href(page) + '">' + title + '</a></li>').join("") + '</ul></div>';
  }

  function entryLink(at) {
    if (at === "utility" || at === "basement") return link("below", "沿检修梯下到回水层");
    if (at === "hall" || at === "room404") return link("residents", "去四楼逐户核验");
    if (at === "booth" || at === "archive") return link("workbench", "到录音室检查证物");
    return "";
  }

  function cabinet() {
    const active = state().cabinetOpened;
    return card("旧轮班退件", active ? "已查看" : "留在档袋里",
      "<p>有人把一截带子退回来了，档袋内侧被剪出一个口子。可以拿去录音室对照。</p>"
      + '<div class="controls">' + button("deep-cabinet", active ? "已收进证物袋" : "取出退回的磁带", "", { disabled: active }) + "</div>");
  }

  function belowMap() {
    const deep = state();
    const b = deep.below;
    const adjacent = moves();
    return '<div class="sub-map" role="group" aria-label="已勘查的回水层图">' + deep.world.layout.map((zone, index) => {
      const [x,y] = slots[index];
      const visible = b.visited.includes(zone);
      const currentMark = zone === b.room;
      const near = adjacent.find((connection) => connection.next === zone);
      const name = visible ? levels[zone].name : zone === "well" && b.drained ? "水封已开" : "未勘查";
      const attrs = ' class="sub-cell" style="grid-column:' + (x+1) + ';grid-row:' + (y+1) + '"';
      const unknown = !visible ? " data-unknown" : "";
      const marker = b.markers.includes(zone) ? '<i class="map-pin" aria-label="有荧光路标"></i>' : "";
      const copy = marker + '<span>' + esc(name) + '</span>';
      if (near && !near.blocked) {
        return '<button' + attrs + unknown + ' type="button" data-command="deep-map-move" data-arg="' + near.id
          + '" aria-label="' + esc("沿" + near.name + "前往" + name) + '">' + copy + '<small>可前往</small></button>';
      }
      return '<div' + attrs + unknown + (currentMark ? ' data-here aria-current="location"' : '') + '>' + copy
        + (currentMark ? '<small>当前位置</small>' : near?.blocked ? '<small>水封</small>' : '') + '</div>';
    }).join("") + "</div>";
  }

  function proximity() {
    const b = state().below;
    if (!b.entered || b.room === "gate") return "铁栅以内";
    if (b.warned) return "同一间";
    const steps = data.path(state().world.layout, b.room, b.shadow, b.drained).length - 1;
    if (steps === 0) return "水声贴得很近";
    if (steps === 1) return "隔一段路";
    if (steps === 2) return "还有两段";
    return "很远";
  }

  function belowControls() {
    const b = state().below;
    const exits = data.exits(state().world.layout, b.room, b.drained, b.ladder);
    const escapeLine = b.room === "gate" ? link("building", "从铁栅返到一楼", "lobby")
      : button("deep-return", "沿原路撤到铁栅", "", { risk: b.warned });
    const travel = exits.map(({ id, name, next, blocked }) =>
      button("deep-move", esc(id === "ladder" ? name : name + (b.visited.includes(next) ? " · " + levels[next].name : "")) + (blocked ? " · 水封" : ""),
        id, { disabled: blocked })).join("");
    const light = button("deep-lamp", b.lamp && b.battery ? "压低巡检灯" : "打开巡检灯", "", { disabled: !b.battery });
    const refill = b.room === "gate" ? button("deep-charge", "给巡检灯手摇充电", "", { disabled: b.battery >= 6 }) : "";
    const modesBar = Object.keys(modes).map((id) => button("deep-pace", modes[id], id, { pressed: b.pace === id })).join("");
    const marker = b.markers.includes(b.room);
    const pin = button("deep-marker", marker ? "取回荧光路标" : "放置荧光路标", "", { disabled: !marker && b.markers.length >= 3 });
    return '<div class="sub-controls"><div class="controls">' + travel + '</div><div class="controls">' + modesBar + light + refill
      + pin + escapeLine + "</div><small>方向键移动　·　H 躲藏　·　L 切换巡检灯</small></div>";
  }

  function inlineReport(copy) {
    return copy ? '<p class="local-result">' + esc(copy) + "</p>" : "";
  }

  function zoneTools() {
    const deep = state();
    const b = deep.below;
    if (b.room === "pump") {
      const dials = flowNames.map((label, i) => {
        const numbers = [0,1,2,3].map((value) => button("deep-valve", value.toString(), i + "|" + value,
          { pressed: b.dials[i] === value, disabled: b.drained })).join("");
        return '<div class="valve"><strong>' + label + '</strong><div class="controls">' + numbers + '</div></div>';
      }).join("");
      const facts = b.observed.map((known, index) => sourceLabels[index] + " " + (known ? deep.world.dials[index] : "？")).join("　");
      return card("开泵控制板", b.drained ? "水位已退" : "三路阀轮",
        '<div class="field-reading">' + esc(facts) + '</div><div class="valve-grid">' + dials
        + '</div><div class="controls">' + button("deep-pump", b.drained ? "水泵已打开" : "合上启动手柄", "",
          { disabled: b.drained || b.dials.some((value) => value === null) }) + "</div>" + inlineReport(b.pumpReport));
    }
    if (b.room === "well") return card("井内卡盒", owned("b") ? "已打捞" : "离取物环半步",
      '<p>井口的取物环可以牵住卡盒。磁钩够得到。</p><div class="controls">'
      + button("deep-dredge", owned("b") ? "沉水残带已收好" : "用磁钩把卡盒拉上来", "", { disabled: !owned("magnet") || owned("b") }) + "</div>");
    if (b.room === "projection") return card("封存机座", b.powered ? "接通" : "保险口缺件",
      '<p>机座记得最近一次签到。接通后可以看留在里面的残带。</p><div class="controls">'
      + button("deep-fuse", b.powered ? "保险芯已接通" : "装入保险芯", "", { disabled: !owned("fuse") || b.powered })
      + button("deep-spool", owned("c") ? "机座残带已收好" : "取出机座内的残带", "", { disabled: !b.powered || owned("c") })
      + (deep.tape.complete ? button("finish", "用完整旧带覆盖这次签到", "voided") : link("workbench", "去录音室拼接旧带"))
      + "</div>");
    if (b.room === "drain" && b.drained) return card("检修短梯", b.ladder ? "接通铁栅" : "可以拉拢",
      '<p>低水位释放了浮标。拉下把手，就能走短梯回到铁栅。</p><div class="controls">'
      + button("deep-ladder", b.ladder ? "短梯已接通" : "拉下检修短梯", "", { disabled: b.ladder }) + "</div>");
    return "";
  }

  function renderBelow() {
    const b = state().below;
    const location = room();
    const shot = scene({ id: floorId(b.room), name: location.name, image: location.image, position: location.position, floor: "B2" },
      b.entered ? "巡检灯" : "安全线", false, "现场 / B2");
    if (!b.entered) return card("回水层入口", "B2", shot + '<div class="panel-footer"><div class="field-reading">'
      + esc(location.intro) + '</div><p>沿铁栅下去后，可按各处水声选路。贴墙走会减小响动，静下来能让跟在后面的东西走远。</p>'
      + '<div class="controls">' + button("deep-enter", "推开内侧铁栅", "", { className: "primary" })
      + link("building", "先回楼层图") + "</div></div>", "scene-card");
    const baits = b.aiming ? renderBaitChoices() : "";
    const warning = b.warned ? '<p class="danger-note" role="status">水声停在脚边。下一步要离开这里，或找遮挡。</p>' : "";
    const first = card(location.name, b.drained ? "低水位" : "积水", shot + '<div class="panel-footer">'
      + '<div class="sub-readings"><span>脚步 <b>' + esc(proximity()) + '</b></span><span>响动 <b>' + b.noise
      + ' / 8</b></span><span>灯电 <b>' + b.battery + ' / 6</b></span><span>声诱器 <b>' + state().tape.decoys + '</b></span></div>'
      + warning + '<div class="field-reading" id="sub-report">' + esc(b.stateLine || location.intro) + '</div>'
      + '<div class="controls">' + location.marks.map(([id, label]) => button("deep-inspect", label, id)).join("")
      + button("deep-hide", location.refuge ? "躲进遮挡等一拍" : "贴地停一拍")
      + button("deep-decoy", b.aiming ? "取消投放诱声" : "准备投放诱声", "", { disabled: !state().tape.decoys || b.room === "gate" })
      + '</div>' + baits + "</div>", "scene-card");
    return '<div class="below-layout">' + first + card("通道与回路", b.visited.length + " / 8 勘查", belowMap() + belowControls(), "sub-navigation")
      + "</div>" + zoneTools() + card("收好工具再走", state().items.length + " 件物件",
        '<div class="controls">' + link("workbench", "查看证物 / 制作诱声盒") + link("residents", "回四楼核实住户") + "</div>");
  }


  function renderResidents() {
    const deep = state();
    const r = deep.resident;
    const unit = activeDoor();
    const proof = deep.world.claims[doors.indexOf(unit)];
    const current = r.questions[unit.id] || [];
    const sceneLabel = r.verified === unit.id ? "住户已核验" : "门链仍挂着";
    const renderDoor = scene({ id: doorId(unit.id), name: unit.name + " 室", image: unit.image,
      position: "center 46%", floor: "4F" }, sceneLabel, true, unit.name + " 室门外");
    const choices = doors.map((entry) => button("deep-door", entry.name + (r.verified === entry.id ? " · 已核验"
      : r.greeted.includes(entry.id) ? " · 已敲门" : ""), entry.id, { pressed: entry.id === unit.id })).join("");
    const lines = [];
    if (current.includes("rain")) lines.push(['门外的雨', '「' + rainSigns[proof.rain] + '。」']);
    if (current.includes("seal")) lines.push(['回执压痕', '「' + stamps[proof.seal] + '。正面只印着房间号。」']);
    if (current.includes("memory")) lines.push(["上次接班", (unit.id === trueDoor() ? recordings.witness : recordings.imposter).text]);
    const replies = lines.map(([topic, reply]) => '<div><dt>' + topic + "</dt><dd>" + esc(reply) + "</dd></div>").join("");
    const questions = Object.entries(headerTalk).map(([id, text]) => button("deep-ask", text, id)).join("");
    const check = button("deep-verify", r.verified === unit.id ? "身份已核验" : "核验这个住户", "",
      { disabled: Boolean(r.verified) || !r.rain || !r.seal || !current.includes("rain") || !current.includes("seal") });
    const ready = r.verified === unit.id;
    const take = ready ? button("deep-witness-tape", owned("a") ? "残带已收好" : "接过住户的残带", "", { disabled: owned("a") }) : "";
    const prepare = ready ? button("deep-prepare", r.prepared ? "住户已经带灯" : "把备用灯交给住户", "", { disabled: r.prepared }) : "";
    const exit = ready ? (canEnd("shelter")
      ? button("finish", "护送住户走备用楼梯", "shelter", { className: "primary" })
      : '<p>要护送住户，先给对方留一盏灯，再恢复应急回路或接通回水层短梯。</p>') : "";
    const caption = '<div class="field-reading">' + esc(unit.note) + '</div>';
    const each = card(unit.name + " 室", r.verified === unit.id ? "可信" : "身份待查", renderDoor
      + '<div class="panel-footer">' + caption + '<div class="controls">' + button("deep-knock", "在门上敲两下")
      + button("deep-peek", "从门缝照进去", "", { risk: r.tryDoor.includes(unit.id) }) + "</div></div>", "scene-card");
    const proofUI = '<div class="verification"><div><strong>雨棚录像</strong><p>'
      + esc(r.rain ? rainSigns[deep.world.rain] : "尚未调出") + '</p></div><div><strong>值守回执</strong><p>'
      + esc(r.seal ? stamps[deep.world.seal] : "尚未核对") + "</p></div></div>";
    return card("四楼门牌", "四处信号", '<p>有人在同一晚报了四次住户身份。独立证据藏在雨棚录像和楼下回执中。</p>'
        + '<div class="controls">' + choices + "</div>") + each
      + card("问话和核验", r.verified ? "已核验 " + r.verified : "暂未确认", '<p>先比对两条独立证据，再判断哪扇门后的人能信。</p>'
        + '<div class="controls">' + button("deep-rain-proof", r.rain ? "复看雨棚录像" : "调出雨棚录像")
        + button("deep-seal-proof", r.seal ? "复看值守回执" : "翻开值守回执") + "</div>" + proofUI
        + '<div class="controls">' + questions + '</div>' + (replies ? '<dl class="notes-list">' + replies + "</dl>" : "")
        + '<div class="controls evidence-actions">' + check + take + prepare + "</div>" + inlineReport(r.report) + exit);
  }

  function renderInventory() {
    if (!state().items.length) return "<p>证物袋还是空的。回水层和四楼住户都有能带回来的东西。</p>";
    return '<div class="inventory-grid">' + state().items.map((id) => {
      const item = inserts[id];
      return '<article><strong>' + esc(item.title) + '</strong><small>' + esc(item.from) + '</small><p>' + esc(item.text)
        + '</p></article>';
    }).join("") + "</div>";
  }

  function spliceText(part) {
    const [first, last] = data.spliceMarks(state().world, part);
    return esc(first + " → " + last);
  }

  function renderSlots() {
    const t = state().tape;
    const rendered = t.slots.map((part, index) => {
      const heading = part ? inserts[part].title : "空槽";
      const subtitle = part ? spliceText(part) : "从下方放入或拖一段残带";
      const num = index + 1;
      const filled = Boolean(part);
      const aria = ' aria-label="第 ' + num + ' 个拼接槽"';
      const prev = filled && index > 0 && !t.complete ? button("deep-slide", "左移", index + "|-1") : "";
      const after = filled && index < 2 && !t.complete ? button("deep-slide", "右移", index + "|1") : "";
      const remove = filled && !t.complete ? button("deep-remove-strip", "取出", String(index)) : "";
      return '<div class="tape-slot" data-slot="' + index + '"' + aria + (filled ? ' data-filled' : "") + '><span class="slot-num">'
        + num + '</span><strong>' + esc(heading) + '</strong><span>' + subtitle + '</span><div class="controls">'
        + prev + after + remove + '</div></div>';
    }).join("");
    return '<div class="tape-slots">' + rendered + "</div>";
  }

  function renderStrips() {
    const t = state().tape;
    const present = ["a", "b", "c", "x"].filter(owned);
    if (!present.length) return "<p>带回残带后可以在这里试听、拖到拼接槽或用按钮放置。</p>";
    return '<div class="strip-list">' + present.map((part) => {
      const name = inserts[part].title;
      const taken = t.slots.includes(part);
      const options = button("deep-listen", "试听", part, { pressed: part === t.playback })
        + button("deep-place", taken ? "已入槽" : "放入空槽", part,
          { disabled: t.complete || taken || !t.slots.includes("") });
      return '<article class="tape-strip"' + (!t.complete ? ' draggable="true" data-strip="' + part + '"' : "") + '><div><strong>'
        + esc(name) + '</strong><small>' + spliceText(part) + '</small></div><div class="controls">' + options + '</div></article>';
    }).join("") + '</div>';
  }

  function renderCalibration() {
    const t = state().tape;
    if (!owned("x") && !state().below.powered) return "";
    const pattern = state().world.echoPattern;
    const bars = (t.reference ? pattern : []).map((value) => '<i class="wave-beat' + (value ? ' long' : '') + '" aria-hidden="true"></i>').join("");
    const aria = t.reference ? "回拨波形：" + pattern.map((value) => value ? "长" : "短").join("、") : "尚未播放";
    const entries = Array.from({ length: 4 }, (_, i) => {
      const value = t.calibration[i];
      return '<span class="pulse-entry">' + (typeof value !== "number" ? "·" : value ? "长" : "短") + '</span>';
    }).join("");
    return card("校准声诱回拨", t.tuned ? "额外诱声已校准" : "四个脉冲",
      '<p>把机器的回拨按原样输入。长短可以听出来，播放后也会留下波形。校准成功额外获得一次诱声。</p>'
      + '<div class="controls">' + button("deep-echo-reference", t.reference ? "重听原始回拨" : "播放原始回拨")
      + '</div><div class="pulse-reference" role="img" aria-label="' + esc(aria) + '">' + (bars || '<span>等待回拨</span>') + '</div>'
      + '<div class="pulse-entries" aria-label="你的输入">' + entries + '</div><div class="controls">'
      + button("deep-echo-key", "短", "0", { disabled: t.tuned || t.calibration.length >= 4 || !t.reference })
      + button("deep-echo-key", "长", "1", { disabled: t.tuned || t.calibration.length >= 4 || !t.reference })
      + button("deep-echo-undo", "退一格", "", { disabled: t.tuned || !t.calibration.length })
      + button("deep-echo-test", "提交回拨", "", { disabled: t.tuned || t.calibration.length !== 4 }) + "</div>" + inlineReport(t.echoReport));
  }

  function reference() {
    if (!owned("x") && !state().below.powered) return;
    state().tape.reference = true;
    if (!state().tape.tuned) state().tape.echoReport = "";
    game.sequence(state().world.echoPattern);
    change("原始回拨已经播过。按听到或看到的长短顺序输入。");
  }

  function echoKey(value) {
    const t = state().tape;
    if (t.tuned || !t.reference || t.calibration.length >= 4 || !["0","1"].includes(value)) return;
    t.calibration.push(Number(value));
    t.echoReport = "";
    game.sequence([Number(value)]);
    change("已输入 " + t.calibration.length + " / 4 个脉冲。");
  }

  function undoEcho() {
    const t = state().tape;
    if (t.tuned || !t.calibration.length) return;
    t.calibration.pop();
    change("已退回最后一个脉冲。", "switch");
  }

  function testEcho() {
    const d = state();
    const t = d.tape;
    if (t.tuned || !t.reference || t.calibration.length !== 4) return;
    const pattern = d.world.echoPattern;
    const first = pattern.findIndex((value, i) => t.calibration[i] !== value);
    if (first >= 0) {
      t.calibration = t.calibration.slice(0, first);
      t.echoReport = "第 " + (first + 1) + " 个脉冲不合。之前正确的输入已经保留。";
      change(t.echoReport, "rewind");
      return;
    }
    t.tuned = true;
    t.echoReport = "校准通过，获得一次额外诱声。";
    if (t.made) t.decoys++;
    game.note("deep-echo", "回拨已校准", "脚步声已经与机器的四段回拨同步。可多使用一次声诱。" );
    change(t.made ? "声诱盒多了一次余量。" : "校准成功。组装声诱盒时会获得三次余量。", "confirm");
  }

  function renderWorkbench() {
    const t = state().tape;
    const canMake = owned("blank") && owned("tin");
    const photo = scene({ id: "workbench", name: "录音台", image: "sub-projection", position: "center 50%", floor: "1F" },
      "局部照明", true, "录音设备");
    const sample = t.playback ? '<div class="recording" id="splice-transcript"><strong>试听字幕</strong><p>'
      + esc(recordings[t.playback].text) + "</p></div>" : "";
    const test = button("deep-test-splice", t.complete ? "旧带已复原" : "试播三个槽位", "", {
      disabled: t.complete || t.slots.some((value) => !value),
    }) + button("deep-clear-splice", "清空槽位", "", { disabled: t.complete || t.slots.every((value) => !value) });
    const decoded = t.complete ? '<div class="field-reading">完整录音已经恢复。把带子带回回水层的封存放映间，可以覆盖这次签到。</div>'
      + '<div class="controls">' + button("deep-listen", "重听完整旧带", "whole")
      + link("below", "带旧带回机座") + "</div>" : "";
    return card("工作台", "证物 / 磁带", photo, "scene-card photo-only")
      + card("拼接无名磁带", t.complete ? "已复原" : t.tested ? "已试播 " + t.tested + " 次" : "需要三段", '<p>从起端接到止端。相邻两段的切线应接得上。可以拖放，也可用左右移与取出调整。</p>'
        + renderSlots() + renderStrips() + '<div class="controls evidence-actions">' + test + "</div>" + inlineReport(t.spliceReport) + sample + decoded)
      + card("制作声诱盒", t.decoys + " 次余量", '<p>用空白磁带和薄铁盒复制脚步声。回水层遇到近距离追踪时，可以把声音留在另一段通道。</p>'
        + '<div class="controls">' + button("deep-make-decoy", t.made ? "已经组装" : "装配两次诱声", "",
          { disabled: !canMake || t.made }) + link("below", "去回水层找器材") + "</div>")
      + renderCalibration() + card("证物袋", state().items.length + " 件", renderInventory());
  }

  function render(route) {
    if (route === "below") return renderBelow();
    if (route === "residents") return renderResidents();
    return renderWorkbench();
  }

  function canEnd(id) {
    const d = state();
    if (id === "shelter") return Boolean(d.resident.verified && d.resident.prepared
      && (game.state().solved.includes("power") || d.below.ladder));
    if (id === "voided") return Boolean(d.tape.complete && d.below.powered && d.below.room === "projection" && game.route() === "below");
    return false;
  }

  function exitOptions() {
    return '<div class="controls deep-end-options">'
      + (canEnd("shelter") ? button("finish", "护送已核实的住户离开", "shelter")
        : link("residents", "先核验门后的住户"))
      + link("workbench", "检查无名磁带") + "</div>";
  }


  function enter() {
    const b = state().below;
    if (b.entered) return;
    b.entered = true;
    b.stateLine = levels.gate.intro;
    game.note("sub-entrance", "回水层入口", "铁栅是安全点。脚步靠近时可以躲进遮挡、放诱声，或沿勘查路线撤回。");
    game.log("推开了回水层的内栅。脚步开始隔水传来。");
    change("回水层巡查开始。先找路，也可以随时撤回。", "key");
  }

  function moves() {
    const b = state().below;
    return data.exits(state().world.layout, b.room, b.drained, b.ladder);
  }

  function relocate(next) {
    const b = state().below;
    b.room = next;
    b.aiming = false;
    b.warned = false;
    b.stateLine = levels[next].intro;
    if (!b.visited.includes(next)) b.visited.push(next);
    game.enterScene();
  }

  function batteryFor(steps) {
    const b = state().below;
    const old = b.steps;
    b.steps += steps;
    if (b.lamp) {
      b.battery = Math.max(0, b.battery - (Math.floor(b.steps / 4) - Math.floor(old / 4)));
      if (!b.battery) b.lamp = false;
    }
  }

  function pressure(amount, steps = 1, cover = false) {
    const d = state();
    const b = d.below;
    const previouslyWarned = b.warned;
    batteryFor(steps);
    b.noise = Math.min(8, Math.max(0, b.noise + amount));
    if (b.room === "gate") {
      b.noise = Math.min(2, b.noise);
      b.warned = false;
      return false;
    }

    const threshold = (b.lamp && b.battery ? 4 : 5) + (game.state().quietLine ? 1 : 0);
    const approach = data.path(d.world.layout, b.shadow, b.room, b.drained);
    const roam = data.exits(d.world.layout, b.shadow, b.drained).filter((edge) => !edge.blocked && edge.next !== "gate");
    const wandering = roam.filter((edge) => edge.next !== b.room);
    if (cover) {
      b.warned = false;
      if (wandering.length) b.shadow = wandering[(b.steps + d.world.footsteps) % wandering.length].next;
      return false;
    }
    if (previouslyWarned && b.noise >= 3 && b.shadow === b.room) {
      recall(true);
      return true;
    }
    if (b.noise >= threshold && approach.length > 1 && approach[1] !== "gate") {
      b.shadow = approach[1];
    } else if (b.noise < threshold && wandering.length && (b.steps + d.world.footsteps) % 3 === 0) {
      b.shadow = wandering[(b.steps + d.world.footsteps) % wandering.length].next;
    }
    b.warned = b.shadow === b.room;
    if (b.warned && !previouslyWarned) {
      b.stateLine = "水面没有起波纹。你听见下一步已经抬起来了。";
      game.log("回水层的脚步和你停在同一间。", true);
      game.sound("water-near");
      game.cue({ trace: "reflection", image: "sub-fingers", message: "灯外还有一截影子。", duration: 3900 });
    }
    return false;
  }

  function move(id) {
    const b = state().below;
    if (!b.entered) return;
    const door = moves().find((edge) => edge.id === id && !edge.blocked);
    if (!door) return;
    const previous = b.room;
    const close = b.warned;
    relocate(door.next);
    game.sound(b.pace === "fast" ? "water-run" : "water-step");
    const caught = pressure((b.pace === "fast" ? 3 : 0) + (close && b.pace === "fast" ? 1 : 0), b.pace === "fast" ? 1 : 2);
    if (caught) return;
    if (close) game.log("从" + levels[previous].name + "撤开。水声没有停。");
    change(b.warned ? "有东西跟进了这里。可以躲、放诱声或换房间。" : "已到" + levels[door.next].name + "。");
  }

  function recall(caught = false) {
    const d = state();
    const b = d.below;
    if (!b.entered || b.room === "gate") return;
    const distance = data.path(d.world.layout, b.room, "gate", b.drained).length - 1;
    batteryFor(Math.max(1, distance));
    const taken = caught || b.warned ? 2 : 1;
    b.battery = Math.max(0, b.battery - taken);
    if (!b.battery) b.lamp = false;
    if (caught) b.losses++;
    b.noise = 1;
    relocate("gate");
    b.stateLine = caught ? "你重新听见门闩响。有人刚贴着铁栅跑过去，水纹断在安全线外。"
      : "铁栅挡住了远处的水声。原有记号、物件和已调好的设备还在。";
    if (caught) {
      const image = d.world.footsteps % 2 ? "return-face" : "sub-fingers";
      game.cue({ trace: "negative", image, distortion: "dark", message: "铁栅外有一张脸。", duration: 1570 });
      game.log("近距离追踪迫使你退回安全线。已经取得的线索还在。", true);
      game.sound("water-near");
    } else {
      game.log("沿原路退回了铁栅。");
      game.sound("water-run");
    }
    change(caught ? "你退到了铁栅。损失了部分灯电，调查仍可继续。" : "已撤回铁栅。可以补充灯电再下去。");
  }

  function marker() {
    const b = state().below;
    const index = b.markers.indexOf(b.room);
    if (index >= 0) {
      b.markers.splice(index, 1);
      change("路标已经取回。", "key");
      return;
    }
    if (b.markers.length >= 3) return;
    b.markers.push(b.room);
    change("已给" + room().name + "挂上路标。（" + b.markers.length + " / 3）", "key");
  }

  function setPace(id) {
    if (!own(modes, id)) return;
    state().below.pace = id;
    change(id === "slow" ? "贴墙走更安静，但灯会亮得更久。" : "快走省灯电，响动会引来追踪。");
  }

  function lamp() {
    const b = state().below;
    if (!b.battery) return;
    b.lamp = !b.lamp;
    change(b.lamp ? "打开灯。潮气在光线边缘浮动。" : "压低灯。靠听声和地图走。", "switch");
  }

  function charge() {
    const b = state().below;
    if (b.room !== "gate" || b.battery >= 6) return;
    b.battery = Math.min(6, b.battery + (game.state().solved.includes("power") ? 6 : 3));
    b.stateLine = "铜柄卡住了一秒。手摇灯重新亮了。";
    change("灯电已补充。", "relay");
  }

  function hide() {
    const b = state().below;
    const covered = room().refuge;
    if (pressure(covered ? -4 : -3, 1, covered)) return;
    b.stateLine = covered ? "你贴住遮挡。脚步先靠近，随后慢慢挪去了另一侧。"
      : "你贴地等了一拍，水面仍然有一点晃。";
    change(covered ? "响动降下去了。遮挡挡住了脚步。" : "响动降下去了。这里遮挡不多。", "breath");
  }

  function baitRoutes() {
    return moves().filter((edge) => !edge.blocked && edge.next !== "gate");
  }

  function renderBaitChoices() {
    const routes = baitRoutes().map((edge) => button("deep-decoy-to", edge.name
      + (state().below.visited.includes(edge.next) ? " · " + levels[edge.next].name : ""), edge.id));
    return '<div class="bait-picker"><strong>把声音留在哪一侧？</strong><div class="controls">' + routes.join("") + "</div></div>";
  }

  function decoy() {
    const b = state().below;
    if (!state().tape.decoys || b.room === "gate" || !baitRoutes().length) return;
    b.aiming = !b.aiming;
    change(b.aiming ? "选择一个相邻通道。确定后才会消耗诱声。" : "诱声已收回，次数未消耗。");
  }

  function castBait(id) {
    const d = state();
    const b = d.below;
    if (!b.aiming || !d.tape.decoys || b.room === "gate") return;
    const next = baitRoutes().find((edge) => edge.id === id);
    if (!next) return;
    d.tape.decoys--;
    b.aiming = false;
    b.shadow = next.next;
    b.noise = Math.max(0, b.noise - 4);
    b.warned = false;
    b.stateLine = (next.id === "ladder" ? "短梯下方" : next.name) + "出现了另一串脚步。原来的脚步追过去了。";
    batteryFor(1);
    game.log("一次诱声扔进了" + levels[next.next].name + "附近。");
    change("声诱盒把追踪者引离当前地点。", "footsteps");
  }

  function inspectBelow(id) {
    const d = state();
    const b = d.below;
    if (!b.entered) return;
    const item = room().marks.find(([key]) => key === id);
    if (!item) return;
    const mark = b.room + ":" + id;
    const first = !b.checked.includes(mark);
    if (first) b.checked.push(mark);
    let line = item[2];
    if (id === "hooks") {
      give("magnet");
      give("blank");
    }
    if (id === "fuse") give("fuse");
    if (id === "tin") give("tin");
    if (mark === "gate:locker" && first) b.battery = Math.min(6, b.battery + 1);
    const reading = fields.findIndex(([zone, hotspot]) => zone === b.room && hotspot === id);
    if (reading >= 0) {
      const readingValue = d.world.dials[reading];
      b.observed[reading] = true;
      line = reading === 2
        ? "短回声响了 " + readingValue + " 次。排水阀用短回声次数报档，尾声不计。"
        : sourceLabels[reading] + "停在 " + readingValue + " 档。" + (reading === 0 ? "雾里蓝线朝向指针。" : "黄色刻牌背面同样写着这一档。");
      if (reading === 2) game.pulses(readingValue);
    }
    b.stateLine = line;
    if (first) {
      game.note("sub-" + mark, room().name + " · " + item[1], line);
      if (pressure(id === "tin" && first ? 1 : 0)) return;
    }
    if (b.room === "well" && id === "look") {
      game.cue({ trace: "reflection", image: "return-face", message: "倒影比水纹晚停了一拍。", duration: 3500 });
    }
    change(reading >= 0 ? "已抄下本路读数，可以回主泵间使用。" : "现场检查已记录。", reading === 2 ? null : item[3]);
  }

  function valve(arg) {
    const [i, value] = arg.split("|").map(Number);
    const b = state().below;
    if (b.room !== "pump" || b.drained || ![0,1,2].includes(i) || ![0,1,2,3].includes(value)) return;
    b.dials[i] = value;
    b.pumpReport = "";
    change("已拨动" + flowNames[i] + "阀。可以先对照已抄到的读数。", "switch");
  }

  function startPump() {
    const d = state();
    const b = d.below;
    if (b.room !== "pump" || b.drained || b.dials.some((value) => value === null)) return;
    const matched = b.dials.filter((value, i) => value === d.world.dials[i]).length;
    game.sound("under-pump");
    if (matched !== b.dials.length) {
      b.pumpReport = "开泵失败。有 " + matched + " 路在正确档位，可以重试。";
      b.stateLine = "管口打了一个结。" + b.pumpReport;
      const caught = pressure(3);
      if (caught) return;
      change("阀位没对齐，设备可以重试。合错阀会增大响动。");
      return;
    }
    b.drained = true;
    b.pumpReport = "三路接通。沉水井和检修短梯已经可以使用。";
    b.stateLine = "水沿管道退走。一阵脚步随水往回。沉水井的入口已经露出来。";
    game.note("sub-drainage", "回水层已降低水位", "沉水井的水封已解开。排水栈道的短梯也可以拉下。");
    game.log("泵间终于排出积水。先露出来的不是井盖，而是一条脚印。", true);
    game.cue({ distortion: "hold", message: "铁栅以下的水声突然低了一层。", duration: 4350 });
    if (pressure(2)) return;
    change("水位降下来了。找沉水井，或打开排水栈道的短梯。");
  }

  function obtainBelow(id) {
    const b = state().below;
    const actions = {
      dredge: { room: "well", guard: b.drained && owned("magnet") && !owned("b"), item: "b",
        text: "磁钩沿着水面拖回来。磁带卡盒的一面刻着一只眼睛。",
        feedback: "打捞到沉水残带。可以带回录音室试听和排序。", sound: "water-step" },
      fuse: { room: "projection", guard: owned("fuse") && !b.powered,
        text: "保险芯刚接上，有人替你先拨完了一小段胶片。", feedback: "旧机座恢复供电，可以取残带。", sound: "breaker" },
      spool: { room: "projection", guard: b.powered && !owned("c"), item: "c",
        text: "磁带绕了三圈。第三圈里录着你尚未按下启动键的声音。",
        feedback: "取得机座残带。", sound: "rewind" },
      ladder: { room: "drain", guard: b.drained && !b.ladder,
        text: "拉杆往下滑，铁栅方向传来梯脚落地的声音。", feedback: "短梯已开。可以从栈道直回铁栅。", sound: "key" },
    };
    const selected = actions[id];
    if (!selected || selected.room !== b.room || !selected.guard) return;
    if (id === "fuse") b.powered = true;
    if (id === "ladder") {
      b.ladder = true;
      game.note("sub-ladder", "回水层检修短梯", "排水栈道和铁栅已接通。住户也可以沿着安全照明撤离。");
    }
    if (selected.item) give(selected.item);
    b.stateLine = selected.text;
    game.log(selected.feedback);
    if (pressure(id === "dredge" ? 2 : 1)) return;
    change(selected.feedback, selected.sound);
  }


  function chooseDoor(id) {
    if (!doors.some((entry) => entry.id === id)) return;
    state().resident.door = id;
    state().resident.report = "";
    game.enterScene();
    change("来到" + id + " 室门外。可以敲门，也可以先查公共记录。", "footsteps");
  }

  function answerProof(id) {
    const d = state();
    const r = d.resident;
    if (id === "rain") {
      r.rain = true;
      game.note("tenants-rain", "雨棚录像", "有声音答复的那一户，当时的雨" + rainSigns[d.world.rain] + "。");
      game.cue({ distortion: "hold", message: "外窗录像比声音晚了两秒。真实落点仍能分清。", duration: 3500 });
      change("外窗和楼道拾音已对上。记住雨的落点。", "rewind");
    } else {
      r.seal = true;
      game.note("tenants-seal", "楼下留存的值守回执", "正确回执背面的压痕是" + stamps[d.world.seal] + "。正面所有复印件相同。");
      game.play(recordings.radio);
      change("压痕已抄下。门后的人如果拿过原件，应该能说出来。");
    }
  }

  function trueDoor() {
    return doors[state().world.witness].id;
  }

  function knock() {
    const r = state().resident;
    const id = r.door;
    const first = !r.greeted.includes(id);
    if (first) r.greeted.push(id);
    game.sound("knock");
    if (first) {
      game.log(id + " 室回了两声，第二声从远处来。");
      const pause = 800 + state().world.footsteps * 190;
      game.later(pause, () => {
        if (game.route() !== "residents" || state().resident.door !== id || game.finished()) return;
        game.cue({ message: state().resident.verified === id ? "门后请你把灯放低一点。" : "门后有人贴近。门链没有响。", duration: 3200 });
        game.sound("relay");
      });
    }
    change(first ? "门后回了两声。隔着门也能问话。" : "门内的敲声停在你手指放下的位置。");
  }

  function peek() {
    const d = state();
    const r = d.resident;
    const id = r.door;
    const first = !r.tryDoor.includes(id);
    if (first) r.tryDoor.push(id);
    const old = d.world.scratched === doors.findIndex((door) => door.id === id);
    const trusted = r.verified === id;
    if (trusted) {
      game.cue({ message: "里面的人把手放在门链上，给你留了一点光。", distortion: "zoom", duration: 4400 });
      change("门内还留着一只空灯袋。", "key");
      return;
    }
    game.heat(first ? 1.1 : .25);
    game.cue({ trace: "reflection", image: old ? "tenant-glass" : "handset-face", distortion: "dark",
      message: old ? "有一张脸贴着玻璃，和外面的雾一起移动。" : "门链被从里面拉得很直。", duration: 3950 });
    if (first) game.log("照向" + id + " 室门缝后，远处的门铃自己响了一次。", true);
    change("门缝里的影子先挪开了。继续隔门核验会更稳。", "breath");
  }

  function ask(id) {
    if (!own(headerTalk, id)) return;
    const r = state().resident;
    const key = r.door;
    if (!r.questions[key]) r.questions[key] = [];
    const answers = r.questions[key];
    if (!answers.includes(id)) answers.push(id);
    if (!r.greeted.includes(key)) r.greeted.push(key);
    if (id === "memory") game.play(key === trueDoor() ? recordings.witness : recordings.imposter);
    else game.sound("line");
    const usual = answers.includes("rain") && answers.includes("seal");
    change(usual ? "两条证词都记下了。对照独立记录再核验。" : "本门的回答已记下，可以再问另一条。");
  }

  function verify() {
    const r = state().resident;
    const answers = r.questions[r.door] || [];
    if (r.verified || !r.rain || !r.seal || !answers.includes("rain") || !answers.includes("seal")) return;
    const d = state();
    const cur = d.world.claims[doors.findIndex((door) => door.id === r.door)];
    const agrees = Number(cur.rain === d.world.rain) + Number(cur.seal === d.world.seal);
    if (r.door !== trueDoor()) {
      game.heat(.85);
      game.play(recordings.imposter);
      game.cue({ trace: "reflection", image: "tenant-glass", message: "两条回答里有一条背错了。门链还在震。", duration: 3600 });
      game.log("拒绝采信" + r.door + " 室的身份回应。", true);
      r.report = (agrees === 0 ? "两条都和原件对不上。" : "只对上其中一条。") + "可以换一扇门再问。";
      change(r.report);
      return;
    }
    r.verified = r.door;
    r.report = "两条证词都通过。可以接过残带或准备护送。";
    game.note("tenants-witness", "可信住户 · " + r.door, "雨的落点和纸本压痕均核验通过。门后的人留有一截磁带。");
    game.log("纸本和雨声都对上了。住户主动松开门链。");
    game.play(recordings.witness);
    change("已确认可信住户。可以接过残带，或准备护送。");
  }

  function witnessTape() {
    const r = state().resident;
    if (r.verified !== r.door || !give("a")) return;
    game.cue({ message: "磁带穿过门缝，影子在另一边短了一截。", duration: 3400 });
    game.log("收到来自" + r.door + " 室的残带。");
    change("已取住户残带，可去录音室试播。", "paper");
  }

  function prepareResident() {
    const r = state().resident;
    if (r.verified !== r.door || r.prepared) return;
    r.prepared = true;
    game.note("tenants-lamp", "护送已经准备好", "住户已拿到备用灯。保持门外照明，或接通安全短梯后可以撤离。");
    change(canEnd("shelter") ? "备用灯已交给住户。撤离路线已经准备好。" : "备用灯已交给住户。还需确认一条安全的照明路线。", "switch");
  }

  function getCabinet() {
    if (state().cabinetOpened) return;
    state().cabinetOpened = true;
    give("x");
    game.cue({ message: "退件里的声音提前说完了半句。", distortion: "hold", duration: 3100 });
    change("已取出一截来源不明的残带。先去录音室比对两端。", "paper");
  }

  function previewStrip(id) {
    const t = state().tape;
    if (id === "whole" ? !t.complete : !["a","b","c","x"].includes(id) || !owned(id)) return;
    t.playback = id;
    game.play(recordings[id]);
    if (id === "x") game.cue({ message: "话还没说完，录音已经跳回起音。", distortion: "hold", duration: 3130 });
    change(id === "whole" ? "正在回听完整旧带。" : "正在试听" + inserts[id].title + "。");
  }

  function placeStrip(part, slot) {
    const t = state().tape;
    if (!["a","b","c","x"].includes(part) || !owned(part) || t.complete) return;
    const open = typeof slot === "number" ? slot : t.slots.indexOf("");
    if (![0,1,2].includes(open)) return;
    const from = t.slots.indexOf(part);
    if (from === open) return;
    if (from >= 0) t.slots[from] = t.slots[open];
    t.slots[open] = part;
    t.spliceReport = "";
    change("已放入第 " + (open + 1) + " 槽。按切线把下一段接上。", "switch");
  }

  function removeStrip(arg) {
    const i = Number(arg);
    const t = state().tape;
    if (t.complete || ![0,1,2].includes(i)) return;
    t.slots[i] = "";
    t.spliceReport = "";
    change("已取出残带，后续槽位还在原处。", "key");
  }

  function slide(arg) {
    const [i, step] = arg.split("|").map(Number);
    const t = state().tape;
    if (t.complete || ![0,1,2].includes(i) || ![-1,1].includes(step) || ![0,1,2].includes(i + step) || !t.slots[i]) return;
    [t.slots[i], t.slots[i+step]] = [t.slots[i+step], t.slots[i]];
    t.spliceReport = "";
    change("已调整拼接位置。", "switch");
  }

  function clearTape() {
    const t = state().tape;
    if (t.complete) return;
    t.slots = ["", "", ""];
    t.spliceReport = "";
    change("已清空拼接槽。残带仍在证物袋中。", "rewind");
  }

  function testSplice() {
    const d = state();
    const t = d.tape;
    if (t.complete || t.slots.some((value) => !value)) return;
    t.tested++;
    if (!t.slots.every((part, index) => part === d.world.splice[index])) {
      const pairs = t.slots.map((part) => data.spliceMarks(d.world, part));
      const breaks = Number(pairs[0][0] !== "起端") + Number(pairs[2][1] !== "止端")
        + Number(pairs[0][1] !== pairs[1][0]) + Number(pairs[1][1] !== pairs[2][0]);
      game.heat(.35);
      game.cue({ trace: "reflection", image: "handset-face", distortion: "hold",
        message: "走带机重复了自己的停顿。", duration: 3800 });
      game.log("试播在 " + breaks + " 处接缝失真。", true);
      t.spliceReport = "有 " + breaks + " 处断点。可以交换残带或取出重排。";
      change(t.spliceReport, "rewind");
      return;
    }
    t.complete = true;
    t.spliceReport = "试播通过，走带从起端顺利接到了止端。";
    t.playback = "whole";
    game.note("tape-assembled", "无名磁带已拼好", "起端和止端接续成功。把完整带放回封存机座，可以覆盖这一班的签到。");
    game.log("试播从头走到了尾。旧带给出了重新登记的方法。");
    game.play(recordings.whole);
    game.cue({ message: "录音的空段里有人把椅子拖走了。", duration: 5100 });
    change("完整旧带已复原。把它带回回水层的封存机座。");
  }

  function craft() {
    const t = state().tape;
    if (t.made || !owned("blank") || !owned("tin")) return;
    t.made = true;
    t.decoys = t.tuned ? 3 : 2;
    game.note("deep-decoy", "可用声诱盒", "上下叠放的铁盒各能播放一次脚步。在回水层使用会消耗次数。");
    change("声诱盒可以用 " + t.decoys + " 次。", "relay");
  }

  const commands = {
    "deep-enter": enter,
    "deep-move": move,
    "deep-map-move": move,
    "deep-return": () => recall(),
    "deep-pace": setPace,
    "deep-marker": marker,
    "deep-lamp": lamp,
    "deep-charge": charge,
    "deep-hide": hide,
    "deep-decoy": decoy,
    "deep-decoy-to": castBait,
    "deep-inspect": inspectBelow,
    "deep-valve": valve,
    "deep-pump": startPump,
    "deep-dredge": () => obtainBelow("dredge"),
    "deep-fuse": () => obtainBelow("fuse"),
    "deep-spool": () => obtainBelow("spool"),
    "deep-ladder": () => obtainBelow("ladder"),
    "deep-door": chooseDoor,
    "deep-rain-proof": () => answerProof("rain"),
    "deep-seal-proof": () => answerProof("seal"),
    "deep-knock": knock,
    "deep-peek": peek,
    "deep-ask": ask,
    "deep-verify": verify,
    "deep-witness-tape": witnessTape,
    "deep-prepare": prepareResident,
    "deep-cabinet": getCabinet,
    "deep-listen": previewStrip,
    "deep-place": placeStrip,
    "deep-remove-strip": removeStrip,
    "deep-slide": slide,
    "deep-clear-splice": clearTape,
    "deep-test-splice": testSplice,
    "deep-make-decoy": craft,
    "deep-echo-reference": reference,
    "deep-echo-key": echoKey,
    "deep-echo-undo": undoEcho,
    "deep-echo-test": testEcho,
  };

  document.addEventListener("dragstart", (event) => {
    const strip = event.target.closest("[data-strip]");
    if (!strip || !game.allowed() || game.route() !== "workbench" || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-baiyu-tape", strip.dataset.strip);
  });
  document.addEventListener("dragover", (event) => {
    const slot = event.target.closest("[data-slot]");
    if (slot && game.allowed() && game.route() === "workbench"
        && !state().tape.complete && Array.from(event.dataTransfer?.types || []).includes("application/x-baiyu-tape")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  });
  document.addEventListener("drop", (event) => {
    const slot = event.target.closest("[data-slot]");
    if (!slot || !game.allowed() || game.route() !== "workbench" || !event.dataTransfer) return;
    const part = event.dataTransfer.getData("application/x-baiyu-tape");
    if (!part) return;
    event.preventDefault();
    placeStrip(part, Number(slot.dataset.slot));
  });

  function handleKey(key) {
    if (game.route() !== "below" || !state().below.entered) return false;
    const directions = { ArrowUp: "north", ArrowDown: "south", ArrowLeft: "west", ArrowRight: "east" };
    if (own(directions, key) && moves().some((edge) => edge.id === directions[key] && !edge.blocked)) {
      move(directions[key]);
      return true;
    }
    if (key.toLowerCase() === "h") { hide(); return true; }
    if (key.toLowerCase() === "l") { lamp(); return true; }
    return false;
  }

  return { fresh, restore, render, current, audioRoom, dimmed, leads, entryLink, cabinet,
    exitOptions, canEnd, commands, handleKey };
};
