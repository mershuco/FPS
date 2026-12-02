import * as T from 'three'
import { box, DRONE_HEIGHT, mat, type EnemyKind } from './world'
import { BOSS_HEALTH, type Weapon } from './state'

const sphere = new T.SphereGeometry(1, 8, 5)
const outline = new T.MeshBasicMaterial({
  color: 0xb8e1d7, side: T.BackSide, opacity: .33, transparent: true, depthWrite: false,
})
const reinforcedOutline = new T.MeshBasicMaterial({
  color: 0xffc785, side: T.BackSide, opacity: .48, transparent: true, depthWrite: false,
})
const specs = {
  guard: { hp: 60, height: 1.92, radius: .32, speed: 2.2 },
  runner: { hp: 40, height: .89, radius: .34, speed: 4.6 },
  turret: { hp: 90, height: 1.6, radius: .34, speed: 0 },
  drone: { hp: 66, height: .62, radius: .55, speed: 3.05 },
  sentinel: { hp: 152, height: 2.13, radius: .46, speed: 1.75 },
  boss: { hp: BOSS_HEALTH, height: 3.26, radius: .69, speed: 1.62 },
}
export type Attack = 'idle' | 'charge' | 'fire' | 'recover'
export type BossPattern = 'burst' | 'sweep' | 'stomp' | 'fan' | 'seekers' | 'zones' | 'crossfire' | 'cascade'

export class Robot {
  group = new T.Group()
  joints: T.Group[] = []
  core!: T.Mesh
  targets: T.Mesh[] = []
  private intactMaterials: T.Material[] = []
  private hitFlash = 0
  rotors: T.Group[] = []
  readonly spec
  hp: number
  attack: Attack = 'idle'
  next = 0
  pattern: BossPattern = 'burst'
  cycle = 0
  burst = 0
  yaw = Math.PI
  aim = Math.PI
  alerted = false
  readyAt = 0
  readonly variation: number
  entryX: number | null = null
  known = new T.Vector3()
  recoil = 0
  deadTime = 0
  stride = 0
  backpedaling = false
  overdrive = false
  readonly rifle: boolean
  constructor(public kind: EnemyKind, x: number, z: number, public zone: number, readonly reinforced = false) {
    const base = specs[kind]
    this.spec = reinforced ? { ...base, hp: Math.ceil(base.hp * 1.65), speed: base.speed * 1.14 } : base
    this.hp = this.spec.hp
    this.rifle = reinforced && kind === 'guard'
    this.group.position.set(x, kind === 'drone' ? DRONE_HEIGHT : 0, z)
    this.variation = Math.sin(x * 17.29 + z * 3.18)
    this.known.copy(this.group.position)
    if (kind === 'runner') this.runner()
    else if (kind === 'turret') this.turret()
    else if (kind === 'drone') this.drone()
    else {
      this.humanoid(kind === 'boss')
      if (kind === 'sentinel') this.armor()
    }
    this.group.rotation.y = this.yaw
  }
  attackDamage(base: number) { return this.reinforced ? Math.ceil(base * 1.45) : base }
  part(m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, weak = false, parent = this.group) {
    const piece = box(parent, m, x, y, z, w, h, d)
    piece.userData.weak = weak
    piece.userData.robot = this
    this.targets.push(piece)
    this.intactMaterials.push(m)
    if (Math.min(w, h, d) >= .09) {
      const shell = new T.Mesh(piece.geometry, this.reinforced ? reinforcedOutline : outline)
      const edge = this.kind === 'boss' ? .024 : .029
      shell.scale.set(1 + edge / w, 1 + edge / h, 1 + edge / d)
      piece.add(shell)
    }
    return piece
  }
  humanoid(boss: boolean) {
    const scale = boss ? 1.66 : 1
    this.group.scale.setScalar(scale)
    this.part(mat.dark, 0, 1.23, 0, .65, .66, .43)
    this.part(boss ? mat.steel : mat.trim, 0, 1.31, .22, .59, .38, .14)
    if (boss) this.part(mat.hazard, 0, 1.31, .299, .35, .115, .022)
    const head = this.part(mat.dark, 0, 1.78, .018, .38, .28, .34, true)
    this.core = this.part(mat.red, 0, 1.8, .198, .28, .079, .045, true)
    head.rotation.y = .025
    for (const side of [-1, 1]) {
      const leg = new T.Group(); leg.position.set(side * .19, .94, 0); this.group.add(leg); this.joints.push(leg)
      this.part(mat.dark, 0, -.36, 0, .25, .7, .27, false, leg)
      this.part(mat.steel, 0, -.38, .115, .19, .26, .08, false, leg)
      this.part(mat.trim, 0, -.81, .095, .29, .23, .48, false, leg)
      this.part(mat.yellow, side * .43, 1.47, 0, boss ? .36 : .26, .31, .43)
      this.part(mat.steel, side * .45, 1.18, .02, .24, .43, .28)
    }
    if (this.rifle) {
      this.part(mat.dark, .31, 1.30, .43, .15, .13, .55)
      this.part(mat.steel, .31, 1.36, .52, .13, .075, .43)
      this.part(mat.black, .31, 1.31, .79, .067, .067, .24)
      this.part(mat.black, .31, 1.20, .43, .09, .105, .105)
      this.part(mat.trim, .12, 1.25, .44, .36, .12, .14)
    } else {
      this.part(mat.black, .49, 1.27, .27, boss ? .32 : .18, boss ? .3 : .16, boss ? .68 : .53)
      this.part(mat.amber, .49, 1.27, boss ? .619 : .547, .08, .07, .04)
    }
    if (boss) {
      this.part(mat.hazard, -.44, 1.489, .228, .32, .14, .05)
      this.part(mat.hazard, .44, 1.489, .228, .32, .14, .05)
    }
  }
  runner() {
    this.part(mat.dark, 0, .52, 0, .62, .45, .73)
    this.part(mat.yellow, 0, .69, -.09, .6, .21, .53)
    this.part(mat.steel, 0, .56, .36, .39, .25, .17, true)
    this.core = this.part(mat.red, 0, .57, .46, .29, .08, .052, true)
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      const leg = new T.Group(); leg.position.set(side * .28, .47, front * .27); this.group.add(leg); this.joints.push(leg)
      this.part(mat.steel, side * .105, -.076, 0, .26, .13, .14, false, leg).rotation.z = side * -.42
      this.part(mat.dark, side * .21, -.28, .07, .12, .36, .15, false, leg).rotation.x = -.39
    }
  }
  drone() {
    this.part(mat.dark, 0, .24, 0, .65, .43, .71)
    this.part(mat.steel, 0, .43, -.07, .53, .21, .46)
    this.core = this.part(mat.red, 0, .29, .366, .25, .126, .048, true)
    for (const side of [-1, 1]) {
      this.part(mat.steel, side * .44, .25, -.045, .42, .13, .18)
      this.part(mat.yellow, side * .62, .23, -.045, .27, .20, .29)
      this.part(mat.cyan, side * .61, .099, -.045, .13, .045, .14)
      const rotor = new T.Group(); rotor.position.set(side * .64, .377, -.045)
      box(rotor, mat.trim, 0, 0, 0, .45, .024, .075)
      box(rotor, mat.trim, 0, 0, 0, .075, .024, .45)
      this.group.add(rotor); this.rotors.push(rotor)
    }
  }
  armor() {
    this.part(mat.steel, -.38, 1.29, .23, .36, .57, .29)
    this.part(mat.steel, .38, 1.29, .19, .31, .57, .23)
    this.part(mat.hazard, 0, 1.1, .27, .46, .17, .08)
    this.part(mat.yellow, 0, 1.94, .05, .45, .14, .31)
  }
  turret() {
    this.part(mat.trim, 0, .61, 0, .47, 1.23, .42)
    this.part(mat.steel, 0, 1.35, 0, .59, .44, .43)
    this.part(mat.dark, 0, 1.36, .33, .32, .21, .52)
    this.core = this.part(mat.red, 0, 1.51, .253, .23, .09, .06, true)
    this.part(mat.hazard, 0, .28, .22, .4, .22, .05)
  }
  flashHit(weak: boolean) {
    this.hitFlash = .11
    for (const piece of this.targets) piece.material = weak ? mat.cyan : mat.white
  }
  animate(dt: number, moving: boolean) {
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt)
      if (!this.hitFlash) {
        for (const [index, piece] of this.targets.entries()) piece.material = this.intactMaterials[index]
      }
    }
    if (this.hp <= 0) {
      this.deadTime += dt; this.group.rotation.z = Math.min(1.35, this.deadTime * 2.55)
      if (this.kind === 'drone') this.group.position.y = Math.max(-.13, this.group.position.y - dt * 4.8)
      else this.group.position.y = -Math.min(.55, this.deadTime * .75)
      if (this.deadTime > 3.5) this.group.visible = false
      return
    }
    this.stride += dt * (moving ? (this.kind === 'runner' ? 15 : this.backpedaling ? -10.5 : 9) : 0)
    this.recoil = Math.max(0, this.recoil - dt * 3)
    this.group.rotation.y = this.yaw
    this.group.rotation.x = this.kind === 'runner' && this.attack === 'charge' ? .18 : this.recoil * .12 - (this.backpedaling ? .075 : 0)
    this.group.rotation.z = this.recoil * .07
    for (let i = 0; i < this.joints.length; i++) {
      const joint = this.joints[i]
      const angle = moving ? Math.sin(this.stride + i * Math.PI) * .37 : 0
      joint.rotation.x += (angle - joint.rotation.x) * Math.min(1, dt * 14)
    }
    if (!this.hitFlash) this.core.material = this.attack === 'charge' ? mat.amber : this.overdrive ? mat.violet : this.reinforced ? mat.white : mat.red
    for (const rotor of this.rotors) rotor.rotation.y += dt * 31
  }
}

export function weaponModel(index: Weapon) {
  const model = new T.Group()
  const rifle = index === 0
  const end = rifle ? -.87 : -.56
  box(model, mat.dark, 0, -.053, -.28, .158, .15, rifle ? .62 : .42)
  box(model, mat.pale, 0, .027, -.32, .137, .105, rifle ? .66 : .43)
  box(model, mat.yellow, .077, -.012, -.284, .019, .055, rifle ? .35 : .19)
  box(model, mat.steel, 0, .092, -.31, .127, .026, .36)
  box(model, mat.dark, 0, -.027, end + .1, .079, .081, .22)
  box(model, mat.black, 0, -.027, end, .101, .103, .084)
  box(model, mat.black, 0, -.145, -.17, .083, .213, .128).rotation.x = -.22
  if (rifle) {
    box(model, mat.steel, 0, -.168, -.33, .088, .168, .12).rotation.x = .16
    box(model, mat.cyan, .082, .016, -.47, .007, .025, .12)
    for (const side of [-1, 1]) box(model, mat.steel, side * .054, .143, -.47, .024, .096, .042)
    box(model, mat.dark, 0, .194, -.47, .132, .022, .041)
  } else {
    for (const side of [-1, 1]) box(model, mat.dark, side * .04, .103, -.19, .02, .043, .032)
  }
  box(model, mat.cyan, 0, .104, end + .11, .021, .031, .03)
  const form = (material: T.Material, x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
    const mesh = new T.Mesh(sphere, material)
    mesh.position.set(x, y, z); mesh.scale.set(rx, ry, rz); model.add(mesh)
    return mesh
  }
  form(mat.fatigues, .095, -.224, .075, .084, .079, .20).rotation.y = .32
  form(mat.skin, .064, -.195, -.084, .053, .052, .084)
  form(mat.skin, .053, -.176, -.143, .048, .069, .065).rotation.x = -.26
  form(mat.skin, -.018, -.153, -.142, .024, .025, .059).rotation.y = -.35
  for (let finger = 0; finger < 4; finger++) {
    form(mat.skin, .014, -.128 - finger * .027, -.206 + finger * .008, .051 - finger * .003, .017, .021)
  }
  if (rifle) {
    form(mat.fatigues, -.133, -.175, -.333, .068, .071, .155).rotation.y = -.48
    form(mat.skin, -.081, -.115, -.45, .052, .046, .086).rotation.y = -.36
    for (let finger = 0; finger < 4; finger++) {
      form(mat.skin, -.014, -.113, -.511 + finger * .027, .063, .024, .018)
    }
  }
  const flash = new T.Mesh(sphere, mat.amber)
  flash.position.set(0, -.027, end - .07); flash.scale.set(.073, .073, .13); flash.visible = false
  model.add(flash)
  return { model, flash, muzzle: flash.position.clone() }
}

type Effect = { mesh: T.Mesh; age: number; total: number; vx: number; vy: number; vz: number; gravity: number; scale: number }
const effectGeometry = new T.BoxGeometry(1, 1, 1)
const tracerGeometry = new T.CylinderGeometry(1, 1, 1, 4)
export class Effects {
  sparks: Effect[] = []
  tracerIndex = 0
  tracers: { line: T.Mesh; time: number }[] = []
  constructor(scene: T.Scene) {
    for (let i = 0; i < 96; i++) {
      const mesh = new T.Mesh(effectGeometry, mat.amber); mesh.visible = false; scene.add(mesh)
      this.sparks.push({ mesh, age: 0, total: 0, vx: 0, vy: 0, vz: 0, gravity: 0, scale: 0 })
    }
    for (let i = 0; i < 16; i++) {
      const line = new T.Mesh(tracerGeometry, mat.amber); line.visible = false; scene.add(line)
      this.tracers.push({ line, time: 0 })
    }
  }
  spark(position: T.Vector3, count: number, color: T.Material, wide = false) {
    for (let i = 0; i < count; i++) {
      const fx = this.sparks.find(item => !item.mesh.visible)
      if (!fx) break
      fx.mesh.visible = true; fx.mesh.material = color
      fx.mesh.position.copy(position); fx.age = fx.total = .18 + Math.random() * (wide ? .62 : .28)
      fx.vx = (Math.random() - .5) * (wide ? 9 : 5); fx.vy = 1 + Math.random() * 4; fx.vz = (Math.random() - .5) * (wide ? 9 : 5)
      fx.scale = .025 + Math.random() * (wide ? .065 : .033); fx.gravity = 11
      fx.mesh.scale.setScalar(fx.scale)
    }
  }
  casing(position: T.Vector3, direction: T.Vector3) {
    const fx = this.sparks.find(item => !item.mesh.visible)
    if (!fx) return
    fx.mesh.visible = true; fx.mesh.material = mat.yellow; fx.mesh.position.copy(position)
    fx.age = fx.total = .84; fx.vx = direction.x * 2 + Math.random(); fx.vy = 2.1; fx.vz = direction.z * 2
    fx.gravity = 10; fx.scale = .038; fx.mesh.scale.set(fx.scale, fx.scale * 2, fx.scale)
  }
  trace(a: T.Vector3, b: T.Vector3, color: T.Material, width: number) {
    const fx = this.tracers[this.tracerIndex++ % this.tracers.length]
    const delta = b.clone().sub(a)
    fx.line.position.copy(a).lerp(b, .5)
    fx.line.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.clone().normalize())
    fx.line.scale.set(width, delta.length(), width)
    fx.line.material = color; fx.line.visible = true; fx.time = .045
  }
  step(dt: number) {
    for (const f of this.sparks) if (f.mesh.visible) {
      f.age -= dt
      if (f.age <= 0) { f.mesh.visible = false; continue }
      f.vy -= f.gravity * dt
      const p = f.mesh.position; p.x += f.vx * dt; p.y = Math.max(.018, p.y + f.vy * dt); p.z += f.vz * dt
      if (p.y < .02) { f.vy = Math.abs(f.vy) * .22; f.vx *= .8; f.vz *= .8 }
      f.mesh.rotation.x += dt * 7; f.mesh.rotation.z += dt * 5
    }
    for (const t of this.tracers) if (t.line.visible && (t.time -= dt) <= 0) t.line.visible = false
  }
  reset() {
    for (const { mesh } of this.sparks) mesh.visible = false
    for (const { line } of this.tracers) line.visible = false
  }
}
