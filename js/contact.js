/* ==========================================================================
   js/contact.js · Pinta contacto, puntos de venta y horarios desde business.config.js
   Solo muestra datos reales configurados por el dueño; nunca inventa sedes ni precios.
   ========================================================================== */
(function () {
  'use strict';

  var cfg = window.BUSINESS_CONFIG || {};
  var wa = cfg.whatsapp || {};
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

  if (waActive) {
    var row = el('div', 'wa-row');
    var btn = el('a', 'btn btn-wa');
    btn.href = waUrl; btn.target = '_blank'; btn.rel = 'noopener noreferrer';
    btn.innerHTML = ICON_CHAT;
    btn.appendChild(document.createTextNode('Pedir por WhatsApp'));
    row.appendChild(btn);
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
