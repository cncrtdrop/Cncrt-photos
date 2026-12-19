# Fond CNCRT DROP — règle Guillaume 19/12 :
# chaque photo d'article envoyée par Guillaume reçoit le fond « dalles béton » (_vinted/fond_dalles_beton.jpg),
# mis en portrait et PIVOTÉ LÉGÈREMENT au hasard (angle, décalage, miroir différents à chaque photo, comme un
# vêtement posé à la main), avec un éclairage studio (balance des blancs neutre, vêtement éclairci, contraste doux,
# ombre portée légère). Le vêtement lui-même n'est NI déformé NI retouché (pas de lissage des plis : refusé 19/12).
# La photo reste entière, mêmes proportions, aucun recadrage. Gros plans (étiquette, détail sans fond visible) :
# seulement l'éclairage, pas de détourage.
# Prérequis (une fois par session) : pip install --break-system-packages rembg  (modèle isnet-general-use ~170 Mo, GitHub)
# Usage : python3 _vinted/fond_photos.py dossier_source dossier_sortie (détecte les gros plans)   puis format_photos.py ;
# ou fichier seul : python3 _vinted/fond_photos.py source.jpg sortie.jpg   puis   python3 _vinted/format_photos.py sortie.jpg sortie.jpg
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
    g = (l == k).astype(np.uint8)
    n2, l2, st2, _ = cv2.connectedComponentsWithStats(1 - g, connectivity=4)
    trous = np.zeros_like(g, bool)
    for i in range(1, n2):
        x, y, bw, bh, _a = st2[i]
        if x > 0 and y > 0 and x + bw < w and y + bh < h:  # zone fermée, ne touche aucun bord
            trous |= (l2 == i)
    m = np.where(l == k, m, 0)
    m = np.clip(m * 1.5, 0, 1)  # zones incertaines du vêtement (manche…) rendues opaques
    m[trous] = 1  # trous intérieurs (étiquette du col…) = vêtement
    return cv2.GaussianBlur(m, (0, 0), 1.2)

def eclairage(a, sel):
    """Éclairage studio : on ne touche qu'à la luminosité (canal L), jamais aux couleurs du vêtement."""
    lab = cv2.cvtColor(np.clip(a, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    L = lab[..., 0] / 255
    med = float(np.median(L[sel]))
    cible = min(0.80, med + 0.10 + 0.08 * (1 - med))  # éclaircit un peu, davantage les photos sombres
    g = np.log(cible) / np.log(max(min(med, 0.97), 0.03))
    x = L ** g
    s = x * x * (3 - 2 * x)
    x = 0.82 * x + 0.18 * s  # léger contraste
    lab[..., 0] = np.clip(x * 255, 0, 255)
    return cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)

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

def traiter(src, dst, seed=None, sol=None):
    rng = random.Random(seed)
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    w, h = im.size
    a = np.array(im).astype(np.float32)
    m = masque(im)
    part = 0 if m is None else float((m > 0.5).mean())
    cotes = 0
    if m is not None:
        b = m > 0.5
        cotes = sum(float(e.mean()) > 0.10 for e in (b[0], b[-1], b[:, 0], b[:, -1]))
    ressemble = 1.0
    if m is not None and sol is not None:
        lab = cv2.cvtColor(np.array(im.resize((w // 4, h // 4))), cv2.COLOR_RGB2LAB)
        ms = cv2.resize(m, (w // 4, h // 4)) < 0.1
        q = (lab[ms] // 12).astype(np.int32)
        ressemble = float(sol[q[:, 0], q[:, 1], q[:, 2]].mean()) if len(q) else 1.0
    if m is not None and sol is not None and ressemble >= 0.85:
        # Sécurité anti-membre coupé : tout ce qui n'a PAS la couleur du sol et touche le vêtement = vêtement
        labf = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2LAB)
        q = (labf // 12).astype(np.int32)
        pas_sol = (~sol[q[..., 0], q[..., 1], q[..., 2]]).astype(np.uint8)
        pas_sol = cv2.morphologyEx(pas_sol, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        pas_sol = cv2.morphologyEx(pas_sol, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        noyau = (m > 0.5).astype(np.uint8)
        n3, l3 = cv2.connectedComponents(pas_sol | noyau)
        garde = np.unique(l3[noyau > 0]); garde = garde[garde > 0]
        ajout = np.isin(l3, garde) & (pas_sol > 0)
        m = np.maximum(m, ajout.astype(np.float32))
        # contour lissé : on supprime les dents de scie (bords déchiquetés du 19/12)
        dur = cv2.morphologyEx((m > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        dur = cv2.morphologyEx(dur, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
        lisse = cv2.GaussianBlur(dur.astype(np.float32), (0, 0), 5)
        m = cv2.GaussianBlur((lisse > 0.5).astype(np.float32), (0, 0), 1.6)
    if m is None or part < 0.08 or part > 0.85 or (cotes >= 3 and ressemble < 0.95) or ressemble < 0.85:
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
    dy, dx = round(h / 140), round(w / 190)
    sh = cv2.warpAffine(sh, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h), borderMode=cv2.BORDER_REPLICATE)  # pas de np.roll : il renvoyait l'ombre sur le bord opposé
    bg *= (1 - 0.38 * sh[..., None])  # ombre portée douce
    out = f * m[..., None] + bg * (1 - m[..., None])
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst, 'JPEG', quality=92)
    return 'fond + eclairage'

def sol_reference(fichiers):
    """Couleurs du sol (fond d'origine) prises sur la vue d'ensemble : la photo dont le fond retiré touche les 4 bords."""
    best = None
    for f in fichiers:
        im = ImageOps.exif_transpose(Image.open(f)).convert('RGB')
        m = masque(im)
        if m is None:
            continue
        b = m < 0.1
        if all(float(e.mean()) > 0.2 for e in (b[0], b[-1], b[:, 0], b[:, -1])):
            w, h = im.size
            lab = cv2.cvtColor(np.array(im.resize((w // 4, h // 4))), cv2.COLOR_RGB2LAB)
            ms = cv2.resize(m, (w // 4, h // 4)) < 0.1
            q = (lab[ms] // 12).astype(np.int32)
            H = np.zeros((22, 22, 22), np.uint8)
            np.add.at(H, (q[:, 0], q[:, 1], q[:, 2]), 1)
            H = H > max(2, len(q) * 0.0005)
            # tolérance : cases voisines
            Hd = H.copy()
            for ax in range(3):
                Hd |= np.roll(H, 1, ax) | np.roll(H, -1, ax)
            best = Hd
            break
    return best

if __name__ == '__main__':
    # Usage : fond_photos.py src.jpg dst.jpg   ou   fond_photos.py dossier_src dossier_dst (recommandé : détecte les gros plans)
    if os.path.isdir(sys.argv[1]):
        import glob
        fs = sorted(glob.glob(os.path.join(sys.argv[1], '*.jpg')))
        os.makedirs(sys.argv[2], exist_ok=True)
        sol = sol_reference(fs)
        for f in fs:
            print(os.path.basename(f), traiter(f, os.path.join(sys.argv[2], os.path.basename(f)), sol=sol))
    else:
        print(traiter(sys.argv[1], sys.argv[2]))
