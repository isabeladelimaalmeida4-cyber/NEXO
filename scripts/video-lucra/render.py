"""Vídeo de 40 s do App Atlântica: cortes rápidos, narração, 1080x1920, 30 fps.
Uso: python3 render.py [cena ...]   (sem argumento: todas)"""
import json, math, os, subprocess, sys
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OW, OH, FPS = 1080, 1920, 30
BASE = '/home/claude/ad/'
CAP = BASE + 'cap/'
SEG = BASE + 'seg/'
os.makedirs(SEG, exist_ok=True)
META = json.load(open(BASE + 'meta.json'))
ROT = {s['id']: s for s in json.load(open(BASE + 'roteiro.json'))}
FI = '/usr/share/fonts/opentype/inter/'
F = {'r': 'Inter-Regular.otf', 'm': 'Inter-Medium.otf', 's': 'Inter-SemiBold.otf', 'b': 'Inter-Bold.otf',
     'x': 'Inter-ExtraBold.otf', 'k': 'Inter-Black.otf', 'd': 'InterDisplay-Bold.otf', 'dk': 'InterDisplay-Black.otf'}
@lru_cache(maxsize=None)
def font(w, s):
    p = FI + F[w]
    if not os.path.exists(p): p = FI + F['x']
    return ImageFont.truetype(p, s)

TEAL = (11, 79, 84); DEEP = (6, 40, 43); SEA = (31, 138, 131); CORAL = (232, 98, 66); GOLD = (244, 196, 92)
WHITE = (255, 255, 255); SAND = (247, 243, 234); INK = (20, 32, 33)

def clamp(a): return max(0.0, min(1.0, a))
def ease(a): a = clamp(a); return a * a * (3 - 2 * a)
def eout(a): a = clamp(a); return 1 - (1 - a) ** 3
def back(a):  # passa um pouco e volta (pop)
    a = clamp(a); c = 1.9; return 1 + (c + 1) * (a - 1) ** 3 + c * (a - 1) ** 2

# ---------- fundo
@lru_cache(maxsize=4)
def fundo(tom='teal'):
    bg = Image.new('RGB', (OW, OH)); d = ImageDraw.Draw(bg)
    for y in range(OH):
        t = y / OH
        if tom == 'teal': c = (int(10 + 4 * t), int(70 - 30 * t), int(74 - 30 * t))
        else: c = (int(16 - 6 * t), int(24 - 8 * t), int(26 - 8 * t))
        d.line([0, y, OW, y], fill=c)
    glow = Image.new('L', (OW, OH), 0); gd = ImageDraw.Draw(glow)
    gd.ellipse([-350, -300, 850, 800], fill=80 if tom == 'teal' else 40); gd.ellipse([450, 1250, 1500, 2300], fill=60 if tom == 'teal' else 30)
    glow = glow.filter(ImageFilter.GaussianBlur(150))
    return Image.composite(Image.new('RGB', (OW, OH), SEA if tom == 'teal' else (40, 70, 72)), bg, glow)

# ---------- celular
SW, SH = 640, 1385
SCALE = SW / 390
BZ = 14
_CEL = {}
def celular(img):
    k = img if isinstance(img, str) else id(img)
    if k not in _CEL: _CEL[k] = _celular(img)
    return _CEL[k]
def _celular(img):
    """Sprite RGBA do celular com a tela dentro (moldura + sombra)."""
    pad = 60
    W, H = SW + 2 * BZ + 2 * pad, SH + 2 * BZ + 2 * pad
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sh = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh).rounded_rectangle([pad + 8, pad + 26, W - pad + 8, H - pad + 30], 76, fill=170)
    out.paste(Image.new('RGBA', (W, H), (0, 12, 14, 255)), (0, 0), sh.filter(ImageFilter.GaussianBlur(26)))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle([pad, pad, W - pad, H - pad], 74, fill=(14, 22, 24, 255))
    d.rounded_rectangle([pad + 3, pad + 3, W - pad - 3, H - pad - 3], 71, outline=(64, 78, 80, 255), width=3)
    tela = img if isinstance(img, Image.Image) else Image.open(CAP + img + '.jpg').convert('RGB').resize((SW, SH), Image.LANCZOS)
    m = Image.new('L', (SW, SH), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, SW - 1, SH - 1], 58, fill=255)
    out.paste(tela, (pad + BZ, pad + BZ), m)
    return out, pad + BZ  # sprite e deslocamento da tela dentro dele

# ---------- título com *destaque*
def partes(linha):
    out = []; on = False
    for i, p in enumerate(linha.split('*')):
        if p: out.append((p, on))
        on = not on
    return out

@lru_cache(maxsize=64)
def titulo_palavras(texto, tam):
    """Lista de (sprite, x, y) por palavra, para animar uma a uma."""
    f = font('k', tam); tmp = ImageDraw.Draw(Image.new('RGB', (4, 4)))
    lh = int(tam * 1.12); linhas = texto.split('\n'); res = []
    y0 = 0
    for li, linha in enumerate(linhas):
        palavras = []
        for txt, dest in partes(linha):
            if dest: palavras.append((txt.strip(), True)); continue   # trecho destacado vira um bloco só
            for w in txt.split(' '):
                if w: palavras.append((w, dest))
        esp = tmp.textlength(' ', font=f)
        larg = sum(tmp.textlength(w, font=f) for w, _ in palavras) + esp * (len(palavras) - 1)
        x = (OW - larg) / 2
        for w, dest in palavras:
            tw = tmp.textlength(w, font=f)
            im = Image.new('RGBA', (int(tw) + 40, lh + 40), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
            if dest:
                d.rounded_rectangle([6, 14, tw + 34, lh + 18], 18, fill=CORAL + (255,))
            # sombra leve
            sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).text((20, 14 + 4), w, font=f, fill=(0, 0, 0, 110))
            im = Image.alpha_composite(sh.filter(ImageFilter.GaussianBlur(5)), im)
            ImageDraw.Draw(im).text((20, 12), w, font=f, fill=WHITE)
            res.append((im, int(x) - 20, y0 + li * lh - 12))
            x += tw + esp + (14 if dest else 0)
    return res, len(linhas) * lh

def desenha_titulo(fr, texto, t, y, tam=84, atraso=0.0, passo=0.06):
    pal, _ = titulo_palavras(texto, tam)
    for i, (im, x, yy) in enumerate(pal):
        a = (t - atraso - i * passo) / 0.22
        if a <= 0: continue
        s = 0.6 + 0.4 * back(a); al = clamp(a * 1.6)
        w, h = im.size
        sp = im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.BILINEAR) if abs(s - 1) > 0.01 else im
        if al < 1:
            sp = sp.copy(); sp.putalpha(sp.getchannel('A').point(lambda v: int(v * al)))
        fr.alpha_composite(sp, (int(x + (w - sp.width) / 2), int(y + yy + (h - sp.height) / 2)))

# ---------- anel pulsante em volta de um ponto da tela
def anel(fr, box, t, ini=0.35, cor=CORAL):
    if box is None or t < ini: return
    x, y, w, h = box; a = (t - ini)
    k = eout(a / 0.3)
    pul = 0.5 + 0.5 * math.sin(a * 7)
    lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    g = 10 + 6 * pul
    d.rounded_rectangle([x - g, y - g, x + w + g, y + h + g], 26, outline=cor + (int(255 * k),), width=7)
    d.rounded_rectangle([x - g - 9, y - g - 9, x + w + g + 9, y + h + g + 9], 32, outline=cor + (int(90 * k * (1 - pul * 0.6)),), width=5)
    fr.alpha_composite(lay)

@lru_cache(maxsize=1)
def faixa_titulo():
    g = Image.new('RGBA', (OW, 500), (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
    for yy in range(500):
        a = 1.0 if yy < 360 else max(0.0, 1 - (yy - 360) / 140)
        gd.line([0, yy, OW, yy], fill=(8, 50, 54, int(250 * a)))
    return g

# ---------- cena com o app
def cena_app(t, dur, tela, titulo, foco=None, zoom=1.0, anel_box=None, tom='teal', extra=None, alvo_y=1200, zoom_ini=0.45):
    fr = fundo(tom).copy().convert('RGBA')
    spr, off = celular(tela) if isinstance(tela, str) else _celular(tela)
    # entrada: sobe e aparece; depois a câmera aproxima e leva o ponto de foco para o meio
    e = eout(t / 0.28)
    w, h = spr.size
    sc0 = (0.94 + 0.06 * e) * (1 + 0.02 * t / dur)
    c0 = (OW / 2, 470 + SH / 2 + 40 * (1 - e))
    if foco and zoom > 1:
        pf = (off + (foco[0] + foco[2] / 2) * SCALE - w / 2, off + (foco[1] + foco[3] / 2) * SCALE - h / 2)
        c1 = (OW / 2 - pf[0] * zoom, alvo_y - pf[1] * zoom)
        k = ease((t - zoom_ini) / max(0.4, min(1.1, dur * 0.45)))
        sc = sc0 + (zoom - sc0) * k
        cx = c0[0] + (c1[0] - c0[0]) * k; cy = c0[1] + (c1[1] - c0[1]) * k
    else:
        sc = sc0; cx, cy = c0
    sp = spr.resize((int(w * sc), int(h * sc)), Image.BILINEAR)
    if e < 1:
        sp.putalpha(sp.getchannel('A').point(lambda v: int(v * clamp(e * 1.4))))
    x0, y0 = int(cx - sp.width / 2), int(cy - sp.height / 2)
    fr.alpha_composite(sp, (x0, y0))
    if anel_box:
        bx, by, bw, bh = anel_box
        anel(fr, (x0 + (off + bx * SCALE) * sc, y0 + (off + by * SCALE) * sc, bw * SCALE * sc, bh * SCALE * sc), t)
    if extra: extra(fr, t)
    # faixa escura atrás do título para leitura quando o celular sobe
    fr.alpha_composite(faixa_titulo())
    desenha_titulo(fr, titulo, t, 120, 84, atraso=0.05)
    return fr

# ---------- cenas só de texto
def cena_texto(t, dur, texto, tam=110, sub=None, risco=False):
    fr = fundo('escuro').copy().convert('RGBA')
    _, alt = titulo_palavras(texto, tam)
    y = (OH - alt) / 2 - 60
    # tremidinha no começo
    dx = int(10 * math.sin(t * 60) * max(0, 1 - t / 0.25))
    lay = Image.new('RGBA', fr.size, (0, 0, 0, 0))
    desenha_titulo(lay, texto, t, y, tam, atraso=0.02, passo=0.09)
    fr.alpha_composite(lay, (dx, 0))
    if sub:
        a = clamp((t - 0.8) / 0.3)
        if a > 0:
            f = font('s', 44); d = ImageDraw.Draw(fr)
            tw = d.textlength(sub, font=f)
            d.text(((OW - tw) / 2, y + alt + 50), sub, font=f, fill=(200, 226, 222, int(255 * a)))
    return fr

# ---------- logo
@lru_cache(maxsize=2)
def logo(tam):
    im = Image.open('/home/claude/nexo/atlantica-app/icon-512.png').convert('RGBA').resize((tam, tam), Image.LANCZOS)
    m = Image.new('L', (tam, tam), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, tam - 1, tam - 1], int(tam * 0.23), fill=255)
    out = Image.new('RGBA', (tam, tam), (0, 0, 0, 0)); out.paste(im, (0, 0), m)
    return out

def cena_logo(t, dur):
    fr = fundo('teal').copy().convert('RGBA')
    a = back(t / 0.35); tam = 300
    lg = logo(tam).resize((max(1, int(tam * a)), max(1, int(tam * a))), Image.BILINEAR)
    fr.alpha_composite(lg, (int((OW - lg.width) / 2), int(600 - lg.height / 2)))
    desenha_titulo(fr, 'Lucra', t, 820, 130, atraso=0.25, passo=0.07)
    b = clamp((t - 0.7) / 0.3)
    if b > 0:
        d = ImageDraw.Draw(fr); f = font('b', 46); s = 'VENDAS · CLIENTES · EQUIPE'
        tw = d.textlength(s, font=f)
        d.rounded_rectangle([(OW - tw) / 2 - 30, 995, (OW + tw) / 2 + 30, 1071], 38, fill=GOLD + (int(255 * b),))
        d.text(((OW - tw) / 2, 1009), s, font=f, fill=DEEP + (int(255 * b),))
    return fr

# ---------- tela de bloqueio com o aviso chegando
@lru_cache(maxsize=1)
def tela_bloqueio():
    im = Image.new('RGB', (SW, SH)); d = ImageDraw.Draw(im)
    for y in range(SH):
        t = y / SH; d.line([0, y, SW, y], fill=(int(30 + 40 * t), int(60 + 20 * t), int(90 - 10 * t)))
    g = Image.new('L', (SW, SH), 0); ImageDraw.Draw(g).ellipse([-200, 700, 800, 1700], fill=120)
    im = Image.composite(Image.new('RGB', (SW, SH), (232, 98, 66)), im, g.filter(ImageFilter.GaussianBlur(160)))
    d = ImageDraw.Draw(im)
    f = font('s', 30); s = 'quarta-feira, 9 de dezembro'; d.text(((SW - d.textlength(s, font=f)) / 2, 150), s, font=f, fill=(235, 240, 240))
    f = font('b', 150); s = '08:00'; d.text(((SW - d.textlength(s, font=f)) / 2, 190), s, font=f, fill=WHITE)
    return im

def notif_card():
    w, h = 548, 236
    im = Image.new('RGBA', (w + 40, h + 40), (0, 0, 0, 0))
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle([20, 28, w + 20, h + 28], 40, fill=(0, 0, 0, 120))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(12)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([20, 20, w + 20, h + 20], 40, fill=(250, 248, 244, 250))
    im.alpha_composite(logo(64), (46, 46))
    d.text((126, 50), 'LUCRA', font=font('b', 24), fill=(90, 100, 100))
    d.text((w - 50, 50), 'agora', font=font('m', 24), fill=(120, 130, 130))
    d.text((126, 82), 'Tem pagamento vencendo hoje', font=font('x', 28), fill=INK)
    d.text((46, 136), 'Vence hoje: Gabriela Pires (R$ 133,26)', font=font('m', 25), fill=(40, 50, 52))
    d.text((46, 172), '2 parcelas vencidas: R$ 252,64 · Natália', font=font('m', 25), fill=(40, 50, 52))
    d.text((46, 208), 'Toque para abrir a cobrança', font=font('s', 22), fill=CORAL)
    return im
NOTIF = None

NX = (SW - 548) // 2 - 20
def tela_aviso(t):
    global NOTIF
    if NOTIF is None: NOTIF = notif_card()
    im = tela_bloqueio().copy().convert('RGBA')
    a = (t - 0.4) / 0.35
    if a > 0:
        k = min(1.0, back(a)); n = NOTIF
        if a < 1:
            n = n.copy(); n.putalpha(n.getchannel('A').point(lambda v: int(v * clamp(a * 2))))
        im.alpha_composite(n, (NX, int(450 - 280 * (1 - k))))
    return im.convert('RGB')

def cena_aviso(t, dur):
    foco = [(NX + 20) / SCALE, 470 / SCALE, 548 / SCALE, 236 / SCALE]
    return cena_app(t, dur, tela_aviso(t), 'Aviso *todo dia*\nno seu celular', foco=foco, zoom=1.55, alvo_y=1150, zoom_ini=0.95)

def cena_final(t, dur):
    fr = fundo('teal').copy().convert('RGBA')
    a = back(t / 0.35); tam = 240
    lg = logo(tam).resize((max(1, int(tam * a)), max(1, int(tam * a))), Image.BILINEAR)
    fr.alpha_composite(lg, (int((OW - lg.width) / 2), int(430 - lg.height / 2)))
    desenha_titulo(fr, 'Menos papel.\n*Mais vendas.*', t, 640, 104, atraso=0.15, passo=0.12)
    b = clamp((t - 1.5) / 0.35)
    d = ImageDraw.Draw(fr)
    if b > 0:
        f = font('b', 50); s = 'Lucra: seu negócio na palma da mão'
        tw = d.textlength(s, font=f)
        d.text(((OW - tw) / 2, 960 + 30 * (1 - b)), s, font=f, fill=(220, 240, 236, int(255 * b)))
    c = clamp((t - 2.1) / 0.3)
    if c > 0:
        k = back(c); f = font('k', 54); s = 'Peça seu acesso'
        tw = d.textlength(s, font=f); pw, ph = (tw + 120) * k, 120 * k
        cx, cy = OW / 2, 1180
        lay = Image.new('RGBA', fr.size, (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
        pul = 1 + 0.03 * math.sin((t - 2.1) * 6)
        ld.rounded_rectangle([cx - pw / 2 * pul, cy - ph / 2 * pul, cx + pw / 2 * pul, cy + ph / 2 * pul], 60, fill=CORAL + (255,))
        if c > 0.5: ld.text((cx - tw / 2, cy - 34), s, font=f, fill=WHITE)
        fr.alpha_composite(lay)
        f2 = font('s', 36); s2 = 'Funciona no celular e no computador'
        d.text(((OW - d.textlength(s2, font=f2)) / 2, 1290), s2, font=f2, fill=(190, 222, 216, int(255 * c)))
    return fr

# ---------- roteiro visual
M = META
CENAS = [
    ('s01', lambda t, d: cena_texto(t, d, 'Ainda anota\nsuas vendas no\n*caderno*?', 112)),
    ('s02', lambda t, d: cena_texto(t, d, 'Cliente esquecido\né *dinheiro perdido*', 96)),
    ('s03', cena_logo),
    ('s04', lambda t, d: cena_app(t, d, 'inicio', 'Seu mês inteiro\nem *uma tela*', foco=M['inicio']['hero'], zoom=1.3, anel_box=M['inicio']['hero'])),
    ('s05', lambda t, d: cena_app(t, d, 'busca_res', 'Clientes novos\n*na sua cidade*', foco=[16, 150, 358, 330], zoom=1.4)),
    ('s06', lambda t, d: cena_app(t, d, 'conferir', 'Mensagem *pronta*\npro WhatsApp', foco=M['conferir']['msg'], zoom=1.45, anel_box=M['conferir']['go'])),
    ('s07', lambda t, d: cena_app(t, d, 'novavenda', 'Venda anotada\nem *segundos*', foco=[16, 400, 358, 330], zoom=1.35)),
    ('s08', lambda t, d: cena_app(t, d, 'clientes', 'Atrasou?\nFica em *vermelho*', foco=M['clientes']['venc'], zoom=1.45, anel_box=M['clientes']['banner'])),
    ('s09', cena_aviso),
    ('s10', lambda t, d: cena_app(t, d, 'cliente', 'Recebeu?\n*Marcou pago*', foco=M['cliente']['pago'], zoom=1.55, anel_box=M['cliente']['pago'])),
    ('s11', lambda t, d: cena_app(t, d, 'sacola', 'Pedido pronto,\ncompra no *site*', foco=[16, 40, 358, 420], zoom=1.35, alvo_y=980)),
    ('s12', lambda t, d: cena_app(t, d, 'carreira_ev', 'Seus *pontos* e\nsua graduação', foco=[16, 40, 358, 340], zoom=1.4, alvo_y=980)),
    ('s13', lambda t, d: cena_app(t, d, 'rede_org', 'Sua *equipe*\ncrescendo', foco=[16, 60, 358, 400], zoom=1.3, alvo_y=1000)),
    ('s14', cena_final),
]
FOLGA = {'s14': 0.95, 's13': 0.35}

def duracoes():
    out = {}
    for cid, _ in CENAS:
        out[cid] = round(max(1.6, ROT[cid]['dur'] + 0.38 + FOLGA.get(cid, 0)) * FPS) / FPS
    return out

def render(cid, fn, dur):
    n = int(round(dur * FPS))
    tmp = f'{SEG}{cid}.tmp.mp4'; final = f'{SEG}{cid}.mp4'
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OW}x{OH}', '-r', str(FPS),
                          '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', tmp], stdin=subprocess.PIPE)
    for i in range(n):
        t = i / FPS
        fr = fn(t, dur).convert('RGB')
        # flash do corte nos 2 primeiros quadros
        if i < 2 and cid not in ('s01',):
            fr = Image.blend(fr, Image.new('RGB', fr.size, WHITE), 0.35 if i == 0 else 0.15)
        p.stdin.write(fr.tobytes())
    p.stdin.close(); p.wait()
    if p.returncode == 0: os.replace(tmp, final)
    return final

if __name__ == '__main__':
    D = duracoes()
    pedidas = sys.argv[1:]
    if pedidas == ['quadros']:
        # prova: um quadro do meio de cada cena
        for cid, fn in CENAS:
            fn(0, D[cid])
            fr = fn(min(D[cid] - 0.1, D[cid] * 0.7), D[cid]).convert('RGB')
            fr.resize((540, 960)).save(f'{BASE}prova_{cid}.jpg', quality=85)
        print(D, sum(D.values())); sys.exit()
    for cid, fn in CENAS:
        if pedidas and cid not in pedidas: continue
        render(cid, fn, D[cid]); print(cid, D[cid], flush=True)
    json.dump(D, open(BASE + 'duracoes.json', 'w'))
    print('total', round(sum(D.values()), 2))
