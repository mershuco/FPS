import * as T from 'three'
import { zones, type Facility } from './world'

const spacing = .65
const room = zones[2]
const columns = Math.floor(room.width / spacing)
const rows = Math.floor((room.near - room.far) / spacing)
const cells = columns * rows
const arrowCount = 24

function arrowGeometry() {
  const shape = new T.Shape()
  shape.moveTo(0, .37)
  shape.lineTo(.27, -.06)
  shape.lineTo(.108, -.06)
  shape.lineTo(.108, -.34)
  shape.lineTo(-.108, -.34)
  shape.lineTo(-.108, -.06)
  shape.lineTo(-.27, -.06)
  shape.closePath()
  return new T.ShapeGeometry(shape).rotateX(-Math.PI / 2)
}

export class FloorGuide {
  private walkable = new Uint8Array(cells)
  private routes = new Map<T.Vector3, Int16Array>()
  private arrow = new T.Object3D()
  private fill: T.InstancedMesh
  private border: T.InstancedMesh
  private target: T.Vector3 | null = null
  private start = -1

  constructor(level: Facility) {
    for (let i = 0; i < cells; i++) {
      this.walkable[i] = Number(!level.blocked(this.x(i), this.z(i), 0, 1.8, .44))
    }
    const geometry = arrowGeometry()
    this.fill = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color: 0xf8cf62 }), arrowCount)
    this.border = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color: 0x272005 }), arrowCount)
    for (const mesh of [this.fill, this.border]) {
      mesh.count = 0; mesh.frustumCulled = false
      level.group.add(mesh)
    }
  }
  private x(cell: number) { return -room.width / 2 + (cell % columns + .5) * spacing }
  private z(cell: number) { return room.far + (Math.floor(cell / columns) + .5) * spacing }

  private nearest(x: number, z: number) {
    const column = T.MathUtils.clamp(Math.floor((x + room.width / 2) / spacing), 0, columns - 1)
    const row = T.MathUtils.clamp(Math.floor((z - room.far) / spacing), 0, rows - 1)
    const candidate = row * columns + column
    if (this.walkable[candidate]) return candidate
    let nearest = -1, best = Infinity
    for (let i = 0; i < cells; i++) {
      if (!this.walkable[i]) continue
      const distance = (x - this.x(i)) ** 2 + (z - this.z(i)) ** 2
      if (distance < best) { nearest = i; best = distance }
    }
    return nearest
  }

  private route(target: T.Vector3) {
    const cached = this.routes.get(target)
    if (cached) return cached
    const toward = new Int16Array(cells).fill(-1)
    const finish = this.nearest(target.x, target.z + .95)
    const queue = [finish]
    toward[finish] = finish
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i], column = cell % columns, row = Math.floor(cell / columns)
      for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (column + dx < 0 || column + dx >= columns || row + dz < 0 || row + dz >= rows) continue
        const neighbor = cell + dx + dz * columns
        if (!this.walkable[neighbor] || toward[neighbor] !== -1) continue
        if (dx && dz && (!this.walkable[cell + dx] || !this.walkable[cell + dz * columns])) continue
        toward[neighbor] = cell
        queue.push(neighbor)
      }
    }
    this.routes.set(target, toward)
    return toward
  }

  update(position: T.Vector3, target: T.Vector3 | null) {
    if (!target) {
      this.fill.count = this.border.count = 0
      this.target = null
      return
    }
    const start = this.nearest(position.x, position.z)
    if (this.target === target && this.start === start) return
    this.target = target
    this.start = start
    const route = this.route(target)
    let count = 0
    for (let cell = start; cell >= 0 && route[cell] >= 0 && count < arrowCount; cell = route[cell]) {
      const next = route[cell]
      const x = this.x(cell), z = this.z(cell)
      const dx = (next === cell ? target.x : this.x(next)) - x
      const dz = (next === cell ? target.z : this.z(next)) - z
      if (count || (position.x - x) ** 2 + (position.z - z) ** 2 > .28 || next === cell) {
        this.arrow.position.set(x, .027, z)
        this.arrow.rotation.y = Math.atan2(-dx, -dz)
        this.arrow.scale.setScalar(.78); this.arrow.updateMatrix()
        this.fill.setMatrixAt(count, this.arrow.matrix)
        this.arrow.position.y = .019
        this.arrow.scale.setScalar(.92); this.arrow.updateMatrix()
        this.border.setMatrixAt(count++, this.arrow.matrix)
      }
      if (next === cell) break
    }
    this.fill.count = this.border.count = count
    this.fill.instanceMatrix.needsUpdate = this.border.instanceMatrix.needsUpdate = true
  }
}
