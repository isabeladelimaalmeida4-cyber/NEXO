"""Antes de publicar o app: carimba a versão (APP_VER) e gera a demonstração.
Uso: python3 scripts/atlantica-build.py"""
import re, datetime, pathlib
base = pathlib.Path(__file__).resolve().parent.parent / 'atlantica-app'
p = base / 'index.html'
s = p.read_text(encoding='utf-8')
ver = datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S')
s, n = re.subn(r"const APP_VER='[^']*'", f"const APP_VER='{ver}'", s, count=1)
assert n == 1, 'APP_VER não encontrado'
p.write_text(s, encoding='utf-8')
d = s.replace('<script src="vendor/supabase.js"></script>', '<script>window.ATL_DEMO=true;</script>', 1)
for a, b in [('href="manifest', 'href="../manifest'), ('href="icon', 'href="../icon'), ('src="icon', 'src="../icon'), ('href="apple', 'href="../apple')]:
    d = d.replace(a, b)
d = re.sub(r'<title>.*?</title>', '<title>Atlântica Natural · Demonstração</title>', d, count=1)
(base / 'demo' / 'index.html').write_text(d, encoding='utf-8')
print('versão', ver)
