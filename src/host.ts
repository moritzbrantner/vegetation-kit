// Any triangle mesh as something to grow on: walls, statues, trunks, terrain, or several overlapping pieces at once.
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";

export type Contact = { point: THREE.Vector3; /** Out of the surface, towards whoever asked. */ normal: THREE.Vector3; distance: number };
export type HostOptions = { /** Where the light comes from. */ sun?: THREE.Vector3; /** Leaves of a tree are no place to climb. */ include?(mesh: THREE.Mesh): boolean };

const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), way = new THREE.Vector3();

export class Host {
  readonly geometry: THREE.BufferGeometry;
  readonly bvh: MeshBVH;
  readonly bounds = new THREE.Box3();
  readonly sun: THREE.Vector3;
  private light = new Map<number, number>();
  private open = new Map<number, number>();

  /** Everything is read in world space, so place the pieces first. */
  constructor(objects: THREE.Object3D | THREE.Object3D[], options: HostOptions = {}) {
    this.sun = (options.sun ?? new THREE.Vector3(6, 9, 4)).clone().normalize();
    const positions: number[] = [], include = options.include ?? ((mesh: THREE.Mesh) => !((mesh.material as THREE.Material).alphaTest > 0) && !mesh.userData.foliage);
    const matrix = new THREE.Matrix4();
    for (const object of Array.isArray(objects) ? objects : [objects]) {
      object.updateWorldMatrix(true, true);
      object.traverse((node) => {
        const mesh = node as THREE.InstancedMesh;
        if (!mesh.isMesh || !include(mesh)) return;
        const { position } = mesh.geometry.attributes, { index } = mesh.geometry, count = index?.count ?? position.count;
        for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n++) {
          matrix.copy(mesh.matrixWorld);
          if (mesh.isInstancedMesh) { const own = new THREE.Matrix4(); mesh.getMatrixAt(n, own); matrix.multiply(own); }
          for (let i = 0; i < count - 2; i += 3) {
            [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, index?.getX(i + k) ?? i + k).applyMatrix4(matrix));
            // Slivers have no side to stand on.
            if (way.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).lengthSq() < 1e-16) continue;
            positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
          }
        }
      });
    }
    if (!positions.length) throw new Error("The host has no solid triangles to grow on");
    this.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    this.geometry.setIndex([...Array(positions.length / 3).keys()]);
    this.bvh = new MeshBVH(this.geometry, { targetLeafSize: 6 });
    this.geometry.computeBoundingBox();
    this.bounds.copy(this.geometry.boundingBox!);
  }
  get triangles() { return this.geometry.index!.count / 3; }

  private face(index: number, towards: THREE.Vector3) {
    const { index: list, attributes: { position } } = this.geometry;
    a.fromBufferAttribute(position, list!.getX(index * 3)); b.fromBufferAttribute(position, list!.getX(index * 3 + 1)); c.fromBufferAttribute(position, list!.getX(index * 3 + 2));
    const normal = new THREE.Vector3().subVectors(b, a).cross(way.subVectors(c, a)).normalize();
    return normal.dot(towards) < 0 ? normal.negate() : normal;
  }
  /** The first surface along a direction. The normal faces back along the ray. */
  cast(from: THREE.Vector3, direction: THREE.Vector3, far: number): Contact | undefined {
    ray.origin.copy(from); ray.direction.copy(direction).normalize();
    const hit = this.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far);
    return hit ? { point: hit.point.clone(), distance: hit.distance, normal: this.face(hit.faceIndex!, ray.direction.clone().negate()) } : undefined;
  }
  /** The nearest surface within reach. */
  nearest(point: THREE.Vector3, reach = Infinity): Contact | undefined {
    const hit = this.bvh.closestPointToPoint(point, { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }, 0, reach);
    // The search may answer with something beyond the limit.
    return hit && hit.distance <= reach ? { point: hit.point.clone(), distance: hit.distance, normal: this.face(hit.faceIndex, new THREE.Vector3().subVectors(point, hit.point)) } : undefined;
  }
  /** Whether a straight line meets nothing. */
  clear(from: THREE.Vector3, to: THREE.Vector3) {
    const direction = new THREE.Vector3().subVectors(to, from), length = direction.length();
    return length < 1e-7 || !this.cast(from, direction, length);
  }
  private remembered(store: Map<number, number>, point: THREE.Vector3, normal: THREE.Vector3, compute: () => number) {
    // Light changes slowly along a wall, so one answer serves a hand's breadth.
    const key = ((((Math.round(point.x / 0.12) + 8192) * 16384 + Math.round(point.y / 0.12) + 8192) * 16384 + Math.round(point.z / 0.12) + 8192) * 5 + Math.round(normal.x * 2) + 2) * 25 + (Math.round(normal.y * 2) + 2) * 5 + Math.round(normal.z * 2) + 2;
    let value = store.get(key);
    if (value === undefined) store.set(key, value = compute());
    return value;
  }
  /** Share of the sky a place sees, 0 to 1. */
  sky(point: THREE.Vector3, normal: THREE.Vector3) {
    return this.remembered(this.open, point, normal, () => {
      const from = point.clone().addScaledVector(normal, 0.03);
      let seen = 0;
      for (const d of skyRays) if (d.dot(normal) > 0.02 && !this.cast(from, d, 14)) seen++;
      return seen / skyRays.length;
    });
  }
  /** Sun on the surface: 0 in shadow or turned away, 1 square to it. */
  sunlight(point: THREE.Vector3, normal: THREE.Vector3) {
    return this.remembered(this.light, point, normal, () => (normal.dot(this.sun) <= 0 || this.cast(point.clone().addScaledVector(normal, 0.03), this.sun, 30) ? 0 : normal.dot(this.sun)));
  }
}
const skyRays = [[0, 1, 0], ...[0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * 1.047) * 0.68, 0.73, Math.sin(i * 1.047) * 0.68]), ...[0, 1, 2, 3, 4].map((i) => [Math.cos(i * 1.257 + 0.5) * 0.93, 0.36, Math.sin(i * 1.257 + 0.5) * 0.93])].map((v) => new THREE.Vector3(...(v as [number, number, number])).normalize());

/** Points spread over the host by area, repeatable from the seed. */
export function scatter(host: Host, count: number, random: () => number) {
  const { index, attributes: { position } } = host.geometry, total = index!.count / 3, sums = new Float64Array(total);
  let area = 0;
  for (let i = 0; i < total; i++) {
    a.fromBufferAttribute(position, index!.getX(i * 3)); b.fromBufferAttribute(position, index!.getX(i * 3 + 1)); c.fromBufferAttribute(position, index!.getX(i * 3 + 2));
    sums[i] = area += new THREE.Vector3().subVectors(b, a).cross(way.subVectors(c, a)).length() / 2;
  }
  const result: { point: THREE.Vector3; normal: THREE.Vector3 }[] = [];
  for (let n = 0; n < count; n++) {
    const wanted = random() * area; let low = 0, high = total - 1;
    while (low < high) { const mid = (low + high) >> 1; if (sums[mid] < wanted) low = mid + 1; else high = mid; }
    a.fromBufferAttribute(position, index!.getX(low * 3)); b.fromBufferAttribute(position, index!.getX(low * 3 + 1)); c.fromBufferAttribute(position, index!.getX(low * 3 + 2));
    let u = random(), v = random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    result.push({ point: a.clone().addScaledVector(way.subVectors(b, a), u).addScaledVector(way.subVectors(c, a), v), normal: new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize() });
  }
  return { points: result, area };
}
