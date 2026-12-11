#!/usr/bin/env python3
"""Arma public/ (index.html, app.js, style.css) a partir de src/ y client/."""
import os
d=os.path.dirname(os.path.abspath(__file__))
r=lambda *p:open(os.path.join(d,*p),encoding='utf8').read()
js="\n".join(r(f) for f in ['src/core.js','src/reportes.js','client/ui_base.js','client/ui_mod1.js','client/ui_mod2.js','client/remote.js','client/main.js'])
os.makedirs(os.path.join(d,'public'),exist_ok=True)
open(os.path.join(d,'public','app.js'),'w',encoding='utf8').write(js)
open(os.path.join(d,'public','style.css'),'w',encoding='utf8').write(r('client/style.css')+"\n#conx.off{color:#b45309}\n")
open(os.path.join(d,'public','index.html'),'w',encoding='utf8').write('''<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>AgroGranja Manager</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=DM+Sans:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="style.css"></head>
<body><div id="app" aria-live="polite"></div><div id="modal-root"></div><div id="toasts" aria-live="polite"></div>
<noscript>AgroGranja Manager necesita JavaScript para funcionar.</noscript>
<script src="app.js"></script></body></html>
''')
print('public/ listo', len(js)//1024, 'KB de JS')
import shutil
for f in ['catalogo.html','catalogo.js','catalogo.css']:
    shutil.copy(os.path.join(d,'client',f), os.path.join(d,'public',f))
