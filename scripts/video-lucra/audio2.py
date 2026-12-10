"""Trilha do comercial: tensão no gancho, batidas nas palavras, riser, silêncio, DROP na revelação do logo,
groove 120 bpm, whoosh em cada corte, pop nos recortes, clique nos toques, 'plim' no aviso, impacto final."""
import json, wave, numpy as np
SR = 44100; B = '/home/claude/ad2/'
tp = json.load(open(B + 'tempos.json')); I = tp['inicio']; T = tp['total']
N = int((T + 0.5) * SR); t = np.arange(N) / SR
mus = np.zeros(N); fx = np.zeros(N)
rng = np.random.default_rng(11)
def add(buf, sig, st, g=1.0):
    i = int(st * SR); j = min(N, i + len(sig))
    if 0 <= i < N: buf[i:j] += sig[:j - i] * g
nota = lambda n: 440 * 2 ** ((n - 69) / 12)
def tone(f, d, dec=6.0, harm=(1, .3, .12)):
    x = np.arange(int(d * SR)) / SR
    return sum(a * np.sin(2 * np.pi * f * (k + 1) * x) for k, a in enumerate(harm)) * np.exp(-x * dec)
def noise(d, dec=20, lp=None):
    n = rng.standard_normal(int(d * SR))
    if lp: k = max(1, int(SR / lp)); n = np.convolve(n, np.ones(k) / k, 'same')
    return n * np.exp(-np.arange(len(n)) / SR * dec)
def kick(g=1.0):
    x = np.arange(int(0.35 * SR)) / SR; return np.sin(2 * np.pi * (45 + 120 * np.exp(-x * 30)) * x) * np.exp(-x * 9) * g
def boom(d=1.6):
    x = np.arange(int(d * SR)) / SR
    s = np.sin(2 * np.pi * (32 + 70 * np.exp(-x * 6)) * x) * np.exp(-x * 2.2)
    return s + noise(d, 7, 900)[:len(s)] * 0.25
def soma(*sinais):
    n = max(len(x) for x in sinais); o = np.zeros(n)
    for x in sinais: o[:len(x)] += x
    return o
def impacto():  # sub + estalo + 'crash' filtrado
    return soma(boom(2.2) * 0.9, noise(1.8, 3.5, 5000) * 0.18, kick(0.6))
def whoosh(d=0.35, sobe=True):
    n = rng.standard_normal(int(d * SR)); x = np.linspace(0, 1, len(n))
    env = np.sin(np.pi * x) ** 2
    k1 = np.convolve(n, np.ones(10) / 10, 'same'); k2 = np.convolve(n, np.ones(3) / 3, 'same')
    return (k1 * (1 - x) + k2 * x if sobe else k2 * (1 - x) + k1 * x) * env
def riser(d):
    x = np.arange(int(d * SR)) / SR; f = 200 * (8 ** (x / d))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) * 0.35 + rng.standard_normal(len(x)) * 0.25 * (x / d)) * (x / d) ** 2
beat = 0.5
# ---------- 1) gancho (0 → p1): pulso grave e chimbal tenso
fim_gancho = I['p1']
for k in range(int(fim_gancho / beat)):
    add(mus, tone(nota(33), 0.45, 5, (1, .5, .2)) * 0.55, k * beat)
    for h in (0, .25, .5, .75):
        add(mus, noise(0.03, 140) * 0.05, k * beat + h * beat)
add(fx, impacto(), 0.0, 0.9)
# ---------- 2) dores: batida em cada palavra + riser até o silêncio
for c in ('p1', 'p2', 'p3', 'p4'):
    add(fx, soma(kick(1.0), noise(0.18, 25, 3000) * 0.5), I[c], 0.85)
    add(mus, tone(nota(45 if c != 'p4' else 40), 0.5, 4, (1, .6, .3)) * 0.4, I[c])
add(fx, riser(I['rv'] - I['p1'] - 0.2), I['p1'], 0.55)
# (silêncio de 0,2 s antes do logo: nada é somado ali)
# ---------- 3) DROP: revelação e groove até o fim
add(fx, impacto(), I['rv'], 1.0)
acordes = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 60, 64], [55, 59, 62, 69]]
baixos = [33, 29, 36, 31]
ini = I['rv']; fim = T - 0.6
nb = int((fim - ini) / beat)
for k in range(nb):
    st = ini + k * beat; bar = (k // 4) % 4; ac = acordes[bar]
    add(mus, kick(0.95), st)
    add(mus, tone(nota(baixos[bar]), beat * 0.5, 7, (1, .5, .25)) * 0.42, st + beat / 2)
    if k % 2 == 1: add(mus, soma(noise(0.16, 26, 2500) * 0.22, noise(0.05, 60) * 0.12), st)
    for h in (0.25, 0.5, 0.75): add(mus, noise(0.025, 160) * (0.06 if h == .5 else 0.035), st + h * beat)
    if k % 4 == 0:  # acorde
        for n in ac: add(mus, tone(nota(n), beat * 3.6, 1.2, (1, .25, .1)) * 0.06, st)
    for s16 in range(2):  # arpejo
        n = ac[(k * 2 + s16) % 4] + 12
        add(mus, tone(nota(n), 0.22, 14, (1, .4)) * 0.07, st + s16 * beat / 2)
# acentos na pilha de palavras
for i in range(4): add(fx, soma(kick(0.8), noise(0.12, 30, 4000) * 0.35), I['st'] + i * 0.5, 0.7)
# CTA: impacto e cauda longa
add(fx, impacto(), I['cta'], 0.9)
add(mus, soma(*[tone(nota(n), 3.0, 0.9, (1, .3)) for n in [45, 52, 57, 64]]) * 0.12, T - 2.6)
# ---------- 4) efeitos amarrados à imagem
for c in tp['ordem']:
    if c[0] in 'hp' or c == 'rv': continue
    add(fx, whoosh(0.34), I[c] - 0.12, 0.38)
pops = {'r1': [0.55], 'r3': [0.45, 0.75], 'r4': [0.35, 0.6], 'r5': [0.4], 's1': [0.45], 's2': [0.7], 's3': [0.5], 'v2': [0.4]}
for c, ts in pops.items():
    for x in ts:
        add(fx, soma(tone(1250, 0.12, 30, (1, .3)) * 0.5, tone(700, 0.15, 25) * 0.3), I[c] + x, 0.5)
taps = {'r3': [0.12], 's1': [0.15, 1.6], 'v1': [0.9]}
for c, ts in taps.items():
    for x in ts: add(fx, soma(tone(2600, 0.05, 80) * 0.6, noise(0.02, 200) * 0.3), I[c] + x, 0.6)
plim = soma(tone(1318, 0.8, 5, (1, .45)), tone(1976, 0.6, 6) * 0.5)
add(fx, plim, I['v3'] + 0.38, 0.32); add(fx, plim, I['v3'] + 0.56, 0.22)
# ---------- mix
mus /= np.max(np.abs(mus)) + 1e-9; fx /= np.max(np.abs(fx)) + 1e-9
mix = mus * 0.62 + fx * 0.75
# silêncio dramático antes do drop
a, b = int((I['rv'] - 0.22) * SR), int(I['rv'] * SR); mix[a:b] *= np.linspace(1, 0, b - a) ** 3
fade = np.minimum(1, t / 0.02) * np.minimum(1, np.maximum(0, (T - t) / 1.0))
mix = np.tanh(mix * fade * 1.4) / np.tanh(1.4)
mix = mix / np.max(np.abs(mix)) * 0.89
st = np.stack([mix, mix], 1)[: int(T * SR)]
w = wave.open(B + 'trilha.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype('<i2').tobytes()); w.close()
print('ok', T)
