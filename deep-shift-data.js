window.NightShiftDeepData = (() => {
  const levels = {
    gate: {
      name: "回水层铁栅", image: "sub-gate", position: "center 50%", refuge: true,
      intro: "安全灯只照到铁栅内侧。积水在外面，却从铁栅后面传来脚步。",
      marks: [
        ["chalk", "抄下门框上的粉笔字", "贴墙行走，水会把声音往远处送。三短一长，说明有东西隔着一扇门。", "paper"],
        ["locker", "检查应急灯箱", "一截电池缠着旧棉布，旁边压着一张有日期却没有姓名的纸。", "key"],
      ],
    },
    pump: {
      name: "主泵间", image: "sub-pump", position: "center 52%",
      intro: "三个阀轮仍能转动。水泵出水口绷得像一根正在呼吸的管子。",
      marks: [
        ["pipe", "贴近回水管听一轮", "管里一阵沉一阵响，中间留了不等长的停顿。每次停顿末尾都带一点金属擦碰声。", "relay"],
        ["check", "检查阀轮定位齿", "冷水、回水和排水都有 0 到 3 四档。把三路都调准以后才可以开泵。", "key"],
      ],
    },
    breaker: {
      name: "绝缘槽", image: "sub-breaker", position: "center 50%", refuge: true,
      intro: "一整排电柜都敞开了，最外面的一扇门还插着钥匙。",
      marks: [
        ["tag", "读取褪色的回水刻牌", "", "paper"],
        ["fuse", "从干燥的抽板取保险芯", "手感像从一台刚烧熄的机器上拔出来。保险芯还完好。", "breaker"],
      ],
    },
    lockers: {
      name: "旧更衣柜", image: "sub-lockers", position: "center 46%", refuge: true,
      intro: "门牌从左到右越来越低。最里面的柜门上有两块分开的水印。",
      marks: [
        ["hooks", "打开没有上锁的器材柜", "废轴、磁钩，还有一盘从未录过的磁带，放在同一截干木板上。", "key"],
        ["tin", "查看底层的空铁盒", "盒内贴了一层潮绒。拾起来时，有人从柜子另一边敲了两下。", "knock"],
      ],
    },
    drain: {
      name: "排水栈道", image: "sub-drain", position: "center 44%",
      intro: "栈道板下是贴着楼板转的管网。你能听见下水比积水先一步流过。",
      marks: [
        ["pulse", "数排水阀削短的回声", "", "relay"],
        ["ladder", "检查朝上折的短梯", "短梯阀联在水位浮标上。水位降下去时，可以直接把它拉到铁栅附近。", "key"],
      ],
    },
    meter: {
      name: "水表走廊", image: "sub-meter", position: "center 49%",
      intro: "几只黄铜表蒙着雾，表盘边缘的所有螺丝朝同一个方向歪。",
      marks: [
        ["gauge", "擦亮冷水表的指针", "", "paper"],
        ["thread", "对照管线上的扎带", "蓝色扎带只绑冷水管，黄色绑回水，排水管靠短脉冲报档。", "key"],
      ],
    },
    projection: {
      name: "封存放映间", image: "sub-projection", position: "center 48%", refuge: true,
      intro: "机器背面有人塞了一张底稿。椅子朝着一面本来没有开口的墙。",
      marks: [
        ["deck", "检查留声机座", "旧机座旁留着一个保险口。纸带从里面伸出来，卷起的方向和机器走带相反。", "rewind"],
        ["console", "拨动胶片归零杆", "指针没动，但走带速度变慢了。一张没拍出楼层的照片在屏幕上停住。", "relay"],
      ],
    },
    well: {
      name: "沉水井", image: "sub-well", position: "center 51%",
      intro: "井口露了出来。水位回落后，灯的倒影没有跟着降下来。",
      marks: [
        ["lip", "查看井口钉着的取物环", "环的内侧碰不到手。环下有放映室的纸标，上面写着还有另一份。",
          "key"],
        ["look", "把灯照向井壁而不是水面", "砖缝磨成了正方形，像曾经搁着一张从里面拍摄的相片。", "breath"],
      ],
    },
  };

  const slots = [[1,2], [0,2], [2,2], [1,1], [0,1], [2,1], [0,0], [2,0]];
  const directions = [
    { id: "north", name: "北侧通道", mark: "北", dx: 0, dy: -1 },
    { id: "west", name: "西侧通道", mark: "西", dx: -1, dy: 0 },
    { id: "east", name: "东侧通道", mark: "东", dx: 1, dy: 0 },
    { id: "south", name: "南侧通道", mark: "南", dx: 0, dy: 1 },
  ];

  const doors = [
    { id: "401", name: "401", image: "tenant-hall", note: "门口一双鞋摆得很直，鞋头冲着楼梯。" },
    { id: "402", name: "402", image: "tenant-keys", note: "窗缝里飘出锅盖震动的声响。里面的钥匙没有碰到碗边。" },
    { id: "403", name: "403", image: "tenant-lens", note: "门上的猫眼有雾，雾从内侧向外一点一点散开。" },
    { id: "405", name: "405", image: "tenant-bed", note: "门链很松，里面却没有人走动。每隔几秒有人把指甲从门边移开。" },
  ];

  const rainSigns = ["贴外窗斜着落", "先落过门槛，再从窗边响", "只打在楼梯窗的上沿", "是从雨棚里倒着往下滴"];
  const stamps = ["两条平线", "半个圆角", "三个短齿", "中央打了个孔"];
  const inserts = {
    magnet: { title: "磁钩", text: "还连着一截线。能把井内的金属卡盒拉近。", from: "回水层 · 旧更衣柜" },
    fuse: { title: "保险芯", text: "电压合适。可装入回水层的旧留声机。", from: "回水层 · 绝缘槽" },
    blank: { title: "空白磁带", text: "能复制一段有人走过的声音，用于让追踪者离开当前位置。", from: "回水层 · 旧更衣柜" },
    tin: { title: "薄铁盒", text: "可以把磁带声音带到相邻通道。", from: "回水层 · 旧更衣柜" },
    a: { title: "住户残带", text: "胶片沿齿孔切开，末端有手写记号。", from: "核实的住户" },
    b: { title: "沉水残带", text: "在金属卡盒里。透明段上被水泡出一道窄线。", from: "回水层 · 沉水井" },
    c: { title: "机座残带", text: "装在放映机座中。走带方向还能辨认。", from: "回水层 · 封存放映间" },
    x: { title: "复印间残带", text: "出现在档案室的备用档袋。接缝的磨损很不寻常。", from: "档案室 · 退件磁带" },
  };

  const recordings = {
    witness: { file: "tenant-witness", text: "「你先别告诉我工号。上次有人隔门把我的答案颠倒过。」", pan: -.41 },
    imposter: { file: "tenant-imposter", text: "「我在等你。你先报工号，让我知道是你。」", pan: .53 },
    radio: { file: "tenant-receipt", text: "「记住回执背面的压痕。如果有人只记得正面，那不是我。」", pan: -.17 },
    a: { file: "fragment-a", text: "「你还坐在值班室的时候，那个人已经在雨里接了第二次班。」", pan: -.31 },
    b: { file: "fragment-b", text: "「它从井口学会了等。只听见人声的时候，先把灯移开。」", pan: .13 },
    c: { file: "fragment-c", text: "「留声机只会复写最近一次签到。让它播放那份完整的旧带。」", pan: .37 },
    x: { file: "fragment-x", text: "「签到完毕。请把前一段覆盖，方便下一位接班。」", pan: .58 },
    whole: { file: "fragment-whole", text: "「现在把完整带带回机座。它会登记一个空工号。进来的人只会找到椅子。」", pan: -.24 },
  };

  const stories = {
    shelter: {
      title: "两把椅子", label: "备用楼梯 · 已护送", time: "06:04:00",
      story: "天亮以前，你们互相让出最后一级台阶。门外雨停了。隔着后门玻璃，你看见值班室只有一把椅子。旁边那把还摆在四楼门后，湿脚印刚抵到门缝。你们默契地各退了一步。",
    },
    voided: {
      title: "今晚无人接班", label: "放映机座 · 工号已撤销", time: "02:16:59",
      story: "井水在录音末尾突然静止。值班室的每件东西都回到前一天。只剩你的鞋印留在楼外，面朝着公寓。第二天早上依然有人打来电话，问了一遍同样的话：请问，今晚的椅子该放在哪边？",
    },
  };

  function make(random = Math.random) {
    const shuffle = (items) => {
      const result = [...items];
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    };
    const index = (size) => Math.floor(random() * size);
    const wellSlot = index(2) + 6;
    const drySlot = shuffle([4, 5, 6, 7].filter((slot) => slot !== wellSlot))[0];
    const other = shuffle(Object.keys(levels).filter((room) => room !== "gate" && room !== "well" && room !== "drain"));
    const specified = { 0: "gate", [wellSlot]: "well", [drySlot]: "drain" };
    const layout = slots.map((_, i) => specified[i] || other.shift());
    const witness = index(doors.length);
    const rain = index(rainSigns.length);
    const seal = index(stamps.length);
    const claims = doors.map((_, n) => {
      if (n === witness) return { rain, seal };
      const delta = ((n - witness + doors.length) % doors.length);
      return {
        rain: delta === 1 ? rain : (rain + delta) % rainSigns.length,
        seal: delta === 2 ? seal : (seal + delta) % stamps.length,
      };
    });
    return {
      version: 1, layout, dials: [index(4), index(4), index(3) + 1],
      shadow: layout[layout.findIndex((room, slot) => slot >= 6 && room !== "well")],
      witness, rain, seal, claims, splice: shuffle(["a", "b", "c"]),
      colors: shuffle(["青线", "红线", "黄线"]).slice(0, 2),
      footsteps: index(3), scratched: index(doors.length),
      echoPattern: ["0101","1010","1101","0110","0100","1001","1011","0010"][index(8)].split("").map(Number),
    };
  }

  function exits(layout, current, drained, ladder = false) {
    const position = slots[layout.indexOf(current)];
    if (!position) return [];
    const [x, y] = position;
    const routes = [];
    for (const direction of directions) {
      const slot = slots.findIndex(([col, row]) => col === x + direction.dx && row === y + direction.dy);
      if (slot < 0) continue;
      const next = layout[slot];
      routes.push({ id: direction.id, name: direction.name, next, blocked: next === "well" && !drained });
    }
    if (ladder && (current === "gate" || current === "drain")) {
      const next = current === "gate" ? "drain" : "gate";
      if (!routes.some((route) => route.next === next)) routes.push({ id: "ladder", name: "检修短梯", next, blocked: false });
    }
    return routes;
  }

  function path(layout, from, to, drained) {
    const queue = [[from]];
    const seen = new Set([from]);
    while (queue.length) {
      const line = queue.shift();
      const current = line.at(-1);
      if (current === to) return line;
      for (const next of exits(layout, current, drained)) {
        if (next.blocked || seen.has(next.next)) continue;
        seen.add(next.next);
        queue.push([...line, next.next]);
      }
    }
    return [];
  }

  function spliceMarks(set, part) {
    const marks = ["起端", ...set.colors, "止端"];
    const i = set.splice.indexOf(part);
    return i >= 0 ? [marks[i], marks[i+1]] : [set.colors[1], set.colors[0]];
  }
  return { levels, slots, directions, doors, rainSigns, stamps, inserts, recordings, stories, make, exits, path, spliceMarks };
})();
