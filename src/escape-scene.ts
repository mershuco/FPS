import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Facility } from './world'
import type { Sound } from './sound'

const duration = 6.15
const runningStart = .4
const runningEnd = 5.65
const ramp = .65
const stepLength = 1.14
const operatorUrl = new URL('./assets/field-operator.glb', import.meta.url).href

export class EscapeScene {
  readonly camera = new T.PerspectiveCamera(52, 1, .05, 67)
  private actor = new T.Group()
  private mixer?: T.AnimationMixer
  private idle?: T.AnimationAction
  private run?: T.AnimationAction
  private assetFailed = false
  private route!: T.CatmullRomCurve3
  private tangent = new T.Vector3()
  private focus = new T.Vector3()
  private elapsed = 0
  private lastStep = 0
  visible = false
  outside = false

  constructor(scene: T.Scene, private level: Facility, private sound: Sound) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const shade = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
    shade.addColorStop(0, 'rgba(0,0,0,.45)'); shade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 64, 64)
    const shadow = new T.Mesh(new T.PlaneGeometry(.85, 1.02),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    this.actor.add(shadow)
    scene.add(this.actor)
    new GLTFLoader().load(operatorUrl, ({ scene: model, animations }) => {
      this.actor.add(model)
      this.mixer = new T.AnimationMixer(model)
      this.idle = this.mixer.clipAction(T.AnimationClip.findByName(animations, 'Idle_Neutral')!).play()
      this.run = this.mixer.clipAction(T.AnimationClip.findByName(animations, 'Run')!).play()
      this.run.setEffectiveWeight(0)
      this.mixer.update(0)
    }, undefined, () => { this.assetFailed = true })
    this.reset()
  }

  private cameraAt(outside: boolean) {
    this.outside = outside
    if (outside) this.camera.position.set(-3.9, 3.36, -86.7)
    else this.camera.position.set(2.33, 2.96, -79.52)
  }

  start(position: T.Vector3) {
    this.elapsed = this.lastStep = 0
    this.mixer?.setTime(0)
    const start = position.clone().setY(0)
    const lane = start.x > 0 ? 1.04 : -1.04
    const points = [
      start, new T.Vector3(lane, 0, start.z), new T.Vector3(lane, 0, Math.min(start.z, -78.94)),
      new T.Vector3(0, 0, -79.91), new T.Vector3(0, 0, -82.5),
      new T.Vector3(-.57, 0, -87.49), new T.Vector3(-2.64, 0, -92.7),
    ]
    this.route = new T.CatmullRomCurve3(points.filter((p, i) => !i || p.distanceToSquared(points[i - 1]) > .001))
    this.cameraAt(false)
    this.visible = this.actor.visible = true
    this.pose(0, 0, 0)
    this.sound.tone(815, 580, .19, .11, 'triangle')
    this.sound.grit(940, .11, .1)
  }

  private pose(progress: number, speed: number, dt: number) {
    this.route.getPointAt(progress, this.actor.position)
    this.route.getTangentAt(progress, this.tangent)
    this.actor.rotation.y = Math.atan2(this.tangent.x, this.tangent.z)
    this.actor.position.y = .024
    if (!this.outside && this.actor.position.z <= -79.8) {
      this.cameraAt(true)
      this.sound.grit(930, .096, .085)
    }
    this.focus.copy(this.actor.position)
    this.focus.y = 1.07
    this.camera.lookAt(this.focus)
    const weight = T.MathUtils.smoothstep(speed, .05, 2.35)
    this.idle?.setEffectiveWeight(1 - weight)
    if (this.run) {
      this.run.setEffectiveWeight(weight)
      this.run.setEffectiveTimeScale(speed * this.run.getClip().duration / (2 * stepLength))
    }
    this.mixer?.update(dt)
  }

  advance(dt: number) {
    if (this.assetFailed) return true
    if (!this.mixer) return false
    const previous = this.elapsed
    this.elapsed = Math.min(duration, previous + dt)
    const t = this.elapsed
    const span = runningEnd - runningStart
    const u = T.MathUtils.clamp(t - runningStart, 0, span)
    // Integrate the speed ramps so the runner covers the route without sliding at either end.
    const travel = u < ramp ? u * u / (2 * ramp) : u > span - ramp
      ? span - ramp - (span - u) ** 2 / (2 * ramp) : u - ramp / 2
    const progress = T.MathUtils.clamp(travel / (span - ramp), 0, 1)
    const cruise = this.route.getLength() / (span - ramp)
    const speed = cruise * Math.min(1, u / ramp, (span - u) / ramp)
    this.pose(progress, speed, dt)
    const open = T.MathUtils.smoothstep(t, .14, 1.03) * (1 - T.MathUtils.smoothstep(-this.actor.position.z, 81.5, 84))
    this.level.setEscapeHatch(open)
    const step = Math.floor(travel * cruise / stepLength)
    if (step > this.lastStep && progress < 1) this.sound.grit(610, .085, .10)
    this.lastStep = step
    if (previous < .25 && t >= .25) this.sound.grit(430, .37, .16)
    return t >= duration
  }

  get frames() { return Math.floor(this.elapsed * 30) }

  finish() {
    this.elapsed = duration
    this.level.setEscapeHatch(0)
    this.actor.visible = false
  }

  reset() {
    this.visible = this.actor.visible = false
    this.elapsed = 0
    this.cameraAt(false)
  }
}
