import * as T from 'three'
import { box, mat, type Facility } from './world'
import type { Sound } from './sound'

const duration = 6.15
const walkingStart = .62
const walkingEnd = 5.35
const stepLength = .82
const bodyGeometry = new T.SphereGeometry(.5, 10, 7)

export class EscapeScene {
  readonly camera = new T.PerspectiveCamera(62, 1, .05, 67)
  private actor = new T.Group()
  private hips: T.Group[] = []
  private knees: T.Group[] = []
  private shoulders: T.Group[] = []
  private route = new T.CurvePath<T.Vector3>()
  private point = new T.Vector3()
  private ahead = new T.Vector3()
  private elapsed = 0
  private lastStep = 0
  visible = false
  outside = false

  constructor(scene: T.Scene, private level: Facility, private sound: Sound) {
    this.buildActor()
    scene.add(this.actor)
    this.reset()
  }

  private oval(parent: T.Object3D, material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new T.Mesh(bodyGeometry, material)
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d); parent.add(mesh)
    return mesh
  }

  private buildActor() {
    const person = this.actor
    this.oval(person, mat.fatigues, 0, 1.26, 0, .53, .61, .36)
    this.oval(person, mat.vest, 0, 1.336, .099, .45, .36, .24)
    this.oval(person, mat.fatigues, 0, 1.02, .012, .47, .24, .31)
    box(person, mat.black, 0, 1.049, .119, .44, .072, .11)
    this.oval(person, mat.skin, 0, 1.549, .001, .144, .18, .131)
    this.oval(person, mat.skin, 0, 1.678, .016, .293, .347, .307)
    this.oval(person, mat.skin, 0, 1.665, .164, .076, .098, .057)
    this.oval(person, mat.black, 0, 1.795, -.023, .319, .18, .353)
    box(person, mat.fatigues, 0, 1.761, .121, .286, .051, .202)
    for (const side of [-1, 1]) {
      this.oval(person, mat.skin, side * .143, 1.671, -.013, .04, .08, .046)
      box(person, mat.trim, side * .058, 1.707, .141, .036, .018, .015)
    }
    this.oval(person, mat.vest, 0, 1.287, -.207, .402, .46, .263)
    box(person, mat.trim, 0, 1.14, -.307, .285, .072, .115)
    for (const side of [-1, 1]) {
      box(person, mat.dark, side * .129, 1.388, .174, .047, .286, .028)
      const hip = new T.Group(); hip.position.set(side * .127, .94, 0); person.add(hip)
      this.oval(hip, mat.fatigues, 0, -.202, 0, .243, .5, .25)
      const knee = new T.Group(); knee.position.y = -.42; hip.add(knee)
      this.oval(knee, mat.fatigues, 0, -.169, .02, .194, .435, .22)
      this.oval(knee, mat.black, 0, -.435, .082, .224, .151, .328)
      this.hips.push(hip); this.knees.push(knee)

      const shoulder = new T.Group(); shoulder.position.set(side * .265, 1.451, 0); person.add(shoulder)
      this.oval(shoulder, mat.fatigues, side * .024, -.139, 0, .174, .351, .185)
      box(shoulder, mat.vest, side * .092, -.1, .011, .034, .087, .119)
      const forearm = new T.Group(); forearm.position.set(side * .026, -.28, 0); forearm.rotation.x = -.65
      this.oval(forearm, mat.fatigues, 0, -.089, .008, .139, .249, .158)
      this.oval(forearm, mat.skin, 0, -.224, .021, .109, .151, .117)
      shoulder.add(forearm); this.shoulders.push(shoulder)
    }
  }

  private cameraAt(outside: boolean) {
    this.outside = outside
    if (outside) {
      this.camera.position.set(5.72, 4.82, -81.39)
      this.camera.lookAt(-2.2, 1.53, -89.79)
    } else {
      this.camera.position.set(2.35, 3.79, -74.13)
      this.camera.lookAt(-.30, 1.12, -78.08)
    }
  }

  start(position: T.Vector3) {
    this.elapsed = this.lastStep = 0
    this.route = new T.CurvePath()
    const start = position.clone().setY(0)
    const lane = start.x > 0 ? 1.02 : -1.02
    const points = [
      start, new T.Vector3(lane, 0, start.z), new T.Vector3(lane, 0, Math.min(start.z, -78.94)),
      new T.Vector3(0, 0, -79.78), new T.Vector3(0, 0, -82.5),
      new T.Vector3(-.57, 0, -87.49), new T.Vector3(-2.64, 0, -92.7),
    ]
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1].distanceToSquared(points[i]) > .0001) {
        this.route.add(new T.LineCurve3(points[i - 1], points[i]))
      }
    }
    this.cameraAt(false)
    this.visible = this.actor.visible = true
    this.pose(0, 0)
    this.sound.tone(815, 580, .19, .11, 'triangle')
    this.sound.grit(940, .11, .1)
  }

  private pose(progress: number, distance: number) {
    this.route.getPoint(progress, this.point)
    this.route.getPoint(Math.min(1, progress + .04), this.ahead)
    const travel = distance / stepLength
    const sway = progress > 0 && progress < 1 ? 1 : 0
    this.actor.position.copy(this.point)
    if (!this.outside && this.point.z <= -81.83) {
      this.cameraAt(true)
      this.sound.grit(930, .096, .085)
    }
    this.actor.position.y = .017 + Math.abs(Math.sin(travel * Math.PI)) * .056 * sway
    if (progress < 1) this.actor.rotation.y = Math.atan2(this.ahead.x - this.point.x, this.ahead.z - this.point.z)
    this.actor.rotation.x = .09 * sway
    this.actor.rotation.z = Math.sin(travel * Math.PI) * .046 * sway
    for (let i = 0; i < this.hips.length; i++) {
      const swing = Math.sin(travel * Math.PI + i * Math.PI)
      this.hips[i].rotation.x = swing * .68 * sway
      this.knees[i].rotation.x = Math.max(0, swing) * .91 * sway
      this.shoulders[i].rotation.x = -swing * .51 * sway + .09
    }
  }

  advance(dt: number) {
    const previous = this.elapsed
    this.elapsed = Math.min(duration, previous + dt)
    const t = this.elapsed
    const open = T.MathUtils.smoothstep(t, .14, 1.03) * (1 - T.MathUtils.smoothstep(t, 3.49, 4.32))
    this.level.setEscapeHatch(open)
    const progress = T.MathUtils.smootherstep(t, walkingStart, walkingEnd)
    const distance = progress * this.route.getLength()
    this.pose(progress, distance)
    const step = Math.floor(distance / stepLength)
    if (step > this.lastStep && progress < 1) this.sound.grit(610, .085, .10)
    this.lastStep = step
    if (previous < .25 && t >= .25) this.sound.grit(430, .37, .16)
    if (previous < 4.17 && t >= 4.17) this.sound.grit(340, .23, .20)
    return t >= duration
  }

  get frames() { return Math.floor(this.elapsed * 30) }

  finish() {
    this.elapsed = duration
    this.cameraAt(true)
    this.level.setEscapeHatch(0)
    this.actor.visible = false
  }

  reset() {
    this.visible = this.actor.visible = false
    this.elapsed = 0
    this.cameraAt(false)
  }
}
