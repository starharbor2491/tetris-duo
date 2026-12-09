import type { GameEvent, Hand, Settings } from "./types";

// Ascending pentatonic scale for exhilarating Tetris Effect-style combo climbing
const COMBO_SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66 // D6
];

// Hypnotic minor-pentatonic bass & arp sequence for optional reactive BGM
const BASS_SEQ = [55, 55, 0, 55, 65.41, 0, 73.42, 65.41, 49, 49, 0, 49, 65.41, 0, 58.27, 55];
const ARP_SEQ = [220, 0, 329.63, 261.63, 392, 0, 329.63, 440, 196, 0, 293.66, 261.63, 329.63, 0, 293.66, 220];

export class AudioDirector {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private settings: Settings;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private dynamicLevel = 1;
  private dynamicHeat = 0;
  private dynamicPlaying = false;

  constructor(settings: Settings) {
    this.settings = settings;
  }

  unlock() {
    if (!this.context) {
      const AudioContextClass =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();

      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      this.master = this.context.createGain();
      this.master.gain.value = this.settings.muted ? 0 : this.settings.sfxVolume;

      this.dryBus = this.context.createGain();
      this.dryBus.gain.value = 1;
      this.dryBus.connect(compressor);

      const convolver = this.context.createConvolver();
      convolver.buffer = this.createReverbIR(this.context, 1.05, 3.0);
      this.wetBus = this.context.createGain();
      this.wetBus.gain.value = 0.24;
      this.wetBus.connect(convolver);
      convolver.connect(compressor);

      compressor.connect(this.master);
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") void this.context.resume();
    this.syncAmbient();
  }

  private createReverbIR(context: AudioContext, duration: number, decay: number) {
    const length = Math.floor(context.sampleRate * duration);
    const impulse = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  setSettings(settings: Settings) {
    this.settings = settings;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(settings.muted ? 0 : settings.sfxVolume, this.context.currentTime, 0.02);
    }
    this.syncAmbient();
  }

  setDynamicState(level: number, heat: number, playing: boolean) {
    this.dynamicLevel = level;
    this.dynamicHeat = heat;
    this.dynamicPlaying = playing;
  }

  private panFor(hand?: Hand) {
    return hand === "left" ? -0.52 : hand === "right" ? 0.52 : 0;
  }

  private route(node: AudioNode, hand?: Hand, reverbSend = 0.2) {
    if (!this.context || !this.dryBus || !this.wetBus) return;
    const panner = this.context.createStereoPanner();
    panner.pan.value = this.panFor(hand);
    node.connect(panner);
    panner.connect(this.dryBus);
    if (reverbSend > 0) {
      const send = this.context.createGain();
      send.gain.value = reverbSend;
      panner.connect(send);
      send.connect(this.wetBus);
    }
  }

  private tone(
    frequency: number,
    duration: number,
    volume: number,
    hand?: Hand,
    type: OscillatorType = "sine",
    delay = 0,
    endFrequency?: number,
    reverbSend = 0.25,
    filterHz?: number
  ) {
    if (!this.context || !this.dryBus || this.settings.muted) return;
    const start = this.context.currentTime + delay;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.009, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    if (filterHz) {
      const filter = this.context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterHz, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(120, filterHz * 0.25), start + duration);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    this.route(gain, hand, reverbSend);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  private noise(duration: number, volume: number, hand?: Hand, filterType: BiquadFilterType = "highpass", freq = 900, reverbSend = 0.15) {
    if (!this.context || !this.dryBus || this.settings.muted) return;
    const length = Math.max(1, Math.floor(this.context.sampleRate * duration));
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.4);
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    filter.type = filterType;
    filter.frequency.value = freq;
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(filter).connect(gain);
    this.route(gain, hand, reverbSend);
    source.start();
  }

  play(event: GameEvent) {
    if (!this.context || this.settings.muted) return;
    switch (event.type) {
      case "move": {
        // Tactile lubed-switch click
        const pitch = event.hand === "left" ? 210 : 235;
        this.tone(pitch, 0.024, 0.04, event.hand, "triangle", 0, pitch * 0.65, 0.04);
        this.noise(0.014, 0.028, event.hand, "bandpass", 2400, 0.03);
        break;
      }

      case "bump": {
        this.tone(82, 0.04, 0.045, event.hand, "sine", 0, 52, 0.04);
        break;
      }

      case "softDrop": {
        this.tone(138, 0.018, 0.025, event.hand, "triangle", 0, 96, 0.02);
        break;
      }

      case "rotate": {
        const base = event.hand === "left" ? 370 : 415;
        this.tone(base, 0.052, 0.055, event.hand, "triangle", 0, base * 1.25, 0.16);
        this.tone(base * 1.5, 0.042, 0.03, event.hand, "sine", 0.016, undefined, 0.22);
        if (event.tSpin) {
          this.tone(base * 2, 0.11, 0.05, event.hand, "sine", 0.025, base * 2.5, 0.45);
        }
        break;
      }

      case "hardDrop": {
        const dist = Math.min(20, event.distance ?? 4);
        const weight = 0.75 + (dist / 20) * 0.45;
        // Deep punchy sub thump + sharp mechanical impact snap
        this.tone(128, 0.145, 0.22 * weight, event.hand, "sine", 0, 34, 0.18);
        this.tone(240, 0.055, 0.075 * weight, event.hand, "triangle", 0, 72, 0.12);
        this.noise(0.055, 0.095 * weight, event.hand, "highpass", 1100, 0.2);
        break;
      }

      case "clink": {
        // Crystalline midair metallic anvil chime when left & right pieces collide!
        this.tone(1380, 0.11, 0.065, event.hand, "sine", 0, 1340, 0.5);
        this.tone(2590, 0.14, 0.048, event.hand, "sine", 0.008, 2520, 0.55);
        this.tone(4120, 0.08, 0.025, event.hand, "triangle", 0.012, undefined, 0.45);
        this.noise(0.024, 0.05, event.hand, "highpass", 3600, 0.2);
        break;
      }

      case "lock": {
        this.tone(185, 0.075, 0.06, event.hand, "triangle", 0, 95, 0.12);
        this.tone(880, 0.14, 0.032, event.hand, "sine", 0.012, 740, 0.35);
        break;
      }

      case "hold": {
        this.tone(240, 0.085, 0.055, event.hand, "triangle", 0, 480, 0.18);
        this.noise(0.04, 0.022, event.hand, "bandpass", 1600, 0.12);
        break;
      }

      case "clear": {
        const lines = event.lines ?? 0;
        const combo = Math.min(COMBO_SCALE.length - 1, Math.max(0, event.combo ?? 0));
        const root = COMBO_SCALE[combo];

        if (event.perfectClear) {
          // Celestial 6-note fanfare
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((freq, i) => {
            this.tone(freq, 0.72, 0.09, i % 2 === 0 ? "left" : "right", "triangle", i * 0.055, undefined, 0.7);
            this.tone(freq * 0.5, 0.65, 0.05, undefined, "sine", i * 0.055, undefined, 0.5);
          });
          this.tone(65.41, 0.55, 0.2, undefined, "sine", 0, 48, 0.3);
          break;
        }

        if (lines >= 4) {
          // MASSIVE TETRIS chord + sub drop + high shimmer arpeggio
          this.tone(92, 0.36, 0.24, undefined, "sine", 0, 38, 0.35);
          const chord = [root, root * 1.25, root * 1.5, root * 2, root * 2.5];
          chord.forEach((freq, idx) => {
            this.tone(freq, 0.58, 0.085, idx % 2 === 0 ? "left" : "right", "triangle", idx * 0.032, undefined, 0.65);
            this.tone(freq * 0.5, 0.48, 0.045, undefined, "sawtooth", idx * 0.032, undefined, 0.4, 1600);
          });
        } else if (lines > 0) {
          const intervals = lines === 1 ? [1, 1.5] : lines === 2 ? [1, 1.25, 1.5] : [1, 1.25, 1.5, 2];
          intervals.forEach((ratio, idx) => {
            this.tone(root * ratio, 0.36 + lines * 0.06, 0.075, undefined, "triangle", idx * 0.028, undefined, 0.48);
          });
          this.tone(root * 0.5, 0.22, 0.08, undefined, "sine", 0, root * 0.38, 0.22);
        }

        if (event.tSpin) {
          // Electric crystalline T-Spin sparkle
          [root * 1.5, root * 2, root * 3].forEach((freq, idx) => {
            this.tone(freq, 0.24, 0.065, event.hand, "sine", idx * 0.035, freq * 1.04, 0.65);
          });
        }
        break;
      }

      case "sync": {
        // Twin-channel stereo convergence chime
        this.tone(523.25, 0.38, 0.068, "left", "sine", 0, 659.25, 0.6);
        this.tone(783.99, 0.38, 0.068, "right", "sine", 0.02, 1046.5, 0.6);
        this.tone(1046.5, 0.48, 0.06, undefined, "triangle", 0.055, undefined, 0.72);
        break;
      }

      case "level":
      case "randomSides": {
        [329.63, 440, 554.37, 659.25].forEach((freq, idx) => {
          this.tone(freq, 0.24, 0.06, undefined, "triangle", idx * 0.055, undefined, 0.45);
        });
        break;
      }

      case "gameOver": {
        [329.63, 261.63, 196, 130.81].forEach((freq, idx) => {
          this.tone(freq, 0.42, 0.09, undefined, "sawtooth", idx * 0.13, freq * 0.92, 0.45, 900);
        });
        break;
      }

      case "victory": {
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          this.tone(freq, 0.56, 0.09, idx % 2 === 0 ? "left" : "right", "triangle", idx * 0.085, undefined, 0.65);
        });
        break;
      }
    }
  }

  private scheduleBgmStep(time: number, step: number) {
    if (!this.context || !this.dryBus || this.settings.muted) return;
    const bassFreq = BASS_SEQ[step % BASS_SEQ.length];
    const arpFreq = ARP_SEQ[step % ARP_SEQ.length];
    const cutoff = 320 + this.dynamicHeat * 980 + Math.min(this.dynamicLevel, 15) * 32;

    if (bassFreq > 0) {
      const osc = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(bassFreq, time);
      filter.type = "lowpass";
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(110, time + 0.14);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.065, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      osc.connect(filter).connect(gain);
      this.route(gain, undefined, 0.12);
      osc.start(time);
      osc.stop(time + 0.18);
    }

    if (arpFreq > 0 && (this.dynamicPlaying || step % 2 === 0)) {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(arpFreq, time);
      const level = this.dynamicPlaying ? 0.022 + this.dynamicHeat * 0.022 : 0.012;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
      osc.connect(gain);
      this.route(gain, step % 4 < 2 ? "left" : "right", 0.42);
      osc.start(time);
      osc.stop(time + 0.15);
    }

    // Subtle crisp 16th-note pulse when playing
    if (this.dynamicPlaying && step % 2 === 1) {
      const length = Math.floor(this.context.sampleRate * 0.022);
      const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
      const src = this.context.createBufferSource();
      const hp = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      hp.type = "highpass";
      hp.frequency.value = 6500;
      gain.gain.value = 0.014 + this.dynamicHeat * 0.016;
      src.buffer = buffer;
      src.connect(hp).connect(gain);
      this.route(gain, step % 4 === 1 ? "left" : "right", 0.08);
      src.start(time);
    }
  }

  private syncAmbient() {
    const shouldPlay = this.settings.bgm && !this.settings.muted && this.context !== null;
    if (!shouldPlay && this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
      return;
    }
    if (shouldPlay && !this.bgmTimer && this.context) {
      this.nextStepTime = this.context.currentTime + 0.05;
      this.bgmTimer = setInterval(() => {
        if (!this.context || this.context.state !== "running") return;
        const bpm = 122 + Math.min(14, (this.dynamicLevel - 1) * 1.1) + this.dynamicHeat * 4;
        const stepDuration = 60 / bpm / 4; // 16th note
        while (this.nextStepTime < this.context.currentTime + 0.12) {
          this.scheduleBgmStep(this.nextStepTime, this.stepIndex++);
          this.nextStepTime += stepDuration;
        }
      }, 40);
    }
  }
}
