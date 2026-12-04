import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const chamfer = new RoundedBoxGeometry(1, 1, 1, 1, .105)
const cylinder = new T.CylinderGeometry(.5, .5, 1, 10)
const ball = new T.SphereGeometry(.5, 10, 6)
const radial = new T.Vector3(0, 1, 0)
const annulus = new T.LatheGeometry([
  new T.Vector2(.31, -.5), new T.Vector2(.45, -.5), new T.Vector2(.5, -.32),
  new T.Vector2(.5, .32), new T.Vector2(.45, .5), new T.Vector2(.31, .5),
  new T.Vector2(.31, -.5),
], 12)

export function alloy(color: number, roughness = .64, metalness = .22) {
  return new T.MeshStandardMaterial({ color, roughness, metalness })
}

function piece(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material,
  x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new T.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  parent.add(mesh)
  return mesh
}

export function plate(parent: T.Object3D, material: T.Material,
  x: number, y: number, z: number, w: number, h: number, d: number) {
  return piece(parent, chamfer, material, x, y, z, w, h, d)
}

export function oval(parent: T.Object3D, material: T.Material,
  x: number, y: number, z: number, w: number, h: number, d: number) {
  return piece(parent, ball, material, x, y, z, w, h, d)
}

export function joint(parent: T.Object3D, material: T.Material,
  x: number, y: number, z: number, diameter: number, depth: number) {
  return piece(parent, cylinder, material, x, y, z, diameter, depth, diameter)
}

export function collar(parent: T.Object3D, material: T.Material,
  x: number, y: number, z: number, diameter: number, depth: number) {
  return piece(parent, annulus, material, x, y, z, diameter, depth, diameter)
}

export function strut(parent: T.Object3D, material: T.Material,
  from: T.Vector3Tuple, to: T.Vector3Tuple, diameter: number) {
  const start = new T.Vector3(...from), end = new T.Vector3(...to)
  const mid = start.clone().lerp(end, .5), direction = end.sub(start)
  const mesh = joint(parent, material, mid.x, mid.y, mid.z, diameter, direction.length())
  mesh.quaternion.setFromUnitVectors(radial, direction.normalize())
  return mesh
}

// Merge each rigid assembly by material. Moving assemblies remain separate groups.
export function batch(group: T.Group) {
  const materials = new Map<T.Material, T.BufferGeometry[]>()
  for (const mesh of group.children.slice()) {
    if (!(mesh instanceof T.Mesh) || Array.isArray(mesh.material)) continue
    mesh.updateMatrix()
    const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    shape.applyMatrix4(mesh.matrix)
    const parts = materials.get(mesh.material)
    if (parts) parts.push(shape)
    else materials.set(mesh.material, [shape])
    mesh.removeFromParent()
  }
  for (const [material, parts] of materials) {
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts)!
    if (parts.length > 1) for (const part of parts) part.dispose()
    geometry.computeBoundingSphere()
    group.add(new T.Mesh(geometry, material))
  }
}
