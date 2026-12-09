/* ==========================================================================
   js/story.js · Escena + tipografía deslizante + foco oscuro + tarjeta final
   --------------------------------------------------------------------------
   Optimizaciones de fluidez para 60/120 Hz y celulares de baja potencia:
   - ScrollTrigger.config({ ignoreMobileResize: true }) evita bloqueos al
     ocultarse/mostrarse la barra de direcciones en Android e iOS.
   - Bucle único en gsap.ticker con amortiguación exponencial sin asignaciones
     (cero creación de tweens por evento de scroll, 0 % CPU en reposo).
   - Cero invalidaciones de estilo globales: se elimina --p sin uso y solo se
     actualiza --dark o aria-hidden/clases cuando cambian realmente de estado.
   - force3D: true en los bloques deslizantes para composición 100 % en GPU.
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  var scene = window.FresasScene;
  var sceneEl = document.getElementById('scene');
  var stage = document.getElementById('stage');
  var track = document.getElementById('preparacion');
  var contact = document.getElementById('contacto');
  var contactCard = document.querySelector('.contact-card');
  var copy = document.querySelector('.copy');
  var steps = Array.prototype.slice.call(document.querySelectorAll('.step'));
  var asides = Array.prototype.slice.call(document.querySelectorAll('.aside-note'));
  var marquee = document.getElementById('brandMarquee');
  var sealSvg = document.querySelector('.studio-seal svg');
  var auraA = document.querySelector('.studio-aura-a');
  var auraB = document.querySelector('.studio-aura-b');
  var studioSpotlight = document.getElementById('studioSpotlight');
  var spotCanvasFront = document.getElementById('spotCanvasFront');

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var seg = function (p, a, b) { return clamp((p - a) / (b - a), 0, 1); };
  var easeInOut = function (t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

  var STEP_WINDOWS = [
    [0.000, 0.106],
    [0.122, 0.404],
    [0.415, 0.644],
    [0.652, 0.885]
  ];
  var ASIDE_WINDOWS = {
    '2': [0.425, 0.578],
    '3': [0.662, 0.882]
  };

  var live = null;
  var lastP = 1;
  var isMotion = false;
  var lastDark = -1;
  var lastDarkCls = null;
  var prevStepActive = [];
  var prevAsideActive = [];

  function showStaticFallback() {
    live = null;
    root.classList.remove('motion-ok', 'is-dark-stage');
    root.style.setProperty('--dark', '0');
    var stray = sceneEl && sceneEl.querySelector('svg');
    if (stray) stray.remove();
    var frontHost = document.getElementById('sceneFront');
    if (frontHost) frontHost.textContent = '';
    if (sceneEl) sceneEl.classList.remove('is-live');
  }

  try {
    if (!window.gsap || !window.ScrollTrigger || !window.MotionPathPlugin || !scene || !sceneEl) {
      throw new Error('Dependencias GSAP o escena no disponibles.');
    }
    window.gsap.registerPlugin(window.ScrollTrigger, window.MotionPathPlugin);
    window.ScrollTrigger.config({ ignoreMobileResize: true });
    window.gsap.ticker.lagSmoothing(500, 33);
    live = scene.mount(sceneEl);
  } catch (err) {
    console.error('[escena] Mostrando imagen estática de respaldo:', err);
    showStaticFallback();
    return;
  }

  function setDarkVisuals(dark, p) {
    var darkChanged = Math.abs(dark - lastDark) > 0.0005;
    if (darkChanged) {
      lastDark = dark;
      var dStr = dark <= 0.0005 ? '0' : (dark >= 0.9995 ? '1' : dark.toFixed(4));
      if (studioSpotlight) studioSpotlight.style.opacity = dStr;
      if (spotCanvasFront) spotCanvasFront.style.opacity = dStr;
      if (copy) copy.style.setProperty('--dark', dStr);
      root.style.setProperty('--dark', dStr);
    }
    var isDarkCls = dark > 0.25;
    if (isDarkCls !== lastDarkCls) {
      lastDarkCls = isDarkCls;
      root.classList.toggle('is-dark-stage', isDarkCls);
    }
    if (window.FresasSpotlight && (dark > 0.002 || darkChanged)) {
      window.FresasSpotlight.setState(dark, p);
    }
  }

  function clearAnimatedStyles() {
    var gsap = window.gsap;
    steps.forEach(function (s) {
      gsap.set(s, { clearProps: 'all' });
      var lines = Array.prototype.slice.call(s.children);
      if (lines.length) gsap.set(lines, { clearProps: 'all' });
    });
    asides.forEach(function (a) {
      gsap.set(a, { clearProps: 'all' });
      var items = Array.prototype.slice.call(a.children);
      if (items.length) gsap.set(items, { clearProps: 'all' });
    });
    if (contactCard) gsap.set(contactCard, { clearProps: 'all' });
    lastDark = -1;
    lastDarkCls = null;
    prevStepActive = [];
    prevAsideActive = [];
    setDarkVisuals(0, 0);
  }

  function syncBackdrop(p, isDesktop) {
    if (marquee) marquee.style.transform = 'translate3d(' + ((0.5 - p) * 140).toFixed(1) + 'px, 0, 0)';
    if (isDesktop && sealSvg) sealSvg.style.transform = 'rotate(' + (p * 180).toFixed(1) + 'deg)';
    var sinP = Math.sin(p * Math.PI);
    if (auraA) auraA.style.transform = 'translate3d(' + ((-p * 90).toFixed(1)) + 'px, ' + ((sinP * 45).toFixed(1)) + 'px, 0)';
    if (auraB) auraB.style.transform = 'translate3d(' + ((p * 85).toFixed(1)) + 'px, ' + ((-sinP * 35).toFixed(1)) + 'px, 0)';

    var dark = 0;
    if (p > 0.758 && p < 0.916) {
      var darkIn = easeInOut(seg(p, 0.758, 0.790));
      var darkOut = 1 - easeInOut(seg(p, 0.880, 0.916));
      dark = darkIn * darkOut;
    }
    setDarkVisuals(dark, p);
  }

  function syncStepA11y(p) {
    for (var i = 0; i < steps.length; i++) {
      var w = STEP_WINDOWS[i];
      var active = !!w && p >= w[0] && p <= w[1];
      if (prevStepActive[i] !== active) {
        prevStepActive[i] = active;
        steps[i].classList.toggle('is-active', active);
        if (active) steps[i].removeAttribute('aria-hidden');
        else steps[i].setAttribute('aria-hidden', 'true');
      }
    }
    for (var j = 0; j < asides.length; j++) {
      var aw = ASIDE_WINDOWS[asides[j].getAttribute('data-aside')];
      var aActive = !!aw && p >= aw[0] && p <= aw[1];
      if (prevAsideActive[j] !== aActive) {
        prevAsideActive[j] = aActive;
        if (aActive) asides[j].removeAttribute('aria-hidden');
        else asides[j].setAttribute('aria-hidden', 'true');
      }
    }
  }

  function resetCopyStatic() {
    clearAnimatedStyles();
    steps.forEach(function (s) {
      s.classList.remove('is-active');
      s.removeAttribute('aria-hidden');
    });
    if (marquee) marquee.style.transform = 'translate3d(0, 0, 0)';
    if (sealSvg) sealSvg.style.transform = 'rotate(0deg)';
    if (auraA) auraA.style.transform = 'translate3d(0, 0, 0)';
    if (auraB) auraB.style.transform = 'translate3d(0, 0, 0)';
  }

  function buildCopyTimeline(mode) {
    var gsap = window.gsap;
    clearAnimatedStyles();

    var isDesktop = mode === 'desktop';
    var dx = Math.round(isDesktop ? Math.max(window.innerWidth * 0.58, 560) : Math.max(window.innerWidth * 1.08, 420));

    var ctl = gsap.timeline({ paused: true, defaults: { ease: 'none', force3D: true } });
    ctl.to({}, { duration: 100 }, 0);

    function dirFor(step, phase) {
      if (isDesktop) return step.getAttribute('data-side') === 'left' ? -1 : 1;
      return phase === 'in' ? 1 : -1;
    }

    function addSlideIn(step, startAt, dur, stagger) {
      var lines = Array.prototype.slice.call(step.children);
      var offX = dirFor(step, 'in') * dx;
      gsap.set(step, { autoAlpha: 0 });
      gsap.set(lines, { x: offX, opacity: 0, force3D: true });

      var lineDur = Math.max(1.2, dur - stagger * Math.max(0, lines.length - 1));
      ctl.set(step, { autoAlpha: 1 }, startAt)
        .to(lines, {
          x: 0,
          opacity: 1,
          duration: lineDur,
          stagger: stagger,
          ease: 'power2.out'
        }, startAt);
    }

    function addSlideOut(step, startAt, dur, stagger) {
      var lines = Array.prototype.slice.call(step.children);
      var offX = dirFor(step, 'out') * dx;
      var lineDur = Math.max(1.2, dur - stagger * Math.max(0, lines.length - 1));
      ctl.to(lines, {
          x: offX,
          opacity: 0,
          duration: lineDur,
          stagger: stagger,
          ease: 'power2.inOut'
        }, startAt)
        .set(step, { autoAlpha: 0 }, startAt + dur + 0.05);
    }

    if (steps[0]) {
      gsap.set(steps[0], { autoAlpha: 1 });
      gsap.set(Array.prototype.slice.call(steps[0].children), { x: 0, opacity: 1, force3D: true });
      addSlideOut(steps[0], 2.2, 8.3, 0.55);
    }
    if (steps[1]) {
      addSlideIn(steps[1], 12.2, 6.2, 0.45);
      addSlideOut(steps[1], 33.0, 7.3, 0.48);
    }
    if (steps[2]) {
      addSlideIn(steps[2], 41.5, 6.2, 0.45);
      addSlideOut(steps[2], 57.5, 6.8, 0.45);
    }
    if (steps[3]) {
      addSlideIn(steps[3], 65.2, 5.6, 0.40);
      addSlideOut(steps[3], 85.2, 3.2, 0.28);
    }

    if (isDesktop && asides.length) {
      var addCardSlide = function (card, inAt, inDur, outAt, outDur) {
        if (!card) return;
        var offX = (card.getAttribute('data-side') === 'left' ? -1 : 1) * Math.round(Math.max(window.innerWidth * 0.36, 360));
        gsap.set(card, { x: offX, autoAlpha: 0, force3D: true });
        ctl.to(card, { x: 0, autoAlpha: 1, duration: inDur, ease: 'power2.out' }, inAt)
           .to(card, { x: offX, autoAlpha: 0, duration: outDur, ease: 'power2.inOut' }, outAt);
      };
      addCardSlide(document.querySelector('.aside-note[data-aside="2"]'), 42.5, 4.8, 53.0, 4.5);
      addCardSlide(document.querySelector('.aside-note[data-aside="3"]'), 66.2, 5.0, 84.8, 3.4);
    }

    if (contactCard) {
      if (isDesktop) {
        gsap.set(contactCard, { x: 64, y: 18, scale: 0.96, autoAlpha: 0, force3D: true });
        ctl.to(contactCard, {
          x: 0, y: 0, scale: 1, autoAlpha: 1,
          duration: 4.4,
          ease: 'power2.out'
        }, 93.2);
      } else {
        gsap.set(contactCard, { x: 0, y: 26, scale: 0.97, autoAlpha: 0, force3D: true });
        ctl.to(contactCard, {
          y: 0, scale: 1, autoAlpha: 1,
          duration: 5.0,
          ease: 'power2.out'
        }, 92.2);
      }
    }

    return ctl;
  }

  function calcBounds() {
    var sy = window.scrollY || window.pageYOffset;
    var tr = track.getBoundingClientRect();
    var trackTop = tr.top + sy;
    var trackBottom = tr.bottom + sy;
    var stageTop = parseFloat(getComputedStyle(stage).top) || 0;
    var copyTop = parseFloat(getComputedStyle(copy).top) || 0;
    var s0 = trackTop;
    var s90 = trackBottom - (copyTop + copy.offsetHeight);
    var s100 = trackBottom - stageTop;
    if (s90 <= s0 + 1) s90 = s0 + (s100 - s0) * .9;
    return { s0: s0, s90: s90, s100: s100 };
  }

  function narrativeProgress(scrollY, b) {
    if (scrollY <= b.s0) return 0;
    if (scrollY >= b.s100) return 1;
    if (scrollY <= b.s90) return .9 * (scrollY - b.s0) / (b.s90 - b.s0);
    return .9 + .1 * (scrollY - b.s90) / (b.s100 - b.s90);
  }
  function scrollForProgress(p, b) {
    if (p <= .9) return b.s0 + (p / .9) * (b.s90 - b.s0);
    return b.s90 + ((p - .9) / .1) * (b.s100 - b.s90);
  }

  var activeBounds = null;

  function setupAnimatedMode(mode) {
    isMotion = true;
    root.classList.add('motion-ok');

    var isDesktop = mode === 'desktop';
    var bounds = calcBounds();
    activeBounds = bounds;
    var tl = live.buildTimeline(mode);
    var copyTl = buildCopyTimeline(mode);
    var lastW = window.innerWidth;

    var targetP = narrativeProgress(window.scrollY || window.pageYOffset, bounds);
    var currentP = targetP;
    var tickerOn = false;

    function applyProgress(p, snap) {
      p = clamp(p, 0, 1);
      lastP = p;
      if (tl) tl.progress(p);
      if (snap && live) live.renderFluids(p, true);
      if (copyTl) copyTl.progress(p);
      syncBackdrop(p, isDesktop);
      syncStepA11y(p);
    }

    function stopTicker() {
      if (tickerOn) {
        tickerOn = false;
        window.gsap.ticker.remove(tickSmooth);
      }
    }

    function tickSmooth(time, deltaTime) {
      var diff = targetP - currentP;
      if (Math.abs(diff) < 0.00018) {
        currentP = targetP;
        applyProgress(currentP, false);
        stopTicker();
        return;
      }
      var dt = Math.min((deltaTime || 16.67) * 0.001, 0.05);
      // Amortiguación exponencial independiente de Hz (60/90/120 Hz, 0 asignaciones por frame)
      var alpha = 1 - Math.exp(-16.5 * dt);
      currentP += diff * alpha;
      applyProgress(currentP, false);
    }

    function syncFromScroll(instant) {
      var sy = window.scrollY || window.pageYOffset;
      targetP = narrativeProgress(sy, bounds);
      if (instant) {
        stopTicker();
        currentP = targetP;
        applyProgress(targetP, true);
      } else if (!tickerOn) {
        tickerOn = true;
        window.gsap.ticker.add(tickSmooth);
      }
    }

    var st = window.ScrollTrigger.create({
      id: 'fresas-story-' + mode,
      trigger: track,
      start: function () { bounds = calcBounds(); activeBounds = bounds; return bounds.s0; },
      end: function () { bounds = calcBounds(); activeBounds = bounds; return bounds.s100; },
      scrub: true,
      invalidateOnRefresh: true,
      onRefresh: function () {
        if (Math.abs(window.innerWidth - lastW) > 12) {
          lastW = window.innerWidth;
          if (tl) tl.kill();
          if (copyTl) copyTl.kill();
          tl = live.buildTimeline(mode);
          copyTl = buildCopyTimeline(mode);
        }
        if (window.FresasSpotlight) window.FresasSpotlight.resize();
        if (window.FresasCreamFluid) window.FresasCreamFluid.resize();
        bounds = calcBounds();
        activeBounds = bounds;
        syncFromScroll(true);
      },
      onUpdate: function () { syncFromScroll(false); }
    });

    function onLayoutReady() {
      window.ScrollTrigger.refresh();
      bounds = calcBounds();
      activeBounds = bounds;
      syncFromScroll(true);
      // Pre-calienta los shaders WebGL en reposo para cero bloqueos al bajar por la página
      var warm = function () {
        if (window.FresasCreamFluid && window.FresasCreamFluid.warmup) window.FresasCreamFluid.warmup();
        if (window.FresasSpotlight && window.FresasSpotlight.ensure) window.FresasSpotlight.ensure();
      };
      if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 450 });
      else setTimeout(warm, 120);
    }

    syncFromScroll(true);
    window.addEventListener('load', onLayoutReady);
    window.addEventListener('pageshow', onLayoutReady);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(onLayoutReady);

    return function () {
      window.removeEventListener('load', onLayoutReady);
      window.removeEventListener('pageshow', onLayoutReady);
      stopTicker();
      if (st) st.kill();
      if (tl) tl.kill();
      if (copyTl) copyTl.kill();
      clearAnimatedStyles();
      root.classList.remove('motion-ok');
    };
  }

  var mm = window.gsap.matchMedia();

  mm.add('(prefers-reduced-motion: reduce)', function () {
    isMotion = false;
    activeBounds = null;
    root.classList.remove('motion-ok');
    resetCopyStatic();
    var tl = live.buildTimeline('static');
    if (tl) tl.progress(1);
    lastP = 1;
    return function () { if (tl) tl.kill(); };
  });

  mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', function () {
    return setupAnimatedMode('desktop');
  });

  mm.add('(max-width: 899px) and (prefers-reduced-motion: no-preference)', function () {
    return setupAnimatedMode('mobile');
  });

  function smoothGo(top) {
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, top), behavior: reduced ? 'auto' : 'smooth' });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-story-link]'), function (a) {
    a.addEventListener('click', function (e) {
      if (!isMotion) return;
      e.preventDefault();
      var b = calcBounds();
      if (a.getAttribute('data-story-link') === 'contact') {
        smoothGo(b.s100);
        contact.focus({ preventScroll: true });
      } else {
        smoothGo(scrollForProgress(.23, b));
      }
    });
  });

  window.__story = {
    p: function () { return lastP; },
    targetP: function () { return isMotion ? narrativeProgress(window.scrollY || window.pageYOffset, activeBounds || calcBounds()) : lastP; },
    metrics: function () { return isMotion ? calcBounds() : null; },
    scrollFor: function (p) { return isMotion ? scrollForProgress(p, calcBounds()) : 0; },
    motion: function () { return isMotion; }
  };
})();
