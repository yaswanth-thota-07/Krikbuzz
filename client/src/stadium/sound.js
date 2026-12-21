// Every sound is made here from noise and tones, so there is nothing to download and
// nobody else's recording to license.

export class Sound {
  constructor(context) {
    this.context = context;
    this.muted = false;
    if (!context) return;
    this.out = context.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.#crowdMurmur();
  }

  setMuted(muted) {
    this.muted = muted;
    this.out?.gain.setTargetAtTime(muted ? 0 : 0.7, this.context.currentTime, 0.05);
  }

  // Silence while the stadium is out of sight.
  setPlaying(playing) {
    if (!this.context || this.context.state === 'closed') return;
    if (playing) this.context.resume();
    else this.context.suspend();
  }

  close() {
    if (this.context && this.context.state !== 'closed') this.context.close();
  }

  play(name) {
    if (!this.context || this.muted || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (name === 'bat') {
      this.#burst(now, { type: 'bandpass', frequency: 1500, q: 1.2, gain: 0.9, attack: 0.002, length: 0.09 });
      this.#tone(now, 260, 120, 0.5, 0.08);
    } else if (name === 'wicket') {
      for (const [delay, pitch] of [[0, 900], [0.05, 1300], [0.11, 760]]) this.#tone(now + delay, pitch, pitch * 0.6, 0.35, 0.07, 'triangle');
      this.#cheer(now + 0.08, 0.5, 1.6, 620);
    } else if (name === 'cheer') this.#cheer(now, 0.5, 1.5, 850);
    else if (name === 'roar') this.#cheer(now, 0.85, 2.2, 950);
    else if (name === 'fireworks') {
      for (const delay of [0, 0.18, 0.34, 0.5]) {
        this.#burst(now + delay, { type: 'lowpass', frequency: 220, q: 0.7, gain: 0.9, attack: 0.004, length: 0.45 });
      }
    }
  }

  #burst(at, { type, frequency, q, gain, attack, length }) {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const level = this.context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    Object.assign(filter, { type });
    filter.frequency.value = frequency;
    filter.Q.value = q;
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(gain, at + attack);
    level.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(level).connect(this.out);
    source.start(at, Math.random());
    source.stop(at + length + 0.05);
  }

  #tone(at, from, to, gain, length, type = 'sine') {
    const tone = this.context.createOscillator();
    const level = this.context.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + length);
    level.gain.setValueAtTime(gain, at);
    level.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(level).connect(this.out);
    tone.start(at);
    tone.stop(at + length + 0.02);
  }

  // Many voices: noise in the range of the human voice, in three layers.
  #cheer(at, gain, length, pitch) {
    for (const [shift, share] of [[0.7, 0.5], [1, 1], [1.9, 0.35]]) {
      this.#burst(at, { type: 'bandpass', frequency: pitch * shift, q: 0.9, gain: gain * share, attack: 0.25, length });
    }
  }

  #crowdMurmur() {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const level = this.context.createGain();
    const swell = this.context.createOscillator();
    const depth = this.context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.6;
    level.gain.value = 0.07;
    swell.frequency.value = 0.17;
    depth.gain.value = 0.025;
    swell.connect(depth).connect(level.gain);
    source.connect(filter).connect(level).connect(this.out);
    source.start();
    swell.start();
  }
}
