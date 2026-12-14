// All sound is synthesized locally, and only after an explicit user gesture.
export class CosmicAudio {
  constructor() { this.context = null; this.enabled = false; this.nodes = []; }
  async toggle() {
    if (!this.context) this.init();
    await this.context.resume();
    this.enabled = !this.enabled;
    this.master.gain.setTargetAtTime(this.enabled ? 0.23 : 0, this.context.currentTime, 0.6);
    return this.enabled;
  }
  init() {
    this.context = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = this.context;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    this.master.connect(compressor); compressor.connect(ctx.destination);
    [43.65, 65.406, 87.31, 130.81, 174.61].forEach((frequency, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      osc.type = 'sine'; osc.frequency.value = frequency; osc.detune.value = i % 2 ? 5 : -4;
      gain.gain.value = i < 2 ? 0.18 : 0.055; pan.pan.value = (i - 2) * 0.3;
      osc.connect(gain); gain.connect(pan); pan.connect(this.master); osc.start();
      const lfo = ctx.createOscillator(), modulation = ctx.createGain();
      lfo.frequency.value = 0.06 + i * 0.021; modulation.gain.value = 0.025;
      lfo.connect(modulation); modulation.connect(gain.gain); lfo.start();
      this.nodes.push(osc, lfo);
    });
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = buffer.getChannelData(0); let brown = 0;
    for (let i = 0; i < data.length; i++) { brown = (brown + (Math.random() * 2 - 1) * 0.018) / 1.02; data[i] = brown * 3.5; }
    const source = ctx.createBufferSource(); source.buffer = buffer; source.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 370;
    const gain = ctx.createGain(); gain.gain.value = 0.2;
    source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start();
    this.nodes.push(source);
  }
  pulse() {
    if (!this.enabled) return;
    const ctx = this.context, osc = ctx.createOscillator(), gain = ctx.createGain();
    const now = ctx.currentTime; osc.frequency.setValueAtTime(120, now); osc.frequency.exponentialRampToValueAtTime(28, now + 2.8);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.4, now + 0.06); gain.gain.exponentialRampToValueAtTime(0.001, now + 3);
    osc.connect(gain); gain.connect(this.master); osc.start(); osc.stop(now + 3.1);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
  suspend() { if (this.context) this.context.suspend(); }
  resume() { if (this.enabled && this.context) this.context.resume().catch(() => {}); }
  dispose() { this.nodes.forEach(node => node.stop()); this.context?.close(); }
}
