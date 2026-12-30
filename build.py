# Builds two versions from app.html and detect.js:
#   index.html  the online page that lives in Claude
#   docs/       the offline app, served by GitHub Pages
import hashlib, json, re, shutil
from pathlib import Path
d = Path(__file__).parent; src = (d/'app.html').read_text(); det = (d/'detect.js').read_text(); off = d/'offline'; out = d/'docs'
(d/'index.html').write_text(src.replace('/*DETECT*/', det))

def swap(s, a, b):
    assert s.count(a) == 1, (s.count(a), a)
    return s.replace(a, b)
out.mkdir(exist_ok=True)
body, app = re.search(r'^(.*?)<script>\n/\*DETECT\*/\n</script>\n<script>\n(.*)</script></body></html>\s*$', src, re.S).groups()
css = re.search(r'<style>\n(.*?)</style>', body, re.S)[1]
fonts = ''.join(f'@font-face{{font-family:"{fam}{ext}";font-weight:{w};font-display:swap;src:url(fonts/{f}-{sub}-{w}-normal.woff2) format("woff2")}}\n'
  for fam, f, ws in [('Barlow', 'barlow', (400, 500, 600)), ('Barlow Condensed', 'barlow-condensed', (700,))] for w in ws for ext, sub in [('', 'latin'), (' Ext', 'latin-ext')])
css = re.sub(r'\bBarlow,system-ui', 'Barlow,"Barlow Ext",system-ui', css).replace('"Barlow Condensed",', '"Barlow Condensed","Barlow Condensed Ext",')
css += '''header{padding-top:calc(26px + env(safe-area-inset-top,0px))}
main{padding-left:max(16px,2vw,env(safe-area-inset-left,0px));padding-right:max(16px,2vw,env(safe-area-inset-right,0px))}
body{padding-bottom:calc(84px + env(safe-area-inset-bottom,0px))}
#install{background:var(--soft);border-radius:8px;padding:16px;margin-bottom:16px}#install p{margin:0 0 10px}
'''
b = body.replace(re.search(r'<style>.*?</style>', body, re.S)[0], '<link rel="stylesheet" href="style.css">')
b = re.sub(r'<link rel="stylesheet" href="https://fonts[^>]*>\n', '', b); b = re.sub(r'<meta name="claude:search"[^>]*>\n', '', b)
b = swap(b, '<meta charset="utf-8">', '''<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">''')
b = swap(b, 'initial-scale=1">', '''initial-scale=1,viewport-fit=cover">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-180.png">
<meta name="theme-color" content="#c8161d"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Targets">''')
b = swap(b, ' Keep the shooter’s name and team in the picture and Claude will read them for you.', '')
b = swap(b, '<section id="p-league">', '<div id="install" hidden><p><strong>Install this app to use it offline.</strong> <span id="i-how"></span></p><button id="i-no">Hide this</button></div>\n<section id="p-league">')
b = swap(b, '<!--BACKUP-->', '''
 <h2>Backup</h2><p class="note">Scores and photos are kept only on this phone. <span id="b-last"></span></p>
 <div class="row"><button id="b-all">Back up</button><button id="b-lite">Back up without photos</button></div>
 <div class="empty" id="b-ready" hidden><p style="margin-top:0" id="b-size"></p><button class="go" id="b-save">Save the backup file</button></div>
 <div class="row"><label class="btn">Restore a backup<input id="b-file" type="file" accept=".json,application/json"></label></div>
 <p class="note">Restoring adds the cards in the file. If a card is already here, the backup’s copy replaces it.</p>
 <h2>Offline</h2><p class="note" id="b-off">Getting ready for offline use…</p>''')
b = re.sub(r'>\s*<title>', '>\n<title>', b)
html = b + '<script src="store.js"></script><script src="detect.js"></script><script src="app.js"></script><script src="extra.js"></script></body></html>\n'
files = {'index.html': html, 'style.css': fonts + css, 'detect.js': det, 'app.js': app, 'store.js': (off/'store.js').read_text(), 'extra.js': (off/'extra.js').read_text(),
  'manifest.webmanifest': json.dumps({'name': 'Target league', 'short_name': 'Targets', 'description': 'Score shooting targets from a photo and keep a league table', 'lang': 'en-GB', 'id': './', 'start_url': './', 'scope': './', 'display': 'standalone', 'background_color': '#c8161d', 'theme_color': '#c8161d',
    'icons': [{'src': f'icon-{s}.png', 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': p} for s in (192, 512) for p in ('any', 'maskable')]}, indent=1)}
for n, t in files.items(): (out/n).write_text(t)
shutil.copytree(off/'fonts', out/'fonts', dirs_exist_ok=True)
for i in off.glob('icon-*.png'): shutil.copy(i, out)
(out/'.nojekyll').write_text('')
names = sorted(str(p.relative_to(out)) for p in out.rglob('*') if p.is_file() and p.name not in ('sw.js', '.nojekyll', 'index.html', 'LICENSE.txt'))
tpl = (off/'sw.js').read_text(); h = hashlib.sha256(tpl.encode())
for n in names + ['index.html']: h.update((out/n).read_bytes())
(out/'sw.js').write_text(tpl.replace('/*VERSION*/', h.hexdigest()[:12]).replace('/*FILES*/', json.dumps(['./'] + names)[1:-1]))
