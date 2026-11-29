import * as T from 'three'
import { mat, zones, type Facility, type Solid } from './world'

export type BoltKind = 'standard' | 'heavy' | 'seeking' | 'cross'
const styles = {
  standard: { speed: 21, length: .62, size: .047, color: mat.amber, steer: 0 },
  heavy: { speed: 17.5, length: .75, size: .071, color: mat.red, steer: 0 },
  seeking: { speed: 11.5, length: .61, size: .091, color: mat.cyan, steer: 1.06 },
  cross: { speed: 15.2, length: .79, size: .077, color: mat.violet, steer: 0 },
}
export const boltSpeed = (kind: BoltKind) => styles[kind].speed
const geometry = new T.CylinderGeometry(.43, 1, 1, 6)
const TIP = new T.Vector3(0, -1, 0)
const hull = new T.Box3()
const hit = new T.Vector3()
const playerCenter = new T.Vector3()
const ray = new T.Ray()

type Bolt = {
  mesh: T.Mesh
  position: T.Vector3
  direction: T.Vector3
  kind: BoltKind
  damage: number
  time: number
}

export class EnemyBolts {
  private pool: Bolt[] = []
  constructor(scene: T.Scene) {
    for (let i = 0; i < 96; i++) {
      const mesh = new T.Mesh(geometry, mat.amber)
      mesh.visible = false
      scene.add(mesh)
      this.pool.push({ mesh, position: new T.Vector3(), direction: new T.Vector3(), kind: 'standard', damage: 0, time: 0 })
    }
  }
  launch(from: T.Vector3, direction: T.Vector3, kind: BoltKind, damage: number) {
    const bolt = this.pool.find(item => !item.mesh.visible)
    if (!bolt) return
    bolt.position.copy(from); bolt.direction.copy(direction).normalize()
    bolt.kind = kind; bolt.damage = damage; bolt.time = kind === 'seeking' ? 2.4 : 3.4
    const style = styles[kind]
    bolt.mesh.visible = true; bolt.mesh.material = style.color
    bolt.mesh.scale.set(style.size, style.length, style.size)
    this.draw(bolt)
  }
  private draw(bolt: Bolt) {
    bolt.mesh.position.copy(bolt.position).addScaledVector(bolt.direction, -styles[bolt.kind].length * .42)
    bolt.mesh.quaternion.setFromUnitVectors(TIP, bolt.direction)
  }
  step(dt: number, level: Facility, player: T.Vector3, eye: number,
    impact: (point: T.Vector3, damage: number, source: T.Vector3) => void) {
    const radius = .31
    hull.min.set(player.x - radius, player.y + .06, player.z - radius)
    hull.max.set(player.x + radius, player.y + eye + .14, player.z + radius)
    hull.getCenter(playerCenter)
    for (const bolt of this.pool) {
      if (!bolt.mesh.visible) continue
      bolt.time -= dt
      if (bolt.time <= 0) { bolt.mesh.visible = false; continue }
      const style = styles[bolt.kind]
      if (style.steer && bolt.time > .7) {
        hit.copy(playerCenter).sub(bolt.position).normalize()
        bolt.direction.lerp(hit, dt * style.steer).normalize()
      }
      ray.set(bolt.position, bolt.direction)
      const travel = dt * style.speed
      const wall = level.ray(ray, travel)
      const hullHit = hull.containsPoint(bolt.position) ? hit.copy(bolt.position) : ray.intersectBox(hull, hit)
      const distance = hullHit ? hullHit.distanceTo(bolt.position) : Infinity
      if (distance <= travel && distance < wall) {
        bolt.mesh.visible = false
        const source = bolt.position.clone().addScaledVector(bolt.direction, -3)
        impact(hit, bolt.damage, source)
      } else if (wall < travel) {
        bolt.mesh.visible = false
        impact(ray.at(wall, hit), 0, bolt.position)
      } else {
        bolt.position.addScaledVector(bolt.direction, travel)
        this.draw(bolt)
      }
    }
  }
  reset() { for (const { mesh } of this.pool) mesh.visible = false }
}

const warningGeometry = new T.RingGeometry(.87, 1, 44)
const warningMaterial = new T.MeshBasicMaterial({ color: 0xff9864, side: T.DoubleSide, transparent: true, opacity: .72, depthWrite: false })
export class GroundWarnings {
  private rings: { mesh: T.Mesh; radius: number }[] = []
  constructor(scene: T.Scene) {
    for (let i = 0; i < 3; i++) {
      const mesh = new T.Mesh(warningGeometry, warningMaterial)
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; scene.add(mesh)
      this.rings.push({ mesh, radius: 0 })
    }
  }
  mark(index: number, x: number, z: number, radius: number) {
    const ring = this.rings[index]
    ring.mesh.position.set(x, .027, z); ring.radius = radius
    ring.mesh.scale.setScalar(radius); ring.mesh.visible = true
  }
  pulse(now: number) {
    warningMaterial.opacity = .57 + Math.sin(now * 21) * .19
  }
  strike(index: number, explode: (position: T.Vector3, radius: number) => void) {
    const ring = this.rings[index]
    if (ring.mesh.visible) explode(ring.mesh.position, ring.radius)
    ring.mesh.visible = false
  }
  detonate(explode: (position: T.Vector3, radius: number) => void) {
    for (let i = 0; i < this.rings.length; i++) this.strike(i, explode)
  }
  reset() { for (const { mesh } of this.rings) mesh.visible = false }
}

const rocketGeometry = new T.CylinderGeometry(.16, .105, .68, 7)
const flameGeometry = new T.ConeGeometry(.135, .56, 6)
const UP = new T.Vector3(0, 1, 0)

export class CoverRocket {
  private group = new T.Group()
  private flame = new T.Mesh(flameGeometry, mat.amber)
  private position = new T.Vector3()
  private direction = new T.Vector3()
  private remaining = 0

  constructor(scene: T.Scene) {
    const body = new T.Mesh(rocketGeometry, mat.steel)
    body.position.y = -.24
    this.flame.position.y = -.81
    this.flame.rotation.z = Math.PI
    this.group.add(body, this.flame)
    this.group.visible = false
    scene.add(this.group)
  }

  get active() { return this.group.visible }

  launch(from: T.Vector3, target: T.Vector3) {
    this.position.copy(from)
    this.direction.copy(target).sub(from)
    this.remaining = this.direction.length()
    this.direction.normalize()
    this.group.quaternion.setFromUnitVectors(UP, this.direction)
    this.group.position.copy(this.position)
    this.group.visible = true
  }

  step(dt: number, level: Facility, impact: (point: T.Vector3, solid: Solid | null) => void) {
    if (!this.active) return
    const distance = Math.min(this.remaining, 16 * dt)
    const ray = new T.Ray(this.position, this.direction)
    const wall = level.firstHit(ray, distance)
    this.position.addScaledVector(this.direction, wall?.distance ?? distance)
    this.remaining -= distance
    if (wall || this.remaining <= 0) {
      this.reset()
      impact(this.position, wall?.solid ?? null)
    } else {
      this.group.position.copy(this.position)
      this.flame.scale.y = .7 + Math.sin(this.remaining * 36) ** 2 * .55
    }
  }

  reset() { this.group.visible = false }
}

export class Shockwave {
  private ring = new T.Mesh(new T.RingGeometry(.938, 1, 100), new T.MeshBasicMaterial({
    color: 0xff83ec, side: T.DoubleSide, transparent: true, opacity: .88, depthWrite: false,
  }))
  private readonly maxRadius = Math.hypot(zones[4].width, zones[4].near - zones[4].far)
  private radius = 0
  private hit = false

  constructor(scene: T.Scene) {
    this.ring.rotation.x = -Math.PI / 2
    this.ring.visible = false
    scene.add(this.ring)
  }

  launch(origin: T.Vector3) {
    this.radius = .65; this.hit = false
    this.ring.position.set(origin.x, .056, origin.z)
    this.ring.scale.setScalar(this.radius)
    this.ring.visible = true
  }

  step(dt: number, player: T.Vector3, inArena: boolean, onHit: (origin: T.Vector3) => void) {
    if (!this.ring.visible) return
    const previous = this.radius
    this.radius += 9.3 * dt
    const distance = Math.hypot(player.x - this.ring.position.x, player.z - this.ring.position.z)
    if (!this.hit && inArena && player.y < .39 && distance >= previous * .938 - .21 && distance <= this.radius + .21) {
      this.hit = true; onHit(this.ring.position)
    }
    this.ring.scale.setScalar(this.radius)
    if (this.radius > this.maxRadius) this.reset()
  }

  reset() { this.ring.visible = false }
}

export class EyeLaser {
  readonly warning = new T.Group()
  private path = new T.Mesh(new T.BoxGeometry(1, .015, 1), mat.red)
  private target = new T.Mesh(new T.RingGeometry(.42, .47, 40), new T.MeshBasicMaterial({ color: 0xff714a, side: T.DoubleSide }))
  private beam = new T.Mesh(new T.CylinderGeometry(.058, .058, 1, 10), mat.white)
  private glow = new T.Mesh(new T.CylinderGeometry(.115, .115, 1, 10),
    new T.MeshBasicMaterial({ color: 0xff3429, transparent: true, opacity: .45, depthWrite: false }))
  private impact = new T.Mesh(new T.SphereGeometry(.18, 10, 7), mat.amber)
  private start = new T.Vector3()
  private end = new T.Vector3()
  private aim = new T.Vector3()
  private ray = new T.Ray()
  private hull = new T.Box3()
  private contact = new T.Vector3()
  private damaged = false
  active = false
  firing = false

  constructor(scene: T.Scene) {
    this.target.rotation.x = -Math.PI / 2
    this.warning.add(this.path, this.target)
    scene.add(this.warning, this.beam, this.glow, this.impact)
    this.reset()
  }

  mark(origin: T.Vector3, player: T.Vector3) {
    this.reset()
    this.active = this.warning.visible = true
    const across = new T.Vector3(player.z - origin.z, 0, origin.x - player.x).normalize()
    const center = this.target.position.set(player.x, .048, player.z)
    const arena = zones[4]
    // Clip both ends at the walls while keeping the locked position on the stripe.
    const edge = (sign: number, out: T.Vector3) => {
      const dx = sign * across.x, dz = sign * across.z
      const xWall = (dx > 0 ? 1 : -1) * (arena.width / 2 - .15)
      const zWall = dz > 0 ? arena.near - .16 : arena.far + .16
      const span = Math.max(0, Math.min(3.4, dx ? (xWall - center.x) / dx : Infinity, dz ? (zWall - center.z) / dz : Infinity))
      out.copy(center).addScaledVector(across, span * sign)
    }
    edge(-1, this.start); edge(1, this.end)
    this.path.position.lerpVectors(this.start, this.end, .5)
    this.path.scale.set(.095, 1, this.start.distanceTo(this.end))
    this.path.rotation.y = Math.atan2(across.x, across.z)
  }

  sweep(progress: number, origin: T.Vector3, level: Facility, player: T.Vector3, eye: number) {
    this.firing = true
    this.aim.lerpVectors(this.start, this.end, progress)
    this.ray.origin.copy(origin)
    this.ray.direction.copy(this.aim).sub(origin).normalize()
    const distance = level.ray(this.ray, origin.distanceTo(this.aim))
    this.ray.at(distance, this.impact.position)
    this.impact.visible = true
    for (const mesh of [this.beam, this.glow]) {
      mesh.visible = true
      mesh.position.lerpVectors(origin, this.impact.position, .5)
      mesh.quaternion.setFromUnitVectors(UP, this.ray.direction)
      mesh.scale.y = distance
    }
    this.hull.min.set(player.x - .34, player.y, player.z - .34)
    this.hull.max.set(player.x + .34, player.y + eye + .15, player.z + .34)
    if (this.damaged || !this.ray.intersectBox(this.hull, this.contact) || origin.distanceTo(this.contact) > distance + .001) return false
    this.damaged = true
    return true
  }

  reset() {
    this.active = this.firing = this.damaged = false
    this.warning.visible = this.beam.visible = this.glow.visible = this.impact.visible = false
  }
}
