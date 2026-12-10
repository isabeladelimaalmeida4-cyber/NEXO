"""Trilha animada + narração (com a música abaixando quando a voz entra) + whoosh nos cortes."""
import json, subprocess, wave, sys
import numpy as np
SR = 44100
BASE = '/home/claude/ad/'
D = json.load(open(BASE + 'duracoes.json'))
ordem = [s['id'] for s in json.load(open(BASE + 'roteiro.json'))]
ini = {}; acc = 0.0
for c in ordem: ini[c] = acc; acc += D[c]
T = acc; N = int(T * SR) + SR
t = np.arange(N) / SR
mus = np.zeros(N); fx = np.zeros(N); voz = np.zeros(N)
def add(buf, sig, start, g=1.0):
    i = int(start * SR); j = min(len(buf), i + len(sig))
    if i < len(buf): buf[i:j] += sig[:j - i] * g
nota = lambda n: 440 * 2 ** ((n - 69) / 12)
rng = np.random.default_rng(7)

# ---------- música: 122 bpm, pop leve (Am - F - C - G)
bpm = 122; beat = 60 / bpm; bar = 4 * beat
acordes = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]]
baixos = [33, 29, 36, 31]
for b in range(int(T / bar) + 2):
    ac = acordes[b % 4]; t0 = b * bar
    tt = np.arange(int(bar * SR)) / SR
    env = np.minimum(1, tt / 0.05) * np.exp(-tt * 0.5)
    pad = sum(np.sign(np.sin(2 * np.pi * nota(n) * tt)) * 0.15 + np.sin(2 * np.pi * nota(n) * 1.004 * tt) for n in ac) / len(ac)
    add(mus, pad * env * 0.06, t0)
    for k in range(8):  # baixo em colcheias
        tb = np.arange(int(beat / 2 * 0.95 * SR)) / SR
        f0 = nota(baixos[b % 4] + (12 if k % 2 else 0))
        add(mus, (np.sin(2 * np.pi * f0 * tb) + 0.25 * np.sin(4 * np.pi * f0 * tb)) * np.exp(-tb * 6) * 0.20, t0 + k * beat / 2)
    for k in range(16):  # pluck em semicolcheias
        if k % 3 == 2: continue
        n = ac[[0, 2, 3, 1][k % 4]] + 12
        tp = np.arange(int(beat / 4 * 1.6 * SR)) / SR
        add(mus, (np.sin(2 * np.pi * nota(n) * tp) + 0.4 * np.sin(6 * np.pi * nota(n) * tp)) * np.exp(-tp * 14) * 0.05, t0 + k * beat / 4)
    for k in range(4):  # bumbo em todos os tempos, palma no 2 e 4, chimbal
        tk = np.arange(int(0.3 * SR)) / SR
        add(mus, np.sin(2 * np.pi * (48 + 110 * np.exp(-tk * 35)) * tk) * np.exp(-tk * 11) * 0.42, t0 + k * beat)
        if k in (1, 3):
            cl = rng.standard_normal(int(0.16 * SR)); cl = np.diff(cl, prepend=0) * np.exp(-np.arange(len(cl)) / SR * 28)
            add(mus, cl * 0.09, t0 + k * beat)
        for h in (0.5, 0.75):
            hh = rng.standard_normal(int(0.04 * SR)); hh = np.diff(hh, prepend=0) * np.exp(-np.arange(len(hh)) / SR * 120)
            add(mus, hh * 0.04, t0 + (k + h) * beat)

# ---------- efeitos: whoosh em cada corte, impacto no começo, "plim" do aviso
for c in ordem[1:]:
    n = int(0.32 * SR); w = rng.standard_normal(n); x = np.linspace(0, 1, n)
    w = np.convolve(w, np.ones(12) / 12, 'same') * np.sin(np.pi * x) ** 2
    add(fx, w * 0.22, ini[c] - 0.16)
ti = np.arange(int(0.6 * SR)) / SR
add(fx, np.sin(2 * np.pi * (40 + 60 * np.exp(-ti * 20)) * ti) * np.exp(-ti * 5) * 0.55, 0.02)
tp = np.arange(int(0.7 * SR)) / SR
plim = (np.sin(2 * np.pi * 1318 * tp) + 0.5 * np.sin(2 * np.pi * 1976 * tp)) * np.exp(-tp * 6)
add(fx, plim * 0.22, ini['s09'] + 0.62); add(fx, plim * 0.16, ini['s09'] + 0.80)

# ---------- narração
ativo = np.zeros(N)
for c in ordem:
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{BASE}voz/{c}.wav', '-af', 'highpass=f=90,lowpass=f=7500,acompressor=threshold=-18dB:ratio=3:attack=5:release=80',
                          '-ar', str(SR), '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    v = np.frombuffer(raw, '<i2').astype(np.float64) / 32768
    st = ini[c] + (0.25 if c == 's01' else 0.16)
    add(voz, v, st)
    a, b = int(st * SR), min(N, int(st * SR) + len(v)); ativo[a:b] = 1
# abaixa a música sob a voz (suave)
k = int(0.12 * SR); dk = np.convolve(ativo, np.ones(k) / k, 'same')
gm = 0.75 - 0.5 * dk
mus = mus / (np.max(np.abs(mus)) + 1e-9)
voz = voz / (np.max(np.abs(voz)) + 1e-9)
fade = np.minimum(1, t / 0.05) * np.minimum(1, np.maximum(0, (T - t) / 1.2))
def salvar(nome, mix):
    mix = mix * fade
    mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.89
    st = np.stack([mix, mix], axis=1)[: int(T * SR)]
    w = wave.open(BASE + nome, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype('<i2').tobytes()); w.close()
salvar('audio_narrado.wav', mus * gm * 0.55 + fx * 0.8 + voz * 1.0)
salvar('audio_musica.wav', mus * 0.75 + fx * 0.8)
print('ok', round(T, 2))
