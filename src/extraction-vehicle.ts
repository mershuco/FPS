import * as T from 'three'
import { box } from './world'

// Local +Z is the open troop compartment facing the arriving player.
export function extractionVehicle() {
  const vehicle = new T.Group()
  const paint = new T.MeshStandardMaterial({ color: 0x697454, roughness: .81, flatShading: true })
  const trim = new T.MeshStandardMaterial({ color: 0x414c3a, roughness: .87 })
  const rubber = new T.MeshStandardMaterial({ color: 0x242823, roughness: .97 })
  const glass = new T.MeshStandardMaterial({ color: 0x48717a, metalness: .55, roughness: .21 })
  const lamp = new T.MeshBasicMaterial({ color: 0xffcf93 })
  const tail = new T.MeshBasicMaterial({ color: 0xf3543d })
  const tire = new T.CylinderGeometry(.62, .62, .38, 14)
  const hub = new T.CylinderGeometry(.335, .335, .41, 12)
  const shape = new T.Shape()
  shape.moveTo(-2.83, 1.07); shape.lineTo(-2.52, 1.72); shape.lineTo(-1.48, 2.16)
  shape.lineTo(2.07, 2.16); shape.lineTo(2.55, 1.9); shape.lineTo(2.55, .91)
  shape.lineTo(2.19, .77); shape.lineTo(-2.29, .77); shape.closePath()
  const shell = new T.Mesh(new T.ExtrudeGeometry(shape, {
    depth: 2.24, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .09, bevelThickness: .12,
  }), paint)
  shell.rotation.y = -Math.PI / 2; shell.position.x = 1.12
  vehicle.add(shell)
  for (const side of [-1, 1]) {
    for (const z of [-1.84, -.59, .75, 2]) {
      for (const [geo, material] of [[tire, rubber], [hub, trim]] as const) {
        const wheel = new T.Mesh(geo, material)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(side * 1.25, .635, z); vehicle.add(wheel)
      }
    }
    box(vehicle, trim, side * 1.235, 1.24, 0, .24, .16, 5.38)
    for (const z of [-1.25,-.38,.49,1.36]) {
      box(vehicle, trim, side * 1.255, 1.73, z, .075, .63, .78)
      box(vehicle, glass, side * 1.30, 1.92, z, .026, .11, .52)
    }
    box(vehicle, lamp, side * .94, 1.37, -2.79, .3, .12, .14)
    box(vehicle, tail, side * .98, 1.41, 2.65, .20, .09, .06)
    const flank = box(vehicle, trim, side * .93, 1.56, 2.54, .34, 1.09, .18)
    flank.rotation.z = side * -.06
  }
  box(vehicle, rubber, 0, 1.42, 2.658, 1.29, 1.2, .04)
  box(vehicle, lamp, 0, 2.075, 2.67, .58, .045, .04)
  const ramp = box(vehicle, trim, 0, .48, 3.39, 1.43, .14, 1.8)
  ramp.rotation.x = .46
  for (let i = 0; i < 5; i++) box(ramp, rubber, 0, .58, -.37 + i * .18, .9, .18, .018)
  box(vehicle, trim, .2, 2.25, -.58, 1.23, .18, 1.05)
  box(vehicle, paint, .2, 2.5, -.57, .83, .36, .76)
  box(vehicle, glass, .2, 2.54, -.975, .55, .12, .07)
  const aerial = box(vehicle, rubber, -.91, 2.84, 1.42, .025, 1.45, .025)
  aerial.rotation.z = -.065
  return vehicle
}
