import * as T from 'three'
import { Robot, Effects, weaponModel } from './actors'
import { applyDamage, reload, Run, weapons, type Settings, type Weapon } from './state'
import { Facility, mat, spawns, zones, type EnemyKind } from './world'
import { Sound } from './sound'

const UP = new T.Vector3(0, 1, 0)
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const EYE = 1.66
const CROUCH = 1.06
type Input = { x: number; z: number; sprint: boolean; crouch: boolean; aim: boolean; fire: boolean; click: boolean }
type Target = { label: string; use: () => void }
export class Game {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(76, 1, .035, 68)
  viewScene = new T.Scene()
  viewCamera = new T.PerspectiveCamera(61, 1, .028, 5)
  renderer: T.WebGLRenderer
  level = new Facility()
  effects: Effects
  sound = new Sound()
  run = new Run()
  bots: Robot[] = []
  boss!: Robot
  gear = [weaponModel(0), weaponModel(1)]
  equipped: Weapon = 0
  position = new T.Vector3(0, 0, 0)
  velocity = new T.Vector3()
  yaw = 0
  pitch = 0
  eye = EYE
  kick = 0
  horizontalKick = 0
  reloadTime = 0
  reloadTotal = 0
  reloadSound = false
  equipTime = 0
  cooldown = 0
  dry = 0
  muzzleTime = 0
  flash = 0
  damageSide = 0
  hitTime = 0
  hitWeak = false
  aimMix = 0
  bobClock = 0
  footstep = 0
  damagedAt = -10
  prompt: Target | null = null
  notice = ''
  noticeUntil = 0
  panelUnlocked = false
  backup = false
  flashlight = new T.SpotLight(0xe3ffee, 19, 18, .31, .42, 1.3)
  raycaster = new T.Raycaster()
  zone = 0
  speed = 0
  metZone = 0
  reloadTip = false
  lastTimer = 300
  constructor(public host: HTMLElement, public settings: Settings) {
    this.renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = T.SRGBColorSpace
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.16
    this.renderer.autoClear = false
    this.renderer.domElement.setAttribute('aria-label', '심해 연구 시설 3D 화면')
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
    this.camera.aspect = this.viewCamera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix(); this.viewCamera.updateProjectionMatrix()
  }
  reset() {
    for (const robot of this.bots) {
      robot.group.removeFromParent()
      if (robot.shockRing) (robot.shockRing.material as T.Material).dispose()
    }
    this.bots = []; for (const spawn of spawns) this.spawn(...spawn)
    this.boss = this.bots.find(b => b.kind === 'boss')!
    this.level.reset(); this.effects.reset()
    this.run = new Run()
    this.position.set(0, 0, .15); this.velocity.set(0, 0, 0)
    this.yaw = this.pitch = this.kick = this.horizontalKick = 0
    this.eye = EYE; this.equipped = 0; this.aimMix = 0
    this.cooldown = this.dry = this.reloadTime = this.equipTime = this.muzzleTime = this.hitTime = this.flash = 0
    this.noticeUntil = this.bobClock = this.footstep = this.zone = this.metZone = this.speed = 0
    this.damagedAt = -10; this.notice = ''; this.prompt = null; this.panelUnlocked = this.backup = this.reloadTip = false
    this.flashlight.intensity = 0; this.lastTimer = 300
    this.updateCamera()
    this.updateGear(1, false, false)
    this.scene.updateMatrixWorld(true)
  }
  spawn(kind: EnemyKind, x: number, z: number, zone: number) {
    const robot = new Robot(kind, x, z, zone)
    this.bots.push(robot); this.scene.add(robot.group)
    robot.group.updateMatrixWorld(true)
    return robot
  }
  say(text: string, length = 2.55) {
    this.notice = text; this.noticeUntil = this.run.stats.time + length
  }
  look(dx: number, dy: number) {
    const sensitivity = this.settings.sens * (1 - this.aimMix * (1 - this.settings.adsSens)) * .00195
    this.yaw -= dx * sensitivity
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
    const p = this.position, x = p.x + this.velocity.x * dt, z = p.z + this.velocity.z * dt
    const free = (nextX: number, nextZ: number) =>
      !this.level.blocked(nextX, nextZ, p.y, targetEye + .12, .31) &&
      !this.bots.some(bot => bot.hp > 0 && p.y < bot.spec.height - .12 &&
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
    if (this.zone > this.metZone) {
      this.metZone = this.zone
      if (this.zone === 1) this.say('좌클릭 발사 · 우클릭 조준')
      if (this.zone === 2) this.say('중앙 냉각실의 보안 로봇을 제거하세요.')
      if (this.zone === 4) this.say('공격 직후 드러나는 흉부 반응로를 조준하세요.', 4)
    }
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
    this.reloadTime = 0; this.equipTime = weapons[weapon].swap; this.equipped = weapon
    this.muzzleTime = 0; this.cooldown = Math.max(this.cooldown, .035)
    this.sound.grit(1000, .17, .16, 'bandpass')
  }
  startReload() {
    const ammo = this.run.ammo[this.equipped], w = weapons[this.equipped]
    if (this.reloadTime > 0 || this.equipTime > 0 || !ammo.reserve || ammo.mag >= w.capacity) return
    this.reloadTime = this.reloadTotal = ammo.mag ? w.reload : w.emptyReload
    this.reloadSound = false
    this.sound.grit(1900, .17, .19, 'bandpass')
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
    if (this.cooldown < .025) this.cooldown = w.interval
    this.muzzleTime = .045
    if (!this.reloadTip && ammo.mag === 6) {
      this.reloadTip = true; this.say('재장전 · 무기 교체', 2.2)
    }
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
    const targets = this.bots.filter(b => b.hp > 0).flatMap(b => b.targets)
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
        const weak = Boolean(hit.object.userData.weak) && (bot.kind !== 'boss' || bot.open)
        const multiplier = bot.kind === 'boss' ? weak ? 1.5 : .35 : weak ? bot.kind === 'turret' ? 1.5 : 2 : 1
        this.hitRobot(bot, w.damage * multiplier, hit.point, weak)
        destination.copy(hit.point)
      } else {
        muzzleAim.at(distance, destination)
        if (distance < 50) this.effects.spark(destination, 4, mat.amber)
      }
      if (this.settings.flash > .14) this.effects.trace(muzzle, destination, mat.amber, .012 * this.settings.flash)
      if (this.settings.quality > 0) this.effects.casing(origin.clone().addScaledVector(direction, .38).addScaledVector(side, .23).addScaledVector(up, -.23), side)
    }
    const recoil = rifle ? .022 : .036
    this.kick = Math.min(.095, this.kick + recoil * (1 - .42 * this.aimMix) * (.45 + .55 * this.settings.shake))
    this.horizontalKick += (Math.random() - .5) * recoil * .49 * this.settings.shake
    this.sound.shot(!rifle)
  }
  hitRobot(bot: Robot, damage: number, point: T.Vector3, weak: boolean) {
    bot.hp -= damage; bot.recoil = 1; this.run.stats.hits++
    this.hitTime = .18; this.hitWeak = weak
    this.effects.spark(point, weak ? 12 : 7, weak ? mat.cyan : mat.amber)
    this.sound.tone(weak ? 1140 : 540, weak ? 750 : 255, .1, weak ? .22 : .11, 'triangle')
    if (weak) this.run.stats.weak++
    if (bot.hp <= 0) {
      this.run.stats.kills++
      bot.attack = 'idle'; bot.burst = 0
      this.effects.spark(point, bot.kind === 'boss' ? 34 : 15, mat.amber, true)
      this.sound.grit(620, .34, .22)
      if (bot.kind === 'boss') { this.openDoor(4); this.say('중앙 경비체 파괴 · 비상 탈출실 개방', 4) }
    } else if (bot.kind === 'boss' && bot.hp <= 450 && !this.backup) {
      this.backup = true
      this.spawn('guard', -7.7, -67.1, 4); this.spawn('guard', 7.7, -67.1, 4)
      this.say('경고 · 측면 보안 로봇 2기 접근', 3)
    }
  }
  openDoor(index: number) {
    this.level.doors[index].opened = true
    this.sound.grit(485, .36, .19); this.sound.tone(115, 45, .4, .13, 'triangle')
  }
  living(zone: number) { return this.bots.filter(bot => bot.zone === zone && bot.hp > 0 && bot.kind !== 'boss').length }
  getTarget(): Target | null {
    const p = this.camera.position
    const heading = this.camera.getWorldDirection(new T.Vector3())
    const near = (goal: T.Vector3, radius: number, dot: number) =>
      goal.distanceTo(p) < radius && goal.clone().sub(p).normalize().dot(heading) > dot
    if (this.zone === 2 && !this.living(2) && !this.panelUnlocked && near(this.level.panel, 2.65, .52)) return {
      label: '냉각 잠금 해제',
      use: () => {
        this.panelUnlocked = true; this.level.panelLamp.material = mat.cyan
        this.openDoor(2); this.say('잠금 해제 · 정비 통로 개방')
      },
    }
    if (this.zone === 5 && this.boss.hp <= 0 && near(this.level.exit, 2.8, .51)) return {
      label: '탈출 장치 작동',
      use: () => { this.level.exitLamp.material = mat.cyan; this.run.finish('escaped') },
    }
    for (const index of [0, 1, 3]) {
      const door = this.level.doors[index]
      if (!door.opened && near(new T.Vector3(0, 1.6, door.z), 3.35, .48)) return { label: door.name, use: () => this.openDoor(index) }
    }
    return null
  }
  interact() {
    this.getTarget()?.use()
  }
  collect() {
    for (const item of this.level.pickups) {
      if (!item.mesh.visible || this.position.distanceToSquared(item.mesh.position) > 1.65) continue
      const r = this.run, messages: string[] = []
      const [healthLeft, rifleLeft, pistolLeft] = item.remaining
      const health = Math.min(100 - r.hp, healthLeft)
      const rifle = Math.min(weapons[0].max - r.ammo[0].reserve, rifleLeft)
      const pistol = Math.min(weapons[1].max - r.ammo[1].reserve, pistolLeft)
      if (health) { r.hp += health; item.remaining[0] -= health; messages.push('체력 +' + health) }
      if (rifle) { r.ammo[0].reserve += rifle; item.remaining[1] -= rifle; messages.push('소총 탄약 +' + rifle) }
      if (pistol) { r.ammo[1].reserve += pistol; item.remaining[2] -= pistol; messages.push('권총 탄약 +' + pistol) }
      if (!messages.length) continue
      if (!item.remaining.some(Boolean)) item.mesh.visible = false
      this.say(messages.join(' · ')); this.sound.tone(460, 860, .17, .13, 'triangle')
    }
  }
  canSee(a: T.Vector3, b: T.Vector3) {
    const d = b.clone().sub(a), max = d.length()
    return this.level.ray(new T.Ray(a, d.normalize()), max) >= max - .02
  }
  hurt(damage: number, source: T.Vector3) {
    if (!this.run.active) return
    this.run.stats.damage += applyDamage(this.run, damage)
    this.damagedAt = this.run.stats.time; this.flash = .52
    const enemy = source.clone().sub(this.camera.position).normalize()
    this.damageSide = enemy.dot(new T.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion))
    this.kick = Math.min(.09, this.kick + .01 * this.settings.shake)
    this.sound.tone(154, 53, .23, .20, 'triangle')
    if (this.run.hp <= 0) this.run.finish('dead')
  }
  robotMove(bot: Robot, dx: number, dz: number, speed: number, dt: number) {
    const pos = bot.group.position
    const r = bot.spec.radius, length = Math.hypot(dx, dz)
    if (length < .015) return false
    const desired = Math.atan2(dx, dz)
    const signs = bot.group.id % 2 ? 1 : -1
    for (const offset of [0, .56 * signs, -.56 * signs, 1.1 * signs, -1.1 * signs, 1.52 * signs, -1.52 * signs]) {
      const a = desired + offset, x = pos.x + Math.sin(a) * speed * dt, z = pos.z + Math.cos(a) * speed * dt
      const zone = zones[bot.zone]
      if (z >= zone.near - .3 || z <= zone.far + .4) continue
      if (this.level.blocked(x, z, .05, bot.spec.height, r)) continue
      if (this.bots.some(other => other !== bot && other.hp > 0 && (x - other.group.position.x) ** 2 + (z - other.group.position.z) ** 2 < ((r + other.spec.radius) * .88) ** 2)) continue
      if (Math.hypot(x - this.position.x, z - this.position.z) < r + .31) continue
      pos.x = x; pos.z = z; return true
    }
    return false
  }
  enemyShot(bot: Robot, chosenAngle?: number) {
    const p = bot.group.position, h = bot.kind === 'boss' ? 2.07 : 1.28
    const start = new T.Vector3(p.x + Math.sin(bot.yaw) * .46, h, p.z + Math.cos(bot.yaw) * .46)
    const diff = this.camera.position.clone().sub(start)
    const range = diff.length()
    const side = new T.Vector3(diff.z, 0, -diff.x).normalize()
    const spread = .17 + range * .040 + this.speed * .072 + (bot.kind === 'boss' ? .025 : .13)
    const direction = diff.clone()
    if (chosenAngle === undefined) direction.addScaledVector(side, (Math.random() - .5) * 2 * spread).y += (Math.random() - .5) * spread
    else direction.set(Math.sin(chosenAngle) * Math.hypot(diff.x, diff.z), diff.y, Math.cos(chosenAngle) * Math.hypot(diff.x, diff.z))
    direction.normalize()
    const ray = new T.Ray(start, direction)
    const wall = this.level.ray(ray, 24)
    const pr = .29
    const hitbox = new T.Box3(new T.Vector3(this.position.x - pr, this.position.y + .14, this.position.z - pr),
      new T.Vector3(this.position.x + pr, this.position.y + this.eye + .15, this.position.z + pr))
    const hit = ray.intersectBox(hitbox, new T.Vector3())
    const landed = hit !== null && start.distanceTo(hit) < wall
    const end = landed ? hit : ray.at(wall, new T.Vector3())
    this.effects.trace(start, end, mat.red, bot.kind === 'boss' ? .021 : .014)
    this.effects.spark(end, landed ? 2 : 4, landed ? mat.cyan : mat.amber)
    this.sound.enemy(Math.max(.20, 1 - range * .042))
    if (landed) this.hurt(bot.kind === 'boss' ? 15 : bot.kind === 'turret' ? 14 : 12, p)
  }
  stepRobot(bot: Robot, dt: number) {
    if (bot.hp <= 0) { bot.animate(dt, false); return }
    const p = bot.group.position, now = this.run.stats.time
    const dx = this.position.x - p.x, dz = this.position.z - p.z, distance = Math.hypot(dx, dz)
    const heading = Math.atan2(dx, dz)
    const sameZone = bot.zone === this.zone
    const canSee = distance < 17.5 && sameZone && this.canSee(
      new T.Vector3(p.x, bot.kind === 'runner' ? .52 : bot.kind === 'boss' ? 2.4 : 1.58, p.z), this.camera.position)
    if (canSee) {
      bot.known.copy(this.position)
      if (!bot.seen) { bot.seen = true; bot.next = now + .6 + Math.random() * .34; this.sound.tone(525, 635, .14, .10, 'square') }
    }
    if (!bot.seen || !sameZone) { bot.animate(dt, false); return }
    const speed = bot.kind === 'turret' ? 2.25 : bot.kind === 'boss' ? 2.8 : 8
    if (bot.attack !== 'fire') bot.yaw += T.MathUtils.clamp(angleDiff(bot.yaw, heading), -speed * dt, speed * dt)
    let moving = false
    if (bot.attack === 'idle' && now >= bot.next && canSee && !(bot.kind === 'runner' && distance > 1.65)) {
      bot.attack = 'charge'; bot.aim = heading; bot.open = false
      bot.pattern = bot.kind === 'boss' ? (distance < 3.35 ? 2 : bot.cycle++ % 2) : 0
      bot.next = now + (bot.kind === 'boss' ? [.7, .9, .8][bot.pattern] : bot.kind === 'runner' ? .45 : bot.kind === 'turret' ? .65 : .39)
      this.sound.tone(bot.kind === 'boss' ? 150 : 365, bot.kind === 'boss' ? 360 : 770, .24, .17, 'triangle')
    } else if (bot.attack === 'charge' && now >= bot.next) {
      if (bot.kind === 'runner') {
        if (distance < 1.91 && Math.abs(angleDiff(bot.aim, heading)) < .85 && this.position.y < .64 && canSee) this.hurt(22, p)
        bot.attack = 'recover'; bot.next = now + 1
      } else if (bot.kind === 'boss' && bot.pattern === 2) {
        this.effects.spark(new T.Vector3(p.x, .08, p.z), 21, mat.amber, true)
        this.sound.grit(235, .38, .45)
        if (distance < 3.37 && this.position.y < .47 && canSee) this.hurt(38, p)
        bot.open = true; bot.attack = 'recover'; bot.next = now + 2.18
      } else {
        bot.attack = 'fire'; bot.next = now
        bot.burst = bot.kind === 'boss' ? (bot.pattern === 1 ? 9 : 5) : bot.kind === 'turret' ? 4 : 3
      }
    }
    if (bot.attack === 'fire' && now >= bot.next) {
      if (bot.kind === 'boss' && bot.pattern === 1) this.enemyShot(bot, bot.aim - .69 + (9 - bot.burst) * .171)
      else {
        bot.yaw += T.MathUtils.clamp(angleDiff(bot.yaw, heading), -.13, .13)
        if (canSee) this.enemyShot(bot, bot.kind === 'boss' ? bot.yaw + (Math.random() - .5) * .16 : undefined)
      }
      bot.burst--
      bot.next = now + (bot.kind === 'boss' && bot.pattern === 1 ? .105 : .152)
      if (!bot.burst) {
        bot.attack = 'recover'; bot.next = now + (bot.kind === 'boss' ? 2.12 : 1.58 + Math.random() * .68)
        bot.open = bot.kind === 'boss'
      }
    }
    if (bot.attack === 'recover' && now >= bot.next) {
      bot.open = false; bot.attack = 'idle'; bot.next = now + (bot.kind === 'boss' ? (bot.hp <= 450 ? .36 : .9) : .24)
    }
    if (bot.attack === 'idle' && bot.kind !== 'turret') {
      const tx = bot.known.x - p.x, tz = bot.known.z - p.z
      const stop = bot.kind === 'runner' ? 1.1 : bot.kind === 'boss' ? 3.05 : 4.4
      if (!canSee || distance > stop + .5) moving = this.robotMove(bot, tx, tz, bot.spec.speed, dt)
    } else if (bot.attack === 'recover' && bot.kind === 'guard' && canSee) {
      const sign = bot.group.id % 2 ? 1 : -1
      moving = this.robotMove(bot, dz * sign, -dx * sign, 1.28, dt)
    } else if (bot.attack === 'charge' && bot.kind === 'runner' && bot.next - now < .086) {
      moving = this.robotMove(bot, Math.sin(bot.aim), Math.cos(bot.aim), 5.8, dt)
    }
    bot.animate(dt, moving)
    bot.group.updateMatrixWorld(true)
  }
  updateGear(dt: number, aim: boolean, sprint: boolean) {
    const weapon = this.equipped, w = this.gear[weapon]
    this.aimMix = T.MathUtils.damp(this.aimMix, aim ? 1 : 0, 3 / weapons[weapon].ads, dt)
    const aimMix = this.aimMix
    const roll = this.reloadTime ? Math.sin(Math.PI * this.reloadTime / this.reloadTotal) : 0
    const switchDip = this.equipTime / weapons[weapon].swap
    const motion = Math.min(1, this.speed / 4) * this.settings.bob
    w.model.position.set(T.MathUtils.lerp(.255, 0, aimMix) + Math.sin(this.bobClock) * .025 * motion,
      T.MathUtils.lerp(-.248, weapon === 0 ? -.145 : -.122, aimMix) - .17 * roll - .22 * switchDip - (sprint ? .054 : 0) + Math.cos(this.bobClock * 2) * .012 * motion,
      T.MathUtils.lerp(-.18, -.11, aimMix) + this.kick * .68)
    w.model.rotation.set(-this.kick * 1.58 + roll * .47, -roll * .55 + (sprint ? -.2 : 0), -.065 * (1 - aimMix) + roll * .32)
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
    this.hitTime -= dt; this.flash = Math.max(0, this.flash - dt * 2.65)
    if (this.reloadTime > 0) {
      this.reloadTime = Math.max(0, this.reloadTime - dt)
      if (this.reloadTime < .43 && !this.reloadSound) { this.reloadSound = true; this.sound.grit(1850, .145, .18, 'bandpass') }
      if (!this.reloadTime) reload(this.run.ammo[this.equipped], this.equipped)
    }
    const remaining = 300 - this.run.stats.time
    if ((this.lastTimer > 60 && remaining <= 60) || (this.lastTimer > 20 && remaining <= 20)) {
      this.sound.tone(557, 380, .22, .20, 'triangle'); this.say(remaining > 20 ? '시설 붕괴까지 1분' : '시설 붕괴까지 20초')
    }
    this.lastTimer = remaining
    this.level.step(dt); this.move(dt, input)
    this.updateGear(dt, input.aim && !sprint && !this.reloadTime && !this.equipTime, sprint)
    this.updateCamera()
    if (this.equipped === 0 ? input.fire || input.click : input.click) this.fire()
    for (const bot of this.bots) {
      if (!this.run.active) break
      this.stepRobot(bot, dt)
    }
    if (this.run.stats.time - this.damagedAt >= 4) this.run.shield = Math.min(75, this.run.shield + 18 * dt)
    this.effects.step(dt); this.collect(); this.prompt = this.getTarget()
  }
  get objective() {
    if (this.zone === 0) return '제1 냉각실로 진입'
    if (this.zone === 1) return '중앙 냉각실로 이동'
    if (this.zone === 2) {
      const count = this.living(2)
      return this.panelUnlocked ? '정비 통로로 이동' : count ? `중앙 냉각실의 적 제거 · ${count}기` : '제어 패널에서 냉각 잠금 해제'
    }
    if (this.zone === 3) return '정비 통로를 지나 최종 제어실로 이동'
    return this.boss.hp > 0 ? '중앙 경비체 무력화' : '비상 탈출 장치 작동'
  }
  render(title: boolean, time: number) {
    if (title) {
      this.camera.position.set(-4.2 + Math.sin(time * .16) * .26, 2.13, -22.65)
      this.camera.lookAt(new T.Vector3(2.3, 1.89, -35))
      this.camera.fov = 74; this.camera.updateProjectionMatrix()
    }
    const p = this.camera.position
    const ranked = this.level.lights.map(light => ({ light, distance: light.position.distanceToSquared(p) - light.intensity * .9 })).sort((a, b) => a.distance - b.distance)
    const lights = this.settings.quality === 0 ? 6 : this.settings.quality === 2 ? 13 : 10
    ranked.forEach(({ light }, index) => { light.visible = index < lights })
    this.renderer.clear(); this.renderer.render(this.scene, this.camera)
    if (!title) { this.renderer.clearDepth(); this.renderer.render(this.viewScene, this.viewCamera) }
  }
}
