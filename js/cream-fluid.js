/* ==========================================================================
   js/cream-fluid.js · Física real de líquidos viscosos en Three.js (64 columnas)
   --------------------------------------------------------------------------
   - UN SOLO LÍQUIDO CONTINUO desde el fondo curvo del vaso hasta las olas:
     * Capa 1 (sim1): sube con olas físicas reales desde el fondo del cristal
       (FLOOR_Y = 661) cubriendo todos los huecos detrás de las fresas y Oreo
       inferiores hasta el nivel 434 — CERO huecos oscuros, CERO franjas sueltas.
     * Capa 2 (sim2): sube con olas físicas reales desde y = 445 (fundiéndose
       con la Capa 1) cubriendo todos los huecos detrás de las fresas y Oreo
       centrales hasta el borde (216) — CERO huecos en los costados.
     * Ambos chorros 3D caen siempre verticales por gravedad real y se funden
       directamente en la altura simulada h(x) con cráter, crestas y gotas 3D.
   ========================================================================== */
(function (global) {
  'use strict';

  var COLS = 128;

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  /* ---------- Solver físico 1D de aguas poco profundas (64 columnas) ---------- */
  function createFluidLayer(baseY, fullY) {
    var h = new Float32Array(COLS);
    var v = new Float32Array(COLS);
    var lastFill = -1;
    var lastTilt = 0;
    var lastStageX = null;

    function equilibriumProfile(fill, tiltRad, pouring, impactU, phase) {
      var out = new Float32Array(COLS);
      var meanY = lerp(baseY, fullY, fill);
      var spanW = 285;
      var slope = Math.tan(-tiltRad * 0.78) * spanW * 0.42 * clamp(fill * 2.0, 0, 1);

      for (var i = 0; i < COLS; i++) {
        var u = i / (COLS - 1);
        var y = meanY + (u - 0.5) * slope;

        if (pouring > 0.01) {
          var d = u - impactU;
          var ad = Math.abs(d);
          // Cráter de impacto + crestas viscosas viajando hacia las paredes del cristal
          var crater = Math.exp(-d * d * 78.0) * 14.5 * pouring;
          var crest = Math.exp(-Math.pow(ad - 0.14, 2) * 52.0) * 13.0 * pouring;
          var wave = Math.sin(ad * 24.0 - phase * 2.2) * Math.exp(-ad * 2.6) * 7.2 * pouring;
          var wallSplash = (Math.exp(-u * 14.0) + Math.exp(-(1 - u) * 14.0)) * (4.5 + 3.0 * Math.sin(phase * 1.9)) * pouring;
          y += crater - crest - wave - wallSplash;
        }
        out[i] = y;
      }
      return out;
    }

    return {
      h: h,
      step: function (fill, tiltRad, stageX, pouring, impactU, phase, snap) {
        if (fill <= 0.001 && pouring <= 0.001) {
          for (var z = 0; z < COLS; z++) { h[z] = baseY + 14; v[z] = 0; }
          lastFill = 0;
          lastTilt = tiltRad;
          lastStageX = stageX;
          return;
        }

        var eq = equilibriumProfile(fill, tiltRad, pouring, impactU, phase);

        if (snap || lastFill < 0 || Math.abs(fill - lastFill) > 0.25) {
          for (var k = 0; k < COLS; k++) { h[k] = eq[k]; v[k] = 0; }
          lastFill = fill;
          lastTilt = tiltRad;
          lastStageX = stageX;
          return;
        }

        var dTilt = clamp(tiltRad - lastTilt, -0.15, 0.15);
        var dMoveX = lastStageX === null ? 0 : clamp((stageX - lastStageX) * 0.004, -0.35, 0.35);
        var dFill = fill - lastFill;
        lastFill = fill;
        lastTilt = tiltRad;
        lastStageX = stageX;

        var dt = 0.28;
        for (var sub = 0; sub < 3; sub++) {
          for (var i = 0; i < COLS; i++) {
            var u = i / (COLS - 1);
            var hL = i > 0 ? h[i - 1] : h[i];
            var hR = i < COLS - 1 ? h[i + 1] : h[i];
            var lap = (hL + hR - 2 * h[i]);
            var slosh = (dTilt * 48.0 + dMoveX * 28.0) * (u - 0.5);
            var dImp = u - impactU;
            var pourPulse = pouring > 0.02
              ? (Math.exp(-dImp * dImp * 60.0) * 18.0 - Math.exp(-Math.pow(Math.abs(dImp) - 0.15, 2) * 40.0) * 14.0) * Math.abs(dFill) * 28.0
              : 0;

            var acc = lap * 0.38 + (eq[i] - h[i]) * 0.24 + slosh + pourPulse;
            v[i] = (v[i] + acc * dt) * 0.80;
          }
          for (i = 0; i < COLS; i++) {
            h[i] += v[i] * dt;
          }
        }
      }
    };
  }

  /* ---------- Shaders GLSL: UN SOLO LÍQUIDO CONTINUO DESDE EL FONDO HASTA EL BORDE ---------- */
  var VERT_QUAD = [
    'void main() {',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_UNIFIED = [
    'uniform vec2 uRes;',
    'uniform mat3 uInvGlass;',
    'uniform float uScale;',
    'uniform float uGlassRot;',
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

    'float hash(vec2 p) {',
    '  p = fract(p * vec2(127.1, 311.7));',
    '  p += dot(p, p + 34.5);',
    '  return fract(p.x * p.y);',
    '}',

    'float smin(float a, float b, float k) {',
    '  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
    '  return mix(b, a, h) - k * h * (1.0 - h);',
    '}',

    'float glassInRx(float y) {',
    '  return 161.2 - 0.09253 * (y - 190.0);',
    '}',

    // Precisión sub-píxel de 128 columnas con suavizado de 3 muestras (cero dientes de sierra a cualquier zoom!)
    'float sampleRaw(float u, float row) {',
    '  float r = texture2D(uWaveTex, vec2(clamp(u, 0.008, 0.992), row)).r;',
    '  return row < 0.5 ? (400.0 + r * 280.0) : (190.0 + r * 270.0);',
    '}',
    'float sampleH(float u, float row) {',
    '  float du = 0.012;',
    '  return (sampleRaw(u - du, row) + sampleRaw(u, row) * 2.0 + sampleRaw(u + du, row)) * 0.25;',
    '}',

    'vec4 evalStreamPixel(vec2 svgP, vec2 land, float startDist, float tipDist, float touch, float taper, float width, float phase) {',
    '  float c = cos(uGlassRot);',
    '  float s = sin(uGlassRot);',
    '  vec2 up = vec2(-s, -c);',
    '  vec2 rt = vec2(c, -s);',

    '  vec2 rel = svgP - land;',
    '  float xG = dot(rel, rt);',
    '  float yG = dot(rel, up);',

    '  // Curvatura parabólica real de vertido desde jarra arriba-izquierda cuando el vaso está inclinado!',
    '  float arcScale = clamp(-uGlassRot / 0.45, 0.0, 1.0);',
    '  if (xG < -620.0 || xG > 180.0 || yG < -32.0 || yG > startDist + 40.0) return vec4(0.0);',

    '  // Proyección iterativa rápida (2 pasos de Newton) al punto más cercano sobre la parábola del chorro',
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

    '  // Afinado natural por gravedad (ecuación de continuidad) + pulsos suaves viscosos',
    '  float rStream = mix(17.5, 10.6, pow(u, 0.52)) * (1.0 + 0.08 * sin(yc * 0.042 + phase * 2.3)) * width;',
    '  if (taper > 0.5) rStream *= clamp((startDist - yc) / 95.0, 0.06, 1.0);',
    '  if (touch < 0.99) rStream *= mix(1.0, 1.22, exp(-max(0.0, yc - tipDist) / 22.0) * (1.0 - touch));',

    '  float neck = touch * exp(-max(0.0, yc) / 20.0) * 10.5 * width;',
    '  float rTotal = rStream + neck;',

    '  // Distancia perpendicular real a la curva (mantiene grosor cilíndrico perfecto en toda la parábola!)',
    '  vec2 diff = vec2(xG - centerX, yG - yc);',
    '  float dStream = length(diff) - rTotal;',

    '  float dDrops = 1e5;',
    '  if (touch > 0.15) {',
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

    '  // Normal cilíndrica 3D perpendicular a la tangente real de la parábola (brillo húmedo sigue toda la curva!)',
    '  vec2 tang = normalize(vec2(arcSlope, 1.0));',
    '  vec2 perp = vec2(tang.y, -tang.x);',
    '  float pSigned = dot(diff, perp);',
    '  float tSigned = dot(diff, tang);',
    '  vec2 n2 = (perp * clamp(pSigned / max(rTotal, 2.0), -0.98, 0.98))',
    '          + (tang * clamp(tSigned / max(rTotal, 2.0), -0.35, 0.35) * 0.35);',
    '  float nz = sqrt(max(0.04, 1.0 - dot(n2, n2)));',
    '  vec3 N = normalize(vec3(n2.x, n2.y, nz));',
    '  vec3 L1 = normalize(vec3(-0.56, 0.55, 0.72));',
    '  vec3 L2 = normalize(vec3(0.68, 0.25, 0.55));',
    '  vec3 V  = vec3(0.0, 0.0, 1.0);',

    '  float wrap1 = clamp((dot(N, L1) + 0.58) / 1.58, 0.0, 1.0);',
    '  float wrap2 = clamp((dot(N, L2) + 0.50) / 1.50, 0.0, 1.0);',
    '  float spec  = pow(max(dot(N, normalize(L1 + V)), 0.0), 64.0) * 0.64;',
    '  float softS = pow(max(dot(N, normalize(L1 + V)), 0.0), 14.0) * 0.22;',
    '  float fres  = pow(1.0 - max(dot(N, V), 0.0), 2.8) * 0.22;',

    '  vec3 shade = vec3(0.880, 0.805, 0.708);',
    '  vec3 mid   = vec3(0.990, 0.964, 0.918);',
    '  vec3 pure  = vec3(1.000, 0.997, 0.988);',
    '  vec3 col = mix(shade, mid, wrap1 * 0.78 + wrap2 * 0.22);',
    '  col = mix(col, pure, clamp(wrap1 * 0.65 + softS + fres, 0.0, 1.0));',
    '  col += vec3(1.0, 0.996, 0.988) * spec;',

    '  float mergeBelow = touch > 0.05 ? smoothstep(-10.0, 6.0, yG) : 1.0;',
    '  return vec4(clamp(col, 0.0, 1.0), cov * mergeBelow);',
    '}',

    // Cuerpo líquido continuo sin cortes inferiores artificiales: llena 100 % hasta botLimitY!
    'vec4 evalLiquidBody(vec2 svgP, float uGlass, float inGlass, float row, float fill, float pouring, vec2 land, float phase, float botLimitY) {',
    '  if (fill <= 0.002 || inGlass <= 0.002) return vec4(0.0);',

    '  float topY = sampleH(uGlass, row);',
    '  float hL = sampleH(uGlass - 0.025, row);',
    '  float hR = sampleH(uGlass + 0.025, row);',
    '  float slopeX = clamp((hR - hL) / 14.0, -1.6, 1.6);',

    '  float rx = glassInRx(topY);',
    '  float xNorm = (svgP.x - 300.0) / max(rx, 1.0);',
    '  float perspArch = sqrt(max(0.0, 1.0 - xNorm * xNorm)) * 10.0;',
    '  float backRimY = topY - perspArch * 0.52;',
    '  float frontRimY = topY + perspArch * 0.48;',

    '  float topMask = smoothstep(backRimY - 2.0, backRimY + 1.8, svgP.y);',
    '  float botMask = smoothstep(botLimitY + 3.0, botLimitY - 3.0, svgP.y);',
    '  float alpha = topMask * botMask * inGlass;',
    '  if (alpha <= 0.004) return vec4(0.0);',

    '  float onTopSurf = 1.0 - smoothstep(frontRimY - 2.5, frontRimY + 3.5, svgP.y);',

    '  float cylShadow = pow(abs(xNorm), 2.3) * 0.16;',
    '  float cylSpec   = exp(-pow((xNorm + 0.34) * 3.8, 2.0)) * 0.12;',
    '  float vertGrad  = clamp((svgP.y - frontRimY) / max(24.0, botLimitY - frontRimY), 0.0, 1.0);',
    '  float satin     = sin(svgP.x * 0.032 + svgP.y * 0.018) * 0.004;',
    '  float underCrest = exp(-max(0.0, svgP.y - frontRimY) / 14.0) * (0.045 + 0.045 * clamp(abs(slopeX), 0.0, 1.0));',

    '  vec3 creamTop = vec3(1.000, 0.996, 0.986);',
    '  vec3 creamMid = vec3(0.992, 0.968, 0.922);',
    '  vec3 creamBot = vec3(0.955, 0.904, 0.828);',

    '  vec3 bodyCol = mix(creamMid, creamBot, vertGrad * 0.48);',
    '  bodyCol -= vec3(0.08, 0.11, 0.14) * (cylShadow + underCrest);',
    '  bodyCol += vec3(0.04, 0.035, 0.025) * cylSpec + satin;',

    '  vec3 surfN = normalize(vec3(-slopeX * 0.85, 1.0, 0.38));',
    '  vec3 L1 = normalize(vec3(-0.55, 0.78, 0.55));',
    '  vec3 V  = vec3(0.0, 0.25, 0.97);',
    '  float sDiff = clamp((dot(surfN, L1) + 0.45) / 1.45, 0.0, 1.0);',
    '  float sSpec = pow(max(dot(surfN, normalize(L1 + V)), 0.0), 48.0) * 0.45;',

    '  float dImp = abs(svgP.x - land.x);',
    '  float rip = pouring * exp(-dImp / 75.0) * (0.5 + 0.5 * sin(dImp * 0.22 - phase * 2.6)) * 0.14;',

    '  vec3 surfCol = mix(vec3(0.945, 0.892, 0.808), creamTop, sDiff) + vec3(1.0, 0.995, 0.985) * (sSpec + rip);',
    '  float rimHi = exp(-pow((svgP.y - frontRimY) / 2.6, 2.0)) * 0.24;',

    '  vec3 finalCol = mix(bodyCol, surfCol, onTopSurf) + vec3(1.0, 0.995, 0.985) * rimHi;',
    '  return vec4(clamp(finalCol, 0.0, 1.0), alpha);',
    '}',

    'vec4 over(vec4 top, vec4 bot) {',
    '  float a = top.a + bot.a * (1.0 - top.a);',
    '  if (a <= 0.0001) return vec4(0.0);',
    '  vec3 c = (top.rgb * top.a + bot.rgb * bot.a * (1.0 - top.a)) / a;',
    '  return vec4(c, a);',
    '}',

    'void main() {',
    '  if (uFill1 <= 0.001 && uPour1 <= 0.001 && uFill2 <= 0.001 && uPour2 <= 0.001) discard;',

    '  vec3 sp = uInvGlass * vec3(gl_FragCoord.xy, 1.0);',
    '  vec2 svgP = sp.xy;',

    '  // Pared interior exacta y fondo curvo elíptico real de Drinkware.jpg',
    '  float rx = glassInRx(svgP.y);',
    '  float xNormBot = clamp((svgP.x - 300.0) / 117.6, -1.0, 1.0);',
    '  float floorCurveY = 661.2 + sqrt(max(0.0, 1.0 - xNormBot * xNormBot)) * 15.8;',
    '  float uGlass = clamp((svgP.x - (300.0 - rx)) / max(2.0 * rx, 1.0), 0.0, 1.0);',
    '  float insideWall = smoothstep(rx + 1.5, rx - 1.5, abs(svgP.x - 300.0));',
    '  float insideVert = smoothstep(188.0, 192.0, svgP.y) * smoothstep(floorCurveY + 2.0, floorCurveY - 2.0, svgP.y);',
    '  float inGlass = insideWall * insideVert;',

    '  // Cielo abierto arriba del borde para los chorros, recorte estricto debajo del borde',
    '  float streamClip = mix(inGlass, 1.0, smoothstep(194.0, 184.0, svgP.y));',

    '  vec4 outCol = vec4(0.0);',

    '  // 1) Capa 1 continua DESDE EL FONDO CURVO DEL VASO hasta las olas reales h1(x) (cero huecos inferiores!)',
    '  if (uFill1 > 0.002) {',
    '    vec4 b1 = evalLiquidBody(svgP, uGlass, inGlass, 0.25, uFill1, uPour1, uLand1, uPhase1, floorCurveY + 4.0);',
    '    outCol = over(b1, outCol);',
    '  }',

    '  // 2) Chorro 1 fundido directamente en las olas h1(x)',
    '  if (uPour1 > 0.002 && streamClip > 0.002) {',
    '    vec4 st1 = evalStreamPixel(svgP, uLand1, uStart1, uTip1, uTouch1, uTaper1, 1.0, uPhase1);',
    '    st1.a *= streamClip;',
    '    outCol = over(st1, outCol);',
    '  }',

    '  // 3) Capa 2 continua DESDE y=452 (fundida con Capa 1 detrás de fresas/Oreo centrales -> cero huecos!)',
    '  if (uFill2 > 0.002) {',
    '    vec4 b2 = evalLiquidBody(svgP, uGlass, inGlass, 0.75, uFill2, uPour2, uLand2, uPhase2, 452.0);',
    '    outCol = over(b2, outCol);',
    '  }',

    '  // 4) Chorro 2 fundido directamente en las olas h2(x)',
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
        antialias: true,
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

    // Capa 1 sube desde el fondo real del vaso (662 -> 434); Capa 2 sube desde el tope de Capa 1 (436 -> 216)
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
      uRes:      { value: new THREE.Vector2(1, 1) },
      uInvGlass: { value: new THREE.Matrix3() },
      uScale:    { value: 1 },
      uGlassRot: { value: 0 },
      uWaveTex:  { value: waveTex },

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
      depthTest: false
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));

    var W = 1, H = 1, DPR = 1;
    var lastCfg = null;
    var rafId = 0;
    var idleFrames = 0;

    function resize() {
      var sr = stage.getBoundingClientRect();
      W = Math.max(1, Math.round(sr.width));
      H = Math.max(1, Math.round(sr.height));
      DPR = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2.5);
      renderer.setPixelRatio(DPR);
      renderer.setSize(W, H, false);
      uniforms.uRes.value.set(W * DPR, H * DPR);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });

    function updateInvGlassMatrix(svg, glassRig) {
      var sr = stage.getBoundingClientRect();
      if (Math.abs(sr.width - W) > 1 || Math.abs(sr.height - H) > 1) resize();
      var ctm = glassRig.getScreenCTM();
      if (!ctm) return false;

      var inv = ctm.inverse();
      var a = inv.a / DPR;
      var c = -inv.c / DPR;
      var e = inv.a * sr.left + inv.c * sr.bottom + inv.e;
      var b = inv.b / DPR;
      var d = -inv.d / DPR;
      var f = inv.b * sr.left + inv.d * sr.bottom + inv.f;

      uniforms.uInvGlass.value.set(a, c, e, b, d, f, 0, 0, 1);
      uniforms.uScale.value = 1 / Math.max(0.001, Math.hypot(a, b));
      return true;
    }

    function uploadWaves() {
      for (var i = 0; i < COLS; i++) {
        texData[i * 4] = Math.round(clamp((sim1.h[i] - 400) / 280, 0, 1) * 255);
        texData[(COLS + i) * 4] = Math.round(clamp((sim2.h[i] - 190) / 270, 0, 1) * 255);
      }
      waveTex.needsUpdate = true;
    }

    function drawFrame(cfg, snap) {
      var anyActive = cfg && (cfg.fill1 > 0.001 || cfg.pour1 > 0.001 || cfg.fill2 > 0.001 || cfg.pour2 > 0.001);
      if (!anyActive || !cfg.svg || !cfg.glassRig) {
        uniforms.uFill1.value = 0; uniforms.uPour1.value = 0;
        uniforms.uFill2.value = 0; uniforms.uPour2.value = 0;
        renderer.clear();
        return false;
      }

      if (!updateInvGlassMatrix(cfg.svg, cfg.glassRig)) return false;

      var tiltRad = (cfg.glassRot || 0) * Math.PI / 180;
      var impU1 = clamp((cfg.land1X - 155) / 290, 0.14, 0.86);
      var impU2 = clamp((cfg.land2X - 145) / 310, 0.18, 0.82);

      sim1.step(cfg.fill1, tiltRad, cfg.stageX, cfg.pour1 * cfg.touch1, impU1, cfg.phase1, snap);
      sim2.step(cfg.fill2, tiltRad, cfg.stageX, cfg.pour2 * cfg.touch2, impU2, cfg.phase2, snap);
      uploadWaves();

      var idx1 = Math.round(impU1 * (COLS - 1));
      var idx2 = Math.round(impU2 * (COLS - 1));
      var landY1 = Math.min(640, sim1.h[idx1] + 2);
      var landY2 = Math.min(430, sim2.h[idx2] + 2);

      uniforms.uGlassRot.value = tiltRad;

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
      return true;
    }

    function settleLoop() {
      rafId = 0;
      if (!lastCfg) return;
      idleFrames++;
      drawFrame(lastCfg, false);
      if (idleFrames < 26) rafId = requestAnimationFrame(settleLoop);
    }

    return {
      isWebGL: true,
      resize: resize,
      render: function (cfg, snap) {
        lastCfg = cfg;
        idleFrames = 0;
        var active = drawFrame(cfg, !!snap);
        if (active && !snap) {
          if (!rafId) rafId = requestAnimationFrame(settleLoop);
        } else if (!active && rafId) {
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
    resize: function () {
      if (instance) instance.resize();
    }
  };
})(window);
