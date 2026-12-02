import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { extractionVehicle } from './extraction-vehicle'
import type { Facility } from './world'
import type { Sound } from './sound'

const runDuration = 5.8
const holdOutside = 1.5
const ramp = .65
const stepLength = 1.14
const operatorUrl = new URL('./assets/field-operator.glb', import.meta.url).href

export class EscapeScene {
  readonly camera = new T.PerspectiveCamera(52, 1, .05, 67)
  private actor = new T.Group()
  private pickup = new T.Group()
  private guards: T.AnimationMixer[] = []
  private mixer?: T.AnimationMixer
  private idle?: T.AnimationAction
  private run?: T.AnimationAction
  private assetFailed = false
  private route!: T.CatmullRomCurve3
  private approach!: T.CatmullRomCurve3
  private approachDistance = 0
  private approachEnd = 0
  private arm?: { upper: T.Object3D; lower: T.Object3D; hand: T.Object3D; finger: T.Object3D }
  private armPose: { joint: T.Object3D; rotation: T.Quaternion }[] = []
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
    const carrier = extractionVehicle()
    carrier.position.set(.65, .03, -96)
    carrier.rotation.y = -.22
    this.pickup.add(carrier)
    scene.add(this.actor, this.pickup)
    level.light(0xffe1a8, 39, 15, 1, 4.3, -93.1)
    level.light(0xb5d6f1, 29, 14, 4, 4.7, -97.2)
    new GLTFLoader().load(operatorUrl, ({ scene: model, animations }) => {
      this.actor.add(model)
      const bone = (name: string) => model.getObjectByName(T.PropertyBinding.sanitizeNodeName(name))!
      this.arm = { upper: bone('UpperArm.L'), lower: bone('LowerArm.L'), hand: bone('Wrist.L'), finger: bone('Index4.L') }
      this.mixer = new T.AnimationMixer(model)
      this.idle = this.mixer.clipAction(T.AnimationClip.findByName(animations, 'Idle_Gun')!).play()
      this.run = this.mixer.clipAction(T.AnimationClip.findByName(animations, 'Run_Shoot')!).play()
      this.run.setEffectiveWeight(0)
      this.mixer.update(0)
      for (const [x, z, yaw, offset, width, height] of [
        [-1.65, -92.9, .49, .61, 1.06, 1.04],
        [1.62, -91.83, -.37, .17, .95, .96],
        [2.57, -94.3, .85, .97, 1.01, 1.02],
      ]) {
        const guard = clone(model)
        guard.position.set(x, .03, z); guard.rotation.y = yaw
        guard.scale.set(width, height, 1)
        this.pickup.add(guard)
        const shade = shadow.clone(); shade.position.set(x, .024, z); this.pickup.add(shade)
        const mixer = new T.AnimationMixer(guard)
        mixer.clipAction(this.idle.getClip()).play()
        mixer.update(offset)
        this.guards.push(mixer)
      }
    }, undefined, () => { this.assetFailed = true })
    this.reset()
  }

  private cameraAt(outside: boolean) {
    this.outside = outside
    if (outside) this.camera.position.set(5.35, 4.8, -86.25)
    else this.camera.position.set(-2.43, 2.7, -76.89)
  }

  start(position: T.Vector3) {
    this.elapsed = this.lastStep = 0
    this.restoreArm()
    this.mixer?.setTime(0)
    const start = position.clone().setY(0)
    const consoleZ = this.level.exit.z
    const stance = new T.Vector3(-.12, 0, consoleZ + .94)
    const approach = [start]
    if (start.z < consoleZ + .65) {
      const lane = start.x < 0 ? -1.16 : 1.16
      if (Math.abs(start.x) < 1.05) approach.push(new T.Vector3(lane, 0, start.z))
      approach.push(new T.Vector3(lane, 0, stance.z))
    }
    approach.push(stance)
    this.approach = new T.CatmullRomCurve3(approach)
    this.approachDistance = this.approach.getLength()
    this.approachEnd = Math.max(.42, this.approachDistance / 2.65)
    this.route = new T.CatmullRomCurve3([
      stance, new T.Vector3(1.08, 0, stance.z), new T.Vector3(1.08, 0, consoleZ - .92),
      new T.Vector3(0, 0, -79.91), new T.Vector3(0, 0, -82.5),
      new T.Vector3(-.57, 0, -87.49), new T.Vector3(-.45, 0, -90.45), new T.Vector3(-.28, 0, -91.56),
    ])
    this.cameraAt(false)
    this.pickup.visible = true
    this.visible = this.actor.visible = true
    this.pose(0, 0, 0, 0)
  }

  // The animation mixer should start each frame from the pose before the procedural reach.
  private restoreArm() {
    for (const { joint, rotation } of this.armPose) joint.quaternion.copy(rotation)
    this.armPose.length = 0
  }

  private aimJoint(joint: T.Object3D, child: T.Object3D, point: T.Vector3, weight: number) {
    const origin = joint.getWorldPosition(new T.Vector3())
    const from = child.getWorldPosition(new T.Vector3()).sub(origin).normalize()
    const toward = point.clone().sub(origin).normalize()
    const turn = new T.Quaternion().setFromUnitVectors(from, toward)
    const world = joint.getWorldQuaternion(new T.Quaternion())
    const local = joint.parent!.getWorldQuaternion(new T.Quaternion()).invert().multiply(turn.multiply(world))
    joint.quaternion.slerp(local, weight)
  }

  private reachButton(weight: number, depression: number) {
    if (!this.arm || !weight) return
    const { upper, lower, hand, finger } = this.arm
    this.armPose = [upper, lower, hand].map(joint => ({ joint, rotation: joint.quaternion.clone() }))
    const button = this.level.exitButtonTop.clone().add(new T.Vector3(0, -.037 * depression, .012))
    const handPosition = hand.getWorldPosition(new T.Vector3())
    const fingerLength = handPosition.distanceTo(finger.getWorldPosition(new T.Vector3()))
    const wrist = button.clone().addScaledVector(new T.Vector3(.08, .46, .88).normalize(), fingerLength)
    const shoulder = upper.getWorldPosition(new T.Vector3())
    const elbow = lower.getWorldPosition(new T.Vector3())
    const upperLength = shoulder.distanceTo(elbow)
    const lowerLength = elbow.distanceTo(handPosition)
    const direction = wrist.clone().sub(shoulder).normalize()
    const distance = T.MathUtils.clamp(shoulder.distanceTo(wrist), Math.abs(upperLength - lowerLength) + .001, upperLength + lowerLength - .001)
    // Solve the elbow position using the rig’s upper- and lower-arm lengths.
    const along = (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance)
    const bend = new T.Vector3(-.35, -1, 0)
    bend.addScaledVector(direction, -bend.dot(direction)).normalize()
    elbow.copy(shoulder).addScaledVector(direction, along)
      .addScaledVector(bend, Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)))
    this.aimJoint(upper, lower, elbow, weight)
    this.aimJoint(lower, hand, wrist, weight)
    this.aimJoint(hand, finger, button, weight)
  }

  private pose(time: number, progress: number, speed: number, dt: number, reach = 0, depression = 0) {
    const approaching = time < this.approachEnd
    const path = approaching ? this.approach : this.route
    const fraction = approaching ? T.MathUtils.smoothstep(time, 0, this.approachEnd) : progress
    path.getPointAt(fraction, this.actor.position)
    path.getTangentAt(fraction, this.tangent)
    const heading = Math.atan2(this.tangent.x, this.tangent.z)
    const delta = Math.atan2(Math.sin(heading - Math.PI), Math.cos(heading - Math.PI))
    const turn = approaching ? 1 - T.MathUtils.smoothstep(fraction, .72, 1) : T.MathUtils.smoothstep(progress, 0, .07)
    this.actor.rotation.y = Math.PI + delta * turn
    this.actor.position.y = .024
    if (!this.outside && this.actor.position.z <= -79.96) {
      this.cameraAt(true)
      this.sound.grit(930, .096, .085)
    }
    this.focus.copy(this.actor.position)
    this.focus.y = 1.1
    if (this.outside) {
      const reveal = T.MathUtils.smoothstep(-this.actor.position.z, 84, 90) * .45
      this.focus.x *= 1 - reveal
      this.focus.z = T.MathUtils.lerp(this.focus.z, -95.6, reveal)
    } else {
      this.focus.lerp(this.level.exitButtonTop, .33 * (1 - T.MathUtils.smoothstep(progress, .03, .14)))
    }
    this.camera.lookAt(this.focus)
    const approachTime = time / this.approachEnd
    const moving = approaching ? 6 * this.approachDistance / this.approachEnd * approachTime * (1 - approachTime) : speed
    const weight = T.MathUtils.smoothstep(moving, .05, 2.35)
    this.restoreArm()
    this.idle?.setEffectiveWeight(1 - weight)
    if (this.run) {
      this.run.setEffectiveWeight(weight)
      this.run.setEffectiveTimeScale(moving * this.run.getClip().duration / (2 * stepLength))
    }
    this.mixer?.update(dt)
    this.reachButton(reach, depression)
    if (this.outside) for (const guard of this.guards) guard.update(dt)
  }

  advance(dt: number) {
    if (this.assetFailed) return true
    if (!this.mixer) return false
    const previous = this.elapsed
    const contact = this.approachEnd + .64
    const runStart = contact + 1.02
    const duration = runStart + runDuration + holdOutside
    this.elapsed = Math.min(duration, previous + dt)
    const t = this.elapsed
    const reach = T.MathUtils.smoothstep(t, this.approachEnd + .08, contact - .09) *
      (1 - T.MathUtils.smoothstep(t, contact + .13, contact + .50))
    const depression = T.MathUtils.smoothstep(t, contact - .08, contact) *
      (1 - T.MathUtils.smoothstep(t, contact + .09, contact + .26))
    this.level.setExitControls(t >= contact, depression)
    if (previous < contact && t >= contact) {
      this.sound.grit(1820, .08, .15)
      this.sound.tone(480, 790, .23, .15, 'triangle')
    }
    if (previous < contact + .09 && t >= contact + .09) this.sound.grit(430, .43, .19)
    const u = T.MathUtils.clamp(t - runStart, 0, runDuration)
    // Integrate the speed ramps so the runner covers the route without sliding at either end.
    const travel = u < ramp ? u * u / (2 * ramp) : u > runDuration - ramp
      ? runDuration - ramp - (runDuration - u) ** 2 / (2 * ramp) : u - ramp / 2
    const progress = T.MathUtils.clamp(travel / (runDuration - ramp), 0, 1)
    const cruise = this.route.getLength() / (runDuration - ramp)
    const speed = cruise * Math.min(1, u / ramp, (runDuration - u) / ramp)
    this.pose(t, progress, speed, dt, reach, depression)
    const open = T.MathUtils.smoothstep(t, contact + .09, contact + .9) *
      (1 - T.MathUtils.smoothstep(-this.actor.position.z, 81.5, 84))
    this.level.setEscapeHatch(open)
    const distance = this.approachDistance * T.MathUtils.smoothstep(t, 0, this.approachEnd) + travel * cruise
    const step = Math.floor(distance / stepLength)
    if (step > this.lastStep && progress < 1) this.sound.grit(610, .085, .10)
    this.lastStep = step
    return t >= duration
  }

  get frames() { return Math.floor(this.elapsed * 30) }

  finish() {
    this.level.setExitControls(true)
    this.level.setEscapeHatch(0)
    this.pickup.visible = this.actor.visible = false
  }

  reset() {
    this.restoreArm()
    this.pickup.visible = this.visible = this.actor.visible = false
    this.elapsed = 0
    this.cameraAt(false)
  }
}
