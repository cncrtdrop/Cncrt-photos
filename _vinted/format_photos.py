# Format CNCRT DROP (celui des photos habituelles) : portrait 1200x1600 (3:4) ou paysage 1600x1200 (4:3), JPEG q87, sans métadonnées.
# Les photos prises via l'app Claude arrivent en 1367x2576 (trop étroites : <900 px une fois réduites, refusées par Vestiaire)
# ou en 2576x2136. Règle : paysage -> recadrage léger au centre en 4:3 ; portrait très étroit -> photo entière centrée
# sur un fond flouté de la même photo (rien n'est coupé) ; portrait proche de 3:4 -> recadrage léger.
# Usage : python3 _vinted/format_photos.py source.jpg sortie.jpg   (ou dossier : python3 format_photos.py 231)
import sys, glob, os
from PIL import Image, ImageFilter, ImageOps
def fmt(src, dst):
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    w, h = im.size
    if w >= h:
        W, H = 1600, 1200
    else:
        W, H = 1200, 1600
    r_img, r_tgt = w / h, W / H
    if abs(r_img - r_tgt) / r_tgt <= 0.15:      # proche du bon format : léger recadrage
        out = ImageOps.fit(im, (W, H), Image.LANCZOS)
    else:                                         # trop étroit/large : photo entière sur fond flouté
        out = ImageOps.fit(im, (W // 4, H // 4)).filter(ImageFilter.GaussianBlur(12)).resize((W, H))
        k = min(W / w, H / h); fg = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
        out.paste(fg, ((W - fg.width) // 2, (H - fg.height) // 2))
    out.save(dst, 'JPEG', quality=87)
    return (w, h), out.size
if __name__ == '__main__':
    if len(sys.argv) == 3 and os.path.isfile(sys.argv[1]):
        print(fmt(sys.argv[1], sys.argv[2]))
    else:
        for d in sys.argv[1:]:
            for f in sorted(glob.glob(f'{d}/*.jpg')):
                print(f, fmt(f, f))
