/* ==========================================================================
   js/scene.js · Escena fotográfica en sándwich 3 capas + física de líquido 3D
   --------------------------------------------------------------------------
   Capas perfectamente sincronizadas (mismo viewBox 600×840 y mismo glassRig):
     1) #scene (SVG trasero): sombra de apoyo, pared trasera del vaso real y
        fresas de profundidad trasera.
     2) #creamFluidCanvas (Three.js WebGL): UN SOLO LÍQUIDO continuo de 64
        columnas que llena desde el fondo curvo del vaso (661) hasta el borde
        (216) con olas reales, inclinación por gravedad y cero huecos oscuros.
     3) #sceneFront (SVG delantero): fresas + trozos de Oreo inferiores (capa 1),
        palabras completas sobre la crema, fresas + Oreo centrales (capa 2),
        montículo de crema, toppings cayendo desde el foco superior y pared
        delantera + reflejos reales del cristal.
   ========================================================================== */
(function (global) {
  'use strict';

  var clamp = function (v, a, b) { return Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, v)); };
  var seg = function (p, a, b) { return clamp((p - a) / (b - a)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var f = function (n) { return Math.round(n * 100) / 100; };
  var easeIn = function (t) { return t * t; };
  var easeInOut = function (t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  var smoothstep01 = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- Geometría exacta medida en File:Drinkware.jpg (CC0) ---------- */
  var VIEWBOX = '0 0 600 840';
  var C = 300;
  var RIM_Y = 190;
  var FLOOR_Y = 661.2;
  var IN_RX_RIM = 161.2;
  var IN_RX_FLOOR = 117.6;
  var PERSP = 0.135;
  var SLOPE = (IN_RX_RIM - IN_RX_FLOOR) / (FLOOR_Y - RIM_Y);

  function inRx(y) { return IN_RX_RIM - SLOPE * (y - RIM_Y); }
  function iL(y) { return f(C - inRx(y)); }
  function iR(y) { return f(C + inRx(y)); }

  var CREAM1_TOP = 434;
  var CREAM2_TOP = 216;

  /* ---------- Catálogo de recortes fotográficos reales CC0 1.0 ---------- */
  var IMG = {
    mitad:  { src: 'assets/fresa-mitad-1.webp',     w: 112, h: 115 },
    rodaja: { src: 'assets/fresa-rodaja-2.webp',    w: 110, h: 108 },
    hoja:   { src: 'assets/fresa-rodaja-hoja.webp', w: 108, h: 130 },
    trozo1: { src: 'assets/fresa-trozo-1.webp',     w: 122, h: 109 },
    trozo2: { src: 'assets/fresa-trozo-2.webp',     w: 108, h: 124 },
    trozo3: { src: 'assets/fresa-trozo-3.webp',     w: 122, h: 115 },
    oreo1:  { src: 'assets/oreo-trozo-1.webp',      w: 104, h: 74  },
    oreo2:  { src: 'assets/oreo-trozo-2.webp',      w: 108, h: 52  },
    oreo3:  { src: 'assets/oreo-trozo-3.webp',      w: 96,  h: 78  },
    oreo4:  { src: 'assets/oreo-trozo-4.webp',      w: 84,  h: 46  }
  };

  /* ---------- Ingredientes dentro del vaso ---------- */
  var BERRIES_BACK1 = [
    { id: 'b1', img: 'trozo1', rk: 0, x: 268, y: 634, rot: 20,  sc: 1.08 },
    { id: 'b2', img: 'trozo3', rk: 2, x: 340, y: 626, rot: -16, sc: 1.08 },
    { id: 'b3', img: 'trozo2', rk: 5, x: 256, y: 572, rot: -26, sc: 1.06 },
    { id: 'b4', img: 'mitad',  rk: 7, x: 342, y: 564, rot: 14,  sc: 1.06 }
  ];

  // Capa 1 delantera: primero las fresas abajo (576–638) y ENCIMA de las fresas la capa de Oreo esparcida de pared a pared (536–548)!
  var BERRIES_FRONT1 = [
    { id: 'f1',  img: 'mitad',  rk: 1,  x: 208, y: 630, rot: -12, sc: 1.06 },
    { id: 'f2',  img: 'trozo1', rk: 3,  x: 384, y: 628, rot: 26,  sc: 1.08 },
    { id: 'f3',  img: 'rodaja', rk: 4,  x: 296, y: 636, rot: 8,   sc: 1.06 },
    { id: 'f4',  img: 'trozo2', rk: 6,  x: 206, y: 582, rot: -18, sc: 1.04 },
    { id: 'f5',  img: 'mitad',  rk: 7,  x: 388, y: 584, rot: 18,  sc: 1.04 },
    { id: 'f6',  img: 'trozo3', rk: 8,  x: 298, y: 580, rot: -6,  sc: 1.06 },
    // Galleta Oreo esparcida limpiamente ENCIMA de las fresas de la capa 1 (de izquierda a derecha)
    { id: 'obL', img: 'oreo1',  rk: 9,  x: 192, y: 544, rot: -18, sc: 0.88 },
    { id: 'ob1', img: 'oreo3',  rk: 9.7,x: 246, y: 542, rot: -10, sc: 0.88 },
    { id: 'ob2', img: 'oreo2',  rk: 10.4,x: 304,y: 548, rot: 12,  sc: 0.94 },
    { id: 'ob3', img: 'oreo4',  rk: 11.1,x: 358,y: 542, rot: -12, sc: 0.86 },
    { id: 'obR', img: 'oreo1',  rk: 11.8,x: 406,y: 544, rot: 20,  sc: 0.88 }
  ];

  // Capa 2 (65–72 %): primero las fresas (392–406) y ENCIMA la galleta Oreo esparcida de pared a pared (352–362)!
  var LAYER2_ITEMS = [
    { id: 'g1',  img: 'mitad',  rk: 0, x: 192, y: 392, rot: -14, sc: 1.08 },
    { id: 'g2',  img: 'trozo1', rk: 1, x: 406, y: 388, rot: 24,  sc: 1.10 },
    { id: 'g3',  img: 'trozo3', rk: 2, x: 254, y: 400, rot: -12, sc: 1.08 },
    { id: 'g4',  img: 'trozo2', rk: 3, x: 350, y: 396, rot: 18,  sc: 1.06 },
    { id: 'g5',  img: 'rodaja', rk: 4, x: 302, y: 406, rot: 10,  sc: 0.98 },
    // Galleta Oreo esparcida limpiamente ENCIMA de las fresas de la capa 2 (de pared a pared)
    { id: 'omL', img: 'oreo1',  rk: 5, x: 184, y: 354, rot: -20, sc: 0.96 },
    { id: 'om1', img: 'oreo3',  rk: 6, x: 236, y: 356, rot: -12, sc: 0.96 },
    { id: 'om2', img: 'oreo2',  rk: 7, x: 306, y: 362, rot: 12,  sc: 1.04 },
    { id: 'om3', img: 'oreo3',  rk: 8, x: 364, y: 356, rot: 18,  sc: 0.96 },
    { id: 'omR', img: 'oreo1',  rk: 9, x: 416, y: 354, rot: 22,  sc: 0.96 }
  ];

  var TOP_BURST = [
    { id: 'ot1', img: 'oreo1',  x: 208, y: 202, rot: -24, sc: 0.98, dRot: -95 },
    { id: 'ot2', img: 'oreo2',  x: 392, y: 200, rot: 22,  sc: 1.00, dRot: 105 },
    { id: 'tf1', img: 'trozo3', x: 244, y: 202, rot: -18, sc: 0.56, dRot: -65 },
    { id: 'tf2', img: 'trozo1', x: 364, y: 204, rot: 20,  sc: 0.54, dRot: 70  },
    { id: 'ot3', img: 'oreo4',  x: 256, y: 212, rot: 16,  sc: 0.94, dRot: -80 },
    { id: 'ot4', img: 'oreo3',  x: 362, y: 214, rot: -14, sc: 0.92, dRot: 85  },
    { id: 'ot5', img: 'oreo2',  x: 332, y: 194, rot: 64,  sc: 0.90, dRot: 60  }
  ];

  var TOP_BERRY = { id: 'top', img: 'hoja', x: 292, y: 176, rot: -10, sc: 1.24 };

  // 28 migas y trocitos reales de Oreo individuales que caen PEDAZO POR PEDAZO desde el foco
  // y aterrizan TODOS apoyados sobre la superficie blanca de la crema (y: 210..232, cero migas en el aire!)
  var OREO_CRUMBS = (function () {
    var imgs = ['oreo1', 'oreo3', 'oreo4', 'oreo2'];
    var s = 4219;
    var rand = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    var list = [];
    for (var i = 0; i < 28; i++) {
      var angle = (i / 28) * Math.PI * 2 + rand() * 0.45;
      var radX = (0.14 + Math.pow(rand(), 0.72) * 0.86) * 116;
      var tx = f(300 + Math.cos(angle) * radX);
      var ty = f(clamp(220 + Math.sin(angle) * 9 + (rand() - 0.5) * 6, 210, 232));
      list.push({
        id: 'cr' + i,
        img: imgs[i % imgs.length],
        x: tx,
        y: ty,
        rot: Math.round((rand() - 0.5) * 320),
        spin: (rand() > 0.5 ? 1 : -1) * Math.round(160 + rand() * 220),
        sc: f(0.11 + rand() * 0.12),
        delay: f(rand() * 3.1),
        dur: f(1.9 + rand() * 0.95)
      });
    }
    return list;
  })();

  function pieceEl(P) {
    var s = IMG[P.img];
    var hw = f(s.w / 2), hh = f(s.h / 2);
    return '<g id="p-' + P.id + '">' +
      '<image href="' + s.src + '" x="' + (-hw) + '" y="' + (-hh) + '" width="' + s.w + '" height="' + s.h + '" preserveAspectRatio="xMidYMid meet"/>' +
    '</g>';
  }

  function sharedClipInD() {
    // Continuación natural de las paredes inclinadas del vaso hacia arriba (SIN escalón en L en el borde!)
    var yTop = -420;
    return 'M' + iL(yTop) + ' ' + yTop +
      ' L' + iR(yTop) + ' ' + yTop +
      ' L' + iR(FLOOR_Y) + ' ' + f(FLOOR_Y) +
      ' A' + f(IN_RX_FLOOR) + ' ' + f(IN_RX_FLOOR * PERSP) + ' 0 0 1 ' + iL(FLOOR_Y) + ' ' + f(FLOOR_Y) +
      ' Z';
  }

  function sharedClipStrictD() {
    return 'M' + iL(RIM_Y) + ' ' + f(RIM_Y) +
      ' L' + iR(RIM_Y) + ' ' + f(RIM_Y) +
      ' L' + iR(FLOOR_Y) + ' ' + f(FLOOR_Y) +
      ' A' + f(IN_RX_FLOOR) + ' ' + f(IN_RX_FLOOR * PERSP) + ' 0 0 1 ' + iL(FLOOR_Y) + ' ' + f(FLOOR_Y) + ' Z';
  }

  /* ---------- SVG TRASERO (#scene): sombra + pared trasera + fresas de fondo ---------- */
  function buildBackMarkup() {
    var clipInD = sharedClipInD();
    var defs = '' +
      '<clipPath id="clipGlassIn"><path d="' + clipInD + '"/></clipPath>' +
      '<clipPath id="clipC1Level"><rect id="c1Rect" x="-120" y="' + FLOOR_Y + '" width="840" height="460"/></clipPath>' +
      '<clipPath id="clipC2Level"><rect id="c2Rect" x="-120" y="452" width="840" height="360"/></clipPath>' +
      '<linearGradient id="gCreamBody" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#fffbf2"/>' +
        '<stop offset=".8" stop-color="#f9efe0"/><stop offset="1" stop-color="#f1e1c8"/>' +
      '</linearGradient>' +
      '<linearGradient id="gCreamCyl" gradientUnits="userSpaceOnUse" x1="145" y1="0" x2="455" y2="0">' +
        '<stop offset="0" stop-color="#9e7a54" stop-opacity=".18"/><stop offset=".14" stop-color="#9e7a54" stop-opacity=".02"/>' +
        '<stop offset=".36" stop-color="#ffffff" stop-opacity=".32"/><stop offset=".85" stop-color="#9e7a54" stop-opacity=".02"/>' +
        '<stop offset="1" stop-color="#9e7a54" stop-opacity=".22"/>' +
      '</linearGradient>' +
      '<radialGradient id="gPool"><stop offset="0" stop-color="#ffffff" stop-opacity=".82"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gTableShadow"><stop offset="0" stop-color="#2f1a0f" stop-opacity=".44"/><stop offset=".52" stop-color="#3b2214" stop-opacity=".18"/><stop offset="1" stop-color="#3b2214" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gCoreShadow"><stop offset="0" stop-color="#29150b" stop-opacity=".46"/><stop offset=".55" stop-color="#29150b" stop-opacity=".22"/><stop offset="1" stop-color="#29150b" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gCaustic"><stop offset="0" stop-color="#c8162f" stop-opacity=".34"/><stop offset=".55" stop-color="#c8162f" stop-opacity=".10"/><stop offset="1" stop-color="#c8162f" stop-opacity="0"/></radialGradient>';

    var useFilters = !global.FresasPerf || global.FresasPerf.useSvgFilters;
    var backBerryAttr = useFilters ? ' style="filter:brightness(.82) contrast(1.06)"' : ' opacity=".92"';

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + VIEWBOX + '" role="img" aria-label="Vaso transparente de fresas con crema y galleta Oreo preparándose capa por capa" focusable="false">' +
      '<defs>' + defs + '</defs>' +
      '<g id="stageRig">' +
        '<g id="layerShadow">' +
          '<ellipse cx="300" cy="738" rx="258" ry="42" fill="url(#gPool)"/>' +
          '<g id="shadowRig">' +
            '<ellipse cx="312" cy="736" rx="176" ry="26" fill="url(#gTableShadow)"/>' +
            '<ellipse cx="304" cy="728" rx="132" ry="20" fill="url(#gCoreShadow)"/>' +
            '<ellipse id="causticGlow" cx="328" cy="740" rx="126" ry="16" fill="url(#gCaustic)" opacity="0"/>' +
          '</g>' +
        '</g>' +
        '<g id="glassRig">' +
          '<image id="glassBack" href="assets/vaso-atras.webp" x="0" y="0" width="600" height="840"/>' +
          '<g id="ingredientsBack" clip-path="url(#clipGlassIn)">' +
            '<g id="berriesBack1"' + backBerryAttr + '>' + BERRIES_BACK1.map(pieceEl).join('') + '</g>' +
            // Respaldo SVG únicamente si WebGL no estuviera disponible
            '<g id="svgFallbackCream1" clip-path="url(#clipC1Level)" visibility="hidden">' +
              '<rect x="-120" y="400" width="840" height="320" fill="url(#gCreamBody)"/>' +
              '<rect x="-120" y="400" width="840" height="320" fill="url(#gCreamCyl)"/>' +
            '</g>' +
            '<g id="svgFallbackCream2" clip-path="url(#clipC2Level)" visibility="hidden">' +
              '<rect x="-120" y="190" width="840" height="300" fill="url(#gCreamBody)"/>' +
              '<rect x="-120" y="190" width="840" height="300" fill="url(#gCreamCyl)"/>' +
            '</g>' +
          '</g>' +
        '</g>' +
      '</g>' +
    '</svg>';
  }

  function escXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------- SVG DELANTERO (#sceneFront): fresas+Oreo pegadas al vidrio + textos + toppings + cristal ---------- */
  function buildFrontMarkup() {
    var clipInD = sharedClipInD();
    var clipStrictD = sharedClipStrictD();
    var gleamClipD = 'M130 194 L470 194 L430 698 Q300 732 170 698 Z';
    var serifStyle = 'font-family:&quot;Iowan Old Style&quot;,&quot;Palatino Linotype&quot;,Palatino,Georgia,serif;font-style:italic;font-weight:600;fill:#562619;letter-spacing:.012em;';
    var cfgTexts = (global.BUSINESS_CONFIG && global.BUSINESS_CONFIG.textos) || {};
    var ribbon1Txt = (typeof cfgTexts.cintaCrema1 === 'string' && cfgTexts.cintaCrema1.trim()) ? cfgTexts.cintaCrema1.trim() : '100 % artesanal';
    var ribbon2Txt = (typeof cfgTexts.cintaCrema2 === 'string' && cfgTexts.cintaCrema2.trim()) ? cfgTexts.cintaCrema2.trim() : 'Plaza de Nariño';

    var useFilters = !global.FresasPerf || global.FresasPerf.useSvgFilters;
    var pieceFilterAttr = useFilters ? ' filter="url(#fPieceShadowF)"' : '';
    var topFilterAttr = useFilters ? ' filter="url(#fTopShadowF)"' : '';

    var defs = '' +
      '<clipPath id="clipGlassInF"><path d="' + clipInD + '"/></clipPath>' +
      '<clipPath id="clipGlassStrictF"><path d="' + clipStrictD + '"/></clipPath>' +
      '<clipPath id="clipGlassBodyF"><path d="' + gleamClipD + '"/></clipPath>' +
      (useFilters
        ? '<filter id="fPieceShadowF" x="-25%" y="-25%" width="150%" height="160%"><feDropShadow dx="1.5" dy="4.5" stdDeviation="4" flood-color="#280b0e" flood-opacity=".34"/></filter>' +
          '<filter id="fTopShadowF" x="-30%" y="-25%" width="160%" height="165%"><feDropShadow dx="0" dy="5" stdDeviation="4.5" flood-color="#422414" flood-opacity=".34"/></filter>'
        : '') +
      '<linearGradient id="gGleamF" x1="0" y1="0" x2="1" y2="0">' +
        '<stop offset="0" stop-color="#ffffff" stop-opacity="0"/>' +
        '<stop offset=".46" stop-color="#ffffff" stop-opacity=".24"/>' +
        '<stop offset=".54" stop-color="#ffffff" stop-opacity=".28"/>' +
        '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>' +
      '</linearGradient>';

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + VIEWBOX + '" aria-hidden="true" focusable="false">' +
      '<defs>' + defs + '</defs>' +
      '<g id="stageRigF">' +
        '<g id="glassRigF">' +
          '<g id="ingredientsFront" clip-path="url(#clipGlassInF)">' +
            // Fresas + trozos de Oreo inferiores pegados al cristal delantero (la crema 3D llena todos los huecos detrás!)
            '<g id="berriesFront1"' + pieceFilterAttr + '>' + BERRIES_FRONT1.map(pieceEl).join('') + '</g>' +

            '<g clip-path="url(#clipGlassStrictF)">' +
              '<g id="creamRibbonTilt1">' +
                '<g id="creamRibbon1">' +
                  '<text x="300" y="492" text-anchor="middle" font-size="22" style="' + serifStyle + '">' + escXml(ribbon1Txt) + '</text>' +
                '</g>' +
              '</g>' +
            '</g>' +

            // Capa 2 de fresas + Oreo pegadas al cristal delantero (la crema 3D llena 100 % detrás sin huecos!)
            '<g id="layer2Group"' + pieceFilterAttr + '>' + LAYER2_ITEMS.map(pieceEl).join('') + '</g>' +

            '<g clip-path="url(#clipGlassStrictF)">' +
              '<g id="creamRibbon2">' +
                '<text x="300" y="282" text-anchor="middle" font-size="23" style="' + serifStyle + '">' + escXml(ribbon2Txt) + '</text>' +
              '</g>' +
            '</g>' +

            '<g id="creamTopMound">' +
              '<image href="assets/crema-tope.webp" x="128" y="148" width="344" height="112"/>' +
            '</g>' +

            '<g id="oreoCrumbs">' +
              OREO_CRUMBS.map(pieceEl).join('') +
            '</g>' +

            '<g id="topToppings"' + topFilterAttr + '>' +
              TOP_BURST.map(pieceEl).join('') +
              pieceEl(TOP_BERRY) +
            '</g>' +
          '</g>' +

          '<g id="glassFrontWrap">' +
            '<g clip-path="url(#clipGlassBodyF)">' +
              '<rect id="glassGleam" x="140" y="185" width="76" height="540" fill="url(#gGleamF)" opacity=".55" transform="skewX(-6)"/>' +
            '</g>' +
            '<image id="glassFront" href="assets/vaso-frente.webp" x="0" y="0" width="600" height="840"/>' +
          '</g>' +
        '</g>' +
      '</g>' +
    '</svg>';
  }

  /* ---------- Montaje y GSAP Master Timeline ---------- */
  function mount(container) {
    var frontHost = document.getElementById('sceneFront');
    var hBack = document.createElement('div');
    hBack.innerHTML = buildBackMarkup();
    var svg = hBack.firstChild;
    var fallback = container.querySelector('.scene-fallback');
    container.insertBefore(svg, fallback || container.firstChild);

    var svgFront = null;
    if (frontHost) {
      frontHost.textContent = '';
      var hFront = document.createElement('div');
      hFront.innerHTML = buildFrontMarkup();
      svgFront = hFront.firstChild;
      frontHost.appendChild(svgFront);
    }

    var $ = function (id) {
      return (svg.getElementById ? svg.getElementById(id) : svg.querySelector('#' + id))
        || (svgFront && (svgFront.getElementById ? svgFront.getElementById(id) : svgFront.querySelector('#' + id)));
    };

    var el = {
      stageRig: $('stageRig'),
      stageRigF: $('stageRigF'),
      glassRig: $('glassRig'),
      glassRigF: $('glassRigF'),
      shadowRig: $('shadowRig'),
      causticGlow: $('causticGlow'),
      glassGleam: $('glassGleam'),
      svgFallbackCream1: $('svgFallbackCream1'),
      svgFallbackCream2: $('svgFallbackCream2'),
      c1Rect: $('c1Rect'),
      c2Rect: $('c2Rect'),
      creamRibbonTilt1: $('creamRibbonTilt1'),
      creamRibbon1: $('creamRibbon1'),
      creamRibbon2: $('creamRibbon2'),
      creamTopMound: $('creamTopMound'),
      oreoCrumbs: $('oreoCrumbs')
    };

    var stageRigs = [el.stageRig, el.stageRigF].filter(Boolean);
    var glassRigs = [el.glassRig, el.glassRigF].filter(Boolean);
    var lastRibbonRot = null;
    var fallbackHidden = false;

    function gsNum(node, prop, def) {
      var g = node && node._gsap;
      if (!g || g[prop] == null) return def;
      var n = parseFloat(g[prop]);
      return isNaN(n) ? def : n;
    }

    function renderFluids(p, snap) {
      p = clamp(p, 0, 1);

      // Lectura directa en memoria desde _gsap (0 consultas al DOM, 0 forced layouts)
      var glassRot = gsNum(el.glassRig, 'rotation', 0);
      var glassX = gsNum(el.glassRig, 'x', 0);
      var glassY = gsNum(el.glassRig, 'y', 0);
      var glassScaleX = gsNum(el.glassRig, 'scaleX', 1);
      var glassScaleY = gsNum(el.glassRig, 'scaleY', 1);
      var stageX = gsNum(el.stageRig, 'x', 0);
      var stageY = gsNum(el.stageRig, 'y', 0);

      if (el.creamRibbonTilt1) {
        var liquidRot = f(clamp(-glassRot * 0.72, -24, 24));
        if (liquidRot !== lastRibbonRot) {
          lastRibbonRot = liquidRot;
          el.creamRibbonTilt1.setAttribute('transform', 'rotate(' + liquidRot + ' 300 492)');
        }
      }

      var fill1 = easeInOut(seg(p, .428, .585));
      var fill2 = easeInOut(seg(p, .702, .752));

      // Chorro 1 con arco parabólico natural entrando al centro del vaso inclinado (40–59.8 %)
      var landX1 = 300 + clamp(glassRot * 0.35, -14, 14);
      var s1 = p > .40 && p < .598, s1Start = 860, s1Tip = 0, s1Touch = 0;
      if (s1) {
        var fl1 = easeIn(seg(p, .40, .435));
        s1Tip = lerp(740, 0, fl1);
        s1Touch = smoothstep01(seg(p, .430, .450));
        if (p > .562) s1Start = lerp(860, 0, easeIn(seg(p, .562, .598)));
        if (s1Start <= s1Tip + 6) s1 = false;
      }

      // Chorro 2 (69.5–75.5 %)
      var s2 = p > .695 && p < .755, s2Start = 600, s2Tip = 0, s2Touch = 0;
      if (s2) {
        var fl2 = easeIn(seg(p, .695, .712));
        s2Tip = lerp(540, 0, fl2);
        s2Touch = smoothstep01(seg(p, .708, .722));
        if (p > .734) s2Start = lerp(600, 0, easeIn(seg(p, .734, .755)));
        if (s2Start <= s2Tip + 6) s2 = false;
      }

      var fluid3D = global.FresasCreamFluid ? global.FresasCreamFluid.get() : null;
      if (fluid3D && fluid3D.isWebGL) {
        if (!fallbackHidden) {
          el.svgFallbackCream1.setAttribute('visibility', 'hidden');
          el.svgFallbackCream2.setAttribute('visibility', 'hidden');
          fallbackHidden = true;
        }
        fluid3D.render({
          svg: svg,
          glassRig: el.glassRig,
          glassRot: glassRot,
          glassX: glassX,
          glassY: glassY,
          glassScaleX: glassScaleX,
          glassScaleY: glassScaleY,
          stageX: stageX,
          stageY: stageY,
          fill1: fill1,
          pour1: s1 ? 1 : 0,
          land1X: landX1,
          start1: s1Start,
          tip1: s1Tip,
          touch1: s1Touch,
          taper1: p > .562,
          phase1: p * 34,
          fill2: fill2,
          pour2: s2 ? 1 : 0,
          land2X: 300,
          start2: s2Start,
          tip2: s2Tip,
          touch2: s2Touch,
          taper2: p > .734,
          phase2: p * 38
        }, !!snap);
      } else {
        fallbackHidden = false;
        if (fill1 > 0.02) {
          el.svgFallbackCream1.setAttribute('visibility', 'visible');
          el.c1Rect.setAttribute('y', f(lerp(FLOOR_Y, CREAM1_TOP, fill1)));
        } else {
          el.svgFallbackCream1.setAttribute('visibility', 'hidden');
        }
        if (fill2 > 0.02) {
          el.svgFallbackCream2.setAttribute('visibility', 'visible');
          el.c2Rect.setAttribute('y', f(lerp(436, CREAM2_TOP, fill2)));
        } else {
          el.svgFallbackCream2.setAttribute('visibility', 'hidden');
        }
      }
    }

    /* Curva limpia sin sobreimpulso lateral: SIEMPRE entra centrada (x 268..332 en y=185) ->
       >= 65 px dentro de ambas paredes del borde -> ¡CERO recortes en fresas y Oreo! */
    function addCatchDrop(tl, P, t0, dropDur, bounceDur, bounceH, arcX) {
      var node = $('p-' + P.id);
      var mouthX = clamp(P.x, 268, 332);
      var sx = clamp(mouthX + arcX * 0.45, 225, 375);
      var sy = -95;
      var rotStart = P.rot + (arcX >= 0 ? 110 : -110);

      gsap.set(node, {
        x: sx, y: sy, rotation: rotStart,
        scaleX: P.sc * 0.86, scaleY: P.sc * 0.86, autoAlpha: 0
      });

      tl.to(node, { autoAlpha: 1, scaleX: P.sc, scaleY: P.sc, duration: Math.min(0.6, dropDur * 0.25), ease: 'power1.out' }, t0)
        .to(node, {
          motionPath: {
            path: [
              { x: sx, y: sy },
              { x: mouthX, y: 185 },
              { x: lerp(mouthX, P.x, 0.78), y: lerp(235, P.y, 0.58) },
              { x: P.x, y: P.y + 4 }
            ],
            curviness: 0.7
          },
          rotation: P.rot,
          duration: dropDur,
          ease: 'power2.in'
        }, t0)
        .to(node, { y: P.y - bounceH, scaleX: P.sc * 1.05, scaleY: P.sc * 0.94, duration: bounceDur * 0.45, ease: 'power2.out' }, t0 + dropDur)
        .to(node, { y: P.y, scaleX: P.sc, scaleY: P.sc, duration: bounceDur * 0.55, ease: 'bounce.out' }, t0 + dropDur + bounceDur * 0.45);
    }

    function desktopShiftX() {
      var rect = svg.getBoundingClientRect();
      var pxPerUnit = (rect.width || 500) / 600;
      var halfColCenter = window.innerWidth * 0.245;
      return clamp(halfColCenter / pxPerUnit, 180, 390);
    }

    function buildTimeline(mode) {
      var gsap = global.gsap;
      if (!gsap) return null;

      var isDesktop = mode === 'desktop';
      var isStatic = mode === 'static';
      var S = isDesktop ? desktopShiftX() : 0;

      var tl = gsap.timeline({
        paused: true,
        defaults: { ease: 'none' },
        onUpdate: function () { renderFluids(tl.progress(), false); }
      });

      tl.addLabel('vaso', 0)
        .addLabel('fresas1', 15)
        .addLabel('crema', 40)
        .addLabel('remate', 66)
        .addLabel('foco', 76)
        .addLabel('cierre', 89)
        .to({}, { duration: 100 }, 0);

      gsap.set(el.causticGlow, { opacity: 0 });
      gsap.set(el.glassGleam, { x: -34, opacity: 0.42 });
      gsap.set(el.creamRibbon1, { x: -110, autoAlpha: 0 });
      gsap.set(el.creamRibbon2, { x: -115, autoAlpha: 0 });
      gsap.set(el.creamTopMound, { svgOrigin: '300 220', y: 26, scaleY: 0.25, scaleX: 0.92, autoAlpha: 0 });

      /* 1. COREOGRAFÍA ATÓMICA DEL VASO */
      if (isStatic) {
        gsap.set(stageRigs, { x: 0, y: 0 });
        gsap.set(glassRigs, { svgOrigin: '300 500', x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 });
        gsap.set(el.shadowRig, { svgOrigin: '300 732', x: 0, scaleX: 1, scaleY: 1, opacity: 1 });
      } else if (isDesktop) {
        gsap.set(stageRigs, { x: S * 0.92, y: 0 });
        gsap.set(glassRigs, { svgOrigin: '300 500', x: 0, y: -12, rotation: -24, scale: 1.12, opacity: 1 });
        gsap.set(el.shadowRig, { svgOrigin: '300 732', x: 20, scaleX: 0.85, scaleY: 0.85, opacity: 0.7 });

        tl.to(glassRigs, { rotation: -10, scale: 1.05, duration: 8.5, ease: 'sine.inOut' }, 0)
          .to(stageRigs, { x: -S * 0.96, y: 68, duration: 8.0, ease: 'power2.inOut' }, 8.5)
          .to(glassRigs, { y: 0, rotation: 18, scale: 0.96, duration: 8.0, ease: 'power2.inOut' }, 8.5)
          .to(el.shadowRig, { x: -12, scaleX: 1.0, scaleY: 1.0, opacity: 1, duration: 15.5, ease: 'power2.out' }, 0)
          .to(el.glassGleam, { x: 40, opacity: 0.62, duration: 15.5, ease: 'sine.inOut' }, 0);

        tl.to(glassRigs, { rotation: 12, y: 8, duration: 5.5, ease: 'sine.inOut' }, 16.5)
          .to(glassRigs, { rotation: 21, y: -2, duration: 5.5, ease: 'sine.inOut' }, 22)
          .to(glassRigs, { rotation: 14, y: 7, duration: 5.5, ease: 'sine.inOut' }, 27.5)
          .to(glassRigs, { rotation: 8, y: 0, duration: 6, ease: 'sine.inOut' }, 33)
          .to(el.causticGlow, { opacity: 0.45, duration: 16, ease: 'power1.out' }, 22)
          .to(el.glassGleam, { x: 115, opacity: 0.52, duration: 22, ease: 'sine.inOut' }, 16);

        tl.to(stageRigs, { x: -S * 0.40, y: -26, duration: 6.5, ease: 'power2.inOut' }, 39)
          .to(glassRigs, { rotation: -28, scale: 1.13, duration: 6.5, ease: 'power2.inOut' }, 39)
          .to(el.shadowRig, { opacity: 0.34, scaleX: 1.18, duration: 6.5, ease: 'sine.inOut' }, 39)
          .to(stageRigs, { x: S * 0.56, y: -18, duration: 13.5, ease: 'sine.inOut' }, 45.5)
          .to(glassRigs, { rotation: -20, scale: 1.14, duration: 13.5, ease: 'sine.inOut' }, 45.5)
          .to(stageRigs, { x: 0, y: 34, duration: 7, ease: 'power2.inOut' }, 59)
          .to(glassRigs, { rotation: 0, scale: 0.98, duration: 7, ease: 'power2.inOut' }, 59)
          .to(el.shadowRig, { x: 0, opacity: 0.95, scaleX: 1, duration: 7, ease: 'power2.out' }, 59)
          .to(el.causticGlow, { opacity: 0.68, duration: 20, ease: 'power1.inOut' }, 44)
          .to(el.glassGleam, { x: 225, opacity: 0.66, duration: 24, ease: 'sine.inOut' }, 41);

        tl.to(stageRigs, { x: 0, y: 0, duration: 4.5, ease: 'power2.out' }, 66)
          .to(glassRigs, { scale: 1.0, opacity: 1, duration: 4.5, ease: 'power2.out' }, 66)
          .to(el.shadowRig, { opacity: 1, scaleX: 1, scaleY: 1, duration: 4.5, ease: 'power2.out' }, 66)
          .to(glassRigs, { y: 7, scaleY: 0.982, scaleX: 1.015, duration: 0.9, ease: 'power2.out' }, 86.4)
          .to(glassRigs, { y: 0, scaleY: 1.0, scaleX: 1.0, duration: 1.9, ease: 'elastic.out(1, 0.55)' }, 87.3)
          .to(el.causticGlow, { opacity: 0.88, duration: 10, ease: 'power1.out' }, 76)
          .to(el.glassGleam, { x: 48, opacity: 0.62, duration: 18, ease: 'power2.out' }, 72);

        tl.to(stageRigs, { x: -S, y: 0, duration: 4.0, ease: 'power2.inOut' }, 89.0);
      } else {
        gsap.set(stageRigs, { x: 34, y: 0 });
        gsap.set(glassRigs, { svgOrigin: '300 500', x: 0, y: -12, rotation: -20, scale: 1.02, opacity: 1 });
        gsap.set(el.shadowRig, { svgOrigin: '300 732', x: 10, scaleX: 0.85, scaleY: 0.85, opacity: 0.72 });

        tl.to(stageRigs, { x: -48, y: 24, duration: 14, ease: 'power2.inOut' }, 0)
          .to(glassRigs, { y: 0, rotation: 16, scale: 0.94, duration: 14, ease: 'power2.inOut' }, 0)
          .to(el.shadowRig, { x: -6, scaleX: 1, scaleY: 1, opacity: 1, duration: 14, ease: 'power2.out' }, 0)
          .to(glassRigs, { rotation: 10, y: 6, duration: 8, ease: 'sine.inOut' }, 16)
          .to(glassRigs, { rotation: 18, y: -2, duration: 8, ease: 'sine.inOut' }, 24)
          .to(glassRigs, { rotation: 8, y: 0, duration: 7, ease: 'sine.inOut' }, 32)
          .to(el.causticGlow, { opacity: 0.45, duration: 16, ease: 'power1.out' }, 22)

          .to(stageRigs, { x: -32, y: -8, duration: 6, ease: 'power2.inOut' }, 39)
          .to(glassRigs, { rotation: -24, scale: 1.03, duration: 6, ease: 'power2.inOut' }, 39)
          .to(el.shadowRig, { opacity: 0.35, duration: 6, ease: 'sine.inOut' }, 39)
          .to(stageRigs, { x: 44, y: -4, duration: 14, ease: 'sine.inOut' }, 45)
          .to(glassRigs, { rotation: -16, scale: 1.04, duration: 14, ease: 'sine.inOut' }, 45)
          .to(stageRigs, { x: 0, y: 6, duration: 7, ease: 'power2.inOut' }, 59)
          .to(glassRigs, { rotation: 0, scale: 0.99, duration: 7, ease: 'power2.inOut' }, 59)
          .to(el.shadowRig, { x: 0, opacity: 0.95, duration: 7, ease: 'power2.out' }, 59)
          .to(el.causticGlow, { opacity: 0.68, duration: 20, ease: 'power1.inOut' }, 44)

          .to(stageRigs, { x: 0, y: 0, duration: 4.5, ease: 'power2.out' }, 66)
          .to(glassRigs, { scale: 1.0, opacity: 1, duration: 4.5, ease: 'power2.out' }, 66)
          .to(el.shadowRig, { opacity: 1, scaleX: 1, scaleY: 1, duration: 4.5, ease: 'power2.out' }, 66)
          .to(glassRigs, { y: 6, scaleY: 0.982, scaleX: 1.015, duration: 0.9, ease: 'power2.out' }, 86.4)
          .to(glassRigs, { y: 0, scaleY: 1.0, scaleX: 1.0, duration: 1.9, ease: 'elastic.out(1, 0.55)' }, 87.3)
          .to(el.causticGlow, { opacity: 0.88, duration: 10, ease: 'power1.out' }, 76)
          .to(el.glassGleam, { x: 165, opacity: 0.62, duration: 35, ease: 'sine.inOut' }, 25)
          .to(el.glassGleam, { x: 48, opacity: 0.62, duration: 20, ease: 'power2.out' }, 70);
      }

      /* 2. PALABRAS COMPLETAS SOBRE LA CREMA YA LLENA */
      if (!isStatic) {
        tl.to(el.creamRibbon1, { x: -8, autoAlpha: 0.95, duration: 2.2, ease: 'power2.out' }, 58.2)
          .to(el.creamRibbon1, { x: 12, duration: 3.0, ease: 'none' }, 60.4)
          .to(el.creamRibbon1, { x: 120, autoAlpha: 0, duration: 2.1, ease: 'power2.in' }, 63.4);

        tl.to(el.creamRibbon2, { x: -8, autoAlpha: 0.92, duration: 1.4, ease: 'power2.out' }, 74.8)
          .to(el.creamRibbon2, { x: 10, duration: 1.8, ease: 'none' }, 76.2)
          .to(el.creamRibbon2, { x: 125, autoAlpha: 0, duration: 1.3, ease: 'power2.in' }, 78.0);
      }

      /* 3. INGREDIENTES DENTRO DEL VASO (primero fresas abajo y luego Oreo esparcida ENCIMA en cada capa!) */
      BERRIES_BACK1.concat(BERRIES_FRONT1).forEach(function (P) {
        addCatchDrop(tl, P, 15.0 + P.rk * 1.52, 3.2, 1.6, 8, 84);
      });

      LAYER2_ITEMS.forEach(function (P) {
        var arc = (P.rk % 2 === 0) ? 54 : -54;
        addCatchDrop(tl, P, 65.2 + P.rk * 0.56, 2.4, 1.1, 7, arc);
      });

      tl.to(el.creamTopMound, { y: 0, scaleY: 1, scaleX: 1, autoAlpha: 1, duration: 2.8, ease: 'power2.out' }, 73.4);

      /* 4. ACTO 4 BAJO EL FOCO VOLUMÉTRICO: cada trocito y miga cae PEDAZO POR PEDAZO desde el foco */
      OREO_CRUMBS.forEach(function (C, idx) {
        var node = $('p-' + C.id);
        var lampX = 300 + (C.x - 300) * 0.16;
        var lampY = -104 - (idx % 5) * 14;
        var midX = lerp(lampX, C.x, 0.48) + ((idx % 2 === 0 ? 1 : -1) * 14);
        var midY = lerp(lampY, C.y, 0.50);
        var t0 = 78.6 + C.delay;

        gsap.set(node, {
          x: lampX, y: lampY, rotation: C.rot + C.spin,
          scaleX: C.sc * 0.7, scaleY: C.sc * 0.7, autoAlpha: 0
        });
        tl.to(node, { autoAlpha: 1, scaleX: C.sc, scaleY: C.sc, duration: 0.55, ease: 'power1.out' }, t0)
          .to(node, {
            motionPath: {
              path: [{ x: lampX, y: lampY }, { x: midX, y: midY }, { x: C.x, y: C.y + 3 }],
              curviness: 1.2
            },
            rotation: C.rot,
            duration: C.dur,
            ease: 'power2.in'
          }, t0)
          .to(node, { y: C.y - 4, duration: 0.35, ease: 'power2.out' }, t0 + C.dur)
          .to(node, { y: C.y, duration: 0.55, ease: 'bounce.out' }, t0 + C.dur + 0.35);
      });

      TOP_BURST.forEach(function (P, idx) {
        var node = $('p-' + P.id);
        var lampX = 300 + (P.x - 300) * 0.16;
        var lampY = -112 - (idx % 3) * 14;
        var midX = lerp(lampX, P.x, 0.52);
        var midY = lerp(lampY, P.y, 0.48);
        var t0 = 78.6 + idx * 0.68;

        gsap.set(node, {
          x: lampX, y: lampY, rotation: P.rot + P.dRot,
          scaleX: P.sc * 0.72, scaleY: P.sc * 0.72, autoAlpha: 0
        });
        tl.to(node, { autoAlpha: 1, scaleX: P.sc, scaleY: P.sc, duration: 0.9, ease: 'power1.out' }, t0)
          .to(node, {
            motionPath: {
              path: [{ x: lampX, y: lampY }, { x: midX, y: midY }, { x: P.x, y: P.y + 4 }],
              curviness: 1.15
            },
            rotation: P.rot,
            duration: 3.1,
            ease: 'power2.in'
          }, t0)
          .to(node, { y: P.y - 7, scaleX: P.sc * 1.04, scaleY: P.sc * 0.95, duration: 0.55, ease: 'power2.out' }, t0 + 3.1)
          .to(node, { y: P.y, scaleX: P.sc, scaleY: P.sc, duration: 0.85, ease: 'bounce.out' }, t0 + 3.65);
      });

      var topNode = $('p-' + TOP_BERRY.id);
      gsap.set(topNode, { x: 300, y: -122, rotation: -36, scale: 0.82, autoAlpha: 0 });
      tl.to(topNode, { autoAlpha: 1, scale: TOP_BERRY.sc, duration: 1.0, ease: 'power1.out' }, 82.8)
        .to(topNode, {
          x: TOP_BERRY.x, y: TOP_BERRY.y + 5, rotation: TOP_BERRY.rot,
          duration: 3.4, ease: 'power2.in'
        }, 82.8)
        .to(topNode, { y: TOP_BERRY.y - 6, duration: 0.5, ease: 'power2.out' }, 86.2)
        .to(topNode, { y: TOP_BERRY.y, duration: 0.95, ease: 'bounce.out' }, 86.7);

      tl.progress(1);
      renderFluids(1, true);
      return tl;
    }

    container.classList.add('is-live');

    // Pre-decodifica todas las texturas WebP fuera del scroll para eliminar micro-pausas al aparecer cada capa
    var predecode = function () {
      var urls = ['assets/vaso-atras.webp', 'assets/vaso-frente.webp', 'assets/crema-tope.webp'];
      Object.keys(IMG).forEach(function (k) { urls.push(IMG[k].src); });
      urls.forEach(function (u) {
        var im = new Image();
        im.decoding = 'async';
        im.src = u;
        if (im.decode) im.decode().catch(function () {});
      });
    };
    if (global.requestIdleCallback) global.requestIdleCallback(predecode, { timeout: 500 });
    else setTimeout(predecode, 60);

    return {
      svg: svg,
      svgFront: svgFront,
      buildTimeline: buildTimeline,
      renderFluids: renderFluids
    };
  }

  global.FresasScene = { mount: mount, VIEWBOX: VIEWBOX };
})(window);
