/**
 * The veil: whatever stands between the camera and the hero dithers away, so she is never lost behind a prop. Nothing is
 * sorted or blended; the temporal pass smooths the dots. Shadow passes know nothing of it, so shadows stay whole. Props
 * that come right up to the lens give way too, but not the yard's outer wall or its floor: nothing lies behind those.
 *
 * The main pass starts from the depth of the render system's prepass, so both must cut the same holes. Each calls
 * mtVeiled() with the same view-space position and discards where it says so. A shader that may discard keeps the early
 * depth test only while it writes no depth, so the prepass turns that off for surfaces whose depth it has laid already.
 */
import * as THREE from 'three';
import { HALF_X, HALF_Z } from '../world/layout.js';

/** Shared by reference with every material. xyz: her feet in the world, w: strength, 0 switches the veil off. */
export const veil = { mtVeil: { value: new THREE.Vector4() }, mtVeilTurn: { value: 0 } };

/** World props, walls and defences give way. The floor, the hero, guns and enemies never do. */
export function cuts(material) {
  if (material.mtCuts === undefined) material.mtCuts = !!material.mt && /^(world|horde):(?!basaltFloor)/.test(material.name);
  return material.mtCuts;
}

export const VEIL = /* glsl */`
uniform vec4 mtVeil; uniform float mtVeilTurn;
/** p: view-space position. True where this pixel has to let the hero through. */
bool mtVeiled( vec3 p ) {
  if ( mtVeil.w <= 0.0 ) return false;
  vec3 up = viewMatrix[1].xyz, feet = ( viewMatrix * vec4( mtVeil.xyz, 1.0 ) ).xyz, to = feet + up;
  float reach = length( to ), along = dot( p, to ) / reach, near = length( p ), open = 0.0;
  if ( near < 0.62 ) {
    vec3 world = ( p - viewMatrix[3].xyz ) * mat3( viewMatrix );
    if ( abs( world.x ) < ${(HALF_X - 0.17).toFixed(2)} && abs( world.z ) < ${(HALF_Z - 0.17).toFixed(2)} && world.y > 0.25 ) open = 1.0 - smoothstep( 0.45, 0.62, near );
  }
  if ( along > 0.0 && along < reach - 0.35 ) {
    // Offset from the line of sight, carried on to where she stands: an upright oval a little larger than she is.
    vec3 off = ( p - to * ( along / reach ) ) * ( reach / max( along, 0.05 ) );
    float rise = dot( off, up ), r = sqrt( max( dot( off, off ) - rise * rise, 0.0 ) / 0.42 + rise * rise / 1.4 );
    // Clear right through but for a thin rim: in motion, dots left over her would crawl with the prop instead of with her.
    open = max( open, ( 1.0 - smoothstep( 0.82, 1.08, r ) ) * ( 1.0 - smoothstep( reach - 0.6, reach - 0.35, along ) ) );
  }
  if ( open <= 0.0 ) return false;
  open *= smoothstep( 0.1, 0.3, dot( p - feet, up ) ) * mtVeil.w; // what she stands on stays
  return fract( 52.9829189 * fract( dot( gl_FragCoord.xy + mtVeilTurn, vec2( 0.06711056, 0.00583715 ) ) ) ) < open;
}
`;

const WIDEST = 1.3; // half height of the oval where she stands, in metres
const sight = new THREE.Ray(), box = new THREE.Box3(), at = new THREE.Vector3(), chest = new THREE.Vector3();
let lens = null, playing = false;

/** Call it every frame once the camera is placed; feet is a world position. */
export function setVeil(camera, feet) {
  veil.mtVeil.value.set(feet.x, feet.y, feet.z, THREE.MathUtils.clamp((18 - camera.position.distanceTo(feet)) / 4, 0, 1));
  veil.mtVeilTurn.value = (veil.mtVeilTurn.value + 5.588238) % 357.6;
  lens = camera;
  chest.copy(feet); chest.y += 1;
}

/** Starts each frame without a veil, so it is off unless somebody asks for it. */
export function liftVeil() { veil.mtVeil.value.w = 0; playing = true; }

/**
 * Could this object hide her or crowd the lens? Only then does the prepass use the stand-in that cuts. True for everything until the first
 * update, so the picture drawn behind the loading screen builds those programs. It looks from where the camera is when
 * drawing, which shake or a staged shot may have moved since setVeil: an object missed here would leave a black hole.
 */
export function inTheWay(object) {
  if (!playing) return true;
  if (veil.mtVeil.value.w <= 0) return false;
  if (!object.material.name.startsWith('world:')) return true; // defences are few, and come and go
  sight.origin.setFromMatrixPosition(lens.matrixWorld);
  const reach = sight.origin.distanceTo(chest), of = object.isInstancedMesh ? object : object.geometry;
  sight.direction.subVectors(chest, sight.origin).divideScalar(reach);
  if (!of.boundingBox) of.computeBoundingBox();
  box.copy(of.boundingBox).applyMatrix4(object.matrixWorld).expandByScalar(WIDEST);
  return box.containsPoint(sight.origin) || (!!sight.intersectBox(box, at) && at.distanceTo(sight.origin) < reach);
}
