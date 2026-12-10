"""Narração com a voz da Isabela (Chatterbox Multilingual, português), uma frase por cena."""
import json, sys, torch, torchaudio as ta
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
BASE = '/home/claude/ad/'
torch.set_num_threads(2)
m = ChatterboxMultilingualTTS.from_pretrained(device='cpu')
R = json.load(open(BASE + 'roteiro.json'))
so = sys.argv[1:]
for s in R:
    if so and s['id'] not in so: continue
    txt = s['fala'].replace('uótsap', 'WhatsApp')
    wav = m.generate(txt, language_id='pt', audio_prompt_path=BASE + 'ref/voz_ref.wav', exaggeration=0.55, cfg_weight=0.45, temperature=0.75)
    ta.save(f"{BASE}voz/{s['id']}.wav", wav, m.sr)
    s['dur'] = round(wav.shape[-1] / m.sr, 2); print(s['id'], s['dur'], txt, flush=True)
    json.dump(R, open(BASE + 'roteiro.json', 'w'), ensure_ascii=False, indent=1)
