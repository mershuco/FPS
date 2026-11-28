import * as T from 'three'
import { mat, type Facility, type Solid } from './world'

export type BoltKind = 'standard' | 'heavy' | 'seeking'
const styles = {
  standard: { speed: 21, length: .62, size: .047, color: mat.amber, steer: 0 },
  heavy: { speed: 17.5, length: .75, size: .071, color: mat.red, steer: 0 },
  seeking: { speed: 11.5, length: .61, size: .091, color: mat.cyan, steer: 1.06 },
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
  detonate(explode: (position: T.Vector3, radius: number) => void) {
    for (const ring of this.rings) {
      if (ring.mesh.visible) explode(ring.mesh.position, ring.radius)
      ring.mesh.visible = false
    }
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
