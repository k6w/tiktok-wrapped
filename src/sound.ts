/** The soundtrack. Every note is made on the device, so there are no audio files and no song rights to clear. */
interface Song {
  name: string; bpm: number; swing: number;
  /** One chord per bar, as MIDI notes, lowest first. */
  chords: number[][];
  kick: string; clap: string; hat: string; stab: string;
  /** Digits pick a chord note, "o" is the root an octave up. */
  bass: string; lead: string;
  bright: number; voice: OscillatorType;
}

// 16 steps to a bar. Two bars where the pattern is 32 long.
export const SONGS: Song[] = [
  { name: 'first swipe', bpm: 118, swing: 0.08, chords: [[57, 64, 67, 72], [53, 60, 64, 69], [60, 64, 67, 74], [55, 62, 65, 71]], kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...xx', stab: '..x..x....x..x..', bass: '0..0..o.0..0..o.', lead: '1.2.3.2.1...3.2.', bright: 1700, voice: 'sawtooth' },
  { name: '1 a.m. again', bpm: 86, swing: 0.2, chords: [[50, 60, 65, 69], [55, 59, 65, 69], [48, 59, 64, 67], [57, 60, 64, 67]], kick: 'x......x..x.....', clap: '....x.......x..x', hat: 'x.x.x.xxx.x.x.x.', stab: 'x.....x.........', bass: '0.....0...o.0...', lead: '....3...2.....1.', bright: 1100, voice: 'triangle' },
  { name: 'just one more', bpm: 138, swing: 0, chords: [[52, 59, 64, 67], [48, 55, 64, 67], [55, 59, 62, 67], [50, 57, 62, 66]], kick: 'x...x...x..x..x.', clap: '....x.......x...', hat: 'x.xxx.x.x.xxx.x.', stab: 'x..x..x...x..x..', bass: '0...0...0..0..0.', lead: '3.3.2.1.3.3.2.1.', bright: 2100, voice: 'sawtooth' },
  { name: 'double tap', bpm: 124, swing: 0.05, chords: [[53, 60, 64, 69], [55, 62, 67, 71], [52, 59, 64, 67], [57, 60, 64, 72]], kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.', stab: 'x..x..x..x..x.x.', bass: '0.o.0.o.0.o.0.o.', lead: '1..2..3..2..1.3.', bright: 2400, voice: 'sawtooth' },
  { name: 'comment section', bpm: 104, swing: 0.16, chords: [[56, 63, 67, 72], [53, 60, 63, 68], [58, 62, 65, 68], [51, 58, 62, 67]], kick: 'x..x..x...x.x...', clap: '....x.......x...', hat: 'x.x.xxx.x.x.x.xx', stab: '..x...x...x...x.', bass: '0..0..0...0.o...', lead: '3..2..1.....2.3.', bright: 1500, voice: 'square' },
];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Plays into any audio context, so it can be checked offline too. */
export class Band {
  readonly out: GainNode;
  private music: GainNode;
  private duck: GainNode;
  private room: ConvolverNode;
  private echo: DelayNode;
  private hiss: AudioBuffer;
  constructor(private ctx: BaseAudioContext) {
    const { sampleRate: rate } = ctx, limit = ctx.createDynamicsCompressor();
    this.out = ctx.createGain();
    limit.threshold.value = -14;
    limit.ratio.value = 6;
    limit.release.value = 0.18;
    this.music = ctx.createGain();
    this.music.gain.value = 0.62;
    this.music.connect(limit).connect(this.out).connect(ctx.destination);
    this.duck = ctx.createGain(); // dips on every kick, which gives the pump
    this.duck.connect(this.music);
    this.hiss = ctx.createBuffer(1, rate, rate);
    const h = this.hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    const tail = ctx.createBuffer(2, rate * 1.1, rate);
    for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain(), back = ctx.createGain(), soft = ctx.createBiquadFilter();
    wet.gain.value = 0.22;
    this.room.connect(wet).connect(this.duck);
    this.echo = ctx.createDelay(1);
    back.gain.value = 0.36;
    soft.frequency.value = 2600;
    this.echo.connect(soft).connect(back).connect(this.echo);
    soft.connect(this.duck);
  }

  private env(at: number, peak: number, attack: number, length: number, to: AudioNode) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length);
    g.connect(to);
    return g;
  }
  private tone(type: OscillatorType, freq: number, at: number, length: number, to: AudioNode, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.detune.value = detune;
    o.connect(to);
    o.start(at);
    o.stop(at + length + 0.05);
    return o;
  }
  private noise(at: number, length: number, kind: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.001) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    s.buffer = this.hiss;
    s.loop = true;
    f.type = kind;
    f.frequency.setValueAtTime(freq, at);
    f.Q.value = q;
    s.connect(f).connect(this.env(at, peak, attack, length, this.music));
    s.start(at, Math.random() * 0.8);
    s.stop(at + length + attack + 0.05);
    return f;
  }

  /** One sixteenth note. `level` runs from 0 (chords only) to 3 (everything). */
  step(song: Song, count: number, at: number, level: number) {
    const s = count % 16, bar = Math.floor(count / 16), chord = song.chords[bar % 4]!, sixteenth = 15 / song.bpm, last = bar % 4 === 3;
    if (s % 2) at += sixteenth * song.swing;
    this.echo.delayTime.value = sixteenth * 3;

    if (level >= 1 && song.kick[s] === 'x') {
      this.tone('sine', 150, at, 0.32, this.env(at, 0.95, 0.002, 0.3, this.music)).frequency.exponentialRampToValueAtTime(46, at + 0.09);
      this.duck.gain.cancelScheduledValues(at);
      this.duck.gain.setValueAtTime(0.42, at);
      this.duck.gain.linearRampToValueAtTime(1, at + sixteenth * 2.6);
    }
    if (level >= 2 && song.clap[s] === 'x') {
      for (const lag of [0, 0.011, 0.023]) this.noise(at + lag, lag ? 0.13 : 0.03, 'bandpass', 1700, 0.9, 0.42);
      this.tone('triangle', 190, at, 0.09, this.env(at, 0.2, 0.001, 0.08, this.music));
    }
    if (level >= 1 && song.hat[s] === 'x') this.noise(at, s % 4 === 2 ? 0.1 : 0.035, 'highpass', 8200, 0.6, 0.13 + 0.05 * Math.random());
    if (level >= 2 && last && s >= 12) this.noise(at, 0.06, 'bandpass', 900 + (s - 12) * 420, 1.4, 0.24); // fill before the loop

    if (s === 0) { // held chord, quiet and wide
      const long = sixteenth * 16, f = this.ctx.createBiquadFilter();
      f.frequency.setValueAtTime(song.bright * 0.35, at);
      f.frequency.linearRampToValueAtTime(song.bright * 0.75, at + long);
      f.connect(this.duck);
      f.connect(this.room);
      for (const m of chord.slice(1)) for (const d of [-9, 8]) this.tone(song.voice === 'triangle' ? 'triangle' : 'sawtooth', hz(m), at, long, this.env(at, (song.voice === 'triangle' ? 0.05 : 0.038) * (level ? 1.3 : 3.4), 0.12, long, f), d); // on its own it has to carry the room
    }
    if (song.stab[s] === 'x' && level >= 1) {
      const f = this.ctx.createBiquadFilter(), loud = 0.055 + 0.012 * level;
      f.Q.value = 3;
      f.frequency.setValueAtTime(song.bright * (1 + 0.35 * level), at);
      f.frequency.exponentialRampToValueAtTime(260, at + 0.24);
      f.connect(this.duck);
      f.connect(this.room);
      for (const m of chord.slice(1)) for (const d of [-7, 7]) this.tone(song.voice, hz(m + 12), at, 0.26, this.env(at, loud, 0.004, 0.24, f), d);
    }
    const b = song.bass[s];
    if (level >= 1 && b && b !== '.') {
      const root = chord[0]! - 12 - (chord[0]! > 55 ? 12 : 0) + (b === 'o' ? 12 : 0), f = this.ctx.createBiquadFilter();
      f.frequency.setValueAtTime(700, at);
      f.frequency.exponentialRampToValueAtTime(130, at + 0.2);
      f.connect(this.duck);
      this.tone('sawtooth', hz(root), at, 0.24, this.env(at, 0.3, 0.005, 0.23, f));
      this.tone('sine', hz(root), at, 0.26, this.env(at, 0.42, 0.005, 0.25, this.duck));
    }
    const l = song.lead[s];
    if (level >= 3 && l && l !== '.' && !(bar % 8 > 5 && s < 8)) this.bell(hz(chord[+l]! + 24), at, 0.075);
  }

  /** Bright little bell: a sine wobbled by a faster one. */
  bell(freq: number, at: number, peak: number, length = 0.42) {
    const wob = this.ctx.createOscillator(), depth = this.env(at, freq * 1.6, 0.001, 0.16, this.ctx.destination);
    depth.disconnect();
    wob.frequency.value = freq * 3.01;
    const g = this.env(at, peak, 0.002, length, this.duck);
    g.connect(this.echo);
    g.connect(this.room);
    depth.connect(this.tone('sine', freq, at, length, g).frequency);
    wob.connect(depth);
    wob.start(at);
    wob.stop(at + length);
  }

  air(at: number) {
    const f = this.noise(at, 0.42, 'bandpass', 400, 0.8, 0.11, 0.14);
    f.frequency.exponentialRampToValueAtTime(3200, at + 0.22);
    f.frequency.exponentialRampToValueAtTime(600, at + 0.55);
  }
}

/** Runs the band live. Silent until the first touch, because browsers don't allow sound before one. */
export class Sound {
  private ctx?: AudioContext;
  private band?: Band;
  private muted = false;
  private song = 0;
  private next = 0;
  private level = 0;
  private count = 0;
  private time = 0;

  unlock() {
    if (!this.ctx && 'AudioContext' in window) {
      this.ctx = new AudioContext();
      this.band = new Band(this.ctx);
      this.band.out.gain.value = this.muted ? 0 : 1;
      this.time = this.ctx.currentTime + 0.1;
      setInterval(() => this.ahead(), 40);
      document.addEventListener('visibilitychange', () => void (document.hidden ? this.ctx!.suspend() : this.ctx!.resume()));
    }
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  private ahead() {
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    if (this.time < ctx.currentTime) this.time = ctx.currentTime + 0.05; // the page was busy: skip, don't rush
    while (this.time < ctx.currentTime + 0.18) {
      if (this.song !== this.next && this.count % 4 === 0) { this.song = this.next; this.count = 0; } // change on the beat
      const s = SONGS[this.song]!;
      if (!this.muted) this.band!.step(s, this.count, this.time, this.level);
      this.count++;
      this.time += 15 / s.bpm;
    }
  }

  mute(on: boolean) {
    this.muted = on;
    if (this.ctx) this.band!.out.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.05);
  }
  play(song: number, level: number) { this.next = song; this.level = level; }
  swipe() { if (this.ctx) this.band!.air(this.ctx.currentTime); }
  /** A short melody in the key of the current chord. */
  private sing(notes: number[], peak = 0.14) {
    const ctx = this.ctx;
    if (!ctx) return;
    const chord = SONGS[this.song]!.chords[Math.floor(this.count / 16) % 4]!;
    notes.forEach((n, i) => this.band!.bell(hz(chord[n % 4]! + 24 + 12 * Math.floor(n / 4)), ctx.currentTime + i * 0.07, peak));
  }
  like() { this.sing([1, 3]); }
  right() { this.sing([1, 2, 3, 5]); }
  wrong() { this.sing([2, 0], 0.1); }
}
