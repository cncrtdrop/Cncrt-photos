# Format CNCRT DROP — règle Guillaume 14/12 au soir :
# la photo reste ENTIÈRE, dans ses proportions d'origine : JAMAIS de recadrage, JAMAIS de fond flouté.
# On redimensionne seulement : grand côté 1600 px, et petit côté au moins 1000 px (agrandi si besoin,
# sinon Vestiaire refuse les photos trop étroites < 900 px). JPEG q87, sans métadonnées.
# Usage : python3 _vinted/format_photos.py source.jpg sortie.jpg   (ou dossier : python3 format_photos.py 231)
import sys, glob, os
from PIL import Image, ImageOps
def fmt(src, dst):
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    w, h = im.size
    k = 1600 / max(w, h)
    if min(w, h) * k < 1000:
        k = 1000 / min(w, h)
    out = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    out.save(dst, 'JPEG', quality=87)
    return (w, h), out.size
if __name__ == '__main__':
    if len(sys.argv) == 3 and os.path.isfile(sys.argv[1]):
        print(fmt(sys.argv[1], sys.argv[2]))
    else:
        for d in sys.argv[1:]:
            for f in sorted(glob.glob(f'{d}/*.jpg')):
                print(f, fmt(f, f))
