# Fresas con crema · Landing page

Landing page de campaña gastronómica de estudio en una sola toma continua ligada al scroll: sobre un escenario cálido de marca (degradado marfil-lino, mesa de estudio, sello artesanal y tipografía sincronizada con `business.config.js`), cada bloque de texto se desliza suavemente fuera de la pantalla antes de que el vaso llegue a ese costado; el vaso baja a la esquina inferior izquierda para atrapar fresas en curva sin recortes, se inclina de lado mientras un chorro fluido de crema cae con gravedad real llenando una sola capa unificada con la palabra completa sobre la crema, se apaga el estudio a negro encendiendo un foco superior desde donde caen los trozos de Oreo, las migas y la media fresa, y en el cierre primero el vaso servido se desliza a la izquierda y luego aparece la tarjeta editorial con el contacto, WhatsApp y puntos de venta.

HTML, CSS y JavaScript listos para abrir sin proceso de build, sin descargas externas de tipografías (fuentes del sistema) y con GSAP 3 + ScrollTrigger + MotionPathPlugin incluidos localmente.

---

## Cómo abrir la página

### Opción rápida (sin instalar nada)
Haz doble clic en **`index.html`**. Funciona directo desde el disco (`file://`) sin necesidad de servidor ni conexión a internet.

### Opción recomendada con servidor local
Útil para probar desde el celular en tu misma red o antes de subir a hosting:

```bash
# Con Python
python -m http.server 8080

# o con Node.js
npx serve .
```

Luego abre `http://localhost:8080` en tu navegador.

Para publicarla en internet, sube la carpeta completa (puedes omitir `assets/src/` y `tools/` si deseas un despliegue más ligero) a Netlify, Vercel, Cloudflare Pages, GitHub Pages o cualquier hosting estático.

---

## Cómo actualizar contacto, ubicaciones y horarios

**Solo necesitas editar un archivo: [`business.config.js`](business.config.js).** Guárdalo y recarga la página en el navegador.

> Se guarda como `.js` para que el navegador pueda cargarlo al abrir `index.html` con doble clic sin bloqueos CORS; su contenido es únicamente un objeto de datos editable.

| Dato del negocio | Propiedad en `business.config.js` | Notas |
| --- | --- | --- |
| Nombre del negocio | `nombre` | Pendiente (vacío por defecto). Si queda vacío muestra «Fresas con crema». |
| Activar / ocultar WhatsApp | `whatsapp.activo` | `true` muestra el botón «Pedir por WhatsApp»; `false` lo oculta. |
| Número de WhatsApp | `whatsapp.numero` | Formato internacional solo dígitos, sin `+` ni espacios (ej. `"573026649227"`). |
| Mensaje prellenado | `whatsapp.mensaje` | Ya incluye «Hola, quiero pedir fresas con crema. ¿Dónde están vendiendo hoy?». |
| Instagram | `instagram.activo`, `instagram.usuario`, `instagram.url` | Botón directo al perfil de Instagram en la tarjeta de contacto. |
| Puntos de venta y horarios | `puntosDeVenta` | Lista editable para local fijo o puesto que cambia de sitio según el día. |
| Precios | `precios` | Lista vacía por defecto (no muestra precios hasta que los agregues). |
| Teléfono opcional | `telefono` | Teléfono visible con enlace `tel:` (se oculta si queda vacío). |
| Datos sobre la crema | `textos.cintaCrema1`, `textos.cintaCrema2` | Frases cortas (máx. ~16 caracteres) que pasan sobre las dos capas de crema (`"100 % artesanal"` y `"Plaza de Nariño"`). |

### Ejemplo de puntos de venta (local fijo o puesto itinerante)

Abre `business.config.js` y añade un bloque por cada ubicación o día:

```js
puntosDeVenta: [
  {
    lugar: "Local El Prado",
    direccion: "Calle 10 # 5-20, Barrio El Prado",
    dias: "Lunes a viernes",
    horario: "2:00 pm – 8:00 pm",
    comoLlegar: "https://maps.google.com/?q=El+Prado"
  },
  {
    lugar: "Puesto Parque Central",
    direccion: "Frente a la fuente principal",
    dias: "Sábados y domingos",
    horario: "10:00 am – 6:00 pm",
    comoLlegar: "https://maps.google.com/?q=Parque+Central",
    nota: "Hasta agotar existencias"
  }
],
```

- Solo `lugar` es obligatorio; cualquier campo vacío se omite automáticamente.
- El enlace **«Cómo llegar»** aparece únicamente cuando `comoLlegar` es una URL `http://` o `https://`.
- Si `puntosDeVenta` está vacío y WhatsApp está activo, se muestra automáticamente **«Consulta el punto de venta de hoy por WhatsApp»**.
- Precios, teléfonos y direcciones se entregan vacíos (pendientes) para no publicar datos inventados.

---

## Estructura del proyecto

```
index.html                    Estructura semántica, relato y cierre de contacto
business.config.js            ← Único archivo a editar para datos del negocio
css/styles.css                Dirección visual, tipografía del sistema y diseño responsive
js/contact.js                 Renderiza WhatsApp, sedes, horarios, precios y teléfono
js/scene.js                   Escena fotográfica por capas + GSAP Timeline + MotionPathPlugin
js/cream-fluid.js             Física 3D de crema líquida viscosa y metaballs en Three.js (GLSL)
js/spotlight.js               Foco volumétrico real GLSL + partículas 3D bokeh (Three.js + respaldo 2D)
js/story.js                   GSAP ScrollTrigger + matchMedia() (PC, celular y reduced-motion)
js/vendor/                    Copias locales de gsap.min.js, ScrollTrigger, MotionPathPlugin y three.min.js
assets/                       Imágenes WebP locales optimizadas (vaso, fresas, Oreo, crema, respaldo)
assets/src/                   Originales CC0 1.0 descargados para trazabilidad
tools/                        Scripts Python/Playwright para regenerar recortes, crema y respaldo
ASSET-SOURCES.md              Registro completo de autoría, URLs, licencias CC0 1.0 y recortes
README.md                     Esta guía
```

---

## Cómo funciona la animación

- Impulsada por **GSAP 3 + ScrollTrigger + MotionPathPlugin** con `scrub: true`: la posición exacta del scroll controla 1:1 el estado de la escena (totalmente reversible al subir y fiel al recargar en mitad de la página).
- **Scroll nativo intacto** (rueda, teclado y pantalla táctil) y sin barras de progreso superpuestas.
- **Identidad de estudio sincronizada:** el fondo de estudio (horizonte de mesa, halos cálidos, sello circular y marca de agua editorial con paralaje sutil) toma automáticamente el nombre y el monograma desde `business.config.js`.
- **Escritorio (`≥ 900 px`):** escenario continuo con `position: sticky` donde el vaso se mueve por todo el encuadre según cada acto y, una vez terminado en el centro, se desliza suave a la izquierda para presentar «Dónde encontrarnos» a la derecha sin cambiar de vaso ni provocar saltos.
- **Celular y tableta vertical (`< 900 px`):** vaso animado en la parte superior, texto debajo con recorrido más corto y cierre con el vaso servido encima del contacto.
- **Accesibilidad y respaldo:**
  - Respeta `prefers-reduced-motion: reduce` mediante `gsap.matchMedia()`, mostrando una presentación estática con el vaso completo y acceso directo a WhatsApp y sedes.
  - Si falla la carga de scripts o la animación, queda visible la imagen estática de respaldo `assets/vaso-terminado.webp` y el bloque de contacto sigue disponible.

| Progreso | Qué ocurre en la escena | Relato del negocio |
| --- | --- | --- |
| 0–16 % | Las palabras iniciales se deslizan suavemente fuera de pantalla a la izquierda antes de que el vaso transparente baje inclinado a la esquina inferior izquierda | Fresas con crema · Emprendimiento artesanal |
| 16–40 % | El vaso permanece en la esquina inferior izquierda atrapando la curva de fresas frescas y Oreo mientras la ficha artesanal entra y sale suavemente por la derecha | Hecho a mano, cada día |
| 40–66 % | El vaso gira de lado cruzando de izquierda a derecha mientras un chorro líquido de crema cae con física real formando una sola capa unificada; ya llena la crema, pasa «100 % artesanal» | Crema de la casa |
| 66–89 % | El vaso se centra y recibe la 2.ª capa y crema hasta el borde con «Plaza de Nariño»; el estudio se oscurece a negro con foco volumétrico 3D y partículas desde donde caen trozos y migas individuales de Oreo y media fresa | En tu plaza y en la ciudad |
| 89–100 % | Vuelve la luz marfil, primero el vaso terminado se desliza a la izquierda (PC) y luego aparece a la derecha la tarjeta editorial con WhatsApp, puntos de venta y horarios | ¿Dónde nos encuentras? |

---

## Regenerar recursos (opcional)

```bash
python tools/build_assets.py           # Capas del vaso real (Drinkware.jpg) y recortes de fresas CC0
python tools/refine_assets.py          # Ajuste fino de recortes de fresa
python tools/build_oreo_and_cream.py   # Trozos de Oreo CC0, migas y remate de crema al borde
python tools/build_hero_oreo.py        # Galleta Oreo protagonista redonda CC0 (oreo-hero.webp)
python tools/make_cream_texture.py     # Textura satinada sedosa de crema
node tools/export-fallback.mjs         # Regenera assets/vaso-terminado.webp desde el estado 100 %
```
