# Fond CNCRT DROP — règle Guillaume 19/12 :
# chaque photo d'article envoyée par Guillaume reçoit le fond « dalles béton » (_vinted/fond_dalles_beton.jpg),
# mis en portrait et PIVOTÉ LÉGÈREMENT au hasard (angle, décalage, miroir différents à chaque photo, comme un
# vêtement posé à la main), avec un éclairage studio (balance des blancs neutre, vêtement éclairci, contraste doux,
# ombre portée légère). Le vêtement lui-même n'est NI déformé NI retouché (pas de lissage des plis : refusé 19/12).
# La photo reste entière, mêmes proportions, aucun recadrage. Gros plans (étiquette, détail sans fond visible) :
# seulement l'éclairage, pas de détourage.
# Prérequis (une fois par session) : pip install --break-system-packages rembg  (modèle isnet-general-use ~170 Mo, GitHub)
# Usage : python3 _vinted/fond_photos.py source.jpg sortie.jpg   puis   python3 _vinted/format_photos.py sortie.jpg sortie.jpg
import sys, os, random
import numpy as np, cv2
from PIL import Image, ImageOps

FOND = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fond_dalles_beton.jpg')
_session = None

def masque(im):
    global _session
    from rembg import new_session, remove
    if _session is None:
        _session = new_session('isnet-general-use')
    w, h = im.size
    small = im.resize((max(1, w // 2), max(1, h // 2)), Image.LANCZOS)
    m = np.array(remove(small, session=_session, only_mask=True).resize((w, h), Image.BILINEAR)).astype(np.float32) / 255
    b = (m > 0.5).astype(np.uint8)
    n, l, st, _ = cv2.connectedComponentsWithStats(b)
    if n < 2:
        return None
    k = 1 + np.argmax(st[1:, 4])
    ff = ((l == k) * 255).astype(np.uint8)
    cv2.floodFill(ff, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 255)
    m = np.where(l == k, m, 0)
    m[ff == 0] = 1  # trous intérieurs (étiquette du col…) = vêtement
    return cv2.GaussianBlur(m, (0, 0), 1.2)

def eclairage(a, sel):
    """Éclairage studio : blancs neutres sur le vêtement, éclaircissement, léger contraste."""
    mean = a[sel].mean(0)
    a = a * (mean.mean() / np.maximum(mean, 1))
    L = a[sel].mean(1)
    lo, mid, hi = np.percentile(L, 1), np.percentile(L, 50), np.percentile(L, 99.5)
    base = lo * 0.6
    x = np.clip((a - base) / max(hi - base, 1), 0, 1)
    p = np.clip((mid - base) / max(hi - base, 1), 0.05, 0.95)
    cible = 192 if mid > 110 else 150  # vêtements foncés : on éclaircit moins pour garder la vraie couleur
    x = x ** (np.log(cible / 255) / np.log(p))
    s = x * x * (3 - 2 * x)
    x = 0.75 * x + 0.25 * s
    return np.clip(x * 245, 0, 255)

def fond(w, h, rng):
    B = Image.open(FOND).convert('RGB')
    if B.width > B.height:
        B = B.rotate(90, expand=True)
    if rng.random() < 0.5:
        B = ImageOps.mirror(B)
    if rng.random() < 0.5:
        B = ImageOps.flip(B)
    ang = rng.uniform(2.5, 7) * rng.choice([-1, 1])
    # agrandir assez pour qu'après rotation il n'y ait aucun coin vide
    r = np.radians(abs(ang))
    need_w = w * np.cos(r) + h * np.sin(r)
    need_h = w * np.sin(r) + h * np.cos(r)
    sc = max(need_w / B.width, need_h / B.height) * rng.uniform(1.03, 1.15)
    B = B.resize((round(B.width * sc), round(B.height * sc)), Image.LANCZOS)
    B = B.rotate(ang, resample=Image.BICUBIC)
    cx = B.width / 2 + rng.uniform(-0.5, 0.5) * max(0, B.width - need_w)
    cy = B.height / 2 + rng.uniform(-0.5, 0.5) * max(0, B.height - need_h)
    box = (round(cx - w / 2), round(cy - h / 2))
    bg = np.array(B.crop((box[0], box[1], box[0] + w, box[1] + h))).astype(np.float32)
    return bg * rng.uniform(0.93, 1.0)

def traiter(src, dst, seed=None):
    rng = random.Random(seed)
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    w, h = im.size
    a = np.array(im).astype(np.float32)
    m = masque(im)
    part = 0 if m is None else float((m > 0.5).mean())
    if m is None or part < 0.08 or part > 0.88:
        # gros plan : pas de fond visible → éclairage seul
        out = eclairage(a, np.ones((h, w), bool))
        Image.fromarray(out.astype(np.uint8)).save(dst, 'JPEG', quality=92)
        return 'eclairage seul'
    f = eclairage(a, m > 0.9)
    bg = fond(w, h, rng)
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.sqrt(((xx - w / 2) / w) ** 2 + ((yy - h / 2) / h) ** 2)
    bg *= (1.02 - 0.14 * d)[..., None]  # vignettage studio doux
    sh = cv2.GaussianBlur(m, (0, 0), max(w, h) / 92)
    sh = np.roll(sh, (round(h / 140), round(w / 190)), (0, 1))
    bg *= (1 - 0.38 * sh[..., None])  # ombre portée douce
    out = f * m[..., None] + bg * (1 - m[..., None])
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst, 'JPEG', quality=92)
    return 'fond + eclairage'

if __name__ == '__main__':
    print(traiter(sys.argv[1], sys.argv[2]))
