import * as T from 'three'
import { alloy, batch, collar, joint, oval, plate, strut } from './modeling'
import { mat, type EnemyKind } from './world'

const frame = alloy(0x2c3739, .74)
const black = alloy(0x162124, .71)
const metal = alloy(0x728185, .56)
const slate = alloy(0x50666d, .63)
const ceramic = alloy(0xb2b6a4, .62)
const copper = alloy(0xb57945, .57)
const brass = alloy(0xa58c4f, .64)
const shell = new T.MeshBasicMaterial({
  color: 0xc3e9df, side: T.BackSide, opacity: .30, transparent: true, depthWrite: false,
})
const heavyShell = new T.MeshBasicMaterial({
  color: 0xffcd8e, side: T.BackSide, opacity: .42, transparent: true, depthWrite: false,
})

type RobotVisual = {
  body: T.Group
  legs: T.Group[]
  fans: T.Group[]
  fins: T.Group[]
  visor: T.Group
  muzzle: T.Group | null
}
const cache = new Map<string, RobotVisual>()

function armorPlate(group: T.Group, material: T.Material, outline: T.Material, x: number, y: number, z: number,
  w: number, h: number, d: number, cant = 0) {
  const edge = plate(group, outline, x, y, z, w + .024, h + .024, d + .024)
  edge.rotation.z = cant
  const panel = plate(group, material, x, y, z, w, h, d)
  panel.rotation.z = cant
}

function emitter(group: T.Group, x: number, y: number, z: number, length: number, diameter: number, housing: T.Material) {
  plate(group, frame, x, y, z - length * .32, diameter * 1.18, diameter * .81, length * .75)
  joint(group, metal, x, y, z - length * .19, diameter * .53, length * .5).rotation.x = Math.PI / 2
  collar(group, housing, x, y, z - .018, diameter, diameter * .60).rotation.x = Math.PI / 2
  collar(group, black, x, y, z + .013, diameter * .79, diameter * .24).rotation.x = Math.PI / 2
  joint(group, black, x, y, z - .025, diameter * .61, .015).rotation.x = Math.PI / 2
}

function legs(kind: EnemyKind, armor: T.Material, outline: T.Material) {
  if (kind === 'turret' || kind === 'drone') return []
  const pairs = kind === 'runner' ? [-1, -1, 1, 1] : [-1, 1]
  return pairs.map((side, i) => {
    const leg = new T.Group()
    if (kind === 'runner') {
      const toe = i % 2 ? .095 : -.049
      joint(leg, black, 0, -.045, 0, .134, .14).rotation.z = Math.PI / 2
      strut(leg, metal, [0, -.047, 0], [side * .214, -.147, toe], .105)
      armorPlate(leg, armor, outline, side * .124, -.092, toe * .5, .221, .16, .165, -side * .46)
      strut(leg, frame, [side * .208, -.132, toe], [side * .231, -.407, toe + .10], .118)
      plate(leg, black, side * .236, -.409, toe + .12, .137, .088, .161)
      plate(leg, metal, side * .245, -.414, toe + .185, .101, .053, .086)
    } else {
      const heavy = kind === 'boss' || kind === 'sentinel'
      const w = heavy ? .25 : .219
      plate(leg, frame, 0, -.17, -.021, w, .36, .254)
      joint(leg, black, 0, -.333, -.012, .193, w + .025).rotation.z = Math.PI / 2
      strut(leg, metal, [side * .085, -.36, -.08], [side * .085, -.69, -.035], .047)
      armorPlate(leg, armor, outline, 0, -.33, .113, w + .003, .164, .098, side * .08)
      armorPlate(leg, heavy ? slate : armor, outline, 0, -.562, .03, w - .008, .349, .237, -side * .035)
      plate(leg, black, 0, -.763, .01, w + .015, .142, .282)
      armorPlate(leg, armor, outline, 0, -.831, .096, w + .042, .129, .433)
      for (const z of [-.04, .095, .227]) plate(leg, black, 0, -.892, z, w + .024, .045, .073)
      plate(leg, copper, side * .064, -.557, .156, .035, .083, .015)
    }
    return leg
  })
}

function buildHumanoid(kind: EnemyKind, reinforced: boolean, visual: RobotVisual, armor: T.Material, outline: T.Material) {
  const { body, visor, fins, muzzle } = visual
  const boss = kind === 'boss', sentinel = kind === 'sentinel'
  plate(body, frame, 0, 1.221, .002, .584, .555, .382)
  plate(body, black, 0, .966, .008, .47, .152, .325)
  plate(body, slate, 0, 1.395, -.057, .532, .227, .326)
  plate(body, black, 0, 1.257, .19, .425, .245, .081)
  for (const side of [-1, 1]) {
    armorPlate(body, armor, outline, side * .158, 1.336, .216, .29, .259, .133, side * .17)
    armorPlate(body, slate, outline, side * .174, 1.105, .196, .251, .177, .104, -side * .16)
    plate(body, black, side * .092, 1.324, .29, .023, .143, .015).rotation.z = -side * .38
    plate(body, copper, side * .194, 1.417, .282, .073, .031, .017).rotation.z = side * .17
    plate(body, black, side * .16, 1.22, -.214, .151, .343, .149)
    for (let i = 0; i < 4; i++) plate(body, metal, side * .154, 1.135 + i * .048, -.292, .113, .019, .021)
    joint(body, metal, side * .354, 1.435, -.023, .187, .116).rotation.z = Math.PI / 2
    const big = boss || sentinel
    armorPlate(body, boss ? ceramic : armor, outline, side * .449, 1.475, -.01, big ? .351 : .252, big ? .305 : .251, .37, -side * .29)
    armorPlate(body, boss ? slate : frame, outline, side * .477, 1.43, .151, big ? .265 : .209, .153, .117, -side * .25)
    if (boss) {
      for (let i = 0; i < 3; i++) {
        plate(body, copper, side * (.52 - i * .041), 1.497 + i * .011, .206, .026, .104, .019).rotation.z = -side * .43
      }
    }
    strut(body, frame, [side * .456, 1.348, -.047], [side * .474, 1.198, .072], .161)
    joint(body, black, side * .465, 1.189, .09, .144, .206).rotation.z = Math.PI / 2
    armorPlate(body, big ? armor : slate, outline, side * .456, 1.198, .192, big ? .211 : .163, .217, .269, side * .12)
    plate(body, metal, side * .484, 1.253, .274, .043, .087, .109)
    if (sentinel) {
      armorPlate(body, ceramic, outline, side * .42, 1.294, .33, .222, .477, .158, side * .17)
      plate(body, copper, side * .456, 1.409, .413, .12, .057, .016).rotation.z = side * .17
    }
    if (boss) {
      const fin = new T.Group()
      fin.position.set(side * .38, 1.38, -.226)
      armorPlate(fin, frame, outline, side * .03, .104, -.056, .174, .528, .137, -side * .16)
      armorPlate(fin, slate, outline, side * .055, .14, -.102, .145, .449, .122, -side * .16)
      plate(fin, copper, side * .07, .254, -.042, .106, .069, .077).rotation.z = -side * .18
      plate(fin, mat.violet, side * .09, .179, -.025, .036, .173, .017).rotation.z = -side * .16
      fins.push(fin)
    }
  }
  joint(body, black, 0, 1.599, .02, .232, .17)
  plate(body, black, 0, 1.772, .041, .358, .266, .327)
  armorPlate(body, boss ? ceramic : armor, outline, 0, 1.859, .037, .333, .145, .338)
  armorPlate(body, slate, outline, 0, 1.695, .158, .292, .091, .148)
  plate(body, black, 0, 1.794, .203, .305, .094, .044)
  for (const side of [-1, 1]) {
    plate(body, boss ? metal : armor, side * .163, 1.757, .148, .078, .168, .143).rotation.z = -.22 * side
    plate(visor, mat.red, side * .076, 1.802, .223, .105, .035, .02).rotation.z = side * .18
  }
  plate(body, metal, 0, 1.768, .224, .033, .06, .027)

  const gunX = boss ? .476 : reinforced ? .314 : .443
  const gunY = boss ? 1.27 : 1.29
  const gunZ = boss ? .639 : reinforced ? .812 : .555
  const bore = boss ? .29 : sentinel ? .187 : reinforced ? .103 : .124
  emitter(body, gunX, gunY, gunZ, boss ? .61 : .44, bore, boss ? slate : metal)
  plate(body, armor, gunX, gunY + bore * .45, gunZ - .21, bore * .94, .076, boss ? .31 : .24)
  for (const side of [-1, 1]) {
    const x = gunX + side * bore * .56
    plate(body, black, x, gunY + .004, gunZ - .108, .021, .056, bore * .93)
    for (let i = 0; i < 3; i++) plate(body, copper, x + side * .009, gunY + .008, gunZ - .05 - i * .032, .014, .037, .011)
  }
  if (reinforced && !boss && !sentinel) {
    plate(body, frame, gunX, gunY - .119, .492, .089, .193, .112).rotation.x = .18
    plate(body, metal, gunX, gunY + .095, .565, .092, .038, .107)
    plate(body, slate, .081, 1.197, .472, .296, .126, .156).rotation.z = .12
  }
  if (boss) {
    emitter(body, -.476, 1.28, .573, .46, .229, slate)
    plate(body, copper, -.476, 1.388, .357, .173, .064, .332)
  }
  muzzle?.position.set(gunX, gunY, gunZ + .048)
}

function buildRunner({ body, visor }: RobotVisual, armor: T.Material, outline: T.Material) {
  armorPlate(body, frame, outline, 0, .519, -.004, .592, .421, .684)
  armorPlate(body, armor, outline, 0, .694, -.089, .551, .201, .504)
  plate(body, black, 0, .727, -.131, .203, .104, .335)
  for (let i = 0; i < 4; i++) plate(body, metal, 0, .789, -.248 + i * .075, .163, .019, .028)
  armorPlate(body, slate, outline, 0, .546, .344, .405, .234, .176)
  plate(body, black, 0, .558, .436, .285, .096, .043)
  for (const side of [-1, 1]) {
    plate(body, metal, side * .18, .478, .385, .145, .102, .232).rotation.y = -side * .24
    plate(body, copper, side * .207, .559, .317, .067, .116, .103)
    plate(visor, mat.red, side * .069, .571, .464, .103, .044, .023).rotation.z = side * .1
  }
}

function buildDrone({ body, visor, fans, muzzle }: RobotVisual, armor: T.Material, outline: T.Material) {
  armorPlate(body, frame, outline, 0, .251, -.016, .604, .377, .654)
  armorPlate(body, armor, outline, 0, .426, -.107, .493, .19, .434)
  armorPlate(body, slate, outline, 0, .19, .151, .395, .191, .332)
  plate(body, black, 0, .295, .337, .295, .152, .078)
  oval(visor, mat.red, 0, .293, .391, .189, .11, .049)
  plate(visor, mat.red, 0, .295, .385, .229, .045, .025)
  for (const side of [-1, 1]) {
    plate(body, slate, side * .459, .302, -.054, .421, .097, .146).rotation.z = side * .06
    joint(body, black, side * .632, .283, -.058, .179, .144)
    collar(body, armor, side * .632, .371, -.058, .495, .113)
    collar(body, metal, side * .632, .426, -.058, .458, .027)
    joint(body, mat.cyan, side * .632, .194, -.058, .142, .039)
    const fan = new T.Group()
    joint(fan, metal, 0, .009, 0, .138, .049)
    for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      const blade = plate(fan, frame, Math.sin(angle) * .103, 0, Math.cos(angle) * .103, .073, .027, .169)
      blade.rotation.set(.21, angle + .23, 0, 'YXZ')
    }
    fans.push(fan)
  }
  emitter(body, 0, .138, .384, .363, .133, metal)
  muzzle?.position.set(0, .138, .434)
}

function buildTurret({ body, visor, muzzle }: RobotVisual, armor: T.Material, outline: T.Material) {
  joint(body, black, 0, .143, 0, .55, .235)
  collar(body, metal, 0, .265, 0, .532, .127)
  plate(body, frame, 0, .646, 0, .305, .837, .288)
  for (const side of [-1, 1]) {
    armorPlate(body, armor, outline, side * .111, .638, .099, .162, .632, .139, side * .09)
    strut(body, metal, [side * .139, .83, -.065], [side * .188, .269, -.012], .053)
    plate(body, copper, side * .124, .331, .177, .085, .058, .029)
  }
  joint(body, black, 0, 1.124, 0, .415, .231)
  armorPlate(body, armor, outline, 0, 1.372, -.033, .566, .369, .419)
  plate(body, black, 0, 1.502, .218, .271, .123, .11)
  plate(visor, mat.red, 0, 1.51, .284, .202, .041, .026)
  for (const x of [-.107, .107]) emitter(body, x, 1.35, .583, .448, .166, metal)
  muzzle?.position.set(0, 1.35, .638)
}

export function robotVisual(kind: EnemyKind, reinforced: boolean): RobotVisual {
  const key = kind + (reinforced ? '/reinforced' : '')
  let template = cache.get(key)
  if (!template) {
    const outline = reinforced ? heavyShell : shell
    const armor = reinforced ? copper : kind === 'boss' ? slate : kind === 'sentinel' ? ceramic : kind === 'runner' ? brass : metal
    template = { body: new T.Group(), legs: legs(kind, armor, outline), visor: new T.Group(), fans: [], fins: [],
      muzzle: kind === 'runner' ? null : new T.Group() }
    if (kind === 'runner') buildRunner(template, armor, outline)
    else if (kind === 'drone') buildDrone(template, armor, outline)
    else if (kind === 'turret') buildTurret(template, armor, outline)
    else buildHumanoid(kind, reinforced, template, armor, outline)
    const { body, legs: feet, visor, fans, fins, muzzle } = template
    for (const group of [body, ...feet, visor, ...fans, ...fins]) batch(group)
    if (muzzle) {
      oval(muzzle, mat.amber, 0, 0, .057, .15, .15, .23)
      oval(muzzle, mat.white, 0, 0, .024, .081, .081, .14)
      muzzle.visible = false
    }
    cache.set(key, template)
  }
  return {
    body: template.body.clone(), visor: template.visor.clone(), legs: template.legs.map(leg => leg.clone()),
    fans: template.fans.map(fan => fan.clone()), fins: template.fins.map(fin => fin.clone()), muzzle: template.muzzle?.clone() ?? null,
  }
}

export function sharesOutline(material: T.Material) { return material === shell || material === heavyShell }
