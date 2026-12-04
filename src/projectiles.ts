import * as T from 'three'
import { box, mat, zones, type Facility, type Solid } from './world'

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
  muzzleOffset: T.Vector3
  muzzleBlend: number
}

export class EnemyBolts {
  private pool: Bolt[] = []
  constructor(scene: T.Scene) {
    for (let i = 0; i < 96; i++) {
      const mesh = new T.Mesh(geometry, mat.amber)
      mesh.visible = false
      scene.add(mesh)
      this.pool.push({ mesh, position: new T.Vector3(), direction: new T.Vector3(), kind: 'standard', damage: 0, time: 0,
        muzzleOffset: new T.Vector3(), muzzleBlend: 0 })
    }
  }
  launch(from: T.Vector3, direction: T.Vector3, kind: BoltKind, damage: number, visibleMuzzle?: T.Vector3) {
    const bolt = this.pool.find(item => !item.mesh.visible)
    if (!bolt) return
    bolt.position.copy(from); bolt.direction.copy(direction).normalize()
    bolt.kind = kind; bolt.damage = damage; bolt.time = kind === 'seeking' ? 2.4 : 3.4
    const style = styles[kind]
    bolt.muzzleBlend = visibleMuzzle ? 1 : 0
    if (visibleMuzzle) bolt.muzzleOffset.copy(visibleMuzzle).sub(from).clampLength(0, .9)
    bolt.mesh.visible = true; bolt.mesh.material = style.color
    bolt.mesh.scale.set(style.size, style.length, style.size)
    this.draw(bolt)
  }
  private draw(bolt: Bolt) {
    bolt.mesh.position.copy(bolt.position).addScaledVector(bolt.direction, -styles[bolt.kind].length * .42)
    if (bolt.muzzleBlend > 0) bolt.mesh.position.addScaledVector(bolt.muzzleOffset, bolt.muzzleBlend)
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
        bolt.muzzleBlend = Math.max(0, bolt.muzzleBlend - dt * 10)
        this.draw(bolt)
      }
    }
  }
  reset() { for (const { mesh } of this.pool) mesh.visible = false }
}

const warningGeometry = new T.RingGeometry(.87, 1, 44)
const warningMaterial = new T.MeshBasicMaterial({ color: 0xff9864, side: T.DoubleSide, transparent: true, opacity: .72, depthWrite: false })
const warningDisc = new T.PlaneGeometry(2, 2)
function missileWarningMaterial() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.translate(64, 64)
  ctx.beginPath()
  ctx.arc(0, 0, 61, 0, Math.PI * 2)
  ctx.fillStyle = '#e53c1866'; ctx.fill()
  ctx.lineWidth = 5; ctx.strokeStyle = '#ff6233'; ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, 54, 0, Math.PI * 2)
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffe3a3'; ctx.stroke()
  ctx.lineWidth = 3; ctx.strokeStyle = '#fff2d3'
  for (let quarter = 0; quarter < 4; quarter++) {
    ctx.beginPath()
    ctx.moveTo(0, 26); ctx.lineTo(0, 48); ctx.stroke()
    ctx.rotate(Math.PI / 2)
  }
  ctx.beginPath()
  ctx.arc(0, 0, 15, 0, Math.PI * 2)
  ctx.stroke()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false })
}

export class GroundWarnings {
  private rings: { mesh: T.Mesh; radius: number; missile: boolean }[] = []
  private missileMaterial = missileWarningMaterial()
  constructor(scene: T.Scene) {
    for (let i = 0; i < 3; i++) {
      const mesh = new T.Mesh(warningGeometry, warningMaterial)
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; scene.add(mesh)
      this.rings.push({ mesh, radius: 0, missile: false })
    }
  }
  mark(index: number, x: number, z: number, radius: number, kind: 'standard' | 'missile' = 'standard') {
    const ring = this.rings[index], missile = kind === 'missile'
    ring.radius = radius; ring.missile = missile
    ring.mesh.geometry = missile ? warningDisc : warningGeometry
    ring.mesh.material = missile ? this.missileMaterial : warningMaterial
    ring.mesh.position.set(x, (missile ? .10 : .032) + .002 * index, z)
    ring.mesh.scale.setScalar(radius); ring.mesh.visible = true
  }
  pulse(now: number) {
    warningMaterial.opacity = .57 + Math.sin(now * 21) * .19
    this.missileMaterial.opacity = .93 + Math.sin(now * 16) * .07
  }
  missileThreatAt(player: T.Vector3) {
    return this.rings.some(({ mesh, radius, missile }) => missile && mesh.visible &&
      Math.hypot(player.x - mesh.position.x, player.z - mesh.position.z) <= radius)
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

const rocketBody = new T.CylinderGeometry(.22, .255, .86, 10)
const rocketNose = new T.ConeGeometry(.22, .34, 10)
const engineBand = new T.CylinderGeometry(.262, .262, .13, 10)
const flameGeometry = new T.ConeGeometry(.195, .78, 8)
const UP = new T.Vector3(0, 1, 0)

export class Rocket {
  private group = new T.Group()
  private flame = new T.Mesh(flameGeometry, mat.amber)
  private position = new T.Vector3()
  private direction = new T.Vector3()
  private remaining = 0
  private flightSpeed = 0

  constructor(scene: T.Scene, private speed = 16) {
    const body = new T.Mesh(rocketBody, mat.steel)
    body.position.y = -.77
    const nose = new T.Mesh(rocketNose, mat.red)
    nose.position.y = -.17
    const collar = new T.Mesh(engineBand, mat.amber)
    collar.position.y = -.49
    const nozzle = new T.Mesh(engineBand, mat.dark)
    nozzle.position.y = -1.21
    for (let i = 0; i < 4; i++) {
      const mount = new T.Group()
      mount.rotation.y = i * Math.PI / 2
      box(mount, mat.yellow, .255, -1.02, 0, .26, .32, .065)
      this.group.add(mount)
    }
    this.flame.position.y = -1.56
    this.flame.rotation.z = Math.PI
    this.group.add(body, nose, collar, nozzle, this.flame)
    this.group.visible = false
    scene.add(this.group)
  }

  get active() { return this.group.visible }

  launch(from: T.Vector3, target: T.Vector3, minimumFlightTime = 0) {
    this.position.copy(from)
    this.direction.copy(target).sub(from)
    this.remaining = this.direction.length()
    this.flightSpeed = minimumFlightTime > 0 ? Math.min(this.speed, this.remaining / minimumFlightTime) : this.speed
    this.direction.normalize()
    this.group.quaternion.setFromUnitVectors(UP, this.direction)
    this.group.position.copy(this.position)
    this.group.visible = true
  }

  step(dt: number, level: Facility, impact: (point: T.Vector3, solid: Solid | null) => void) {
    if (!this.active) return
    const distance = Math.min(this.remaining, this.flightSpeed * dt)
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

const waveSegments = 128
const waveFloor = new T.RingGeometry(.84, 1.012, waveSegments)
const waveCrest = new T.LatheGeometry([
  new T.Vector2(.964, 0), new T.Vector2(1.002, .05), new T.Vector2(.991, .15),
  new T.Vector2(.965, .255), new T.Vector2(.934, .32), new T.Vector2(.899, .37),
], waveSegments)
const waveFragment = new T.BoxGeometry(1, 1, 1)
const waveParticleMaterial = new T.MeshBasicMaterial({ color: 0xffc0f1, toneMapped: false })
const waveSamples = 56

function waveMaterial(vertical: boolean) {
  return new T.ShaderMaterial({
    defines: vertical ? { CREST: 1 } : {},
    fog: true, transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending, toneMapped: false,
    uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { elapsed: { value: 0 }, strength: { value: 1 } }]),
    vertexShader: `
      varying vec2 radial;
      varying float height;
      uniform float elapsed;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 point = position;
        #ifdef CREST
          radial = point.xz;
          float angle = atan(radial.y, radial.x);
          float ruffle = sin(angle * 19.0 + elapsed * 9.0) * 0.18
            + sin(angle * 37.0 - elapsed * 7.0) * 0.12;
          point.y *= 1.0 + ruffle;
        #else
          radial = point.xy;
        #endif
        height = position.y;
        vec4 mvPosition = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec2 radial;
      varying float height;
      uniform float elapsed;
      uniform float strength;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float radius = length(radial);
        float angle = atan(radial.y, radial.x);
        float current = sin(angle * 28.0 + elapsed * 10.0 + height * 30.0)
          * sin(angle * 43.0 - elapsed * 7.0);
        vec3 color = vec3(0.94, 0.065, 0.47);
        float alpha;
        #ifdef CREST
          float veil = (1.0 - smoothstep(0.12, 0.37, height)) * (0.50 + current * 0.22);
          float filament = smoothstep(0.48, 0.91, current) * (1.0 - smoothstep(0.23, 0.37, height));
          float ridge = smoothstep(0.13, 0.21, height) * (1.0 - smoothstep(0.23, 0.35, height));
          alpha = veil + filament * 0.39 + ridge * 0.17;
          color = mix(color, vec3(1.0, 0.51, 0.88), filament);
        #else
          float lip = smoothstep(0.925, 0.985, radius) * (1.0 - smoothstep(0.993, 1.012, radius));
          float trailSlope = (radius - 0.897) * 80.0;
          float tail = exp(-trailSlope * trailSlope) * (0.30 + current * 0.10);
          alpha = lip * 0.78 + tail;
          color = mix(color, vec3(1.0, 0.63, 0.9), lip);
        #endif
        gl_FragColor = vec4(color, alpha * strength);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

export class Shockwave {
  private ring = new T.Mesh(waveFloor, waveMaterial(false))
  private column = new T.Mesh(waveCrest, waveMaterial(true))
  private sparks = new T.InstancedMesh(waveFragment, waveParticleMaterial, waveSamples)
  private readonly maxRadius = Math.hypot(zones[4].width, zones[4].near - zones[4].far)
  private particle = new T.Object3D()
  private radius = 0
  private elapsed = 0
  private hit = false

  constructor(scene: T.Scene) {
    this.ring.rotation.x = -Math.PI / 2
    this.sparks.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.sparks.frustumCulled = false
    scene.add(this.ring, this.column, this.sparks)
    this.reset()
  }

  launch(origin: T.Vector3) {
    this.radius = .65; this.elapsed = 0; this.hit = false
    this.ring.position.set(origin.x, .056, origin.z)
    this.column.position.copy(this.ring.position).setY(.023)
    this.sparks.position.copy(this.ring.position).setY(.022)
    this.ring.visible = this.column.visible = this.sparks.visible = true
    this.renderFront()
  }

  step(dt: number, player: T.Vector3, inArena: boolean, onHit: (origin: T.Vector3) => void) {
    if (!this.ring.visible) return
    const previous = this.radius
    this.radius += 9.3 * dt
    this.elapsed += dt
    const distance = Math.hypot(player.x - this.ring.position.x, player.z - this.ring.position.z)
    if (!this.hit && inArena && player.y < .39 && distance >= previous * .938 - .21 && distance <= this.radius + .21) {
      this.hit = true; onHit(this.ring.position)
    }
    if (this.radius > this.maxRadius) this.reset()
    else this.renderFront()
  }

  private renderFront() {
    const radius = this.radius, time = this.elapsed
    const strength = 1 - .58 * T.MathUtils.smoothstep(radius, this.maxRadius * .77, this.maxRadius)
    this.ring.scale.setScalar(radius)
    this.column.scale.set(radius, Math.min(1, .55 + radius * .16), radius)
    for (const material of [this.ring.material, this.column.material]) {
      material.uniforms.elapsed.value = time
      material.uniforms.strength.value = strength
    }
    // The fragments lift off the floor behind the crest and fall back toward it.
    for (let i = 0; i < waveSamples; i++) {
      const angle = i * 2.399963 + time * .13
      const age = (time * 4.7 + i * .618034) % 1
      const distance = Math.max(.03, radius * (.961 - age * .061) - age * .25)
      const size = (.026 + .037 * (1 - age)) * strength
      this.particle.position.set(Math.cos(angle) * distance, .042 + Math.sin(age * Math.PI) * (.20 + (i % 4) * .047), Math.sin(angle) * distance)
      this.particle.rotation.set(age * Math.PI, -angle, age * 2)
      this.particle.scale.set(size, size * (1.5 + age), size * .65)
      this.particle.updateMatrix()
      this.sparks.setMatrixAt(i, this.particle.matrix)
    }
    this.sparks.instanceMatrix.needsUpdate = true
  }

  reset() {
    this.ring.visible = this.column.visible = this.sparks.visible = false
  }
}
