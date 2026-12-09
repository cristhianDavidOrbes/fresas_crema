import math, cv2
import numpy as np
from PIL import Image, ImageDraw

im = cv2.imread('assets/src/oreo-evan-amos.jpg')
H, W = im.shape[:2]

def clean_oreo_chunk(box_norm, poly_norm, out_path, max_dim=300, seed=1):
    x0, y0, x1, y1 = [int(v) for v in (box_norm[0]*W, box_norm[1]*H, box_norm[2]*W, box_norm[3]*H)]
    sub = im[y0:y1, x0:x1].copy()
    sh, sw = sub.shape[:2]
    rng = np.random.default_rng(seed)
    pts = []
    n_p = len(poly_norm)
    for i in range(n_p):
        ax, ay = poly_norm[i]
        bx, by = poly_norm[(i + 1) % n_p]
        steps = 10
        for s in range(steps):
            t = s / steps
            px = (ax + (bx - ax) * t) * sw
            py = (ay + (by - ay) * t) * sh
            if s > 0:
                px += rng.normal(0, sw * 0.014)
                py += rng.normal(0, sh * 0.014)
            pts.append([int(px), int(py)])
    pmask = np.zeros((sh, sw), np.uint8)
    cv2.fillPoly(pmask, [np.array(pts, dtype=np.int32)], 255)

    # Quitar fondo blanco/gris-sombra por floodfill desde bordes del recorte
    gray = cv2.cvtColor(sub, cv2.COLOR_BGR2GRAY)
    # En la foto de Evan-Amos, la galleta es muy oscura (< 88) o crema blanca brillante (> 205 rodeada de galleta).
    # El fondo blanco + sombra gris es > 118 conectado al borde exterior del recorte!
    bg_cand = (gray > 112).astype(np.uint8)
    nc, lb, st, _ = cv2.connectedComponentsWithStats(bg_cand)
    edge_lbls = set(np.unique(np.concatenate([lb[0,:], lb[-1,:], lb[:,0], lb[:,-1]])))
    edge_lbls.discard(0)
    is_bg = np.isin(lb, list(edge_lbls))
    fg = (~is_bg).astype(np.uint8) * 255
    m = cv2.bitwise_and(fg, pmask)

    nc2, lb2, st2, _ = cv2.connectedComponentsWithStats((m > 127).astype(np.uint8))
    if nc2 > 1:
        big = 1 + np.argmax(st2[1:, cv2.CC_STAT_AREA])
        m = np.where(lb2 == big, 255, 0).astype(np.uint8)
    # Rellenar la crema blanca encerrada dentro de la galleta
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m2 = np.zeros_like(m); cv2.drawContours(m2, cnts, -1, 255, -1)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    m2 = cv2.erode(m2, k, iterations=1)

    ys, xs = np.where(m2 > 0)
    pad = 5
    cy0, cy1 = max(0, ys.min()-pad), min(sh, ys.max()+pad)
    cx0, cx1 = max(0, xs.min()-pad), min(sw, xs.max()+pad)
    cbgr = sub[cy0:cy1, cx0:cx1]
    cm = cv2.GaussianBlur(m2[cy0:cy1, cx0:cx1].astype(np.float32), (3, 3), 0.7)
    rgba = cv2.cvtColor(cbgr, cv2.COLOR_BGR2RGBA)
    rgb = rgba[..., :3].astype(np.float32)
    rgb = np.clip((rgb - 40.0) * 1.14 + 34.0, 0, 255)
    rgba[..., :3] = rgb.astype(np.uint8)
    rgba[..., 3] = np.clip(cm, 0, 255).astype(np.uint8)
    out = Image.fromarray(rgba, 'RGBA')
    out.thumbnail((max_dim, max_dim), Image.LANCZOS)
    out.save(out_path, quality=92, method=6)
    return out

# 4 trozos rotos de Oreo (sin nada de sombra gris del estudio debajo!):
# Trozo 1: media galleta con relieve "OREO" bien legible (recortada sin la sombra inferior)
o1 = clean_oreo_chunk((0.23, 0.30, 0.54, 0.85),
    [(0.06,0.10),(0.55,0.04),(0.94,0.22),(0.86,0.72),(0.45,0.88),(0.08,0.68)],
    'assets/oreo-trozo-1.webp', 300, seed=15)

# Trozo 2: galleta de perfil mostrando la crema blanca gruesa entre las dos tapas de cacao!
o2 = clean_oreo_chunk((0.70, 0.02, 0.99, 0.40),
    [(0.04,0.08),(0.94,0.06),(0.92,0.84),(0.10,0.82)],
    'assets/oreo-trozo-2.webp', 300, seed=25)

# Trozo 3: trozo triangular partido con la palabra "OREO" grabada (igual que en Referencia 2!)
o3 = clean_oreo_chunk((0.59, 0.32, 0.89, 0.86),
    [(0.18,0.08),(0.82,0.06),(0.92,0.52),(0.64,0.84),(0.16,0.66)],
    'assets/oreo-trozo-3.webp', 300, seed=35)

# Trozo 4: mini trozo partido de lado mostrando galleta + crema blanca
o4 = clean_oreo_chunk((0.10, 0.24, 0.27, 0.55),
    [(0.06,0.08),(0.94,0.08),(0.94,0.88),(0.08,0.88)],
    'assets/oreo-trozo-4.webp', 250, seed=45)

# Crema superior estilo Referencia 1 (esponjosa, suave montículo al ras del vaso, con ondas cremosas bien visibles)
W2, H2 = 680, 220
yy, xx = np.mgrid[0:H2, 0:W2].astype(np.float32)
u = (xx - W2 * 0.5) / (W2 * 0.455)
v = (yy - H2 * 0.62) / (H2 * 0.40)
wave_top = -0.78 + 0.16 * np.cos(u * 5.0 + 0.5) + 0.09 * np.sin(u * 10.2 - 0.6) + 0.36 * (u * u)
bot_curve = 0.58 + 0.22 * (1.0 - np.clip(u*u, 0, 1))
in_x = np.clip((1.0 - np.abs(u)) / 0.05, 0.0, 1.0)
in_top = np.clip((v - wave_top) / 0.14, 0.0, 1.0)
in_bot = np.clip((bot_curve - v) / 0.24, 0.0, 1.0)
mask = in_x * in_top * in_bot

dom = np.clip((v - wave_top) / np.maximum(bot_curve - wave_top, 0.1), 0.0, 1.0)
arch = np.maximum(0.0, np.sin(dom * math.pi) * np.sqrt(np.maximum(0.0, 1.0 - np.clip(u, -1, 1)**2)))
folds = (0.24 * np.sin(u * 7.8 + v * 4.5 + 0.3) + 0.15 * np.cos(u * 13.0 - v * 5.2)) * (arch ** 0.7)
z = (arch * 44.0 + folds * 28.0) * mask
z = cv2.GaussianBlur(z, (7, 7), 1.4)
mask_s = cv2.GaussianBlur(mask, (7, 7), 1.3)

gy, gx = np.gradient(z)
nx, ny, nz = -gx, -gy, np.ones_like(z)
nrm = np.sqrt(nx*nx + ny*ny + nz*nz) + 1e-6
nx, ny, nz = nx/nrm, ny/nrm, nz/nrm

lx, ly, lz = -0.45, -0.58, 0.68
ndotl = nx*lx + ny*ly + nz*lz
wrap = np.clip((ndotl + 0.58) / 1.58, 0.0, 1.0)
hx, hy, hz = lx, ly, lz + 1.0
hn = math.sqrt(hx*hx + hy*hy + hz*hz)
ndoth = np.clip((nx*hx + ny*hy + nz*hz) / hn, 0.0, 1.0)
spec = (ndoth ** 12.0) * 0.16 + (ndoth ** 42.0) * 0.28

c_sh  = np.array([224.0, 206.0, 178.0])
c_mid = np.array([249.0, 241.0, 224.0])
c_hi  = np.array([255.0, 254.0, 249.0])
rgb = np.where(wrap[..., None] < 0.5,
               c_sh + (c_mid - c_sh) * (wrap[..., None] * 2.0),
               c_mid + (c_hi - c_mid) * ((wrap[..., None] - 0.5) * 2.0))
rgb += spec[..., None] * np.array([255.0, 255.0, 252.0]) * 0.44
rgba = np.zeros((H2, W2, 4), dtype=np.uint8)
rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
rgba[..., 3] = np.clip(mask_s * 255.0, 0, 255).astype(np.uint8)
ctop = Image.fromarray(rgba, 'RGBA')
ctop.save('assets/crema-tope.webp', quality=92, method=6)

# Hoja de verificación
sheet = Image.new('RGB', (1280, 560), (249, 242, 228))
draw = ImageDraw.Draw(sheet)
for i, (lbl, im_p) in enumerate([('oreo-trozo-1', o1), ('oreo-trozo-2', o2), ('oreo-trozo-3', o3), ('oreo-trozo-4', o4)]):
    t = im_p.copy(); t.thumbnail((250, 210), Image.LANCZOS)
    x = 20 + i * 310
    bg = Image.new('RGBA', (280, 230), (249, 242, 228, 255))
    bg.alpha_composite(t, ((280-t.width)//2, (230-t.height)//2))
    sheet.paste(bg.convert('RGB'), (x, 20))
    draw.rectangle([x, 20, x+280, 250], outline=(205, 190, 170))
    draw.text((x+6, 256), lbl, fill=(51, 30, 19))

omigas = Image.open('assets/oreo-migas.webp').convert('RGBA')
bg2 = Image.new('RGBA', (680, 230), (249, 242, 228, 255))
bg2.alpha_composite(ctop, (0, 5))
bg2.alpha_composite(omigas, (80, 30))
sheet.paste(bg2.convert('RGB'), (40, 300))
draw.text((40, 280), 'Crema esponjosa al ras (Ref 1) + migas reales de Oreo (Ref 2)', fill=(51, 30, 19))
sheet.save('_research/oreo_check2.jpg', quality=90)
print('SAVED _research/oreo_check2.jpg')
