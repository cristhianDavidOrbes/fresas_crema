/* ==========================================================================
   js/perf.js · Detección ligera de capacidad GPU/CPU (estilo detect-gpu)
   --------------------------------------------------------------------------
   - Ajusta automáticamente DPR, octavas de shader, columnas de fluido y filtros
     costosos en celulares de gama baja/media SIN cambiar nada de la animación.
   - Aplica la clase .perf-low en <html> solo cuando el hardware lo necesita
     para evitar copias costosas de backdrop-filter durante el scroll.
   ========================================================================== */
(function (global) {
  'use strict';

  var isTouch = (typeof window !== 'undefined') && (
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    ('ontouchstart' in window)
  );
  var isSmall = (typeof window !== 'undefined') && window.innerWidth < 900;
  var isMobile = isTouch || isSmall;
  var cores = (navigator && navigator.hardwareConcurrency) || 4;
  var mem = (navigator && navigator.deviceMemory) || 4;
  var saveData = !!(navigator && navigator.connection && navigator.connection.saveData);

  // Detección rápida de GPUs móviles modestas o renderizadores por software
  var lowGpu = false;
  try {
    var probe = document.createElement('canvas');
    var gl = probe.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
             probe.getContext('experimental-webgl');
    if (gl) {
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      var r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/mali-[4t]|mali-g3|mali-g5|adreno \(tm\) [345]|adreno \(tm\) 61|powervr|swiftshader|llvmpipe|mesa offscreen|microsoft basic/i.test(r)) {
        lowGpu = true;
      }
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (e) {}

  var tier = 'high';
  if (saveData || lowGpu || (isMobile && (cores <= 4 || mem <= 4)) || cores <= 2 || mem <= 2) {
    tier = 'low';
  } else if (isMobile || cores <= 6 || mem <= 4) {
    tier = 'mid';
  }

  if (tier === 'low' && document.documentElement) {
    document.documentElement.classList.add('perf-low');
  }

  global.FresasPerf = {
    tier: tier,
    isMobile: isMobile,
    isLow: tier === 'low',
    useSvgFilters: tier === 'high' && !isMobile,
    fluidCols: tier === 'low' ? 64 : (tier === 'mid' ? 96 : 128),
    fluidSubsteps: tier === 'high' ? 3 : 2,
    spotOctaves: tier === 'low' ? 2 : 3,
    spotParticles: tier === 'low'
      ? { back: 95, front: 45 }
      : (tier === 'mid' ? { back: 145, front: 65 } : { back: 195, front: 85 }),
    creamDpr: function () {
      var d = global.devicePixelRatio || 1;
      if (tier === 'low') return Math.min(Math.max(d, 1.0), 1.25);
      if (tier === 'mid') return Math.min(Math.max(d, 1.25), 1.6);
      return Math.min(Math.max(d, 1.5), 2.0);
    },
    spotDpr: function () {
      var d = global.devicePixelRatio || 1;
      if (tier === 'low') return Math.min(d, 0.7);
      if (tier === 'mid') return Math.min(d, 0.85);
      return Math.min(d, 1.0);
    }
  };
})(window);
