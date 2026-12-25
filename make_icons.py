from PIL import Image, ImageDraw

def draw(size, maskable=False, path=None):
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, S, S], fill=(15, 23, 42, 255))
    else:
        d.rounded_rectangle([0, 0, S, S], radius=220, fill=(15, 23, 42, 255))
    # subtle amber ring
    inset = 150 if maskable else 70
    d.rounded_rectangle([inset, inset, S - inset, S - inset], radius=170, outline=(245, 158, 11, 255), width=22)
    scale = 0.78 if maskable else 0.92
    def P(x, y):
        return (S / 2 + (x - S / 2) * scale, S / 2 + (y - S / 2) * scale)
    white = (241, 245, 249, 255)
    amber = (245, 158, 11, 255)
    # main rotor
    d.line([P(190, 300), P(834, 300)], fill=white, width=int(34 * scale))
    d.line([P(512, 300), P(512, 380)], fill=white, width=int(30 * scale))
    # fuselage
    d.ellipse([*P(250, 380), *P(640, 660)], fill=white)
    # tail boom
    d.polygon([P(600, 470), P(860, 440), P(870, 490), P(610, 560)], fill=white)
    # tail fin
    d.polygon([P(820, 455), P(880, 330), P(915, 345), P(880, 480)], fill=white)
    # tail rotor
    d.line([P(905, 330), P(905, 470)], fill=amber, width=int(22 * scale))
    # cockpit window
    d.pieslice([*P(270, 400), *P(560, 640)], start=180, end=290, fill=(30, 64, 110, 255))
    d.polygon([P(300, 520), P(420, 520), P(420, 415), P(345, 440)], fill=(56, 120, 180, 255))
    # skids
    d.line([P(330, 660), P(330, 730)], fill=white, width=int(18 * scale))
    d.line([P(560, 660), P(560, 730)], fill=white, width=int(18 * scale))
    d.line([P(250, 740), P(660, 740)], fill=amber, width=int(26 * scale))
    d.line([P(250, 740), P(225, 715)], fill=amber, width=int(26 * scale))
    out = img.resize((size, size), Image.LANCZOS)
    if path.endswith("apple-touch-icon.png"):
        bg = Image.new("RGB", (size, size), (15, 23, 42))
        bg.paste(out, (0, 0), out)
        out = bg
    out.save(path)

draw(192, path="icon-192.png")
draw(512, path="icon-512.png")
draw(512, maskable=True, path="icon-maskable-512.png")
draw(180, path="apple-touch-icon.png")
