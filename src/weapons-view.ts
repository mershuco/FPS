import * as T from 'three'
import { alloy, batch, collar, joint, oval, plate, strut } from './modeling'
import { mat } from './world'
import type { Weapon } from './state'

function pixelSurface(kind: 'steel' | 'grip' | 'cloth') {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  let seed = { steel: 817, grip: 2011, cloth: 3119 }[kind]
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  context.fillStyle = '#d0d0d0'
  context.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 370; i++) {
    const x = Math.floor(next() * 64), y = Math.floor(next() * 64)
    context.fillStyle = next() > .54 ? '#ffffff2b' : '#090b0a31'
    const length = kind === 'steel' ? 2 + Math.floor(next() * 7) : 1 + Math.floor(next() * 3)
    context.fillRect(x, y, length, kind === 'cloth' && i % 3 === 0 ? 3 : 1)
  }
  if (kind === 'grip') {
    for (let y = 1; y < 64; y += 3) for (let x = y % 2; x < 64; x += 4) {
      context.fillStyle = '#090b0a31'; context.fillRect(x, y, 2, 1)
      context.fillStyle = '#ffffff28'; context.fillRect(x + 1, y + 1, 1, 1)
    }
  }
  if (kind === 'steel') {
    for (let i = 0; i < 21; i++) {
      const x = Math.floor(next() * 64), y = Math.floor(next() * 64)
      context.fillStyle = '#f8fff04d'; context.fillRect(x, y, 1 + Math.floor(next() * 3), 1)
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.magFilter = T.NearestFilter
  texture.minFilter = T.NearestMipmapLinearFilter
  return texture
}

const steelMap = pixelSurface('steel')
const gripMap = pixelSurface('grip')
const clothMap = pixelSurface('cloth')
const receiver = new T.MeshStandardMaterial({ map: steelMap, color: 0x576062, roughness: .72, metalness: .22 })
const graphite = new T.MeshStandardMaterial({ map: steelMap, color: 0x313b3e, roughness: .68, metalness: .25 })
const edge = new T.MeshStandardMaterial({ map: steelMap, color: 0x778083, roughness: .61, metalness: .29 })
const stock = new T.MeshStandardMaterial({ map: gripMap, color: 0x596049, roughness: .88 })
const polymer = new T.MeshStandardMaterial({ map: gripMap, color: 0x404940, roughness: .92 })
const rubber = new T.MeshStandardMaterial({ map: gripMap, color: 0x242c2b, roughness: .95 })
const glove = new T.MeshStandardMaterial({ map: clothMap, color: 0x51594b, roughness: .94 })
const sleeve = new T.MeshStandardMaterial({ map: clothMap, color: 0x61734d, roughness: .96 })
const bore = alloy(0x0d1415, .94, .02)
const sightPaint = alloy(0xdad5bb, .89, 0)
const ease = T.MathUtils.smoothstep

export const reloadCues = { release: .28, seat: .74, chamber: .89 }

function rifleMuzzle(group: T.Group) {
  joint(group, graphite, 0, -.009, -.739, .039, .177).rotation.x = Math.PI / 2
  joint(group, receiver, 0, -.009, -.789, .049, .067).rotation.x = Math.PI / 2
  collar(group, graphite, 0, -.009, -.838, .068, .079).rotation.x = Math.PI / 2
  collar(group, receiver, 0, -.009, -.873, .059, .015).rotation.x = Math.PI / 2
  joint(group, bore, 0, -.009, -.815, .046, .014).rotation.x = Math.PI / 2
  for (const side of [-1, 1]) for (let port = 0; port < 3; port++) {
    plate(group, bore, side * .03, -.004, -.816 - port * .018, .007, .013, .012)
  }
}

function magazineModel(rifle: boolean) {
  const magazine = new T.Group()
  const width = rifle ? .087 : .064
  const height = rifle ? .219 : .136
  const depth = rifle ? .125 : .092
  plate(magazine, rifle ? receiver : graphite, 0, -height * .28, .004, width, height * .64, depth).rotation.x = rifle ? .10 : .12
  plate(magazine, graphite, 0, -height * .66, rifle ? -.025 : -.004, width * .98, height * .47, depth * .96).rotation.x = rifle ? .29 : .12
  plate(magazine, polymer, 0, -height * .9, rifle ? -.038 : -.014, width * 1.11, .028, depth * 1.04).rotation.x = rifle ? .29 : .12
  plate(magazine, edge, 0, .01, .002, width * .91, .023, depth * .90)
  if (rifle) for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    plate(magazine, edge, side * width * .497, -.081, -.038 + i * .034, .007, .098, .012).rotation.x = .15
    plate(magazine, receiver, side * width * .497, -.152, -.058 + i * .034, .007, .075, .012).rotation.x = .29
  }
  batch(magazine)
  return magazine
}

function hand(left: boolean) {
  const hand = new T.Group()
  const side = left ? -1 : 1
  plate(hand, sleeve, side * .071, -.072, .174, .119, .113, .306).rotation.set(.14, side * .32, 0)
  plate(hand, glove, side * .034, -.043, .065, .11, .104, .076).rotation.set(.14, side * .32, 0)
  plate(hand, graphite, side * .052, -.014, .104, .079, .059, .083).rotation.set(.14, side * .32, 0)
  plate(hand, polymer, side * .09, -.012, .21, .082, .024, .108).rotation.y = side * .32
  oval(hand, glove, 0, 0, 0, .102, .094, .137).rotation.x = -.15
  plate(hand, polymer, side * .037, .018, -.009, .032, .068, .079).rotation.x = -.22
  oval(hand, glove, -side * .032, .025, .008, .063, .048, .09).rotation.y = side * .48
  for (let finger = 0; finger < 4; finger++) {
    const knuckle = oval(hand, glove, -side * .026, .024 - finger * .021, -.053 + finger * .01, .082, .025, .038)
    knuckle.rotation.y = side * .42
    plate(hand, graphite, side * .011, .029 - finger * .021, -.062 + finger * .01, .036, .02, .02)
  }
  batch(hand)
  return hand
}

function rifleBody(body: T.Group, action: T.Group) {
  plate(body, graphite, 0, -.045, -.241, .128, .114, .375)
  plate(body, receiver, 0, .024, -.275, .124, .083, .414)
  plate(body, stock, 0, .003, -.579, .117, .118, .213)
  plate(body, graphite, 0, -.046, -.691, .103, .048, .031)

  // Keep the stock open so it reads clearly when the rifle turns during a reload.
  joint(body, graphite, 0, -.011, .044, .064, .223).rotation.x = Math.PI / 2
  plate(body, stock, 0, .026, .095, .106, .065, .182)
  plate(body, stock, 0, -.052, .153, .095, .148, .069).rotation.x = -.16
  strut(body, stock, [0, -.027, .014], [0, -.099, .137], .077)
  plate(body, rubber, 0, -.048, .189, .101, .151, .027).rotation.x = -.16

  plate(body, graphite, 0, .074, -.354, .085, .027, .529)
  for (let i = 0; i < 11; i++) {
    plate(body, receiver, 0, .09, -.604 + i * .045, .093, .014, .025)
  }
  for (const side of [-1, 1]) {
    plate(body, stock, side * .057, -.027, -.563, .023, .057, .217)
    for (let i = 0; i < 5; i++) {
      plate(body, bore, side * .064, .030, -.651 + i * .038, .011, .019, .021)
      plate(body, polymer, side * .069, -.027, -.657 + i * .045, .012, .043, .011)
    }
    plate(body, graphite, side * .064, -.024, -.276, .014, .061, .244)
    plate(body, receiver, side * .071, .05, -.153, .009, .017, .085)
    for (const z of [-.361, -.163]) {
      joint(body, edge, side * .073, -.022, z, .017, .006).rotation.z = Math.PI / 2
    }
  }
  plate(body, bore, .064, .025, -.294, .008, .043, .129)
  plate(action, edge, .069, .027, -.291, .012, .033, .074)
  plate(action, graphite, .081, .024, -.245, .033, .029, .029)
  plate(body, edge, -.073, -.024, -.171, .017, .019, .046).rotation.x = -.27

  plate(body, graphite, 0, .103, -.173, .083, .032, .068)
  collar(body, graphite, 0, .144, -.17, .071, .024).rotation.x = Math.PI / 2
  for (const side of [-1, 1]) {
    plate(body, graphite, side * .039, .126, -.172, .013, .061, .049)
    plate(body, graphite, side * .032, .121, -.65, .013, .07, .052).rotation.z = side * -.16
  }
  plate(body, receiver, 0, .108, -.652, .071, .029, .063)
  plate(body, graphite, 0, .138, -.65, .017, .031, .026)
  plate(body, sightPaint, 0, .143, -.634, .008, .012, .005)

  plate(body, graphite, 0, -.093, -.327, .115, .068, .147)
  plate(body, polymer, 0, -.155, -.148, .082, .213, .115).rotation.x = -.26
  plate(body, graphite, 0, -.143, -.237, .05, .021, .101).rotation.x = -.22
  plate(body, graphite, 0, -.112, -.274, .048, .062, .021)
  rifleMuzzle(body)
}

function pistolBody(body: T.Group, action: T.Group) {
  plate(body, polymer, 0, -.037, -.229, .112, .083, .406)
  plate(body, graphite, 0, -.022, -.339, .111, .049, .171)
  plate(body, polymer, 0, -.139, -.132, .092, .218, .127).rotation.x = -.29
  plate(body, rubber, 0, -.166, -.123, .095, .139, .133).rotation.x = -.29
  plate(body, graphite, 0, -.134, -.244, .052, .023, .123)
  plate(body, graphite, 0, -.092, -.295, .055, .085, .024)
  plate(action, graphite, 0, .035, -.239, .12, .087, .425)
  plate(action, receiver, 0, .068, -.241, .108, .031, .402)
  plate(action, bore, 0, .040, -.446, .074, .051, .013)
  collar(body, receiver, 0, .043, -.438, .043, .026).rotation.x = Math.PI / 2
  joint(body, bore, 0, .043, -.421, .030, .009).rotation.x = Math.PI / 2
  plate(action, graphite, 0, .043, -.456, .123, .072, .024)
  collar(action, receiver, 0, .043, -.47, .049, .012).rotation.x = Math.PI / 2
  for (const side of [-1, 1]) {
    plate(action, receiver, side * .06, .048, -.282, .006, .025, .191)
    for (let i = 0; i < 6; i++) {
      plate(action, bore, side * .061, .035, -.072 - i * .019, .006, .047, .008).rotation.x = -.20
    }
    plate(body, graphite, side * .057, -.038, -.158, .012, .024, .065)
    plate(action, graphite, side * .028, .102, -.079, .022, .031, .034)
    plate(action, sightPaint, side * .028, .103, -.060, .007, .008, .004)
  }
  plate(action, bore, .022, .083, -.198, .063, .009, .080)
  plate(action, edge, .045, .079, -.212, .03, .009, .048)
  plate(action, graphite, 0, .102, -.421, .019, .034, .027)
  plate(action, sightPaint, 0, .118, -.406, .008, .007, .004)
}

export class WeaponView {
  model = new T.Group()
  flash: T.Group
  private action = new T.Group()
  private magazine: T.Group
  private support = hand(true)
  private socket: T.Vector3
  private home: T.Vector3
  private readonly rifle: boolean

  constructor(weapon: Weapon) {
    this.rifle = weapon === 0
    const rifle = this.rifle
    const body = new T.Group()
    if (rifle) rifleBody(body, this.action)
    else pistolBody(body, this.action)
    batch(body); batch(this.action)
    const trigger = hand(false)
    trigger.position.set(.038, -.164, -.128)
    trigger.rotation.set(-.16, .18, -.11)
    this.magazine = magazineModel(rifle)
    this.socket = rifle ? new T.Vector3(0, -.106, -.333) : new T.Vector3(0, -.156, -.102)
    this.home = rifle ? new T.Vector3(-.069, -.096, -.565) : new T.Vector3(-.051, -.151, -.168)
    this.flash = new T.Group()
    this.flash.position.set(0, rifle ? -.009 : .043, rifle ? -.89 : -.488)
    oval(this.flash, mat.amber, 0, 0, -.23, 1.03, .94, 2.45)
    oval(this.flash, mat.white, 0, 0, -.13, .55, .55, 1.55)
    this.flash.visible = false
    this.model.add(body, this.action, this.magazine, trigger, this.support, this.flash)
    this.pose(0, false, false, 0)
  }

  pose(progress: number, emptyReload: boolean, emptyMagazine: boolean, cycling: number) {
    const { release, seat } = reloadCues
    const lower = ease(progress, release, .49)
    const raise = ease(progress, .565, seat)
    const transit = lower - raise
    const rotate = transit * .45
    this.magazine.position.copy(this.socket)
    this.magazine.position.x -= transit * .058
    this.magazine.position.y -= transit * (this.rifle ? .32 : .28)
    this.magazine.position.z -= transit * .058
    this.magazine.rotation.set(transit * .3, transit * .13, -rotate)
    this.magazine.visible = progress < .47 || progress > .59

    const reach = ease(progress, .08, .25) * (1 - ease(progress, .88, 1))
    const rack = emptyReload ? ease(progress, .77, .87) * (1 - ease(progress, .88, .965)) : 0
    this.support.position.copy(this.home).lerp(this.magazine.position, reach)
    this.support.position.x += rack * .022 - reach * .037
    this.support.position.y -= reach * .057
    this.support.position.y += rack * .21
    this.support.position.z += rack * (this.rifle ? -.04 : -.077)
    this.support.rotation.set(-.12 + rotate * .2, -.29 - rotate * .4, .24 - reach * .68)

    const heldOpen = !this.rifle && emptyMagazine ? 1 - ease(progress, .87, .945) : 0
    this.action.position.z = (this.rifle ? .067 : .083) * Math.max(cycling, rack, heldOpen)
  }
}
