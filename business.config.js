/* ==========================================================================
   business.config.js  ·  ÚNICO ARCHIVO QUE NECESITAS EDITAR
   --------------------------------------------------------------------------
   Todo lo que se muestra del negocio (nombre, WhatsApp, puntos de venta,
   días, horarios, precios) sale de aquí. Guarda el archivo y recarga la página.
   Los valores marcados como PENDIENTE están vacíos a propósito: la página
   no inventa datos y los oculta mientras no los completes.
   ========================================================================== */
window.BUSINESS_CONFIG = {

  /* Nombre del negocio. PENDIENTE.
     Si queda vacío, el encabezado y el pie muestran «Fresas con crema». */
  nombre: "",

  /* WhatsApp -------------------------------------------------------------- */
  whatsapp: {
    /* true  = se muestra el botón «Pedir por WhatsApp».
       false = se oculta todo lo relacionado con WhatsApp. */
    activo: true,

    /* Número en formato internacional, solo dígitos, sin "+", espacios ni guiones.
       Ejemplo Colombia: "573001234567" · Ejemplo México: "5215512345678". */
    numero: "573026649227",

    /* Mensaje que llega prellenado en el chat. */
    mensaje: "Hola, quiero pedir fresas con crema. ¿Dónde están vendiendo hoy?"
  },

  /* Instagram ------------------------------------------------------------- */
  instagram: {
    /* true = se muestra el botón de Instagram en el bloque de contacto. */
    activo: true,

    /* Nombre visible o usuario de Instagram. */
    usuario: "@fresasesurlxnzb",

    /* Enlace completo al perfil de Instagram. */
    url: "https://www.instagram.com/fresasesurlxnzb?bqrl=MXhhcDdrNjZ2c3Q1aQ=="
  },

  /* Puntos de venta ---------------------------------------------------------
     Sirve para un local fijo o para un puesto que cambia de lugar según el día:
     agrega un bloque por cada lugar y día de venta. Se muestran en el orden
     en que los escribas. Si la lista está vacía (y WhatsApp está activo) la página
     muestra «Consulta el punto de venta de hoy por WhatsApp».

     Campos de cada punto (todos opcionales salvo "lugar"):
       lugar       Nombre del sitio. Ej.: "Parque Central"
       direccion   Barrio o dirección. Ej.: "Barrio El Prado, calle 10 # 5-20"
       dias        Días de venta. Ej.: "Martes y jueves" · "Lunes a sábado"
       horario     Horario. Ej.: "3:00 pm – 8:00 pm"
       comoLlegar  Enlace de «Cómo llegar» (Google Maps, Waze, etc.)
       nota        Texto corto extra. Ej.: "Frente a la fuente"

     Ejemplo (quita las barras // para activarlo):

       { lugar: "Parque Central", direccion: "Barrio El Prado", dias: "Martes y jueves",
         horario: "3:00 pm – 8:00 pm", comoLlegar: "https://maps.google.com/?q=Parque+Central" },
  ------------------------------------------------------------------------- */
  puntosDeVenta: [
    // PENDIENTE: agrega aquí tus puntos de venta reales.
  ],

  /* Precios. PENDIENTE. Si la lista está vacía no se muestra ningún precio.
     Ejemplo:  { producto: "Vaso mediano", precio: "$0.000" }  */
  precios: [
    // { producto: "", precio: "" }
  ],

  /* Teléfono de contacto opcional (texto tal como quieres mostrarlo). */
  telefono: "+57 302 664 9227",

  /* Textos de respaldo y datos destacados en la crema (puedes cambiarlos) */
  textos: {
    sinPuntosConWhatsapp: "Consulta el punto de venta de hoy por WhatsApp",
    sinPuntosSinWhatsapp: "Muy pronto publicaremos nuestros puntos de venta.",
    /* Frases cortas (máx. ~16 caracteres) que pasan sobre las dos capas de crema */
    cintaCrema1: "100 % artesanal",
    cintaCrema2: "Plaza de Nariño"
  }
};
