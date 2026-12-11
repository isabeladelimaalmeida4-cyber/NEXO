import sys, asyncio, time, os
from playwright.async_api import async_playwright

modo = sys.argv[1]            # d ou m
N = int(sys.argv[2])          # quadros no loop
quais = sys.argv[3]           # "all" ou lista "0,10,20"
saida = sys.argv[4]
W, H = (1280, 720) if modo == 'd' else (540, 960)
os.makedirs(saida, exist_ok=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1)
        await ctx.add_init_script(f"window.__MODO='{modo}';window.__LOOP=18;")
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://localhost:8765/render.html')
        await pg.wait_for_function('window.__pronto===true', timeout=120000)
        lista = range(N) if quais == 'all' else [int(x) for x in quais.split(',')]
        t0 = time.time()
        for k, i in enumerate(lista):
            fn = f'{saida}/q{i:04d}.png'
            if quais == 'all' and os.path.exists(fn):
                continue
            await pg.evaluate(f'renderAt({i},{N})')
            await pg.locator('canvas').screenshot(path=fn, timeout=180000)
            if k % 20 == 0:
                print(k, round(time.time() - t0, 1), flush=True)
        print('fim', round(time.time() - t0, 1), 'erros', errs[:5], flush=True)
        await b.close()

asyncio.run(main())
