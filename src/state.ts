export const weapons = [
  { name: '돌격소총', damage: 22, interval: .1, capacity: 24, reload: 1.8, emptyReload: 2.25, swap: .35, ads: .18 },
  { name: '권총', damage: 34, interval: .25, capacity: 12, reload: 1.35, emptyReload: 1.65, swap: .23, ads: .13 },
] as const

export type Weapon = 0 | 1
export type Ammo = { mag: number }
export const freshAmmo = (): Ammo[] => weapons.map(w => ({ mag: w.capacity }))
export function reload(ammo: Ammo, weapon: Weapon) {
  ammo.mag = weapons[weapon].capacity
}
export const BEST_TIME_KEY = 'cooling-best-v2'
export const roundHealth = (value: number) => Math.round(value * 100) / 100
export const BOSS_HEAD_MULTIPLIER = 1.1
export const BOSS_HEALTH = roundHealth(weapons[0].damage * BOSS_HEAD_MULTIPLIER * weapons[0].capacity / .25)
export const MAX_SHIELD = 75
export const HEALTH_DROP_CHANCE = .4

export function bossCoverStage(hp: number, maximum: number) {
  if (hp <= 0) return null
  return ([.25, .5, .75] as const).find(stage => hp <= roundHealth(maximum * stage)) ?? null
}
export function applyDamage(vitals: { hp: number; shield: number }, damage: number) {
  const absorbed = Math.min(vitals.shield, damage)
  vitals.shield -= absorbed
  const hpLost = Math.min(vitals.hp, damage - absorbed)
  vitals.hp -= hpLost
  return hpLost
}
export type Stats = { time: number; kills: number; shots: number; hits: number; weak: number; damage: number }
export type Outcome = 'escaped' | 'dead' | 'timeout'
export class Run {
  hp = 100
  shield = MAX_SHIELD
  ammo = freshAmmo()
  stats: Stats = { time: 0, kills: 0, shots: 0, hits: 0, weak: 0, damage: 0 }
  active = false
  outcome: Outcome | null = null
  tick(dt: number) {
    if (!this.active) return
    this.stats.time = Math.min(300, this.stats.time + dt)
    if (this.stats.time >= 300) this.finish('timeout')
  }
  finish(outcome: Outcome) {
    if (this.outcome) return false
    this.outcome = outcome
    this.active = false
    return true
  }
}
export const bindings = {
  forward: ['앞으로 이동', 'KeyW'], left: ['왼쪽 이동', 'KeyA'], back: ['뒤로 이동', 'KeyS'], right: ['오른쪽 이동', 'KeyD'],
  sprint: ['달리기', 'ShiftLeft'], crouch: ['앉기', 'ControlLeft'], jump: ['점프', 'Space'], reload: ['재장전', 'KeyR'],
  rifle: ['돌격소총', 'Digit1'], pistol: ['권총', 'Digit2'], swap: ['무기 교체', 'KeyQ'], interact: ['상호작용', 'KeyE'],
  light: ['손전등', 'KeyF'], quick: ['목표 및 조작 보기', 'Tab'],
} as const
export type Action = keyof typeof bindings
export const actions = Object.keys(bindings) as Action[]
const defaultKeys = Object.fromEntries(actions.map(action => [action, bindings[action][1]])) as Record<Action, string>
export const defaults = () => ({
  sens: 1, adsSens: .65, invert: false, fov: 76, toggleAim: false, toggleCrouch: false, autoReload: true,
  volume: .65, quality: 1, resolution: .78, bob: .6, shake: .7, flash: .65, keys: { ...defaultKeys },
})
export type Settings = ReturnType<typeof defaults>
export function readSettings(): Settings {
  const result = defaults()
  try {
    const data = JSON.parse(localStorage.getItem('cooling-settings') ?? '{}')
    for (const key of Object.keys(result) as (keyof Settings)[]) {
      if (key === 'keys') {
        for (const action of actions) if (typeof data.keys?.[action] === 'string') result.keys[action] = data.keys[action]
      } else if (typeof data[key] === typeof result[key]) Object.assign(result, { [key]: data[key] })
    }
  } catch { /* Games can run with storage disabled. */ }
  return result
}
export function save(key: string, val: unknown) {
  try { localStorage.setItem(key, JSON.stringify(val)) } catch { /* Storage is optional. */ }
}
export function bestTime(): number | null {
  try {
    const n = JSON.parse(localStorage.getItem(BEST_TIME_KEY) ?? 'null')
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 300 ? n : null
  } catch { return null }
}
export function clock(value: number) {
  const s = Math.max(0, Math.ceil(value))
  return [Math.floor(s / 60), s % 60].map(v => String(v).padStart(2, '0')).join(':')
}
export function keyLabel(code: string) {
  return code.replace(/^(Key|Digit)/, '').replace(/(Left|Right)$/, '').replace('Control', 'Ctrl')
}
