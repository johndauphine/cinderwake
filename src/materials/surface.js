/**
 * Runtime half of the material library: patches three's standard shader so it samples the packed maps by UV, by
 * object-space or by world-space projection, hides repetition, and layers edge wear, micro detail, rain and heat.
 *
 * Every `#include` of the original shader is left in place, so other systems can still insert code at those points.
 * Our values are applied to the surface before theirs. Names here start with `mt`.
 */

import { VEIL } from './veil.js';

/** How many tanks the shader knows by place and size. */
export const TANKS = 3;

/** A pixel on a tank knows where it is on it: x along the axis, y up, z across, in metres from the centre. w is 1 there. */
const TANK = /* glsl */`
#if defined( MT_PATINA ) && defined( MT_ROWS )
  varying vec2 vMtPipe;
#endif
#if defined( MT_CHIP ) || ( defined( MT_PATINA ) && defined( MT_ROWS ) )
  #define MT_TANK
  varying vec4 vMtTank; varying vec3 vMtSize; // half length, radius, bulge of the ends
#endif
`;

const VERT_PARS = /* glsl */`
${TANK}
#if defined( MT_PATINA ) && defined( MT_ROWS )
  attribute vec2 pipeRun;
#endif
#ifdef MT_SEAMS
  uniform vec3 mtFractureOffset;
#endif
#ifdef MT_TANK
  uniform vec4 mtTankAt[${TANKS}]; uniform vec3 mtTankBy[${TANKS}];
#endif
varying vec3 vMtP; varying vec3 vMtN; varying vec3 vMtW; varying vec3 vMtWN;
#ifdef MT_ALONG
  attribute vec4 grainDir; // optional: unit direction of the board's length, and a random number per board. Zero when absent
#endif
#if MT_MAP == 1 && ! defined( MT_CHIP )
  attribute float piece; // optional: a random number per part of a merged mesh. Zero when absent. Paint has its own chips
#endif
`;

const VERT_MAIN = /* glsl */`
{
  vec4 mtW = vec4( transformed, 1.0 );
  vec3 mtS = vec3( length( modelMatrix[0].xyz ), length( modelMatrix[1].xyz ), length( modelMatrix[2].xyz ) );
  #ifdef USE_BATCHING
    mtW = batchingMatrix * mtW;
    mtS *= vec3( length( batchingMatrix[0].xyz ), length( batchingMatrix[1].xyz ), length( batchingMatrix[2].xyz ) );
  #endif
  #ifdef USE_INSTANCING
    mtW = instanceMatrix * mtW;
    mtS *= vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ), length( instanceMatrix[2].xyz ) );
  #endif
  vMtW = ( modelMatrix * mtW ).xyz;
  vMtWN = inverseTransformDirection( normalize( transformedNormal ), viewMatrix );
  #if defined( MT_PATINA ) && defined( MT_ROWS )
    vMtPipe = pipeRun;
  #endif
  #ifdef MT_TANK
    vMtTank = vec4( 0.0 ); vMtSize = vec3( 1.0 );
    for ( int i = 0; i < ${TANKS}; i++ ) {
      vec3 d = vMtW - mtTankAt[i].xyz; float s = mtTankAt[i].w, c = sqrt( max( 1.0 - s * s, 0.0 ) ); // w: sine of the turn
      d = vec3( d.x * c - d.z * s, d.y, d.x * s + d.z * c );
      if ( abs( d.x ) < mtTankBy[i].x + 0.05 && length( d.yz ) < mtTankBy[i].y + 0.08 ) { vMtTank = vec4( d, 1.0 ); vMtSize = mtTankBy[i]; }
    }
  #endif
  #if MT_MAP == 0
    vMtP = vMtW; vMtN = vMtWN;
  #elif MT_MAP == 1
    // Rest pose in metres, so the pattern sticks to moving and skinned parts and ignores object scale.
    vMtP = position * mtS; vMtN = normal / mtS;
    #ifdef MT_SEAMS
      // Vary glaze fractures between firings. Piece and instance variation below stays in rest space.
      vMtP += mtFractureOffset;
    #endif
    #ifndef MT_CHIP
      vMtP += fract( piece * vec3( 7.549, 5.698, 3.247 ) ) * 9.0;
    #endif
    #ifdef USE_INSTANCING
      vMtP += fract( float( gl_InstanceID ) * vec3( 0.7549, 0.5698, 0.3247 ) ) * 7.0;
    #endif
  #else
    #ifdef MT_ALONG
      vMtP = vec3( uv.yx, 0.0 ); // boards: u runs along the part, the grain of the tile along its v
      if ( dot( grainDir.xyz, grainDir.xyz ) > 0.25 ) {
        // The part says which way it was sawn. z marks the sawn ends, where the rings show instead of the grain.
        vec3 gd = normalize( grainDir.xyz ), gs = cross( normal, gd );
        float ge = step( 0.7, abs( dot( normal, gd ) ) );
        if ( ge > 0.5 ) gs = cross( gd, abs( gd.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) );
        gs = normalize( gs );
        vMtP = vec3( dot( position, gs ), dot( position, ge > 0.5 ? cross( gd, gs ) : gd ), ge );
        vMtP.xy += grainDir.w * vec2( 5.0, 7.0 );
      }
    #else
      vMtP = vec3( uv, 0.0 );
    #endif
    vMtN = vec3( 0.0, 0.0, 1.0 );
  #endif
}
`;

/**
 * Mesh normals in view, mapping and world space. three turns on FLAT_SHADED for geometry without normals as well as for
 * flatShading, and then vNormal does not exist and the normal attribute reads zero, so take them from the position.
 */
const NORMALS = /* glsl */`
#ifdef FLAT_SHADED
  #define MT_VIEW_N cross( dFdx( vViewPosition ), dFdy( vViewPosition ) )
  #define MT_MAP_N cross( dFdx( vMtP ), dFdy( vMtP ) )
  #define MT_WORLD_N cross( dFdx( vMtW ), dFdy( vMtW ) )
#else
  #define MT_VIEW_N vNormal
  #define MT_MAP_N vMtN
  #define MT_WORLD_N vMtWN
#endif
`;

const FRAG_PARS = /* glsl */`
${NORMALS}
${TANK}
varying vec3 vMtP; varying vec3 vMtN; varying vec3 vMtW; varying vec3 vMtWN;
uniform sampler2D mtA, mtB, mtM, mtNoise, mtDetail;
#if MT_MAP == 2
  uniform float mtHose;
#endif
uniform vec4 mtTile;   // 1 / tile size, tile size, courses per tile, course phase
uniform vec3 mtTint;
uniform vec4 mtWearC;  // rgb under the surface layer, a wear amount
uniform vec4 mtWearP;  // worn roughness, worn metalness, geometric edge gain, softness
uniform vec2 mtShore;  // height of standing water nearby, and how far above it the stone stays soaked
uniform vec4 mtMacro;  // albedo, roughness, warmth, per-block variation
uniform vec4 mtDet;    // frequency per metre, slope, albedo, roughness
uniform vec4 mtFine;   // layer for arm's length: frequency per metre, slope, contrast; w: metres that edge wear reaches inwards
uniform vec4 mtMisc;   // normal strength, heat, porosity, wetness
#if defined( MT_PATINA ) || defined( MT_CHIP )
  uniform vec4 mtPat;  // colour, amount
  uniform vec4 mtPatB; // streakiness, softness, roughness, stain
  uniform vec4 mtPatC; // height of the layer in metres, share of broad noise in its placement, how far rims are rubbed clean, how much of its placement follows the weather (on paint: how dull the coat is)
#endif
uniform float mtRain, mtTime;
#ifdef MT_PUDDLE
  uniform vec3 mtYard, mtGap; // half width, half depth and wall height of the yard; breach in its north wall: from x, to x, sill
  uniform vec2 mtRidge; // cliffs on the other three sides: metres behind the wall, height of the crest
#endif
uniform vec4 mtFlow;   // direction xy, speed, opacity
#ifdef MT_WET
  uniform sampler2D mtRipple;
#endif

float mtRough, mtMetal, mtAO, mtLift; vec3 mtSlope, mtEmis; // mtLift: height in metres of layers added at runtime
float mtPool = 0.0, mtSheen = 0.0; // standing water, and how clearly it mirrors: hardly at the shore, fully where it is deep
float mtTooth, mtSpeck; // the arm's length layer, about -0.5..0.5: its height, and the grains of mineral in stone
struct MtTex { vec4 a; vec4 b; vec4 m; };

float mtHash( float n ) { return fract( sin( n * 91.345 + 1.7 ) * 47453.545 ); }
vec2 mtHash2( float n ) { return fract( sin( vec2( n, n + 7.3 ) * vec2( 127.1, 311.7 ) ) * 43758.545 ); }
MtTex mtTap( vec2 uv, vec2 dx, vec2 dy ) {
  return MtTex( textureGrad( mtA, uv, dx, dy ), textureGrad( mtB, uv, dx, dy ), textureGrad( mtM, uv, dx, dy ) );
}
MtTex mtSample( vec2 uv, vec2 dx, vec2 dy ) {
  #ifdef MT_ROWS
    // Each course slides along by its own amount. The cut hides in the joint, so the tile never lines up twice.
    float row = floor( uv.y * mtTile.z + mtTile.w );
    uv.x += mtHash( row );
  #endif
  #ifdef MT_BOARDS
    // Every board is a random one of the tile's, slid along its own length.
    float bx = uv.x * mtTile.z, bi = floor( bx );
    uv = vec2( ( bx - bi + floor( mtHash( bi ) * mtTile.z ) ) / mtTile.z, uv.y + mtHash( bi + 31.0 ) );
  #endif
  #ifdef MT_STOCH
    // Two shifted copies, chosen by slow noise and joined where the relief is highest.
    float k = ( textureLod( mtNoise, uv * 0.19 + 0.13, 2.0 ).a * 0.5 + 0.5 ) * 7.0, i = floor( k ), f = k - i;
    MtTex s = mtTap( uv + mtHash2( i ), dx, dy );
    if ( f > 0.3 ) {
      MtTex t = mtTap( uv + mtHash2( i + 1.0 ), dx, dy );
      float w = smoothstep( 0.35, 0.65, smoothstep( 0.3, 1.0, f ) + ( t.a.a - s.a.a ) * 0.8 );
      s.a = mix( s.a, t.a, w ); s.b = mix( s.b, t.b, w ); s.m = mix( s.m, t.m, w );
    }
    return s;
  #else
    return mtTap( uv, dx, dy );
  #endif
}
vec2 mtUnpack( vec2 e ) { e = e * 2.0 - 1.0; return e / sqrt( max( 1.0 - dot( e, e ), 0.06 ) ); }

void mtPlane( vec2 q, vec2 qx, vec2 qy, float w, float near, float close, inout MtTex s, out vec2 slope, inout float grain ) {
  vec2 uv = q * mtTile.x, dx = qx * mtTile.x, dy = qy * mtTile.x;
  #ifdef MT_SLAG
    uv -= mtFlow.xy * mtFlow.z * mtTime * mtTile.x; // the crust rides along in one piece
  #endif
  #ifdef MT_BEDS
    // Close up the tile is enlarged, and its pixels would line up with the screen on a wall seen square on: a weave. Turn it.
    mat2 turn = mat2( 0.88, 0.475, -0.475, 0.88 );
    MtTex t = mtSample( turn * uv, turn * dx, turn * dy );
    slope = mtUnpack( t.b.rg ) * turn * mtMisc.x;
  #else
    MtTex t = mtSample( uv, dx, dy );
    slope = mtUnpack( t.b.rg ) * mtMisc.x;
  #endif
  if ( near > 0.01 ) {
    vec4 d = textureGrad( mtDetail, q * mtDet.x, qx * mtDet.x, qy * mtDet.x );
    slope += mtUnpack( d.rg ) * mtDet.y * near;
    grain += ( d.b - 0.5 ) * near * w;
  }
  if ( close > 0.0 ) {
    #ifdef MT_BOARDS
      mat2 r = mat2( 1.0, 0.0, 0.0, 0.07 ); // drawn out into fibres
    #else
      mat2 r = mat2( 0.8, 0.6, -0.6, 0.8 ); // turned against the layer above, so neither shows its tile
    #endif
    vec4 d = textureGrad( mtDetail, r * q * mtFine.x, r * qx * mtFine.x, r * qy * mtFine.x );
    slope += ( mtUnpack( d.rg ) * r ) * mtFine.y * close;
    mtTooth += ( d.b - 0.55 ) * 2.6 * close * w; mtSpeck += ( d.a - 0.5 ) * close * w;
  }
  s.a += t.a * w; s.b += t.b * w; s.m += t.m * w;
}

/** Furnace colour for a temperature of 0..1: dull red-orange to pale amber. */
vec3 mtFire( float t ) {
  t = clamp( t, 0.0, 1.0 );
  return mix( vec3( 0.5, 0.045, 0.004 ), mix( vec3( 1.0, 0.105, 0.007 ), vec3( 1.0, 0.545, 0.147 ), t ), smoothstep( 0.0, 0.35, t ) );
}

/** Screen-space curvature of the mesh: finds bevels, so any chamfered part gets worn edges. */
float mtCurve( vec3 n, vec3 p ) {
  vec3 px = dFdx( p ), py = dFdy( p );
  return max( dot( dFdx( n ), px ) / max( dot( px, px ), 1e-9 ), dot( dFdy( n ), py ) / max( dot( py, py ), 1e-9 ) );
}

#ifdef MT_EDGE
float mtRim, mtNook, mtBelow; // 0..1: beside an outer edge, in a corner, under something that juts out
#ifdef CW_SCENE
/** Height of the scene over this surface's plane at p + o, in metres, read from the depth buffer. */
float mtProbe( vec3 p, vec3 n, vec3 o ) {
  vec3 q = p + o; vec4 c = cwProj * vec4( q, 1.0 );
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if ( uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0 ) return 0.0;
  return dot( n, q * ( texelFetch( cwScreen, ivec2( uv * cwRes.xy ), 0 ).b / -q.z ) - p );
}
#endif
/** A mesh cannot tell a material where its edges and fixings are, but the depth around this pixel can. */
void mtSurround( float dist, float curve, float ragged, float drip ) {
  mtRim = mtNook = mtBelow = 0.0;
  #ifdef CW_SCENE
    if ( cwOn < 0.5 || dist > 10.0 ) return;
    vec3 p = -vViewPosition, n = normalize( MT_VIEW_N ) * ( gl_FrontFacing ? 1.0 : -1.0 );
    vec3 up = viewMatrix[1].xyz, v = up - n * dot( up, n );
    float upright = dot( v, v );
    if ( upright < 0.1 ) v = viewMatrix[0].xyz - n * dot( viewMatrix[0].xyz, n );
    v = normalize( v ); vec3 u = cross( n, v );
    float r = mtFine.w * clamp( 0.6 + ragged, 0.12, 1.7 );
    float e = 0.0025 + 0.0014 * dist + r * r * max( curve, 0.0 ) * 0.7; // depth precision, and the fall of a round part
    vec4 h = vec4( mtProbe( p, n, u * r ), mtProbe( p, n, -u * r ), mtProbe( p, n, v * r ), mtProbe( p, n, -v * r ) );
    vec4 lowr = smoothstep( vec4( e ), vec4( e * 2.5 ), -h ), high = smoothstep( vec4( e ), vec4( e * 2.5 ), h ) * step( h, vec4( 0.08 ) );
    mtRim = max( max( lowr.x, lowr.y ), max( lowr.z, lowr.w ) );
    mtNook = max( max( high.x, high.y ), max( high.z, high.w ) );
    if ( upright > 0.5 ) {
      vec2 k = vec2( mtProbe( p, n, v * 0.06 * drip ), mtProbe( p, n, v * 0.19 * drip ) );
      vec2 out2 = smoothstep( vec2( e ), vec2( e * 2.5 ), k ) * step( k, vec2( 0.12 ) );
      mtBelow = max( max( high.z, out2.x ), max( out2.y * 0.6, smoothstep( e, e * 2.5, -k.y ) * 0.5 ) );
    }
    float fade = 1.0 - smoothstep( 6.0, 10.0, dist );
    mtRim *= fade; mtNook *= fade; mtBelow *= fade;
  #endif
}
#endif

void mtSurface( inout vec4 diffuseColor ) {
  float dist = length( vViewPosition ), near = 1.0 - smoothstep( 3.0, 13.0, dist );
  vec3 px = dFdx( vMtP ), py = dFdy( vMtP );
  MtTex s = MtTex( vec4( 0.0 ), vec4( 0.0 ), vec4( 0.0 ) );
  mtSlope = vec3( 0.0 ); mtEmis = vec3( 0.0 );
  float grain = 0.0; vec2 g; mtLift = 0.0; mtTooth = mtSpeck = 0.0;

  // Skewed projection of the position: continuous everywhere, so broad variation needs one fetch per scale.
  vec2 mp = vMtP.xz + vMtP.y * vec2( 0.37, 0.71 );
  vec4 lo = texture2D( mtNoise, mp * 0.071 ), mi = texture2D( mtNoise, mp * 0.43 + 0.2 );
  float broad = lo.r * 0.65 + mi.g * 0.45;
  float close = ( 1.0 - smoothstep( 1.4, 4.2, dist ) ) * clamp( 0.95 + mi.a * 0.5, 0.65, 1.3 );
  // Seen almost edge on, grit is squeezed into upright fibres and stone passes for timber. Let it fade with the angle.
  float edgeOn = ( 1.0 - smoothstep( 0.12, 0.62, abs( dot( normalize( vViewPosition ), normalize( MT_VIEW_N ) ) ) ) ) * step( 0.95, mtMisc.z ) * ( 1.0 - smoothstep( 0.6, 0.9, abs( normalize( MT_WORLD_N ).y ) ) );
  near *= 1.0 - 0.85 * edgeOn; close *= 1.0 - 0.9 * edgeOn;
  #ifdef MT_WATER
    // Water has no use for the packed maps here: its waves and foam are read below.
  #elif MT_MAP == 2
    mtPlane( vMtP.xy, px.xy, py.xy, 1.0, near, close, s, g, grain ); mtSlope.xy = g;
  #else
    // Smooth normals can point sideways on a face that lies flat, as they do along the rim of a slab. Projecting by them
    // would drag the texture into hair, so a plane only counts where the real face can carry it.
    vec3 w = abs( normalize( MT_MAP_N ) ), fw = abs( normalize( cross( px, py ) + 1e-20 ) );
    float flush = smoothstep( 0.72, 0.97, dot( w, fw ) ); // 0 on thin bevels, where full relief would fray the light's edge
    w *= w; w *= w; w *= w; w = ( w + 1e-3 ) * smoothstep( 0.22, 0.5, fw ); w /= w.x + w.y + w.z;
    w = max( w - 0.07, 0.0 ); w /= w.x + w.y + w.z;
    if ( w.x > 0.0 ) { mtPlane( vMtP.zy, px.zy, py.zy, w.x, near, close, s, g, grain ); mtSlope.zy += g * w.x; }
    if ( w.y > 0.0 ) { mtPlane( vMtP.xz, px.xz, py.xz, w.y, near, close, s, g, grain ); mtSlope.xz += g * w.y; }
    if ( w.z > 0.0 ) { mtPlane( vMtP.xy, px.xy, py.xy, w.z, near, close, s, g, grain ); mtSlope.xy += g * w.z; }
    mtSlope *= mix( 0.25, 1.0, flush );
  #endif

  mtSlope *= 1.0 - 0.75 * edgeOn;
  vec3 col = s.a.rgb; float h = s.a.a, keep = s.m.a;
  col = mix( col, vec3( dot( col, vec3( 0.3333 ) ) * 0.5 + 0.055 ), edgeOn * 0.45 );
  #ifdef MT_BEDS
    // The bed of the rock: level bands, which stay level from any side, where grit alone would squeeze into upright bark.
    vec2 bq = vec2( ( vMtP.x + vMtP.z ) * 0.16, vMtP.y * 1.7 + mi.r * 0.12 );
    col *= 1.0 + texture2D( mtNoise, bq ).r * ( 0.22 + 0.3 * edgeOn ) * ( 1.0 - abs( normalize( MT_WORLD_N ).y ) );
  #endif
  mtRough = s.b.b; mtAO = s.b.a; mtMetal = s.m.r;
  #ifdef MT_BLOCKS
    float id = abs( fract( s.m.r + lo.g * 0.8 ) * 2.0 - 1.0 ) - 0.5;
    mtMetal = 0.0;
    col *= 1.0 + id * mtMacro.w; mtRough += id * 0.1;
    col = mix( col, col * vec3( 0.9, 1.0, 1.08 ), max( id, 0.0 ) * mtMacro.w );
  #endif
  col = mix( col * mtTint, col, keep );
  col *= 1.0 + broad * mtMacro.x;
  col *= mix( vec3( 1.0 ), vec3( 1.09, 1.0, 0.9 ), clamp( lo.b * 2.0 - 1.0 + mi.r * 0.5, -1.0, 1.0 ) * mtMacro.z );
  mtRough += mi.r * mtMacro.y;
  col *= ( 1.0 + grain * mtDet.z ) * ( 1.0 + mtTooth * mtFine.z ) * ( 1.0 + mtSpeck * 2.0 ); mtRough += grain * mtDet.w + mtTooth * mtFine.z * 0.25;

  // Bevels found from curvature: every edge of the mesh wears, whatever the texture does there.
  float curve = mtCurve( normalize( MT_VIEW_N ), -vViewPosition );
  float bevel = smoothstep( 12.0, 75.0, curve ), rim = bevel, nook = 0.0, below = 0.0;
  vec2 fall = vec2( vMtP.x + vMtP.z, vMtP.y ); // the way water takes: across it, and down
  #if defined( MT_PATINA ) && defined( MT_ROWS )
    // On a horizontal main a thread of rain follows gravity around the pipe.
    // Using x + z here would turn every trail into a diagonal stripe.
    if ( vMtPipe.y > 0.01 ) fall.x = vMtPipe.x * vMtPipe.y + vMtP.y - vMtW.y;
  #endif
  #ifdef MT_TANK
    // On a tank it runs round the shell and straight down the ends. Seams are the edges of the bands and the rims of the ends.
    vec3 tp = vMtTank.xyz; float onTank = step( 0.999, vMtTank.w ), ends = 0.0, seam = 9.0, rivet = 0.0;
    if ( onTank > 0.0 ) {
      float ax = abs( tp.x ), last = vMtSize.x - vMtSize.z;
      ends = step( last, ax ); fall = vec2( ends > 0.5 ? tp.z : tp.x, tp.y );
      #ifdef MT_CHIP
        float inner = ax;
      #else
        float inner = abs( ax - vMtSize.x * 0.33 );
      #endif
      if ( ends < 0.5 ) seam = abs( min( inner, abs( ax - last + 0.1 ) ) - 0.09 );
      else seam = vMtSize.z < 0.1 ? max( vMtSize.y - length( tp.yz ), 0.0 ) : ax - last + 0.01;
      rivet = abs( fract( atan( tp.z, tp.y ) * 6.3662 ) * 2.0 - 1.0 ); // forty to a band: 1 beside one, 0 between two
    }
  #endif
  #if defined( MT_EDGE ) || defined( MT_PATINA )
    // Seen along the cube's diagonal, so small marks keep their shape on faces of every direction.
    vec2 cp = vec2( vMtP.x - vMtP.y, ( vMtP.x + vMtP.y ) * 0.577 - vMtP.z * 1.155 ) * 0.87 + vec2( mi.r, mi.b - 0.45 ) * 0.22;
    vec4 fine = texture2D( mtNoise, cp * 1.3 );
  #endif
  #ifdef MT_EDGE
    // What collects under a bolt or a ledge leaves it in separate threads, each as long as it likes.
    float thread = texture2D( mtNoise, vec2( ( fall.x + mi.b * 0.03 ) * 3.7, fall.y * 0.19 ) ).g;
    float seek = dist;
    #ifdef MT_TANK
      seek += 99.0 * onTank * mtPatC.w; // a tank knows its edges, so it need not look for them
    #endif
    mtSurround( seek, curve, mi.r * 0.7 + fine.r * 0.9 + grain * 0.6, clamp( 0.55 + thread * 1.5 + grain * 0.5, 0.1, 1.5 ) );
    rim = max( bevel, mtRim ); nook = mtNook; below = mtBelow * smoothstep( -0.1, 0.35, thread + fine.r * 0.3 );
  #endif

  // Stone breaks along its worn edges: bites out of every bevel, and on the ground grit packed into the quieter stretches.
  if ( mtMisc.z > 0.95 && near > 0.0 ) {
    float lip = bevel * near;
    if ( lip > 0.0 ) {
      // Explicit gradients, so the rest of the floor really skips these reads.
      vec2 mx = px.xz + px.y * vec2( 0.37, 0.71 ), my = py.xz + py.y * vec2( 0.37, 0.71 );
      vec4 bite = textureGrad( mtNoise, mp * 2.3 + vMtP.y * 0.9, mx * 2.3 + px.y * 0.9, my * 2.3 + py.y * 0.9 );
      vec4 chew = textureGrad( mtNoise, mp * 8.1 - vMtP.y * 3.1, mx * 8.1 - px.y * 3.1, my * 8.1 - py.y * 3.1 );
      float gone = lip * smoothstep( -0.05, 0.2, bite.r + chew.g * 0.6 ), grit = lip * smoothstep( 0.0, 0.25, mi.b - 0.4 + bite.g * 0.6 ) * ( 1.0 - gone ) * smoothstep( 0.25, 0.6, normalize( MT_WORLD_N ).y );
      col *= 1.0 + gone * ( chew.r * 0.6 - 0.12 ) - lip * 0.12;
      col = mix( col, vec3( 0.052, 0.044, 0.036 ) * ( 1.0 + chew.b * 0.8 + mtSpeck ), grit * 0.8 );
      mtLift += ( chew.r * 0.5 + bite.r ) * lip * 0.012 - gone * 0.01;
      mtRough = mix( mtRough, 0.95, max( gone, grit ) ); bevel *= 1.0 - gone; rim = bevel; // broken stone is no paler than the rest
    }
  }

  #ifdef MT_BOARDS
  {
    // Fire took some boards more than others. Placed in metres, so the burn never repeats with the tile.
    float bn = mtHash( floor( vMtP.x * mtTile.x * mtTile.z ) + 77.0 );
    float burn = smoothstep( -0.62, 0.08, mi.r * 0.7 + lo.g * 0.6 + ( bn - 0.45 ) * 0.7 + ( s.m.b - 0.5 ) * 0.5 + rim * 0.25 );
    col = mix( col, col * vec3( 0.085, 0.088, 0.096 ), burn * 0.96 ); mtRough = mix( mtRough, 0.62, burn * 0.6 );
    mtSlope *= 1.0 + burn * 0.9; s.m.g *= 1.0 - burn;
    #ifdef MT_ALONG
      float sawn = smoothstep( 0.4, 0.6, vMtP.z );
      if ( sawn > 0.0 ) {
        // End grain: wide arcs of growth rings, grey and dark because the cut end drinks the rain.
        vec2 heart = abs( fract( vMtP.xy * vec2( 0.9, 0.7 ) ) - 0.5 ) / vec2( 0.9, 0.7 ) + vec2( 0.0, 0.06 );
        float ring = fract( ( length( heart ) + mi.r * 0.05 + fine.r * 0.008 ) * 130.0 ); // slow pale growth, then a narrow dark line
        ring = mix( 1.0 - smoothstep( 0.3, 0.85, ring ) * ( 1.0 - smoothstep( 0.9, 1.0, ring ) ), 0.6, smoothstep( 0.0015, 0.0035, max( length( px.xy ), length( py.xy ) ) ) );
        vec3 ends = mix( vec3( dot( mtWearC.rgb, vec3( 0.3333 ) ) ), mtWearC.rgb, 0.35 ) * mix( 0.2, 0.42, ring );
        ends *= ( 1.0 + mi.g * 0.6 + fine.g * 0.7 + mtTooth * 0.4 ) * ( 1.0 - 0.75 * burn );
        col = mix( col, ends, sawn ); mtRough = mix( mtRough, 0.9, sawn ); mtSlope *= 1.0 - sawn;
        s.m.g *= 1.0 - sawn;
      }
    #endif
  }
  #endif

  #ifdef MT_CHIP
  {
    // Paint broken through to red primer and then steel, from the rims inwards. Rust sits in the older, deeper chips.
    float dull = mtPatC.w, weep = 0.0, hurt = 0.0;
    if ( dull > 0.0 ) {
      // Oxide red under soot. Soot lies on top and hangs below; down the sides the rain has washed lanes through it.
      float lean = normalize( MT_WORLD_N ).y, lane = thread + fine.r * 0.2, plate = 0.0;
      float soot = 0.3 + 0.4 * smoothstep( 0.35, 0.95, lean + mi.r * 0.3 ) + 0.35 * smoothstep( 0.1, -0.75, lean + mi.r * 0.4 );
      float clean = smoothstep( 0.02, 0.3, -lane ) * smoothstep( -0.5, 0.1, lean ) * ( 1.0 - smoothstep( 0.6, 0.95, lean ) );
      if ( onTank > 0.0 ) {
        float lap = -0.5 * vMtSize.y, zz = abs( tp.z ), ax = abs( tp.x ), low = smoothstep( 0.3, -0.7, tp.y / vMtSize.y );
        float hang = smoothstep( -0.18, 0.24, lane + fine.g * 0.22 ); // what runs down does so in separate threads
        plate = mtHash( sign( tp.x ) * ( 2.0 + ends * 3.0 ) + ( ends < 0.5 && tp.y < lap ? 11.0 : 0.0 ) ) - 0.5;
        // Water stands along the bands and the rims, longest underneath, and bleeds out beside the rivets.
        float reach = max( ( 0.05 + 0.08 * low ) * ( 0.6 + rivet * 0.8 + mi.r * 1.3 + fine.r * 1.4 ), 0.008 );
        weep = ( 1.0 - smoothstep( 0.0, reach, seam ) ) * ( 0.7 + 0.4 * low );
        // How far below a fitting this is: on the ends the door, its bar and the sight glass, on the shell the manhole and the tappings.
        float drop = -1.0, len = 0.3 + 0.6 * clamp( lane + 0.3, 0.0, 1.0 );
        if ( ends > 0.5 ) {
          drop = zz < 0.4 ? -0.16 - sqrt( 0.16 - zz * zz ) - tp.y : ( zz < 0.49 ? -0.2 - tp.y : -1.0 );
          if ( zz < 0.075 && tp.y > 0.0 ) drop = 0.4 - tp.y;
        } else {
          if ( ax < 0.34 ) { drop = vMtSize.y - tp.y; len *= 1.5; }
          if ( tp.z > 0.0 && abs( abs( ax - 0.76 ) - 0.38 ) < 0.07 ) drop = 0.14 - tp.y;
          // The lap of the lower plates flakes, and the saddles hold the wet.
          float off = tp.y - lap;
          hurt = 0.34 * ( 1.0 - smoothstep( 0.0, max( 0.05 + 0.05 * mi.g + 0.04 * fine.r, 0.01 ), abs( off + 0.012 ) ) );
          weep = max( weep, max( hurt * 1.6, hang * 0.8 * step( off, 0.0 ) * ( 1.0 - smoothstep( 0.02, 0.3, -off ) ) ) );
          weep = max( weep, ( 1.0 - smoothstep( 0.0, reach, max( abs( ax - 1.14 ) - 0.1, 0.0 ) ) ) * smoothstep( -0.1, -0.25, tp.y ) );
          mtLift += 0.002 * smoothstep( -0.002, 0.002, off ) * near;
        }
        if ( drop > 0.0 ) weep = max( weep, hang * ( 1.0 - smoothstep( 0.15 * len, len, drop ) ) );
        // Carts bump into the lowest part.
        hurt += ( 0.2 * smoothstep( -0.35, -0.6, tp.y ) + 0.22 * weep ) * smoothstep( -0.1, 0.3, mi.g + fine.g * 0.5 );
      }
      vec3 coat = mtTint * mix( vec3( 0.46, 0.4, 0.36 ), vec3( 0.3, 0.38, 0.4 ), plate + 0.5 ) * ( 1.0 + grain * mtDet.z );
      coat = mix( coat, vec3( 0.014, 0.012, 0.0115 ), soot * ( 1.0 - 0.85 * clean ) );
      col = mix( col, coat, dull ); mtRough = mix( mtRough, 0.76 - 0.16 * clean + grain * 0.1, dull );
      mtMetal = mix( mtMetal, 0.5, dull ); // half a metal, so that it throws back red and no grey sky: that is what made it pink
    }
    float f = hurt + s.m.b + lo.g * 0.22 + mi.g * 0.3 + grain * 0.3 + rim * ( 0.3 + mi.r * 0.35 + fine.r * 0.35 + s.m.b * 0.35 ) + nook * 0.2 + mtPat.a - 1.0;
    float e = max( fwidth( f ), mtPatB.y ), chip = smoothstep( 0.5 - e, 0.5 + e, f ), bare = smoothstep( 0.56 - e, 0.56 + e, f );
    float rust = bare * smoothstep( -0.1, 0.35, lo.r + mi.b - 0.5 + fine.g * 0.7 + nook * 0.5 );
    float tone = clamp( 0.5 + grain * 1.6 + mtTooth * 1.4 + fine.r * 0.7, 0.0, 1.0 );
    vec3 steel = mix( mix( mtWearC.rgb, vec3( 0.035, 0.032, 0.031 ), dull ) * ( 0.75 + grain * 0.6 + mtTooth * 0.7 ), mix( mtPat.rgb * mix( vec3( 0.28 ), vec3( 1.7, 1.55, 1.4 ), tone * tone ), mix( vec3( 0.014, 0.008, 0.006 ), vec3( 0.075, 0.026, 0.009 ), tone * tone ), dull ), rust );
    // Rust creeps under the film around a chip and washes down from every fixing above.
    float creep = smoothstep( 0.22, 0.5, f ) * ( 0.35 + 0.65 * clamp( mi.r + 0.5, 0.0, 1.0 ) ) * 0.7, wash = max( below * ( 0.65 + 0.5 * s.m.b ), weep * ( 1.0 + 0.4 * mi.b + grain ) );
    creep *= mix( 1.0, 0.15 + weep, dull ); // on the red coat only where water has been
    float seep = clamp( creep + wash * 0.75, 0.0, 0.85 ) * ( 1.0 - chip );
    vec3 run = mix( mtPat.rgb * ( 0.7 + tone * 0.6 ), mix( vec3( 0.1, 0.034, 0.01 ), vec3( 0.014, 0.007, 0.005 ), smoothstep( 0.2, 0.65, seep + grain * 0.5 + fine.r * 0.3 ) ) * ( 0.45 + tone * 1.1 ), dull ); // orange where thin, nearly black where thick
    col = mix( col, run, dull > 0.0 ? smoothstep( 0.05, 0.5, seep ) * 0.92 : seep ); mtRough = mix( mtRough, 0.78, seep );
    col = mix( col, mix( vec3( 0.045, 0.021, 0.016 ) * ( 0.8 + mtTooth ), steel, bare ), chip );
    col *= 1.0 - 0.5 * chip * ( 1.0 - smoothstep( 0.5, 0.53, f ) );      // shadow under the lip
    mtRough = mix( mtRough, mix( 0.7, mix( 0.34, 0.9, rust ), bare ), chip );
    mtMetal = mix( mtMetal * ( 1.0 - seep * ( 1.0 - 0.7 * dull ) ), bare * ( 1.0 - rust ) * 0.95, chip );
    s.m.g *= ( 1.0 - chip ) * ( 1.0 - 0.8 * dull ); bevel *= 1.0 - max( chip, dull ); rim = 0.0;
    mtLift -= ( chip * 0.6 + bare * 0.4 - rust * ( 0.4 + grain ) ) * 0.0007 * near;
  }
  #endif

  #ifdef MT_PATINA
  {
    // Rust or verdigris. Placement comes from noise in metres, not from the tile, so it never repeats with it.
    float across = fall.x + mi.r * 0.14 + mi.b * 0.05; // bent, so runs never end in straight sides
    float run = texture2D( mtNoise, vec2( across * 0.67, fall.y * 0.11 ) ).r;
    float drip = texture2D( mtNoise, vec2( across * 2.9, fall.y * 0.17 ) ).g;
    vec4 crumb = vec4( 0.0 ); vec2 cx = dFdx( cp ) * 3.1, cy = dFdy( cp ) * 3.1;
    if ( near > 0.0 ) crumb = textureGrad( mtNoise, mat2( 0.6, 0.8, -0.8, 0.6 ) * cp * 3.1, cx, cy ) * near;
    // Broad noise suits walls. On a long pipe it only makes bands, so a thin coat is broken up by small patches instead.
    // Weather: green where rain lies and runs, bare brown where the part hangs over itself. Chance only frays that.
    float sky = normalize( MT_WORLD_N ).y + mi.r * 0.35 + drip * 0.5, chance = 1.0 - 0.72 * mtPatC.w;
    float f = s.m.b + ( ( lo.g * 0.75 + lo.r * 0.35 ) * mtPatC.y + mi.g * 0.32 ) * chance + ( run * mtPatC.y + drip * 0.5 ) * mtPatB.x
      + mtPatC.w * ( 0.3 * smoothstep( -0.75, 0.1, sky ) - 0.14 )
      + ( fine.r * 0.4 + fine.g * 0.25 ) * ( 1.0 - mtPatC.y ) * clamp( 0.6 + lo.b * 0.8, 0.2, 1.2 ) * chance + crumb.r * 0.16 + grain * 0.25 + mtTooth * 0.15 + mtPat.a - 1.0
      + nook * 0.24 + below * 0.3 - rim * mtPatC.z;
    float pale = 0.6;
    #ifdef MT_ROWS
      // Condensation creeps around collars and follows the underside.
      // Discharge pits build up pale salts while other joints stay dry.
      float wash = 0.0, bloom = 0.0, lower = 0.0;
      if ( abs( vMtPipe.y ) > 0.01 ) {
        float seed = floor( vMtP.y - vMtW.y + 0.01 ) * 4.83;
        float age = mtHash( floor( vMtPipe.x ) + seed );
        float leak = mtHash( floor( vMtPipe.x + 0.5 ) + seed * 7.29 + 0.34 );
        float flange = abs( fract( vMtPipe.x + 0.5 ) - 0.5 ) * abs( vMtPipe.y );
        float underside = vMtPipe.y > 0.0 ? 1.0 - smoothstep( -0.96, 0.38, sky ) : 0.22;
        float collar = 1.0 - smoothstep( 0.048, 0.21 + 0.28 * leak, flange + 0.13 * drip + 0.11 * fine.g );
        float streak = smoothstep( -0.04, 0.23, drip + 0.51 * run + 0.19 * fine.r + 0.12 * crumb.r );
        lower = underside * (0.59 + 0.32 * streak);
        wash = clamp( lower * 0.63 + collar * (0.21 + 0.67 * streak), 0.0, 1.0 );
        bloom = collar * smoothstep( -0.11, 0.2, run + 0.49 * fine.g + 0.16 * crumb.r )
              * (0.41 + 0.54 * leak) * (1.0 - wash * 0.76);
        f = 0.674 + 0.16 * (age - 0.5) + (f - 0.6) * 0.22 + 0.28 * mi.g + 0.17 * fine.r
          + 0.1 * crumb.r + 0.18 * bloom - 0.08 * lower - 0.16 * wash;
        col = mix( col, vec3(0.034, 0.021, 0.014) * (0.81 + mi.r), collar * 0.76 );
        pale = 0.18 + age * 0.44;
        s.m.g *= 0.43;
      }
    #endif
    #ifdef MT_TANK
      if ( onTank * mtPatC.w > 0.0 ) {
        // Worn brown beside the rivets, and two runs below the manhole that the rain keeps clean.
        float gone = 1.0 - smoothstep( 0.0, max( 0.05 * ( 0.7 + rivet * 0.7 + mi.r + fine.r * 1.3 ), 0.008 ), seam );
        float lane = abs( abs( tp.x + 0.06 ) - 0.27 + mi.b * 0.08 ), down = vMtSize.y - tp.y;
        gone = max( gone, ( 1.0 - smoothstep( 0.015, 0.05 + 0.03 * fine.r, lane ) ) * ( 1.0 - smoothstep( 0.5, 1.5, down + drip ) ) * ( 1.0 - ends ) );
        f += 0.05 - 0.45 * gone; pale = 0.3;
      }
    #endif
    float e = max( mtPatB.y, fwidth( f ) * 0.7 );
    float stain = smoothstep( 0.2, 0.52, f ), pat = smoothstep( 0.5 - e, 0.5 + e, f ), deep = clamp( ( f - 0.5 ) * 1.6, 0.0, 1.0 );
    // Three tones in separate scales: dark where it is young, the named colour, and dry pale dust on the oldest, thickest part.
    float crust = clamp( mtPatC.x * 600.0, 0.35, 1.0 );
    float v = crumb.r * 0.95 + crumb.g * 0.6 + fine.r * 0.35 + grain * 1.2 + mtTooth * 0.7 - deep * 0.1;
    float mid = mix( clamp( 0.45 + drip * 1.3, 0.0, 1.0 ), smoothstep( -0.16, 0.12, v ), pale * 1.6667 ), old = smoothstep( 0.24, 0.5, v );
    vec3 pc = mtPat.rgb * mix( mix( vec3( 0.3, 0.27, 0.27 ), vec3( 0.9 ), mid ), vec3( 1.65, 1.75, 1.85 ), old * pale );
    pc = mix( mtPat.rgb * 0.8, pc, 0.2 + 0.8 * crust ) * ( 1.0 + mtTooth * 0.7 );
    // It stains the metal well past its own edge.
    col = mix( col, col * 0.5 + mtPat.rgb * 0.3, stain * mtPatB.w );
    col = mix( col, pc, pat * 0.95 );
    mtLift += pat * ( 0.35 + 0.35 * mid + 0.6 * old + mtTooth * 0.5 ) * mtPatC.x * near;
    mtMetal *= 1.0 - max( pat, stain * 0.5 ); mtRough = mix( mix( mtRough, 0.68, stain * 0.6 ), mtPatB.z + grain * 0.12 - ( 1.0 - mid ) * 0.12, pat );
    s.m.g *= 1.0 - 0.55 * pat;
    #ifdef MT_ROWS
      if ( abs( vMtPipe.y ) > 0.01 ) {
        col *= 1.0 - wash * vec3(0.61, 0.54, 0.49) - lower * vec3(0.21, 0.17, 0.15);
        col = mix( col, vec3(0.10, 0.215, 0.16) * (0.89 + fine.g), bloom );
        mtRough = mix( mtRough, 0.18 + 0.12 * fine.r, wash );
        mtLift += 0.0012 * near * (bloom - 0.37 * wash);
      }
    #endif
    #ifdef MT_EDGE
      // Heavy scale flakes from iron edges. The new recess catches water and cuts the specular line.
      float oxide = smoothstep( 0.0008, 0.0015, mtPatC.x ) * near;
      float lip = oxide * smoothstep( 0.06, 0.62, max( bevel, rim * 0.61 ) );
      float flake = fine.g + 0.57 * crumb.r + mi.r * 0.19 + mtTooth * 0.2 + grain * 0.1;
      float edge = max( 0.021, fwidth( flake ) * 0.58 );
      // Exposed corners have little metal behind the scale. The flake can
      // run straight through a hot glint at the corner into the adjacent face.
      float breach = flake + 0.085 * stain + 0.09 * bevel + 0.17 * crumb.g;
      float nick = lip * smoothstep( 0.098 - edge, 0.098 + edge, breach );
      // A rolled-up burr catches the sky. Oxide gathers just under its lip,
      // with a scar of clean steel showing through at the deepest point.
      float burr = lip * ( 1.0 - smoothstep( 0.004, 0.017 + edge * 0.8, abs( breach - 0.098 ) ) );
      float steel = nick * smoothstep( 0.34, 0.53, flake + 0.12 * crumb.b );
      float trail = oxide * ( 1.0 - abs( normalize( MT_WORLD_N ).y ) ) * smoothstep( 0.09, 0.32, drip + run * 0.65 ) * max( below, stain );
      col = mix( col, mix( pc, vec3( 0.013, 0.009, 0.007 ), 0.77 ), nick );
      float exposed = max( steel * 0.64, burr );
      col = mix( col, mtWearC.rgb * (0.88 + crumb.r * 0.54), exposed );
      col *= 1.0 - vec3( 0.18, 0.5, 0.6 ) * trail;
      mtLift += 0.0011 * burr - nick * (0.0033 + 0.002 * crumb.g + 0.0026 * steel) - trail * 0.00035;
      mtRough = mix( mix( mtRough, 0.92, nick ), 0.28 + 0.1 * fine.b, exposed );
      mtMetal = mix( mtMetal * (1.0 - max( nick, 0.35 * trail )), 0.93, exposed );
      float keepEdge = 1.0 - max( nick, burr * 0.85 );
      s.m.g *= keepEdge; bevel *= keepEdge; rim *= keepEdge;

      // Oxide grows out in scales. The heavy islands lift clear of the
      // substrate, then split along a dark undercut and leave a wet pit.
      // Reuse the colour mask so the relief follows the actual corrosion.
      vec2 sc = ( cp + vec2( crumb.g, crumb.r ) * 0.006 ) * 6.2;
      vec2 dx = dFdx( sc ), dy = dFdy( sc );
      float detail = oxide * (1.0 - smoothstep( 0.018, 0.049, max( length( dx ), length( dy ) ) ));
      if ( detail > 0.0 ) {
        vec4 pore = textureGrad( mtNoise, sc, dx, dy );
        // Separate the crumbling scale, charcoal magnetite and polished
        // faces. The same grains cut into colour, height and roughness.
        vec4 tooth = textureGrad( mtNoise, sc * 3.4 + 0.17, dx * 3.4, dy * 3.4 );
        float porous = pore.r * 0.9 + pore.g * 0.38 + 0.37 * tooth.r + 0.54 * grain;
        float crusted = smoothstep( 0.28, 0.68, f + 0.52 * porous + 0.18 * crumb.g );
        float mask = max( nick, max( crusted, 0.39 * stain + 0.51 * pat ) ) * detail;
        float split = crumb.r * 0.69 + crumb.g * 0.32 + fine.r * 0.25 + porous * 0.65;
        float high = smoothstep( -0.15, 0.19, split );
        float pit = smoothstep( 0.12, 0.33, pore.g + 0.64 * tooth.g - 0.43 * porous );
        float grit = smoothstep( 0.06, 0.31, porous + 0.41 * tooth.g );
        float polish = smoothstep( 0.02, 0.33, tooth.r + 0.35 * crumb.g + 0.33 * pore.r );
        float glint = max( burr, polish * max( 0.88 * steel, 1.0 - crusted ) ) * (1.0 - pit);
        float lane = smoothstep( 0.015, 0.2, run + 0.55 * drip - 0.21 * porous );
        float water = (1.0 - high * 0.76) * max( lane, pit * 0.91 );
        // Avoid a drawn contour along a complete flake. At the perforations
        // a fragment of rough mill scale meets the slick bottom of a pit.
        mtSlope *= 1.0 + mask * (0.67 * high - 0.79 * water);
        mtLift += mask * (0.0011 * high + 0.00064 * grit - 0.00165 * pit + 0.00091 * tooth.r);
        vec3 dry = mix( vec3(0.021, 0.011, 0.007), vec3(0.106, 0.039, 0.015), high * (0.45 + 0.52 * grit) );
        dry *= clamp( 0.96 + 0.93 * tooth.r + 1.31 * grain + 0.24 * crumb.r, 0.22, 1.68 );
        vec3 layer = mix( dry, vec3(0.011, 0.008, 0.007), max( pit, water * 0.77 ) );
        col = mix( col, mix( layer, mtWearC.rgb * (0.66 + 0.46 * grit), glint ), mask );
        mtRough = mix( mtRough, mix( 0.87 + 0.34 * tooth.r, 0.19 + 0.16 * porous, max( glint, water ) ), mask );
        mtMetal = mix( mtMetal, 0.064 + 0.89 * glint, mask );
        mtAO *= 1.0 - pit * mask * 0.32;
        s.m.g *= 1.0 - mask;
        bevel *= 1.0 - mask;
        rim *= 1.0 - mask;
      }
    #endif
  }
  #endif

  // Wear: the baked field, bevels and noise, against one threshold.
  float field = s.m.g + max( bevel, rim * 0.85 ) * mtWearP.z + mi.g * 0.16 + grain * 0.12 + mtTooth * 0.12 - nook * 0.2 + ( mtWearC.a - 0.5 );
  float worn = smoothstep( 0.86 - mtWearP.w, 0.86 + mtWearP.w, field );
  vec3 under = mtWearC.rgb * ( 0.86 + grain * 0.5 + mtTooth * 0.4 + mi.r * 0.25 );
  col = mix( col, under, worn );
  mtRough = mix( mtRough, mtWearP.x + mi.g * 0.1 - grain * 0.15 + mtTooth * 0.2, worn );
  mtMetal = mix( mtMetal, mtWearP.y, worn );

  float heat = mtMisc.y;
  #ifdef MT_SEAMS
    // Molten joint: a bright thread that widens with heat, with a dull glow bleeding into the glaze.
    s.m.b *= smoothstep( -0.12, 0.16, lo.a + mi.a * 0.5 ); // some breaks stay closed
    float pulse = 0.88 + 0.12 * sin( mtTime * 2.3 + lo.a * 9.0 + mi.a * 5.0 );
    float core = smoothstep( 1.0 - 0.45 * heat, 1.0, s.m.b ), bleed = s.m.b * s.m.b * s.m.b;
    float t = sqrt( heat ) * pulse * ( 0.3 + 0.75 * core );
    mtEmis = mtFire( t ) * ( core * 5.5 + bleed * 0.6 * sqrt( heat ) ) * smoothstep( 0.02, 0.3, heat );
    // Cold seams read as dull gold fill.
    float cold = smoothstep( 0.92, 1.0, s.m.b ) * ( 1.0 - smoothstep( 0.0, 0.35, heat ) );
    col = mix( col, vec3( 0.36, 0.2, 0.075 ), cold * 0.8 ); mtMetal = max( mtMetal, cold * 0.8 ); mtRough = mix( mtRough, 0.36, cold );
  #endif
  #ifdef MT_SLAG
    // Slow convection opens some areas to bright melt and lets others skin over to dark crust with a few veins.
    vec2 sq = mp / clamp( mtTile.y * 0.25, 0.3, 1.5 );
    float swell = texture2D( mtNoise, sq * 0.23 + mtTime * vec2( 0.006, -0.011 ) ).a * 0.8 + texture2D( mtNoise, sq * 0.61 - mtTime * vec2( 0.009, 0.004 ) ).a * 0.6;
    // Where the melt wells up it is open and bright right across; elsewhere only the deepest cracks show a dull line.
    float melt = s.m.b * 0.16 + swell * 1.1 + heat - 0.7 - ( h - 0.5 ) * 0.14;
    float hot = smoothstep( 0.1, 0.95, melt ), glow = smoothstep( -0.1, 0.5, melt ); hot *= hot;
    mtEmis = mtFire( hot * 0.8 ) * ( hot * 1.7 + glow * glow * 0.14 ) * smoothstep( 0.0, 0.25, heat );
    mtLift += ( 1.0 - glow ) * 0.006 * near; // cooled plates stand proud of the melt
    col *= 1.0 - glow * 0.7; mtRough = mix( mtRough, 0.5, hot ); mtSlope *= 1.0 - hot * 0.85; mtAO = mix( mtAO * 0.4, 1.0, glow ); // burnt glass: hardly answers the light
  #endif

  float alpha = diffuseColor.a;
  #ifdef MT_WATER
    vec3 wn = abs( normalize( MT_MAP_N ) );
    vec2 wq = vMtP.xy, wx = px.xy, wy = py.xy;
    #if MT_MAP != 2
      if ( wn.y > 0.6 ) { wq = vMtP.xz; wx = px.xz; wy = py.xz; } else if ( wn.x > wn.z ) { wq = vMtP.zy; wx = px.zy; wy = py.zy; }
    #endif
    vec2 fl = mtFlow.xy * mtFlow.z;
    vec2 s1 = mtUnpack( textureGrad( mtB, wq * 0.31 - fl * mtTime * 0.31 + mtTime * vec2( 0.011, 0.017 ), wx * 0.31, wy * 0.31 ).rg );
    vec2 s2 = mtUnpack( textureGrad( mtB, wq.yx * 0.83 - fl.yx * mtTime * 0.9 - mtTime * vec2( 0.023, 0.014 ), wx.yx * 0.83, wy.yx * 0.83 ).rg ).yx;
    vec2 wave = ( s1 * 0.6 + s2 * 0.5 ) * mtMisc.x;
    #if MT_MAP == 2
      mtSlope = vec3( wave, 0.0 );
    #else
      mtSlope = wn.y > 0.6 ? vec3( wave.x, 0.0, wave.y ) : ( wn.x > wn.z ? vec3( 0.0, wave.y, wave.x ) : vec3( wave, 0.0 ) );
    #endif
    // Lace of fine foam, dragged by the waves. Foam at the banks is drawn by the world's water skin.
    float depth = 9.0;
    #ifdef CW_SCENE
      if ( cwOn > 0.5 ) depth = max( cwSceneDepth( gl_FragCoord.xy ) - vViewPosition.z, 0.0 ) * ( 0.25 + abs( normalize( MT_VIEW_N ).z ) );
    #endif
    vec2 fq = wq * mtDet.x - fl * mtTime * mtDet.x + wave * 0.035;
    float lace = textureGrad( mtDetail, fq, wx * mtDet.x, wy * mtDet.x ).b, fine = textureGrad( mtDetail, fq * 2.7 + 0.31, wx * mtDet.x * 2.7, wy * mtDet.x * 2.7 ).b;
    float cover = clamp( mi.r * 0.5 + lo.g * 0.6 + mtWearC.a - 0.42, 0.0, 0.62 ) * ( 0.25 + 0.75 * near );
    float foam = smoothstep( 0.98 - cover, 1.75 - cover, lace * 0.75 + fine * 0.4 ) * 0.8;
    vec3 v = normalize( vViewPosition ); float fres = pow( 1.0 - clamp( abs( dot( v, normalize( MT_VIEW_N ) ) ), 0.0, 1.0 ), 3.0 );
    col = mix( mtTint * ( 0.85 + broad * 0.4 ), vec3( 0.4, 0.455, 0.45 ), foam );
    mtRough = mix( 0.05 + 0.13 * ( 1.0 - near ), 0.6, foam ); mtMetal = 0.0;
    mtAO = 0.78; // the walls of the channel hide the lower sky
    float clear = exp( -depth * 3.2 );      // the bed drowns within a metre
    col *= 1.0 - 0.5 * ( 1.0 - clear ) * ( 1.0 - foam );
    alpha = mix( mix( mtFlow.w * 0.6, 1.0, max( fres, 1.0 - clear ) ), 1.0, foam ) * smoothstep( 0.0, 0.16, depth ); // no hard line at the bank
  #endif

  #ifdef MT_WET
  {
    float wet = mtMisc.w * mtRain;
    vec3 wn = normalize( MT_WORLD_N );
    float up = clamp( wn.y, 0.0, 1.0 ), side = 1.0 - abs( wn.y );
    float across = dot( vMtP.xz, vec2( 0.83, 0.56 ) ) + dot( vMtP.zx, vec2( 0.0, 0.31 ) );
    // Film: soaked in patches, running in vertical streaks on walls.
    across += ( mi.r * 0.16 + mi.b * 0.08 ) * mtMisc.z; // on stone the water finds its way round the relief
    vec2 tall = mix( vec2( 0.045, 0.13 ), vec2( 0.17, 0.55 ), mtMisc.z );
    float streak = texture2D( mtNoise, vec2( across * 0.61, vMtP.y * tall.x ) ).r + 0.5 * texture2D( mtNoise, vec2( across * 2.3, vMtP.y * tall.y + 0.4 ) ).g;
    float film = wet * clamp( mix( 0.72 + lo.r * 0.5, 0.55 + streak * 1.4, side ), 0.0, 1.0 ) * smoothstep( -0.55, 0.0, wn.y );
    float runny = 0.0;
    if ( side > 0.35 && near > 0.0 ) {
      // Beads sliding down inside the wettest streaks.
      float lane = texture2D( mtNoise, vec2( across * 3.1, vMtP.y * 0.21 + mtTime * 0.085 ) ).r;
      runny = smoothstep( 0.06, 0.32, lane + streak * 0.45 - ( h - 0.6 ) * 0.5 ) * film * near * smoothstep( 0.35, 0.8, side ) * ( 1.0 - 0.6 * mtMisc.z );
    }
    #if defined( MT_EDGE ) && defined( MT_PATINA )
      // On exposed plate a film joins up in the low spots. Dry mill
      // scale and high spots interrupt the reflection even in the rain.
      float metalSkin = max( smoothstep(0.0008, 0.0015, mtPatC.x), mtPatC.w );
      float pool = smoothstep(0.92, 0.997, up);
      float hold = mix(0.44 * streak + 0.41 * thread + 0.37 * fine.r + 0.32 * mi.a, lo.a + 0.42 * mi.r + 0.16 * fine.r, pool);
      float low = 0.19 * (0.52 - h) - 0.045 * grain - 0.037 * mtTooth;
      float slick = smoothstep(0.016, 0.135, hold + low) * smoothstep(0.05, 0.53, wet);
      slick *= smoothstep(-0.67, 0.0, wn.y) * metalSkin * (1.0 - 0.57 * mtRough) * mix(0.29, 0.83, pool);
      film = max(film * (1.0 - metalSkin * 0.47), slick);
      mtRough = mix(mtRough, 0.114, slick);
      mtSlope *= 1.0 - slick * 0.77;
      col *= 1.0 - 0.26 * slick;
      if (close > 0.0 && wet > 0.0 && metalSkin > 0.0) {
        // Pinned drops keep their centres in surface space. Their contact
        // angle steepens towards the bottom on a vertical face.
        vec2 st = vec2(vMtP.x - vMtP.z, vMtP.y + 0.63 * (vMtP.x + vMtP.z)) * 64.0;
        vec2 cell = floor(st);
        float seed = mtHash(cell.x + 7.153 * cell.y);
        vec2 d = fract(st) - 0.18 - 0.64 * fract(seed * vec2(8.31, 19.1));
        float bead = 1.0 - smoothstep(0.0001, 0.006 + 0.014 * seed, dot(d, d));
        bead *= smoothstep(0.72, 0.81, seed) * close * wet * (1.0 - slick);
        mtLift += bead * 0.0017;
        mtRough = mix(mtRough, 0.071, min(1.0, bead * 2.2));
      }
    #endif
    #ifdef MT_BEDS
      // Below the south main, salts have tracked down from the wall
      // sockets, supports and valve. Recessed joints hold the rain.
      if (vMtW.z > 23.34 && vMtW.y < 6.62 && abs(vMtW.x) > 4.6) {
        float x = abs(vMtW.x), depth = 6.5 - vMtW.y;
        float line = (x - 5.9) / 3.7043;
        float discharge = mtHash( floor(line + 0.5) + 0.74 * sign(vMtW.x) );
        float root = min( abs(vMtW.x - 8.2), abs(vMtW.x + 7.4) );
        float collar = abs( fract(line + 0.5) - 0.5 ) * 3.7043;
        float radius = min( collar, root * 0.8 + 0.03 );
        vec2 tracks = vec2( x + 0.037 * mi.a + 0.031 * (h - 0.42), vMtW.y );
        vec4 deposit = texture2D( mtNoise, tracks * vec2(1.37, 0.129) );
        float edge = radius + 0.17 * deposit.r + 0.24 * mi.r + 0.13 * streak;
        float width = 0.32 + 0.25 * discharge + 0.1 * deposit.g;
        float extent = smoothstep(0.1, 0.53, depth) * (1.0 - smoothstep(1.6, 6.29, depth - 2.9 * deposit.g - 1.2 * discharge));
        float bleed = (1.0 - smoothstep(0.05, width, edge)) * extent * (0.54 + 0.46 * discharge);
        float salts = smoothstep(0.02, 0.30, deposit.g + 0.52 * streak + 0.09 * h);
        col *= 1.0 - 0.57 * bleed;
        col = mix(col, vec3(0.079, 0.154, 0.117) * (0.74 + deposit.r + 0.63 * grain), salts * bleed * 0.69);
        film = max(film, bleed);
        mtRough = mix(mtRough, 0.37, bleed * (0.84 - 0.57 * salts));
      }
    #endif
    float puddle = 0.0, wade = 0.0; // standing water, and how far it covers the relief of the stone: none at the shore, all where it is deep
    #ifdef MT_PUDDLE
      // A broad basin sets the water table. Real slab heights, recessed mortar and riven relief cut into it.
      float bowl = lo.a + mi.a * 0.16 - mix( 0.9, -0.02, wet ), lies = smoothstep( 0.93, 0.985, wn.y ) * step( 0.02, wet );
      // Divided by its own slope the noise becomes metres from the shore, so margins keep one width everywhere.
      vec3 wx = dFdx( vMtW ), wy = dFdy( vMtW ); float bx = dFdx( bowl ), by = dFdy( bowl ), area = wx.x * wy.z - wx.z * wy.x;
      vec2 slant = vec2( bx * wy.z - by * wx.z, by * wx.x - bx * wy.x ) / ( abs( area ) < 1e-9 ? 1e-9 : area );
      float drop = clamp( -0.006 - vMtW.y, -0.019, 0.036 ) * ( 1.0 - smoothstep( 0.065, 0.1, abs( vMtW.y ) ) );
      float shore = bowl / clamp( length( slant ), 0.08, 0.6 ) + drop * 9.5 + ( 0.7 - h ) * 0.56 + ( s.m.b - 0.5 ) * 0.12;
      // Backwash wets the paving on both sides of the west drain.
      if (vMtW.x < -25.5 && vMtW.y < 0.18 && abs(vMtW.z + 10.6) < 3.7) {
        vec2 delta = vec2(vMtW.z + 10.6, vMtW.x + 30.55);
        float edge = length(vec2(max(0.0, abs(delta.x) - 1.23), delta.y * 0.59));
        float surge = sin(3.2 * mtTime - 5.0 * edge + mi.g * 2.0);
        float spray = 1.01 - edge + 0.39 * mi.g + 0.23 * mi.r + 0.069 * surge;
        shore = max(shore, spray + (0.64 - h) * 0.35);
      }
      float px1 = min( fwidth( shore ), 0.2 );
      puddle = smoothstep( -0.095, 0.115 + px1, shore ) * lies;
      float deepness = smoothstep( 0.0, 0.45, shore ) * lies, damp = smoothstep( -0.8 - mi.r * 0.4, 0.03, shore + mi.b * 0.16 + ( 0.62 - h ) * 0.3 ) * lies;
      // The stone around it has drunk its fill. The bed starts as dark as that, so no line runs along the shore, and goes on darkening.
      float bed = clamp( 1.1 + dot( mtSlope.xz, vec2( 1.3, 0.9 ) ) + ( h - 0.7 ) * 4.0, 0.3, 2.0 ) * mix( 0.35, 1.0, mtAO );
      col *= mix( 1.0 - 0.27 * damp, mix( 0.7, bed * 0.32, deepness ), puddle );
      mtRough = mix( mtRough, 0.64, damp * 0.72 ); film = max( film, damp );
      wade = smoothstep( -0.065, 0.28, shore + ( 0.7 - h ) * 0.22 ) * puddle;
      mtPool = wade; mtSheen = mix( 0.57, 1.0, wade );
    #endif
    // Splash zone above standing water: soaked dark, ragged along its top.
    float tide = 1.0 - smoothstep( 0.55, 1.0, ( vMtW.y - mtShore.x ) / max( mtShore.y * ( 1.0 + mi.r * 0.7 + mi.b * 0.3 ), 1e-3 ) );
    film = max( film, tide * wet );
    float soak = max( film, runny * 0.8 ) * ( 1.0 - 0.3 * puddle ); // light comes back out of clear water
    vec3 deep = col * mix( vec3( 1.0 ), vec3( 0.36, 0.38, 0.4 ) + 0.25 * col, mtMisc.z * ( 1.0 - mtMetal ) );
    col = mix( col, deep, soak );
    // Rough stone drinks the rain: it darkens, and shines only where water runs. Metal and glaze carry a film on top.
    mtRough = mix( mtRough, max( mtRough * mix( 0.42, mix( 0.84, 0.8, side ), mtMisc.z ), 0.13 ), film );
    mtRough = mix( mtRough, 0.3, tide * tide * wet * 0.8 );
    mtRough = mix( mtRough, mix( 0.1, 0.6, mtMisc.z ), runny ); // above 0.46 the renderer does not march reflections
    mtSlope *= 1.0 - 0.3 * film * ( 1.0 - mtMisc.z );
    // Standing water: flat, smooth and dimpled by drops.
    mtSlope *= 1.0 - smoothstep( 0.0, 0.55, wade ) * 0.97; // flat first and smooth after, or every ridge along the shore would flash
    mtRough = mix( mtRough, 0.062, smoothstep( 0.12, 0.95, wade ) );
    mtAO = mix( mtAO, 1.0, puddle * 0.3 );
    #ifdef MT_PUDDLE
      // Wind: slow, shallow waves, so the mirror image bends and never lies there as one even tone.
      if ( puddle > 0.0 ) mtSlope.xz += ( texture2D( mtNoise, vMtW.xz * 0.83 + mtTime * vec2( 0.021, 0.013 ) ).rb + texture2D( mtNoise, vMtW.zx * 2.1 - mtTime * vec2( 0.017, 0.03 ) ).gr * 0.5 ) * 0.022 * wade;
    #endif
    if ( up > 0.8 && near > 0.0 ) {
      vec2 r = texture2D( mtRipple, vMtW.xz * 0.72 ).rg + 0.6 * texture2D( mtRipple, vMtW.zx * 1.17 + 0.37 ).gr;
      mtSlope.xz += r * mix( 0.05 * film, 0.28, wade ) * mtRain * near;
    }
  }
  #endif

  #if MT_MAP == 2
    if ( mtHose > 0.5 ) {
      // The jacket is wound over wire. A cracked ochre tracer follows its
      // length and the cloth backing shows where it has skidded on stone.
      vec2 q = vMtP.xy;
      vec4 worn = texture2D( mtNoise, q * vec2( 7.6, 1.34 ) );
      float split = smoothstep( 0.16, 0.33, worn.r + 0.53 * worn.g + grain * 0.48 );
      float angle = q.y * 47.0 + q.x * 5.0;
      float filterWidth = 1.0 - smoothstep( 0.17, 0.59, fwidth( angle ) );
      float rib = filterWidth * (1.0 - smoothstep( 0.02, 0.23, abs( fract( angle ) - 0.5 ) ));
      float dye = abs( fract( q.x * 10.0 + 0.13 * sin( q.y * 3.1 ) ) - 0.5 );
      float band = (1.0 - smoothstep( 0.026, 0.047, dye )) * smoothstep(-0.09, 0.22, worn.g + grain * 0.8);
      vec3 skin = col * vec3(0.26, 0.66, 1.14) * (0.95 + 0.7 * worn.r);
      skin = mix( skin, vec3(0.085, 0.057, 0.019), band * 0.72 );
      col = mix( skin, vec3(0.048, 0.052, 0.054) * (0.74 + grain * 1.8), split );
      col *= 1.0 - rib * 0.66;
      mtLift += near * (0.001 * rib - 0.0016 * split);
      mtRough = 0.8 + grain * 0.4 + 0.1 * split + 0.12 * worn.g;
      // Pinned beads break the long bronze sun reflection over the crown.
      vec2 st = q * 72.0, cell = floor( st );
      float seed = mtHash( cell.x + 5.13 * cell.y );
      vec2 off = fract( st ) - 0.25 - 0.5 * fract( seed * vec2( 6.4, 11.7 ) );
      float bead = (1.0 - smoothstep( 0.012, 0.068, dot( off, off ) )) * smoothstep( 0.45, 0.79, seed );
      bead *= filterWidth * smoothstep( 0.0, 0.45, normalize( MT_WORLD_N ).y );
      mtLift += 0.0014 * bead;
      mtRough = mix( mtRough, 0.09, bead );
      mtMetal = 0.0;
    }
  #endif

  #ifdef MT_GLASS
    // Light that crosses the pane loses more the longer its path: clear face on, deep amber towards the rim.
    float gc = clamp( abs( dot( normalize( vViewPosition ), normalize( MT_VIEW_N ) ) ), 0.0, 1.0 ), path = 1.0 / max( sqrt( 1.0 - ( 1.0 - gc * gc ) / 2.4 ), 0.2 );
    float skin = s.m.g; // dust and dried drops
    alpha = 1.0 - exp( -mtFlow.w * path * ( 1.0 + 2.2 * pow( 1.0 - gc, 3.0 ) ) ) * ( 1.0 - 0.45 * skin );
    col *= alpha;
  #endif

  #ifdef MT_CUTOUT
    // Keep bars their true width up close, and dissolve into an even screen of holes once they are under a pixel.
    float cw = fwidth( s.a.a ), far = smoothstep( 0.5, 1.4, max( length( px ), length( py ) ) * 90.0 );
    float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    alpha = mix( ( s.a.a - 0.5 ) / max( cw, 0.02 ) + alphaTest, step( ign, s.a.a * 1.15 ), far );
  #endif

  mtRough = clamp( mtRough, 0.04, 1.0 );
  mtMetal = clamp( mtMetal, 0.0, 1.0 );
  diffuseColor = vec4( diffuseColor.rgb * max( col, vec3( 0.0 ) ), alpha );
}

/** Tilts n by a height in metres, read from its screen derivatives. */
vec3 mtRaise( vec3 n, float hx, float hy, float face ) {
  vec3 p = -vViewPosition, sx = dFdx( p ), sy = dFdy( p ), r1 = cross( sy, n ), r2 = cross( n, sx );
  float det = dot( sx, r1 ) * face;
  vec3 v = abs( det ) * n - sign( det ) * ( hx * r1 + hy * r2 );
  return dot( v, v ) > 1e-24 ? normalize( v ) : n;
}

/** Turns the slope, a gradient in mapping space, into a view-space normal. Works for any deformation. */
vec3 mtPerturb( vec3 n, float face ) {
  float lx = dFdx( mtLift ), ly = dFdy( mtLift );
  #if MT_MAP == 2
    vec3 p = -vViewPosition, sx = dFdx( p ), sy = dFdy( p );
    n = mtRaise( n, lx, ly, face );
    vec2 ux = dFdx( vMtP.xy ), uy = dFdy( vMtP.xy );
    vec3 q1 = cross( sy, n ), q0 = cross( n, sx );
    vec3 T = q1 * ux.x + q0 * uy.x, B = q1 * ux.y + q0 * uy.y;
    float det = max( dot( T, T ), dot( B, B ) );
    if ( det < 1e-20 ) return n;
    return normalize( n - ( T * mtSlope.x + B * mtSlope.y ) * inversesqrt( det ) * face );
  #else
    return mtRaise( n, dot( mtSlope, dFdx( vMtP ) ) + lx, dot( mtSlope, dFdy( vMtP ) ) + ly, face );
  #endif
}
`;

/**
 * What a pool mirrors. The march over the screen finds what is in view. For the rest the ray is followed to the walls
 * round the yard: below their tops it meets dark stone, above them the cliffs inland, and beyond those or through the
 * breach the sky, as bright as it looks.
 * Water also throws back half of what stone does when seen from above, so there the floor shows through.
 */
const POOL = /* glsl */`
#if defined( STANDARD ) && defined( OPAQUE ) && defined( ENVMAP_TYPE_PMREM ) && defined( CW_SCENE )
  if ( mtPool > 0.0 ) {
    vec3 mr = inverseTransformDirection( reflect( -geometryViewDir, geometryNormal ), viewMatrix );
    vec2 mt2 = ( sign( mr.xz ) * mtYard.xy - vMtW.xz ) / ( abs( mr.xz ) + 1e-4 ) * sign( mr.xz );
    float mt = max( min( mt2.x, mt2.y ), 0.0 ), mx = vMtW.x + mr.x * mt;
    float gap = mr.z < 0.0 && mt2.y < mt2.x ? smoothstep( mtGap.x - 1.0, mtGap.x + 1.0, mx ) * ( 1.0 - smoothstep( mtGap.y - 1.0, mtGap.y + 1.0, mx ) ) : 0.0;
    float top = mix( mtYard.z, mtGap.z, gap ), open = smoothstep( top - 4.0, top + 0.5, vMtW.y + mr.y * mt ); // waves lift the pale horizon over the wall
    float land = 1.0 - smoothstep( 0.5, 0.7, -mr.z / max( length( mr.xz ), 1e-4 ) );
    float crest = mix( 1.0, smoothstep( mtRidge.y - 8.0, mtRidge.y + 8.0, vMtW.y + mr.y * ( mt + mtRidge.x ) ), land );
    vec3 sky = getIBLRadiance( geometryViewDir, geometryNormal, 0.05 ) * 0.75, seen = sky * mix( 0.2, mix( 0.35, 1.0, crest ), open );
    seen = mix( seen, cwHit.rgb, cwHit.a );
    float mf = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 );
    radiance = mix( radiance, seen * ( 0.024 + 0.976 * mf ) / ( 0.04 + 0.96 * mf ) * mtSheen, mtPool );
  }
#endif`;

const after = (src, chunk, code) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/** Rewrites a standard or physical shader. `flags` are MT_* defines, `uniforms` this material's values, `cut` adds the veil. */
export function patchSurface(shader, flags, uniforms, cut) {
  Object.assign(shader.uniforms, uniforms);
  const defs = Object.entries(flags).map(([k, v]) => `#define ${k} ${v}`).join('\n');
  shader.vertexShader = after(after(`${defs}\n${shader.vertexShader}`, 'common', VERT_PARS), 'fog_vertex', VERT_MAIN);
  let f = `${defs}\n${shader.fragmentShader}`;
  f = after(f, 'clipping_planes_pars_fragment', FRAG_PARS);
  if (cut) f = after(after(f, 'common', VEIL), 'clipping_planes_fragment', 'if ( mtVeiled( -vViewPosition ) ) discard;');
  f = after(f, 'map_fragment', 'mtSurface( diffuseColor );');
  // The include still declares these from the uniforms' names, so code inserted after it sees our values.
  f = f.replace('#include <roughnessmap_fragment>', '#define roughness mtRough\n#include <roughnessmap_fragment>\n#undef roughness');
  f = f.replace('#include <metalnessmap_fragment>', '#define metalness mtMetal\n#include <metalnessmap_fragment>\n#undef metalness');
  f = after(f, 'normal_fragment_maps', 'normal = mtPerturb( normal, faceDirection );');
  f = after(f, 'emissivemap_fragment', 'totalEmissiveRadiance += mtEmis;');
  if (flags.MT_PUDDLE) f = after(f, 'lights_fragment_maps', POOL);
  f = after(f, 'aomap_fragment', `
    reflectedLight.indirectDiffuse *= mtAO;
    reflectedLight.indirectSpecular *= clamp( pow( mtAO, 1.0 + 1.5 * ( 1.0 - mtRough ) ) + 0.04, 0.0, 1.0 );
    reflectedLight.directDiffuse *= mix( 1.0, mtAO, 0.3 );
    reflectedLight.directSpecular *= mix( 1.0, mtAO, 0.5 );`);
  shader.fragmentShader = f;
}

/** Rain response alone, for materials that did not come from this library. */
const WET_FRAG = /* glsl */`
${NORMALS}
varying vec3 vMtW; varying vec3 vMtWN;
uniform sampler2D mtNoise, mtRipple; uniform float mtRain, mtTime, mtWetAmt;
float mtWetK; vec3 mtWetG;
void mtWetColor( inout vec4 c ) {
  vec3 n = normalize( MT_WORLD_N ); float side = 1.0 - abs( n.y );
  float a = dot( vMtW.xz, vec2( 0.83, 0.87 ) );
  float st = texture2D( mtNoise, vec2( a * 0.61, vMtW.y * 0.045 ) ).r + 0.5 * texture2D( mtNoise, vec2( a * 2.3, vMtW.y * 0.13 + mtTime * 0.05 ) ).g;
  mtWetK = mtWetAmt * mtRain * clamp( mix( 0.75 + texture2D( mtNoise, vMtW.xz * 0.07 ).r * 0.5, 0.45 + st * 1.5, side ), 0.0, 1.0 ) * smoothstep( -0.55, 0.0, n.y );
  c.rgb *= 1.0 - 0.5 * mtWetK;
  vec2 r = texture2D( mtRipple, vMtW.xz * 0.72 ).rg;
  mtWetG = ( viewMatrix * vec4( r.x, 0.0, r.y, 0.0 ) ).xyz * 0.12 * mtWetK * smoothstep( 0.8, 0.98, n.y );
}
`;

export function patchWetOnly(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = after(after(shader.vertexShader, 'common', 'varying vec3 vMtW; varying vec3 vMtWN;'), 'fog_vertex', `{
    vec4 mtW = vec4( transformed, 1.0 );
    #ifdef USE_BATCHING
      mtW = batchingMatrix * mtW;
    #endif
    #ifdef USE_INSTANCING
      mtW = instanceMatrix * mtW;
    #endif
    vMtW = ( modelMatrix * mtW ).xyz;
    vMtWN = inverseTransformDirection( normalize( transformedNormal ), viewMatrix );
  }`);
  let f = after(shader.fragmentShader, 'common', WET_FRAG);
  f = after(f, 'color_fragment', 'mtWetColor( diffuseColor );');
  f = after(f, 'roughnessmap_fragment', 'roughnessFactor = mix( roughnessFactor, max( roughnessFactor * 0.42, 0.1 ), mtWetK );');
  f = after(f, 'normal_fragment_maps', 'normal = normalize( normal - mtWetG );');
  shader.fragmentShader = f;
}
