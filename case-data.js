window.NightShiftData = (() => {
  const rooms = [
    {
      id: "lobby", floor: "1F", name: "一楼门厅", image: "lobby", position: "center 48%",
      entrance: "雨把地砖洗得很亮。玻璃门被链条锁住，链条却在晃。",
      hotspots: [
        ["bolt", "检查玻璃门拉手", "内侧拉手湿着，门外的那一只干得像从未碰过雨。", "key"],
        ["boxes", "拉开投递柜", "其中一个格子塞着今天的值班单。签收时间写在明天。", "paper"],
      ],
    },
    {
      id: "hall", floor: "4F", name: "四楼走廊", image: "hall", position: "center 39%",
      entrance: "声控灯逐盏点亮。离你最近的那一盏始终没亮。",
      hotspots: [
        ["floor", "照看地上的湿脚印", "脚印只经过门前。没有一双走向楼梯。", "footsteps"],
        ["bell", "贴近 404 的门铃", "门铃背后有纸蹭过金属的声音。电线已剪断。", "breath"],
      ],
    },
    {
      id: "lift", floor: "1F", name: "电梯轿厢", image: "lift", position: "center 50%",
      entrance: "空轿厢停在一楼，显示屏的超载灯亮着。",
      hotspots: [
        ["load", "读取称重故障", "载重 71 公斤。称重记录在你打开监控前三秒刷新了一次。", "chime"],
        ["mirror", "检查轿厢镜面", "镜子里楼层按钮的排列与面板相反。镜子里的开门键亮着。", "relay"],
      ],
    },
    {
      id: "basement", floor: "B1", name: "负一层铁门", image: "basement", position: "center 46%",
      entrance: "风沿水管向里钻。铁门缝里喷出的气是温的。",
      hotspots: [
        ["pipe", "听供暖管", "从这头传过去的声音，在管道另一端被重复了三遍。", "relay"],
        ["hinge", "检查铁门铰链", "铰链焊死了，门的下沿却有一道新划出的弧。", "key"],
      ],
    },
    {
      id: "switchroom", floor: "B1", name: "配电间", image: "switchroom", position: "center 47%",
      entrance: "三盏指示灯亮着。你数了四次闪动。",
      hotspots: [
        ["meter", "读取备用电表", "断电记录始于 02:17。灯亮的时候，负载一直显示为零。", "breaker"],
        ["board", "检查工具板", "钳子都挂在影子的右边。挂钟的影子也偏向右边。", "relay"],
      ],
    },
    {
      id: "archive", floor: "1F", name: "档案室", image: "archive", position: "center 45%",
      entrance: "桌上的纸刚从复印机出来。灯罩里传来轻微的刮擦声。",
      hotspots: [
        ["print", "翻看废纸篓", "每张复印件上都是空椅子，有几张多出了一截袖口。", "paper"],
        ["drawer", "拉开底层抽屉", "里面是一条很冷的录音带。按住两端时，中间还有余温。", "rewind"],
      ],
    },
    {
      id: "rooftop", floor: "RF", name: "天台", image: "rooftop", position: "center 44%",
      entrance: "雨点斜落，天线怎么转，楼下的影子也跟着转。",
      hotspots: [
        ["aerial", "看天线接线盒", "两根线通向天线。第三根从天线底下钻回窗户。", "relay"],
        ["rain", "照向门槛上的水痕", "水痕停在门内侧，一双湿脚印刚刚越过去。", "footsteps"],
      ],
    },
    {
      id: "stair", floor: "4F", name: "备用楼梯", image: "service-stair", position: "center 46%",
      entrance: "楼梯向下有十三阶。回头时，你记得刚才数到了十四。",
      hotspots: [
        ["rail", "顺扶手照向楼梯下方", "扶手的灰尘被一只手抹掉了。它的拇指印在外侧。", "breath"],
        ["exit", "检查出口灯背面", "还能摸到紧急出口箭头的刻痕，有人在背面补了一支指向楼里的箭。", "key"],
      ],
    },
    {
      id: "laundry", floor: "B1", name: "公用洗衣房", image: "laundry", position: "center 45%",
      entrance: "排水管里水声不断。三台机器的电源都拔在地上。",
      hotspots: [
        ["washer", "贴近还在转的滚筒", "隔着玻璃看不见衣服。滚筒每转一圈，就响一声像指节敲击的轻响。", "knock"],
        ["cloth", "照看晾衣绳的另一头", "有一床布从晾衣绳垂下来。它在离开湿地的一侧缓慢鼓起来。", "breath"],
      ],
    },
    {
      id: "room404", floor: "4F", name: "空置的 404", image: "room404", position: "center 46%",
      entrance: "门没有锁。关着的电视映出你刚才站过的走廊。",
      hotspots: [
        ["tv", "蹲下看电视反光", "黑屏里有一盏顶灯。沿着电线往上，现实里只有空挂钩。", "rewind"],
        ["cover", "照向盖着布的椅子", "椅子旁边的地板上压出一圈水痕。布里的人还没坐下去。", "breath"],
      ],
    },
    {
      id: "booth", floor: "1F", name: "值班室", image: "booth", position: "center 46%",
      entrance: "风扇对着门转。桌上的听筒离线了，还能听到换气。",
      hotspots: [
        ["peephole", "凑近猫眼", "玻璃另一面起了雾。从里面擦不掉。", "knock"],
        ["chair", "查看门后的椅子", "椅背被磨得很干净。地上有一道把椅子拖进来的划痕。", "footsteps"],
      ],
    },
    {
      id: "utility", floor: "B1", name: "维修夹层", image: "utility", position: "center 46%",
      entrance: "上方有立梯，下方也传来踩梯子的声音。",
      hotspots: [
        ["hatch", "掀开检修口一条缝", "里面没有灯，却能看到阶梯旁贴着一张备用钥匙标签。", "key"],
        ["chain", "沿着链条摸编号", "链条的每一节都很冷。摸到第三节时，你听见它被另一头拉直。", "relay"],
      ],
    },
  ];

  const pages = {
    monitor: { path: "", name: "监控台", description: "可以随时切换机位。逐帧找出哪一路在重放同一段画面。" },
    building: { path: "building/", name: "楼层巡查", description: "按自己的路线查房。现场留下的线索会记进值守记录。" },
    archive: { path: "archive/", name: "档案室", description: "核验被调包的纸本，或者先听磁带。两项查验可独立完成。" },
    maintenance: { path: "maintenance/", name: "维修间", description: "应急线路还有电。检查各路状态，决定从哪里复位。" },
    dispatch: { path: "dispatch/", name: "调度台", description: "试接外线，查门禁。准备好后，由你决定怎么结束这班。" },
    logbook: { path: "logbook/", name: "值守记录", description: "翻看自己的实地记录和信号日志。时间会把一部分东西带回来。" },
    below: { path: "below/", name: "回水层", description: "选路、听声、取工具。泵间以下还有一块以前没公开的楼层图。" },
    residents: { path: "residents/", name: "住户走廊", description: "逐门敲问。用外窗的雨和回执压痕核验今晚还住在这里的人。" },
    workbench: { path: "workbench/", name: "录音室", description: "试听和拼接从各处带回的残带，也可以组装并校准声诱盒。" },
  };

  const tasks = {
    feed: { title: "查出循环监控", page: "monitor" },
    dossier: { title: "找到原始底单", page: "archive" },
    tape: { title: "辨认真实录音", page: "archive" },
    power: { title: "恢复应急回路", page: "maintenance" },
    radio: { title: "接通异地值守台", page: "dispatch" },
  };

  const clues = {
    feed: { title: "持机人留下的对时纸", rooms: ["stair", "laundry", "booth", "lift", "hall"] },
    dossier: { title: "铅封移交条", rooms: ["lobby", "hall", "room404", "archive", "laundry"] },
    power: { title: "应急配电巡检卡", rooms: ["switchroom", "basement", "utility", "stair", "archive"] },
    radio: { title: "外线频率抄本", rooms: ["rooftop", "booth", "utility", "room404", "basement"] },
  };

  const breakers = { hall: "走廊灯", archive: "档案灯", relay: "监控总机", intercom: "旧对讲" };
  const frequencies = ["151.3", "153.7", "157.1", "159.4"];
  const voices = {
    original: { file: "tape-original", text: "「外线频率在底单右上角。听见回声，就别报你的名字。」", pan: -.35 },
    duplicate: { file: "tape-copied", text: "「听最响的那个。现在，把你的工号念一遍。」", pan: .53 },
    outside: { file: "outside-line", text: "「白榆，听得见。先留底稿，我等你。」", pan: -.26 },
    mimic: { file: "line-mimic", text: "「这里是白榆。……我等我。」", pan: .61 },
    door: { file: "intercom-door", text: "「041。是我。钥匙忘在里面了。」", pan: .77 },
    basement: { file: "intercom-basement", text: "「查完了？现在，看看你身后。」", pan: -.7 },
    lift: { file: "intercom-lift", text: "「夜班交接，工号 041。别让门外的人知道，今晚轮到你。」", pan: -.43 },
    last: { file: "intercom-last", text: "「别开灯。它以为这里没人。」", pan: .26 },
  };

  const endings = {
    relieved: {
      title: "天亮了", label: "备用出口 · 已离岗", time: "06:00:00",
      story: "出口灯灭了两次。第三次亮起时，你已经站在雨里。天亮后保安给你看楼梯录像，里面的你仍站在最后一级台阶上，给别人让路。",
    },
    filed: {
      title: "登记成功", label: "系统交接 · 工号保留", time: "02:17:00",
      story: "交接单吐出来。你被填进「住户」一栏，入住时间从这一刻算起。楼上传来脚步。有人拿着你的工牌，正在逐个检查房间。",
    },
    replaced: {
      title: "有人替你值班", label: "正门放行 · 账号重复", time: "02:17:00",
      story: "出去前，你把钥匙交给了门外的人。回过头，十二个机位都显示着一把空椅子。最后亮起来的屏幕里，那个人已经坐进你方才的位置。",
    },
    witnessed: {
      title: "第四个证人", label: "异地值守中心 · 已签收", time: "06:01:00",
      story: "楼外的人复述了你发去的底稿。最后，她请你等天亮再走。你问还有多久。她说，你那边已经天亮过三次了。",
    },
  };

  return { rooms, pages, tasks, clues, breakers, frequencies, voices, endings };
})();
