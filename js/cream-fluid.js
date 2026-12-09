/* ==========================================================================
   js/cream-fluid.js · Física real de líquidos viscosos en Three.js (optimizado)
   --------------------------------------------------------------------------
   Optimizaciones de alto rendimiento (cero cambios visuales):
   - Matriz exacta SVG <-> WebGL calculada analíticamente en JS (0 getScreenCTM,
     0 getBoundingClientRect por frame -> CERO forced synchronous layouts).
   - Quad acotado al vaso/chorro en vertex shader con vSvgP interpolado por GPU:
     descarta ~80 % de píxeles vacíos antes de ejecutar el fragment shader.
   - antialias: false (todos los bordes ya usan smoothstep analítico en GLSL),
     sin asignaciones Float32Array por frame, pausa automática al estabilizar
     olas o al ocultar la pestaña, y DPR/columnas adaptativos vía FresasPerf.
   ========================================================================== */
(function (global) {
  'use strict';

  var perf = global.FresasPerf || {
    fluidCols: 128,
    fluidSubsteps: 3,
    creamDpr: function () { return Math.min(Math.max(global.devicePixelRatio || 1, 1.5), 2.0); }
  };
  var COLS = perf.fluidCols || 128;
  var SUBSTEPS = perf.fluidSubsteps || 3;

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  /* ---------- Solver físico 1D de aguas poco profundas (cero GC) ---------- */
  function createFluidLayer(baseY, fullY) {
    var h = new Float32Array(COLS);
    var v = new Float32Array(COLS);
    var eq = new Float32Array(COLS); // Buffer reutilizado (0 allocations por frame)
    var lastFill = -1;
    var lastTilt = 0;
    var lastStageX = null;

    function fillEquilibrium(fill, tiltRad, pouring, impactU, phase) {
      var meanY = lerp(baseY, fullY, fill);
      var slope = Math.tan(-tiltRad * 0.78) * 119.7 * clamp(fill * 2.0, 0, 1);
      var invCols = 1 / (COLS - 1);
      var hasPour = pouring > 0.01;
      var wallAmp = hasPour ? (4.5 + 3.0 * Math.sin(phase * 1.9)) * pouring : 0;

      for (var i = 0; i < COLS; i++) {
        var u = i * invCols;
        var y = meanY + (u - 0.5) * slope;
        if (hasPour) {
          var d = u - impactU;
          var ad = d < 0 ? -d : d;
          var cr = ad - 0.14;
          var crater = Math.exp(-d * d * 78.0) * 14.5 * pouring;
          var crest = Math.exp(-cr * cr * 52.0) * 13.0 * pouring;
          var wave = Math.sin(ad * 24.0 - phase * 2.2) * Math.exp(-ad * 2.6) * 7.2 * pouring;
          var wallSplash = (Math.exp(-u * 14.0) + Math.exp(-(1 - u) * 14.0)) * wallAmp;
          y += crater - crest - wave - wallSplash;
        }
        eq[i] = y;
      }
    }

    return {
      h: h,
      step: function (fill, tiltRad, stageX, pouring, impactU, phase, snap) {
        if (fill <= 0.001 && pouring <= 0.001) {
          if (lastFill !== 0) {
            for (var z = 0; z < COLS; z++) { h[z] = baseY + 14; v[z] = 0; }
            lastFill = 0;
          }
          lastTilt = tiltRad;
          lastStageX = stageX;
          return 0;
        }

        fillEquilibrium(fill, tiltRad, pouring, impactU, phase);

        if (snap || lastFill < 0 || Math.abs(fill - lastFill) > 0.25) {
          for (var k = 0; k < COLS; k++) { h[k] = eq[k]; v[k] = 0; }
          lastFill = fill;
          lastTilt = tiltRad;
          lastStageX = stageX;
          return 0;
        }

        var dTilt = clamp(tiltRad - lastTilt, -0.15, 0.15);
        var dMoveX = lastStageX === null ? 0 : clamp((stageX - lastStageX) * 0.004, -0.35, 0.35);
        var dFill = Math.abs(fill - lastFill);
        lastFill = fill;
        lastTilt = tiltRad;
        lastStageX = stageX;

        var dt = SUBSTEPS === 2 ? 0.34 : 0.28;
        var sloshK = dTilt * 48.0 + dMoveX * 28.0;
        var hasPourPulse = pouring > 0.02 && dFill > 0.0001;
        var pourScale = dFill * 28.0;
        var invCols = 1 / (COLS - 1);
        var maxVel = 0;

        for (var sub = 0; sub < SUBSTEPS; sub++) {
          maxVel = 0;
          for (var i = 0; i < COLS; i++) {
            var u = i * invCols;
            var hL = i > 0 ? h[i - 1] : h[i];
            var hR = i < COLS - 1 ? h[i + 1] : h[i];
            var lap = hL + hR - 2 * h[i];
            var slosh = sloshK * (u - 0.5);
            var pourPulse = 0;
            if (hasPourPulse) {
              var dImp = u - impactU;
              var adImp = (dImp < 0 ? -dImp : dImp) - 0.15;
              pourPulse = (Math.exp(-dImp * dImp * 60.0) * 18.0 - Math.exp(-adImp * adImp * 40.0) * 14.0) * pourScale;
            }
            var acc = lap * 0.38 + (eq[i] - h[i]) * 0.24 + slosh + pourPulse;
            var nv = (v[i] + acc * dt) * 0.80;
            v[i] = nv;
            var av = nv < 0 ? -nv : nv;
            if (av > maxVel) maxVel = av;
          }
          for (i = 0; i < COLS; i++) {
            h[i] += v[i] * dt;
          }
        }
        return maxVel;
      }
    };
  }

  /* ---------- Vertex Shader: acota el quad exactamente al vaso/chorro ---------- */
  var VERT_QUAD = [
    'uniform vec4 uBounds;',
    'uniform mat3 uGlassToClip;',
    'varying vec2 vSvgP;',
    'void main() {',
    '  vec2 t = position.xy * 0.5 + 0.5;',
    '  vec2 svgP = mix(uBounds.xy, uBounds.zw, t);',
    '  vSvgP = svgP;',
    '  vec3 clip = uGlassToClip * vec3(svgP, 1.0);',
    '  gl_Position = vec4(clip.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  /* ---------- Fragment Shader GLSL (idéntico visualmente, ALU optimizado) ---------- */
  var FRAG_UNIFIED = [
    'precision highp float;',
    'varying vec2 vSvgP;',

    'uniform float uGlassRot;',
    'uniform vec2 uGlassCS;',
    'uniform sampler2D uWaveTex;',

    'uniform float uFill1;',
    'uniform float uPour1;',
    'uniform vec2 uLand1;',
    'uniform float uStart1;',
    'uniform float uTip1;',
    'uniform float uTouch1;',
    'uniform float uTaper1;',
    'uniform float uPhase1;',

    'uniform float uFill2;',
    'uniform float uPour2;',
    'uniform vec2 uLand2;',
    'uniform float uStart2;',
    'uniform float uTip2;',
    'uniform float uTouch2;',
    'uniform float uTaper2;',
    'uniform float uPhase2;',

    // Constantes normalizadas precalculadas (cero normalize() redundantes por píxel)
    'const vec3 ST_L1 = vec3(-0.52522, 0.51584, 0.67528);',
    'const vec3 ST_L2 = vec3(0.74691, 0.27460, 0.60412);',
    'const vec3 ST_H1 = vec3(-0.28708, 0.28196, 0.91568);',
    'const vec3 SF_L1 = vec3(-0.50026, 0.70946, 0.50026);',
    'const vec3 SF_H1 = vec3(-0.27386, 0.52555, 0.80548);',

    'float smin(float a, float b, float k) {',
    '  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
    '  return mix(b, a, h) - k * h * (1.0 - h);',
    '}',

    'float glassInRx(float y) {',
    '  return 161.2 - 0.09253 * (y - 190.0);',
    '}',

    'float sampleRaw(float u, float row) {',
    '  float r = texture2D(uWaveTex, vec2(clamp(u, 0.008, 0.992), row)).r;',
    '  return row < 0.5 ? (400.0 + r * 280.0) : (190.0 + r * 270.0);',
    '}',

    'float sampleH(float u, float row) {',
    '  float du = 0.012;',
    '  return (sampleRaw(u - du, row) + sampleRaw(u, row) * 2.0 + sampleRaw(u + du, row)) * 0.25;',
    '}',

    'vec4 evalStreamPixel(vec2 svgP, vec2 land, float startDist, float tipDist, float touch, float taper, float width, float phase) {',
    '  float c = uGlassCS.x;',
    '  float s = uGlassCS.y;',
    '  vec2 up = vec2(-s, -c);',
    '  vec2 rt = vec2(c, -s);',

    '  vec2 rel = svgP - land;',
    '  float xG = dot(rel, rt);',
    '  float yG = dot(rel, up);',

    '  float arcScale = clamp(-uGlassRot * 2.22222, 0.0, 1.0);',
    '  if (xG < -620.0 || xG > 180.0 || yG < -32.0 || yG > startDist + 40.0) return vec4(0.0);',

    '  float yc = clamp(yG, tipDist, startDist);',
    '  for (int k = 0; k < 2; k++) {',
    '    float aX = -arcScale * (0.20 * yc + 0.00066 * yc * yc);',
    '    float aDx = -arcScale * (0.20 + 0.00132 * yc);',
    '    float num = (xG - aX) * aDx + (yG - yc);',
    '    float den = aDx * aDx + 1.0;',
    '    yc = clamp(yc + num / den, tipDist, startDist);',
    '  }',

    '  float hLen = max(1.0, startDist - tipDist);',
    '  float u = clamp((startDist - yc) / hLen, 0.0, 1.0);',

    '  float arcX = -arcScale * (0.20 * yc + 0.00066 * yc * yc);',
    '  float arcSlope = -arcScale * (0.20 + 0.00132 * yc);',
    '  float waveX = sin(yc * 0.018 + phase * 1.45) * 3.8 * smoothstep(0.0, 80.0, yc)',
    '              + sin(yc * 0.042 + phase * 2.55) * 1.4 * smoothstep(0.0, 48.0, yc);',
    '  float centerX = arcX + waveX;',

    '  float rStream = mix(17.5, 10.6, sqrt(u)) * (1.0 + 0.08 * sin(yc * 0.042 + phase * 2.3)) * width;',
    '  if (taper > 0.5) rStream *= clamp((startDist - yc) / 95.0, 0.06, 1.0);',
    '  if (touch < 0.99) rStream *= mix(1.0, 1.22, exp(-max(0.0, yc - tipDist) * 0.04545) * (1.0 - touch));',

    '  float neck = touch * exp(-max(0.0, yc) * 0.05) * 10.5 * width;',
    '  float rTotal = rStream + neck;',

    '  vec2 diff = vec2(xG - centerX, yG - yc);',
    '  float dStream = length(diff) - rTotal;',

    '  float dDrops = 1e5;',
    '  if (touch > 0.15 && abs(xG) < 96.0 && yG > -28.0 && yG < 110.0) {',
    '    for (int j = 0; j < 6; j++) {',
    '      float fj = float(j);',
    '      float tau = fract(phase * 0.16 + fj * 0.1667);',
    '      float side = mod(fj, 2.0) < 0.5 ? -1.0 : 1.0;',
    '      float vx = side * (28.0 + 34.0 * fract(fj * 0.37)) * width;',
    '      float vy0 = (62.0 + 28.0 * fract(fj * 0.61)) * width;',
    '      vec2 dp = vec2(vx * tau, vy0 * tau - 88.0 * width * tau * tau);',
    '      float dr = (4.6 - 2.0 * tau) * width * smoothstep(0.0, 0.10, tau) * smoothstep(1.0, 0.80, tau) * touch;',
    '      if (dr > 0.4) dDrops = min(dDrops, length(vec2(xG, yG) - dp) - dr);',
    '    }',
    '  }',

    '  float d = smin(dStream, dDrops, 4.5);',
    '  float cov = smoothstep(1.6, -1.1, d);',
    '  if (cov <= 0.004) return vec4(0.0);',

    '  vec2 tang = normalize(vec2(arcSlope, 1.0));',
    '  vec2 perp = vec2(tang.y, -tang.x);',
    '  float invR = 1.0 / max(rTotal, 2.0);',
    '  vec2 n2 = (perp * clamp(dot(diff, perp) * invR, -0.98, 0.98))',
    '          + (tang * clamp(dot(diff, tang) * invR, -0.35, 0.35) * 0.35);',
    '  float nz = sqrt(max(0.04, 1.0 - dot(n2, n2)));',
    '  vec3 N = normalize(vec3(n2.x, n2.y, nz));',

    '  float wrap1 = clamp((dot(N, ST_L1) + 0.58) * 0.63291, 0.0, 1.0);',
    '  float wrap2 = clamp((dot(N, ST_L2) + 0.50) * 0.66667, 0.0, 1.0);',
    '  float ndh = max(dot(N, ST_H1), 0.0);',
    '  float ndh2 = ndh * ndh;',
    '  float ndh4 = ndh2 * ndh2;',
    '  float ndh8 = ndh4 * ndh4;',
    '  float ndh16 = ndh8 * ndh8;',
    '  float ndh64 = ndh16 * ndh16 * ndh16 * ndh16;',
    '  float spec = ndh64 * 0.64;',
    '  float softS = (ndh8 * ndh4 * ndh2) * 0.22;',
    '  float f1 = 1.0 - max(N.z, 0.0);',
    '  float fres = (f1 * f1 * f1) * 0.22;',

    '  vec3 shade = vec3(0.880, 0.805, 0.708);',
    '  vec3 mid   = vec3(0.990, 0.964, 0.918);',
    '  vec3 pure  = vec3(1.000, 0.997, 0.988);',
    '  vec3 col = mix(shade, mid, wrap1 * 0.78 + wrap2 * 0.22);',
    '  col = mix(col, pure, clamp(wrap1 * 0.65 + softS + fres, 0.0, 1.0));',
    '  col += vec3(1.0, 0.996, 0.988) * spec;',

    '  float mergeBelow = touch > 0.05 ? smoothstep(-10.0, 6.0, yG) : 1.0;',
    '  return vec4(clamp(col, 0.0, 1.0), cov * mergeBelow);',
    '}',

    'vec4 evalLiquidBody(vec2 svgP, float uGlass, float inGlass, float row, float fill, float pouring, vec2 land, float phase, float botLimitY) {',
    '  if (fill <= 0.002 || inGlass <= 0.002) return vec4(0.0);',

    '  float topY = sampleH(uGlass, row);',
    '  float rx = glassInRx(topY);',
    '  float xNorm = (svgP.x - 300.0) / max(rx, 1.0);',
    '  float perspArch = sqrt(max(0.0, 1.0 - xNorm * xNorm)) * 10.0;',
    '  float backRimY = topY - perspArch * 0.52;',
    '  float frontRimY = topY + perspArch * 0.48;',

    '  float topMask = smoothstep(backRimY - 2.0, backRimY + 1.8, svgP.y);',
    '  float botMask = smoothstep(botLimitY + 3.0, botLimitY - 3.0, svgP.y);',
    '  float alpha = topMask * botMask * inGlass;',
    '  if (alpha <= 0.004) return vec4(0.0);',

    '  float hL = sampleH(uGlass - 0.025, row);',
    '  float hR = sampleH(uGlass + 0.025, row);',
    '  float slopeX = clamp((hR - hL) * 0.07143, -1.6, 1.6);',

    '  float onTopSurf = 1.0 - smoothstep(frontRimY - 2.5, frontRimY + 3.5, svgP.y);',

    '  float ax = abs(xNorm);',
    '  float cylShadow = ax * ax * sqrt(ax) * 0.16;',
    '  float csD = (xNorm + 0.34) * 3.8;',
    '  float cylSpec = exp(-csD * csD) * 0.12;',
    '  float vertGrad = clamp((svgP.y - frontRimY) / max(24.0, botLimitY - frontRimY), 0.0, 1.0);',
    '  float satin = sin(svgP.x * 0.032 + svgP.y * 0.018) * 0.004;',
    '  float underCrest = exp(-max(0.0, svgP.y - frontRimY) * 0.07143) * (0.045 + 0.045 * clamp(abs(slopeX), 0.0, 1.0));',

    '  vec3 creamTop = vec3(1.000, 0.996, 0.986);',
    '  vec3 creamMid = vec3(0.992, 0.968, 0.922);',
    '  vec3 creamBot = vec3(0.955, 0.904, 0.828);',

    '  vec3 bodyCol = mix(creamMid, creamBot, vertGrad * 0.48);',
    '  bodyCol -= vec3(0.08, 0.11, 0.14) * (cylShadow + underCrest);',
    '  bodyCol += vec3(0.04, 0.035, 0.025) * cylSpec + satin;',

    '  vec3 finalCol = bodyCol;',
    '  if (onTopSurf > 0.004) {',
    '    vec3 surfN = normalize(vec3(-slopeX * 0.85, 1.0, 0.38));',
    '    float sDiff = clamp((dot(surfN, SF_L1) + 0.45) * 0.68966, 0.0, 1.0);',
    '    float snh = max(dot(surfN, SF_H1), 0.0);',
    '    float s2 = snh * snh; float s4 = s2 * s2; float s8 = s4 * s4; float s16 = s8 * s8;',
    '    float sSpec = (s16 * s16 * s16) * 0.45;',
    '    float dImp = abs(svgP.x - land.x);',
    '    float rip = pouring > 0.005 ? (pouring * exp(-dImp * 0.01333) * (0.5 + 0.5 * sin(dImp * 0.22 - phase * 2.6)) * 0.14) : 0.0;',
    '    vec3 surfCol = mix(vec3(0.945, 0.892, 0.808), creamTop, sDiff) + vec3(1.0, 0.995, 0.985) * (sSpec + rip);',
    '    finalCol = mix(bodyCol, surfCol, onTopSurf);',
    '  }',
    '  float rimD = (svgP.y - frontRimY) * 0.38462;',
    '  float rimHi = exp(-rimD * rimD) * 0.24;',

    '  return vec4(clamp(finalCol + vec3(1.0, 0.995, 0.985) * rimHi, 0.0, 1.0), alpha);',
    '}',

    'vec4 over(vec4 top, vec4 bot) {',
    '  float a = top.a + bot.a * (1.0 - top.a);',
    '  if (a <= 0.0001) return vec4(0.0);',
    '  vec3 c = (top.rgb * top.a + bot.rgb * bot.a * (1.0 - top.a)) / a;',
    '  return vec4(c, a);',
    '}',

    'void main() {',
    '  if (uFill1 <= 0.001 && uPour1 <= 0.001 && uFill2 <= 0.001 && uPour2 <= 0.001) discard;',

    '  vec2 svgP = vSvgP;',
    '  float rx = glassInRx(svgP.y);',
    '  float xNormBot = clamp((svgP.x - 300.0) * 0.0085034, -1.0, 1.0);',
    '  float floorCurveY = 661.2 + sqrt(max(0.0, 1.0 - xNormBot * xNormBot)) * 15.8;',
    '  float uGlass = clamp((svgP.x - (300.0 - rx)) / max(2.0 * rx, 1.0), 0.0, 1.0);',
    '  float insideWall = smoothstep(rx + 1.5, rx - 1.5, abs(svgP.x - 300.0));',
    '  float insideVert = smoothstep(188.0, 192.0, svgP.y) * smoothstep(floorCurveY + 2.0, floorCurveY - 2.0, svgP.y);',
    '  float inGlass = insideWall * insideVert;',

    '  float streamClip = mix(inGlass, 1.0, smoothstep(194.0, 184.0, svgP.y));',
    '  vec4 outCol = vec4(0.0);',

    '  if (uFill1 > 0.002 && inGlass > 0.002) {',
    '    outCol = evalLiquidBody(svgP, uGlass, inGlass, 0.25, uFill1, uPour1, uLand1, uPhase1, floorCurveY + 4.0);',
    '  }',
    '  if (uPour1 > 0.002 && streamClip > 0.002) {',
    '    vec4 st1 = evalStreamPixel(svgP, uLand1, uStart1, uTip1, uTouch1, uTaper1, 1.0, uPhase1);',
    '    st1.a *= streamClip;',
    '    outCol = over(st1, outCol);',
    '  }',
    '  if (uFill2 > 0.002 && inGlass > 0.002) {',
    '    vec4 b2 = evalLiquidBody(svgP, uGlass, inGlass, 0.75, uFill2, uPour2, uLand2, uPhase2, 452.0);',
    '    outCol = over(b2, outCol);',
    '  }',
    '  if (uPour2 > 0.002 && streamClip > 0.002) {',
    '    vec4 st2 = evalStreamPixel(svgP, uLand2, uStart2, uTip2, uTouch2, uTaper2, 0.76, uPhase2);',
    '    st2.a *= streamClip;',
    '    outCol = over(st2, outCol);',
    '  }',

    '  if (outCol.a <= 0.003) discard;',
    '  gl_FragColor = outCol;',
    '}'
  ].join('\n');

  function init() {
    var stage = document.getElementById('stage');
    var canvas = document.getElementById('creamFluidCanvas');
    var THREE = global.THREE;
    if (!stage || !canvas || !THREE) return null;

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        alpha: true,
        antialias: false, // Todos los bordes usan smoothstep analítico -> ahorra 4x MSAA en GPU móvil
        depth: false,
        stencil: false,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      console.warn('[cream-fluid] WebGL no disponible, manteniendo respaldo SVG:', err);
      return null;
    }
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    var sim1 = createFluidLayer(662, 434);
    var sim2 = createFluidLayer(436, 216);

    var texData = new Uint8Array(COLS * 2 * 4);
    for (var i = 0; i < COLS * 2; i++) texData[i * 4 + 3] = 255;
    var waveTex = new THREE.DataTexture(texData, COLS, 2, THREE.RGBAFormat);
    waveTex.magFilter = THREE.LinearFilter;
    waveTex.minFilter = THREE.LinearFilter;
    waveTex.wrapS = THREE.ClampToEdgeWrapping;
    waveTex.wrapT = THREE.ClampToEdgeWrapping;
    waveTex.needsUpdate = true;

    var uniforms = {
      uBounds:      { value: new THREE.Vector4(128, 182, 472, 686) },
      uGlassToClip: { value: new THREE.Matrix3() },
      uGlassRot:    { value: 0 },
      uGlassCS:     { value: new THREE.Vector2(1, 0) },
      uWaveTex:     { value: waveTex },

      uFill1:  { value: 0 },
      uPour1:  { value: 0 },
      uLand1:  { value: new THREE.Vector2(300, 560) },
      uStart1: { value: 700 },
      uTip1:   { value: 0 },
      uTouch1: { value: 0 },
      uTaper1: { value: 0 },
      uPhase1: { value: 0 },

      uFill2:  { value: 0 },
      uPour2:  { value: 0 },
      uLand2:  { value: new THREE.Vector2(300, 350) },
      uStart2: { value: 580 },
      uTip2:   { value: 0 },
      uTouch2: { value: 0 },
      uTaper2: { value: 0 },
      uPhase2: { value: 0 }
    };

    var mat = new THREE.ShaderMaterial({
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_UNIFIED,
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    // Compila los shaders GLSL una sola vez en frío para evitar micro-tirones al entrar al 40 %
    renderer.compile(scene, camera);

    // Caché geométrica (solo se actualiza en resize, NUNCA durante scroll!)
    var W = 1, H = 1, DPR = 1;
    var ox = 0, oy = 0, svgScale = 1;
    var cachedSvg = null;
    var boxReady = false;
    var lastCfg = null;
    var lastDrawKey = '';
    var lastVel = 0;
    var rafId = 0;
    var idleFrames = 0;
    var cleared = true;

    function measureStageAndSvg(svgEl) {
      var sr = stage.getBoundingClientRect();
      W = Math.max(1, sr.width);
      H = Math.max(1, sr.height);
      DPR = perf.creamDpr();
      renderer.setPixelRatio(DPR);
      renderer.setSize(Math.round(W), Math.round(H), false);

      var targetSvg = svgEl || cachedSvg || stage.querySelector('#scene svg');
      if (targetSvg) {
        cachedSvg = targetSvg;
        var sv = targetSvg.getBoundingClientRect();
        if (sv.width > 1 && sv.height > 1) {
          svgScale = Math.min(sv.width / 600, sv.height / 840);
          ox = (sv.left - sr.left) + (sv.width - 600 * svgScale) * 0.5;
          oy = (sv.top - sr.top) + (sv.height - 840 * svgScale) * 0.5;
          boxReady = true;
        }
      }
    }

    function resize() {
      boxReady = false;
      lastDrawKey = '';
      measureStageAndSvg(cachedSvg);
      if (lastCfg) drawFrame(lastCfg, true);
    }

    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 90);
    }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    });

    // Matriz exacta SVG local -> WebGL Clip Space (pura matemática, 0 accesos al DOM!)
    function updateGlassToClip(cfg) {
      if (!boxReady || (cfg.svg && cfg.svg !== cachedSvg)) {
        measureStageAndSvg(cfg.svg);
      }
      if (!boxReady) return false;

      var rotRad = (cfg.glassRot || 0) * Math.PI / 180;
      var c = Math.cos(rotRad);
      var s = Math.sin(rotRad);
      var gx = cfg.glassX || 0;
      var gy = cfg.glassY || 0;
      var gsx = cfg.glassScaleX == null ? 1 : cfg.glassScaleX;
      var gsy = cfg.glassScaleY == null ? 1 : cfg.glassScaleY;
      var stX = cfg.stageX || 0;
      var stY = cfg.stageY || 0;

      // glassRig alrededor de svgOrigin (300, 500) + traslación de stageRig
      var a1 = c * gsx;
      var b1 = s * gsx;
      var c1 = -s * gsy;
      var d1 = c * gsy;
      var e2 = (300 + gx - a1 * 300 - c1 * 500) + stX;
      var f2 = (500 + gy - b1 * 300 - d1 * 500) + stY;

      var kx = (2 * svgScale) / W;
      var ky = (2 * svgScale) / H;

      var m11 = kx * a1;
      var m12 = kx * c1;
      var m13 = (2 * (ox + svgScale * e2)) / W - 1;
      var m21 = -ky * b1;
      var m22 = -ky * d1;
      var m23 = 1 - (2 * (oy + svgScale * f2)) / H;

      uniforms.uGlassToClip.value.set(m11, m12, m13, m21, m22, m23, 0, 0, 1);
      uniforms.uGlassRot.value = rotRad;
      uniforms.uGlassCS.value.set(c, s);

      if (cfg.pour1 > 0.001 || cfg.pour2 > 0.001) {
        uniforms.uBounds.value.set(-480, -680, 520, 695);
      } else {
        uniforms.uBounds.value.set(126, 182, 474, 686);
      }
      return true;
    }

    function uploadWaves(has1, has2) {
      if (has1) {
        for (var i = 0; i < COLS; i++) {
          texData[i * 4] = Math.round(clamp((sim1.h[i] - 400) / 280, 0, 1) * 255);
        }
      }
      if (has2) {
        for (var j = 0; j < COLS; j++) {
          texData[(COLS + j) * 4] = Math.round(clamp((sim2.h[j] - 190) / 270, 0, 1) * 255);
        }
      }
      waveTex.needsUpdate = true;
    }

    function drawFrame(cfg, snap) {
      var has1 = cfg && (cfg.fill1 > 0.001 || cfg.pour1 > 0.001);
      var has2 = cfg && (cfg.fill2 > 0.001 || cfg.pour2 > 0.001);
      if ((!has1 && !has2) || !cfg.svg) {
        if (!cleared) {
          uniforms.uFill1.value = 0; uniforms.uPour1.value = 0;
          uniforms.uFill2.value = 0; uniforms.uPour2.value = 0;
          renderer.clear();
          cleared = true;
          lastDrawKey = '';
          lastVel = 0;
        }
        return { active: false, vel: 0 };
      }

      // Si el vaso y el líquido están completamente quietos (p. ej. Acto 4 foco o Acto 5 cierre)
      // y las olas ya se estabilizaron -> 0 % GPU, 0 subidas de textura, 0 draw calls!
      var pouringNow = cfg.pour1 > 0.001 || cfg.pour2 > 0.001;
      var drawKey = pouringNow ? '' : (
        (cfg.fill1 * 1000 | 0) + '|' + (cfg.fill2 * 1000 | 0) + '|' +
        (cfg.glassRot * 20 | 0) + '|' + (cfg.glassX * 10 | 0) + '|' + (cfg.glassY * 10 | 0) + '|' +
        (cfg.glassScaleX * 200 | 0) + '|' + (cfg.glassScaleY * 200 | 0) + '|' +
        (cfg.stageX * 10 | 0) + '|' + (cfg.stageY * 10 | 0)
      );
      if (!snap && !pouringNow && !cleared && lastVel <= 0.015 && drawKey === lastDrawKey) {
        return { active: true, vel: 0 };
      }

      if (!updateGlassToClip(cfg)) return { active: false, vel: 0 };
      cleared = false;
      lastDrawKey = drawKey;

      var tiltRad = uniforms.uGlassRot.value;
      var impU1 = clamp((cfg.land1X - 155) / 290, 0.14, 0.86);
      var impU2 = clamp((cfg.land2X - 145) / 310, 0.18, 0.82);

      var vel1 = has1 ? sim1.step(cfg.fill1, tiltRad, cfg.stageX, cfg.pour1 * cfg.touch1, impU1, cfg.phase1, snap) : 0;
      var vel2 = has2 ? sim2.step(cfg.fill2, tiltRad, cfg.stageX, cfg.pour2 * cfg.touch2, impU2, cfg.phase2, snap) : 0;
      lastVel = Math.max(vel1, vel2);
      uploadWaves(has1, has2);

      var idx1 = Math.round(impU1 * (COLS - 1));
      var idx2 = Math.round(impU2 * (COLS - 1));
      var landY1 = Math.min(640, sim1.h[idx1] + 2);
      var landY2 = Math.min(430, sim2.h[idx2] + 2);

      uniforms.uFill1.value  = cfg.fill1;
      uniforms.uPour1.value  = cfg.pour1;
      uniforms.uLand1.value.set(cfg.land1X, landY1);
      uniforms.uStart1.value = cfg.start1;
      uniforms.uTip1.value   = cfg.tip1;
      uniforms.uTouch1.value = cfg.touch1;
      uniforms.uTaper1.value = cfg.taper1 ? 1 : 0;
      uniforms.uPhase1.value = cfg.phase1;

      uniforms.uFill2.value  = cfg.fill2;
      uniforms.uPour2.value  = cfg.pour2;
      uniforms.uLand2.value.set(cfg.land2X, landY2);
      uniforms.uStart2.value = cfg.start2;
      uniforms.uTip2.value   = cfg.tip2;
      uniforms.uTouch2.value = cfg.touch2;
      uniforms.uTaper2.value = cfg.taper2 ? 1 : 0;
      uniforms.uPhase2.value = cfg.phase2;

      renderer.render(scene, camera);
      return { active: true, vel: Math.max(vel1, vel2) };
    }

    function settleLoop() {
      rafId = 0;
      if (!lastCfg || document.hidden) return;
      idleFrames++;
      var res = drawFrame(lastCfg, false);
      // Detiene en cuanto las olas se calman (ahorra batería y GPU en reposo!)
      if (res.active && res.vel > 0.015 && idleFrames < 22) {
        rafId = requestAnimationFrame(settleLoop);
      }
    }

    return {
      isWebGL: true,
      resize: resize,
      render: function (cfg, snap) {
        lastCfg = cfg;
        idleFrames = 0;
        var res = drawFrame(cfg, !!snap);
        if (res.active && !snap && res.vel > 0.015) {
          if (!rafId) rafId = requestAnimationFrame(settleLoop);
        } else if ((!res.active || snap) && rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }
    };
  }

  var instance = null;
  var tried = false;

  global.FresasCreamFluid = {
    get: function () {
      if (!tried) {
        tried = true;
        instance = init();
      }
      return instance;
    },
    warmup: function () {
      if (!tried) {
        tried = true;
        instance = init();
      }
    },
    resize: function () {
      if (instance) instance.resize();
    }
  };
})(window);
