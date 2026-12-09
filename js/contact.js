/* ==========================================================================
   js/contact.js · Pinta contacto, puntos de venta y horarios desde business.config.js
   Solo muestra datos reales configurados por el dueño; nunca inventa sedes ni precios.
   ========================================================================== */
(function () {
  'use strict';

  var cfg = window.BUSINESS_CONFIG || {};
  var wa = cfg.whatsapp || {};
  var ig = cfg.instagram || {};
  var texts = cfg.textos || {};
  var DEFAULT_NAME = 'Fresas con crema';

  function txt(v) { return typeof v === 'string' ? v.trim() : ''; }
  function el(tag, cls, content) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content != null) n.textContent = content;
    return n;
  }
  function safeUrl(u) {
    u = txt(u);
    return /^https?:\/\//i.test(u) ? u : '';
  }

  var waActive = wa.activo === true;
  var digits = txt(String(wa.numero == null ? '' : wa.numero)).replace(/\D/g, '');
  var message = txt(wa.mensaje) || 'Hola, quiero pedir fresas con crema. ¿Dónde están vendiendo hoy?';
  var waUrl = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  if (waActive && digits && digits.length < 8) {
    console.warn('[business.config] El número de WhatsApp parece incompleto. Usa formato internacional, ej.: 573001234567');
  }

  var ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3C6.9 3 3 6.6 3 11.2c0 2.2.9 4.1 2.4 5.5L4.6 21l4.4-1.7c1 .3 2 .4 3 .4 5.1 0 9-3.6 9-8.5S17.1 3 12 3zm-3.2 8.8a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm3.2 0a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm3.2 0a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4z"/></svg>';
  var ICON_IG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7.5 3h9A4.5 4.5 0 0121 7.5v9a4.5 4.5 0 01-4.5 4.5h-9A4.5 4.5 0 013 16.5v-9A4.5 4.5 0 017.5 3zm0 1.8A2.7 2.7 0 004.8 7.5v9a2.7 2.7 0 002.7 2.7h9a2.7 2.7 0 002.7-2.7v-9a2.7 2.7 0 00-2.7-2.7h-9zm4.5 2.7a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 1.8a2.7 2.7 0 100 5.4 2.7 2.7 0 000-5.4zm4.85-2.6a1.05 1.05 0 110 2.1 1.05 1.05 0 010-2.1z"/></svg>';

  var name = txt(cfg.nombre) || DEFAULT_NAME;
  Array.prototype.forEach.call(document.querySelectorAll('[data-business-name]'), function (n) { n.textContent = name; });
  var initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join('') || 'FC';
  Array.prototype.forEach.call(document.querySelectorAll('[data-business-initials]'), function (n) { n.textContent = initials; });
  if (txt(cfg.nombre)) document.title = name + ' · Fresas con crema';
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  Array.prototype.forEach.call(document.querySelectorAll('[data-wa]'), function (a) {
    if (waActive) {
      a.href = waUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.hidden = false;
    } else {
      a.hidden = true;
    }
  });

  var body = document.getElementById('contact-body');
  if (!body) return;
  body.textContent = '';

  var igUrl = ig.activo !== false ? safeUrl(ig.url) : '';
  var igUser = txt(ig.usuario);

  if (waActive || igUrl) {
    var row = el('div', 'wa-row');
    if (waActive) {
      var btn = el('a', 'btn btn-wa');
      btn.href = waUrl; btn.target = '_blank'; btn.rel = 'noopener noreferrer';
      btn.innerHTML = ICON_CHAT;
      btn.appendChild(document.createTextNode('Pedir por WhatsApp'));
      row.appendChild(btn);
    }
    if (igUrl) {
      var igBtn = el('a', 'btn btn-ig');
      igBtn.href = igUrl; igBtn.target = '_blank'; igBtn.rel = 'noopener noreferrer';
      igBtn.setAttribute('aria-label', igUser ? 'Abrir Instagram ' + igUser : 'Abrir perfil de Instagram');
      igBtn.innerHTML = ICON_IG;
      igBtn.appendChild(document.createTextNode(igUser || 'Instagram'));
      row.appendChild(igBtn);
    }
    body.appendChild(row);
  }

  var points = (Array.isArray(cfg.puntosDeVenta) ? cfg.puntosDeVenta : []).filter(function (p) { return p && txt(p.lugar); });
  if (!points.length) {
    var msg = waActive
      ? (txt(texts.sinPuntosConWhatsapp) || 'Consulta el punto de venta de hoy por WhatsApp')
      : (txt(texts.sinPuntosSinWhatsapp) || 'Muy pronto publicaremos nuestros puntos de venta.');
    body.appendChild(el('p', 'ledger-empty', msg));
  } else {
    var list = el('ul', 'points');
    points.forEach(function (p) {
      var li = el('li', 'point');
      var head = el('div', 'point-head');
      head.appendChild(el('h3', null, txt(p.lugar)));
      li.appendChild(head);
      if (txt(p.direccion)) li.appendChild(el('p', 'where', txt(p.direccion)));
      var dl = el('dl');
      [['Días', p.dias], ['Horario', p.horario]].forEach(function (pair) {
        if (!txt(pair[1])) return;
        dl.appendChild(el('dt', null, pair[0]));
        dl.appendChild(el('dd', null, txt(pair[1])));
      });
      if (dl.children.length) li.appendChild(dl);
      if (txt(p.nota)) li.appendChild(el('p', 'nota', txt(p.nota)));
      var url = safeUrl(p.comoLlegar);
      if (url) {
        var a = el('a', 'route', 'Cómo llegar');
        a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', 'Cómo llegar a ' + txt(p.lugar));
        li.appendChild(a);
      }
      list.appendChild(li);
    });
    body.appendChild(list);
  }

  var prices = (Array.isArray(cfg.precios) ? cfg.precios : []).filter(function (p) { return p && txt(p.producto) && txt(p.precio); });
  if (prices.length) {
    var box = el('div', 'extra');
    box.appendChild(el('h3', null, 'Precios'));
    var ul = el('ul', 'prices');
    prices.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', null, txt(p.producto)));
      li.appendChild(el('strong', null, txt(p.precio)));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    body.appendChild(box);
  }

  if (txt(cfg.telefono)) {
    var tel = el('div', 'extra');
    tel.appendChild(el('h3', null, 'Teléfono'));
    var tphone = el('a', 'route', txt(cfg.telefono));
    tphone.href = 'tel:' + txt(cfg.telefono).replace(/[^\d+]/g, '');
    tel.appendChild(tphone);
    body.appendChild(tel);
  }
})();
