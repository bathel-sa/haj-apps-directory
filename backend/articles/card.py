"""
The picture that a chat or X shows under the link of an article: its title beside its image.
"""
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

FILES = Path(__file__).parent / 'card'
WIDTH, HEIGHT = 1200, 630
PICTURE = 600  # the width of the image, on the left
EDGE = 56
GROUND, WORDS = (13, 11, 9), (255, 248, 230)
# Arabic letters join only with libraqm and FriBiDi: Pillow brings the first, Dockerfile.prod the second
ARABIC = {'direction': 'rtl', 'language': 'ar'}


def _lines(title, font, width):
    lines = []
    for word in title.split():
        longer = f'{lines[-1]} {word}' if lines else word
        if lines and font.getlength(longer, **ARABIC) <= width:
            lines[-1] = longer
        else:
            lines.append(word)
    return lines


def draw_card(title, picture, focus):
    """The card as a JPEG. `picture` is an open file or None, `focus` its important place in percent."""
    card = Image.new('RGB', (WIDTH, HEIGHT), GROUND)
    if picture:
        place = (focus[0] / 100, focus[1] / 100)
        card.paste(ImageOps.fit(Image.open(picture).convert('RGB'), (PICTURE, HEIGHT), Image.Resampling.LANCZOS, 0, place))
    logo = Image.open(FILES / 'logo.png')
    card.paste(logo, (WIDTH - EDGE - logo.width, EDGE), logo)

    width = WIDTH - 2 * EDGE - (PICTURE if picture else 0)
    for size in (70, 60, 50, 40):  # the longest title, 120 letters, fits in the last
        font = ImageFont.truetype(str(FILES / 'ExpoArabic-Bold.woff2'), size)
        lines = _lines(title, font, width)
        if len(lines) * size <= 280:
            break
    step = round(size * 1.4)
    draw = ImageDraw.Draw(card)
    for number, line in enumerate(reversed(lines)):
        draw.text((WIDTH - EDGE, HEIGHT - EDGE - 16 - number * step), line, WORDS, font, anchor='rs', **ARABIC)

    answer = BytesIO()
    card.save(answer, 'JPEG', quality=88)
    return answer.getvalue()
