/* ==========================================================================
   js/story.js · Vincula escena + tipografía deslizante + foco oscuro + tarjeta final
   --------------------------------------------------------------------------
   - Usa gsap.registerPlugin(ScrollTrigger, MotionPathPlugin) y gsap.matchMedia()
     con ramas limpias para escritorio, celular y prefers-reduced-motion.
   - Cada bloque de texto (.step) y sus líneas entran y salen deslizándose con
     suavidad fuera de la pantalla ANTES de que el vaso llegue a ese costado.
   - En el Acto 4 (75.8–91.6 %) oscurece el estudio (--dark: 0 -> 1 -> 0) y
     enciende el foco superior sobre el vaso mientras caen los toppings.
   - En el cierre (89–100 %): PRIMERO el vaso terminado se desplaza a la
     izquierda (89–93 %) y SOLO DESPUÉS aparece la tarjeta editorial de contacto
     (.contact-card) a la derecha (93.2–97.6 %).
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

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var seg = function (p, a, b) { return clamp((p - a) / (b - a), 0, 1); };
  var easeInOut = function (t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

  /* Ventanas de interacción de los 4 actos de preparación (0..1) */
  var STEP_WINDOWS = [
    [0.000, 0.106],  // 0 · Todo empieza aquí (sale a la izq. antes de que el vaso cruce 8.5–16.5 %)
    [0.122, 0.404],  // 1 · Fresas en cada capa (entra dcha., sale dcha. antes de que el vaso pase)
    [0.415, 0.644],  // 2 · La crema baja despacio (entra izq., sale izq. antes de centrar el vaso)
    [0.652, 0.885]   // 3 · El último toque bajo el foco (entra dcha., sale dcha. antes de mover el vaso a la izq.)
  ];

  var live = null;
  var lastP = 1;
  var isMotion = false;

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
    live = scene.mount(sceneEl);
  } catch (err) {
    console.error('[escena] Mostrando imagen estática de respaldo:', err);
    showStaticFallback();
    return;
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
    root.style.setProperty('--dark', '0');
    root.classList.remove('is-dark-stage');
    if (window.FresasSpotlight) window.FresasSpotlight.setState(0, 0);
  }

  function syncBackdrop(p) {
    if (marquee) marquee.style.transform = 'translate3d(' + ((0.5 - p) * 140).toFixed(1) + 'px, 0, 0)';
    if (sealSvg) sealSvg.style.transform = 'rotate(' + (p * 180).toFixed(1) + 'deg)';
    if (auraA) auraA.style.transform = 'translate3d(' + ((-p * 90).toFixed(1)) + 'px, ' + ((Math.sin(p * Math.PI) * 45).toFixed(1)) + 'px, 0)';
    if (auraB) auraB.style.transform = 'translate3d(' + ((p * 85).toFixed(1)) + 'px, ' + ((-Math.sin(p * Math.PI) * 35).toFixed(1)) + 'px, 0)';

    // Intensidad del modo foco negro (Acto 4): sube en 75.8–79 %, sostiene 79–88 %, vuelve a luz marfil en 88–91.6 %
    var darkIn = easeInOut(seg(p, 0.758, 0.790));
    var darkOut = 1 - easeInOut(seg(p, 0.880, 0.916));
    var dark = darkIn * darkOut;
    root.style.setProperty('--dark', dark.toFixed(4));
    root.classList.toggle('is-dark-stage', dark > 0.25);
    if (window.FresasSpotlight) window.FresasSpotlight.setState(dark, p);
  }

  var ASIDE_WINDOWS = {
    '2': [0.425, 0.578],
    '3': [0.662, 0.882]
  };

  function syncStepA11y(p) {
    steps.forEach(function (s, i) {
      var w = STEP_WINDOWS[i];
      var active = !!w && p >= w[0] && p <= w[1];
      s.classList.toggle('is-active', active);
      if (active) s.removeAttribute('aria-hidden');
      else s.setAttribute('aria-hidden', 'true');
    });
    asides.forEach(function (a) {
      var w = ASIDE_WINDOWS[a.getAttribute('data-aside')];
      var active = !!w && p >= w[0] && p <= w[1];
      if (active) a.removeAttribute('aria-hidden');
      else a.setAttribute('aria-hidden', 'true');
    });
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

  /* Timeline GSAP para las palabras y la tarjeta final de contacto */
  function buildCopyTimeline(mode) {
    var gsap = window.gsap;
    clearAnimatedStyles();

    var isDesktop = mode === 'desktop';
    var dx = Math.round(isDesktop ? Math.max(window.innerWidth * 0.58, 560) : Math.max(window.innerWidth * 1.08, 420));

    var ctl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    ctl.to({}, { duration: 100 }, 0);

    function dirFor(step, phase) {
      if (isDesktop) return step.getAttribute('data-side') === 'left' ? -1 : 1;
      return phase === 'in' ? 1 : -1;
    }

    function addSlideIn(step, startAt, dur, stagger) {
      var lines = Array.prototype.slice.call(step.children);
      var offX = dirFor(step, 'in') * dx;
      gsap.set(step, { autoAlpha: 0 });
      gsap.set(lines, { x: offX, opacity: 0 });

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

    // Paso 0 · «Todo empieza aquí / Fresas con crema»: sale a la izquierda ANTES de que el vaso cruce (8.5–16.5 %)
    if (steps[0]) {
      gsap.set(steps[0], { autoAlpha: 1 });
      gsap.set(Array.prototype.slice.call(steps[0].children), { x: 0, opacity: 1 });
      addSlideOut(steps[0], 2.2, 8.3, 0.55);
    }

    // Paso 1 · «Fresas en cada capa»: entra dcha. (12.2–18.4 %), sale dcha. (33.0–40.3 %)
    if (steps[1]) {
      addSlideIn(steps[1], 12.2, 6.2, 0.45);
      addSlideOut(steps[1], 33.0, 7.3, 0.48);
    }

    // Paso 2 · «La crema baja despacio»: entra izq. (41.5–47.7 %), sale izq. (57.5–64.3 %)
    if (steps[2]) {
      addSlideIn(steps[2], 41.5, 6.2, 0.45);
      addSlideOut(steps[2], 57.5, 6.8, 0.45);
    }

    // Paso 3 · «En tu plaza y en la ciudad» bajo el foco: entra dcha. (65.2–70.8 %), sale dcha. (85.2–88.4 %)
    if (steps[3]) {
      addSlideIn(steps[3], 65.2, 5.6, 0.40);
      addSlideOut(steps[3], 85.2, 3.2, 0.28);
    }

    // Notas editoriales complementarias en escritorio amplio (la tarjeta completa entra y sale suavemente desde su borde)
    if (isDesktop && asides.length) {
      var addCardSlide = function (card, inAt, inDur, outAt, outDur) {
        if (!card) return;
        var offX = (card.getAttribute('data-side') === 'left' ? -1 : 1) * Math.round(Math.max(window.innerWidth * 0.36, 360));
        gsap.set(card, { x: offX, autoAlpha: 0 });
        ctl.to(card, { x: 0, autoAlpha: 1, duration: inDur, ease: 'power2.out' }, inAt)
           .to(card, { x: offX, autoAlpha: 0, duration: outDur, ease: 'power2.inOut' }, outAt);
      };
      addCardSlide(document.querySelector('.aside-note[data-aside="2"]'), 42.5, 4.8, 53.0, 4.5);
      addCardSlide(document.querySelector('.aside-note[data-aside="3"]'), 66.2, 5.0, 84.8, 3.4);
    }

    // Tarjeta editorial de contacto (.contact-card):
    // PRIMERO el vaso se mueve por completo a la izquierda (89.0–93.0 %);
    // SOLO DESPUÉS (93.2–97.6 %) aparece suavemente la tarjeta bonita con toda la información!
    if (contactCard) {
      if (isDesktop) {
        gsap.set(contactCard, { x: 64, y: 18, scale: 0.96, autoAlpha: 0 });
        ctl.to(contactCard, {
          x: 0, y: 0, scale: 1, autoAlpha: 1,
          duration: 4.4,
          ease: 'power2.out'
        }, 93.2);
      } else {
        gsap.set(contactCard, { x: 0, y: 26, scale: 0.97, autoAlpha: 0 });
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

  function setupAnimatedMode(mode) {
    isMotion = true;
    root.classList.add('motion-ok');

    var bounds = calcBounds();
    var tl = live.buildTimeline(mode);
    var copyTl = buildCopyTimeline(mode);
    var lastW = window.innerWidth;
    var scrubState = { p: narrativeProgress(window.scrollY || window.pageYOffset, bounds) };
    var scrubTween = null;

    function applyProgress(p, snap) {
      p = clamp(p, 0, 1);
      lastP = p;
      root.style.setProperty('--p', p.toFixed(4));
      if (tl) tl.progress(p);
      if (snap && live) live.renderFluids(p, true);
      if (copyTl) copyTl.progress(p);
      syncBackdrop(p);
      syncStepA11y(p);
    }

    function syncFromScroll(instant) {
      var sy = window.scrollY || window.pageYOffset;
      var target = narrativeProgress(sy, bounds);
      if (instant) {
        if (scrubTween) { scrubTween.kill(); scrubTween = null; }
        scrubState.p = target;
        applyProgress(target, true);
      } else {
        scrubTween = window.gsap.to(scrubState, {
          p: target,
          duration: 0.18,
          ease: 'power2.out',
          overwrite: true,
          onUpdate: function () { applyProgress(scrubState.p, false); },
          onComplete: function () { scrubState.p = target; applyProgress(target, false); }
        });
      }
    }

    var st = window.ScrollTrigger.create({
      id: 'fresas-story-' + mode,
      trigger: track,
      start: function () { bounds = calcBounds(); return bounds.s0; },
      end: function () { bounds = calcBounds(); return bounds.s100; },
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
        syncFromScroll(true);
      },
      onUpdate: function () { syncFromScroll(false); }
    });

    function onLayoutReady() {
      window.ScrollTrigger.refresh();
      bounds = calcBounds();
      syncFromScroll(true);
    }

    syncFromScroll(true);
    window.addEventListener('load', onLayoutReady);
    window.addEventListener('pageshow', onLayoutReady);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(onLayoutReady);

    return function () {
      window.removeEventListener('load', onLayoutReady);
      window.removeEventListener('pageshow', onLayoutReady);
      if (scrubTween) scrubTween.kill();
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
    targetP: function () { return isMotion ? narrativeProgress(window.scrollY || window.pageYOffset, calcBounds()) : lastP; },
    metrics: function () { return isMotion ? calcBounds() : null; },
    scrollFor: function (p) { return isMotion ? scrollForProgress(p, calcBounds()) : 0; },
    motion: function () { return isMotion; }
  };
})();
