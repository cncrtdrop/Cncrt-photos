# Éclairage studio seul (sans changer le fond), avec zoom léger optionnel pour couper un bout de tapis.
# Zoom = recadrage qui GARDE les proportions de la photo (autorisé par Guillaume le 19/12 uniquement pour ça).
# Usage : python3 _vinted/eclairer.py src.jpg dst.jpg [zoom x0 y0]   ex. 0.88 0 0 = garder 88 % en partant du coin haut-gauche
import sys, numpy as np
from PIL import Image, ImageOps
sys.path.insert(0, __import__('os').path.dirname(__file__))
from fond_photos import eclairage
im = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')
w, h = im.size
if len(sys.argv) > 3:
    z, fx, fy = map(float, sys.argv[3:6])
    cw, ch = round(w * z), round(h * z)
    x0, y0 = round((w - cw) * fx), round((h - ch) * fy)
    im = im.crop((x0, y0, x0 + cw, y0 + ch)).resize((w, h), Image.LANCZOS)
a = np.array(im).astype(np.float32)
out = eclairage(a, np.ones(a.shape[:2], bool))
Image.fromarray(out.astype(np.uint8)).save(sys.argv[2], 'JPEG', quality=92)
