"""Genera assets/crema-textura.webp: brillo satinado sedoso y sutil para crema marfil (sin manchas oscuras)."""
import numpy as np
from PIL import Image

N = 256
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
u = xx / N * 2.0 * np.pi
v = yy / N * 2.0 * np.pi
# Ondas sedosas muy suaves y limpias (efecto crema batida brillante de estudio, sin manchas grisáceas)
wave = (0.50 * np.sin(u + 0.6 * np.sin(v))
        + 0.30 * np.cos(2.0 * v - u)
        + 0.20 * np.sin(3.0 * u + 2.0 * v))
wave = (wave - wave.min()) / (wave.max() - wave.min() + 1e-6)

rgba = np.zeros((N, N, 4), dtype=np.uint8)
# Solo luz blanca sedosa y un toque marfil cálido muy delicado (nunca marrón turbio)
hi = np.clip((wave - 0.52) / 0.48, 0.0, 1.0)
lo = np.clip((0.48 - wave) / 0.48, 0.0, 1.0)
rgba[..., 0] = np.where(wave >= 0.5, 255, 240).astype(np.uint8)
rgba[..., 1] = np.where(wave >= 0.5, 254, 224).astype(np.uint8)
rgba[..., 2] = np.where(wave >= 0.5, 249, 196).astype(np.uint8)
rgba[..., 3] = np.clip(hi * 48.0 + lo * 28.0, 0, 255).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save('assets/crema-textura.webp', quality=90, method=6)
print('silky crema-textura.webp ok')
