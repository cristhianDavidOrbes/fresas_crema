/* ==========================================================================
   js/spotlight.js · Foco volumétrico real + partículas 3D con Three.js (GLSL)
   --------------------------------------------------------------------------
   - Reemplaza cualquier geometría plana por un haz volumétrico físico en GLSL
     con atenuación gaussiana, rayos de luz orgánicos (ruido fBm), resplandor
     de lámpara Fresnel superior y reflejo suave en la mesa debajo del vaso.
   - Añade ~220 partículas 3D con efecto bokeh flotando en el aire (detrás y
     delante del vaso) que solo se iluminan al atravesar el haz real de luz.
   - Se pausa automáticamente (0 % GPU) cuando el foco está apagado (dark = 0)
     y cuenta con respaldo Canvas 2D automático si WebGL no está disponible.
   ========================================================================== */
(function (global) {
  'use strict';

  var VERT_QUAD = [
    'void main() {',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  /* Fragment shader físico de luz volumétrica real (cero triángulos duros) */
  var FRAG_BEAM = [
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform float uIntensity;',
    'uniform float uProgress;',
    'uniform float uLampY;',
    'uniform float uSpread;',
    'uniform float uFloorY;',
    'uniform float uFrontOnly;',

    'float hash(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i);',
    '  float b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0));',
    '  float d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float v = 0.0, a = 0.5;',
    '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
    '  for (int i = 0; i < 4; i++) {',
    '    v += a * noise(p);',
    '    p = rot * p * 2.04 + vec2(17.1, 31.7);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',

    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));',
    '  float aspect = uRes.x / max(uRes.y, 1.0);',
    '  float dx = (uv.x - 0.5) * aspect;',
    '  float rawDy = uLampY - uv.y;',
    '  float dy = max(0.0005, rawDy);',

    '  float lensR = mix(0.056, 0.072, clamp(1.0 - aspect * 0.5, 0.0, 1.0));',
    '  float beamW = lensR + dy * uSpread;',
    '  float r = abs(dx) / beamW;',
    '  float downMask = smoothstep(-0.025, 0.032, rawDy);',

    '  float core = exp(-r * r * 2.65);',
    '  float penumbra = exp(-r * r * 0.78) * 0.44;',
    '  float wideMist = exp(-r * r * 0.28) * 0.14;',

    '  float ang = atan(dx, dy + 0.12);',
    '  float shafts = 0.76 + 0.38 * fbm(vec2(ang * 13.5, dy * 1.45 - uTime * 0.10 - uProgress * 1.8));',
    '  float haze = 0.84 + 0.32 * fbm(vec2(dx * 3.4 + uTime * 0.05, dy * 2.8 - uTime * 0.16));',

    '  float distAtten = 1.0 / (1.0 + dy * 1.15 + dy * dy * 1.10);',
    '  float botFade = smoothstep(0.0, 0.16, uv.y);',
    '  float beam = downMask * (core * shafts + penumbra * haze + wideMist) * distAtten * (0.28 + 0.72 * botFade);',

    '  float lampCore = exp(-(dx * dx / 0.0036 + rawDy * rawDy / 0.00085));',
    '  float lampBloom = exp(-(dx * dx / 0.026 + rawDy * rawDy / 0.0095)) * 0.58;',

    '  if (uFrontOnly > 0.5) {',
    '    float topSoft = smoothstep(0.18, 0.88, uv.y);',
    '    float frontLight = (beam * 0.24 + lampBloom * 0.34 + lampCore * 0.45) * topSoft * uIntensity;',
    '    vec3 fCol = mix(vec3(1.0, 0.90, 0.74), vec3(1.0, 0.99, 0.95), clamp(frontLight * 1.8, 0.0, 1.0));',
    '    gl_FragColor = vec4(fCol * frontLight, clamp(frontLight, 0.0, 1.0));',
    '    return;',
    '  }',

    '  float glassHalo = exp(-(dx * dx * 3.8 + pow((uv.y - 0.48) * 1.45, 2.0))) * 0.17;',

    '  vec2 fp = vec2(dx / (beamW * 0.86), (uv.y - uFloorY) / 0.052);',
    '  float floorPool = exp(-dot(fp, fp) * 1.35) * 0.44 + exp(-dot(fp * 0.52, fp * 0.52)) * 0.15;',

    '  vec3 bg = vec3(0.016, 0.012, 0.010);',
    '  vec3 warmAmber = vec3(0.76, 0.56, 0.37);',
    '  vec3 creamLight = vec3(1.00, 0.94, 0.83);',
    '  vec3 hotLamp = vec3(1.00, 0.99, 0.96);',

    '  vec3 col = bg;',
    '  col += mix(warmAmber, creamLight, clamp(core * 1.15, 0.0, 1.0)) * beam * 0.78;',
    '  col += warmAmber * glassHalo;',
    '  col += mix(warmAmber, creamLight, 0.55) * floorPool;',
    '  col += mix(creamLight, hotLamp, 0.72) * (lampBloom + lampCore * 1.25);',

    '  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;',
    '  col = clamp(col + dither, 0.0, 1.0);',
    '  gl_FragColor = vec4(col, uIntensity);',
    '}'
  ].join('\n');

  /* Partículas 3D de polvo luminoso con bokeh fotográfico iluminadas SOLO dentro del foco */
  var VERT_PARTICLES = [
    'attribute float aSize;',
    'attribute float aSeed;',
    'attribute float aSpeed;',
    'uniform float uTime;',
    'uniform float uIntensity;',
    'uniform float uProgress;',
    'uniform float uDpr;',
    'uniform float uAspect;',
    'uniform float uLampY;',
    'uniform float uSpread;',
    'varying float vAlpha;',
    'varying float vWarm;',

    'void main() {',
    '  float t = uTime * aSpeed + aSeed * 19.3;',
    '  float yNorm = fract(position.y - uTime * (0.018 + aSpeed * 0.022) - uProgress * (0.45 + aSpeed * 0.25));',
    '  float uvY = mix(0.06, uLampY - 0.01, yNorm);',
    '  float dy = max(0.01, uLampY - uvY);',

    '  float beamW = 0.062 + dy * uSpread;',
    '  float sway = sin(t * 0.95) * 0.024 + cos(t * 0.42 + position.z * 4.0) * 0.016;',
    '  float dx = position.x * beamW * 1.35 + sway;',
    '  float uvX = 0.5 + dx / max(uAspect, 0.35);',

    '  float r = abs(dx) / beamW;',
    '  float inBeam = exp(-r * r * 1.65);',
    '  float vertFade = smoothstep(0.06, 0.20, uvY) * smoothstep(uLampY, uLampY - 0.07, uvY);',
    '  float twinkle = 0.48 + 0.52 * sin(uTime * (1.7 + aSpeed * 2.4) + aSeed * 43.0);',
    '  float depthFade = mix(0.45, 1.0, clamp((position.z + 1.0) * 0.5, 0.0, 1.0));',

    '  vAlpha = inBeam * vertFade * twinkle * depthFade * uIntensity;',
    '  vWarm = fract(aSeed * 7.31);',

    '  gl_Position = vec4(uvX * 2.0 - 1.0, uvY * 2.0 - 1.0, 0.0, 1.0);',
    '  float sz = aSize * uDpr * mix(0.75, 1.45, clamp((position.z + 1.0) * 0.5, 0.0, 1.0));',
    '  gl_PointSize = max(1.5, sz);',
    '}'
  ].join('\n');

  var FRAG_PARTICLES = [
    'varying float vAlpha;',
    'varying float vWarm;',

    'void main() {',
    '  if (vAlpha < 0.004) discard;',
    '  vec2 p = gl_PointCoord - 0.5;',
    '  float d2 = dot(p, p);',
    '  if (d2 > 0.25) discard;',
    '  float core = exp(-d2 * 34.0);',
    '  float halo = exp(-d2 * 9.5) * 0.82;',
    '  float alpha = clamp((core * 1.45 + halo) * vAlpha, 0.0, 1.0);',
    '  vec3 col = mix(vec3(1.0, 0.90, 0.72), vec3(1.0, 0.99, 0.95), clamp(core + vWarm * 0.45, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  function createPointsGeometry(THREE, count, seedOffset, sizeMin, sizeMax) {
    var pos = new Float32Array(count * 3);
    var sizes = new Float32Array(count);
    var seeds = new Float32Array(count);
    var speeds = new Float32Array(count);
    // PRNG determinista (misma composición visual en cada recarga)
    var s = 1337 + seedOffset * 97;
    var rand = function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (var i = 0; i < count; i++) {
      // Distribución concentrada cerca del haz central con cola suave hacia los bordes
      var u1 = rand() * 2 - 1;
      var u2 = rand() * 2 - 1;
      pos[i * 3]     = (u1 + u2) * 0.5;
      pos[i * 3 + 1] = rand();
      pos[i * 3 + 2] = rand() * 2 - 1;
      // Mayoría motas finas + algunas partículas bokeh más grandes
      var big = rand() > 0.84 ? 1.85 : 1.0;
      sizes[i] = (sizeMin + rand() * (sizeMax - sizeMin)) * big;
      seeds[i] = rand();
      speeds[i] = 0.45 + rand() * 0.95;
    }
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    return geom;
  }

  function createWebGLLayer(THREE, canvas, isFront) {
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    var uniforms = {
      uRes:       { value: new THREE.Vector2(1, 1) },
      uTime:      { value: 0 },
      uIntensity: { value: 0 },
      uProgress:  { value: 0 },
      uLampY:     { value: 0.94 },
      uSpread:    { value: 0.34 },
      uFloorY:    { value: 0.13 },
      uFrontOnly: { value: isFront ? 1.0 : 0.0 },
      uDpr:       { value: 1 },
      uAspect:    { value: 1.6 }
    };

    var beamMat = new THREE.ShaderMaterial({
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_BEAM,
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), beamMat));

    var pCount = isFront ? 85 : 195;
    var pGeom = createPointsGeometry(THREE, pCount, isFront ? 2 : 1, isFront ? 5.2 : 3.6, isFront ? 13.5 : 10.5);
    var pMat = new THREE.ShaderMaterial({
      vertexShader: VERT_PARTICLES,
      fragmentShader: FRAG_PARTICLES,
      uniforms: uniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false
    });
    scene.add(new THREE.Points(pGeom, pMat));

    return {
      resize: function (w, h, dpr, lampY, spread, floorY) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        uniforms.uRes.value.set(w * dpr, h * dpr);
        uniforms.uDpr.value = dpr;
        uniforms.uAspect.value = w / Math.max(h, 1);
        uniforms.uLampY.value = lampY;
        uniforms.uSpread.value = spread;
        uniforms.uFloorY.value = floorY;
      },
      render: function (time, intensity, progress) {
        uniforms.uTime.value = time;
        uniforms.uIntensity.value = intensity;
        uniforms.uProgress.value = progress;
        renderer.render(scene, camera);
      },
      clear: function () {
        renderer.clear();
      },
      dispose: function () {
        pGeom.dispose();
        pMat.dispose();
        beamMat.dispose();
        renderer.dispose();
      }
    };
  }

  /* Respaldo Canvas 2D suave con foco real y partículas si WebGL no estuviera disponible */
  function createFallback2DLayer(canvas, isFront) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var W = 1, H = 1, DPR = 1, lampY = 0.94, spread = 0.34;
    var motes = [];
    var s = isFront ? 901 : 407;
    var rand = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    var count = isFront ? 45 : 100;
    for (var i = 0; i < count; i++) {
      motes.push({
        x: (rand() + rand() - 1) * 0.55,
        y: rand(),
        r: (isFront ? 1.8 : 1.3) + rand() * 3.0,
        sp: 0.4 + rand() * 0.9,
        sd: rand() * 20
      });
    }
    return {
      resize: function (w, h, dpr, lY, spr) {
        W = w; H = h; DPR = dpr; lampY = lY; spread = spr;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      },
      render: function (time, intensity, progress) {
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (intensity <= 0.002) return;
        var ly = (1 - lampY) * H;
        if (!isFront) {
          ctx.fillStyle = 'rgba(5,4,3,' + intensity.toFixed(3) + ')';
          ctx.fillRect(0, 0, W, H);
          var g = ctx.createRadialGradient(W * 0.5, ly, 12, W * 0.5, H * 0.56, Math.max(W, H) * 0.55);
          g.addColorStop(0, 'rgba(255,250,236,' + (0.85 * intensity).toFixed(3) + ')');
          g.addColorStop(0.32, 'rgba(255,238,208,' + (0.28 * intensity).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(5,4,3,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < motes.length; i++) {
          var m = motes[i];
          var yn = ((m.y - time * 0.02 * m.sp - progress * 0.4) % 1 + 1) % 1;
          var py = ly + yn * (H - ly);
          var bw = 38 + (py - ly) * spread;
          var px = W * 0.5 + m.x * bw * 1.4 + Math.sin(time * m.sp + m.sd) * 14;
          var a = (0.45 + 0.55 * Math.sin(time * 2 + m.sd)) * intensity * Math.exp(-Math.pow((px - W * 0.5) / bw, 2) * 1.8);
          if (a < 0.01) continue;
          var rg = ctx.createRadialGradient(px, py, 0, px, py, m.r * 2.4);
          rg.addColorStop(0, 'rgba(255,250,236,' + a.toFixed(3) + ')');
          rg.addColorStop(1, 'rgba(255,230,188,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(px, py, m.r * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      },
      clear: function () { ctx.clearRect(0, 0, canvas.width, canvas.height); },
      dispose: function () {}
    };
  }

  function init() {
    var stage = document.getElementById('stage');
    var cBack = document.getElementById('spotCanvasBack');
    var cFront = document.getElementById('spotCanvasFront');
    if (!stage || !cBack || !cFront) return null;

    var back = null, front = null;
    if (global.THREE) {
      try {
        back = createWebGLLayer(global.THREE, cBack, false);
        front = createWebGLLayer(global.THREE, cFront, true);
      } catch (err) {
        console.warn('[spotlight] WebGL no disponible, usando respaldo Canvas 2D:', err);
        if (back) back.dispose();
        if (front) front.dispose();
        back = null; front = null;
      }
    }
    if (!back) back = createFallback2DLayer(cBack, false);
    if (!front) front = createFallback2DLayer(cFront, true);
    if (!back || !front) return null;

    var intensity = 0;
    var progress = 0;
    var rafId = 0;
    var startTs = performance.now();

    function resize() {
      var rect = stage.getBoundingClientRect();
      var w = Math.max(1, Math.round(rect.width));
      var h = Math.max(1, Math.round(rect.height));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var isDesktop = window.innerWidth >= 900;
      var headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 60;
      var lampY = isDesktop ? (1 - headerH / h + 0.015) : 1.02;
      var spread = isDesktop ? 0.34 : 0.40;
      var floorY = isDesktop ? 0.13 : 0.10;
      back.resize(w, h, dpr, lampY, spread, floorY);
      front.resize(w, h, dpr, lampY, spread, floorY);
      if (intensity > 0.002) {
        var t = (performance.now() - startTs) * 0.001;
        back.render(t, intensity, progress);
        front.render(t, intensity, progress);
      }
    }

    function loop(now) {
      rafId = 0;
      if (intensity <= 0.002) {
        back.clear();
        front.clear();
        return;
      }
      var t = (now - startTs) * 0.001;
      back.render(t, intensity, progress);
      front.render(t, intensity, progress);
      rafId = requestAnimationFrame(loop);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });

    return {
      setState: function (dark, p) {
        intensity = Math.min(1, Math.max(0, dark || 0));
        progress = p || 0;
        if (intensity > 0.002) {
          var t = (performance.now() - startTs) * 0.001;
          back.render(t, intensity, progress);
          front.render(t, intensity, progress);
          if (!rafId) rafId = requestAnimationFrame(loop);
        } else {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
          back.clear();
          front.clear();
        }
      },
      resize: resize
    };
  }

  var instance = null;
  global.FresasSpotlight = {
    ensure: function () {
      if (!instance) instance = init();
      return instance;
    },
    setState: function (dark, p) {
      if (dark > 0.002 && !instance) instance = init();
      if (instance) instance.setState(dark, p);
    },
    resize: function () {
      if (instance) instance.resize();
    }
  };
})(window);
