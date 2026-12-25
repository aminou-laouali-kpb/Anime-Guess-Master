#!/usr/bin/env python3
"""Dessine l'icône et les images de lancement (Android, iOS, web).

    python3 tool/generate_icons.py      (depuis mobile/, il faut Pillow)

Même dessin que l'icône du site (artifacts/anime-guess-who/public/icon-512.png) :
une carte blanche inclinée avec un « ? », sur le dégradé bleu → rose du jeu.
Tout est tracé ici, sans police ni image tierce. Relancer après un changement ;
les fichiers produits sont versionnés.
"""

from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
IOS = ROOT / "ios/Runner/Assets.xcassets"
WEB = ROOT / "web"

S = 2048  # taille de travail, réduite ensuite
BLUE, PINK = (31, 79, 255), (212, 0, 122)
CARD = (252, 250, 255)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def gradient() -> Image.Image:
    """Dégradé en diagonale, du coin haut gauche au coin bas droit."""
    ramp = Image.linear_gradient("L").resize((S, S))
    diagonal = Image.blend(ramp, ramp.transpose(Image.Transpose.ROTATE_90), 0.5)
    return Image.composite(Image.new("RGB", (S, S), PINK), Image.new("RGB", (S, S), BLUE), diagonal)


def layer() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    mask = Image.new("L", (S, S), 0)
    return mask, ImageDraw.Draw(mask)


def tilt(mask: Image.Image) -> Image.Image:
    return mask.rotate(7, Image.Resampling.BICUBIC)


def card_mask(height: float) -> Image.Image:
    """[height] : hauteur de la carte, en fraction de l'image."""
    mask, draw = layer()
    h, w = height * S, height * S * 0.75
    c = S / 2
    draw.rounded_rectangle((c - w / 2, c - h / 2, c + w / 2, c + h / 2), radius=h * 0.125, fill=255)
    return tilt(mask)


def question_mask(height: float) -> Image.Image:
    mask, draw = layer()
    u = height * S  # hauteur de la carte
    t = u * 0.115  # épaisseur du trait
    cx, cy, r = S / 2, S / 2 - u * 0.13, u * 0.155

    def dot(x: float, y: float, radius: float) -> None:
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=255)

    # Boucle : du bord gauche, par le haut, jusqu'en bas à droite.
    out = r + t / 2
    draw.arc((cx - out, cy - out, cx + out, cy + out), start=190, end=50, width=round(t), fill=255)
    start = (cx + r * cos(radians(190)), cy + r * sin(radians(190)))
    end = (cx + r * cos(radians(50)), cy + r * sin(radians(50)))
    stem = (cx, cy + r + u * 0.075)
    dot(*start, t / 2)
    # Raccord courbe entre la boucle et la jambe.
    control = (cx, cy + r * 1.05)
    for i in range(101):
        k = i / 100
        x = (1 - k) ** 2 * end[0] + 2 * k * (1 - k) * control[0] + k**2 * stem[0]
        y = (1 - k) ** 2 * end[1] + 2 * k * (1 - k) * control[1] + k**2 * stem[1]
        dot(x, y, t / 2)
    dot(cx, cy + r + u * 0.245, t * 0.62)
    return tilt(mask)


def art(height: float, background: Image.Image | None) -> Image.Image:
    """Carte et « ? » sur [background], ou sur fond transparent."""
    image = background.convert("RGBA") if background else Image.new("RGBA", (S, S), (0, 0, 0, 0))
    card = card_mask(height)
    if background:
        shadow = ImageChops.offset(card, 0, round(S * 0.014)).filter(ImageFilter.GaussianBlur(S * 0.018))
        image.paste((24, 0, 60, 255), mask=shadow.point(lambda v: v * 0.38))
    image.paste((*CARD, 255), mask=card)
    # Le dégradé du « ? » est resserré sur la carte pour rester lisible.
    box = round(S * (1 - height) / 2)
    ink = gradient().resize((S - 2 * box, S - 2 * box))
    colour = Image.new("RGB", (S, S), PINK)
    colour.paste(ink, (box, box))
    image.paste(colour.convert("RGBA"), mask=question_mask(height))
    return image


def rounded(image: Image.Image, scale: float, radius: float) -> Image.Image:
    """Réduit [image] à [scale], coins arrondis, centrée sur fond transparent."""
    side = round(S * scale)
    mask, draw = layer()
    o = (S - side) / 2
    draw.rounded_rectangle((o, o, S - o, S - o), radius=side * radius, fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(image.resize((side, side), Image.Resampling.LANCZOS), (round(o), round(o)))
    out.putalpha(mask)
    return out


def save(image: Image.Image, path: Path, size: float, mode: str = "RGBA") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    px = round(size)
    image.convert(mode).resize((px, px), Image.Resampling.LANCZOS).save(path, optimize=True)


def main() -> None:
    background = gradient()
    full = art(0.60, background)  # plein cadre : iOS, web
    tile = rounded(full, 1, 0.22)

    # Android : icône adaptative (108 dp, seuls les 66 dp du centre sont sûrs),
    # sa version monochrome, et l'icône classique d'Android 7.
    foreground = art(0.46, None)
    mono = Image.new("RGBA", (S, S), (255, 255, 255, 0))
    mono.putalpha(ImageChops.subtract(card_mask(0.46), question_mask(0.46)))
    legacy = rounded(full, 0.92, 0.22)
    # Lancement : la même tuile. Android 12+ n'en montre qu'un cercle de 192 dp sur 288.
    splash = rounded(full, 0.45, 0.22)
    for name, k in DENSITIES.items():
        save(foreground, RES / f"mipmap-{name}/ic_launcher_foreground.png", 108 * k)
        save(background, RES / f"mipmap-{name}/ic_launcher_background.png", 108 * k, "RGB")
        save(mono, RES / f"mipmap-{name}/ic_launcher_monochrome.png", 108 * k)
        save(legacy, RES / f"mipmap-{name}/ic_launcher.png", 48 * k)
        save(tile, RES / f"drawable-{name}/launch_image.png", 130 * k)
        save(splash, RES / f"drawable-{name}/splash_icon.png", 288 * k)

    # iOS : aucune transparence (refusée par l'App Store), coins coupés par iOS.
    for points, scales in {20: (1, 2, 3), 29: (1, 2, 3), 40: (1, 2, 3), 60: (2, 3), 76: (1, 2), 83.5: (2,), 1024: (1,)}.items():
        for scale in scales:
            name = f"Icon-App-{points}x{points}@{scale}x.png"
            save(full, IOS / "AppIcon.appiconset" / name, points * scale, "RGB")
    for scale in (1, 2, 3):
        suffix = "" if scale == 1 else f"@{scale}x"
        save(tile, IOS / "LaunchImage.imageset" / f"LaunchImage{suffix}.png", 130 * scale)

    for size in (192, 512):
        save(tile, WEB / f"icons/Icon-{size}.png", size)
        save(art(0.50, background), WEB / f"icons/Icon-maskable-{size}.png", size, "RGB")
    save(tile, WEB / "favicon.png", 32)


if __name__ == "__main__":
    main()
