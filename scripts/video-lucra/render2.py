"""Comercial do Lucra · 40 s · 1080x1920 · 30 fps · 120 bpm (corte no tempo da música).
Rede e prospecção em destaque, telas saltando do celular, whip-pan nos cortes, texto cinético."""
import json, math, os, subprocess, sys, random
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

OW, OH, FPS = 1080, 1920, 30
B = '/home/claude/ad2/'; CAP = B + 'cap/'; SEG = B + 'seg/'
os.makedirs(SEG, exist_ok=True)
META = json.load(open(B + 'meta.json'))
FI = '/usr/share/fonts/opentype/inter/'
FN = {'m': 'Inter-Medium.otf', 's': 'Inter-SemiBold.otf', 'b': 'Inter-Bold.otf', 'x': 'Inter-ExtraBold.otf', 'k': 'Inter-Black.otf'}
@lru_cache(maxsize=None)
def font(w, s): return ImageFont.truetype(FI + FN[w], s)

DEEP = (5, 28, 31); TEAL = (11, 79, 84); SEA = (31, 138, 131); MINT = (120, 220, 196); CORAL = (240, 96, 64); GOLD = (246, 198, 90)
WHITE = (255, 255, 255); INK = (18, 30, 31)
def cl(a): return max(0.0, min(1.0, a))
def ease(a): a = cl(a); return a * a * (3 - 2 * a)
def eout(a): a = cl(a); return 1 - (1 - a) ** 3
def eout5(a): a = cl(a); return 1 - (1 - a) ** 5
def back(a, c=1.7): a = cl(a); return 1 + (c + 1) * (a - 1) ** 3 + c * (a - 1) ** 2

# ---------------- fundo vivo: degradê, luzes que andam, poeira de luz, vinheta
@lru_cache(maxsize=1)
def base_bg():
    bg = Image.new('RGB', (OW, OH)); d = ImageDraw.Draw(bg)
    for y in range(OH):
        t = y / OH; d.line([0, y, OW, y], fill=(int(6 + 6 * t), int(34 + 10 * (1 - t)), int(38 + 8 * (1 - t))))
    return bg
@lru_cache(maxsize=8)
def blob(r, cor):
    m = Image.new('L', (r * 2, r * 2), 0); ImageDraw.Draw(m).ellipse([r * 0.45, r * 0.45, r * 1.55, r * 1.55], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(r // 4))
    im = Image.new('RGBA', (r * 2, r * 2), cor + (0,)); im.putalpha(m.point(lambda v: int(v * 0.55))); return im
@lru_cache(maxsize=1)
def vinheta():
    m = Image.new('L', (OW // 4, OH // 4), 0); ImageDraw.Draw(m).ellipse([-60, -40, OW // 4 + 60, OH // 4 + 40], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(60)).resize((OW, OH), Image.BILINEAR)
    v = Image.new('RGBA', (OW, OH), (0, 0, 0, 0)); v.putalpha(m.point(lambda x: int((255 - x) * 0.65))); return v
RNG = random.Random(4); POEIRA = [(RNG.random() * OW, RNG.random() * OH, RNG.uniform(1.5, 4), RNG.uniform(8, 30), RNG.random() * 6.28) for _ in range(46)]
def fundo(T, tom=SEA):
    fr = base_bg().convert('RGBA')
    b1 = blob(520, tom); b2 = blob(460, (40, 110, 160))
    fr.alpha_composite(b1, (int(-280 + 160 * math.sin(T * 0.35)), int(-200 + 120 * math.cos(T * 0.27))))
    fr.alpha_composite(b2, (int(460 + 140 * math.cos(T * 0.3)), int(1180 + 160 * math.sin(T * 0.22))))
    d = ImageDraw.Draw(fr)
    for x, y, r, v, ph in POEIRA:
        yy = (y - v * T * 3) % OH; a = int(70 + 60 * math.sin(T * 1.3 + ph))
        d.ellipse([x - r, yy - r, x + r, yy + r], fill=(200, 255, 240, a))
    fr.alpha_composite(vinheta())
    return fr

# ---------------- celular
SW, SH = 620, 1342; SC = SW / 390; BZ = 14; PAD = 60
_cel = {}
def celular(key, img=None):
    if key in _cel: return _cel[key]
    W, H = SW + 2 * BZ + 2 * PAD, SH + 2 * BZ + 2 * PAD
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).rounded_rectangle([PAD + 6, PAD + 34, W - PAD + 6, H - PAD + 40], 76, fill=190)
    out.paste(Image.new('RGBA', (W, H), (0, 8, 10, 255)), (0, 0), sh.filter(ImageFilter.GaussianBlur(30)))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle([PAD, PAD, W - PAD, H - PAD], 72, fill=(16, 22, 24, 255))
    d.rounded_rectangle([PAD + 2, PAD + 2, W - PAD - 2, H - PAD - 2], 70, outline=(90, 108, 110, 255), width=3)
    tela = img if img is not None else Image.open(CAP + key + '.jpg').convert('RGB')
    tela = tela.resize((SW, SH), Image.LANCZOS)
    m = Image.new('L', (SW, SH), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, SW - 1, SH - 1], 56, fill=255)
    out.paste(tela, (PAD + BZ, PAD + BZ), m)
    # brilho do vidro
    g = Image.new('L', (SW, SH), 0); ImageDraw.Draw(g).polygon([(0, 0), (SW * 0.55, 0), (0, SH * 0.35)], fill=22)
    out.paste(Image.new('RGBA', (SW, SH), WHITE + (255,)), (PAD + BZ, PAD + BZ), ImageChops.multiply(g, m))
    if img is None: _cel[key] = out
    return out
OFF = PAD + BZ

def coloca_cel(fr, spr, t, dur, y_centro=1130, zoom=(1.0, 1.06), entra=True, gira=0.0):
    """Celular entra subindo e fica 'respirando'; devolve a função que leva px CSS para px do quadro."""
    e = eout5(t / 0.32) if entra else 1
    z = zoom[0] + (zoom[1] - zoom[0]) * ease(t / dur)
    s = (0.9 + 0.1 * e) * z
    w, h = spr.size
    sp = spr.resize((int(w * s), int(h * s)), Image.BILINEAR)
    ang = gira * (1 - e) + 0.8 * math.sin(t * 1.6) * 0.6
    if abs(ang) > 0.05: sp = sp.rotate(ang, resample=Image.BICUBIC, expand=False)
    if e < 1: sp.putalpha(sp.getchannel('A').point(lambda v: int(v * cl(e * 1.5))))
    cx, cy = OW / 2, y_centro + 220 * (1 - e) + 8 * math.sin(t * 1.3)
    x0, y0 = int(cx - sp.width / 2), int(cy - sp.height / 2)
    fr.alpha_composite(sp, (x0, y0))
    return lambda bx, by: (x0 + (OFF + bx * SC) * s, y0 + (OFF + by * SC) * s), s

# ---------------- recorte que salta para fora da tela (callout)
@lru_cache(maxsize=64)
def recorte(nome, box, esc=1.3, borda=10):
    im = Image.open(CAP + nome + '.jpg').convert('RGB'); k = im.width / 390
    x, y, w, h = box; pad = 6
    c = im.crop((int((x - pad) * k), int((y - pad) * k), int((x + w + pad) * k), int((y + h + pad) * k)))
    W = int((w + 2 * pad) * SC * esc); H = int((h + 2 * pad) * SC * esc)
    c = c.resize((W, H), Image.LANCZOS)
    out = Image.new('RGBA', (W + 80, H + 80), (0, 0, 0, 0))
    sh = Image.new('L', out.size, 0); ImageDraw.Draw(sh).rounded_rectangle([40, 52, 40 + W, 52 + H], 30, fill=170)
    out.paste(Image.new('RGBA', out.size, (0, 10, 12, 255)), (0, 0), sh.filter(ImageFilter.GaussianBlur(20)))
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, W - 1, H - 1], 26, fill=255)
    out.paste(c, (40, 40), m)
    ImageDraw.Draw(out).rounded_rectangle([40, 40, 40 + W - 1, 40 + H - 1], 26, outline=MINT + (255,), width=4)
    return out
def salta(fr, nome, box, t, t0, alvo, esc=1.3, dur_in=0.28):
    """Recorte nasce no lugar dele na tela e voa até 'alvo' (centro), maior, com sombra."""
    a = (t - t0) / dur_in
    if a <= 0: return
    im = recorte(nome, tuple(box), esc)
    k = back(a, 2.2); s = 0.55 + 0.45 * k
    sp = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.BILINEAR)
    if a < 1: sp.putalpha(sp.getchannel('A').point(lambda v: int(v * cl(a * 2.5))))
    bob = 6 * math.sin((t - t0) * 3)
    fr.alpha_composite(sp, (int(alvo[0] - sp.width / 2), int(alvo[1] - sp.height / 2 + bob)))

# ---------------- toque do dedo
def toque(fr, x, y, t, t0):
    a = (t - t0) / 0.45
    if a < 0 or a > 1: return
    lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    r = 22 + 70 * eout(a); al = int(255 * (1 - a))
    d.ellipse([x - r, y - r, x + r, y + r], outline=WHITE + (al,), width=6)
    r2 = 26 * (1 - 0.3 * a); d.ellipse([x - r2, y - r2, x + r2, y + r2], fill=WHITE + (int(170 * (1 - a)),))
    fr.alpha_composite(lay)

# ---------------- texto cinético (palavra por palavra, trecho *destacado* em bloco coral)
def partes(l):
    out, on = [], False
    for p in l.split('*'):
        if p: out.append((p, on))
        on = not on
    return out
@lru_cache(maxsize=128)
def palavras(texto, tam, cor_dest=CORAL):
    f = font('k', tam); tmp = ImageDraw.Draw(Image.new('RGB', (4, 4))); lh = int(tam * 1.13); res = []
    linhas = texto.split('\n')
    for li, linha in enumerate(linhas):
        ws = []
        for txt, dest in partes(linha):
            if dest: ws.append((txt.strip(), True))
            else: ws += [(w, False) for w in txt.split(' ') if w]
        esp = tmp.textlength(' ', font=f); larg = sum(tmp.textlength(w, font=f) + (28 if d else 0) for w, d in ws) + esp * (len(ws) - 1)
        x = (OW - larg) / 2
        for w, dest in ws:
            tw = tmp.textlength(w, font=f) + (28 if dest else 0)
            im = Image.new('RGBA', (int(tw) + 40, lh + 46), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
            if dest: d.rounded_rectangle([20, 16, 20 + tw, lh + 20], 20, fill=cor_dest + (255,))
            sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).text((20 + (14 if dest else 0), 16 + 5), w, font=f, fill=(0, 0, 0, 130))
            im = Image.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)), im)
            ImageDraw.Draw(im).text((20 + (14 if dest else 0), 14), w, font=f, fill=WHITE)
            res.append((im, int(x) - 20, li * lh - 14))
            x += tw + esp
    return res, len(linhas) * lh
def texto(fr, txt, t, y, tam=88, atraso=0.0, passo=0.05, estilo='pop', cor_dest=CORAL):
    ps, alt = palavras(txt, tam, cor_dest)
    for i, (im, x, yy) in enumerate(ps):
        a = (t - atraso - i * passo) / 0.24
        if a <= 0: continue
        if estilo == 'sobe':  # sobe de trás de uma máscara
            k = eout5(a); dy = int((1 - k) * 70); sp = im.copy()
            if a < 1: sp.putalpha(sp.getchannel('A').point(lambda v: int(v * cl(a * 1.8))))
            fr.alpha_composite(sp, (x, int(y + yy + dy)))
        else:
            s = 0.55 + 0.45 * back(a); w, h = im.size
            sp = im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.BILINEAR) if abs(s - 1) > 0.01 else im
            if a < 1: sp = sp.copy(); sp.putalpha(sp.getchannel('A').point(lambda v: int(v * cl(a * 1.8))))
            fr.alpha_composite(sp, (int(x + (w - sp.width) / 2), int(y + yy + (h - sp.height) / 2)))
    return alt
@lru_cache(maxsize=1)
def faixa_topo():
    g = Image.new('RGBA', (OW, 520), (0, 0, 0, 0)); d = ImageDraw.Draw(g)
    for y in range(520):
        a = 1.0 if y < 330 else max(0.0, 1 - (y - 330) / 190); d.line([0, y, OW, y], fill=(4, 24, 27, int(235 * a)))
    return g
def legenda(fr, txt, t, sub=None):
    fr.alpha_composite(faixa_topo())
    alt = texto(fr, txt, t, 118, 84, atraso=0.04, passo=0.045)
    if sub:
        a = cl((t - 0.35) / 0.25)
        if a > 0:
            d = ImageDraw.Draw(fr); f = font('s', 38); w = d.textlength(sub, font=f)
            d.text(((OW - w) / 2, 118 + alt + 16 + 14 * (1 - a)), sub, font=f, fill=(190, 236, 222, int(255 * a)))

# ---------------- logo e brilho
@lru_cache(maxsize=4)
def logo(tam):
    im = Image.open(B + 'icon-512.png').convert('RGBA').resize((tam, tam), Image.LANCZOS)
    m = Image.new('L', (tam, tam), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, tam - 1, tam - 1], int(tam * 0.23), fill=255)
    o = Image.new('RGBA', (tam, tam), (0, 0, 0, 0)); o.paste(im, (0, 0), m); return o
def brilho(fr, box, t, t0, dur=0.55):
    a = (t - t0) / dur
    if a <= 0 or a >= 1: return
    x0, y0, x1, y1 = box; w = x1 - x0
    lay = Image.new('L', fr.size, 0); d = ImageDraw.Draw(lay)
    cx = x0 - 200 + (w + 400) * ease(a)
    d.polygon([(cx - 60, y0), (cx + 40, y0), (cx - 60 + 100 - 160, y1), (cx - 60 - 160, y1)], fill=120)
    lay = lay.filter(ImageFilter.GaussianBlur(18))
    fr.alpha_composite(Image.merge('RGBA', (Image.new('L', fr.size, 255),) * 3 + (lay,)))

# ================= CENAS =================
M = META
def bx(nome, k): return M[nome]['boxes'][k]

def c_gancho1(t, d, T):
    fr = fundo(T, (20, 60, 70))
    # organograma desfocado ao fundo
    bgimg = org_fundo(); a = cl(t / 0.3)
    fr.alpha_composite(bgimg, (0, int(380 - 40 * t)))
    dx = int(14 * math.sin(t * 70) * max(0, 1 - t / 0.3))
    lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); texto(lay, 'Sua rede\n*cresce.*', t, 700, 150, 0.0, 0.11)
    fr.alpha_composite(lay, (dx, 0)); return fr
@lru_cache(maxsize=1)
def org_fundo():
    im = Image.open(CAP + 'rede_pan_024.jpg').convert('RGB').crop((0, 260, 780, 1450)).resize((OW, int(OW * 1190 / 780)))
    im = im.filter(ImageFilter.GaussianBlur(7)).convert('RGBA')
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).ellipse([-200, 180, im.width + 200, im.height - 180], fill=70); im.putalpha(m.filter(ImageFilter.GaussianBlur(120))); return im
def c_gancho2(t, d, T):
    fr = fundo(T, (20, 60, 70)); fr.alpha_composite(org_fundo(), (0, 320))
    texto(fr, 'Mas você sabe\nquem está\n*vendendo?*', t, 560, 124, 0.0, 0.07); return fr
def c_dor(txt):
    def f(t, d, T):
        fr = fundo(T, (70, 30, 30))
        dx = int(10 * math.sin(t * 80) * max(0, 1 - t / 0.2))
        lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); alt = texto(lay, txt, t, 0, 132, 0.0, 0.0)
        y = (OH - alt) / 2 - 40
        fr.alpha_composite(lay, (dx, int(y)))
        a = cl((t - 0.25) / 0.18)  # risco
        if a > 0 and txt != 'Chega.':
            ps, _ = palavras(txt, 132); x0 = min(p[1] for p in ps) + 20; x1 = max(p[1] + p[0].width for p in ps) - 20
            yy = y + alt / 2 - 10; ImageDraw.Draw(fr).line([x0, yy, x0 + (x1 - x0) * eout(a), yy], fill=CORAL + (255,), width=16)
        return fr
    return f
def c_revela(t, d, T):
    fr = fundo(T)
    a = back(t / 0.4, 2.0); tam = 300
    lg = logo(tam).resize((max(1, int(tam * a)), max(1, int(tam * a))), Image.BILINEAR)
    fr.alpha_composite(lg, (int((OW - lg.width) / 2), int(640 - lg.height / 2)))
    brilho(fr, (390, 490, 690, 790), t, 0.45)
    texto(fr, 'Lucra', t, 840, 170, 0.18, 0.0, 'sobe')
    texto(fr, 'Sua rede *no controle.*', t, 1070, 66, 0.55, 0.06, 'sobe', SEA)
    return fr
def c_app(nome, leg, sub=None, salto=None, toques=(), zoom=(1.0, 1.07), serie=None, y=1150):
    def f(t, d, T):
        fr = fundo(T)
        if serie:
            fs = M[serie]['frames']; i = min(len(fs) - 1, int(ease(cl((t - 0.2) / max(0.5, d - 0.5))) * (len(fs) - 1)))
            spr = celular(serie + str(i), Image.open(fs[i]).convert('RGB'))
        else: spr = celular(nome)
        P, s = coloca_cel(fr, spr, t, d, y, zoom)
        for (tx, ty, t0) in toques:
            px, py = P(tx, ty); toque(fr, px, py, t, t0)
        if salto:
            for (n2, box, t0, alvo, esc) in salto: salta(fr, n2, box, t, t0, alvo, esc)
        legenda(fr, leg, t, sub)
        return fr
    return f
def c_aviso(t, d, T):
    fr = fundo(T)
    P, s = coloca_cel(fr, celular('bloqueio', tela_bloqueio()), t, d, 1150, (1.0, 1.04))
    a = (t - 0.35) / 0.3
    if a > 0:
        n = notif(); k = min(1, back(a, 2.0)); esc = 1.18
        n2 = n.resize((int(n.width * esc), int(n.height * esc)), Image.BILINEAR)
        if a < 1: n2.putalpha(n2.getchannel('A').point(lambda v: int(v * cl(a * 2))))
        fr.alpha_composite(n2, (int((OW - n2.width) / 2), int(1000 - 260 * (1 - k))))
    legenda(fr, 'Aviso *às 8h*\nno seu celular', t, 'quem vence hoje e quem atrasou')
    return fr
@lru_cache(maxsize=1)
def tela_bloqueio():
    im = Image.new('RGB', (780, 1688)); d = ImageDraw.Draw(im)
    for y in range(1688):
        t = y / 1688; d.line([0, y, 780, y], fill=(int(22 + 30 * t), int(48 + 30 * t), int(80 - 10 * t)))
    f = font('s', 36); s = 'quarta-feira, 10 de dezembro'; d.text(((780 - d.textlength(s, font=f)) / 2, 200), s, font=f, fill=(235, 240, 240))
    f = font('b', 190); s = '08:00'; d.text(((780 - d.textlength(s, font=f)) / 2, 250), s, font=f, fill=WHITE)
    return im
@lru_cache(maxsize=1)
def notif():
    w, h = 820, 300
    im = Image.new('RGBA', (w + 40, h + 40), (0, 0, 0, 0))
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle([20, 30, w + 20, h + 30], 46, fill=(0, 0, 0, 140))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(14))); d = ImageDraw.Draw(im)
    d.rounded_rectangle([20, 20, w + 20, h + 20], 46, fill=(250, 248, 244, 252))
    im.alpha_composite(logo(84), (52, 52))
    d.text((156, 58), 'LUCRA', font=font('b', 30), fill=(90, 100, 100)); d.text((w - 70, 58), 'agora', font=font('m', 28), fill=(120, 130, 130))
    d.text((156, 98), 'Tem pagamento vencendo hoje', font=font('x', 38), fill=INK)
    d.text((52, 168), 'Vence hoje: Gabriela Pires (R$ 133,26)', font=font('m', 32), fill=(40, 50, 52))
    d.text((52, 214), '2 parcelas vencidas: R$ 252,64 · Natália', font=font('m', 32), fill=(40, 50, 52))
    d.text((52, 258), 'Toque para abrir a cobrança', font=font('s', 28), fill=CORAL)
    return im
def c_pilha(t, d, T):
    fr = fundo(T)
    ws = [('Rede.', SEA), ('Prospecção.', CORAL), ('Vendas.', (40, 120, 200)), ('Cobrança.', (150, 90, 200))]
    y = 560
    for i, (w, c) in enumerate(ws):
        t0 = i * 0.5
        if t < t0: continue
        a = (t - t0) / 0.22; atual = (i == min(3, int(t / 0.5)))
        ps, alt = palavras('*' + w + '*', 120, c if atual else (40, 70, 72))
        for im, x, yy in ps:
            s = 0.6 + 0.4 * back(a); sp = im.resize((int(im.width * s), int(im.height * s)), Image.BILINEAR)
            fr.alpha_composite(sp, (int(x + (im.width - sp.width) / 2), int(y + yy + (im.height - sp.height) / 2)))
        y += 170
    texto(fr, 'Tudo em *um app.*', t, 1300, 80, 1.75, 0.06, 'sobe', GOLD)
    return fr
def c_cta(t, d, T):
    fr = fundo(T)
    a = back(t / 0.4, 2.0); tam = 240
    lg = logo(tam).resize((max(1, int(tam * a)), max(1, int(tam * a))), Image.BILINEAR)
    fr.alpha_composite(lg, (int((OW - lg.width) / 2), int(470 - lg.height / 2)))
    brilho(fr, (420, 350, 660, 590), t, 0.5)
    texto(fr, 'Lucra', t, 630, 150, 0.15, 0.0, 'sobe')
    texto(fr, 'Sua rede *no controle.*', t, 830, 68, 0.45, 0.06, 'sobe', SEA)
    c = cl((t - 1.1) / 0.3)
    if c > 0:
        k = back(c); f = font('k', 58); s = 'Peça seu acesso'; d0 = ImageDraw.Draw(fr)
        tw = d0.textlength(s, font=f); pw, ph = (tw + 140) * k, 128 * k; pul = 1 + 0.035 * math.sin((t - 1.1) * 7)
        cx, cy = OW / 2, 1120
        lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle([cx - pw / 2 * pul, cy - ph / 2 * pul, cx + pw / 2 * pul, cy + ph / 2 * pul], 64, fill=CORAL + (255,))
        if c > 0.5: ld.text((cx - tw / 2, cy - 36), s, font=f, fill=WHITE)
        fr.alpha_composite(lay)
        brilho(fr, (int(cx - pw / 2), int(cy - ph / 2), int(cx + pw / 2), int(cy + ph / 2)), t, 1.9, 0.5)
        f2 = font('s', 38); s2 = 'Rede · Prospecção · Vendas · Cobrança'
        d0.text(((OW - d0.textlength(s2, font=f2)) / 2, 1240), s2, font=f2, fill=(190, 230, 220, int(255 * c)))
    return fr

# lugares de destaque (centro do recorte) e cenas
L, R_ = 300, 780
CENAS = [
    ('h1', 1.5, c_gancho1), ('h2', 1.5, c_gancho2),
    ('p1', 0.75, c_dor('Planilha.')), ('p2', 0.75, c_dor('Caderno.')), ('p3', 0.75, c_dor('Grupo lotado\nno WhatsApp.')), ('p4', 0.75, c_dor('Chega.')),
    ('rv', 2.0, c_revela),
    ('r1', 2.5, c_app('rede_top', 'Sua rede *inteira*\nna palma da mão', None,
        salto=[('rede_top', tuple(bx('rede_top', 'pills')), 0.55, (OW / 2, 1460), 1.45)])),
    ('r2', 3.0, c_app(None, 'Cada consultora\nno *organograma*', 'arraste e veja a rede toda', serie='rede_pan', zoom=(1.02, 1.12))),
    ('r3', 2.5, c_app('rede_pessoa', 'Toque e veja\no *avanço dela*', None,
        salto=[('rede_pessoa', tuple(bx('rede_pessoa', 'meta')), 0.45, (OW / 2, 1520), 1.55),
               ('rede_pessoa', (18, 414, 160, 23), 0.75, (OW / 2, 1660), 1.6)], toques=[(195, 300, 0.12)])),
    ('r4', 2.0, c_app('rede_resumo', 'Quem está *ativa*.\nQuem precisa de você.', None,
        salto=[('rede_resumo', tuple(bx('rede_resumo', 'ativas')), 0.35, (R_, 1430), 1.5),
               ('rede_resumo', tuple(bx('rede_resumo', 'media')), 0.6, (L, 1640), 1.5)])),
    ('r5', 2.0, c_app('carreira_ev', 'Seus *pontos* e\nsua graduação', None,
        salto=[('carreira_ev', tuple(bx('carreira_ev', 'vq')), 0.4, (R_ - 30, 1500), 1.55)])),
    ('s1', 2.5, c_app('busca1', 'Ache clientes\n*na sua cidade*', 'barbearias, salões, academias…',
        salto=[('busca1', tuple(bx('busca1', 'barb')), 0.45, (L + 20, 1480), 1.9)], toques=[(190, 184, 0.15), (195, 707, 1.6)])),
    ('s2', 2.5, c_app(None, 'Empresas reais,\n*com WhatsApp*', None, serie='busca_res',
        salto=[('busca_res0', tuple(bx('busca_res0', 'item')), 0.7, (OW / 2, 1560), 1.3)])),
    ('s3', 2.5, c_app('busca_cons', 'E novas *consultoras*\npara a sua equipe', None,
        salto=[('busca_cons', tuple(bx('busca_cons', 'item')), 0.5, (OW / 2, 1540), 1.2)])),
    ('v1', 2.0, c_app('conferir', 'Mensagem pronta.\n*Um toque.*', None, toques=[(110, 756, 0.9)], zoom=(1.0, 1.1))),
    ('v2', 2.0, c_app('clientes', 'Atrasou?\nFica em *vermelho.*', None,
        salto=[('clientes', tuple(bx('clientes', 'banner')), 0.4, (OW / 2, 1500), 1.35)])),
    ('v3', 2.0, c_aviso),
    ('st', 2.5, c_pilha),
    ('cta', 3.0, c_cta),
]
INICIO = {}; acc = 0.0
for cid, dur, _ in CENAS: INICIO[cid] = acc; acc += dur
TOTAL = acc

def whip(fr, i, n_in=5):
    """Entrada em whip-pan: desliza de lado com rastro de movimento."""
    if i >= n_in: return fr
    a = i / n_in; dx = int(380 * (1 - eout(a))); k = max(1, int(30 * (1 - a)))
    small = fr.resize((max(1, OW // k), OH), Image.BILINEAR).resize((OW, OH), Image.BILINEAR)
    out = Image.new('RGB', (OW, OH), DEEP); out.paste(small, (dx, 0))
    return out

def render(cid, dur, fn):
    n = int(round(dur * FPS)); tmp = f'{SEG}{cid}.tmp.mp4'
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OW}x{OH}', '-r', str(FPS), '-i', '-',
                          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', tmp], stdin=subprocess.PIPE)
    for i in range(n):
        t = i / FPS
        fr = fn(t, dur, INICIO[cid] + t).convert('RGB')
        if cid not in ('h1',) and cid[0] not in 'p' and cid != 'rv': fr = whip(fr, i)
        if cid[0] == 'p' and i < 2: fr = Image.blend(fr, Image.new('RGB', fr.size, (255, 255, 255)), 0.5 if i == 0 else 0.2)
        if cid == 'rv' and i < 3: fr = Image.blend(fr, Image.new('RGB', fr.size, (255, 255, 255)), [0.85, 0.45, 0.15][i])
        p.stdin.write(fr.tobytes())
    p.stdin.close(); p.wait()
    if p.returncode == 0: os.replace(tmp, f'{SEG}{cid}.mp4')

if __name__ == '__main__':
    arg = sys.argv[1:]
    if arg[:1] == ['prova']:
        for cid, dur, fn in CENAS:
            if len(arg) > 1 and cid not in arg[1:]: continue
            fr = fn(dur * 0.72, dur, INICIO[cid] + dur * 0.72).convert('RGB'); fr.resize((432, 768)).save(f'{B}prova_{cid}.jpg', quality=85)
        print('total', TOTAL); sys.exit()
    for cid, dur, fn in CENAS:
        if arg and cid not in arg: continue
        render(cid, dur, fn); print(cid, dur, flush=True)
    json.dump({'inicio': INICIO, 'total': TOTAL, 'ordem': [c[0] for c in CENAS]}, open(B + 'tempos.json', 'w'))
    print('total', TOTAL)
