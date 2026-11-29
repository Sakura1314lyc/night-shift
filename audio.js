class ShiftAudio {
  constructor() {
    this.context = null;
    this.volume = 0.55;
    this.muted = false;
    this.gentle = false;
    this.paused = true;
    this.voices = new Map();
    this.voiceTicket = 0;
    this.voiceSource = null;
    this.assetRoot = new URL("assets/", document.baseURI);
  }

  unlock() {
    try {
      if (!this.context) this.setup();
      if (this.context?.state === "suspended") this.context.resume().catch(() => {});
    } catch {
      this.context = null;
    }
  }

  setup() {
    const AudioClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioClass) return;

    const ctx = this.context = new AudioClass();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -13;
    limiter.knee.value = 14;
    limiter.ratio.value = 7;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    this.master.connect(limiter).connect(ctx.destination);
    this.ambience = ctx.createGain();
    this.ambience.connect(this.master);

    this.staticBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const white = this.staticBuffer.getChannelData(0);
    for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;

    this.rain = ctx.createGain();
    this.rain.gain.value = 0.22;
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.staticBuffer;
    rainSource.loop = true;
    const rainFilter = this.rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 990;
    rainFilter.Q.value = 0.47;
    rainSource.connect(rainFilter).connect(this.rain).connect(this.ambience);
    rainSource.start();

    this.hum = ctx.createGain();
    this.hum.gain.value = 0.026;
    for (const hz of [47.5, 49.3, 96]) {
      const motor = ctx.createOscillator();
      const strength = ctx.createGain();
      motor.type = hz === 96 ? "triangle" : "sine";
      motor.frequency.value = hz;
      strength.gain.value = hz === 96 ? 0.2 : 0.46;
      motor.connect(strength).connect(this.hum);
      motor.start();
    }
    this.hum.connect(this.ambience);
  }

  mix({ volume = this.volume, muted = this.muted, gentle = this.gentle, paused = this.paused } = {}) {
    Object.assign(this, { volume, muted, gentle, paused });
    if (!this.context) return;

    const now = this.context.currentTime;
    const level = muted || paused ? 0 : volume * 0.72;
    this.master.gain.setTargetAtTime(level, now, 0.018);
    if (muted || paused) this.stopVoice();
  }

  room(index, phase) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const rain = [0.22, 0.12, 0.09, 0.072, 0.047, 0.058, 0.33, 0.13, 0.17, 0.056, 0.075, 0.035];
    const cutoffs = [920, 710, 430, 540, 440, 720, 1130, 660, 520, 740, 570, 440];
    this.rain.gain.setTargetAtTime(rain[index], now, 0.38);
    this.rainFilter.frequency.setTargetAtTime(cutoffs[index], now, 0.31);
    this.hum.gain.setTargetAtTime(0.033 + Math.min(phase, 7) * 0.005 + (index === 4 ? 0.055 : 0), now, 0.57);
  }

  connect(node, pan) {
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    node.connect(panner).connect(this.master);
  }

  tone({ start, end = start, duration = 0.2, amount = 0.14, delay = 0, pan = 0, type = "sine" }) {
    const ctx = this.context;
    const now = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(amount, now + Math.min(0.036, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    this.connect(gain, pan);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.01);
  }

  noise({ hz = 1000, q = 1, duration = 0.36, attack = 0.018, amount = 0.2, delay = 0, pan = 0 }) {
    const ctx = this.context;
    const now = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.staticBuffer;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = hz;
    band.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(amount, now + Math.min(attack, duration * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(band).connect(gain);
    this.connect(gain, pan);
    source.start(now, Math.random() * 0.5);
    source.stop(now + duration + 0.01);
  }

  effect(name) {
    if (!this.context || this.muted || this.paused) return;

    switch (name) {
      case "switch":
        this.tone({ start: 370, end: 156, duration: 0.09, amount: 0.051, type: "triangle" });
        this.noise({ hz: 2600, duration: 0.08, amount: 0.091 });
        break;
      case "confirm":
        this.tone({ start: 510, end: 540, amount: 0.065, duration: 0.1 });
        this.tone({ start: 675, amount: 0.045, duration: 0.11, delay: 0.105 });
        break;
      case "knock":
        for (const [delay, amount] of [[0, 0.23], [0.19, 0.16], [0.56, 0.29]]) {
          this.tone({ start: 105, end: 48, duration: 0.29, amount, delay, pan: 0.74 });
          this.noise({ hz: 310, duration: 0.17, amount: amount * 1.5, delay, pan: 0.74 });
        }
        break;
      case "footsteps":
        for (const [i, delay] of [0, 0.49, 0.92, 1.29].entries()) {
          this.noise({ hz: 270 + i * 22, q: 1.5, duration: 0.26, amount: 0.105 + i * 0.04, delay, pan: i / 2 - 0.87 });
          this.tone({ start: 67 + i * 7, end: 46, duration: 0.23, amount: 0.11, delay, pan: i / 2 - 0.87 });
        }
        break;
      case "breath":
        this.noise({ hz: 530, q: 0.85, duration: 1.15, attack: 0.32, amount: 0.26, pan: -0.78 });
        this.noise({ hz: 1200, duration: 0.72, attack: 0.19, amount: 0.13, delay: 0.61, pan: 0.47 });
        break;
      case "chime":
        this.tone({ start: 396, end: 392, duration: 0.64, amount: 0.14, type: "triangle" });
        this.tone({ start: 294, end: 252, duration: 0.78, delay: 0.27, amount: 0.15, type: "triangle" });
        this.tone({ start: 602, end: 586, duration: 0.68, delay: 0.25, amount: 0.041 });
        break;
      case "line":
        this.noise({ hz: 1850, q: 2.6, duration: 0.36, amount: 0.23 });
        this.tone({ start: 720, end: 310, duration: 0.21, amount: 0.071, type: "triangle" });
        break;
      case "breaker":
        this.noise({ hz: 1370, q: 2, duration: 0.13, amount: 0.13, pan: -0.33 });
        this.tone({ start: 99, end: 48, duration: 0.18, amount: 0.083, type: "triangle" });
        break;
      case "relay":
        this.noise({ hz: 1400, q: 4.6, duration: 0.31, amount: 0.14, pan: 0.59 });
        this.tone({ start: 208, end: 162, duration: 0.49, amount: 0.075, type: "triangle", delay: 0.12 });
        break;
      case "paper":
        this.noise({ hz: 740, q: 0.74, duration: 0.68, attack: 0.15, amount: 0.14, pan: 0.36 });
        this.noise({ hz: 2570, q: 1.1, duration: 0.24, attack: 0.07, amount: 0.055, delay: 0.28, pan: -0.44 });
        break;
      case "rewind":
        this.noise({ hz: 4980, q: 1.72, duration: 0.37, attack: 0.09, amount: 0.085, pan: 0.4 });
        this.tone({ start: 112, end: 719, duration: 0.32, amount: 0.073, type: "triangle", delay: 0.08 });
        break;
      case "key":
        this.noise({ hz: 3380, q: 4.1, duration: 0.27, amount: 0.09, pan: 0.8 });
        this.noise({ hz: 1330, q: 2.2, duration: 0.19, amount: 0.12, delay: 0.22, pan: 0.72 });
        this.tone({ start: 211, end: 115, duration: 0.21, amount: 0.06, type: "triangle", delay: 0.43 });
        break;
      case "water-step":
        for (const [i, delay] of [0, .23, .54].entries()) {
          this.noise({ hz: 410 + i * 44, q: 1.1, duration: .32, amount: .116, delay, pan: -.58 + .52 * i });
          this.tone({ start: 90 - i * 8, end: 44, duration: .19, amount: .073, delay, pan: i * .35 - .2 });
        }
        break;
      case "water-run":
        for (const [i, delay] of [0, .13, .32, .49, .68].entries()) {
          this.noise({ hz: 500 + i * 28, q: .8, duration: .25, amount: .13, delay, pan: -.67 + i * .32 });
          this.tone({ start: 111, end: 54, duration: .15, amount: .08, delay });
        }
        break;
      case "water-near":
        this.noise({ hz: 444, q: 1.1, duration: 1.1, attack: .24, amount: .34, pan: .79 });
        this.tone({ start: 73, end: 39, duration: .76, amount: .16, type: "triangle", delay: .14, pan: .49 });
        this.noise({ hz: 1980, q: 2.9, duration: .45, amount: .12, delay: .54, pan: -.64 });
        break;
      case "under-pump":
        this.noise({ hz: 238, q: 1.4, duration: 1.15, attack: .33, amount: .34 });
        this.tone({ start: 38, end: 69, duration: 1.4, amount: .25, type: "triangle" });
        this.tone({ start: 52, end: 29, duration: .94, amount: .14, delay: .57 });
        break;
      case "power":
        this.noise({ hz: 180, q: 1.5, duration: 0.52, amount: 0.29 });
        this.tone({ start: 56, end: 26, duration: 0.75, amount: 0.31, type: "triangle" });
        break;
    }
  }

  pulse(count) {
    if (!this.context || this.muted || this.paused || !(count >= 1 && count <= 3)) return;
    for (let i = 0; i < count; i++) {
      const delay = i * .23;
      this.noise({ hz: 930 + i * 46, q: 2.3, duration: .12, amount: .12, delay, pan: .58 });
      this.tone({ start: 281, end: 205, duration: .14, amount: .1, type: "triangle", delay, pan: .4 });
    }
    this.noise({ hz: 315, q: 1.4, duration: .49, attack: .075, amount: .102, delay: count * .23 + .22, pan: -.32 });
  }

  sequence(pattern) {
    if (!this.context || this.paused || this.muted) return;
    let at = 0;
    for (const size of pattern) {
      const duration = size ? .33 : .13;
      this.tone({ start: size ? 242 : 309, end: size ? 134 : 275,
        duration, amount: .079, type: "triangle", delay: at, pan: -.26 });
      this.noise({ hz: size ? 553 : 980, q: 3, attack: .01, duration,
        amount: size ? .13 : .093, delay: at, pan: .24 });
      at += duration + .125;
    }
  }

  blackout() {
    if (!this.context || this.muted || this.paused) return;
    const now = this.context.currentTime;
    const gain = this.ambience.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.06, now, 0.13);
    gain.setTargetAtTime(1, now + 1.35, 0.39);
  }

  radio(channel, clear) {
    if (!this.context || this.muted || this.paused) return;
    const pan = (channel - 1.5) * 0.5;
    this.noise({ hz: clear ? 1280 : 2440 + channel * 430, q: clear ? 1.12 : 2.4,
      duration: 0.68, attack: 0.15, amount: clear ? 0.075 : 0.16, pan });
    this.tone({ start: 225 + channel * 150, end: 166 + channel * 85,
      duration: 0.44, amount: clear ? 0.044 : 0.073, pan, type: "triangle" });
  }

  sting(form) {
    if (!this.context || this.muted || this.paused) return;
    const tones = {
      squeeze: [610, 62, 3100, -0.55],
      glass: [183, 77, 1500, 0.43],
      overhead: [247, 41, 1420, 0.19],
    };
    const [start, end, hz, pan] = tones[form];
    this.noise({ hz, q: 1.3, duration: 0.47, amount: 0.43, pan });
    this.tone({ start, end, duration: 0.57, amount: 0.25, type: "triangle" });
    this.noise({ hz: 298, q: 1.1, duration: 0.36, delay: 0.08, amount: 0.27, pan: -pan });
  }

  loadVoice(name) {
    if (!this.context) return Promise.resolve(null);
    if (!this.voices.has(name)) {
      const load = fetch(new URL(name + ".mp3", this.assetRoot))
        .then((response) => {
          if (!response.ok) throw new Error("Intercom recording unavailable");
          return response.arrayBuffer();
        })
        .then((bytes) => this.context.decodeAudioData(bytes))
        .catch(() => {
          this.voices.delete(name);
          return null;
        });
      this.voices.set(name, load);
    }
    return this.voices.get(name);
  }

  async speak(name, pan = 0) {
    this.stopVoice();
    if (!this.context || this.muted || this.paused) return false;

    const ticket = this.voiceTicket;
    this.effect("line");
    const buffer = await this.loadVoice(name);
    if (ticket !== this.voiceTicket || !buffer) return false;

    const voice = this.context.createBufferSource();
    voice.buffer = buffer;
    const band = this.context.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1450;
    band.Q.value = 0.82;
    const gain = this.context.createGain();
    gain.gain.value = this.gentle ? 0.65 : 0.9;
    voice.connect(band).connect(gain);
    this.connect(gain, pan);
    this.voiceSource = voice;
    voice.onended = () => {
      if (this.voiceSource === voice) this.voiceSource = null;
    };
    voice.start();
    return true;
  }

  stopVoice() {
    this.voiceTicket++;
    if (this.voiceSource) {
      this.voiceSource.stop();
      this.voiceSource = null;
    }
  }
}

window.ShiftAudio = ShiftAudio;
