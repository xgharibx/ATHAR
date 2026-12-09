#!/usr/bin/env python3
"""
Android's notification icon (status bar and notification header) from the
real Athar fingerprint, public/brand/athar-print.png.

  python3 tools/scripts/generate_notification_icon.py

Android draws a notification's small icon as a white shape on transparency
and tints it itself, so the artwork's alpha is all that matters. The print is
already white on transparency. In the logo it is cut by a band where the
word's kashida runs through it, with the word drawn faintly behind; neither
reads at status-bar size. So this keeps only the print's own ridges, closes
the cut (the part below moves up to meet the part above), fits the whole
fingerprint into the 24 dp icon with a little margin, and strengthens the
ridges a touch so it still reads at that size instead of turning grey.
"""
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "public/brand/athar-print.png"
RES = ROOT / "android/app/src/main/res"
NAME = "ic_stat_athar_notification.png"
SIZES = {"mdpi": 24, "hdpi": 36, "xhdpi": 48, "xxhdpi": 72, "xxxhdpi": 96}
CONTENT = 22 / 24  # the print's height within the icon (1 dp margin each side)


def close_cut(alpha: Image.Image) -> Image.Image:
    """Removes the rows across the print that hold none of its ridges."""
    w, h = alpha.size
    px = alpha.load()
    solid = [any(px[x, y] > 160 for x in range(w)) for y in range(h)]
    keep = [y for y in range(h) if solid[y]]
    out = Image.new("L", (w, len(keep)), 0)
    for i, y in enumerate(keep):
        out.paste(alpha.crop((0, y, w, y + 1)), (0, i))
    return out


def main() -> None:
    alpha = Image.open(SOURCE).convert("RGBA").getchannel("A")
    # Only what lies on or right beside the print's ridges: the faint word is
    # drawn away from them (and through the cut, which goes next).
    near_print = alpha.point(lambda a: 255 if a > 160 else 0).filter(ImageFilter.MaxFilter(9))
    alpha = Image.composite(alpha, Image.new("L", alpha.size, 0), near_print)
    alpha = alpha.crop(alpha.point(lambda a: 255 if a > 160 else 0).getbbox())
    alpha = close_cut(alpha)
    for density, size in SIZES.items():
        scale = size * CONTENT / max(alpha.size)
        w, h = max(1, round(alpha.width * scale)), max(1, round(alpha.height * scale))
        small = alpha.resize((w, h), Image.LANCZOS)
        # Ridges average out to grey when shrunk; lift them back towards white
        # (as bright as the other status-bar icons), keeping their texture.
        small = small.point(lambda a: round(255 * min(1.0, max(0.0, (a / 255 - 0.12) / 0.62)) ** 0.75))
        mask = Image.new("L", (size, size), 0)
        mask.paste(small, ((size - w) // 2, (size - h) // 2))
        icon = Image.new("RGBA", (size, size), (255, 255, 255, 0))
        icon.putalpha(mask)
        out = RES / f"drawable-{density}" / NAME
        out.parent.mkdir(parents=True, exist_ok=True)
        icon.save(out, optimize=True)
        print(f"{out.relative_to(ROOT)} {size}x{size}")


if __name__ == "__main__":
    main()
