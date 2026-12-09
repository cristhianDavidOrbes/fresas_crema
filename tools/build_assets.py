"""
Genera todos los recursos web optimizados (WebP con transparencia) en assets/:
  1. Capas reales del vaso transparente a partir de File:Drinkware.jpg (CC0 1.0)
  2. 8 recortes fotográficos reales de fresas a partir de fuentes CC0 1.0 de Wikimedia Commons
  3. Capas originales de crema espesa y remolino 3D con iluminación de estudio (suave/marfil)
También guarda _research/assets_check.jpg para inspección visual.
"""
import os, json, math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

os.makedirs('assets', exist_ok=True)
os.makedirs('_research', exist_ok=True)

# ============================================================================
# 1. VASO REAL (File:Drinkware.jpg, CC0 1.0) -> capas trasera y delantera
#    Lienzo maestro: 1200 x 1680 (SVG viewBox 0 0 600 840 -> escala 2x)
# ============================================================================
def build_glass():
    src = cv2.imread('assets/src/drinkware-glass.jpg')
    H, W = src.shape[:2]  # 2798 x 1920
    gray = cv2.cvtColor(src, cv2.COLOR_BGR2GRAY).astype(np.float32)

    # Medición precisa del vaso en Drinkware.jpg:
    # Rim: y_side = 392, left=348, right=1574 (cx=961, rx=613)
    # Taper lineal desde y=400 hasta y=2120:
    #   at y=420: left=356, right=1568 -> rx=606
    #   at y=2080: left=496, right=1440 -> rx=472
    # Base externa termina en y=2322 (elipse curva inferior).
    cx_src = 964.0
    scale = 0.56
    CW, CH = 1200, 1680
    tx = CW / 2.0 - cx_src * scale       # desplaza centro del vaso a x=600
    ty = 380.0 - 392.0 * scale           # borde lateral del vaso en y=380 (SVG y=190)

    M = np.array([[scale, 0, tx], [0, scale, ty]], dtype=np.float32)
    warped = cv2.warpAffine(gray, M, (CW, CH), flags=cv2.INTER_AREA, borderValue=255.0)

    # Coordenadas transformadas en lienzo 1200x1680:
    cx = 600.0
    rim_y = 380.0
    rim_rx = 613.0 * scale        # ~343.3
    rim_ry = 24.0 * scale         # ~13.4 (perspectiva real de Drinkware.jpg)
    # Bordes exteriores lineales (en 1200x1680)
    y_bot_wall = 2120.0 * scale + ty   # ~1347.7
    base_y = 2318.0 * scale + ty       # ~1458.6
    floor_y = 2075.0 * scale + ty      # ~1322.5

    # Funciones de semiancho exterior e interior en el lienzo 1200x1680
    # Medido directamente en Drinkware.jpg:
    # y=420 -> rx_out=608, wall=26; y=2080 -> rx_out=472, wall=36
    y_a, rx_a = 420.0 * scale + ty, 608.0 * scale
    y_b, rx_b = 2080.0 * scale + ty, 472.0 * scale
    slope = (rx_a - rx_b) / (y_b - y_a)

    def rx_out(y):
        return rx_a - slope * (y - y_a)

    def rx_in(y):
        # Grosor óptico del cristal: 15px arriba, 22px abajo (en 1200px)
        t = np.clip((y - rim_y) / (floor_y - rim_y), 0.0, 1.0)
        wall = 16.0 + 10.0 * t
        return rx_out(y) - wall

    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
    dx = xx - cx

    # Máscara limpia de la silueta exterior del vaso (recorta reflejo del espejo debajo de base_y)
    # Parte superior: arriba del borde trasero (elipse centrada en rim_y, ry=24)
    # Parte inferior: curva suave de la base real del vaso
    r_out_y = rx_out(yy)
    # En la zona redondeada inferior (y > y_bot_wall), la curva de la base cierra suavemente hacia base_y
    base_rx = rx_out(y_bot_wall)
    base_ry = base_y - y_bot_wall + 6.0  # ~116px
    # Distancia normalizada a la silueta exterior
    # Para y <= y_bot_wall: |dx| <= r_out_y + 12
    # Para y > y_bot_wall: superelipse que sigue el fondo redondeado real de Drinkware.jpg
    u_x = np.abs(dx) / np.maximum(base_rx, 1.0)
    u_y = np.maximum(0.0, (yy - y_bot_wall) / np.maximum(base_ry, 1.0))
    # Superelipse p=3.2 se ajusta exactamente a las esquinas redondeadas del vaso
    base_sdf = (u_x ** 3.1 + u_y ** 3.1) ** (1.0 / 3.1)
    in_top = yy >= (rim_y - 36.0)
    in_sides = np.abs(dx) <= (r_out_y + 10.0)
    in_bottom = np.where(yy <= y_bot_wall, 1.0, np.clip((1.015 - base_sdf) / 0.025, 0.0, 1.0))
    # Elimina cualquier reflejo del espejo debajo de la base real:
    # En Drinkware.jpg, la curva inferior real llega hasta y = base_y en el centro y sube un poco en bordes
    cut_curve = base_y - 24.0 * np.clip((dx / (base_rx * 0.92)) ** 2, 0.0, 1.4)
    # En realidad la elipse de la base baja en el centro:
    # A x=0 -> base_y + 6; a |x|=base_rx*0.86 -> base_y - 32
    below_cut = np.clip((cut_curve + 10.0 - yy) / 14.0, 0.0, 1.0)
    glass_mask = in_top.astype(np.float32) * in_sides.astype(np.float32) * in_bottom * below_cut
    glass_mask = cv2.GaussianBlur(glass_mask, (5, 5), 1.0)

    # Extrae la absorción/refracción óptica del vaso real (fondo blanco puro = 255 -> alfa 0)
    # Compensamos el blanco ligeramente cálido del fondo de la foto (~251)
    darkness = np.clip((251.0 - warped) / 251.0, 0.0, 1.0) * glass_mask
    # Suaviza ruido de compresión JPEG en zonas casi blancas
    darkness = np.where(darkness < 0.018, 0.0, (darkness - 0.018) / (1.0 - 0.018))

    # --- CAPA TRASERA (vaso-atras.webp) ---
    # 1) Mitad trasera del borde superior (arriba de la línea frontal del labio)
    lip_front_y = rim_y + rim_ry * np.sqrt(np.maximum(0.0, 1.0 - np.clip(dx / (rim_rx + 4.0), -1.0, 1.0) ** 2))
    lip_back_y = rim_y - rim_ry * np.sqrt(np.maximum(0.0, 1.0 - np.clip(dx / (rim_rx + 4.0), -1.0, 1.0) ** 2))
    is_back_lip = np.clip((lip_front_y - 4.0 - yy) / 8.0, 0.0, 1.0) * np.clip((yy - (lip_back_y - 14.0)) / 8.0, 0.0, 1.0)

    # 2) Fondo interior suave y profundidad sutil de la pared trasera
    r_in_y = rx_in(yy)
    inside_cavity = (np.abs(dx) <= r_in_y).astype(np.float32) * (yy >= rim_y).astype(np.float32) * (yy <= floor_y + 28.0).astype(np.float32)
    inside_cavity = cv2.GaussianBlur(inside_cavity, (9, 9), 2.0)

    back_rgba = np.zeros((CH, CW, 4), dtype=np.float32)
    # Tinte suave de profundidad en la pared trasera (marfil ligeramente más cálido/luminoso en el borde izquierdo)
    t_x = dx / np.maximum(r_in_y, 1.0)
    back_tint_a = inside_cavity * (0.045 + 0.06 * np.clip(np.abs(t_x) ** 2.5, 0.0, 1.0))
    # Borde trasero real de la foto
    back_lip_a = darkness * is_back_lip * 0.92
    # Sutil curva trasera del fondo interior del vaso
    floor_rx = rx_in(floor_y)
    floor_ry = floor_rx * 0.135
    d_floor_back = np.abs(((dx / floor_rx) ** 2 + ((yy - floor_y) / floor_ry) ** 2) - 1.0)
    back_floor_arc = np.exp(-(d_floor_back / 0.14) ** 2) * (yy <= floor_y + 4.0) * 0.24 * glass_mask

    # Composición en color marrón-cristal cálido (#4e382a) y reflejo blanco suave
    a_dark_back = np.clip(back_lip_a + back_floor_arc + back_tint_a * 0.5, 0.0, 1.0)
    # Añade suave reflejo blanco vertical en la pared trasera izquierda
    back_hi = np.exp(-((t_x + 0.72) / 0.14) ** 2) * inside_cavity * np.clip((floor_y - yy) / 140.0, 0.0, 1.0) * 0.22

    # Mezcla oscuro + luz en premultiplicado -> RGBA
    rgb_dark = np.array([62.0, 42.0, 30.0])  # cristal ahumado cálido (combina con marfil y marrón)
    rgb_hi = np.array([255.0, 253.0, 248.0])
    out_a = 1.0 - (1.0 - a_dark_back) * (1.0 - back_hi)
    out_rgb = np.where(out_a[..., None] > 1e-4,
                       (rgb_dark * a_dark_back[..., None] * (1.0 - back_hi[..., None]) + rgb_hi * back_hi[..., None]) / np.maximum(out_a[..., None], 1e-4),
                       0.0)
    back_img = np.zeros((CH, CW, 4), dtype=np.uint8)
    back_img[..., :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    back_img[..., 3] = np.clip(out_a * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(back_img, 'RGBA').save('assets/vaso-atras.webp', quality=90, method=6)

    # --- CAPA DELANTERA (vaso-frente.webp) ---
    # Conserva TODA la fotografía real del vaso (paredes laterales con grosor, borde delantero,
    # base gruesa refractiva), pero mantiene el centro del vaso cristalino para que las fresas
    # y la crema brillen sin velo gris, y suma reflejos especulares de estudio realistas!
    not_back_lip = 1.0 - is_back_lip * 0.95
    # En la cavidad interior (lejos de paredes y lejos de la base gruesa), atenuamos suavemente la sombra de fondo
    # para que el centro sea 100% cristalino mientras los bordes (|t_x| > 0.78) y la base (y > floor_y - 30) conservan el 100% del cristal real!
    edge_weight = np.clip((np.abs(t_x) - 0.70) / 0.22, 0.0, 1.0)
    base_weight = np.clip((yy - (floor_y - 45.0)) / 75.0, 0.0, 1.0)
    lip_weight = np.clip((rim_y + 42.0 - yy) / 28.0, 0.0, 1.0)
    keep_photo = np.maximum.reduce([edge_weight, base_weight, lip_weight, np.full_like(edge_weight, 0.18)])

    # Potencia levemente los contrastes reales del cristal en bordes y base para que luzca nítido sobre marfil
    front_dark_a = np.clip((darkness ** 0.92) * 0.92 * keep_photo * not_back_lip, 0.0, 0.92)

    # Reflejos especulares de caja de luz de estudio (blancos puros con borde nítido sobre el cristal)
    y_body = np.clip((yy - (rim_y + 26.0)) / 40.0, 0.0, 1.0) * np.clip((floor_y + 15.0 - yy) / 70.0, 0.0, 1.0)
    # Franja principal izquierda (softbox de estudio)
    spec_l1 = np.exp(-((t_x + 0.76) / 0.065) ** 4) * y_body * 0.56
    # Filo especular fino junto al borde izquierdo
    spec_l2 = np.exp(-((t_x + 0.92) / 0.022) ** 2) * y_body * 0.42
    # Reflejo fino secundario interior izquierdo
    spec_l3 = np.exp(-((t_x + 0.59) / 0.024) ** 2) * y_body * 0.22
    # Reflejo suave derecho (luz de contra de estudio)
    spec_r1 = np.exp(-((t_x - 0.80) / 0.055) ** 4) * y_body * 0.36
    spec_r2 = np.exp(-((t_x - 0.93) / 0.020) ** 2) * y_body * 0.30
    # Brillo del labio delantero
    d_lip_f = np.abs(yy - lip_front_y)
    spec_lip = np.exp(-(d_lip_f / 2.6) ** 2) * (np.abs(dx) <= rim_rx) * (0.28 + 0.45 * np.exp(-((t_x + 0.35) / 0.55) ** 2))
    # Brillo curvo en la base gruesa del cristal
    base_hi_y = floor_y + 72.0 + 18.0 * (1.0 - np.clip(t_x ** 2, 0.0, 1.0))
    spec_base = np.exp(-((yy - base_hi_y) / 6.5) ** 2) * np.exp(-((t_x + 0.12) / 0.62) ** 4) * 0.58 * glass_mask

    front_hi_a = np.clip(spec_l1 + spec_l2 + spec_l3 + spec_r1 + spec_r2 + spec_lip + spec_base, 0.0, 0.85)

    # Mezcla cristal oscuro (detrás) + reflejos blancos (delante)
    out_a = 1.0 - (1.0 - front_dark_a) * (1.0 - front_hi_a)
    # Tinte del cristal: marrón-grafito cálido muy elegante (más neutro y profundo en el fondo grueso)
    rgb_glass = np.array([48.0, 34.0, 26.0])
    out_rgb = np.where(out_a[..., None] > 1e-4,
                       (rgb_glass * front_dark_a[..., None] * (1.0 - front_hi_a[..., None]) + rgb_hi * front_hi_a[..., None]) / np.maximum(out_a[..., None], 1e-4),
                       0.0)
    front_img = np.zeros((CH, CW, 4), dtype=np.uint8)
    front_img[..., :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    front_img[..., 3] = np.clip(out_a * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(front_img, 'RGBA').save('assets/vaso-frente.webp', quality=92, method=6)

    geom = {
        'viewBox': '0 0 600 840',
        'cx': 300.0,
        'rimY': round(rim_y / 2.0, 2),
        'rimRx': round(rim_rx / 2.0, 2),
        'rimRy': round(rim_ry / 2.0, 2),
        'floorY': round(floor_y / 2.0, 2),
        'baseY': round(base_y / 2.0, 2),
        'inRxRim': round(float(rx_in(rim_y)) / 2.0, 2),
        'inRxFloor': round(float(rx_in(floor_y)) / 2.0, 2),
        'outRxRim': round(float(rx_out(rim_y)) / 2.0, 2),
        'outRxFloor': round(float(rx_out(floor_y)) / 2.0, 2),
    }
    with open('_research/glass_geom.json', 'w') as f:
        json.dump(geom, f, indent=2)
    print('GLASS OK:', geom)
    return geom


# ============================================================================
# 2. RECORTES FOTOGRÁFICOS DE FRESAS CC0 1.0 (limpios, sin halos, gradación cálida)
# ============================================================================
def grade_strawberry(rgba):
    """Unifica luz cálida de estudio y saturación viva en todas las fresas."""
    arr = rgba.astype(np.float32)
    rgb = arr[..., :3] / 255.0
    # Pequeño contraste en S + calidez sutil + frescura en rojos
    rgb = np.clip((rgb - 0.5) * 1.08 + 0.51, 0.0, 1.0)
    rgb[..., 0] = np.clip(rgb[..., 0] * 1.04, 0.0, 1.0)
    rgb[..., 2] = np.clip(rgb[..., 2] * 0.96, 0.0, 1.0)
    arr[..., :3] = rgb * 255.0
    return arr.astype(np.uint8)

def clean_cutout(bgr, mask, max_dim=440, erode_px=2, feather=1.2):
    """Limpia máscara, quita halos de fondo, recorta con margen y redimensiona."""
    # Componente conexo mayor
    n, lab, stats, _ = cv2.connectedComponentsWithStats((mask > 127).astype(np.uint8))
    if n > 1:
        big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
        m = np.where(lab == big, 255, 0).astype(np.uint8)
    else:
        m = (mask > 127).astype(np.uint8) * 255
    # Rellenar huecos internos
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m2 = np.zeros_like(m)
    cv2.drawContours(m2, cnts, -1, 255, -1)
    # Suavizar contornos y erosionar ligeramente para eliminar halo de fondo
    if erode_px > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (erode_px * 2 + 1, erode_px * 2 + 1))
        m2 = cv2.erode(m2, k, iterations=1)
    # Recortar al bounding box
    ys, xs = np.where(m2 > 0)
    pad = 8
    y0, y1 = max(0, ys.min() - pad), min(bgr.shape[0], ys.max() + pad)
    x0, x1 = max(0, xs.min() - pad), min(bgr.shape[1], xs.max() + pad)
    crop = bgr[y0:y1, x0:x1]
    cm = m2[y0:y1, x0:x1].astype(np.float32)
    if feather > 0:
        cm = cv2.GaussianBlur(cm, (0, 0), feather)
        cm = np.clip((cm - 25.0) / (230.0 - 25.0) * 255.0, 0, 255)
    rgba = cv2.cvtColor(crop, cv2.COLOR_BGR2RGBA)
    rgba[..., 3] = cm.astype(np.uint8)
    rgba = grade_strawberry(rgba)
    im = Image.fromarray(rgba, 'RGBA')
    im.thumbnail((max_dim, max_dim), Image.LANCZOS)
    return im

def grabcut_piece(img_path, rect_norm, extra_bg_fn=None, max_dim=420, erode_px=2, iters=7):
    im = cv2.imread(img_path)
    H, W = im.shape[:2]
    x0, y0, x1, y1 = [int(v) for v in (rect_norm[0]*W, rect_norm[1]*H, rect_norm[2]*W, rect_norm[3]*H)]
    pad = int(min(W, H) * 0.03)
    X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)
    crop = im[Y0:Y1, X0:X1].copy()
    mask = np.zeros(crop.shape[:2], np.uint8)
    bg = np.zeros((1, 65), np.float64)
    fg = np.zeros((1, 65), np.float64)
    rect = (x0 - X0, y0 - Y0, max(4, x1 - x0), max(4, y1 - y0))
    cv2.grabCut(crop, mask, rect, bg, fg, iters, cv2.GC_INIT_WITH_RECT)
    if extra_bg_fn is not None:
        sure_bg = extra_bg_fn(crop)
        mask[sure_bg] = cv2.GC_BGD
        cv2.grabCut(crop, mask, None, bg, fg, 4, cv2.GC_INIT_WITH_MASK)
    m = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return clean_cutout(crop, m, max_dim=max_dim, erode_px=erode_px)

def build_strawberries():
    pieces = {}

    # 1. Whole strawberry 1 (Paolo Neo — already transparent PNG, CC0)
    im1 = Image.open('assets/src/strawberry-paolo-neo.png').convert('RGBA')
    bbox = im1.getbbox()
    im1 = im1.crop(bbox)
    im1 = Image.fromarray(grade_strawberry(np.array(im1)), 'RGBA')
    im1.thumbnail((420, 420), Image.LANCZOS)
    im1.save('assets/fresa-entera-1.webp', quality=90, method=6)
    pieces['fresa-entera-1'] = im1

    # 2. Whole strawberry 2 (Anna Langova — already transparent PNG, CC0)
    im2 = Image.open('assets/src/strawberry-anna-langova.png').convert('RGBA')
    bbox = im2.getbbox()
    im2 = im2.crop(bbox)
    im2 = Image.fromarray(grade_strawberry(np.array(im2)), 'RGBA')
    im2.thumbnail((420, 420), Image.LANCZOS)
    im2.save('assets/fresa-entera-2.webp', quality=90, method=6)
    pieces['fresa-entera-2'] = im2

    # 3. Upright symmetrical cut strawberry half (5snake5 — Strawberry Half.jpg, CC0)
    # Coordenadas normalizadas sobre grid 900x600: x=430..760 -> 0.478..0.844, y=250..576 -> 0.417..0.960
    def bg_stone(crop):
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        # fondo es gris/piedra de baja saturación y tono no rojo
        sat = hsv[..., 1]
        hue = hsv[..., 0]
        is_red = (hue <= 16) | (hue >= 165)
        return (sat < 42) & (~is_red)
    im3 = grabcut_piece('assets/src/strawberry-half-5snake5.jpg', (0.475, 0.420, 0.845, 0.962), extra_bg_fn=bg_stone, max_dim=440, erode_px=2)
    im3.save('assets/fresa-mitad-1.webp', quality=90, method=6)
    pieces['fresa-mitad-1'] = im3

    # 4. Hero sliced strawberry half WITH green leaves (Brooke Lark — Cravings, CC0)
    # En grid 900x600: la rodaja superior izquierda en el bol de chocolate x=192..288, y=64..174
    def bg_choco(crop):
        b, g, r = cv2.split(crop)
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        # Chocolate es oscuro/marrón (V < 120 y baja relación R-G)
        val = hsv[..., 2]
        sat = hsv[..., 1]
        hue = hsv[..., 0]
        is_leaf = (hue >= 28) & (hue <= 85) & (sat > 35)
        is_berry = ((hue <= 22) | (hue >= 165)) & (val > 115)
        is_flesh = (r.astype(int) > 175) & (val > 165)
        return (~is_leaf) & (~is_berry) & (~is_flesh) & (val < 135)
    im4 = grabcut_piece('assets/src/cravings-brooke-lark.jpg', (0.214, 0.110, 0.318, 0.289), extra_bg_fn=bg_choco, max_dim=400, erode_px=1)
    im4.save('assets/fresa-rodaja-hoja.webp', quality=92, method=6)
    pieces['fresa-rodaja-hoja'] = im4

    # 5. Clean sliced strawberry half on white marble (Brooke Lark — Cravings, CC0)
    # En grid 900x600: x=148..248, y=322..422 -> (0.164, 0.537, 0.276, 0.703)
    def bg_white(crop):
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        return (hsv[..., 1] < 24) & (hsv[..., 2] > 215)
    im5 = grabcut_piece('assets/src/cravings-brooke-lark.jpg', (0.165, 0.540, 0.273, 0.698), extra_bg_fn=bg_white, max_dim=380, erode_px=2)
    im5.save('assets/fresa-rodaja-2.webp', quality=90, method=6)
    pieces['fresa-rodaja-2'] = im5

    # 6. Glossy cut strawberry chunk 1 (Alabama Extension — Fresh Cut Strawberries.jpg, CC0)
    # Trozo superior izquierdo del bol: en vista previa 1000x596 -> x=195..475, y=72..330
    def bg_bowl(crop):
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        b, g, r = cv2.split(crop)
        # El bol es blanco-azulado (b cerca de r y baja saturación)
        return (hsv[..., 1] < 38) & (b.astype(int) > 155) & ((r.astype(int) - b.astype(int)) < 25)
    im6 = grabcut_piece('assets/src/_fresh-cut-1600.jpg', (0.195, 0.120, 0.475, 0.555), extra_bg_fn=bg_bowl, max_dim=400, erode_px=3)
    im6.save('assets/fresa-trozo-1.webp', quality=90, method=6)
    pieces['fresa-trozo-1'] = im6

    # 7. Glossy cut strawberry chunk 2 (Alabama Extension — Fresh Cut Strawberries - 49813916857.jpg, CC0)
    # En grid 900x600: trozo central derecho x=470..710, y=98..372 -> (0.522, 0.163, 0.789, 0.620)
    im7 = grabcut_piece('assets/src/fresh-cut-strawberries-2.jpg', (0.518, 0.160, 0.780, 0.625), extra_bg_fn=bg_bowl, max_dim=400, erode_px=3)
    im7.save('assets/fresa-trozo-2.webp', quality=90, method=6)
    pieces['fresa-trozo-2'] = im7

    # 8. Glossy horizontal strawberry cut chunk 3 (Alabama Extension — Fresh Cut Strawberries - 49813916857.jpg, CC0)
    # En grid 900x600: trozo derecho x=648..894, y=205..440 -> (0.720, 0.342, 0.993, 0.733)
    im8 = grabcut_piece('assets/src/fresh-cut-strawberries-2.jpg', (0.718, 0.340, 0.990, 0.730), extra_bg_fn=bg_bowl, max_dim=400, erode_px=3)
    im8.save('assets/fresa-trozo-3.webp', quality=90, method=6)
    pieces['fresa-trozo-3'] = im8

    print('STRAWBERRIES OK:', {k: v.size for k, v in pieces.items()})
    return pieces


# ============================================================================
# 3. CREMA 3D DE ESTUDIO (capas originales, iluminación PBR cálida)
#    Renderiza:
#      - 4 pisos esculpidos del remolino de chantilly (crema-piso-0..3.webp)
#      - pico curvado superior (crema-pico.webp)
#      - textura suave láctea (crema-textura.webp)
# ============================================================================
def shade_cream_heightfield(z, mask, light_dir=(-0.48, -0.52, 0.71), rim_dir=(0.68, -0.25, 0.69), extra_ao=None):
    """Sombreado PBR cálido de crema montada (subsurface ivory + brillo especular softbox)."""
    gy, gx = np.gradient(z)
    nx, ny, nz = -gx, -gy, np.ones_like(z)
    norm = np.sqrt(nx*nx + ny*ny + nz*nz) + 1e-6
    nx, ny, nz = nx/norm, ny/norm, nz/norm

    lx, ly, lz = light_dir
    ndotl = nx*lx + ny*ly + nz*lz
    # Wrap lighting (subsurface scattering característico de la crema de leche)
    wrap = np.clip((ndotl + 0.55) / 1.55, 0.0, 1.0)
    # Especular suave (Blinn-Phong con dos lóbulos: brillo húmedo + satinado)
    hx, hy, hz = lx, ly, lz + 1.0
    hn = math.sqrt(hx*hx + hy*hy + hz*hz)
    ndoth = np.clip((nx*hx + ny*hy + nz*hz) / hn, 0.0, 1.0)
    spec_broad = (ndoth ** 10.0) * 0.22
    spec_tight = (ndoth ** 42.0) * 0.36

    # Luz de contra (rim light) cálida en el flanco derecho
    rx, ry, rz = rim_dir
    rim = np.clip(nx*rx + ny*ry + nz*rz, 0.0, 1.0) * ((1.0 - np.clip(nz, 0.0, 1.0)) ** 1.2) * 0.24

    ao = 1.0 if extra_ao is None else extra_ao

    # Paleta marfil cremosa (nunca gris frío: sombras en caramelo-crema cálido)
    col_shadow = np.array([224.0, 198.0, 162.0])
    col_mid    = np.array([249.0, 236.0, 212.0])
    col_light  = np.array([255.0, 251.0, 243.0])

    t = np.clip(wrap * ao, 0.0, 1.0)
    rgb = np.where(t[..., None] < 0.5,
                   col_shadow + (col_mid - col_shadow) * (t[..., None] * 2.0),
                   col_mid + (col_light - col_mid) * ((t[..., None] - 0.5) * 2.0))
    rgb += (spec_broad + spec_tight + rim)[..., None] * np.array([255.0, 253.0, 248.0]) * 0.48
    # Micrograno sutil de crema real
    rng = np.random.default_rng(42)
    grain = cv2.GaussianBlur(rng.standard_normal(z.shape).astype(np.float32), (3, 3), 0.7) * 1.4
    rgb = np.clip(rgb + grain[..., None], 0.0, 255.0)

    rgba = np.zeros((z.shape[0], z.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = rgb.astype(np.uint8)
    rgba[..., 3] = np.clip(mask * 255.0, 0, 255).astype(np.uint8)
    return rgba

def build_cream_swirl():
    # 4 pisos de remolino con surcos suaves de boquilla pastelera (star-piped)
    specs = [
        (0, 560, 210, 0.00),
        (1, 460, 185, 0.55),
        (2, 370, 165, 1.10),
        (3, 285, 145, 1.75),
    ]
    swirls = []
    for idx, W, H, phase in specs:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        u = (xx - W / 2.0) / (W * 0.44)
        v = (yy - H * 0.53) / (H * 0.38)
        # Curvatura orgánica de rosca inclinada levemente (como crema recién servida)
        v_bend = v - 0.14 * (u ** 2) + 0.06 * u
        # Pliegues de boquilla pastelera (estrías diagonales sutiles)
        flutes = 0.075 * np.sin(u * 13.5 + v_bend * 3.8 + phase) * np.exp(-0.4 * u * u)
        r2 = (u ** 2) / 1.02 + ((v_bend - flutes * 0.45) ** 2) / 0.88
        # Contorno orgánico ligeramente ondulado en los extremos
        r_mod = r2 - 0.045 * np.cos(u * 9.0 + phase)
        inside = np.clip((1.0 - r_mod) / 0.06, 0.0, 1.0)
        z_base = np.sqrt(np.maximum(0.0, 1.0 - np.clip(r_mod, 0.0, 1.0)))
        # Surcos en relieve sobre el volumen 3D
        ridge = 0.11 * np.sin(u * 13.5 + v_bend * 4.2 + phase) * (z_base ** 0.7)
        # Escala de altura en píxeles para derivadas realistas
        z = (z_base * 48.0 + ridge * 26.0) * inside
        # Oclusión ambiental suave en la base inferior de cada piso
        ao = 1.0 - 0.28 * np.clip((v_bend - 0.25) / 0.75, 0.0, 1.0)
        mask = cv2.GaussianBlur(inside, (5, 5), 1.0)
        rgba = shade_cream_heightfield(z, mask, extra_ao=ao)
        im = Image.fromarray(rgba, 'RGBA')
        im.save(f'assets/crema-piso-{idx}.webp', quality=92, method=6)
        swirls.append(im)

    # Pico curvado superior (crema-pico.webp)
    W, H = 220, 240
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    t = np.clip((yy - 24.0) / (H - 58.0), 0.0, 1.0)  # 0=punta, 1=base
    # Eje curvo hacia la derecha en la puntita (efecto real al levantar la manga)
    cx_t = W * 0.48 + 34.0 * ((1.0 - t) ** 2.4) - 8.0 * np.sin(t * math.pi)
    hw_t = 12.0 + 78.0 * (t ** 0.72) * (1.0 - 0.18 * (t ** 3))
    du = (xx - cx_t) / np.maximum(hw_t, 1.0)
    # Corte redondeado en la base
    v_bot = np.clip((yy - (H - 42.0)) / 24.0, 0.0, 1.0)
    r2 = du * du + v_bot * v_bot
    in_y = np.clip((yy - 20.0) / 10.0, 0.0, 1.0)
    inside = np.clip((1.0 - r2) / 0.08, 0.0, 1.0) * in_y
    z_base = np.sqrt(np.maximum(0.0, 1.0 - np.clip(r2, 0.0, 1.0)))
    flute = 0.09 * np.sin(du * 8.0 - t * 6.0) * z_base
    z = (z_base * 44.0 + flute * 16.0) * inside
    ao = 1.0 - 0.22 * v_bot
    mask = cv2.GaussianBlur(inside, (5, 5), 1.0)
    rgba = shade_cream_heightfield(z, mask, extra_ao=ao)
    tip_im = Image.fromarray(rgba, 'RGBA')
    tip_im.save('assets/crema-pico.webp', quality=92, method=6)
    swirls.append(tip_im)
    print('CREAM SWIRL OK:', [s.size for s in swirls])
    return swirls


geom = build_glass()
pieces = build_strawberries()
swirls = build_cream_swirl()

# ============================================================================
# Hoja de verificación visual sobre fondo marfil (#f9f2e4)
# ============================================================================
sheet = Image.new('RGB', (1600, 1100), (249, 242, 228))
draw = ImageDraw.Draw(sheet)

# Vaso compuesto (atrás + frente) a la izquierda
g_back = Image.open('assets/vaso-atras.webp').convert('RGBA').resize((500, 700), Image.LANCZOS)
g_front = Image.open('assets/vaso-frente.webp').convert('RGBA').resize((500, 700), Image.LANCZOS)
comp = Image.new('RGBA', (500, 700), (249, 242, 228, 255))
comp.alpha_composite(g_back)
comp.alpha_composite(g_front)
sheet.paste(comp.convert('RGB'), (20, 40))
draw.text((24, 14), 'Vaso real (Drinkware.jpg CC0) compuesto sobre marfil', fill=(51, 30, 19))

# 8 fresas reales CC0 (4x2)
for i, (name, im) in enumerate(pieces.items()):
    t = im.copy(); t.thumbnail((220, 220), Image.LANCZOS)
    x = 550 + (i % 4) * 255
    y = 40 + (i // 4) * 265
    bg = Image.new('RGBA', (240, 240), (249, 242, 228, 255))
    bg.alpha_composite(t, ((240 - t.width)//2, (240 - t.height)//2))
    sheet.paste(bg.convert('RGB'), (x, y))
    draw.rectangle([x, y, x+240, y+240], outline=(210, 195, 175))
    draw.text((x+6, y+220), name, fill=(51, 30, 19))

# Remolino de crema 3D montado abajo a la derecha
sw = Image.new('RGBA', (620, 460), (249, 242, 228, 255))
offsets = [(30, 270), (80, 200), (125, 140), (168, 88), (200, 10)]
for im, (ox, oy) in zip(swirls, offsets):
    sw.alpha_composite(im, (ox, oy))
sheet.paste(sw.convert('RGB'), (600, 600))
draw.text((600, 578), 'Crema 3D esculpida (original)', fill=(51, 30, 19))

sheet.save('_research/assets_check.jpg', quality=90)
print('SAVED _research/assets_check.jpg')
