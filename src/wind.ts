// One wind for every plant of the kit. The motion is render-engine's foliage wind (`src/wind.rs`, `lit.wgsl` and
// three-lighting's `wind.ts` in moritzbrantner/render-engine), so a game that reads `_WIND` sees what this page shows.
// `_WIND` is a normalized Uint8 × 4: branch weight, leaf flutter, phase, unused.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";

export type Wind = { /** Where it blows to, [x, z]. */ direction: [number, number]; /** 0 calm, 1 a fresh breeze. */ strength: number; gustStrength: number; /** Metres between gust fronts. */ gustSpacing: number; /** Metres per second. */ gustSpeed: number };
/** How one plant answers, in metres at strength 1. `height` is where the main bend is full. */
export type FoliageWind = { sway: number; height: number; branch: number; flutter: number };
export const BREEZE: Wind = { direction: [1, 0], strength: 0.5, gustStrength: 0.6, gustSpacing: 25, gustSpeed: 6 };

/** render-engine's `FoliageWind::plant` with `_WIND` weights. */
export const treeWind = (height: number): FoliageWind => ({ sway: 0.018 * height, height, branch: 0.05, flutter: 0.03 });
/** render-engine's `FoliageWind::grass`. */
export const grassWind = (height: number): FoliageWind => ({ sway: 0.2 * height, height, branch: 0, flutter: 0.02 * height });
/** A climber holds on to its host, so there is no main bend. Only what hangs free and the leaves move. */
export const climberWind = (height: number): FoliageWind => ({ sway: 0, height: Math.max(height, 0.01), branch: 0.055, flutter: 0.009 });

const TAU = Math.PI * 2, fract = (x: number) => x - Math.floor(x);
function pcg(x: number, y: number, z: number) {
  const step = (v: number) => (Math.imul(v, 1664525) + 1013904223) >>> 0;
  let [a, b, c] = [step(x), step(y), step(z)];
  const mix = () => { a = (a + Math.imul(b, c)) >>> 0; b = (b + Math.imul(c, a)) >>> 0; c = (c + Math.imul(a, b)) >>> 0; };
  mix();
  a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0; c = (c ^ (c >>> 16)) >>> 0;
  mix();
  return (a >>> 8) / 16777216;
}
function valueNoise(x: number, y: number, salt: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fade = (f: number) => f * f * f * (f * (f * 6 - 15) + 10), u = fade(x - ix), v = fade(y - iy);
  const low = pcg(ix, iy, salt) * (1 - u) + pcg(ix + 1, iy, salt) * u, high = pcg(ix, iy + 1, salt) * (1 - u) + pcg(ix + 1, iy + 1, salt) * u;
  return low * (1 - v) + high * v;
}
const unit = ([x, z]: [number, number]) => { const l = Math.hypot(x, z); return l > 0 ? [x / l, z / l] : [1, 0]; };

/** How gusty it is at a place and time: 0 calm, 1 a full gust. */
export function gust(wind: Wind, x: number, z: number, time: number) {
  if (!(wind.strength > 0)) return 0;
  const [dx, dz] = unit(wind.direction), travel = wind.gustSpeed * time, s = Math.max(wind.gustSpacing, 0.01);
  const n = 0.62 * valueNoise((x - dx * travel) / s, (z - dz * travel) / s, 0x68bc21eb)
    + 0.38 * valueNoise((x - dx * 1.3 * travel + dz * 0.35 * travel) / (0.45 * s) + 31.7, (z - dz * 1.3 * travel - dx * 0.35 * travel) / (0.45 * s) + 17.3, 0x02e5be93);
  const t = Math.min(Math.max((n - 0.42) / 0.3, 0), 1);
  return t * t * (3 - 2 * t);
}
/** Where a vertex is drawn: the CPU reference of the shader below. `weights` are `_WIND` in 0..1. */
export function displace(wind: Wind, plant: FoliageWind, time: number, world: THREE.Vector3, origin: THREE.Vector3, normal: THREE.Vector3, weights: ArrayLike<number>) {
  if (!(wind.strength > 0)) return world.clone();
  const [dx, dz] = unit(wind.direction), phase = fract(origin.x * 0.1031 + origin.z * 0.1137) * TAU;
  const strength = wind.strength * (1 + wind.gustStrength * gust(wind, origin.x, origin.z, time));
  const h = Math.min(Math.max(world.y - origin.y, 0) / Math.max(plant.height, 0.01), 1);
  const rest = world.clone().sub(origin), lean = plant.sway * strength * (0.75 + 0.25 * Math.sin(time * 1.3 + phase)) * h * h;
  const bent = rest.clone().add(new THREE.Vector3(dx * lean, 0, dz * lean));
  const p = bent.length() > 0 ? bent.multiplyScalar(rest.length() / bent.length()).add(origin) : world.clone();
  const b = phase + weights[2] * TAU + (world.x + world.y + world.z) * 0.7;
  p.addScaledVector(new THREE.Vector3(dx * 0.5, 1, dz * 0.5), plant.branch * strength * weights[0] * Math.sin(time * 3.1 + b));
  return p.addScaledVector(normal, plant.flutter * strength * weights[1] * Math.sin(time * 9.7 + 2.3 * b));
}
/** The farthest a vertex can move. Grow culling bounds by it. */
export const windMargin = (plant: FoliageWind, strongest = 1.6) => strongest * (plant.sway + Math.sqrt(1.25) * plant.branch + plant.flutter);

const shader = /* glsl */ `
uniform vec4 windFrame, windGust, windPlant;
attribute vec4 _wind;
uvec3 windPcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
float windHash(ivec2 c, uint salt) { return float(windPcg3d(uvec3(uint(c.x), uint(c.y), salt)).x >> 8u) * (1. / 16777216.); }
float windNoise(vec2 p, uint salt) {
  ivec2 i = ivec2(floor(p)); vec2 f = p - floor(p), w = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(windHash(i, salt), windHash(i + ivec2(1, 0), salt), w.x), mix(windHash(i + ivec2(0, 1), salt), windHash(i + ivec2(1, 1), salt), w.x), w.y);
}
float windGustAt(vec2 p, float time) {
  vec2 dir = windFrame.xy, side = vec2(-dir.y, dir.x); float travel = windGust.y * time;
  vec2 q = (p - dir * travel) / windGust.x, r = (p - dir * (1.3 * travel) - side * (.35 * travel)) / (.45 * windGust.x);
  return smoothstep(.42, .72, .62 * windNoise(q, 0x68bc21ebu) + .38 * windNoise(r + vec2(31.7, 17.3), 0x02e5be93u));
}
vec3 windDisplace(vec3 world, vec3 origin, vec3 normal) {
  if (windFrame.z <= 0.) return world;
  const float TAU = 6.283185307179586;
  vec3 dir = vec3(windFrame.x, 0., windFrame.y);
  float phase = fract(origin.x * .1031 + origin.z * .1137) * TAU, time = windGust.z;
  float strength = windFrame.z * (1. + windFrame.w * windGustAt(origin.xz, time));
  float h = min(max(world.y - origin.y, 0.) / windPlant.y, 1.);
  float lean = windPlant.x * strength * (.75 + .25 * sin(time * 1.3 + phase)) * h * h;
  vec3 rest = world - origin, bent = rest + dir * lean; float l = length(bent);
  vec3 p = l > 0. ? origin + bent * (length(rest) / l) : world;
  float b = phase + _wind.z * TAU + (world.x + world.y + world.z) * .7;
  p += (dir * .5 + vec3(0., 1., 0.)) * (windPlant.z * strength * _wind.x * sin(time * 3.1 + b));
  return p + normal * (windPlant.w * strength * _wind.y * sin(time * 9.7 + 2.3 * b));
}
`;
const moved = /* glsl */ `
#include <begin_vertex>
{
  mat4 windModel = modelMatrix;
  #ifdef USE_INSTANCING
    windModel = windModel * instanceMatrix;
  #endif
  mat3 windBasis = mat3(windModel);
  vec3 windRest = (windModel * vec4(transformed, 1.)).xyz;
  transformed += inverse(windBasis) * (windDisplace(windRest, windModel[3].xyz, normalize(transpose(inverse(windBasis)) * normal)) - windRest);
}
`;

/** Moves whatever is attached to it. One breeze per scene keeps all plants in the same gusts. */
export class Breeze {
  wind: Wind;
  private frame = { value: new THREE.Vector4() };
  private field = { value: new THREE.Vector4() };
  private made = new Map<string, THREE.Material>();
  constructor(wind: Partial<Wind> = {}) { this.wind = { ...BREEZE, ...wind }; this.set({}); }
  set(wind: Partial<Wind>) {
    Object.assign(this.wind, wind);
    const [x, z] = unit(this.wind.direction);
    this.frame.value.set(x, z, Math.max(this.wind.strength, 0), Math.max(this.wind.gustStrength, 0));
    this.field.value.set(Math.max(this.wind.gustSpacing, 0.01), this.wind.gustSpeed, this.field.value.z, 0);
  }
  sample(time: number) { this.field.value.z = time; }
  /** Give an object's meshes the wind and, on leaves, light that shines through. Shadows move too. */
  attach<T extends THREE.Object3D>(object: T, plant: FoliageWind, translucency = 0.55): T {
    const reaction = { value: new THREE.Vector4(plant.sway, Math.max(plant.height, 0.01), plant.branch, plant.flutter) }, id = reaction.value.toArray().map((n) => n.toFixed(4)).join();
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const uniforms = { windFrame: this.frame, windGust: this.field, windPlant: reaction };
      const bind = (material: THREE.Material, glow: number) => {
        material.onBeforeCompile = (program) => {
          Object.assign(program.uniforms, uniforms);
          program.vertexShader = shader + program.vertexShader.replace("#include <begin_vertex>", moved);
          if (glow > 0) program.fragmentShader = translucent(program.fragmentShader, glow);
        };
        material.customProgramCacheKey = () => `breeze-${glow}`;
        return material;
      };
      const wear = (source: THREE.Material) => {
        const key = `${source.uuid}/${id}/${translucency}`;
        let own = this.made.get(key);
        if (!own) this.made.set(key, own = bind(source.clone(), source.alphaTest > 0 || source.userData.leaf ? translucency : 0));
        return own;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(wear) : wear(mesh.material);
      const first = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial, key = `${first.uuid}/depth`;
      let depth = this.made.get(key);
      if (!depth) this.made.set(key, depth = bind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: first.map, alphaTest: first.alphaTest, side: first.side }), 0));
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;
    });
    return object;
  }
  dispose() { for (const material of this.made.values()) material.dispose(); this.made.clear(); }
}

/** Sunlight through a leaf: seen from the far side it glows in its own, slightly warmer colour. */
export function translucent(fragment: string, amount: number) {
  const direct = "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
  const at = chunk.indexOf(direct);
  if (at < 0) throw new Error("three.js changed its direct light, so leaves cannot glow");
  const lit = `${chunk.slice(0, at + direct.length)}
    reflectedLight.directDiffuse += ${amount.toFixed(3)} * saturate( .25 - dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor * vec3( 1.25, 1.2, .62 ) );${chunk.slice(at + direct.length)}`;
  // Leaves carry the normal of the mass they belong to, which is right for both of their sides.
  const facing = "float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;", begin = THREE.ShaderChunk.normal_fragment_begin;
  if (!begin.includes(facing)) throw new Error("three.js changed how it turns normals, so leaves would be black from behind");
  return fragment.replace("#include <lights_physical_pars_fragment>", lit).replace("#include <normal_fragment_begin>", begin.replace(facing, "float faceDirection = 1.0;"));
}

/** Label every vertex with the connected piece of mesh it belongs to, joining vertices at the same place. */
export function islands(geometry: THREE.BufferGeometry, weld = 1e-5) {
  const { position } = geometry.attributes, parent = Int32Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const places = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${Math.round(position.getX(i) / weld)},${Math.round(position.getY(i) / weld)},${Math.round(position.getZ(i) / weld)}`, first = places.get(key);
    if (first === undefined) places.set(key, i); else join(first, i);
  }
  const count = geometry.index?.count ?? position.count, at = (i: number) => geometry.index?.getX(i) ?? i;
  for (let i = 0; i < count; i += 3) { join(at(i), at(i + 1)); join(at(i), at(i + 2)); }
  return Int32Array.from(parent, (_, i) => find(i));
}

/** Write `_WIND` on a plant that has none: weight by height over each shoot's own foot, flutter on leaves, one phase per shoot. */
export function windWeights(object: THREE.Object3D, options: { height: number; stiffness?: number; seed?: number; flutter?: number }) {
  const { height, stiffness = 2, seed = 145, flutter = 1 } = options, point = new THREE.Vector3();
  object.updateMatrixWorld(true);
  const inverse = object.matrixWorld.clone().invert();
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || mesh.geometry.attributes._wind) return;
    const { geometry } = mesh, { position } = geometry.attributes, own = islands(geometry), foot = new Map<number, number>(), leaf = ((mesh.material as THREE.Material).alphaTest > 0 ? 1 : 0) * flutter;
    const local = inverse.clone().multiply(mesh.matrixWorld), heights = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) { heights[i] = point.fromBufferAttribute(position, i).applyMatrix4(local).y; foot.set(own[i], Math.min(foot.get(own[i]) ?? Infinity, heights[i])); }
    const phases = new Map<number, number>(), data = new Uint8Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      let phase = phases.get(own[i]);
      if (phase === undefined) phases.set(own[i], phase = random(`${seed}/${mesh.name}/${own[i]}`)() * 0.5);
      const h = Math.pow(Math.min(1, Math.max(0, heights[i]) / height), stiffness);
      data.set([Math.round(h * 255), Math.round(Math.min(1, leaf * Math.max(0, heights[i] - foot.get(own[i])!) / (height * 0.3)) * 255), Math.round(phase * 255), 0], i * 4);
    }
    geometry.setAttribute("_wind", new THREE.BufferAttribute(data, 4, true));
  });
  return object;
}
/** The block a game reads: render-engine's `FoliageWind` with `WindWeights::Attribute`. */
export const windData = (plant: FoliageWind, margin = windMargin(plant)) => ({
  schema: "vegetation-motion-v1", owner: "render-engine/foliage-wind", attribute: "_WIND",
  foliageWind: { ...Object.fromEntries(Object.entries(plant).map(([k, v]) => [k, Math.round(v * 1e5) / 1e5])), weights: "attribute" },
  bounds: { maxStrength: 1, maxGustStrength: 0.6, margin: Math.round(margin * 1e4) / 1e4 },
});
