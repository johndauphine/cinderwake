/**
 * Runtime half of the material library: patches three's standard shader so it samples the packed maps by UV, by
 * object-space or by world-space projection, hides repetition, and layers edge wear, micro detail, rain and heat.
 *
 * Every `#include` of the original shader is left in place, so other systems can still insert code at those points.
 * Our values are applied to the surface before theirs. Names here start with `mt`.
 */

const VERT_PARS = /* glsl */`
varying vec3 vMtP; varying vec3 vMtN; varying vec3 vMtW; varying vec3 vMtWN;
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
  #if MT_MAP == 0
    vMtP = vMtW; vMtN = vMtWN;
  #elif MT_MAP == 1
    // Rest pose in metres, so the pattern sticks to moving and skinned parts and ignores object scale.
    vMtP = position * mtS; vMtN = normal / mtS;
    #ifdef USE_INSTANCING
      vMtP += fract( float( gl_InstanceID ) * vec3( 0.7549, 0.5698, 0.3247 ) ) * 7.0;
    #endif
  #else
    vMtP = vec3( uv, 0.0 ); vMtN = vec3( 0.0, 0.0, 1.0 );
  #endif
}
`;

const FRAG_PARS = /* glsl */`
varying vec3 vMtP; varying vec3 vMtN; varying vec3 vMtW; varying vec3 vMtWN;
uniform sampler2D mtA, mtB, mtM, mtNoise, mtDetail;
uniform vec4 mtTile;   // 1 / tile size, tile size, courses per tile, course phase
uniform vec3 mtTint;
uniform vec4 mtWearC;  // rgb under the surface layer, a wear amount
uniform vec4 mtWearP;  // worn roughness, worn metalness, geometric edge gain, softness
uniform vec4 mtMacro;  // albedo, roughness, warmth, per-block variation
uniform vec4 mtDet;    // frequency per metre, slope, albedo, roughness
uniform vec4 mtMisc;   // normal strength, heat, porosity, wetness
#ifdef MT_PATINA
  uniform vec4 mtPat;  // colour, amount
  uniform vec4 mtPatB; // streakiness, softness, roughness, stain
#endif
uniform float mtRain, mtTime;
uniform vec4 mtFlow;   // direction xy, speed, opacity
#ifdef MT_WET
  uniform sampler2D mtRipple;
#endif

float mtRough, mtMetal, mtAO; vec3 mtSlope, mtEmis;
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

#ifdef MT_FLOW
// Two copies of the map drift along the flow and trade places before either has stretched.
MtTex mtFlowing( vec2 uv, vec2 dx, vec2 dy, vec2 v ) {
  float t = mtTime * 0.22, a = fract( t ), b = fract( t + 0.5 );
  MtTex s = mtTap( uv - v * a + floor( t ) * 0.37, dx, dy ), r = mtTap( uv - v * b + floor( t + 0.5 ) * 0.37 + 0.41, dx, dy );
  float w = abs( a * 2.0 - 1.0 );
  s.a = mix( s.a, r.a, w ); s.b = mix( s.b, r.b, w ); s.m = mix( s.m, r.m, w );
  return s;
}
#endif

void mtPlane( vec2 q, vec2 qx, vec2 qy, float w, float near, inout MtTex s, out vec2 slope, inout float grain ) {
  vec2 uv = q * mtTile.x, dx = qx * mtTile.x, dy = qy * mtTile.x;
  #ifdef MT_FLOW
    vec2 curl = texture2D( mtNoise, uv * 0.35 ).rg;
    MtTex t = mtFlowing( uv, dx, dy, ( mtFlow.xy + curl * 0.35 ) * mtFlow.z );
  #else
    MtTex t = mtSample( uv, dx, dy );
  #endif
  slope = mtUnpack( t.b.rg ) * mtMisc.x;
  if ( near > 0.01 ) {
    vec4 d = textureGrad( mtDetail, q * mtDet.x, qx * mtDet.x, qy * mtDet.x );
    slope += mtUnpack( d.rg ) * mtDet.y * near;
    grain += ( d.b - 0.5 ) * near * w;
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

void mtSurface( inout vec4 diffuseColor ) {
  float dist = length( vViewPosition ), near = 1.0 - smoothstep( 3.0, 13.0, dist );
  vec3 px = dFdx( vMtP ), py = dFdy( vMtP );
  MtTex s = MtTex( vec4( 0.0 ), vec4( 0.0 ), vec4( 0.0 ) );
  mtSlope = vec3( 0.0 ); mtEmis = vec3( 0.0 );
  float grain = 0.0; vec2 g;
  #if MT_MAP == 2
    mtPlane( vMtP.xy, px.xy, py.xy, 1.0, near, s, g, grain ); mtSlope.xy = g;
  #else
    vec3 w = abs( normalize( vMtN ) ); w *= w; w *= w; w *= w; w /= w.x + w.y + w.z;
    w = max( w - 0.03, 0.0 ); w /= w.x + w.y + w.z;
    if ( w.x > 0.0 ) { mtPlane( vMtP.zy, px.zy, py.zy, w.x, near, s, g, grain ); mtSlope.zy += g * w.x; }
    if ( w.y > 0.0 ) { mtPlane( vMtP.xz, px.xz, py.xz, w.y, near, s, g, grain ); mtSlope.xz += g * w.y; }
    if ( w.z > 0.0 ) { mtPlane( vMtP.xy, px.xy, py.xy, w.z, near, s, g, grain ); mtSlope.xy += g * w.z; }
  #endif

  // Skewed projection of the position: continuous everywhere, so broad variation needs one fetch per scale.
  vec2 mp = vMtP.xz + vMtP.y * vec2( 0.37, 0.71 );
  vec4 lo = texture2D( mtNoise, mp * 0.071 ), mi = texture2D( mtNoise, mp * 0.43 + 0.2 );
  float broad = lo.r * 0.65 + mi.g * 0.45;

  vec3 col = s.a.rgb; float h = s.a.a, keep = s.m.a;
  mtRough = s.b.b; mtAO = s.b.a; mtMetal = s.m.r;
  #ifdef MT_BLOCKS
    float id = abs( fract( s.m.r + lo.g * 0.8 ) * 2.0 - 1.0 ) - 0.5;
    mtMetal = 0.0;
    col *= 1.0 + id * mtMacro.w; mtRough += id * 0.1;
    col = mix( col, col * vec3( 1.12, 0.99, 0.86 ), max( id, 0.0 ) * mtMacro.w );
  #endif
  col = mix( col * mtTint, col, keep );
  col *= 1.0 + broad * mtMacro.x;
  col *= mix( vec3( 1.0 ), vec3( 1.09, 1.0, 0.9 ), clamp( lo.b * 2.0 - 1.0 + mi.r * 0.5, -1.0, 1.0 ) * mtMacro.z );
  mtRough += mi.r * mtMacro.y;
  col *= 1.0 + grain * mtDet.z; mtRough += grain * mtDet.w;

  #ifdef MT_PATINA
  {
    // Rust or verdigris. Placement comes from noise in metres, not from the tile, so it never repeats with it.
    float across = vMtP.x + vMtP.z + mi.r * 0.14 + mi.b * 0.05; // bent, so runs never end in straight sides
    float run = texture2D( mtNoise, vec2( across * 0.67, vMtP.y * 0.11 ) ).r;
    float drip = texture2D( mtNoise, vec2( across * 2.9, vMtP.y * 0.17 ) ).g;
    float f = s.m.b + lo.g * 0.75 + lo.r * 0.35 + mi.g * 0.32 + ( run + drip * 0.5 ) * mtPatB.x + grain * 0.2 + mtPat.a - 1.0;
    float stain = smoothstep( 0.28 - mtPatB.y, 0.5, f ), pat = smoothstep( 0.5 - mtPatB.y, 0.5 + mtPatB.y, f );
    float deep = clamp( ( f - 0.5 ) * 0.9, 0.0, 1.0 );
    vec3 pc = mtPat.rgb * ( 0.62 + deep * 0.75 + mi.r * 0.3 + drip * 0.35 + grain * 0.7 + ( s.m.b - 0.45 ) * 0.7 );
    col *= mix( 1.0, 0.6, stain * mtPatB.w );
    col = mix( col, pc, pat * 0.94 );
    // A crisp layer such as paint shows its broken lip: pale on the coat, shadowed just inside.
    float lip = 1.0 - smoothstep( 0.05, 0.2, mtPatB.y );
    col *= 1.0 + lip * ( smoothstep( 0.36, 0.45, f ) * ( 1.0 - pat ) * 0.45 - pat * smoothstep( 0.66, 0.52, f ) * 0.55 );
    mtMetal *= 1.0 - max( pat, stain * 0.35 ); mtRough = mix( mix( mtRough, 0.66, stain * 0.6 ), mtPatB.z + grain * 0.12, pat );
    s.m.g *= 1.0 - 0.55 * pat;
  }
  #endif

  // Wear: the baked field, bevels found from curvature, and noise, against one threshold.
  float curve = mtCurve( normalize( vNormal ), -vViewPosition );
  float bevel = smoothstep( 18.0, 95.0, curve ) * mtWearP.z;
  float field = s.m.g + bevel + mi.g * 0.16 + grain * 0.12 + ( mtWearC.a - 0.5 );
  float worn = smoothstep( 0.86 - mtWearP.w, 0.86 + mtWearP.w, field );
  vec3 under = mtWearC.rgb * ( 0.86 + grain * 0.5 + mi.r * 0.25 );
  col = mix( col, under, worn );
  mtRough = mix( mtRough, mtWearP.x + mi.g * 0.1 - grain * 0.15, worn );
  mtMetal = mix( mtMetal, mtWearP.y, worn );

  float heat = mtMisc.y;
  #ifdef MT_SEAMS
    // Molten joint: a bright thread that widens with heat, with a dull glow bleeding into the glaze.
    s.m.b *= smoothstep( -0.12, 0.16, lo.a + mi.a * 0.5 ); // some breaks stay closed
    float pulse = 0.88 + 0.12 * sin( mtTime * 2.3 + lo.a * 9.0 + mi.a * 5.0 );
    float core = smoothstep( 1.0 - 0.45 * heat, 1.0, s.m.b ), bleed = s.m.b * s.m.b * s.m.b;
    float t = heat * pulse * ( 0.35 + 0.75 * core );
    mtEmis = mtFire( t ) * ( core * 5.5 + bleed * 0.5 * heat ) * smoothstep( 0.02, 0.3, heat );
    // Cold seams read as dull gold fill.
    float cold = smoothstep( 0.92, 1.0, s.m.b ) * ( 1.0 - smoothstep( 0.0, 0.35, heat ) );
    col = mix( col, vec3( 0.36, 0.2, 0.075 ), cold * 0.8 ); mtMetal = max( mtMetal, cold * 0.8 ); mtRough = mix( mtRough, 0.36, cold );
  #endif
  #ifdef MT_SLAG
    // Slow convection opens some areas to bright melt and lets others skin over to dark crust with a few veins.
    float swell = texture2D( mtNoise, mp * 0.23 + mtTime * vec2( 0.006, -0.011 ) ).a + 0.5 * texture2D( mtNoise, mp * 0.71 - mtTime * vec2( 0.009, 0.004 ) ).r;
    float melt = s.m.b * 0.95 + swell * 0.6 + ( heat - 0.7 ) * 0.7 - 0.12;
    float hot = smoothstep( 0.42, 1.15, melt );
    mtEmis = mtFire( hot ) * ( hot * hot * 4.2 + smoothstep( 0.2, 0.6, melt ) * 0.05 ) * smoothstep( 0.0, 0.25, heat );
    col *= 1.0 - hot * 0.9; mtRough = mix( mtRough, 0.45, hot ); mtSlope *= 1.0 - hot * 0.75; mtAO = mix( mtAO, 1.0, hot );
  #endif

  float alpha = diffuseColor.a;
  #ifdef MT_WATER
    vec2 wq = vMtP.xz; vec2 wx = px.xz, wy = py.xz;
    #if MT_MAP == 2
      wq = vMtP.xy; wx = px.xy; wy = py.xy;
    #endif
    vec2 fl = mtFlow.xy * mtFlow.z;
    vec2 s1 = mtUnpack( textureGrad( mtB, wq * 0.31 - fl * mtTime * 0.31 + mtTime * vec2( 0.011, 0.017 ), wx * 0.31, wy * 0.31 ).rg );
    vec2 s2 = mtUnpack( textureGrad( mtB, wq.yx * 0.83 - fl.yx * mtTime * 0.9 - mtTime * vec2( 0.023, 0.014 ), wx.yx * 0.83, wy.yx * 0.83 ).rg ).yx;
    vec2 wave = ( s1 * 0.6 + s2 * 0.5 ) * mtMisc.x;
    #if MT_MAP == 2
      mtSlope = vec3( wave, 0.0 );
    #else
      vec3 wn = abs( normalize( vMtN ) );
      mtSlope = wn.y > 0.5 ? vec3( wave.x, 0.0, wave.y ) : ( wn.x > wn.z ? vec3( 0.0, wave.y, wave.x ) : vec3( wave, 0.0 ) );
    #endif
    float foam = smoothstep( 0.35, 0.95, s.m.b + mi.r * 0.35 + mtWearC.a - 0.75 );
    vec3 v = normalize( vViewPosition ); float fres = pow( 1.0 - clamp( abs( dot( v, normalize( vNormal ) ) ), 0.0, 1.0 ), 3.0 );
    col = mix( mtTint * ( 0.85 + broad * 0.4 ), vec3( 0.5, 0.56, 0.54 ), foam );
    mtRough = mix( 0.05, 0.6, foam ); mtMetal = 0.0; mtAO = 1.0;
    alpha = mix( mix( mtFlow.w, 1.0, fres ), 1.0, foam );
  #endif

  #ifdef MT_WET
  {
    float wet = mtMisc.w * mtRain;
    vec3 wn = normalize( vMtWN );
    float up = clamp( wn.y, 0.0, 1.0 ), side = 1.0 - abs( wn.y );
    float across = dot( vMtP.xz, vec2( 0.83, 0.56 ) ) + dot( vMtP.zx, vec2( 0.0, 0.31 ) );
    // Film: soaked in patches, running in vertical streaks on walls.
    float streak = texture2D( mtNoise, vec2( across * 0.61, vMtP.y * 0.045 ) ).r + 0.5 * texture2D( mtNoise, vec2( across * 2.3, vMtP.y * 0.13 + 0.4 ) ).g;
    float film = wet * clamp( mix( 0.72 + lo.r * 0.5, 0.45 + streak * 1.5, side ), 0.0, 1.0 ) * smoothstep( -0.55, 0.0, wn.y );
    float runny = 0.0;
    if ( side > 0.35 && near > 0.0 ) {
      // Beads sliding down inside the wettest streaks.
      float lane = texture2D( mtNoise, vec2( across * 3.1, vMtP.y * 0.21 + mtTime * 0.085 ) ).r;
      runny = smoothstep( 0.16, 0.4, lane + streak * 0.3 ) * film * near * smoothstep( 0.35, 0.8, side );
    }
    float puddle = 0.0;
    #ifdef MT_PUDDLE
      float bowl = lo.a * 0.55 + mi.r * 0.28 + ( s.m.b - 0.5 ) * 0.7 + ( 0.62 - h ) * 0.55;
      float level = mix( 0.95, -0.16, wet );
      puddle = smoothstep( level - 0.05, level + 0.12, bowl ) * smoothstep( 0.93, 0.985, wn.y ) * step( 0.02, wet );
    #endif
    float soak = max( film, max( puddle, runny * 0.8 ) );
    vec3 deep = col * mix( vec3( 1.0 ), vec3( 0.36, 0.38, 0.4 ) + 0.25 * col, mtMisc.z * ( 1.0 - mtMetal ) );
    col = mix( col, deep, soak );
    mtRough = mix( mtRough, max( mtRough * 0.42, 0.13 ), film * ( 0.55 + 0.45 * mtMisc.z ) );
    mtRough = mix( mtRough, 0.1, runny );
    mtSlope *= 1.0 - 0.3 * film;
    // Standing water: flat, smooth and dimpled by drops.
    mtSlope *= 1.0 - puddle * 0.97;
    mtRough = mix( mtRough, 0.045, puddle );
    col = mix( col, col * 0.7 + vec3( 0.004, 0.006, 0.006 ), puddle );
    mtAO = mix( mtAO, 1.0, puddle * 0.8 );
    if ( up > 0.8 && near > 0.0 ) {
      vec2 r = texture2D( mtRipple, vMtW.xz * 0.72 ).rg + 0.6 * texture2D( mtRipple, vMtW.zx * 1.17 + 0.37 ).gr;
      mtSlope.xz += r * mix( 0.05 * film, 0.3, puddle ) * mtRain * near;
    }
  }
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

/** Turns the slope, a gradient in mapping space, into a view-space normal. Works for any deformation. */
vec3 mtPerturb( vec3 n, float face ) {
  vec3 p = -vViewPosition, sx = dFdx( p ), sy = dFdy( p );
  #if MT_MAP == 2
    vec2 ux = dFdx( vMtP.xy ), uy = dFdy( vMtP.xy );
    vec3 q1 = cross( sy, n ), q0 = cross( n, sx );
    vec3 T = q1 * ux.x + q0 * uy.x, B = q1 * ux.y + q0 * uy.y;
    float det = max( dot( T, T ), dot( B, B ) );
    if ( det < 1e-20 ) return n;
    return normalize( n - ( T * mtSlope.x + B * mtSlope.y ) * inversesqrt( det ) * face );
  #else
    float hx = dot( mtSlope, dFdx( vMtP ) ), hy = dot( mtSlope, dFdy( vMtP ) );
    vec3 r1 = cross( sy, n ), r2 = cross( n, sx );
    float det = dot( sx, r1 ) * face;
    vec3 grad = sign( det ) * ( hx * r1 + hy * r2 );
    vec3 v = abs( det ) * n - grad;
    return dot( v, v ) > 1e-24 ? normalize( v ) : n;
  #endif
}
`;

const after = (src, chunk, code) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/** Rewrites a standard or physical shader. `flags` are MT_* defines, `uniforms` this material's values. */
export function patchSurface(shader, flags, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  const defs = Object.entries(flags).map(([k, v]) => `#define ${k} ${v}`).join('\n');
  shader.vertexShader = after(after(`${defs}\n${shader.vertexShader}`, 'common', VERT_PARS), 'fog_vertex', VERT_MAIN);
  let f = `${defs}\n${shader.fragmentShader}`;
  f = after(f, 'clipping_planes_pars_fragment', FRAG_PARS);
  f = after(f, 'map_fragment', 'mtSurface( diffuseColor );');
  // The include still declares these from the uniforms' names, so code inserted after it sees our values.
  f = f.replace('#include <roughnessmap_fragment>', '#define roughness mtRough\n#include <roughnessmap_fragment>\n#undef roughness');
  f = f.replace('#include <metalnessmap_fragment>', '#define metalness mtMetal\n#include <metalnessmap_fragment>\n#undef metalness');
  f = after(f, 'normal_fragment_maps', 'normal = mtPerturb( normal, faceDirection );');
  f = after(f, 'emissivemap_fragment', 'totalEmissiveRadiance += mtEmis;');
  f = after(f, 'aomap_fragment', `
    reflectedLight.indirectDiffuse *= mtAO;
    reflectedLight.indirectSpecular *= clamp( pow( mtAO, 1.0 + 1.5 * ( 1.0 - mtRough ) ) + 0.04, 0.0, 1.0 );
    reflectedLight.directDiffuse *= mix( 1.0, mtAO, 0.3 );
    reflectedLight.directSpecular *= mix( 1.0, mtAO, 0.5 );`);
  shader.fragmentShader = f;
}

/** Rain response alone, for materials that did not come from this library. */
const WET_FRAG = /* glsl */`
varying vec3 vMtW; varying vec3 vMtWN;
uniform sampler2D mtNoise, mtRipple; uniform float mtRain, mtTime, mtWetAmt;
float mtWetK; vec3 mtWetG;
void mtWetColor( inout vec4 c ) {
  vec3 n = normalize( vMtWN ); float side = 1.0 - abs( n.y );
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
