# Vídeo de 40 s do Lucra (vertical, cortes rápidos, narração)

Pasta de trabalho esperada: `/home/claude/ad/` (os scripts usam esse caminho). Passo a passo numa sessão nova:

1. `mkdir -p /home/claude/ad/{cap,seg,voz,ref} && cp scripts/video-lucra/* /home/claude/ad/`
2. Telas: `python3 captura.py` (Playwright + Chrome; usa a demonstração local `atlantica-app/demo/index.html` e tira o nome "Atlântica" das telas).
3. Voz de referência da Isabela: arquivo `voz_ref.opus` no Drive (pasta "Atlântica Natural"), ou tirar de novo do vídeo `guerra_dos_emus_tiktok.mp4` (pasta Videos/Postar): `ffmpeg -ss 2.5 -t 14 -i video -af "atempo=0.7692,highpass=f=80,lowpass=f=9000,afftdn=nf=-30,loudnorm=I=-18:TP=-2" -ar 24000 -ac 1 ref/voz_ref.wav` (o vídeo foi acelerado 1,3x).
4. Narração com a voz dela: `pip install chatterbox-tts` e `python3 clonar.py` (precisa de acesso ao huggingface.co para baixar o modelo ResembleAI/chatterbox; licença MIT). Sem isso, a voz de computador é `espeak-ng -v mb-br4` (ela não gostou).
5. `python3 render.py` (cenas em seg/), `python3 audio.py` (trilha + voz), depois concat e mux (ver comandos no fim de render/audio ou no doc do projeto).

## Versão comercial (09/12/2026): `captura2.py`, `render2.py`, `audio2.py`
39 s, 120 bpm, foco em rede e prospecção, sem narração (texto cinético + trilha com drop). Pasta de trabalho `/home/claude/ad2/` (copiar `icon-512.png` do app para lá). Ordem: `python3 captura2.py && python3 render2.py && python3 audio2.py`, depois concat de `seg/*.mp4` na ordem de `tempos.json` e mux com `trilha.wav`. Para pôr a voz da Isabela: gerar as falas por cena e somar em `audio2.py` (abaixando a música 50% sob a voz).
