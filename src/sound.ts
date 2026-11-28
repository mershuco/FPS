export class Sound {
  context?: AudioContext
  master?: GainNode
  ambience?: GainNode
  noise?: AudioBuffer
  volume = .65
  async unlock() {
    try {
      if (!this.context) {
        const context = new AudioContext()
        this.context = context
        this.master = context.createGain(); this.master.connect(context.destination)
        this.ambience = context.createGain(); this.ambience.gain.value = 0; this.ambience.connect(this.master)
        for (const hz of [43, 59, 86]) {
          const osc = context.createOscillator(); osc.frequency.value = hz; osc.connect(this.ambience); osc.start()
        }
        this.noise = context.createBuffer(1, context.sampleRate * .5, context.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      this.setVolume(this.volume)
      await this.context.resume()
    } catch { /* Audio permissions are independent from the game. */ }
  }
  setVolume(volume: number) {
    this.volume = volume
    if (this.master && this.context) this.master.gain.setTargetAtTime(volume, this.context.currentTime, .025)
  }
  running(on: boolean) {
    if (!this.context || !this.ambience || !this.master) return
    const time = this.context.currentTime
    this.ambience.gain.setTargetAtTime(on ? .012 : 0, time, .08)
    this.master.gain.setTargetAtTime(on ? this.volume : 0, time, .025)
  }
  tone(frequency: number, end: number, duration: number, volume: number, type: OscillatorType = 'sine') {
    if (!this.context || !this.master || this.context.state !== 'running') return
    const c = this.context, at = c.currentTime
    const node = c.createOscillator(), gain = c.createGain()
    node.type = type; node.frequency.setValueAtTime(frequency, at); node.frequency.exponentialRampToValueAtTime(end, at + duration)
    gain.gain.setValueAtTime(Math.max(.0002, volume), at); gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    node.connect(gain); gain.connect(this.master)
    node.start(at); node.stop(at + duration)
    node.onended = () => { node.disconnect(); gain.disconnect() }
  }
  grit(frequency: number, duration: number, volume: number, kind: BiquadFilterType = 'lowpass') {
    if (!this.context || !this.master || !this.noise || this.context.state !== 'running') return
    const c = this.context, at = c.currentTime
    const node = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain()
    node.buffer = this.noise; filter.type = kind; filter.frequency.value = frequency
    gain.gain.setValueAtTime(volume, at); gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    node.connect(filter); filter.connect(gain); gain.connect(this.master)
    node.start(at, Math.random() * .1); node.stop(at + duration)
    node.onended = () => { node.disconnect(); filter.disconnect(); gain.disconnect() }
  }
  shot(pistol: boolean) {
    this.grit(pistol ? 2600 : 1400, pistol ? .12 : .16, .39)
    this.tone(pistol ? 212 : 147, 41, .103, .185, 'triangle')
  }
  enemy(power: number) {
    this.grit(970, .11, .09 * power); this.tone(295, 111, .09, .075 * power, 'sawtooth')
  }
}
