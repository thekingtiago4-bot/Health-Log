#!/usr/bin/env python3
"""Health Log. · auditoria minimalista (roda sem instalar nada: python3 ferramentas/auditoria.py).
Confere: versões iguais, arquivos que o index.html e o service worker citam, CSP sem eval/script embutido, segredos e DADOS REAIS no repositório,
tipos de arquivo proibidos, JSON válido, sintaxe dos .js (se houver node), pdf.js sem eval e hosts externos fora da CSP.
Sai com código 1 se algo falhar (serve para rodar antes de cada publicação)."""
import json, os, re, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
falhas, avisos = [], []

def ler(p):
    with open(os.path.join(RAIZ, p), encoding='utf-8', errors='replace') as f:
        return f.read()

def git(*a):
    try:
        return subprocess.run(['git', '-C', RAIZ, *a], capture_output=True, text=True, timeout=30).stdout
    except Exception:
        return ''

def ok(msg): print('  OK   ' + msg)
def erro(msg): falhas.append(msg); print('  FALHA ' + msg)
def aviso(msg): avisos.append(msg); print('  aviso ' + msg)

arquivos = [a for a in git('ls-files').split('\n') if a] or [os.path.relpath(os.path.join(d, f), RAIZ) for d, _, fs in os.walk(RAIZ) for f in fs if '.git' not in d and 'node_modules' not in d]
fonte = [a for a in arquivos if a.endswith(('.js', '.html', '.css', '.json', '.md', '.py', '.webmanifest')) and not a.startswith(('vendor/', 'data/', 'path/Health-Path.html'))]

print('1. Versões')
v_app = re.search(r"VERSAO = '([\d.]+)'", ler('app.js')); v_json = json.loads(ler('version.json')).get('versao'); cache = re.search(r"CACHE = '([^']+)'", ler('sw.js'))
if v_json and not re.fullmatch(r'\d\.\d{2}\.\d', v_json): erro('versão %s fora do formato D.DD.D (grande.menor com 2 dígitos.correção)' % v_json)
if v_app and v_app.group(1) == v_json and cache: ok('app.js %s = version.json %s; cache do service worker %s' % (v_app.group(1), v_json, cache.group(1)))
else: erro('versão do app.js (%s) diferente do version.json (%s) ou sw.js sem CACHE' % (v_app and v_app.group(1), v_json))

print('2. Arquivos citados existem')
idx = ler('index.html')
for ref in re.findall(r'(?:src|href)="([^"#?]+)"', idx):
    if ref.startswith(('http', 'data:', 'mailto')): continue
    if not os.path.exists(os.path.join(RAIZ, ref)): erro('index.html cita %s, que não existe' % ref)
sw = ler('sw.js'); lista = re.search(r'ARQUIVOS = \[(.*?)\];', sw, re.S)
for ref in re.findall(r"'([^']+)'", lista.group(1) if lista else ''):
    if ref != './' and not os.path.exists(os.path.join(RAIZ, ref)): erro('sw.js pré-guarda %s, que não existe' % ref)
if not falhas: ok('index.html e service worker só citam arquivos que existem')

print('3. CSP e página')
csp = re.search(r'Content-Security-Policy"\s+content="([^"]+)"', idx)
if not csp: erro('index.html sem Content-Security-Policy')
else:
    c = csp.group(1)
    if re.search(r"(?<!wasm-)'unsafe-eval'", c): erro("CSP com 'unsafe-eval' (o 'wasm-unsafe-eval' do mapa/OCR é permitido)")
    if re.search(r"script-src[^;]*'unsafe-inline'", c): erro("CSP libera script embutido ('unsafe-inline' em script-src)")
    for d in ("object-src 'none'", "base-uri 'self'", "form-action 'none'", "default-src 'self'"):
        if d not in c: erro('CSP sem ' + d)
    if not any('CSP' in f for f in falhas): ok('CSP presente (sem eval, sem script embutido)')
if re.search(r'<script(?![^>]*\bsrc=)[^>]*>', idx): erro('index.html tem <script> embutido')
if re.search(r'\son(click|load|error|change|input|submit)=', idx): erro('index.html tem evento embutido (onclick= etc.)')

print('4. Segredos e dados reais')
perm = ('testes/',)   # dados SINTÉTICOS dos testes
for a in fonte:
    s = ler(a)
    if re.search(r"(api[_-]?key|secret|token|passw|senha)\s*[:=]\s*['\"][A-Za-z0-9_\-]{20,}['\"]", s, re.I) and not a.startswith(perm): erro('possível segredo em ' + a)
    if re.search(r'AIza[0-9A-Za-z_\-]{30,}|sk-[A-Za-z0-9]{30,}|ghp_[A-Za-z0-9]{30,}|[0-9a-f]{32}\b(?=.*client)', s) and not a.startswith(perm): erro('chave de API em ' + a)
    if not a.startswith(perm) and not a.endswith('.py'):
        for m in re.findall(r'\b\d{44}\b', s): erro('chave de NF-e de 44 dígitos em %s' % a); break
        for m in re.findall(r'\b\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}\b|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b', s): erro('CPF/CNPJ formatado em %s' % a); break
proibidos = [a for a in arquivos if re.search(r'\.(xml|pdf|xlsx?|xlsm|csv|zip|env|pem|key)$', a, re.I)]
for a in proibidos: erro('tipo de arquivo proibido no repositório: ' + a)
if not any('segredo' in f or 'chave' in f or 'proibido' in f for f in falhas): ok('nenhum segredo, CNPJ/CPF real, XML/PDF/planilha no repositório')

print('5. JSON e JavaScript')
for a in arquivos:
    if a.endswith(('.json', '.webmanifest')):
        try: json.loads(ler(a))
        except Exception as e: erro('JSON inválido: %s (%s)' % (a, e))
node = subprocess.run(['node', '--version'], capture_output=True, text=True).returncode == 0 if os.system('which node >/dev/null 2>&1') == 0 else False
if node:
    ruins = [a for a in arquivos if a.endswith('.js') and not a.startswith('vendor/') and subprocess.run(['node', '--check', os.path.join(RAIZ, a)], capture_output=True).returncode != 0]
    for a in ruins: erro('erro de sintaxe em ' + a)
    if not ruins: ok('sintaxe de todos os .js')
else: aviso('node não encontrado: sintaxe dos .js não conferida')

print('6. PDF sem eval e hosts externos')
for a in fonte:
    if a.endswith('.js') and 'getDocument(' in ler(a) and 'isEvalSupported: false' not in ler(a) and not a.startswith('testes/'): erro('%s abre PDF sem isEvalSupported:false (pdf.js 3.x)' % a)
hosts_csp = set(re.findall(r'https://([\w.\-*]+)', csp.group(1))) if csp else set()
for a in fonte:
    if a.endswith('.js') and not a.startswith(('testes/', 'path/')):
        for h in set(re.findall(r"['\"`]https://([\w.\-]+)", ler(a))):
            if not any(h == x or (x.startswith('*.') and h.endswith(x[1:])) for x in hosts_csp) and not h.endswith('.invalid') and h not in ('wa.me', 'www.youtube.com', 'music.youtube.com', 'developer.spotify.com'):
                aviso('%s fala com %s, que não está na CSP (conferir)' % (a, h))
if not any('PDF' in f for f in falhas): ok('pdf.js sempre com isEvalSupported:false')

print()
print('RESULTADO: %d falha(s), %d aviso(s)' % (len(falhas), len(avisos)))
sys.exit(1 if falhas else 0)
