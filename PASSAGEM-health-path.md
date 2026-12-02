# Passagem de bastão — Health Path (calculadora de KM)

> Cole este arquivo (ou o conteúdo) na nova conversa. Quem assumir: leia tudo antes de mexer.

## O que é
**Health Path** = app À PARTE do Health Log. Calcula o **KM (e tempo) entre cidades**, com ida e volta, "como o Google Maps". Uma tela só, pensada para celular e PC, em português de galpão. Dono e único usuário: Tiago.
- Repositório: `thekingtiago4-bot/Health-Log`, pasta **`path/`** (cópia local: `/home/user/health_route/path/`). Publicado em https://thekingtiago4-bot.github.io/Health-Log/path/
- Versão atual: **1.5.0** (`VERSAO` em `path/path.js`); service worker `hp-v5-rede` (`path/sw.js`).
- Ideia em aberto do Tiago: separar de vez num repositório público `Health-Path` (hoje mora no mesmo site do Health Log só porque repositório separado teria de ser público e daqui só se cria privado). Se for fazer: mover a pasta `path/` inteira; ela é autossuficiente.

## Arquivos (`path/`)
- `index.html`, `path.css`, `path.js` — o app (JS puro, sem framework, sem build).
- `Health-Path.html` — o MESMO app num arquivo só (fontes, cidades e código embutidos). **Gerado por `node path/montar.js` — regerar SEMPRE que mudar `index.html`/`path.css`/`path.js`.**
- `manifest.webmanifest`, `sw.js`, `icons/` (192, 512, maskable, svg), `fonts/` (Barlow), `data/municipios.json` (sedes IBGE).
- Testes: `testes/path.js` (Playwright) — `NODE_PATH=$(npm root -g) node testes/path.js`. Também `testes/servidor.js` e `testes/amostra.js` (apoio).
- **Não usa nenhum arquivo do Health Log.** O service worker do Health Log ignora `/path/`.

## O que o app faz hoje (1.5.0)
- **Várias cidades**: cidade inicial + paradas no meio (`+ Adicionar cidade`, ↑ ↓ ✕, até 12) + cidade final; `⇅ Inverter`; caixa "Voltar para a cidade inicial (ida e volta)" (padrão ligada).
- Trechos consecutivos calculados um a um; total de KM/tempo somados; lista de trechos; desenho com as cidades numeradas; **Recentes** guarda o percurso inteiro (só nomes).
- **Modo padrão "Como o Google Maps"** = rota MAIS RÁPIDA; KM e tempo = **média Valhalla + OSRM** (teste Araraquara→Bauru: 129,2 km/1h53 vs Google 129 km/1h50). Opção **"Mais curto"** (pref `hp:modo`) = caminho mais curto.
- **Precisa de rede**: nenhum resultado fica guardado (cada consulta vai à internet na hora); sem internet avisa e não calcula. `sw.js` só permite instalar (sempre rede, sem cache).
- Botão **Instalar** sempre visível: vira cinza/"Instalado" depois (standalone/appinstalled/pref `hp:instalado`); sem prompt do navegador mostra como instalar.
- Só as coordenadas das sedes municipais (IBGE) saem do aparelho. Nunca endereço de cliente.

## Motores de rota
- **Valhalla** público do FOSSGIS (`valhalla1.openstreetmap.de`): `shortest`, `alternates:2`, `use_tracks/use_living_streets 0.5`; no modo curto escolhe a de menos km sem passar do dobro do tempo da mais rápida. Dá rota MAIS LONGA que o Google (ex.: Araraquara→Alfenas 407 km/6h21).
- **OSRM** público (`routing.openstreetmap.de`): rota mais rápida, bem perto do Google (Araraquara→Alfenas 311 km/4h32). No Health Log o modo "google" já é OSRM primeiro (chave `#g2`); no Health Path a média dos dois é a regra atual — **vale reavaliar usar OSRM puro**, a média pode puxar o KM para cima.
- Pedido sempre de sede a sede; ida e volta = dois pedidos (A→B e B→A).
- Ideia oferecida e NÃO decidida pelo Tiago: "passar por" uma cidade num trecho / preferir menos KM (caso Alfenas→Nova Resende: via Alterosa é 6,5 km mais curto, mas 8 min mais lento).

## Regras do Tiago (valem aqui também)
- Português do Brasil, linguagem de galpão, sem jargão de TI.
- Mesma identidade do Health Log: cores `--aqua/--sup/--linha…`, fonte Barlow, cantos arredondados, tema escuro padrão (e claro).
- **Botão criado é botão clicado: testar antes de entregar.** Rodar `testes/path.js` antes de publicar.
- Nunca versionar dados reais; não inventar KM, tempo nem coordenadas — se o serviço falha, avisar (nunca chutar valor).
- Numeração `0.00.0` (regra do Health Log): 1º = grande, 2 do meio (sempre 2 dígitos) = menor, último = correção. O Health Path usa `D.D.D` (1.5.0) desde o início; manter coerente e perguntar ao Tiago se quiser migrar.
- Publicar: mudar `VERSAO` (path.js) e o cache do `sw.js`, regerar `Health-Path.html` (`node path/montar.js`), rodar testes, commit e push em `main` (trabalho vai direto para `main`, sem PR).
- Sempre atualizar o texto de ajuda/"como usar" do app se mudar o comportamento, e dizer no fim o que foi testado e o que não deu para testar.

## Ambiente
- Sessão na nuvem, sem a máquina do Tiago. Chromium + Playwright já instalados (`require('playwright')`; não reinstalar). Rede só por proxy: serviços públicos (Valhalla/OSRM) podem não responder daqui — os testes usam mocks.
- Escopo GitHub: só `thekingtiago4-bot/Health-Log` (e os que forem anexados com `add_repo`). Para empurrar: `git push origin main`.

## Estado do trabalho
- Nada pendente no Health Path no momento da passagem. Último commit do repo: `0.59.1` (Health Log). O Tiago vai pedir novidades na nova conversa.

## Contexto das últimas conversas (para não repetir erros)
- Health Log (app grande de roteirização) está na 0.59.1; Health Search (outro repo, `thekingtiago4-bot/Health_Search`) na 10.6.72. Não confundir os três.
- O Tiago reclama quando o app "faz coisa sozinho" (abrir janela, fechar música): só agir quando ele pede/clica.
- Ele manda print e uma frase curta; se a descrição for ambígua, perguntar uma vez o aviso exato que aparece na tela.
