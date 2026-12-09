"""Refina recortes de trozos de fresa (sin perder carne blanca), armoniza color y esculpe crema realista."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw

def grade_strawberry(rgba, shift_coral_to_ruby=False):
    arr = rgba.astype(np.float32)
    rgb = arr[..., :3] / 255.0
    if shift_coral_to_ruby:
        # Convierte rojos ligeramente anaranjados (preset cálido) a rojo fresa maduro (preserva hojas verdes)
        hsv = cv2.cvtColor(arr[..., :3].astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
        h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        # Solo afecta tonos rojo-naranja (h < 22 o h > 165), no toca el verde de las hojas (28..90)
        is_red = (h < 22) | (h > 165)
        # Empuja el matiz ligeramente hacia rojo carmesí y sube saturación en rojos
        h2 = np.where(h < 22, np.maximum(0.0, h * 0.42), h)
        s2 = np.where(is_red, np.clip(s * 1.18, 0, 255), np.clip(s * 1.12, 0, 255))
        v2 = np.where(is_red, np.clip(v * 0.96, 0, 255), v)
        hsv2 = np.stack([h2, s2, v2], axis=-1).astype(np.uint8)
        rgb = cv2.cvtColor(hsv2, cv2.COLOR_HSV2RGB).astype(np.float32) / 255.0
    rgb = np.clip((rgb - 0.5) * 1.08 + 0.505, 0.0, 1.0)
    rgb[..., 0] = np.clip(rgb[..., 0] * 1.03, 0.0, 1.0)
    rgb[..., 2] = np.clip(rgb[..., 2] * 0.97, 0.0, 1.0)
    arr[..., :3] = rgb * 255.0
    return arr.astype(np.uint8)

def clean_and_save(bgr, mask, out_path, max_dim=400, erode_px=2, feather=1.1, shift_ruby=False):
    n, lab, stats, _ = cv2.connectedComponentsWithStats((mask > 127).astype(np.uint8))
    if n > 1:
        big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
        m = np.where(lab == big, 255, 0).astype(np.uint8)
    else:
        m = (mask > 127).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m2 = np.zeros_like(m)
    cv2.drawContours(m2, cnts, -1, 255, -1)
    if erode_px > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (erode_px*2+1, erode_px*2+1))
        m2 = cv2.erode(m2, k, iterations=1)
    ys, xs = np.where(m2 > 0)
    pad = 8
    y0, y1 = max(0, ys.min()-pad), min(bgr.shape[0], ys.max()+pad)
    x0, x1 = max(0, xs.min()-pad), min(bgr.shape[1], xs.max()+pad)
    crop = bgr[y0:y1, x0:x1]
    cm = m2[y0:y1, x0:x1].astype(np.float32)
    cm = cv2.GaussianBlur(cm, (0, 0), feather)
    cm = np.clip((cm - 22.0) / (232.0 - 22.0) * 255.0, 0, 255)
    rgba = cv2.cvtColor(crop, cv2.COLOR_BGR2RGBA)
    rgba[..., 3] = cm.astype(np.uint8)
    rgba = grade_strawberry(rgba, shift_coral_to_ruby=shift_ruby)
    im = Image.fromarray(rgba, 'RGBA')
    im.thumbnail((max_dim, max_dim), Image.LANCZOS)
    im.save(out_path, quality=92, method=6)
    return im

def poly_grabcut(img_path, poly_norm, out_path, max_dim=400, shift_ruby=False, erode_px=2):
    """Recorte limpio guiado por polígono aproximado + GrabCut solo en la franja del borde (sin comer carne blanca)."""
    im = cv2.imread(img_path)
    H, W = im.shape[:2]
    pts = np.array([[int(x*W), int(y*H)] for x, y in poly_norm], dtype=np.int32)
    x0, y0 = np.maximum(0, pts.min(axis=0) - 24)
    x1, y1 = np.minimum([W, H], pts.max(axis=0) + 24)
    crop = im[y0:y1, x0:x1].copy()
    pts_c = pts - np.array([x0, y0])
    # Polígono inicial
    pmask = np.zeros(crop.shape[:2], np.uint8)
    cv2.fillPoly(pmask, [pts_c], 255)
    # Interior seguro (erosionado) = FGD; banda alrededor del borde = PR_FGD/PR_BGD; lejos = BGD
    k_in = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29))
    k_out = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27))
    sure_fg = cv2.erode(pmask, k_in, iterations=1)
    dil = cv2.dilate(pmask, k_out, iterations=1)
    gc = np.full(crop.shape[:2], cv2.GC_BGD, np.uint8)
    gc[dil > 0] = cv2.GC_PR_BGD
    gc[pmask > 0] = cv2.GC_PR_FGD
    gc[sure_fg > 0] = cv2.GC_FGD
    bg = np.zeros((1, 65), np.float64)
    fg = np.zeros((1, 65), np.float64)
    cv2.grabCut(crop, gc, None, bg, fg, 5, cv2.GC_INIT_WITH_MASK)
    m = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return clean_and_save(crop, m, out_path, max_dim=max_dim, erode_px=erode_px, shift_ruby=shift_ruby)

# 1. Re-extraer fresa-rodaja-hoja (Cravings, Brooke Lark, CC0) conservando el cáliz verde completo + tono rubí
p_hoja = poly_grabcut(
    'assets/src/cravings-brooke-lark.jpg',
    # Polígono alrededor de la rodaja con hoja en el bol superior izquierdo (grid 900x600: x=196..283, y=67..174)
    [(0.220,0.120),(0.242,0.112),(0.268,0.116),(0.296,0.120),(0.312,0.155),(0.308,0.205),
     (0.289,0.256),(0.267,0.289),(0.244,0.266),(0.222,0.222),(0.214,0.165)],
    'assets/fresa-rodaja-hoja.webp', max_dim=400, shift_ruby=True, erode_px=1
)

# 2. Re-extraer fresa-rodaja-2 (Cravings, Brooke Lark, CC0) en tono rubí armonizado
p_rod2 = poly_grabcut(
    'assets/src/cravings-brooke-lark.jpg',
    # Rodaja izquierda sobre mármol blanco (grid 900x600: x=150..244, y=325..418)
    [(0.186,0.545),(0.222,0.548),(0.256,0.578),(0.268,0.618),(0.255,0.665),
     (0.225,0.694),(0.182,0.692),(0.167,0.658),(0.172,0.595)],
    'assets/fresa-rodaja-2.webp', max_dim=380, shift_ruby=True, erode_px=1
)

# 3. Trozo 1 (Fresh Cut Strawberries.jpg, Alabama Extension, CC0) — medio corte entero con cara blanca intacta!
# En vista previa 1000x596: x=198..472, y=74..332
p_tr1 = poly_grabcut(
    'assets/src/_fresh-cut-1600.jpg',
    [(0.200,0.388),(0.250,0.265),(0.335,0.155),(0.385,0.126),(0.432,0.162),
     (0.471,0.275),(0.456,0.352),(0.390,0.465),(0.310,0.545),(0.245,0.488)],
    'assets/fresa-trozo-1.webp', max_dim=400, erode_px=2
)

# 4. Trozo 2 (Fresh Cut Strawberries - 49813916857.jpg, Alabama Extension, CC0) — cuña central carnosa intacta!
# En grid 900x600: x=470..692, y=102..374
p_tr2 = poly_grabcut(
    'assets/src/fresh-cut-strawberries-2.jpg',
    [(0.526,0.235),(0.556,0.168),(0.605,0.182),(0.665,0.245),(0.745,0.345),
     (0.715,0.450),(0.640,0.555),(0.580,0.612),(0.532,0.562),(0.520,0.385)],
    'assets/fresa-trozo-2.webp', max_dim=400, erode_px=2
)

# 5. Trozo 3 (Fresh Cut Strawberries - 49813916857.jpg, Alabama Extension, CC0) — mitad horizontal jugosa intacta!
# En grid 900x600: x=650..892, y=208..438
p_tr3 = poly_grabcut(
    'assets/src/fresh-cut-strawberries-2.jpg',
    [(0.722,0.405),(0.765,0.358),(0.862,0.354),(0.955,0.382),(0.990,0.445),
     (0.968,0.565),(0.915,0.688),(0.858,0.720),(0.790,0.655),(0.745,0.515)],
    'assets/fresa-trozo-3.webp', max_dim=400, erode_px=2
)

# 6. CREMA MONTADA 3D ARTESANAL (roseta suave de crema batida con pliegues orgánicos, sin escalones duros)
def shade_cream(z, mask, extra_ao=None):
    gy, gx = np.gradient(z)
    nx, ny, nz = -gx, -gy, np.ones_like(z)
    nrm = np.sqrt(nx*nx + ny*ny + nz*nz) + 1e-6
    nx, ny, nz = nx/nrm, ny/nrm, nz/nrm

    # Luz principal suave de estudio arriba-izquierda + relleno cálido
    lx, ly, lz = -0.44, -0.56, 0.70
    ndotl = nx*lx + ny*ly + nz*lz
    wrap = np.clip((ndotl + 0.62) / 1.62, 0.0, 1.0)
    # Especular satinado (crema fresca real)
    hx, hy, hz = lx, ly, lz + 1.0
    hn = math.sqrt(hx*hx + hy*hy + hz*hz)
    ndoth = np.clip((nx*hx + ny*hy + nz*hz) / hn, 0.0, 1.0)
    spec = (ndoth ** 12.0) * 0.16 + (ndoth ** 46.0) * 0.28
    # Rim light cálido derecho
    rx, ry, rz = 0.72, -0.22, 0.66
    rim = np.clip(nx*rx + ny*ry + nz*rz, 0.0, 1.0) * ((1.0 - np.clip(nz, 0.0, 1.0)) ** 1.3) * 0.22

    ao = 1.0 if extra_ao is None else extra_ao
    # Marfil rico y luminoso (cálido, nada gris)
    c_sh  = np.array([222.0, 198.0, 165.0])
    c_mid = np.array([250.0, 239.0, 219.0])
    c_hi  = np.array([255.0, 253.0, 247.0])
    t = np.clip(wrap * ao, 0.0, 1.0)
    rgb = np.where(t[..., None] < 0.48,
                   c_sh + (c_mid - c_sh) * (t[..., None] / 0.48),
                   c_mid + (c_hi - c_mid) * ((t[..., None] - 0.48) / 0.52))
    rgb += (spec + rim)[..., None] * np.array([255.0, 254.0, 250.0]) * 0.42
    rng = np.random.default_rng(11)
    grain = cv2.GaussianBlur(rng.standard_normal(z.shape).astype(np.float32), (3, 3), 0.7) * 1.1
    rgb = np.clip(rgb + grain[..., None], 0.0, 255.0)
    rgba = np.zeros((z.shape[0], z.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = rgb.astype(np.uint8)
    rgba[..., 3] = np.clip(mask * 255.0, 0, 255).astype(np.uint8)
    return rgba

def build_artisan_cream():
    """
    Esculpe 3 capas continuas y suaves de una corona de crema batida gourmet (más baja, esponjosa,
    con ondas orgánicas de cuchara/manga y sin cortes duros entre capas).
    """
    W, H = 640, 380
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # Función auxiliar para crear un lóbulo esponjoso de crema con pliegues espirales
    def puff_layer(cx, cy, rx, ry, twist_freq, phase, height_scale, tilt=0.0):
        u = (xx - cx) / rx
        v = (yy - cy) / ry
        v = v - 0.16 * (u * u) + tilt * u
        ang = np.arctan2(v, u)
        rad = np.sqrt(u*u + v*v)
        # Borde suavemente lobulado (como crema batida real)
        edge = 1.0 + 0.065 * np.sin(ang * twist_freq + phase) + 0.03 * np.cos(ang * (twist_freq - 2) - phase)
        nr = rad / edge
        inside = np.clip((1.0 - nr) / 0.09, 0.0, 1.0)
        dom = np.sqrt(np.maximum(0.0, 1.0 - np.clip(nr, 0.0, 1.0) ** 1.85))
        # Pliegues espirales suaves (sin aspecto rígido)
        swirl = np.sin(u * 6.5 + v * 4.5 + phase) * 0.10 + np.cos(u * 10.5 - v * 3.0 + phase * 1.4) * 0.055
        z = (dom * height_scale + swirl * height_scale * 0.52 * (dom ** 0.8)) * inside
        # Oclusión suave en el borde inferior
        ao = 1.0 - 0.24 * np.clip((v - 0.15) / 0.85, 0.0, 1.0) - 0.06 * np.clip(-swirl * 5.0, 0.0, 1.0)
        return z, inside, ao

    # Capa 0: base esponjosa ancha que descansa sobre la 2.ª capa de fresas
    z0, m0, ao0 = puff_layer(W*0.50, H*0.72, 245, 92, 6, 0.3, 44.0, tilt=0.04)
    # Capa 1: vuelta media cremosa desplazada levemente para look natural
    z1, m1, ao1 = puff_layer(W*0.49, H*0.52, 185, 78, 5, 1.4, 42.0, tilt=-0.05)
    # Capa 2: remate superior con pico suave curvado (unido orgánicamente a la vuelta superior!)
    z2a, m2a, ao2a = puff_layer(W*0.51, H*0.35, 122, 62, 4, 2.5, 38.0, tilt=0.06)
    # Pico suave integrado en la capa 2 (sin costura!)
    t = np.clip((yy - 36.0) / (H * 0.35 - 36.0), 0.0, 1.0)
    cx_p = W * 0.49 - 26.0 * ((1.0 - t) ** 2.2) + 8.0 * np.sin(t * math.pi)
    hw_p = 10.0 + 78.0 * (t ** 0.78)
    du = (xx - cx_p) / np.maximum(hw_p, 1.0)
    in_p = np.clip((1.0 - du*du) / 0.12, 0.0, 1.0) * np.clip((yy - 32.0) / 14.0, 0.0, 1.0) * np.clip((H*0.42 - yy) / 45.0, 0.0, 1.0)
    zp = np.sqrt(np.maximum(0.0, 1.0 - np.clip(du*du, 0.0, 1.0))) * 34.0 * in_p * (0.65 + 0.35 * t)
    # Unión suave (smooth-max) entre el domo superior y el pico curvado
    z2 = np.maximum(z2a, zp) + 4.0 * np.exp(-np.abs(z2a - zp) / 8.0) * np.minimum(m2a, in_p)
    m2 = np.clip(np.maximum(m2a, in_p), 0.0, 1.0)
    ao2 = np.minimum(ao2a, 1.0 - 0.14 * np.clip(du, 0.0, 1.0))

    layers = []
    for i, (z, m, ao) in enumerate([(z0, m0, ao0), (z1, m1, ao1), (z2, m2, ao2)]):
        z_s = cv2.GaussianBlur(z, (7, 7), 1.4)
        m_s = cv2.GaussianBlur(m, (7, 7), 1.3)
        rgba = shade_cream(z_s, m_s, extra_ao=ao)
        im = Image.fromarray(rgba, 'RGBA')
        im.save(f'assets/crema-corona-{i}.webp', quality=92, method=6)
        layers.append(im)
    return layers

crown = build_artisan_cream()

# Hoja de verificación actualizada
sheet = Image.new('RGB', (1450, 740), (249, 242, 228))
draw = ImageDraw.Draw(sheet)
names = ['fresa-rodaja-hoja', 'fresa-rodaja-2', 'fresa-trozo-1', 'fresa-trozo-2', 'fresa-trozo-3']
for i, n in enumerate(names):
    im = Image.open(f'assets/{n}.webp').convert('RGBA')
    im.thumbnail((250, 250), Image.LANCZOS)
    x = 20 + i * 280
    bg = Image.new('RGBA', (260, 260), (249, 242, 228, 255))
    bg.alpha_composite(im, ((260-im.width)//2, (260-im.height)//2))
    sheet.paste(bg.convert('RGB'), (x, 30))
    draw.rectangle([x, 30, x+260, 290], outline=(210, 195, 175))
    draw.text((x+6, 296), n, fill=(51, 30, 19))

# Corona de crema montada sobre fondo marfil
cbg = Image.new('RGBA', (640, 380), (249, 242, 228, 255))
for l in crown:
    cbg.alpha_composite(l)
sheet.paste(cbg.convert('RGB'), (40, 340))
draw.text((40, 320), 'Corona de crema batida artesanal (3 capas suaves, original)', fill=(51, 30, 19))
sheet.save('_research/assets_check2.jpg', quality=90)
print('SAVED _research/assets_check2.jpg')
