import * as T from 'three'
import { alloy, batch, collar, joint, oval, plate } from './modeling'
import { mat } from './world'
import type { Weapon } from './state'

const graphite = alloy(0x252f35, .48)
const edge = alloy(0x586970, .53)
const ceramic = alloy(0xc2be9c, .61)
const polymer = alloy(0x283434, .91, .05)
const rubber = alloy(0x131c21, .94, .02)
const copper = alloy(0xb48748, .6)
const glove = alloy(0x424b43, .92, .03)
const sleeve = alloy(0x56684f, .96, .02)
const optic = new T.MeshBasicMaterial({ color: 0x225252, opacity: .25, transparent: true, depthWrite: false })
const ease = T.MathUtils.smoothstep

export const reloadCues = { release: .28, seat: .74, chamber: .89 }

function barrel(group: T.Group, z: number, y: number, diameter: number) {
  joint(group, edge, 0, y, z + .065, diameter * .64, .19).rotation.x = Math.PI / 2
  collar(group, graphite, 0, y, z - .008, diameter, .085).rotation.x = Math.PI / 2
  collar(group, edge, 0, y, z - .052, diameter * .77, .016).rotation.x = Math.PI / 2
  joint(group, rubber, 0, y, z + .018, diameter * .58, .006).rotation.x = Math.PI / 2
  for (const side of [-1, 1]) for (let slot = 0; slot < 2; slot++) {
    plate(group, rubber, side * diameter * .442, y, z + .018 - slot * .028, .009, .026, .014)
  }
}

function magazineModel(rifle: boolean) {
  const magazine = new T.Group()
  const width = rifle ? .087 : .064
  const height = rifle ? .198 : .136
  const depth = rifle ? .125 : .092
  plate(magazine, graphite, 0, -height * .43, .008, width, height, depth).rotation.x = .14
  plate(magazine, polymer, 0, -height * .84, .017, width * 1.18, .033, depth * 1.12)
  plate(magazine, edge, 0, .01, .002, width * .92, .026, depth * .91)
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    plate(magazine, edge, side * width * .48, -.048 - i * .028, .009, .008, .055, .026).rotation.x = .17
  }
  plate(magazine, copper, -width * .51, -height * .66, .034, .01, .037, depth * .43)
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
  plate(body, graphite, 0, -.038, -.285, .157, .131, .615)
  plate(body, ceramic, 0, .035, -.335, .145, .104, .651)
  plate(body, ceramic, 0, -.003, -.586, .149, .112, .238)
  plate(body, polymer, 0, -.08, -.574, .159, .042, .225)
  plate(body, edge, 0, -.005, -.11, .171, .083, .226)
  plate(body, graphite, 0, -.061, .007, .126, .119, .294)
  plate(body, rubber, 0, -.035, .152, .149, .16, .042)
  plate(body, edge, 0, .092, -.363, .102, .022, .513)
  for (let i = 0; i < 8; i++) plate(body, graphite, 0, .103, -.631 + i * .036, .106, .017, .014)
  for (const side of [-1, 1]) {
    plate(body, polymer, side * .077, .011, -.535, .025, .032, .211)
    plate(body, copper, side * .089, .012, -.55, .012, .028, .147)
    for (let i = 0; i < 5; i++) plate(body, graphite, side * .077, .042, -.663 + i * .031, .01, .023, .013).rotation.x = -.35
    plate(body, edge, side * .083, -.029, -.276, .013, .075, .226)
    plate(body, graphite, side * .091, -.011, -.306, .008, .044, .126)
    plate(body, edge, side * .076, .049, -.139, .009, .021, .094).rotation.x = .13
    plate(body, mat.cyan, side * .093, -.033, -.41, .008, .013, .033)
    plate(body, graphite, side * .073, -.036, .052, .014, .062, .126)
    joint(body, edge, side * .097, -.018, -.162, .027, .008).rotation.z = Math.PI / 2
    plate(body, graphite, side * .052, .142, -.42, .029, .093, .067)
  }
  plate(body, edge, 0, .187, -.42, .127, .021, .073)
  plate(body, optic, 0, .147, -.418, .082, .061, .006)
  oval(body, mat.cyan, 0, .144, -.405, .011, .011, .006)
  plate(body, graphite, 0, -.081, -.328, .124, .083, .165)
  plate(body, polymer, 0, -.158, -.153, .092, .224, .115).rotation.x = -.25
  plate(body, graphite, 0, -.143, -.234, .047, .026, .132).rotation.x = -.29
  plate(action, edge, .092, -.005, -.295, .011, .032, .078)
  plate(action, graphite, .11, .001, -.24, .045, .026, .038)
  barrel(body, -.817, -.017, .112)
}

function pistolBody(body: T.Group, action: T.Group) {
  plate(body, polymer, 0, -.034, -.23, .116, .081, .42)
  plate(body, ceramic, 0, -.025, -.319, .117, .066, .25)
  plate(body, polymer, 0, -.143, -.129, .091, .222, .136).rotation.x = -.32
  plate(body, rubber, 0, -.164, -.118, .094, .137, .134).rotation.x = -.28
  plate(body, graphite, 0, -.133, -.237, .056, .028, .139)
  plate(body, graphite, 0, -.091, -.303, .056, .09, .027)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) plate(body, edge, side * .048, -.217 + i * .023, -.105 + i * -.006, .009, .011, .058)
    plate(body, copper, side * .057, -.043, -.302, .012, .032, .103)
    for (let slot = 0; slot < 5; slot++) {
      plate(action, edge, side * .065, .031, -.076 - slot * .025, .01, .059, .012).rotation.x = -.26
    }
    plate(action, graphite, side * .041, .105, -.094, .019, .04, .037)
    plate(action, mat.cyan, side * .041, .121, -.077, .009, .009, .005)
  }
  plate(action, graphite, 0, .042, -.226, .133, .098, .443)
  plate(action, edge, 0, .059, -.353, .134, .052, .164)
  plate(action, rubber, .05, .074, -.182, .039, .035, .094)
  plate(action, copper, .059, .074, -.198, .018, .017, .04)
  plate(action, graphite, 0, .1, -.421, .025, .036, .027)
  plate(action, mat.cyan, 0, .119, -.415, .013, .012, .018)
  barrel(body, -.452, .036, .078)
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
    this.flash.position.set(0, rifle ? -.017 : .036, rifle ? -.884 : -.518)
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
    this.magazine.position.x -= transit * .124
    this.magazine.position.y -= transit * .39
    this.magazine.position.z += transit * .089
    this.magazine.rotation.set(transit * .3, transit * .13, -rotate)
    this.magazine.visible = progress < .47 || progress > .59

    const reach = ease(progress, .08, .25) * (1 - ease(progress, .88, 1))
    const rack = emptyReload ? ease(progress, .77, .87) * (1 - ease(progress, .88, .965)) : 0
    this.support.position.copy(this.home).lerp(this.magazine.position, reach)
    this.support.position.x -= reach * .063 + rack * .029
    this.support.position.y -= reach * .057
    this.support.position.y += rack * .21
    this.support.position.z += rack * (this.rifle ? -.04 : -.077)
    this.support.rotation.set(-.12 + rotate * .2, -.29 - rotate * .4, .24 - reach * .68)

    const heldOpen = !this.rifle && emptyMagazine ? 1 - ease(progress, .87, .945) : 0
    this.action.position.z = (this.rifle ? .067 : .083) * Math.max(cycling, rack, heldOpen)
  }
}
