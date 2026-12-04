import * as T from 'three'
import { Robot, Effects, type BossPattern } from './actors'
import { reloadCues, WeaponView } from './weapons-view'
import { applyDamage, bossCoverStage, BOSS_HEAD_MULTIPLIER, HEALTH_DROP_CHANCE, MAX_SHIELD, reload, roundHealth, Run, weapons, type Settings, type Weapon } from './state'
import { bossBays, DRONE_HEIGHT, Facility, mat, spawns, zones, type EnemyKind, type Solid } from './world'
import { Sound } from './sound'
import { EnemyBolts, GroundWarnings, Rocket, Shockwave, boltSpeed, type BoltKind } from './projectiles'
import { FloorGuide } from './floor-guide'
import { RobotNavigation } from './navigation'
import { EscapeScene } from './escape-scene'

const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const EYE = 1.66
const CROUCH = 1.06
const rocketRadius = 2.7
const entryDepth = .62
const sealedDoorClearance = .51
const waveInterval = 1.35
const missileRadius = 1.85
const missileInterval = .62
const missileThresholds = [.8, .15] as const
const bossAttacks = {
  burst: { charge: .67, shots: 5, interval: .13 },
  sweep: { charge: .89, shots: 11, interval: .095 },
  stomp: { charge: .85, shots: 0, interval: 0 },
  fan: { charge: .85, shots: 3, interval: .32 },
  seekers: { charge: .9, shots: 4, interval: .25 },
  zones: { charge: 1.16, shots: 0, interval: 0 },
  crossfire: { charge: .82, shots: 2, interval: .28 },
  cascade: { charge: .85, shots: 3, interval: .39 },
} satisfies Record<BossPattern, { charge: number; shots: number; interval: number }>
const phaseOne: BossPattern[] = ['burst', 'sweep', 'fan']
const phaseTwo: BossPattern[] = ['crossfire', 'cascade', 'seekers', 'zones', 'sweep', 'fan', 'burst']
type Input = { x: number; z: number; sprint: boolean; crouch: boolean; aim: boolean; fire: boolean; click: boolean }
type Target = { label: string; use: () => void }
type Reinforcement = { kind: EnemyKind; x: number; z: number; entryX: number; readyAt: number }
export class Game {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(76, 1, .035, 68)
  viewScene = new T.Scene()
  viewCamera = new T.PerspectiveCamera(61, 1, .028, 5)
  renderer: T.WebGLRenderer
  level = new Facility()
  effects: Effects
  guide = new FloorGuide(this.level)
  navigation = new RobotNavigation(this.level)
  bolts = new EnemyBolts(this.scene)
  warnings = new GroundWarnings(this.scene)
  waves = Array.from({ length: 3 }, () => new Shockwave(this.scene))
  groundMissile = new Rocket(this.scene, 21)
  private missileStage = 0
  private missileVolley: { remaining: number; launchAt: number } | null = null
  crossTarget = new T.Vector3()
  rocket = new Rocket(this.scene)
  rocketCharge: { point: T.Vector3; launchAt: number } | null = null
  rocketUsed = new Set<number>()
  sound = new Sound()
  escape = new EscapeScene(this.scene, this.level, this.sound)
  run = new Run()
  bots: Robot[] = []
  boss!: Robot
  gear = [new WeaponView(0), new WeaponView(1)]
  equipped: Weapon = 0
  position = new T.Vector3(0, 0, 0)
  velocity = new T.Vector3()
  yaw = 0
  pitch = 0
  eye = EYE
  kick = 0
  horizontalKick = 0
  private weaponKick = 0
  reloadTime = 0
  reloadTotal = 0
  private reloadEmpty = false
  equipTime = 0
  cooldown = 0
  dry = 0
  muzzleTime = 0
  flash = 0
  damageSide = 0
  damageBearing = 0
  healthHit = false
  hitTime = 0
  hitWeak = false
  aimMix = 0
  bobClock = 0
  footstep = 0
  damagedAt = -10
  prompt: Target | null = null
  panelUnlocked = false
  relayOnline = false
  bossPhase: 1 | 2 = 1
  phaseUntil = 0
  waveReinforcements: Robot[] = []
  waveVolley: { launched: number; next: number } | null = null
  waveSpent = false
  pendingReinforcements: Reinforcement[] = []
  flashlight = new T.SpotLight(0xe3ffee, 19, 18, .31, .42, 1.3)
  raycaster = new T.Raycaster()
  zone = 0
  speed = 0
  lastTimer = 300
  constructor(public host: HTMLElement, public settings: Settings) {
    this.renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = T.SRGBColorSpace
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.16
    this.renderer.autoClear = false
    this.renderer.domElement.setAttribute('aria-label', 'AI 군사기지 3D 화면')
    this.host.appendChild(this.renderer.domElement)
    this.scene.background = new T.Color(0x152923)
    this.scene.fog = new T.FogExp2(0x18362f, .033)
    this.scene.add(new T.HemisphereLight(0xb7e3d3, 0x43524a, 1.30))
    this.scene.add(this.level.group, this.flashlight, this.flashlight.target)
    this.flashlight.intensity = 0
    this.viewScene.add(new T.HemisphereLight(0xe0f7e6, 0x4e6563, 2.45), ...this.gear.map(g => g.model))
    const key = new T.DirectionalLight(0xd2fff1, 2); key.position.set(-1, 3, -2); this.viewScene.add(key)
    this.effects = new Effects(this.scene)
    this.reset()
    this.resize()
  }
  resize() {
    const width = this.host.clientWidth, height = this.host.clientHeight
    const limit = this.settings.quality === 0 ? 990 : this.settings.quality === 2 ? 1900 : 1430
    const scale = Math.min(this.settings.resolution * Math.min(devicePixelRatio, 1.25), limit / Math.max(1, width))
    this.renderer.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), false)
    this.camera.aspect = this.viewCamera.aspect = this.escape.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix(); this.viewCamera.updateProjectionMatrix(); this.escape.camera.updateProjectionMatrix()
  }
  reset() {
    this.level.reset()
    for (const robot of this.bots) robot.group.removeFromParent()
    this.bots = []; for (const spawn of spawns) {
      const bot = this.spawn(...spawn)
      if (bot.kind === 'drone') bot.group.position.y = 1.74
    }
    this.boss = this.bots.find(b => b.kind === 'boss')!
    this.effects.reset(); this.bolts.reset(); this.warnings.reset(); this.guide.update(this.position, null)
    for (const wave of this.waves) wave.reset()
    this.groundMissile.reset(); this.missileVolley = null; this.missileStage = 0
    this.escape.reset()
    this.run = new Run()
    this.position.set(0, 0, .15); this.velocity.set(0, 0, 0)
    this.yaw = this.pitch = this.kick = this.horizontalKick = this.weaponKick = 0
    this.eye = EYE; this.equipped = 0; this.aimMix = 0
    this.cooldown = this.dry = this.reloadTime = this.equipTime = this.muzzleTime = this.hitTime = this.flash = 0
    this.reloadEmpty = false
    this.bobClock = this.footstep = this.zone = this.speed = 0
    this.damagedAt = -10; this.prompt = null; this.panelUnlocked = this.relayOnline = false
    this.bossPhase = 1; this.phaseUntil = 0; this.rocket.reset(); this.rocketCharge = null; this.rocketUsed.clear()
    this.waveReinforcements.length = this.pendingReinforcements.length = 0
    this.waveVolley = null; this.waveSpent = this.healthHit = false
    this.flashlight.intensity = 0; this.lastTimer = 300
    this.updateCamera()
    this.updateGear(1, false, false)
    this.scene.updateMatrixWorld(true)
  }
  spawn(kind: EnemyKind, x: number, z: number, zone: number, reinforced = false) {
    const robot = new Robot(kind, x, z, zone, reinforced)
    robot.group.visible = zone === 0 || this.level.doors[zone - 1].locked
    this.bots.push(robot); this.scene.add(robot.group)
    robot.group.updateMatrixWorld(true)
    return robot
  }
  look(dx: number, dy: number) {
    const sensitivity = this.settings.sens * (1 - this.aimMix * (1 - this.settings.adsSens)) * .00195
    this.yaw = T.MathUtils.euclideanModulo(this.yaw - dx * sensitivity + Math.PI, 2 * Math.PI) - Math.PI
    this.pitch = T.MathUtils.clamp(this.pitch - dy * sensitivity * (this.settings.invert ? -1 : 1), -1.52, 1.52)
  }
  updateCamera() {
    const y = this.eye + Math.sin(this.bobClock * 2) * Math.min(this.speed / 4, 1) * .025 * this.settings.bob
    this.camera.position.copy(this.position); this.camera.position.y += y
    this.camera.rotation.set(T.MathUtils.clamp(this.pitch + this.kick, -1.55, 1.55), this.yaw + this.horizontalKick, 0, 'YXZ')
    const fov = this.settings.fov - this.aimMix * (this.equipped === 0 ? 16 : 12)
    if (Math.abs(fov - this.camera.fov) > .02) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    this.camera.updateMatrixWorld(true)
    this.flashlight.position.copy(this.camera.position)
    this.flashlight.target.position.copy(this.camera.position).add(this.camera.getWorldDirection(new T.Vector3()).multiplyScalar(12))
  }
  move(dt: number, input: Input) {
    const crouching = input.crouch || this.level.blocked(this.position.x, this.position.z, this.position.y, 1.78, .31)
    const targetEye = crouching ? CROUCH : EYE
    this.eye = T.MathUtils.damp(this.eye, targetEye, 15, dt)
    const norm = Math.max(1, Math.hypot(input.x, input.z))
    const speed = crouching ? 2.25 : input.sprint && !input.aim ? 6.05 : input.aim ? 3.05 : 4.15
    const ix = input.x / norm * speed, iz = input.z / norm * speed
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw)
    this.velocity.x = T.MathUtils.damp(this.velocity.x, ix * c + iz * s, 14, dt)
    this.velocity.z = T.MathUtils.damp(this.velocity.z, iz * c - ix * s, 14, dt)
    const p = this.position, x = p.x + this.velocity.x * dt
    const door = this.level.doors[this.zone - 1]
    const nextZ = p.z + this.velocity.z * dt
    const z = door?.locked && p.z < door.z ? Math.min(nextZ, door.z - sealedDoorClearance) : nextZ
    const free = (nextX: number, nextZ: number) =>
      !this.level.blocked(nextX, nextZ, p.y, targetEye + .12, .31) &&
      !this.bots.some(bot => bot.group.visible && bot.hp > 0 && p.y < bot.group.position.y + bot.spec.height - .12 &&
        p.y + targetEye + .12 > bot.group.position.y &&
        Math.hypot(nextX - bot.group.position.x, nextZ - bot.group.position.z) < bot.spec.radius + .31)
    if (free(x, p.z)) p.x = x
    if (free(p.x, z)) p.z = z
    if (p.y > 0 || this.velocity.y > 0) {
      this.velocity.y -= 12.6 * dt
      const y = Math.max(0, p.y + this.velocity.y * dt)
      if (this.level.blocked(p.x, p.z, y, targetEye + .12, .31)) this.velocity.y = Math.min(-.02, this.velocity.y)
      else p.y = y
      if (p.y <= 0) this.velocity.y = 0
    }
    this.speed = Math.hypot(this.velocity.x, this.velocity.z)
    if (this.speed > .4 && p.y < .07 && (input.x || input.z)) {
      this.bobClock += dt * (2.8 + this.speed * .84)
      if ((this.footstep -= dt) < 0) { this.footstep = 1.56 / this.speed; this.sound.grit(490, .08, crouching ? .045 : .11) }
    } else this.bobClock = T.MathUtils.damp(this.bobClock, Math.round(this.bobClock / Math.PI) * Math.PI, 10, dt)
    this.zone = Math.max(0, zones.findIndex(room => p.z > room.far && p.z <= room.near))
    this.enterRoom(this.zone)
  }
  jump(crouch: boolean) {
    if (this.position.y > .02 || crouch) return
    this.velocity.y = 4.35
    this.sound.grit(730, .09, .08)
  }
  toggleLight() {
    this.flashlight.intensity = this.flashlight.intensity > 0 ? 0 : 28
    this.sound.tone(790, 450, .08, .12, 'triangle')
  }
  equip(weapon: Weapon) {
    if (weapon === this.equipped || this.equipTime > 0) return
    this.reloadTime = 0; this.reloadEmpty = false; this.equipTime = weapons[weapon].swap; this.equipped = weapon
    this.muzzleTime = 0; this.cooldown = Math.max(this.cooldown, .035)
    this.sound.grit(1000, .17, .16, 'bandpass')
  }
  startReload() {
    const ammo = this.run.ammo[this.equipped], w = weapons[this.equipped]
    if (this.reloadTime > 0 || this.equipTime > 0 || ammo.mag >= w.capacity) return
    this.reloadEmpty = ammo.mag === 0
    this.reloadTime = this.reloadTotal = this.reloadEmpty ? w.emptyReload : w.reload
    this.sound.grit(1240, .10, .12, 'bandpass')
  }
  fire() {
    if (this.reloadTime || this.equipTime || this.cooldown > 0) return
    const ammo = this.run.ammo[this.equipped], w = weapons[this.equipped], rifle = this.equipped === 0
    if (!ammo.mag) {
      if (this.dry <= 0) { this.sound.tone(380, 139, .04, .16, 'triangle'); this.dry = .24 }
      if (this.settings.autoReload) this.startReload()
      return
    }
    ammo.mag--; this.run.stats.shots++; this.cooldown += w.interval
    for (const bot of this.bots) this.alert(bot)
    if (this.cooldown < .025) this.cooldown = w.interval
    this.muzzleTime = .045
    const origin = this.camera.position.clone()
    const direction = this.camera.getWorldDirection(new T.Vector3())
    const side = new T.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const up = new T.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion)
    const spread = (.0018 + this.speed * .0011) * (1 - .87 * this.aimMix) + Math.max(0, this.kick - .032) * .16
    direction.addScaledVector(side, (Math.random() - .5) * spread).addScaledVector(up, (Math.random() - .5) * spread).normalize()
    const aim = new T.Ray(origin, direction)
    const block = this.level.ray(aim, 52)
    this.raycaster.set(origin, direction)
    this.raycaster.far = block
    const targets = this.bots.filter(b => b.group.visible && b.hp > 0).flatMap(b => b.targets)
    const hit = this.raycaster.intersectObjects(targets, false)[0]
    const destination = hit?.point.clone() ?? aim.at(block, new T.Vector3())
    const clearance = Math.min(.62, origin.distanceTo(destination) * .65)
    const muzzle = origin.clone().addScaledVector(direction, clearance)
      .addScaledVector(side, .16 * (1 - this.aimMix)).addScaledVector(up, -.19 * (1 - this.aimMix * .4))
    const muzzleClearance = muzzle.clone().sub(origin)
    const muzzleDistance = muzzleClearance.length()
    const barrelRay = new T.Ray(origin, muzzleClearance.normalize())
    const obstruction = this.level.ray(barrelRay, muzzleDistance)
    if (obstruction < muzzleDistance - .001) {
      const point = barrelRay.at(obstruction, new T.Vector3())
      this.effects.spark(point, 5, mat.amber)
    } else {
      const muzzleAim = new T.Ray(muzzle, destination.clone().sub(muzzle).normalize())
      const destinationDistance = muzzle.distanceTo(destination)
      const distance = this.level.ray(muzzleAim, destinationDistance)
      if (hit && distance >= destinationDistance - .001) {
        const bot = hit.object.userData.robot as Robot
        const weak = Boolean(hit.object.userData.weak)
        const multiplier = weak ? (bot.kind === 'boss' ? BOSS_HEAD_MULTIPLIER : bot.kind === 'turret' ? 1.5 : 2) : (bot.kind === 'sentinel' ? .72 : 1)
        this.hitRobot(bot, w.damage * multiplier, hit.point, weak)
        destination.copy(hit.point)
      } else {
        muzzleAim.at(distance, destination)
        if (distance < 50) this.effects.spark(destination, 4, mat.amber)
      }
      if (this.settings.flash > .14) this.effects.trace(muzzle, destination, mat.amber, .012 * this.settings.flash)
      if (this.settings.quality > 0) this.effects.casing(origin.clone().addScaledVector(direction, .38).addScaledVector(side, .23).addScaledVector(up, -.23), side)
    }
    const recoil = rifle ? .027 : .041
    this.weaponKick = Math.min(.081, this.weaponKick + (rifle ? .035 : .049) * (1 - .35 * this.aimMix))
    this.kick = Math.min(.074, this.kick + recoil * (1 - .42 * this.aimMix) * (.45 + .55 * this.settings.shake))
    this.horizontalKick += (Math.random() - .5) * recoil * .49 * this.settings.shake
    this.sound.shot(!rifle)
  }
  hitRobot(bot: Robot, damage: number, point: T.Vector3, weak: boolean) {
    if (bot.hp <= 0) return
    bot.hp = roundHealth(bot.hp - damage); bot.recoil = 1; this.run.stats.hits++
    bot.flashHit(weak)
    this.hitTime = .18; this.hitWeak = weak
    this.effects.spark(point, weak ? 12 : 7, weak ? mat.cyan : mat.amber)
    this.sound.tone(weak ? 1140 : 540, weak ? 750 : 255, .1, weak ? .22 : .11, 'triangle')
    if (weak) this.run.stats.weak++
    if (bot.hp <= 0) {
      this.run.stats.kills++
      bot.attack = 'idle'; bot.burst = 0
      this.effects.spark(point, bot.kind === 'boss' ? 34 : 15, mat.amber, true)
      this.sound.grit(620, .34, .22)
      if (Math.random() < HEALTH_DROP_CHANCE) this.level.dropHealth(bot.group.position.x, bot.group.position.z)
      if (bot.kind === 'boss') {
        for (const wave of this.waves) wave.reset()
        this.warnings.reset(); this.groundMissile.reset(); this.missileVolley = null; this.level.setEmitters(false)
        this.rocket.reset(); this.rocketCharge = null; this.pendingReinforcements.length = 0; this.waveVolley = null
        this.openDoor(4)
      }
    } else if (bot.kind === 'boss' && bot.hp <= bot.spec.hp * .5 && this.bossPhase === 1) {
      this.startPhaseTwo()
    }
  }
  startPhaseTwo() {
    this.bossPhase = 2
    this.phaseUntil = this.run.stats.time + .9
    this.boss.overdrive = true
    this.boss.cycle = 0
    if (!this.missileVolley) {
      this.boss.attack = 'idle'; this.boss.next = this.phaseUntil
      if (!this.rocketCharge && !this.rocket.active) this.warnings.reset()
    }
    for (const shutter of this.level.sideShutters) shutter.opened = true
    this.queueReinforcements()
    this.sound.grit(440, .46, .28)
    this.sound.tone(110, 400, .77, .24, 'triangle')
    this.effects.spark(this.boss.group.position.clone().setY(1.4), 25, mat.violet, true)
  }
  queueReinforcements() {
    const readyAt = this.run.stats.time + 1.03
    for (const { side, x, z } of bossBays) {
      this.pendingReinforcements.push(
        { kind: 'runner', x: x + side * 1.44, z: z + 1.04, entryX: x - side * 2.05, readyAt },
        { kind: 'guard', x: x + side * 1.92, z, entryX: x - side * 2.05, readyAt: readyAt + .42 },
        { kind: side < 0 ? 'drone' : 'sentinel', x: x + side * 2.4, z: z - 1.02, entryX: x - side * 2.05, readyAt: readyAt + .84 },
      )
    }
    this.releaseReinforcements()
  }
  releaseReinforcements() {
    this.pendingReinforcements = this.pendingReinforcements.filter(({ kind, x, z, entryX, readyAt }) => {
      // Leave the spawn point available when an earlier wave is still stepping out.
      const occupied = this.bots.some(bot => bot.hp > 0 &&
        Math.hypot(x - bot.group.position.x, z - bot.group.position.z) < bot.spec.radius + .55)
      if (occupied || Math.hypot(x - this.position.x, z - this.position.z) < .85) return true
      const bot = this.spawn(kind, x, z, 4, true)
      this.waveReinforcements.push(bot)
      if (kind === 'drone') {
        bot.group.position.y = 2.2
        bot.group.updateMatrixWorld(true)
      }
      bot.entryX = entryX
      bot.readyAt = Math.max(readyAt, this.run.stats.time + .2)
      this.alert(bot)
      return false
    })
  }
  alert(bot: Robot) {
    if (!bot.group.visible || bot.hp <= 0) return
    bot.known.copy(this.position)
    if (bot.alerted) return
    bot.alerted = true
    bot.next = Math.max(bot.readyAt, this.run.stats.time) + .52 + (bot.variation + 1) * .26
  }
  openDoor(index: number) {
    const door = this.level.doors[index]
    if (door.opened || door.locked) return
    door.opened = true
    this.sound.grit(485, .36, .19); this.sound.tone(115, 45, .4, .13, 'triangle')
  }
  enterRoom(zone: number) {
    const door = this.level.doors[zone - 1]
    if (!door?.opened || this.position.z > door.z - entryDepth) return
    door.locked = true
    door.opened = false
    this.sound.grit(355, .46, .24); this.sound.tone(99, 46, .45, .20, 'triangle')
    for (const bot of this.bots) {
      if (bot.hp <= 0 || bot.zone !== zone) continue
      bot.group.visible = true
      const p = bot.group.position
      bot.readyAt = this.run.stats.time + .23 + (bot.variation + 1) * .51
      bot.next = Math.max(bot.next, bot.readyAt + .48)
      if (bot.kind === 'boss' || Math.hypot(p.x - this.position.x, p.z - this.position.z) <= 12) this.alert(bot)
    }
  }
  living(zone: number) { return this.bots.filter(bot => bot.zone === zone && bot.hp > 0 && bot.kind !== 'boss').length }
  getTarget(): Target | null {
    const p = this.camera.position
    const heading = this.camera.getWorldDirection(new T.Vector3())
    const near = (goal: T.Vector3, radius: number, dot: number) =>
      goal.distanceTo(p) < radius && goal.clone().sub(p).normalize().dot(heading) > dot
    if (this.zone === 2 && !this.living(2)) {
      if (!this.relayOnline && near(this.level.relay, 2.55, .49)) return {
        label: 'AI 명령망 차단',
        use: () => {
          this.relayOnline = true
          this.level.relayLamp.material = mat.cyan; this.level.panelLamp.material = mat.amber
          this.sound.tone(430, 830, .2, .16, 'triangle')
        },
      }
      if (this.relayOnline && !this.panelUnlocked && near(this.level.panel, 2.65, .52)) return {
        label: '지휘동 봉쇄 해제',
        use: () => {
          this.panelUnlocked = true; this.level.panelLamp.material = mat.cyan
          this.openDoor(2)
        },
      }
    }
    if (this.zone === 5 && this.boss.hp <= 0 && near(this.level.exit, 2.8, .51)) return {
      label: '탈출 장치 작동',
      use: () => { this.run.finish('escaped') },
    }
    for (const index of [0, 1, 3]) {
      const door = this.level.doors[index]
      if (door.opened || door.locked || !near(new T.Vector3(0, 1.6, door.z), 3.35, .48)) continue
      const remaining = index === 0 ? 0 : this.living(index)
      if (remaining) return { label: `보안 잠금 · 적 ${remaining}기 남음`, use: () => this.sound.tone(310, 190, .12, .13, 'square') }
      return { label: door.name, use: () => this.openDoor(index) }
    }
    return null
  }
  interact() {
    this.getTarget()?.use()
  }
  collect() {
    if (this.run.hp >= 100) return
    const index = this.level.pickups.findIndex(item => this.position.distanceToSquared(item.position) <= 1.18)
    if (index < 0) return
    const [item] = this.level.pickups.splice(index, 1)
    item.removeFromParent()
    const recovered = Math.min(30, 100 - this.run.hp)
    this.run.hp += recovered
    this.sound.tone(460, 860, .17, .13, 'triangle')
  }
  canSee(a: T.Vector3, b: T.Vector3) {
    const d = b.clone().sub(a), max = d.length()
    return this.level.ray(new T.Ray(a, d.normalize()), max) >= max - .02
  }
  hurt(damage: number, source: T.Vector3) {
    if (!this.run.active) return
    const lost = applyDamage(this.run, damage)
    this.run.stats.damage += lost
    this.healthHit = lost > 0
    this.damagedAt = this.run.stats.time; this.flash = 1
    const dx = source.x - this.position.x, dz = source.z - this.position.z
    this.damageBearing = Math.hypot(dx, dz) > .04 ? Math.atan2(dx, -dz) : -this.yaw
    const enemy = source.clone().sub(this.camera.position).normalize()
    this.damageSide = enemy.dot(new T.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion))
    this.kick = Math.min(.095, this.kick + .006 * this.settings.shake)
    this.sound.tone(154, 53, .23, .20, 'triangle')
    if (this.run.hp <= 0) this.run.finish('dead')
  }
  robotMove(bot: Robot, dx: number, dz: number, speed: number, dt: number, keepDistance = false) {
    const pos = bot.group.position
    if (Math.hypot(dx, dz) < .015) return false
    const { radius, height } = bot.spec
    const desired = Math.atan2(dx, dz), side = bot.variation < 0 ? -1 : 1
    const zone = zones[bot.zone]
    const spacing = keepDistance ? Math.hypot(pos.x - this.position.x, pos.z - this.position.z) : 0
    for (const offset of [0, .48 * side, -.48 * side, .96 * side, -.96 * side, 1.51 * side, -1.51 * side]) {
      const angle = desired + offset
      const x = pos.x + Math.sin(angle) * speed * dt, z = pos.z + Math.cos(angle) * speed * dt
      if (z >= zone.near - .42 || z <= zone.far + .4) continue
      if (bot.reinforced && bot.entryX === null && Math.abs(x) + radius >= zone.width / 2 - .16) continue
      if (keepDistance && Math.hypot(x - this.position.x, z - this.position.z) < spacing) continue
      if (this.level.blocked(x, z, pos.y + .02, height, radius)) continue
      if (this.bots.some(other => other !== bot && other.hp > 0 &&
        pos.y < other.group.position.y + other.spec.height && pos.y + height > other.group.position.y &&
        Math.hypot(x - other.group.position.x, z - other.group.position.z) < (radius + other.spec.radius) * .86)) continue
      if (pos.y < this.position.y + this.eye + .14 &&
        Math.hypot(x - this.position.x, z - this.position.z) < radius + .31) continue
      bot.backpedaling = Math.sin(bot.yaw) * (x - pos.x) + Math.cos(bot.yaw) * (z - pos.z) < -.35 * speed * dt
      pos.x = x; pos.z = z
      return true
    }
    return false
  }
  followRoute(bot: Robot, x: number, z: number, dt: number, lane = 0) {
    const point = this.navigation.next(bot, x, z, this.run.stats.time, lane)
    const p = bot.group.position
    return point ? this.robotMove(bot, point.x - p.x, point.z - p.z, bot.spec.speed * (bot.overdrive ? 1.34 : 1), dt) : false
  }
  drift(bot: Robot, dx: number, dz: number, distance: number, visible: boolean, dt: number) {
    bot.backpedaling = false
    if (bot.kind === 'turret') return false
    const now = this.run.stats.time
    const busy = bot.attack === 'charge' || bot.attack === 'fire'
    const ranged = bot.kind !== 'runner' && bot.kind !== 'boss'
    const preferred = bot.kind === 'sentinel' ? 6.4 : bot.kind === 'drone' ? 7.3 : 7.7
    if (!visible) {
      if (bot.attack !== 'idle') return false
      return this.followRoute(bot, bot.known.x, bot.known.z, dt, ranged ? preferred : 0)
    }
    if (ranged && distance < preferred - .5) {
      const side = bot.variation < 0 ? -1 : 1
      return this.robotMove(bot, -dx + dz * side * .22, -dz - dx * side * .22, bot.spec.speed * .92, dt, true)
    }
    if (bot.attack === 'charge') {
      return bot.kind === 'runner' && bot.next - now < .16 &&
        this.robotMove(bot, Math.sin(bot.aim), Math.cos(bot.aim), 7, dt)
    }
    if (busy && bot.kind !== 'drone') return false
    const rhythm = Math.sin(now * (bot.kind === 'runner' ? 3.35 : 1.48) + bot.variation * 4)
    const side = rhythm > 0 ? 1 : -1
    if (bot.kind === 'runner') {
      const weave = distance > 2.4 ? rhythm * .58 : 0
      const advance = bot.attack === 'recover' ? -.58 : 1
      return this.robotMove(bot, dx * advance + dz * weave, dz * advance - dx * weave, bot.spec.speed * (bot.attack === 'recover' ? .38 : 1), dt) ||
        (bot.attack === 'idle' && this.followRoute(bot, bot.known.x, bot.known.z, dt))
    }
    const approach = ranged ? 0 : T.MathUtils.clamp((distance - 7.6) * .36, -.88, 1)
    if (ranged && bot.attack === 'recover' && bot.kind !== 'drone') return false
    return this.robotMove(bot, dx * approach + dz * .8 * side, dz * approach - dx * .8 * side, bot.spec.speed * (bot.overdrive ? .99 : .74), dt, ranged)
  }
  enemyShot(bot: Robot, kind: BoltKind, damage: number, angle?: number, spread = 0, clearance = .53) {
    const p = bot.group.position
    const height = p.y + (bot.kind === 'boss' ? 2.07 : bot.kind === 'drone' ? .29 : 1.28)
    const muzzle = new T.Vector3(p.x, height, p.z)
    const aim = this.camera.position.clone().sub(muzzle)
    aim.y -= .40
    const range = aim.length()
    if (angle === undefined) {
      const lead = Math.min(.34, range / boltSpeed(kind) * (bot.rifle ? .31 : .53))
      aim.x += this.velocity.x * lead
      aim.z += this.velocity.z * lead
      const side = new T.Vector3(aim.z, 0, -aim.x).normalize()
      aim.addScaledVector(side, (Math.random() * 2 - 1) * spread).y += (Math.random() - .5) * spread
    } else {
      const horizontal = Math.hypot(aim.x, aim.z)
      aim.set(Math.sin(angle) * horizontal, aim.y, Math.cos(angle) * horizontal)
    }
    aim.normalize()
    const barrel = new T.Ray(muzzle, aim)
    const clear = this.level.ray(barrel, clearance)
    if (clear < clearance) {
      this.effects.spark(barrel.at(clear, new T.Vector3()), 3, mat.amber)
      return
    }
    muzzle.addScaledVector(aim, clearance)
    const emitter = bot.flashShot(this.settings.flash)
    this.bolts.launch(muzzle, aim, kind, damage, emitter)
    this.effects.spark(emitter ?? muzzle, kind === 'heavy' ? 3 : 2, kind === 'seeking' ? mat.cyan : mat.amber)
    this.sound.enemy(Math.max(.18, 1 - range * .045) * (kind === 'heavy' ? 1 : .65))
  }
  detectCover(from: T.Vector3) {
    const target = this.position.clone().add(new T.Vector3(0, this.eye * .73, 0))
    const side = new T.Vector3(target.z - from.z, 0, from.x - target.x).normalize()
    let obstructed = 0, marked: T.Vector3 | null = null
    for (const shoulder of [0, -.235, .235]) {
      const direction = target.clone().addScaledVector(side, shoulder).sub(from)
      const range = direction.length()
      const ray = new T.Ray(from, direction.normalize())
      const hit = this.level.firstHit(ray, range)
      if (!hit) continue
      obstructed++
      if (!marked && hit.solid.cover) marked = ray.at(hit.distance + .055, new T.Vector3())
    }
    return obstructed >= 2 ? marked : null
  }
  stepCoverAttack(dt: number) {
    const boss = this.boss, now = this.run.stats.time
    const from = boss.group.position.clone().add(new T.Vector3(0, 2.21, 0))
    if (this.rocketCharge) {
      const { point, launchAt } = this.rocketCharge
      const heading = Math.atan2(point.x - from.x, point.z - from.z)
      boss.yaw += T.MathUtils.clamp(angleDiff(boss.yaw, heading), -.052, .052)
      boss.animate(dt, false); boss.group.updateMatrixWorld(true)
      if (now >= launchAt) {
        this.rocket.launch(from, point)
        this.rocketCharge = null
        this.sound.grit(414, .39, .34)
      }
      return true
    }
    if (this.rocket.active) return true
    if (this.zone !== 4 || !boss.alerted) return false
    const stage = bossCoverStage(boss.hp, boss.spec.hp)
    if (stage === null || this.rocketUsed.has(stage)) return false
    const point = this.detectCover(from)
    if (!point) return false
    this.rocketUsed.add(stage)
    this.rocketCharge = { point, launchAt: now + .76 }
    boss.attack = 'idle'; boss.next = now; this.level.setEmitters(false)
    this.warnings.reset()
    this.warnings.mark(0, point.x, point.z, rocketRadius, 'missile')
    this.sound.tone(230, 685, .55, .2, 'triangle')
    return true
  }
  blastCover(point: T.Vector3, solid: Solid | null) {
    const destroyed = solid && this.level.destroy(solid)
    this.warnings.reset()
    this.effects.spark(point, destroyed ? 37 : 21, mat.amber, true)
    if (destroyed) {
      this.effects.spark(point.clone().setY(Math.min(1.1, point.y)), 25, mat.steel, true)
    }
    this.sound.grit(226, .43, .46)
    const distance = point.distanceTo(this.position.clone().add(new T.Vector3(0, .75, 0)))
    const damage = Math.round(29 * (1 - distance / rocketRadius))
    if (damage > 0 && (destroyed || this.canSee(point, this.camera.position))) this.hurt(damage, point)
    if (this.run.stats.time >= this.phaseUntil) this.recover(this.boss)
  }
  stepReinforcementShockwave(dt: number, heading: number) {
    const boss = this.boss, now = this.run.stats.time
    if (!this.waveVolley) {
      if (this.waveSpent || this.zone !== 4 || !this.waveReinforcements.length || this.pendingReinforcements.length ||
        this.waveReinforcements.some(bot => bot.hp > 0)) return false
      this.waveSpent = true
      this.waveVolley = { launched: 0, next: now + 1.05 }
      boss.attack = 'charge'
      this.level.setEmitters(false)
      this.warnings.reset()
      this.warnings.mark(0, boss.group.position.x, boss.group.position.z, 2.15)
      this.sound.tone(315, 690, .47, .23, 'triangle')
    }
    const volley = this.waveVolley
    boss.yaw += T.MathUtils.clamp(angleDiff(boss.yaw, heading), -4.4 * dt, 4.4 * dt)
    boss.animate(dt, false); boss.group.updateMatrixWorld(true)
    if (now < volley.next) return true
    this.waves[volley.launched].launch(boss.group.position)
    this.effects.spark(boss.group.position.clone().setY(.12), 30, mat.violet, true)
    this.sound.grit(235, .38, .38)
    volley.launched++
    if (volley.launched === this.waves.length) {
      this.waveVolley = null
      this.warnings.reset()
      this.recover(boss)
    } else volley.next = now + waveInterval
    return true
  }
  beginBossAttack(bot: Robot, distance: number) {
    const phases = this.bossPhase === 2 ? phaseTwo : phaseOne
    const pattern = phases[bot.cycle % phases.length]
    if (distance < 3.65 && bot.pattern !== 'stomp') bot.pattern = 'stomp'
    else { bot.pattern = pattern; bot.cycle++ }
    const attack = bossAttacks[bot.pattern]
    bot.next = this.run.stats.time + attack.charge * (bot.overdrive ? .88 : 1)
    const origin = bot.group.position
    if (bot.pattern === 'stomp') this.warnings.mark(0, origin.x, origin.z, 3.7)
    if (bot.pattern === 'crossfire') {
      this.crossTarget.copy(this.camera.position); this.crossTarget.y -= .41
      this.level.setEmitters(true)
    }
    if (bot.pattern === 'zones' || bot.pattern === 'cascade') {
      const arena = zones[4], half = arena.width / 2
      const x = T.MathUtils.clamp(this.position.x, 2.1 - half, half - 2.1)
      const z = T.MathUtils.clamp(this.position.z, arena.far + 2, arena.near - 2)
      if (bot.pattern === 'zones') {
        this.warnings.mark(0, x, z, 2.55, 'missile')
        this.warnings.mark(1, T.MathUtils.clamp(x - 3.1, 1.5 - half, half - 1.5), z - 1.45, 1.86, 'missile')
        this.warnings.mark(2, T.MathUtils.clamp(x + 3.1, 1.5 - half, half - 1.5), z + 1.45, 1.86, 'missile')
      } else {
        const dx = x > 0 ? -1 : 1
        const dz = z > -62 ? -1 : 1
        for (let index = 0; index < 3; index++) {
          this.warnings.mark(index, x + dx * index * 2.35, z + dz * index * 1.65, 2.13, 'missile')
        }
      }
    }
    this.sound.tone(bot.pattern === 'seekers' ? 795 : 150, bot.pattern === 'seekers' ? 460 : 360, .35, .17, 'triangle')
  }
  stepMissileVolley(dt: number, heading: number) {
    const bot = this.boss, now = this.run.stats.time
    if (!this.missileVolley) {
      const threshold = missileThresholds[this.missileStage]
      if (threshold === undefined || this.zone !== 4 || bot.hp > roundHealth(bot.spec.hp * threshold) ||
          this.rocketCharge || this.rocket.active) return false
      this.missileStage++
      bot.attack = 'charge'
      this.missileVolley = { remaining: 5, launchAt: now }
      this.warnings.reset()
      this.level.setEmitters(false)
    }
    const volley = this.missileVolley
    bot.yaw += T.MathUtils.clamp(angleDiff(bot.yaw, heading), -4 * dt, 4 * dt)
    bot.animate(dt, false); bot.group.updateMatrixWorld(true)
    if (this.groundMissile.active) {
      this.groundMissile.step(dt, this.level, point => {
        this.warnings.reset()
        this.effects.spark(point, 27, mat.amber, true)
        this.sound.grit(255, .28, .33)
        const height = this.position.y + this.eye * .5 - point.y
        const distance = Math.hypot(this.position.x - point.x, height, this.position.z - point.z)
        const damage = Math.round(33 * (1 - distance / missileRadius))
        if (damage > 0 && this.canSee(this.camera.position, point)) this.hurt(damage, point)
        if (volley.remaining) {
          volley.launchAt = now + missileInterval
        } else {
          this.missileVolley = null
          this.recover(bot)
        }
      })
    } else if (now >= volley.launchAt) {
      volley.remaining--
      const target = this.position.clone().setY(.055)
      const from = bot.group.localToWorld(new T.Vector3(.38, 1.5, .36))
      this.groundMissile.launch(from, target, .38)
      this.warnings.mark(0, target.x, target.z, missileRadius, 'missile')
      this.effects.spark(from, 12, mat.amber)
      this.sound.grit(500, .21, .25)
    }
    return true
  }
  explodeGround(center: T.Vector3, radius: number, damage: number) {
    this.effects.spark(center, 23, mat.amber, true)
    if (this.position.y > .49 || Math.hypot(this.position.x - center.x, this.position.z - center.z) > radius) return false
    const origin = center.clone().setY(.2)
    if (!this.canSee(origin, this.position.clone().setY(this.position.y + .58))) return false
    this.hurt(damage, origin)
    return true
  }
  recover(bot: Robot) {
    bot.attack = 'recover'
    const time = bot.kind === 'boss' ? (this.bossPhase === 2 ? .88 : 1.47) :
      bot.kind === 'runner' ? 1.1 : bot.kind === 'turret' ? 1.83 : 1.35 + (bot.variation + 1) * .28
    bot.next = this.run.stats.time + time * (bot.reinforced ? .82 : 1)
  }
  fireBossVolley(bot: Robot, heading: number) {
    const second = this.bossPhase === 2
    switch (bot.pattern) {
      case 'burst':
        this.enemyShot(bot, 'heavy', second ? 24 : 18, undefined, .13)
        break
      case 'sweep': {
        const progress = (bossAttacks.sweep.shots - bot.burst) / (bossAttacks.sweep.shots - 1)
        this.enemyShot(bot, 'heavy', second ? 21 : 15, bot.aim + (progress - .5) * 1.75 * (bot.cycle % 2 ? 1 : -1))
        break
      }
      case 'fan':
        for (const offset of [-.46, -.23, 0, .23, .46]) {
          const center = bot.aim + (2 - bot.burst) * .12
          this.enemyShot(bot, 'heavy', second ? 19 : 13, center + offset)
        }
        break
      case 'seekers':
        this.enemyShot(bot, 'seeking', 23, heading + (bot.burst - 2.5) * .28)
        break
      case 'crossfire': {
        const row = 2 - bot.burst
        for (const index of [row, row + 2]) {
          const { muzzle } = this.level.bossEmitters[index]
          const direction = this.crossTarget.clone().sub(muzzle).normalize()
          this.bolts.launch(muzzle, direction, 'cross', 21)
          this.effects.spark(muzzle, 8, mat.violet)
        }
        this.sound.enemy(.7)
        break
      }
      case 'cascade':
        this.warnings.strike(3 - bot.burst, (center, radius) => this.explodeGround(center, radius, 25))
        this.sound.grit(280, .31, .27)
        break
    }
  }
  stepRobot(bot: Robot, dt: number) {
    if (!bot.group.visible) return
    if (bot.hp <= 0) { bot.animate(dt, false); return }
    if (bot.zone !== this.zone) return
    const p = bot.group.position, now = this.run.stats.time
    const dx = this.position.x - p.x, dz = this.position.z - p.z, distance = Math.hypot(dx, dz)
    const heading = Math.atan2(dx, dz)
    if (bot.entryX !== null) {
      bot.yaw = Math.sign(bot.entryX - p.x) * Math.PI / 2
      const moving = now >= bot.readyAt && this.robotMove(bot, bot.entryX - p.x, 0, bot.spec.speed, dt)
      if (Math.abs(bot.entryX - p.x) < .24) {
        bot.entryX = null; bot.readyAt = now + .39
      }
      bot.animate(dt, moving); bot.group.updateMatrixWorld(true)
      return
    }
    if (now < bot.readyAt) {
      bot.animate(dt, false); bot.group.updateMatrixWorld(true)
      return
    }
    if (bot.kind === 'drone') {
      const goal = bot.alerted ? DRONE_HEIGHT + Math.sin(now * 1.85 + bot.variation * 6) * .76 : DRONE_HEIGHT
      const height = T.MathUtils.damp(p.y, goal, 4.5, dt)
      if (!this.level.blocked(p.x, p.z, height, bot.spec.height, bot.spec.radius)) p.y = height
    }
    if (bot.kind === 'boss') {
      if (!this.missileVolley && !this.rocketCharge && !this.rocket.active && this.stepReinforcementShockwave(dt, heading)) return
      if (this.stepMissileVolley(dt, heading)) return
      if (this.stepCoverAttack(dt)) return
      if (now < this.phaseUntil) {
        bot.animate(dt, false); bot.group.updateMatrixWorld(true)
        return
      }
    }
    const view = bot.kind === 'runner' ? .52 : bot.kind === 'boss' ? 2.4 : bot.kind === 'drone' ? .29 : 1.58
    const visible = distance < 19.5 && this.canSee(new T.Vector3(p.x, p.y + view, p.z), this.camera.position)
    if (visible) {
      if (!bot.alerted) this.sound.tone(480, 650, .15, .085, 'square')
      this.alert(bot)
    }
    if (!bot.alerted) { bot.animate(dt, false); bot.group.updateMatrixWorld(true); return }
    const turnSpeed = bot.kind === 'turret' ? 2.3 : bot.kind === 'boss' ? (bot.overdrive ? 4.4 : 3.4) : 8.3
    const turn = turnSpeed * dt * (bot.attack === 'fire' ? .61 : 1)
    bot.yaw += T.MathUtils.clamp(angleDiff(bot.yaw, visible ? heading : Math.atan2(bot.known.x - p.x, bot.known.z - p.z)), -turn, turn)
    if (bot.attack === 'idle' && now >= bot.next && visible && (bot.kind !== 'runner' || distance <= 2.04)) {
      bot.attack = 'charge'; bot.aim = heading
      if (bot.kind === 'boss') this.beginBossAttack(bot, distance)
      else {
        bot.next = now + (bot.kind === 'runner' ? .51 : bot.kind === 'sentinel' ? .85 : bot.kind === 'turret' ? .62 : .45)
        this.sound.tone(365, 770, .19, .095, 'triangle')
      }
    } else if (bot.attack === 'charge' && now >= bot.next) {
      if (bot.kind === 'runner') {
        if (distance < 1.78 && Math.abs(angleDiff(bot.aim, heading)) < .85 && this.position.y < .64 && visible) this.hurt(bot.attackDamage(22), p)
        this.recover(bot)
      } else if (bot.kind === 'boss' && !bossAttacks[bot.pattern].shots) {
        let damaged = false
        this.warnings.detonate((center, radius) => {
          if (!damaged) damaged = this.explodeGround(center, radius, bot.pattern === 'stomp' ? 38 : 30)
          else this.effects.spark(center, 23, mat.amber, true)
        })
        this.sound.grit(235, .38, .38)
        this.recover(bot)
      } else {
        bot.attack = 'fire'; bot.next = now
        bot.burst = bot.kind === 'boss' ? bossAttacks[bot.pattern].shots : bot.kind === 'turret' ? 4 : bot.kind === 'drone' ? 2 : bot.rifle ? 4 : 3
      }
    }
    if (bot.attack === 'fire' && now >= bot.next) {
      if (bot.kind === 'boss') this.fireBossVolley(bot, heading)
      else if (visible) {
        const heavy = bot.kind === 'sentinel'
        const damage = heavy ? 18 : bot.kind === 'turret' ? 14 : bot.kind === 'drone' ? 12 : bot.rifle ? 10 : 11
        const spread = bot.rifle ? .52 + distance * .037 + this.speed * .051 : .14 + distance * .013 + this.speed * .027
        this.enemyShot(bot, heavy ? 'heavy' : 'standard', bot.attackDamage(damage), undefined, spread)
      }
      bot.burst--
      if (!bot.burst) {
        if (bot.kind === 'boss') this.level.setEmitters(false)
        this.recover(bot)
      }
      else {
        const interval = bot.kind === 'boss' ? bossAttacks[bot.pattern].interval : bot.kind === 'sentinel' ? .22 : .17
        bot.next = now + interval * (bot.reinforced ? .78 : bot.overdrive ? .88 : 1)
      }
    }
    if (bot.attack === 'recover' && now >= bot.next) {
      bot.attack = 'idle'
      bot.next = now + (bot.kind === 'boss' ? (this.bossPhase === 2 ? .14 : .39) : .26)
    }
    bot.animate(dt, this.drift(bot, dx, dz, distance, visible, dt))
    bot.group.updateMatrixWorld(true)
  }
  updateGear(dt: number, aim: boolean, sprint: boolean) {
    const weapon = this.equipped, w = this.gear[weapon]
    const rifle = weapon === 0
    this.aimMix = T.MathUtils.damp(this.aimMix, aim ? 1 : 0, 3 / weapons[weapon].ads, dt)
    const aimMix = this.aimMix
    const progress = this.reloadTime ? 1 - this.reloadTime / this.reloadTotal : 0
    const reloadPose = T.MathUtils.smoothstep(progress, 0, .15) * (1 - T.MathUtils.smoothstep(progress, .85, 1))
    const switchDip = this.equipTime / weapons[weapon].swap
    const motion = Math.min(1, this.speed / 4) * this.settings.bob * (1 - .72 * reloadPose)
    const readyX = T.MathUtils.lerp(.255, 0, aimMix)
    const readyY = T.MathUtils.lerp(-.248, rifle ? -.144 : -.12, aimMix) - (sprint ? .054 : 0)
    const readyZ = T.MathUtils.lerp(-.18, -.11, aimMix)
    // A narrow frame needs extra clearance for the supporting hand.
    const aspect = this.viewCamera.aspect
    const reloadX = .298 * aspect + .06 * (1 - T.MathUtils.smoothstep(aspect, 4 / 3, 1.6))
    w.model.position.set(
      T.MathUtils.lerp(readyX, reloadX, reloadPose) + Math.sin(this.bobClock) * .025 * motion,
      T.MathUtils.lerp(readyY, rifle ? -.218 : -.181, reloadPose) - .22 * switchDip + Math.cos(this.bobClock * 2) * .012 * motion,
      T.MathUtils.lerp(readyZ, rifle ? -.465 : -.55, reloadPose) + this.kick * .33 + this.weaponKick,
    )
    w.model.rotation.set(
      -this.kick * 1.05 - this.weaponKick * 1.3 + reloadPose * .105,
      T.MathUtils.lerp(sprint ? -.2 : 0, rifle ? -.21 : -.14, reloadPose),
      T.MathUtils.lerp(-.065 * (1 - aimMix), -.33, reloadPose),
    )
    w.pose(progress, this.reloadTime > 0 && this.reloadEmpty, this.run.ammo[weapon].mag === 0, this.muzzleTime / .045)
    w.flash.visible = this.muzzleTime > 0 && this.settings.flash > 0
    w.flash.scale.setScalar(.093 * this.settings.flash * (1 + Math.random() * .4))
    this.gear[0].model.visible = weapon === 0; this.gear[1].model.visible = weapon === 1
  }
  step(dt: number, input: Input) {
    if (!this.run.active) return
    this.run.tick(dt)
    if (!this.run.active) return
    const sprint = input.sprint && Boolean(input.z || input.x) && !input.crouch && !input.aim
    this.cooldown = Math.max(-.03, this.cooldown - dt); this.dry -= dt
    this.equipTime = Math.max(0, this.equipTime - dt); this.muzzleTime = Math.max(0, this.muzzleTime - dt)
    this.kick *= Math.exp(-17 * dt); this.horizontalKick *= Math.exp(-17 * dt)
    this.weaponKick *= Math.exp(-21 * dt)
    this.hitTime -= dt; this.flash = Math.max(0, this.flash - dt * 2.9)
    if (this.reloadTime > 0) {
      const previous = 1 - this.reloadTime / this.reloadTotal
      this.reloadTime = Math.max(0, this.reloadTime - dt)
      const progress = 1 - this.reloadTime / this.reloadTotal
      if (previous < reloadCues.release && progress >= reloadCues.release) this.sound.grit(2150, .092, .17, 'bandpass')
      if (previous < reloadCues.seat && progress >= reloadCues.seat) {
        this.sound.grit(1460, .12, .22, 'bandpass')
        this.sound.tone(195, 61, .092, .10, 'triangle')
      }
      if (this.reloadEmpty && previous < reloadCues.chamber && progress >= reloadCues.chamber) {
        this.sound.grit(this.equipped === 0 ? 1990 : 2650, .17, .21, 'bandpass')
      }
      if (!this.reloadTime) reload(this.run.ammo[this.equipped], this.equipped)
    }
    const remaining = 300 - this.run.stats.time
    if ((this.lastTimer > 60 && remaining <= 60) || (this.lastTimer > 20 && remaining <= 20)) {
      this.sound.tone(557, 380, .22, .20, 'triangle')
    }
    this.lastTimer = remaining
    this.level.step(dt); this.move(dt, input)
    this.updateGear(dt, input.aim && !sprint && !this.reloadTime && !this.equipTime, sprint)
    this.updateCamera()
    if (this.equipped === 0 ? input.fire || input.click : input.click) this.fire()
    if (this.pendingReinforcements.length) this.releaseReinforcements()
    for (const bot of this.bots) {
      if (!this.run.active) break
      this.stepRobot(bot, dt)
    }
    if (!this.run.active) return
    this.bolts.step(dt, this.level, this.position, this.eye, (point, damage, source) => {
      this.effects.spark(point, damage ? 3 : 5, damage ? mat.cyan : mat.amber)
      if (damage) this.hurt(damage, source)
    })
    this.rocket.step(dt, this.level, (point, solid) => this.blastCover(point, solid))
    for (const wave of this.waves) wave.step(dt, this.position, this.zone === 4, origin => this.hurt(34, origin))
    this.warnings.pulse(this.run.stats.time)
    if (this.run.stats.time - this.damagedAt >= 4) this.run.shield = Math.min(MAX_SHIELD, this.run.shield + 18 * dt)
    this.effects.step(dt); this.collect(); this.prompt = this.getTarget()
    const switchReady = this.zone === 2 && !this.panelUnlocked && !this.living(2)
    this.guide.update(this.position, switchReady ? (this.relayOnline ? this.level.panel : this.level.relay) : null)
  }
  get objective() {
    if (this.zone === 0) return '드론 관제실로 진입'
    if (this.zone === 1) {
      const count = this.living(1)
      return count ? `드론 관제실 확보 · 적 ${count}기` : '명령 중계실로 이동'
    }
    if (this.zone === 2) {
      const count = this.living(2)
      if (count) return `명령 중계실 확보 · 적 ${count}기`
      if (this.panelUnlocked) return '지휘동 연결로로 이동'
      return this.relayOnline ? '오른쪽 제어 패널에서 지휘동 봉쇄 해제' : '왼쪽 단말기에서 AI 명령망 차단'
    }
    if (this.zone === 3) {
      const count = this.living(3)
      return count ? `지휘동 연결로 확보 · 적 ${count}기` : '자율 지휘실로 이동'
    }
    return this.boss.hp > 0 ? 'AI 지휘 기체 무력화' : '비상 탈출 장치 작동'
  }
  render(title: boolean, time: number) {
    if (title) {
      this.camera.position.set(-4.2 + Math.sin(time * .16) * .26, 2.13, -26.22)
      this.camera.lookAt(new T.Vector3(2.7, 1.89, -36.2))
      this.camera.fov = 74; this.camera.updateProjectionMatrix()
    }
    const playingEscape = this.escape.visible && !title
    const camera = playingEscape ? this.escape.camera : this.camera
    const outdoors = playingEscape && this.escape.outside
    if (this.scene.background instanceof T.Color) this.scene.background.setHex(outdoors ? 0x202f43 : 0x152923)
    if (this.scene.fog instanceof T.FogExp2) {
      this.scene.fog.color.setHex(outdoors ? 0x263746 : 0x18362f)
      this.scene.fog.density = outdoors ? .018 : .033
    }
    const p = camera.position
    const ranked = this.level.lights.filter(light => light.parent?.visible).map(light => ({ light, distance: light.position.distanceToSquared(p) - light.intensity * .9 })).sort((a, b) => a.distance - b.distance)
    const lights = this.settings.quality === 0 ? 6 : this.settings.quality === 2 ? 13 : 10
    ranked.forEach(({ light }, index) => { light.visible = index < lights })
    this.renderer.clear(); this.renderer.render(this.scene, camera)
    if (!title && !this.escape.visible) { this.renderer.clearDepth(); this.renderer.render(this.viewScene, this.viewCamera) }
  }
}
