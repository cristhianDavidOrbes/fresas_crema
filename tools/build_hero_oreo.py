import urllib.request, urllib.parse, os
import cv2, numpy as np
from PIL import Image

url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote('Normal Oreo and Blueberry Pie Oreo comparison (front).jpg') + '?width=1600'
out_src = 'assets/src/oreo-front-cc0.jpg'
if not os.path.exists(out_src):
    req = urllib.request.Request(url, headers={'User-Agent': 'fresas-con-crema/1.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        open(out_src, 'wb').write(r.read())

im = cv2.imread(out_src)
H, W = im.shape[:2]
# La galleta Oreo clásica está en la mitad izquierda del encuadre (x = 0.08..0.48, y = 0.15..0.85)
sub = im[int(0.14*H):int(0.86*H), int(0.08*W):int(0.49*W)].copy()
gray = cv2.cvtColor(sub, cv2.COLOR_BGR2GRAY)
# Fondo blanco puro (> 175 conectado al borde) -> máscara limpia
bg_c = (gray > 165).astype(np.uint8)
nc, lb, st, _ = cv2.connectedComponentsWithStats(bg_c)
edge = set(np.unique(np.concatenate([lb[0,:], lb[-1,:], lb[:,0], lb[:,-1]])))
edge.discard(0)
fg = (~np.isin(lb, list(edge))).astype(np.uint8) * 255
nc2, lb2, st2, _ = cv2.connectedComponentsWithStats((fg > 127).astype(np.uint8))
big = 1 + np.argmax(st2[1:, cv2.CC_STAT_AREA])
m = np.where(lb2 == big, 255, 0).astype(np.uint8)
cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
m2 = np.zeros_like(m); cv2.drawContours(m2, cnts, -1, 255, -1)
m2 = cv2.erode(m2, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5,5)), iterations=1)

ys, xs = np.where(m2 > 0)
pad = 6
crop = sub[max(0,ys.min()-pad):min(sub.shape[0],ys.max()+pad), max(0,xs.min()-pad):min(sub.shape[1],xs.max()+pad)]
cm = cv2.GaussianBlur(m2[max(0,ys.min()-pad):min(sub.shape[0],ys.max()+pad), max(0,xs.min()-pad):min(sub.shape[1],xs.max()+pad)].astype(np.float32), (3,3), 0.8)
rgba = cv2.cvtColor(crop, cv2.COLOR_BGR2RGBA)
# Profundiza levemente el tono cacao oscuro de la galleta para que combine perfecto con los trozos de Evan-Amos
rgb = rgba[...,:3].astype(np.float32)
rgb = np.clip((rgb - 55.0) * 1.24 + 34.0, 0, 255)
rgba[...,:3] = rgb.astype(np.uint8)
rgba[...,3] = np.clip(cm, 0, 255).astype(np.uint8)

out = Image.fromarray(rgba, 'RGBA')
out.thumbnail((480, 480), Image.LANCZOS)
out.save('assets/oreo-hero.webp', quality=92, method=6)
print('OK assets/oreo-hero.webp', out.size, os.path.getsize('assets/oreo-hero.webp'))
