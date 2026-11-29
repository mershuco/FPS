import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const cube = new T.BoxGeometry(1, 1, 1)
const tube = new T.CylinderGeometry(1, 1, 1, 16)
export type Solid = { mesh: T.Mesh; bounds: T.Box3; cover?: T.Group }
type Shutter = { mesh: T.Group; solid: Solid; opened: boolean; travel: number; pace: number }
export type Door = Shutter & { z: number; name: string; released: boolean; locked: boolean }
export type EnemyKind = 'guard' | 'runner' | 'turret' | 'drone' | 'sentinel' | 'boss'
export const bossBays = [-1, 1].map(side => ({ side, x: side * 9.5, z: side < 0 ? -64.7 : -65.8 }))
export const DRONE_HEIGHT = 2.58
export type Zone = { label: string; near: number; far: number; width: number }
export const zones: Zone[] = [
  { label: '진입실', near: 3, far: -7, width: 8 },
  { label: '제1 냉각실', near: -7, far: -21, width: 12 },
  { label: '중앙 냉각실', near: -21, far: -41, width: 18 },
  { label: '정비 통로', near: -41, far: -51, width: 7.2 },
  { label: '최종 제어실', near: -51, far: -73, width: 19 },
  { label: '비상 탈출실', near: -73, far: -80, width: 6 },
]
export const spawns: [EnemyKind, number, number, number, boolean?][] = [
  ['guard', -4.9, -19.25, 1], ['guard', 4.92, -20.37, 1],
  ['runner', -.15, -13.4, 1], ['drone', .49, -17.4, 1],
  ['guard', -7.37, -29.45, 2], ['guard', 6.75, -31.06, 2], ['guard', -7.23, -36.95, 2],
  ['runner', -.48, -30.2, 2], ['runner', 7.35, -32.76, 2],
  ['drone', -6.78, -38.21, 2], ['drone', 6.93, -38.48, 2], ['sentinel', -.59, -39.01, 2],
  ['runner', 1.15, -46.12, 3], ['guard', 1.58, -49.74, 3],
  ['drone', -1.32, -49.0, 3], ['turret', -1.65, -49.72, 3],
  ['boss', 0, -66.6, 4],
  ['guard', -4.96, -68.05, 4, true], ['guard', 4.95, -68.05, 4, true],
  ['runner', -7.84, -71.72, 4, true], ['drone', 7.87, -71.7, 4, true],
]

function texture(color: number, kind: 'metal' | 'floor' | 'hazard' = 'metal') {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  let seed = color
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0'); ctx.fillRect(0, 0, 64, 64)
  if (kind === 'hazard') {
    ctx.fillStyle = '#1c2421'
    for (let y = 0; y < 64; y += 2) for (let x = -64; x < 64; x += 16) ctx.fillRect(x + y, y, 7, 2)
  }
  for (let i = 0; i < 390; i++) {
    ctx.fillStyle = random() > .52 ? 'rgba(213,226,206,.10)' : 'rgba(3,14,13,.18)'
    ctx.fillRect(random() * 64 | 0, random() * 64 | 0, 1 + (random() * 4 | 0), 1 + (random() * 3 | 0))
  }
  if (kind !== 'hazard') {
    ctx.strokeStyle = '#00110e58'; ctx.strokeRect(0, 0, 64, 64)
    ctx.strokeStyle = '#dbfbdb22'; ctx.strokeRect(1, 1, 62, 62)
    for (const x of [4, 57]) for (const y of [4, 57]) {
      ctx.fillStyle = '#06120e61'; ctx.fillRect(x, y, 3, 3)
    }
    if (kind === 'floor') {
      ctx.fillStyle = '#08231d5c'; ctx.fillRect(3, 51, 9, 2); ctx.fillRect(51, 11, 9, 2)
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.NearestFilter
  map.minFilter = T.NearestMipmapLinearFilter
  return map
}
const metal = (color: number, kind?: 'metal' | 'floor' | 'hazard') =>
  new T.MeshStandardMaterial({ map: texture(color, kind), roughness: .87, metalness: .22 })
export const mat = {
  floor: metal(0x526560, 'floor'), wall: metal(0x516861), ceiling: metal(0x334741), dark: metal(0x25332f),
  steel: metal(0x63756a), trim: metal(0x303f37), yellow: metal(0xa38539), hazard: metal(0xb89b48, 'hazard'),
  black: metal(0x1c2420), pale: metal(0x8e9471),
  fatigues: metal(0x5c6950), vest: metal(0x817853),
  skin: new T.MeshStandardMaterial({ color: 0xbf9175, roughness: .91 }),
  cyan: new T.MeshBasicMaterial({ color: 0x8cf7e1 }),
  water: new T.MeshStandardMaterial({ color: 0x51d7c5, emissive: 0x1a8a81, emissiveIntensity: 1.18, roughness: .45 }),
  red: new T.MeshBasicMaterial({ color: 0xff7951 }),
  violet: new T.MeshBasicMaterial({ color: 0xff7ce8 }),
  amber: new T.MeshBasicMaterial({ color: 0xf3bd66 }),
  dim: new T.MeshBasicMaterial({ color: 0x7e3527 }),
  white: new T.MeshBasicMaterial({ color: 0xe1e7d8 }),
}
export function box(parent: T.Object3D, m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new T.Mesh(cube, m)
  mesh.position.set(x, y, z); mesh.scale.set(w, h, d); parent.add(mesh)
  return mesh
}
function cylinder(parent: T.Object3D, m: T.Material, x: number, y: number, z: number, r: number, h: number) {
  const mesh = new T.Mesh(tube, m)
  mesh.position.set(x, y, z); mesh.scale.set(r, h, r); parent.add(mesh)
  return mesh
}
function sign(parent: T.Object3D, label: string, code: string, x: number, y: number, z: number, w = 3.35) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112
  const g = c.getContext('2d')!
  g.fillStyle = '#1e342e'; g.fillRect(0, 0, 512, 112)
  g.fillStyle = '#90d9c9'; g.fillRect(7, 9, 4, 94); g.fillRect(414, 0, 98, 112)
  g.fillStyle = '#73a698'; g.fillRect(24, 88, 171, 2); g.fillRect(24, 18, 57, 2)
  g.font = 'bold 42px sans-serif'; g.fillStyle = '#e1e9d7'; g.fillText(label, 24, 72)
  g.font = 'bold 46px monospace'; g.fillStyle = '#203a33'; g.fillText(code, 432, 72)
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter
  box(parent, mat.black, x, y, z, w + .14, .86, .09)
  const plane = new T.Mesh(new T.PlaneGeometry(w, .74), new T.MeshBasicMaterial({ map: t }))
  plane.position.set(x, y, z + .051); parent.add(plane)
}
export class Facility {
  group = new T.Group()
  solids: Solid[] = []
  doors: Door[] = []
  sideShutters: Shutter[] = []
  bossEmitters: { muzzle: T.Vector3; lamp: T.Mesh }[] = []
  lights: T.PointLight[] = []
  panel = new T.Vector3(2.65, 1.25, -38.32)
  exit = new T.Vector3(0, 1.15, -78.05)
  relay = new T.Vector3(-5.25, 1.25, -32)
  panelLamp: T.Mesh
  relayLamp: T.Mesh
  exitLamp: T.Mesh
  private exitDoors: T.Group[] = []
  pickups: T.Group[] = []
  navigationVersion = 0
  constructor() {
    for (const room of zones) this.room(room)
    this.solid(mat.wall, 0, 2.5, 3.15, 8.3, 5, .3)
    this.escapeHatch()
    this.portal(-7, 12, '제1 냉각실', '01', '문 열기')
    this.portal(-21, 18, '중앙 냉각실', '02', '문 열기')
    this.portal(-41, 18, '정비 통로', '03', '정비 통로 개방')
    this.portal(-51, 19, '최종 제어실', '04', '제어실 진입')
    this.portal(-73, 19, '비상 탈출실', '05', '탈출실 개방')

    for (const bay of bossBays) this.reinforcementBay(bay.side, bay.x, bay.z)
    for (const side of [-1, 1]) for (const z of [-57.4, -68.7]) {
      const mount = new T.Group(); this.group.add(mount)
      box(mount, mat.dark, side * 9.32, 1.35, z, .3, .54, .74)
      box(mount, mat.steel, side * 9.12, 1.35, z, .28, .36, .48)
      const lamp = box(mount, mat.dim, side * 8.965, 1.35, z, .04, .21, .3)
      this.bossEmitters.push({ muzzle: new T.Vector3(side * 8.88, 1.35, z), lamp })
    }
    this.divider(0, -11.05, 3.2, 2.6)
    this.divider(-.1, -25.4, 2.45, 2.73)
    this.divider(.85, -44.15, 2.2, 2.38)
    this.divider(-1.35, -47.45, 1.7, 2.35)
    this.divider(0, -54.5, 2.8, 2.65)
    this.crate(2.1, -56.35, 1.5, 1.25)
    this.tank(-4.45, -17.6, 1, 3.65)
    this.tank(4.7, -18.93, .88, 3.6)
    this.crate(-3.65, -13.1, 1.7, 1.2); this.crate(3.1, -15.2, 1.85, 1.3)
    this.tank(-6.25, -27.3, 1.33, 3.9)
    this.tank(5.4, -28.7, 1.35, 4.2)
    this.tank(-6.25, -35.3, 1.23, 3.95)
    this.tank(6.1, -36.1, 1.3, 3.95)
    this.crate(-3.75, -31.5, 2.1, 1.3); this.crate(4.1, -33.6, 2.3, 1.32)
    this.crate(-3.4, -38.7, 2.15, 1.4); this.crate(3.55, -25.75, 1.85, 1.32)
    this.relayLamp = this.terminal(this.relay, mat.amber)
    this.panelLamp = this.terminal(this.panel, mat.dim)
    this.exitLamp = this.terminal(this.exit, mat.amber)
    sign(this.group, '우회 전원', 'A', this.relay.x, 1.63, this.relay.z - .34, 1.31)
    sign(this.group, '냉각 제어', 'B', this.panel.x, 1.63, this.panel.z - .34, 1.31)
    for (const [x, z] of [[-3.7, -58.3], [3.7, -58.3], [-4.8, -66.4], [4.8, -66.4]]) this.pillar(x, z)
    this.crate(-6.5, -62, 2.5, 1.4); this.crate(6.6, -62, 2.5, 1.4)
    this.crate(-5.6, -69.8, 2.5, 1.31); this.crate(5.6, -69.8, 2.5, 1.31)
    this.tank(-7.6, -70.3, .85, 3.2); this.tank(7.6, -70.3, .85, 3.2)

    box(this.group, mat.dark, -2.75, 2.15, -6.81, 1.45, .9, .2)
    box(this.group, mat.water, -2.75, 2.15, -6.69, 1.19, .63, .12)
    for (const x of [-3.16, -2.75, -2.34]) box(this.group, mat.steel, x, 2.15, -6.59, .065, .68, .075)
    this.batchSurfaces()
    this.group.updateMatrixWorld(true)
  }
  escapeHatch() {
    const z = -80.15
    this.solid(mat.wall, 0, 4.02, z, 6.3, 1.96, .38)
    for (const side of [-1, 1]) {
      this.solid(mat.wall, side * 2.24, 1.55, z, 1.82, 3.1, .38)
      box(this.group, mat.steel, side * 1.36, 1.56, z + .19, .19, 3.14, .22)
      box(this.group, mat.cyan, side * 1.36, 2.14, z + .312, .048, .83, .026)
      box(this.group, mat.dark, side * 1.52, 1.51, z - .93, .24, 3.05, 1.57)
      const leaf = new T.Group()
      this.exitDoors.push(leaf); this.group.add(leaf)
      box(leaf, mat.dark, 0, 1.54, z, 1.34, 3.08, .13)
      box(leaf, mat.steel, 0, 1.58, z + .072, 1.18, 2.73, .076)
      box(leaf, mat.hazard, 0, .83, z + .119, .96, .28, .037)
    }
    // Keep the mission boundary at the hatch when player movement is enabled.
    this.solid(mat.dark, 0, 1.55, z, 2.66, 3.1, .19).visible = false
    box(this.group, mat.hazard, 0, .008, z + .29, 2.64, .019, .36)
    box(this.group, mat.trim, 0, -.05, z - .91, 3.08, .12, 1.85)
    box(this.group, mat.ceiling, 0, 3.105, z - .92, 3.29, .22, 1.84)
    box(this.group, mat.cyan, 0, 2.98, z - .85, 2.12, .045, .19)
    this.light(0xb4def2, 24, 12, .2, 2.69, z - 1.58)
    this.light(0xaccdc3, 15, 8.4, -1.3, 3.9, -76.8)
    sign(this.group, '외부 비상구', '06', 0, 3.64, z + .23, 2.64)
    this.escapeExterior()
    this.setEscapeHatch(0)
  }
  escapeExterior() {
    const ground = metal(0x575349, 'floor')
    const track = metal(0x575c5a, 'floor')
    const fence = new T.MeshStandardMaterial({ color: 0x778a80, roughness: .93 })
    box(this.group, ground, 0, -.18, -103.2, 72, .32, 47)
    box(this.group, track, 0, -.015, -96, 6.7, .05, 32)
    for (const x of [-2.87, 2.87]) {
      for (let i = 0; i < 10; i++) box(this.group, mat.yellow, x, .013, -81.92 - i * 2.84, .081, .018, 1.23)
    }
    for (const side of [-1, 1]) {
      box(this.group, mat.wall, side * 2.2, .3, -87.15, .68, .6, .92)
      box(this.group, mat.steel, side * 1.97, 1.97, -87.14, .21, 3.62, .46)
      box(this.group, mat.amber, side * 1.97, 3.53, -87.14, .29, .15, .38)
      this.light(0xffca81, 16, 10, side * 1.91, 3.48, -87.17)
      for (const y of [.32, 1.13, 2.02, 2.34]) box(this.group, fence, side * 7.64, y, -87.21, 11.2, .05, .047)
      for (let i = 0; i < 20; i++) {
        const x = side * (2.23 + i * .56)
        box(this.group, fence, x, 1.3, -87.21, i % 5 === 0 ? .086 : .032, 2.11, .049)
      }
      const pole = side * 5.85
      box(this.group, mat.steel, pole, 2.38, -83.22, .14, 4.76, .14)
      box(this.group, mat.white, pole, 4.64, -83.31, .27, .138, .18)
      box(this.group, mat.dark, pole, 4.767, -83.31, .4, .094, .27)
      this.light(0xa7cfee, 38, 17, pole, 4.4, -83.52)
    }
    const hillGeometry = new T.ConeGeometry(1, 1, 5)
    for (const [x, z, width, height, depth, color] of [
      [-16, -116, 13, 11, 7, 0x263742], [-3.3, -121, 16, 8, 8, 0x253340],
      [13.4, -115, 14, 9, 7, 0x2b4046], [22.3, -124, 12, 12, 8, 0x223039],
      [-22, -108, 9, 6, 5, 0x394b47], [19, -108, 8, 6.1, 6, 0x344749],
    ]) {
      const hill = new T.Mesh(hillGeometry, new T.MeshStandardMaterial({ color, roughness: 1, flatShading: true }))
      hill.position.set(x, height / 2 - .25, z); hill.scale.set(width, height, depth)
      hill.rotation.y = x * .21; this.group.add(hill)
    }
    const moon = new T.Mesh(new T.SphereGeometry(.94, 16, 12), new T.MeshBasicMaterial({ color: 0xc9dfec, fog: false }))
    moon.position.set(-16, 12, -122); this.group.add(moon)
  }
  setEscapeHatch(progress: number) {
    for (const [index, leaf] of this.exitDoors.entries()) {
      leaf.position.x = (index === 0 ? -1 : 1) * (.666 + progress * 1.36)
    }
  }
  batchSurfaces() {
    this.group.updateMatrixWorld(true)
    const batches = new Map<string, T.Mesh[]>()
    for (const child of [...this.group.children]) {
      if (!(child instanceof T.Mesh) || !child.visible || !(child.material instanceof T.Material) || !child.material.visible ||
          child === this.panelLamp || child === this.relayLamp || child === this.exitLamp) continue
      const room = zones.findIndex(zone => child.position.z <= zone.near && child.position.z > zone.far)
      const key = room + ':' + child.material.uuid
      const batch = batches.get(key) ?? []
      batch.push(child)
      batches.set(key, batch)
    }
    for (const batch of batches.values()) {
      if (batch.length < 3) continue
      const parts = batch.map(mesh => mesh.geometry.clone().applyMatrix4(mesh.matrix))
      const geometry = mergeGeometries(parts)
      for (const part of parts) part.dispose()
      if (!geometry) continue
      const mesh = new T.Mesh(geometry, batch[0].material)
      this.group.add(mesh)
      for (const old of batch) this.group.remove(old)
    }
  }
  solid(m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, parent = this.group) {
    const mesh = box(parent, m, x, y, z, w, h, d)
    this.solids.push({ mesh, cover: parent === this.group ? undefined : parent, bounds: new T.Box3(
      new T.Vector3(x - w / 2, y - h / 2, z - d / 2), new T.Vector3(x + w / 2, y + h / 2, z + d / 2)) })
    return mesh
  }
  light(color: number, intensity: number, distance: number, x: number, y: number, z: number, parent = this.group) {
    const lamp = new T.PointLight(color, intensity, distance, 1.65)
    lamp.position.set(x, y, z); parent.add(lamp); this.lights.push(lamp); return lamp
  }
  room({ width, near, far }: Zone) {
    const half = width / 2, depth = near - far, z = (near + far) / 2
    this.solid(mat.dark, 0, -.15, z, width, .22, depth)
    this.solid(mat.ceiling, 0, 5.05, z, width, .16, depth)
    for (const side of [-1, 1]) {
      const bay = bossBays.find(item => item.x === side * half && item.z < near && item.z > far)
      const segments = bay ? [[far, bay.z - 1.9], [bay.z + 1.9, near]] : [[far, near]]
      for (const [from, to] of segments) {
        const center = (from + to) / 2
        this.solid(mat.wall, side * half, 2.5, center, .25, 5, to - from)
        box(this.group, mat.dark, side * (half - .2), .18, center, .32, .36, to - from)
        box(this.group, mat.trim, side * (half - .14), 1.52, center, .09, .045, to - from)
      }
      box(this.group, mat.steel, side * (half - .19), 4.54, z, .17, .34, depth)
      box(this.group, mat.yellow, side * (half - .36), 4.54, z, .12, .11, depth)
    }
    for (let x = -half; x < half - .01; x += 2) for (let tz = far; tz < near - .01; tz += 2) {
      const w = Math.min(half - x, 2), d = Math.min(near - tz, 2)
      box(this.group, mat.floor, x + w / 2, -.034, tz + d / 2, w - .01, .06, d - .01)
    }
    for (const x of [-1.77, 1.77]) {
      for (let tz = far; tz < near - .01; tz += 2) {
        const d = Math.min(near - tz, 2)
        box(this.group, mat.yellow, x, .005, tz + d / 2, .065, .012, d - .12)
      }
    }
    for (let p = near - 2.25; p > far + 1; p -= 4.6) {
      box(this.group, mat.dark, 0, 4.83, p, width, .28, .32)
      box(this.group, mat.steel, 0, 4.68, p, 2.75, .15, .37)
      box(this.group, mat.cyan, 0, 4.594, p, 2.3, .035, .22)
      for (const side of [-1, 1]) {
        if (bossBays.some(bay => bay.x === side * half && Math.abs(p - bay.z) < 2.15)) continue
        box(this.group, mat.trim, side * (half - .2), 2.57, p, .29, 4.74, .37)
        box(this.group, mat.cyan, side * (half - .37), 2.37, p, .055, .61, .13)
      }
      this.light(0xa4e7d4, width > 10 ? 15 : 9, 10, 0, 4.32, p)
    }
  }
  portal(z: number, width: number, name: string, code: string, action: string) {
    const opening = 3.24
    const wing = (width - opening) / 2
    for (const side of [-1, 1]) {
      this.solid(mat.wall, side * (wing + opening) / 2, 2.5, z, wing, 5, .29)
      box(this.group, mat.steel, side * 1.73, 1.48, z + .06, .3, 2.96, .46)
      box(this.group, mat.cyan, side * 1.62, 1.71, z + .312, .058, 2.37, .036)
      box(this.group, mat.dark, side * (wing + opening) / 2, 1.57, z + .16, wing - .42, .045, .045)
      box(this.group, mat.dark, side * (wing + opening) / 2, 3.14, z + .16, wing - .42, .045, .045)
    }
    this.solid(mat.wall, 0, 4.0, z, opening, 2, .29)
    box(this.group, mat.dark, 0, 2.95, z + .08, 3.7, .24, .45)
    box(this.group, mat.hazard, 0, .012, z + .42, 3.55, .016, .28)
    sign(this.group, name, code, 0, 3.7, z + .26)
    this.light(0x67cbbb, 14, 7, 0, 3.05, z + 1.5)
    const mesh = new T.Group(); mesh.position.z = z
    this.group.add(mesh)
    const slab = box(mesh, mat.dark, 0, 1.49, 0, 3.2, 2.98, .22)
    for (const side of [-1, 1]) {
      box(mesh, mat.steel, side * .81, 1.42, .12, 1.42, 2.53, .07)
      box(mesh, mat.trim, side * .81, 2.07, .165, .95, .38, .035)
      box(mesh, mat.hazard, side * .82, .24, .17, 1.36, .18, .032)
    }
    box(mesh, mat.amber, .04, 1.34, .18, .095, .38, .03)
    const solid = { mesh: slab, bounds: new T.Box3(new T.Vector3(-1.6, 0, z - .11), new T.Vector3(1.6, 2.98, z + .11)) }
    this.solids.push(solid); this.doors.push({ mesh, solid, z, opened: false, released: false, locked: false, travel: 3.06, pace: 4.15, name: action })
  }
  reinforcementBay(side: number, x: number, z: number) {
    const center = x + side * 1.64
    this.solid(mat.wall, x, 4.05, z, .25, 1.9, 3.8)
    this.solid(mat.dark, center, -.13, z, 3.3, .22, 3.8)
    box(this.group, mat.floor, center, -.034, z, 3.3, .06, 3.8)
    this.solid(mat.wall, x + side * 3.3, 2.5, z, .25, 5, 3.8)
    this.solid(mat.ceiling, center, 5.05, z, 3.3, .16, 3.8)
    for (const offset of [-1.9, 1.9]) {
      this.solid(mat.wall, center, 2.5, z + offset, 3.3, 5, .25)
      box(this.group, mat.amber, x - side * .28, 1.92, z + offset, .08, 1.66, .075)
    }
    box(this.group, mat.hazard, x - side * .1, .012, z, .62, .02, 3.78)
    const mesh = new T.Group(); mesh.position.set(x, 0, z); this.group.add(mesh)
    const slab = box(mesh, mat.steel, 0, 1.55, 0, .25, 3.1, 3.79)
    for (const y of [.35, 1.48, 2.72]) box(mesh, mat.dark, -side * .15, y, 0, .08, .14, 3.79)
    box(mesh, mat.hazard, -side * .21, 1.62, 0, .04, .26, 2.8)
    const solid = {
      mesh: slab,
      bounds: new T.Box3(new T.Vector3(x - .125, 0, z - 1.895), new T.Vector3(x + .125, 3.1, z + 1.895)),
    }
    this.solids.push(solid)
    this.sideShutters.push({ mesh, solid, opened: false, travel: 3.18, pace: 2.25 })
    this.light(0xff9c55, 17, 7.8, center, 2.7, z)
  }
  coverGroup(z: number) {
    if (z > zones[4].near || z < zones[4].far) return this.group
    const group = new T.Group()
    this.group.add(group)
    return group
  }
  divider(x: number, z: number, w: number, h: number) {
    const parent = this.coverGroup(z)
    this.solid(mat.dark, x, h / 2, z, w, h, .46, parent)
    box(parent, mat.steel, x, h - .19, z, w + .085, .26, .53)
    box(parent, mat.hazard, x, .33, z + .235, w * .82, .17, .025)
    for (const side of [-1, 1]) {
      box(parent, mat.steel, x + side * (w / 2 - .085), h / 2, z, .17, h, .52)
      box(parent, mat.cyan, x + side * (w / 2 - .09), h - .65, z + .27, .04, .33, .035)
    }
  }
  tank(x: number, z: number, r: number, h: number) {
    const parent = this.coverGroup(z)
    this.solid(mat.dark, x, h / 2, z, r * 1.58, h, r * 1.58, parent).material = new T.MeshBasicMaterial({ visible: false })
    cylinder(parent, mat.dark, x, .17, z, r * 1.18, .34)
    cylinder(parent, mat.steel, x, .45, z, r * 1.02, .53)
    cylinder(parent, mat.water, x, h * .5, z, r * .96, h - .98)
    for (const [y, size] of [[.78, .19], [h - 1.04, .16], [h - .37, .23], [h - .15, .26]]) {
      cylinder(parent, mat.dark, x, y, z, r * 1.015, size)
    }
    cylinder(parent, mat.steel, x, h - .31, z, r * .93, .48)
    cylinder(parent, mat.dark, x, (5 + h) / 2, z, r * .28, 5 - h)
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3
      const bx = x + Math.sin(a) * r * .99, bz = z + Math.cos(a) * r * .99
      const brace = box(parent, mat.steel, bx, h / 2, bz, .12, h - .57, .16)
      brace.rotation.y = a
      const meter = box(parent, mat.cyan, bx + Math.sin(a) * .095, h * .39, bz + Math.cos(a) * .095, .05, h * .30, .028)
      meter.rotation.y = a
    }
    this.light(0x47e7c5, 19, 8.3, x, 2.38, z + r * 1.48, parent)
    this.light(0x40cbbb, 11, 6, x + (x < 0 ? r : -r), 1.03, z, parent)
  }
  crate(x: number, z: number, w: number, d: number) {
    const parent = this.coverGroup(z)
    this.solid(mat.yellow, x, .55, z, w, 1.1, d, parent)
    for (const y of [.105, .97]) box(parent, mat.steel, x, y, z, w + .04, .094, d + .04)
    for (const q of [-1, 1]) {
      box(parent, mat.dark, x + q * w * .35, .55, z, .105, 1.13, d + .05)
    }
    const hazard = box(parent, mat.hazard, x, .76, z + d / 2 + .012, w * .48, .155, .026)
    hazard.userData.detail = true
    box(parent, mat.dark, x, 1.107, z, w * .3, .025, d * .37)
  }
  pillar(x: number, z: number) {
    const parent = this.coverGroup(z)
    this.solid(mat.steel, x, 2.5, z, 1.31, 5, 1.28, parent)
    for (const y of [.3, 2.45, 4.56]) box(parent, mat.dark, x, y, z, 1.35, .25, 1.32)
    box(parent, mat.hazard, x, 1.2, z + .6, .9, .34, .05)
    box(parent, mat.cyan, x, 2.86, z + .61, .1, .54, .05)
  }
  terminal(pos: T.Vector3, light: T.Material) {
    this.solid(mat.dark, pos.x, .56, pos.z, .82, 1.12, .65)
    box(this.group, mat.steel, pos.x, 1.04, pos.z, 1.12, .25, .79).rotation.x = -.20
    const lamp = box(this.group, light, pos.x, 1.177, pos.z + .07, .72, .03, .42)
    lamp.rotation.x = -.2
    box(this.group, mat.hazard, pos.x, .68, pos.z + .34, .52, .14, .04)
    return lamp
  }
  dropHealth(x: number, z: number) {
    const mesh = new T.Group(); mesh.position.set(x, .15, z); this.group.add(mesh)
    box(mesh, mat.dark, 0, 0, 0, .57, .23, .45)
    box(mesh, mat.cyan, 0, .108, 0, .43, .05, .34)
    box(mesh, mat.red, 0, .136, 0, .095, .022, .275)
    box(mesh, mat.red, 0, .136, 0, .275, .022, .095)
    this.pickups.push(mesh)
  }
  step(dt: number) {
    for (const door of [...this.doors, ...this.sideShutters]) {
      const { mesh, solid } = door
      const target = door.opened ? door.travel : 0
      if (mesh.position.y === target) continue
      const delta = T.MathUtils.clamp(target - mesh.position.y, -dt * door.pace, dt * door.pace)
      mesh.position.y += delta; solid.bounds.min.y += delta; solid.bounds.max.y += delta
      mesh.updateMatrixWorld(true)
    }
  }
  reset() {
    for (const door of [...this.doors, ...this.sideShutters]) {
      const { mesh, solid } = door
      solid.bounds.max.y -= mesh.position.y
      solid.bounds.min.y = 0; mesh.position.y = 0; door.opened = false; mesh.updateMatrixWorld(true)
    }
    for (const door of this.doors) {
      door.released = false
      door.locked = false
    }
    for (const { cover } of this.solids) if (cover) cover.visible = true
    this.navigationVersion++
    this.setEmitters(false); this.setEscapeHatch(0)
    for (const item of this.pickups) item.removeFromParent()
    this.pickups.length = 0
    this.relayLamp.material = mat.amber; this.panelLamp.material = mat.dim; this.exitLamp.material = mat.amber
  }
  blocked(x: number, z: number, bottom: number, height: number, radius: number) {
    return this.solids.some(({ bounds: b, cover }) =>
      cover?.visible !== false && bottom + height > b.min.y && bottom < b.max.y &&
      x + radius > b.min.x && x - radius < b.max.x && z + radius > b.min.z && z - radius < b.max.z)
  }
  firstHit(ray: T.Ray, max: number) {
    let distance = max, solid: Solid | undefined
    const point = new T.Vector3()
    for (const candidate of this.solids) {
      if (candidate.cover?.visible === false || !ray.intersectBox(candidate.bounds, point)) continue
      const depth = point.distanceTo(ray.origin)
      if (depth < distance) { distance = depth; solid = candidate }
    }
    return solid ? { solid, distance } : null
  }
  ray(ray: T.Ray, max: number) { return this.firstHit(ray, max)?.distance ?? max }
  setEmitters(active: boolean) {
    for (const { lamp } of this.bossEmitters) lamp.material = active ? mat.violet : mat.dim
  }
  destroy(solid: Solid) {
    if (!solid.cover?.visible) return false
    solid.cover.visible = false
    this.navigationVersion++
    return true
  }
}
