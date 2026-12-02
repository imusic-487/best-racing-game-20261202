// audio.js — every sound is synthesised with WebAudio: no audio files,
// no network. One job: engine hum, skid noise, countdown beeps and the
// finish fanfare, all from oscillators and filtered noise.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Engine: two detuned saws through a low-pass, pitch follows speed.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 28;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      filter.Q.value = 2;
      const g2 = ctx.createGain();
      g2.gain.value = 0.4;
      engineOsc.connect(filter);
      engineOsc2.connect(g2);
      g2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped white noise through a band-pass.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buf;
      skidSource.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
    } catch {
      ctx = null; // audio is garnish: a silent game still plays
    }
  }

  function beep(freq, dur, vol, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  return {
    /** Call from the first user gesture; safe to call repeatedly. */
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    /** Engine + skid follow the player car every frame. */
    update(speedRatio, drifting, offTrack, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const target = racing ? 0.05 + speedRatio * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, t, 0.08);
      if (engineOsc) {
        engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.06);
      }
      const skidTarget = (drifting || offTrack) && racing ? 0.055 : 0;
      skidGain.gain.setTargetAtTime(skidTarget, t, 0.05);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.16, 0.22);
    },
    finishFanfare() {
      // A little rising arpeggio, all synth.
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.34, 0.2, i * 0.13));
    },
    toggleMute() {
      muted = !muted;
      if (ctx) {
        if (muted) {
          engineGain.gain.value = 0;
          skidGain.gain.value = 0;
        }
      }
      return muted;
    },
    isMuted() { return muted; },
  };
}
