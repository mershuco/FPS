import * as T from 'three'
import type { Robot } from './actors'
import { zones, type Facility } from './world'

const spacing = .5
const neighbors = [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]
type Waypoint = { x: number; z: number }
type Plan = { until: number; goalX: number; goalZ: number; lane: number; points: Waypoint[] }

class WalkGrid {
  private columns: number
  private rows: number
  private open: Uint8Array
  private minX: number
  private minZ: number

  constructor(level: Facility, bot: Robot, bottom: number) {
    const room = zones[bot.zone]
    this.minX = -room.width / 2
    this.minZ = room.far + .4
    this.columns = Math.floor(room.width / spacing)
    this.rows = Math.floor((room.near - .42 - this.minZ) / spacing)
    this.open = new Uint8Array(this.columns * this.rows)
    for (let cell = 0; cell < this.open.length; cell++) {
      const p = this.point(cell)
      this.open[cell] = Number(!level.blocked(p.x, p.z, bottom, bot.spec.height, bot.spec.radius + .055))
    }
  }

  private point(cell: number): Waypoint {
    return {
      x: this.minX + (cell % this.columns + .5) * spacing,
      z: this.minZ + (Math.floor(cell / this.columns) + .5) * spacing,
    }
  }

  private closest(position: Waypoint, valid: (p: Waypoint) => boolean = () => true) {
    let best = Infinity, closest = -1
    for (let cell = 0; cell < this.open.length; cell++) {
      if (!this.open[cell]) continue
      const p = this.point(cell)
      const distance = (p.x - position.x) ** 2 + (p.z - position.z) ** 2
      if (distance >= best || !valid(p)) continue
      best = distance; closest = cell
    }
    return closest
  }

  path(from: Waypoint, goal: Waypoint, clear: (p: Waypoint) => boolean, firingLane?: (p: Waypoint) => boolean) {
    const start = this.closest(from, clear)
    const finish = firingLane ? -1 : this.closest(goal)
    if (start < 0 || (!firingLane && finish < 0)) return []
    const previous = new Int16Array(this.open.length).fill(-1)
    const queue = [start]
    previous[start] = start
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]
      if (cell === finish || firingLane?.(this.point(cell))) {
        const route = []
        for (let node = cell; node !== start; node = previous[node]) route.push(this.point(node))
        route.push(this.point(start))
        return route.reverse()
      }
      const column = cell % this.columns, row = Math.floor(cell / this.columns)
      for (const [dx, dz] of neighbors) {
        if (column + dx < 0 || column + dx >= this.columns || row + dz < 0 || row + dz >= this.rows) continue
        const next = cell + dx + dz * this.columns
        if (!this.open[next] || previous[next] !== -1) continue
        if (dx && dz && (!this.open[cell + dx] || !this.open[cell + dz * this.columns])) continue
        previous[next] = cell; queue.push(next)
      }
    }
    return []
  }
}

export class RobotNavigation {
  private revision = -1
  private grids = new Map<string, WalkGrid>()
  private plans = new WeakMap<Robot, Plan>()

  constructor(private level: Facility) {}

  private clear(bot: Robot, point: Waypoint) {
    const start = bot.group.position
    const steps = Math.ceil(Math.hypot(point.x - start.x, point.z - start.z) / .22)
    for (let i = 1; i <= steps; i++) {
      const x = T.MathUtils.lerp(start.x, point.x, i / steps), z = T.MathUtils.lerp(start.z, point.z, i / steps)
      if (this.level.blocked(x, z, start.y + .02, bot.spec.height, bot.spec.radius + .02)) return false
    }
    return true
  }

  next(bot: Robot, x: number, z: number, now: number, lane = 0) {
    if (this.revision !== this.level.navigationVersion) {
      this.revision = this.level.navigationVersion
      this.grids.clear()
      this.plans = new WeakMap()
    }
    const start = bot.group.position, room = zones[bot.zone]
    const goal = {
      x: T.MathUtils.clamp(x, -room.width / 2 + bot.spec.radius + .2, room.width / 2 - bot.spec.radius - .2),
      z: T.MathUtils.clamp(z, room.far + .46, room.near - .48),
    }
    let plan = this.plans.get(bot)
    if (!plan || plan.lane !== lane || now >= plan.until || Math.hypot(x - plan.goalX, z - plan.goalZ) > 1.8) {
      let points: Waypoint[]
      if (!lane && this.clear(bot, goal)) points = [goal]
      else {
        const bottom = Math.floor(start.y * 2) * .5 + .02
        const key = [bot.zone, bot.kind, bottom].join(':')
        let grid = this.grids.get(key)
        if (!grid) {
          grid = new WalkGrid(this.level, bot, bottom)
          this.grids.set(key, grid)
        }
        const target = new T.Vector3(x, 1.48, z)
        const visionHeight = bot.kind === 'drone' ? start.y + .29 : 1.62
        const ray = new T.Ray()
        const laneVisible = (p: Waypoint) => {
          const distance = Math.hypot(x - p.x, z - p.z)
          if (distance < lane - 2.05 || distance > 16) return false
          ray.origin.set(p.x, visionHeight, p.z)
          ray.direction.copy(target).sub(ray.origin)
          const length = ray.direction.length()
          ray.direction.divideScalar(length)
          return this.level.ray(ray, length) >= length - .02
        }
        points = grid.path(start, goal, p => this.clear(bot, p), lane ? laneVisible : undefined)
      }
      plan = { until: now + .64 + (bot.variation + 1) * .11, goalX: x, goalZ: z, lane, points }
      this.plans.set(bot, plan)
    }
    while (plan.points.length && Math.hypot(start.x - plan.points[0].x, start.z - plan.points[0].z) < .17) {
      plan.points.shift()
    }
    return plan.points[0]
  }
}
