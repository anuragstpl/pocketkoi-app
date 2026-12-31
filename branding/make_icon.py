# Pocket Koi's icon: two koi circling each other, a red-and-white Kohaku and a golden Ogon,
# on deep teal water with a lily pad and a ripple.
import math
import cairosvg

BG = "#14504F"

def koi(cx, cy, ang, scale, body, patches, gold=False):
    # a koi seen from above: body path along +y, then turned and moved into place
    s = scale
    pts = [(0, -1.0), (0.17, -0.86), (0.25, -0.55), (0.24, -0.1), (0.16, 0.35), (0.07, 0.7), (0.05, 0.82)]
    right = " ".join(f"L{x * s:.1f} {y * s:.1f}" for x, y in pts[1:])
    left = " ".join(f"L{-x * s:.1f} {y * s:.1f}" for x, y in reversed(pts[1:]))
    bodyp = f"M0 {-1.0 * s:.1f} {right} {left} Z"
    out = [f'<g transform="translate({cx} {cy}) rotate({ang})">']
    fin = "#FFF4EA"
    # tail
    out.append(f'<path d="M0 {0.78 * s} C{-0.32 * s} {0.95 * s} {-0.32 * s} {1.22 * s} {-0.22 * s} {1.3 * s} C{-0.1 * s} {1.12 * s} {0} {1.06 * s} 0 {1.0 * s} C0 {1.06 * s} {0.1 * s} {1.12 * s} {0.22 * s} {1.3 * s} C{0.32 * s} {1.22 * s} {0.32 * s} {0.95 * s} 0 {0.78 * s} Z" fill="{fin}" opacity="0.92"/>')
    for sx in (-1, 1):
        out.append(f'<ellipse cx="{sx * 0.33 * s}" cy="{-0.42 * s}" rx="{0.1 * s}" ry="{0.2 * s}" transform="rotate({sx * -35} {sx * 0.33 * s} {-0.42 * s})" fill="{fin}" opacity="0.9"/>')
    out.append(f'<clipPath id="b{int(cx)}{int(cy)}"><path d="{bodyp}"/></clipPath>')
    out.append(f'<path d="{bodyp}" fill="{body}"/>')
    out.append(f'<g clip-path="url(#b{int(cx)}{int(cy)})">')
    for px, py, rx, ry, col in patches:
        out.append(f'<ellipse cx="{px * s}" cy="{py * s}" rx="{rx * s}" ry="{ry * s}" fill="{col}"/>')
    if gold:
        out.append(f'<rect x="{-0.06 * s}" y="{-1 * s}" width="{0.12 * s}" height="{1.8 * s}" fill="#FFF3B8" opacity="0.55"/>')
    out.append('</g>')
    for sx in (-1, 1):
        out.append(f'<circle cx="{sx * 0.1 * s}" cy="{-0.84 * s}" r="{0.025 * s}" fill="#1a1a1a"/>')
    out.append('</g>')
    return "".join(out)

def art(scale=1.0, mono=False, back=True):
    p = []
    if back and not mono:
        p.append('<defs><radialGradient id="w" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#2A8A82"/><stop offset="1" stop-color="#0E3E3E"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#w)"/>')
        p.append('<circle cx="512" cy="512" r="300" fill="none" stroke="#9FE3DA" stroke-opacity="0.35" stroke-width="10"/>')
        p.append('<circle cx="512" cy="512" r="380" fill="none" stroke="#9FE3DA" stroke-opacity="0.18" stroke-width="8"/>')
        # a lily pad
        p.append('<path d="M820 200 m-110 0 a110 110 0 1 0 220 0 a110 110 0 1 0 -220 0 Z" fill="#3E8F45"/><path d="M820 200 L930 175 L925 225 Z" fill="#2A8A82"/>')
        p.append('<circle cx="812" cy="196" r="26" fill="#F5A9C2"/><circle cx="812" cy="196" r="10" fill="#F2C94C"/>')
    g = f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">'
    if mono:
        g += koi(420, 520, 200, 300, "#ffffff", [])
        g += koi(610, 500, 20, 300, "#ffffff", [])
    else:
        g += koi(420, 520, 200, 300, "#F6F1E8", [(0, -0.82, 0.22, 0.14, "#D8361F"), (0.05, -0.2, 0.24, 0.22, "#D8361F"), (-0.06, 0.35, 0.18, 0.15, "#D8361F")])
        g += koi(610, 500, 20, 300, "#ECB928", [], gold=True)
    g += "</g>"
    p.append(g)
    return "".join(p)

def svg(body, bg=None):
    b = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{b}{body}</svg>'

files = {"icon.svg": svg(art(1.0), BG), "icon-fg.svg": svg(art(0.72, back=False)), "icon-bg.svg": svg('<defs><radialGradient id="w" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#2A8A82"/><stop offset="1" stop-color="#0E3E3E"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#w)"/>'), "icon-mono.svg": svg(art(0.72, mono=True, back=False))}
for name, content in files.items():
    open(name, "w").write(content)
    cairosvg.svg2png(bytestring=content.encode(), write_to=name.replace(".svg", ".png"), output_width=1024, output_height=1024)
cairosvg.svg2png(bytestring=files["icon.svg"].encode(), write_to="play-icon-512.png", output_width=512, output_height=512)
print("ok")
