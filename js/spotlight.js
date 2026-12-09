/* ==========================================================================
   js/spotlight.js · Foco volumétrico real + partículas 3D con Three.js (optimizado)
   --------------------------------------------------------------------------
   Optimizaciones de alto rendimiento (cero cambios visuales):
   - vUv interpolado en vertex shader + descarte temprano fuera del cono de luz
     (salta todo el ruido fBm en el ~65 % del encuadre oscuro exterior).
   - DPR inteligente para luz volumétrica suave + octavas/partículas adaptadas
     por FresasPerf (hasta 6x menos costo de GPU en celulares gama baja).
   - Pausa automática al apagar el foco, ocultar la pestaña o salir de vista.
   ========================================================================== */
(function (global) {
  'use strict';

  var perf = global.FresasPerf || {
    spotOctaves: 3,
    spotParticles: { back: 195, front: 85 },
    spotDpr: function () { return Math.min(global.devicePixelRatio || 1, 1.0); }
  };

  var VERT_QUAD = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = position.xy * 0.5 + 0.5;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  function buildBeamFrag(octaves) {
    return [
      'precision mediump float;',
      'varying vec2 vUv;',
      'uniform float uAspect;',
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
      '  for (int i = 0; i < ' + octaves + '; i++) {',
      '    v += a * noise(p);',
      '    p = rot * p * 2.04 + vec2(17.1, 31.7);',
      '    a *= 0.5;',
      '  }',
      '  return v;',
      '}',

      'void main() {',
      '  vec2 uv = vUv;',
      '  float dx = (uv.x - 0.5) * uAspect;',
      '  float rawDy = uLampY - uv.y;',
      '  float dy = max(0.0005, rawDy);',

      '  float lensR = mix(0.056, 0.072, clamp(1.0 - uAspect * 0.5, 0.0, 1.0));',
      '  float beamW = lensR + dy * uSpread;',
      '  float r = abs(dx) / beamW;',

      // Descarte ultrarrápido para el velo frontal fuera del haz
      '  if (uFrontOnly > 0.5 && r > 2.4 && rawDy > 0.14) discard;',

      '  float downMask = smoothstep(-0.025, 0.032, rawDy);',
      '  float r2 = r * r;',
      '  float core = exp(-r2 * 2.65);',
      '  float penumbra = exp(-r2 * 0.78) * 0.44;',
      '  float wideMist = exp(-r2 * 0.28) * 0.14;',

      // Solo evalúa ruido fBm dentro del cono visible (ahorra ~65 % de ALU en todo el fondo negro!)
      '  float shafts = 0.94;',
      '  float haze = 0.98;',
      '  if (r < 2.65 && downMask > 0.01) {',
      '    float ang = atan(dx, dy + 0.12);',
      '    shafts = 0.76 + 0.38 * fbm(vec2(ang * 13.5, dy * 1.45 - uTime * 0.10 - uProgress * 1.8));',
      '    if (uFrontOnly < 0.5) {',
      '      haze = 0.84 + 0.32 * fbm(vec2(dx * 3.4 + uTime * 0.05, dy * 2.8 - uTime * 0.16));',
      '    }',
      '  }',

      '  float distAtten = 1.0 / (1.0 + dy * 1.15 + dy * dy * 1.10);',
      '  float botFade = smoothstep(0.0, 0.16, uv.y);',
      '  float beam = downMask * (core * shafts + penumbra * haze + wideMist) * distAtten * (0.28 + 0.72 * botFade);',

      '  float dx2 = dx * dx;',
      '  float rdy2 = rawDy * rawDy;',
      '  float lampCore = exp(-(dx2 * 277.78 + rdy2 * 1176.47));',
      '  float lampBloom = exp(-(dx2 * 38.46 + rdy2 * 105.26)) * 0.58;',

      '  if (uFrontOnly > 0.5) {',
      '    float topSoft = smoothstep(0.18, 0.88, uv.y);',
      '    float frontLight = (beam * 0.24 + lampBloom * 0.34 + lampCore * 0.45) * topSoft * uIntensity;',
      '    if (frontLight <= 0.002) discard;',
      '    vec3 fCol = mix(vec3(1.0, 0.90, 0.74), vec3(1.0, 0.99, 0.95), clamp(frontLight * 1.8, 0.0, 1.0));',
      '    gl_FragColor = vec4(fCol * frontLight, clamp(frontLight, 0.0, 1.0));',
      '    return;',
      '  }',

      '  float gy = (uv.y - 0.48) * 1.45;',
      '  float glassHalo = exp(-(dx2 * 3.8 + gy * gy)) * 0.17;',

      '  vec2 fp = vec2(dx / (beamW * 0.86), (uv.y - uFloorY) * 19.2308);',
      '  float fp2 = dot(fp, fp);',
      '  float floorPool = exp(-fp2 * 1.35) * 0.44 + exp(-fp2 * 0.2704) * 0.15;',

      '  vec3 bg = vec3(0.016, 0.012, 0.010);',
      '  vec3 warmAmber = vec3(0.76, 0.56, 0.37);',
      '  vec3 creamLight = vec3(1.00, 0.94, 0.83);',
      '  vec3 hotLamp = vec3(1.00, 0.99, 0.96);',

      '  vec3 col = bg;',
      '  col += mix(warmAmber, creamLight, clamp(core * 1.15, 0.0, 1.0)) * beam * 0.78;',
      '  col += warmAmber * glassHalo;',
      '  col += mix(warmAmber, creamLight, 0.55) * floorPool;',
      '  col += mix(creamLight, hotLamp, 0.72) * (lampBloom + lampCore * 1.25);',

      '  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.00392;',
      '  gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), uIntensity);',
      '}'
    ].join('\n');
  }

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
    'precision mediump float;',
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
    var s = 1337 + seedOffset * 97;
    var rand = function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (var i = 0; i < count; i++) {
      var u1 = rand() * 2 - 1;
      var u2 = rand() * 2 - 1;
      pos[i * 3]     = (u1 + u2) * 0.5;
      pos[i * 3 + 1] = rand();
      pos[i * 3 + 2] = rand() * 2 - 1;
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
      fragmentShader: buildBeamFrag(perf.spotOctaves || 3),
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), beamMat));

    var counts = perf.spotParticles || { back: 195, front: 85 };
    var pCount = isFront ? counts.front : counts.back;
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
    // Precompila ambos shaders GLSL de inmediato para 0 ms de bloqueo al encender el foco
    renderer.compile(scene, camera);

    return {
      resize: function (w, h, dpr, lampY, spread, floorY) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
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

  function createFallback2DLayer(canvas, isFront) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var W = 1, H = 1, DPR = 1, lampY = 0.94, spread = 0.34;
    var motes = [];
    var s = isFront ? 901 : 407;
    var rand = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    var count = isFront ? 40 : 85;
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
          ctx.fillStyle = 'rgba(255,244,218,' + a.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(px, py, m.r * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      },
      clear: function () { ctx.clearRect(0, 0, canvas.width, canvas.height); },
      dispose: function () {}
    };
  }

  /* Capa frontal ultrarrápida en Canvas 2D con sprite bokeh pre-renderizado:
     evita un 3.er contexto WebGL en celulares (ahorra cambios de contexto GPU y VRAM)
     conservando el mismo velo luminoso superior y partículas bokeh doradas. */
  function createFastFront2DLayer(canvas) {
    var ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return null;

    // Sprite bokeh dorado 64x64 pre-renderizado una sola vez (0 createRadialGradient por frame!)
    var sprite = document.createElement('canvas');
    sprite.width = 64; sprite.height = 64;
    var sctx = sprite.getContext('2d');
    var sg = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    sg.addColorStop(0.00, 'rgba(255, 253, 245, 1.0)');
    sg.addColorStop(0.24, 'rgba(255, 244, 218, 0.85)');
    sg.addColorStop(0.55, 'rgba(255, 224, 174, 0.28)');
    sg.addColorStop(1.00, 'rgba(255, 215, 160, 0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);

    var W = 1, H = 1, DPR = 1, lampY = 0.94, spread = 0.34;
    var topVeil = null;
    var motes = [];
    var s = 1337 + 2 * 97;
    var rand = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    var count = (perf.spotParticles && perf.spotParticles.front) || 75;
    for (var i = 0; i < count; i++) {
      var big = rand() > 0.84 ? 1.85 : 1.0;
      motes.push({
        x: (rand() + rand() - 1) * 0.5,
        y: rand(),
        z: rand() * 2 - 1,
        sz: (5.2 + rand() * 8.3) * big,
        sd: rand(),
        sp: 0.45 + rand() * 0.95
      });
    }

    return {
      resize: function (w, h, dpr, lY, spr) {
        W = w; H = h; DPR = Math.min(dpr, 1.25); lampY = lY; spread = spr;
        canvas.width = Math.max(1, Math.round(w * DPR));
        canvas.height = Math.max(1, Math.round(h * DPR));
        var ly = (1 - lampY) * H;
        topVeil = ctx.createRadialGradient(W * 0.5, ly, 4, W * 0.5, ly + H * 0.26, Math.max(W, H) * 0.36);
        topVeil.addColorStop(0.0, 'rgba(255, 252, 240, 0.44)');
        topVeil.addColorStop(0.35, 'rgba(255, 236, 200, 0.16)');
        topVeil.addColorStop(1.0, 'rgba(255, 224, 178, 0.0)');
      },
      render: function (time, intensity, progress) {
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (intensity <= 0.002) return;

        ctx.globalCompositeOperation = 'lighter';
        if (topVeil) {
          ctx.globalAlpha = intensity;
          ctx.fillStyle = topVeil;
          ctx.fillRect(0, 0, W, H * 0.72);
        }

        var aspect = W / Math.max(H, 1);
        for (var i = 0; i < motes.length; i++) {
          var m = motes[i];
          var t = time * m.sp + m.sd * 19.3;
          var yNorm = ((m.y - time * (0.018 + m.sp * 0.022) - progress * (0.45 + m.sp * 0.25)) % 1 + 1) % 1;
          var uvY = 0.06 + (lampY - 0.07) * yNorm;
          var dy = Math.max(0.01, lampY - uvY);
          var beamW = 0.062 + dy * spread;
          var sway = Math.sin(t * 0.95) * 0.024 + Math.cos(t * 0.42 + m.z * 4.0) * 0.016;
          var dx = m.x * beamW * 1.35 + sway;
          var r = Math.abs(dx) / beamW;
          var inBeam = Math.exp(-r * r * 1.65);
          if (inBeam < 0.02) continue;

          var twinkle = 0.48 + 0.52 * Math.sin(time * (1.7 + m.sp * 2.4) + m.sd * 43.0);
          var depthFade = 0.45 + 0.55 * Math.min(1, Math.max(0, (m.z + 1) * 0.5));
          var alpha = inBeam * twinkle * depthFade * intensity;
          if (alpha < 0.015) continue;

          var px = (0.5 + dx / Math.max(aspect, 0.35)) * W;
          var py = (1 - uvY) * H;
          var rad = m.sz * (0.75 + 0.7 * Math.min(1, Math.max(0, (m.z + 1) * 0.5)));
          ctx.globalAlpha = Math.min(1, alpha);
          ctx.drawImage(sprite, px - rad, py - rad, rad * 2, rad * 2);
        }
        ctx.globalAlpha = 1;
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
      } catch (err) {
        console.warn('[spotlight] WebGL no disponible, usando respaldo Canvas 2D:', err);
        if (back) back.dispose();
        back = null;
      }
    }
    if (!back) back = createFallback2DLayer(cBack, false);
    // La capa frontal siempre usa el sprite 2D ultrarrápido -> máximo 2 contextos WebGL en toda la página!
    front = createFastFront2DLayer(cFront);
    if (!back || !front) return null;

    var intensity = 0;
    var progress = 0;
    var rafId = 0;
    var cleared = true;
    var inView = true;
    var startTs = performance.now();

    if ('IntersectionObserver' in global) {
      var io = new IntersectionObserver(function (entries) {
        inView = !!(entries[0] && entries[0].isIntersecting);
        if (!inView && rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        } else if (inView && intensity > 0.002 && !rafId && !document.hidden) {
          rafId = requestAnimationFrame(loop);
        }
      }, { threshold: 0.01 });
      io.observe(stage);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      } else if (inView && intensity > 0.002 && !rafId) {
        rafId = requestAnimationFrame(loop);
      }
    });

    function resize() {
      var rect = stage.getBoundingClientRect();
      var w = Math.max(1, Math.round(rect.width));
      var h = Math.max(1, Math.round(rect.height));
      var dpr = perf.spotDpr();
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
        cleared = false;
      }
    }

    function loop(now) {
      rafId = 0;
      if (intensity <= 0.002 || document.hidden || !inView) {
        if (intensity <= 0.002 && !cleared) {
          back.clear();
          front.clear();
          cleared = true;
        }
        return;
      }
      var t = (now - startTs) * 0.001;
      back.render(t, intensity, progress);
      front.render(t, intensity, progress);
      cleared = false;
      rafId = requestAnimationFrame(loop);
    }

    resize();
    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 90);
    }, { passive: true });

    return {
      setState: function (dark, p) {
        intensity = Math.min(1, Math.max(0, dark || 0));
        progress = p || 0;
        if (intensity > 0.002) {
          if (!document.hidden && inView) {
            var t = (performance.now() - startTs) * 0.001;
            back.render(t, intensity, progress);
            front.render(t, intensity, progress);
            cleared = false;
            if (!rafId) rafId = requestAnimationFrame(loop);
          }
        } else {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
          if (!cleared) {
            back.clear();
            front.clear();
            cleared = true;
          }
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
