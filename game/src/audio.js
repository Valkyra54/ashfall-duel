// Sound, synthesised with WebAudio only — zero audio files, zero network.
// The context is created on the first user gesture (browsers require it); every
// call guards for a missing context so the game plays silently anywhere.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let ambienceNodes = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      ctx = new AudioContext();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  /** Call from any user gesture; also starts the quiet ember-crackle ambience. */
  function unlock() {
    const audio = ensure();
    if (!audio) return;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    startAmbience();
  }

  function tone({ frequency, endFrequency, duration, type, gain, when = 0 }) {
    const audio = ensure();
    if (!audio || muted) return;
    const t0 = audio.currentTime + when;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t0);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), t0 + duration);
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function noise({ duration, gain, filterType, frequency, endFrequency, when = 0 }) {
    const audio = ensure();
    if (!audio || muted) return;
    const t0 = audio.currentTime + when;
    const length = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, t0);
    if (endFrequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, t0 + duration);
    const amp = audio.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    source.connect(filter).connect(amp).connect(audio.destination);
    source.start(t0);
  }

  function startAmbience() {
    if (ambienceNodes || !ctx || muted) return;
    try {
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        last = (last + (Math.random() * 2 - 1) / 32) / 1.03;
        data[i] = last * 0.5;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const amp = ctx.createGain();
      amp.gain.value = 0.05;
      source.connect(filter).connect(amp).connect(ctx.destination);
      source.start();
      ambienceNodes = { source, amp };
    } catch {
      ambienceNodes = null;
    }
  }

  return {
    unlock,
    setMuted(value) {
      muted = value;
      if (ambienceNodes) ambienceNodes.amp.gain.value = muted ? 0 : 0.05;
    },
    get muted() {
      return muted;
    },
    /** A hit: filtered noise thock plus a 90 Hz sine drop. Heavier hits thock lower. */
    hitThock(heavy) {
      noise({ duration: 0.09, gain: heavy ? 0.5 : 0.32, filterType: 'lowpass', frequency: heavy ? 900 : 1400, endFrequency: 220 });
      tone({ frequency: 90, endFrequency: 45, duration: 0.12, type: 'sine', gain: heavy ? 0.5 : 0.3 });
    },
    /** A blocked hit: a metallic square blip, bright and short. Two blips a
     * semitone apart, so a block never sounds like a hit. */
    blockClink() {
      tone({ frequency: 1200, endFrequency: 900, duration: 0.07, type: 'square', gain: 0.12 });
      tone({ frequency: 1900, duration: 0.05, type: 'square', gain: 0.06, when: 0.01 });
    },
    /** A whiffed heavy: band-passed noise sweeping down. */
    whoosh() {
      noise({ duration: 0.16, gain: 0.16, filterType: 'bandpass', frequency: 1800, endFrequency: 500 });
    },
    /** Round start: a clear bell, sine plus its harmonic. */
    bell() {
      tone({ frequency: 880, duration: 0.5, type: 'sine', gain: 0.22 });
      tone({ frequency: 1320, duration: 0.35, type: 'sine', gain: 0.1, when: 0.01 });
    },
    /** A KO: a low boom, 60 Hz sine plus noise. */
    koBoom() {
      tone({ frequency: 60, endFrequency: 30, duration: 0.5, type: 'sine', gain: 0.6 });
      noise({ duration: 0.3, gain: 0.3, filterType: 'lowpass', frequency: 500, endFrequency: 120 });
    },
    /** A special firing: a rising sweep into the hit. */
    specialCast() {
      tone({ frequency: 220, endFrequency: 880, duration: 0.18, type: 'sawtooth', gain: 0.1 });
      noise({ duration: 0.2, gain: 0.14, filterType: 'highpass', frequency: 900, endFrequency: 2400 });
    },
  };
}
