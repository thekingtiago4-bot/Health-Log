/* Health Log. · MANUAL DO USUÁRIO (Ajustes → Manual). Capa, sumário e passo a passo de TODAS as funcionalidades, com fotos das telas,
   em páginas A4 separadas na tela e prontas para imprimir / salvar em PDF (logo do Health Log em todas as páginas).
   Para atualizar: edite a lista MAN abaixo (uma seção por assunto) e rode os testes. As fotos ficam em manual/*.jpg (dados de teste, nunca reais). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const { U } = RT; const { $, esc } = U;
  const M = RT.man = {};

  /* ---------------------------------------------------------------- CONTEÚDO ---------------------------------------------------------------- */
  const MAN = [
    { id: 'dia', t: 'O dia a dia em 7 passos', imgs: [['mural', 'O Mural do dia: o resumo que aparece ao abrir'], ['montar', 'A tela de montar rotas']], intro: 'Se você só quer saber por onde começar, siga estes sete passos. Cada um é explicado com mais calma nas páginas seguintes. Não precisa decorar nada: o app guarda tudo sozinho e dá para desfazer.',
      passos: [
        ['1. Abra o Health Log.', 'Ao abrir, o Mural do dia mostra como está a operação. Clique em “Entrar no programa”.'],
        ['2. Traga as notas do dia', 'Menu XMLs e Romaneios → Importar XML: arraste os arquivos que a SoftLog gerou. Se tiver os romaneios em PDF, arraste também.'],
        ['3. Crie os veículos', 'Na barra de cima, clique em + Carro, + Van ou + Caminhão. Cada um ganha uma cor e uma janela só dele.'],
        ['4. Distribua as cidades', 'Clique na bolinha de uma cidade no mapa, marque os clientes e clique em Concluir → Carro. Repita até todas as cidades ficarem com o selo verde ✓ (completa).'],
        ['5. Confira', 'Veja o KM de cada carro (botão KM), os avisos amarelos de valor, as observações 📄 dos clientes e, no botão Romaneios, tire as cidades que não vão hoje.'],
        ['6. Imprima a folha', 'Menu Folha de rotas → Imprimir (um pop-up deixa escolher quais veículos imprimir). É a folha que vai para os motoristas, com uma rota por veículo.'],
        ['7. Feche o dia', 'Botão ☀ Final de Turno → Guardar. O app guarda tudo (os relatórios usam isso) e limpa a tela para a próxima operação.'],
        ['Errou? Sem pânico', 'Ctrl+Z desfaz a última mudança nas rotas. O botão 💾 Salvar (ou Ctrl+S) grava na hora e deixa uma cópia de segurança. Em XMLs e Romaneios você restaura qualquer cópia.']] },

    { id: 'inicio', t: 'Primeiros passos', imgs: [['mural', 'Mural do dia: abre pela logo']], intro: 'O Health Log. monta as rotas do dia a partir dos XMLs da SoftLog: você importa as notas, distribui as cidades e clientes entre os veículos, confere o KM, imprime a folha e fecha o turno. Tudo fica guardado neste aparelho.',
      passos: [
        ['Abrir e instalar', 'Abra o endereço do Health Log. no Chrome (computador ou celular). Em Configurações → Instalar aplicativo (ou no ⬇ da barra do navegador) ele vira um aplicativo na área de trabalho. Depois de instalado, o botão fica cinza.'],
        ['Abertura e versão', 'Ao abrir aparece a animação das barras do Health Log. A versão fica no rodapé do menu lateral. O app se atualiza sozinho ao abrir; se algo parecer antigo, feche e abra de novo (ou Ctrl+F5).'],
        ['Menu lateral', 'Operação: Montar rotas, Notas, XMLs e Romaneios, Folha de rotas, Volumetria, Paradas e Geolocalização. Painel de Gestão: Relatórios, Agendamentos, Divergências e Avisos. Ajustes: Configurações, Cadastros e Manual. A seta ‹ no meio da borda esconde e mostra o menu. Os números ao lado dos itens mostram pendências.'],
        ['Resumo da operação', 'Na parte de baixo do menu: nome da operação, notas, volumes, % alocadas, carros e a hora do último “salvo”. Clicar na logo abre o Mural do dia.'],
        ['Operação Final', 'No Mural, a primeira linha é tudo que entrou no dia. Se alguma nota sair (agendamento, divergência, “não vai hoje”, Base ou fora de rota), aparece embaixo a “Operação Final”, só com o que ficou na rota, e quantas notas saíram por cada motivo.'],
        ['Mural do dia', 'Painel de abertura (clique na logo ou Enter/Espaço nela). Mostra a operação (nome e data, sem repetir a data), notas, volumes, valor, peso e paradas; Cidades (completas, faltando nota, sem carro); Alocação nos carros (% e linhas de notas em carro, valor em carro, valor da rota e o que está fora de rota); Carros; Remetentes (os arquivos do mesmo remetente somam: CAJ 1, 2 e 3 viram Cajamar; VIA MINAS 1 e 2 viram Via Minas; Mesa; DF); Avisos (as observações 📄 das cidades da operação: clique para abrir a cidade); Feriados de hoje (baseado na Geolocalização: em laranja o que é de região que atendemos, em cinza o que não é) e Cópia de segurança.'],
        ['Salvar', 'Tudo é gravado sozinho a cada mudança. O botão flutuante 💾 Salvar (ou Ctrl+S) grava na hora e deixa uma cópia de segurança; clique com o botão direito nele para ver as versões salvas.'],
        ['Tema e sons', 'Claro ou escuro em Configurações → Tema (o escuro é o padrão). Sons de cidade completa e de pop-up podem ser ligados ou desligados em Configurações → Sons.'],
        ['Dados só neste aparelho', 'Operações, observações, preferências e a Api-Key do Meu Danfe ficam apenas no navegador deste aparelho (nada vai para a internet além das consultas de rota, mapa e Meu Danfe). Por isso, tire cópias: baixe a operação e use as cópias de segurança.']] },

    { id: 'importar', t: 'Importar XML e operações', img: 'xmls', intro: 'Uma operação é o dia de trabalho: as notas dos XMLs, os veículos e as rotas. Cada dia importado vira uma operação com a data que você escolher (os Relatórios leem delas).',
      passos: [
        ['Importar os XMLs E os romaneios, tudo no mesmo lugar', 'Em XMLs e Romaneios há UMA área só: arraste de uma vez os XMLs da SoftLog e os PDFs dos romaneios (ou clique e escolha vários). O app mostra uma prévia antes de gravar: notas novas, repetidas e conflitos. Ao confirmar você CONTINUA nesta tela — assim confere se faltou algum XML ou romaneio (embaixo, em verde/amarelo/vermelho) — e vai ao mapa quando quiser (botão “Ir ao mapa” no aviso, ou o menu).'],
        ['Mais opções', 'Bipar notas, operações guardadas e cópias de segurança ficam recolhidas em “Mais opções”, para a tela ficar só com o que você usa todo dia.'],
        ['Destino e data', 'Escolha “adicionar à operação atual” ou “criar uma operação nova” (nome e data). A data certa é importante: é ela que os Relatórios e o Boletim usam.'],
        ['Repetidas e conflitos', 'Nota repetida não entra de novo. Se a mesma nota vier com valores diferentes, ela aparece como conflito e você decide. Arquivo que não é da SoftLog vira um erro explícito.'],
        ['Operações guardadas', 'A lista abaixo traz todas as operações deste aparelho: abrir, baixar (arquivo .json) ou excluir. Abrir uma operação antiga troca a que está na tela.'],
        ['Cópias de segurança', 'Antes de qualquer ação destrutiva (excluir carro com carga, restaurar, encerrar) o app guarda uma cópia. Em “Cópias de segurança” você restaura qualquer uma como uma operação nova.'],
        ['Agendamentos', 'Notas que constam na lista de Agendamentos saem da rota sozinhas (exceto romaneio com MESA no nome). Um pop-up ao abrir o mapa lista as ocultadas; marque as que quer devolver.']] },

    { id: 'romaneios', t: 'Romaneios, bipagem e Romaneio - EXTRA', img: 'xmls', intro: 'O romaneio (PDF da SoftLog) dá motorista, placa e origem e confere se o XML entrou. A bipagem confere as notas na mão.',
      passos: [
        ['Romaneios (PDF)', 'Arraste os PDFs em Romaneios (PDF). Sem camada de texto, o app lê por OCR no próprio aparelho. Ele nunca cria notas: serve só para o cabeçalho e para saber se o XML entrou.'],
        ['Verde, amarelo e vermelho', 'Verde = romaneio e XML ligados. Amarelo = só o XML. Vermelho = só o romaneio. A ligação é por escolha sua, mesmo título, mesmas notas e volumes ou as mesmas NFs.'],
        ['Motoristas', 'Em Cadastros ficam os motoristas (nome → origem e placa). Origem só é perguntada para motorista novo. CPF e CNH não são guardados.'],
        ['Bipar notas', 'Em Bipar notas, bipe a chave de 44 dígitos (ou o número da NF). Bipada ≠ alocada ≠ entregue. Bipe repetido não conta de novo.'],
        ['Botão XML (Montar rotas)', 'O botão XML abre um pop-up para bipar a chave de uma nota que NÃO está nos XMLs. Com a Api-Key do Meu Danfe (Configurações) o app busca cliente, cidade, volumes e valor e a nota entra no ROMANEIO - EXTRA. Sem a chave, ela vai para a lista de extras para você completar à mão.'],
        ['Conferência por origem', 'A tela mostra quantas notas de cada origem já foram bipadas, com barra de progresso.']] },

    { id: 'mapa', t: 'Montar rotas — o mapa', img: 'montar', intro: 'A tela principal: o mapa com uma bolinha por cidade, as janelas flutuantes e a barra de cima.',
      passos: [
        ['Bolinhas e cores', 'Cada cidade com nota é uma bolinha. Anel vazio = sem carro; fatia colorida = a cor do carro que levou; selo amarelo ! = falta nota; selo verde ✓ = completa; bolinha laranja tracejada = fora de rota; cinza com listras = não vai hoje; amarela com relógio = agendamento deixado na rota; ! vermelho em cima = coleta cadastrada; bolinha laranja cheia com ! = coleta numa cidade sem nota hoje (clique e escolha a rota); ★ dourada = prioridade; caminhãozinho = reentrega; papel = observação; relógio azul = tem agendamento; aura vermelha pulsando = verificar. A legenda do canto mostra tudo, com o nome de cada símbolo.'],
        ['Rotas no mapa', 'As linhas tracejadas saem da base (padrão Araraquara) e passam pelas cidades de cada veículo, na ordem das paradas, seguindo as estradas. Onde duas rotas dividem a estrada, as linhas ficam lado a lado. Os números mostram a ordem da parada.'],
        ['Mover e aproximar', 'Arraste para mover; a roda do mouse (ou + e −) aproxima e afasta. “Enquadrar” ajusta o zoom para mostrar a operação. Se uma ou duas cidades estiverem muito longe das outras, ele as deixa de fora para o mapa não ficar pequeno demais (e avisa “N cidade(s) fora do enquadramento”). Clicando em Enquadrar com a tecla Shift apertada, ele mostra TODAS, inclusive as distantes.'],
        ['Realce', 'O botão Realce (no canto do mapa) regula o destaque das cidades do dia: forte, suave ou nenhum. Também regula o vermelho dos feriados.'],
        ['Feriados', 'Cidade da rota do dia que está em feriado fica vermelha. O botão Feriados mostra ou oculta, também em vermelho, as cidades em feriado que não têm nota no dia.'],
        ['Cidade amarela com relógio = agendamento deixado na rota', 'Quando você MARCA a nota de agendamento (deixa ela na rota) e ela é a única nota da cidade, a cidade fica AMARELA com relógio ⏰ até você pôr a nota num carro; depois a cidade usa a cor normal do carro e fica só com o relógio azul. Desmarcou (tirou da rota)? A cidade vira CINZA, como abaixo.'],
        ['Cidade cinza com relógio = só agendamento', 'Quando a ÚNICA nota (ou todas as notas) de uma cidade é de agendamento, ela está FORA da rota: a cidade fica CINZA com listras e um RELÓGIO ⏰ (não vai hoje). Nota de agendamento que vem em qualquer romaneio entra na operação mas sai da rota sozinha; só as do romaneio MESA continuam indo. Dá para abrir a cidade e ver as notas (indisponíveis) e devolver à rota pelo quadradinho: aí a cidade volta à cor normal.'],
        ['Relógio ⏰ = tem agendamento e notas normais', 'Se a cidade tem uma nota de agendamento E também notas normais de rota, ela continua com a cor de sempre e ganha um RELÓGIO azul no canto, só para você saber que parte dela está agendada. Cores: vermelho = feriado · cinza com listras = não vai hoje (sem nota ou fora pelo Romaneio) · amarelo = só agendamento.'],
        ['Reentrega 🚚', 'Caminhãozinho laranja em cima da cidade: ela tem nota de REENTREGA (uma nota que já veio em um dia anterior e voltou até 4 dias depois). Se a cidade tem mais de um símbolo (relógio, papel, caminhão), eles ficam um ao lado do outro, sem se cobrir. Dentro da cidade, o cliente e a nota ficam com a linha LARANJA para você priorizar. Veja a seção “Reentrega e pedido duplicado”.'],
        ['Pedido duplicado ⛔', 'Se a MESMA nota volta depois de mais de 4 dias, não é reentrega: é pedido repetido. A linha do cliente e da nota fica VERMELHA dentro da cidade (e a legenda mostra “Pedido duplicado”). Nota de agendamento nunca conta, nem cliente repetido (como Unimed): só a mesma NOTA.'],
        ['Verificar 🔍 (botão direito na cidade)', 'Clique com o BOTÃO DIREITO numa cidade do mapa (no celular/tablet, segure o dedo) e escolha “Marcar VERIFICAR (ver B.O.)”. A cidade passa a PULSAR em vermelho, com anel tracejado e o selo VERIFICAR, bem visível para você lembrar de olhar um B.O. nela. Para tirar, botão direito de novo → “Desmarcar VERIFICAR” (ou Desfazer). Funciona também na janela do mapa na segunda tela. Vale para a operação do dia.'],
        ['Prioridade ★', 'A estrela aparece em todo lugar, mesmo com a NF já num carro: na janela Pendentes (na linha da cidade e na da NF), na janela da cidade (no título do cliente, antes de expandir, e na linha da NF) e na lista do veículo. Estrela dourada GRANDE em cima da cidade: ali há uma nota marcada como prioridade. Para marcar, abra Buscar nota (Ctrl+L), ache a NF e clique na ★ ao lado dela (clique de novo para tirar). Dentro da cidade o cliente e a nota ganham uma ★. Fica na operação do dia e aparece na legenda.'],
        ['Observação 📄', 'Um papel amarelo em cima da cidade avisa que há observação guardada de algum cliente ou nota dela (veja “Editar informações”).'],
        ['Visual do mapa', 'Em Configurações → Visual do mapa: Padrão (cidades destacadas), Simplificado (só as bolinhas e os caminhos que saem delas) ou LIMPO (para a rota já montada: sem cidades pintadas, só o veículo escolhido em destaque, as outras rotas bem fracas e sem nome nas cidades já completas). A escolha é sua e fica neste aparelho.']] },

    { id: 'cidade', t: 'Cidades, clientes e notas', img: 'cidade', intro: 'Clicar numa cidade abre a janela dela com os clientes e as notas para distribuir entre os veículos.',
      passos: [
        ['CNPJ ou CPF do cliente', 'Embaixo do endereço de cada cliente aparece o CNPJ ou o CPF do destinatário, já com pontos, barra e traço. Vem do XML; se o XML não trouxer, a linha não aparece.'],
        ['Peso do cliente e de cada NF', 'Na linha de cada cliente aparece o PESO TOTAL dele (junto de notas e volumes); ao abrir o cliente com a seta ▸, cada NF mostra o seu peso em kg.'],
        ['Buscar cidade acha QUALQUER cidade', 'Em Buscar cidade (Ctrl+C) dá para digitar o nome de qualquer cidade do Brasil, mesmo as que não têm nota hoje. As que têm nota aparecem normais; as SEM rota no dia aparecem em CINZA, com “sem rota hoje”. Use ↑ ↓ e Enter (ou clique): nas cinzas o mapa vai até a cidade e marca ela com um anel cinza e o nome; nas normais abre a janela da cidade. Esc ou abrir outra cidade tira a marca.'],
        ['Abrir a cidade', 'Clique na bolinha, na lista de Pendentes ou escreva o nome em Buscar cidade. Dá para ter várias janelas de cidade abertas ao mesmo tempo; clicar de novo numa cidade aberta só a traz para a frente.'],
        ['Marcar e concluir', 'Marque clientes (ou abra a seta ▸ e escolha notas uma a uma) e clique em Concluir → Carro N. O botão “todos” marca todas as notas livres. Cancelar descarta as marcações. Enter também conclui.'],
        ['Levar para', 'Sem nenhuma janela de veículo aberta aparecem todos os carros em “Levar para”; clicar num carro abre a janela só dele. Com UMA janela de carro aberta, as notas vão para ele (não aparece escolha). Com duas ou mais, só aparecem os carros das janelas abertas.'],
        ['Cinza = já está em outro carro', 'Nota ou cliente de outro carro fica cinza com a etiqueta do carro. “Liberar” devolve para você poder mover. Concluir mostra um aviso com Desfazer.'],
        ['Ordenar clientes', 'A caixa A–Z / Maior volume / Maior valor ordena os clientes. Com a janela em foco, Ctrl+V gira a ordem.'],
        ['Selecionar todas', 'Na lista de Pendentes, o quadrado ao lado da cidade põe TODAS as notas e clientes dela no carro escolhido de uma vez (e desmarcar tira de novo).'],
        ['Fora de rota', 'No cabeçalho da cidade, “marcar fora de rota” tira a cidade do trabalho do dia (continua no mapa e na lista de baixo). “trazer para a rota” desfaz.']] },

    { id: 'veiculos', t: 'Veículos e rotas', imgs: [['rotas', 'Janela Rotas alargada: os carros viram colunas'], ['focar', 'O Focar (Ctrl+F): um quadradinho por veículo']], intro: 'Carro, Van e Caminhão diferem só pelo nome. Cada veículo tem a sua cor, a sua janela e a sua sequência de cidades.',
      passos: [
        ['Criar', '+ Carro, + Van e + Caminhão na barra de cima. Ao criar, a janela do veículo NÃO abre sozinha: para abri-la, clique no veículo na lista Rotas e aperte o botão ⧉. Só se espera um caminhão: o segundo pede confirmação.'],
        ['Janela do veículo', 'Mostra o resumo (valor, volumes, paradas, peso, cidades e KM), as cidades na ordem (numeradas) e as notas. A faixa lateral e o cabeçalho levam a cor do carro. Dá para mover, redimensionar, recolher (–) e fechar (✕).'],
        ['Mudar a ordem dos veículos na janela Rotas', 'Na janela Rotas, ARRASTE o cartão de um veículo (pelo título, na parte colorida) e solte em cima de outro para trocar a ordem em que eles aparecem. É só para VISUALIZAR: a Folha de rotas, a impressão e os relatórios continuam na ordem de criação. A ordem fica guardada para a operação do dia. Ctrl+V na janela gira entre ordem sua, maior volume, valor e peso.'],
        ['2 rotas para o mesmo motorista', 'Na janela Rotas (ou na janela do veículo), clique com o BOTÃO DIREITO no nome do motorista (no tablet, segure o dedo). Marque as cidades inteiras ou só as notas que vão para a Rota 2 e clique em Criar a 2ª rota. Cada rota tem a sua cor e aparece separada no mapa, no KM, na Folha, nas etiquetas e na Relação NFs, como “Nome · Rota 1” e “Nome · Rota 2”. Dali em diante, ao colocar uma nota para ele (janela da cidade, Pendentes ou Agendados), o app pergunta para qual rota vai; quem tem uma rota só continua igual. São duas viagens do MESMO carro: ele conta como 1 carro (no Mural e nos contadores), o rastreio e o R$/KM valem para as duas rotas, o alerta de valor é de cada rota (as cargas não vão juntas) e, na janela KM, a Rota 1 e a Rota 2 aparecem em linhas separadas, uma embaixo da outra. Para mudar notas de rota, clique com o botão direito de novo; lá também tem “Juntar numa rota só”. Excluir a Rota 2 faz o mesmo: as notas dela voltam para a Rota 1, não para as pendentes. Nos dois casos cada cidade volta para o mesmo lugar da sequência que tinha antes de dividir (a 2ª parada volta a ser a 2ª). Na lista “mover para” do veículo você já escolhe a rota pelo nome.'],
        ['Lista Rotas', 'O botão Rotas abre a lista com todos os veículos. A janela própria do carro abre SÓ no botão ⧉ (Abrir janela) do cartão; clicar no carro, em “Levar para” ou no Focar não abre janela. Clicar no carro só seleciona, dá zoom na rota dele e mostra/esconde as cidades dentro da lista. A janela Rotas nasce com 21 QUADRADOS do mesmo tamanho, como a Folha de rotas; os vazios (tracejados) criam o próximo carro ao clicar, e você pode passar de 21 sem limite. Arrastar um quadro muda a ordem também na Folha. Alargando a janela para o lado, aparecem mais colunas de quadrados, conforme cabem.'],
        ['Trocar Carro / Van / Caminhão', 'Criou o veículo do tipo errado? Clique no lápis (✎) e escolha o tipo certo em “Tipo”. As cidades, as notas, o motorista, a cor e o rastreio ficam como estão; só o nome muda (por exemplo, Carro 3 vira Van 1). O número fica o mesmo se estiver livre naquele tipo; senão vai para o próximo livre. Ctrl+Z desfaz. Trocar para Caminhão com outro já existente pede confirmação.'],
        ['Coleta em outro PC', 'Com a nuvem ligada, a coleta cadastrada num PC aparece em poucos segundos no outro, no mapa e dentro da cidade, sem recarregar a página.'],
        ['Motorista e cor', 'O lápis (✎) edita o nome do motorista e a cor do carro. As cores vêm em grupos: Suaves, Fortes, Claras e Neon, mais “Outra cor” para escolher qualquer uma. Rastreio: o botão alterna sem marca → sim → não.'],
        ['Ordem das paradas', 'A ordem é a em que você foi adicionando as cidades: o app não reordena sozinho. Para mudar, arraste a cidade (⠿) ou use ▲ e ▼.'],
        ['Mover notas', 'Marque notas na janela do veículo e use “mover para” outro carro ou “tirar do veículo”. Ao marcar a cidade inteira, as notas dela vão juntas.'],
        ['Botão Avisos e nomes maiores', 'Na barra de cima do mapa há o botão ⚠ Avisos (Alt+U): abre a aba Avisos (reentrega e pedido duplicado). Os nomes das cidades no mapa agora são MAIORES, para ler sem esforço enquanto monta a rota. Em Configurações o visual LIMPO deixa o mapa calmo depois de montar tudo.'],
        ['Avisos do veículo', 'Alerta amarelo: valor acima do limite que VOCÊ definiu (campo “alerta acima de R$”); com rastreio SIM o aviso fica verde. Aviso azul/verde de rodagem mínima (padrão 400 km, campo “aviso abaixo de”): só aviso, não obriga.'],
        ['Excluir', 'O ✕ do veículo com carga pede confirmação, guarda uma cópia de segurança e devolve as notas para as pendentes (excluir a Rota 2 devolve para a Rota 1). Dá para Desfazer.'],
        ['Focar (Ctrl+F)', 'Abre um pop-up com um quadradinho por veículo (número, tipo e cor). Clique, ou use o teclado, para ir ao mapa e enquadrar a rota inteira: o NÚMERO sozinho escolhe o CARRO (1 a 9), Ctrl + número escolhe a VAN e Alt + número o Caminhão — assim Carro 1 e Van 1 não se confundem. Fica aberto até você fechar (✕ ou Ctrl+F de novo) e pode ir para a segunda tela (⇥).']] },

    { id: 'pendentes', t: 'Pendentes e Romaneios (janelas)', img: 'montar', intro: 'Duas janelas ajudam a decidir o que sai hoje.',
      passos: [
        ['Cidades pendentes', 'Lista as cidades que ainda têm nota sem carro, com notas, volumes e valor que FALTAM. Filtre pelo nome e/ou pela UF (a caixa “Todas as UFs” mostra só as cidades de um estado, e o rodapé passa a somar só aquela UF), ordene por A–Z, maior volume, maior valor ou MAIOR PESO (Ctrl+V gira). Cada cidade mostra o peso que ainda falta (kg) e o rodapé soma o peso total pendente. O rodapé soma o que ainda falta. Clique com o BOTÃO DIREITO num veículo para: Abrir rota (abre a janela Rotas e a rota dele pisca para você achar fácil), Editar nome, Trocar cor ou Deletar rota (apaga a rota toda, com confirmação).'],
        ['Ver as notas', 'A seta ▸ ao lado do nome abre as notas da cidade, das mais caras para as mais baratas, com o carro de cada uma.'],
        ['Concluídas', 'Duplo clique no contador mostra também as cidades completas. Fora de rota e Não vão hoje ficam em seções que abrem e fecham no fim da lista.'],
        ['Tirar por romaneio, por cidade ou por NOTA', 'No botão Romaneios você escolhe o tamanho do corte: “tirar o romaneio inteiro” (e “voltar o romaneio inteiro”); desmarcar uma CIDADE; ou abrir a cidade com a seta ▸ e desmarcar só algumas NOTAS (a cidade fica meio-marcada e mostra “2 de 5 vão”). Notas tiradas saem dos carros e dos totais; marcar de novo traz de volta; Desfazer vale em todos.'],
        ['Totais do romaneio', 'Cada romaneio mostra, mesmo fechado, o TOTAL de volumes, peso e valor. Aberto, cada cidade mostra os seus volumes, peso e valor e, no fim da lista, aparece a linha “Total” (e “Vai hoje”, em amarelo, quando você tirou alguma nota).'],
        ['Romaneios', 'O botão Romaneios abre um cartão por romaneio de hoje. Abra e DESMARQUE as cidades que não vão hoje: as notas saem dos carros e dos totais. Uma cidade sem nenhuma nota restante fica cinza com listras no mapa; dá para abrir e ver as notas, mas não dá para pôr em carro. Marcar de novo traz de volta. Tem Desfazer.']] },

    { id: 'km', t: 'KM, tempo e pedágio', img: 'km', intro: 'O KM é uma estimativa por estrada, de sede de cidade a sede de cidade, sem trânsito. Nunca é inventado: se o serviço de rotas falha, o app avisa e desenha curvas.',
      passos: [
        ['Como o Google Maps (padrão)', 'A rota mais rápida por estrada (serviço OSRM), a que mais se parece com a do Google Maps; o desenho da linha no mapa também segue essas estradas. Em Configurações → Cálculo do KM você pode trocar para “Caminho mais curto” (menor distância, aceitando estradinha e vicinal; só nesse modo aparecem os ícones de pedágio).'],
        ['KM do veículo: ida e VOLTA DIRETA', 'Todo veículo SAI da base (Araraquara) e a ida passa pelas cidades na ordem. Da ÚLTIMA cidade ele volta DIRETO para a base, pelo caminho próprio dela até lá: o app NÃO refaz o caminho da ida. A base não conta como parada. O KM e o tempo são a soma dos trechos da ida mais esse trecho de volta. Aparece no cartão do veículo e, ao clicar num trecho, o mapa mostra o KM e a rodovia.'],
        ['Botão KM', 'Abre uma janela que calcula SOZINHA o KM de cada rota e soma o KM Total (colunas Ida, Volta e Total: a ida é da base até a última cidade, a volta é a volta direta à base; com mais de um veículo há uma linha Total no fim), atualizando em tempo real enquanto os trechos chegam. Abaixo da tabela, cada veículo tem o “trecho a trecho” (abra para ver cada cidade → cidade com KM e tempo, e a “Volta direta” separada). “Recalcular tudo” refaz.'],
        ['Quanto a rota vale (agregados)', 'Em Cadastros → Agregados ficam os motoristas agregados com PLACA, TIPO (Fiorino, Van, Van baú, Caminhão) e a FAIXA, que é quanto ele ganha por KM (ex.: R$ 1,10). Quando o veículo tem o nome do motorista, a janela KM mostra a coluna R$/KM e o VALOR da rota = KM da rota (o número inteiro que aparece na tabela) × a faixa. Em cima fica o VALOR TOTAL DOS AGREGADOS. É só uma conta em cima do KM estimado: não é folha de pagamento.'],
        ['Como pôr o motorista na rota', 'Clique no lápis do veículo e comece a digitar o NOME (ou a PLACA) no campo Motorista: aparece uma lista. Use as setas ↑ ↓ e Enter para escolher (ou clique). Digitar a placa inteira e dar Enter também grava o nome. Escolheu, o Enter seguinte salva.'],
        ['Motorista “Informado”', 'Motorista sem faixa no cadastro (ou que não está na lista) aparece como Informado: na janela KM há um campo para você digitar o R$/KM daquele dia (ex.: 1,5). O valor fica guardado no veículo daquela operação e entra no total.'],
        ['Importar a planilha dos agregados', 'Em Cadastros → Agregados, “Importar planilha (.xlsx)”: o app lê a planilha no próprio aparelho (FIORINOS, VANS, VANS BAÚS e CAMINHÕES, cada um com PLACA e FAIXA DE CALCULO; o “-” vira Informado). Importar de novo atualiza as faixas sem duplicar e mantém o nome que você já ajustou. “Baixar cópia (.json)” guarda uma cópia, que também dá para importar. Esses dados ficam só neste aparelho: não vão para as operações, cópias nem para o Git.'],
        ['Folha de rotas', 'A folha traz a linha KM TOTAL de cada rota e o total geral.'],
        ['Linhas no mapa', 'As linhas tracejadas (ou fixas, em Configurações) seguem as estradas, como no My Maps: partem sempre de Araraquara, passam pelas cidades na ordem e terminam na última cidade. Perto das cidades a linha é simplificada (poucas retas, sem as ruinhas e voltas da cidade) — só o desenho muda, o KM é sempre o da estrada inteira. A volta para a base NÃO é desenhada, mas é sempre calculada e somada no KM e no tempo. Dois botões no canto do mapa, acima do Realce, escolhem o que aparece: Base: Sim/Não (o tracejado de Araraquara até a 1ª cidade de cada carro) e Retorno: Sim/Não (a linha da volta, da última cidade até Araraquara; começa em Não). Escondidas, as linhas continuam existindo: o KM e o tempo sempre saem e voltam à base. Perto das cidades o app tira os laços e voltas em U da estrada e junta as faixas, para a linha chegar limpa na bolinha.'],
        ['Botões Base e Retorno (Sim / Não)', 'Ficam no canto do mapa, acima do Realce. Retorno: Sim desenha também a linha da volta (última cidade → Araraquara); Retorno: Não (padrão) a esconde. Base: Sim = o tracejado sai de Araraquara e vai até a primeira cidade de cada carro. Base: Não = esse trecho some do mapa, mas continua existindo: o KM e o tempo seguem saindo da base. Serve para quem prefere o mapa mais limpo. A escolha é lembrada e vale também no mapa da outra tela.'],
        ['Pedágio', 'No modo “Caminho mais curto” o ícone $ marca o começo de trechos com pedágio (informação do serviço de rotas). No modo Como o Google Maps não há ícone de pedágio. O app não evita pedágio.'],
        ['Cache', 'Cada trecho calculado fica guardado por 30 dias neste aparelho; o mesmo trecho não é pedido de novo.']] },

    { id: 'buscar', t: 'Buscar nota, Editar informações e observações', img: 'editar', intro: 'Encontre qualquer nota e corrija o que veio errado no XML.',
      passos: [
        ['Buscar nota (Ctrl+L)', 'Digite NF, cliente, cidade, endereço ou origem. Enter escolhe a nota, centra o mapa na cidade e deixa a nota marcada. ↑ e ↓ navegam. Ctrl+V ordena a lista.'],
        ['Presente, Agendamento, Divergência', 'Cada nota tem três estados: ✓ presente (vai na rota), A agendamento e ! divergência (sem volumes ou volumes parciais). Agendamento e divergência SAEM da rota, mas continuam na operação e nos relatórios.'],
        ['Editar informações (botão direito)', 'Clique com o botão direito num cliente (ou numa nota) da janela da cidade, da tabela Notas, da busca ou da lista do veículo. Dá para mudar volumes, valor, endereço, número e CIDADE (com a opção de valer para as outras notas do cliente). O que veio no XML fica guardado e há “voltar ao XML”.'],
        ['Observação do cliente ou da nota', 'Escreva, por exemplo, “Cliente recebe até 14h”. A observação fica guardada para sempre. Sempre que esse cliente ou nota estiver na rota do dia: aparece o papel 📄 em cima da cidade, uma faixa amarela dentro da janela da cidade e um aviso ao abrir a operação.'],
        ['Cancelar', 'Cancelar (ou Esc) fecha sem mudar nada. Ctrl+Z não desfaz edição de volumes, valor ou endereço.']] },

    { id: 'geo', t: 'Geolocalização, regiões e feriados', img: 'geo', intro: 'Mostra a região (rota) e a base que atendem cada cidade, no mesmo padrão do Health Search.',
      passos: [
        ['Consultar', 'Digite a cidade (ex.: Varginha, Marília) e veja a região e a base dela no cartão: na lista, ensinada por você, automática (fora das listas, mas no meio de uma região, com % de certeza) ou fora.'],
        ['Mapa', 'Cada município é pintado pela região. Automática = preenchimento claro e contorno tracejado; ensinada = contorno escuro; “Não fazemos” = cinza. A legenda esconde/mostra cada lista. “Estradas” liga o mapa de ruas; “Abrir em outra janela” abre só o mapa; “Tela cheia” amplia.'],
        ['Ensinar e confirmar', 'No cartão da cidade: Confirmar (aceita a automática), “Corrigir para…” + Ensinar, e Esquecer (apaga o que você ensinou). Em “Para conferir” ficam as automáticas das cidades da operação, com “Confirmar todas”.'],
        ['Alimentar', 'O botão Alimentar traz listas novas: arraste PDF (com texto ou escaneado) ou TXT, ou cole a lista. O app corrige a grafia, mostra uma prévia editável (nome, tipo, apelidos) e só grava em “Salvar lista”. Título com BASE vira base.'],
        ['Editor de regiões', 'Delimitar: escolha em “Aplicar em” a região (ou base, ou + Nova) e clique, em ordem, nas cidades-limite; “Fechar e aplicar” põe as de dentro na lista. “Não fazemos” deixa a cidade cinza. “Esquecer” tira a cidade das listas e a deixa sem nada, na cor normal. Lacunas grava as automáticas. Também há cor, nome e apelidos de cada lista e Desfazer.'],
        ['Feriados', 'Os feriados estaduais e municipais vêm da internet (e ficam guardados). A cidade em feriado fica vermelha no mapa da Geolocalização e das rotas; o cartão da cidade lista os feriados e deixa incluir ou tirar um (“não é feriado”).'],
        ['Fora de rota', 'Só lista LKR, BH, Cajamar (ou DF) e que não esteja em nenhuma região atendida é fora de rota. Cidade que não está em nenhuma lista conta como EM ROTA.'],
        ['Importar do Health Search', 'Em Alimentar → Trazer o mapa do Health Search: leia o “Backup do banco” (.json ou .json.gz) e as regiões, bases e etiquetas ensinadas SUBSTITUEM as atuais (com cópia de segurança).']] },

    { id: 'notas', t: 'Notas, Agendamentos e Divergências', imgs: [['notas', 'Tela de Notas'], ['agendados', 'A janela Agendados (Ctrl+"): marcada = na rota, desmarcada = fora da rota']], intro: 'As telas de consulta e de exceções.',
      passos: [
        ['Cadastrar agendamento (como no Health Search)', 'Em Agendamentos, o cartão “Cadastrar agendamento”: escolha NF ou Cliente, digite o número da NF (ou o nome do cliente, e se quiser a cidade), a data, o horário e a observação, e Salvar (ou Enter). A nota sai da rota na hora. “Excluir os que já passaram” limpa a lista.'],
        ['Trazer os agendamentos do Health Search', 'No Health Search baixe o “Backup do banco”; em Agendamentos aqui, “Trazer do Health Search” e escolha o arquivo. Entram os agendamentos por NF e por cliente e os clientes fixos (um item por cidade). Repetidos não duplicam; os por pedido ficam de fora (o Health Log não tem número de pedido). O Health Log não consegue ler a nuvem do Health Search, por isso é pelo arquivo.'],
        ['Devolver à rota pela janela da cidade', 'Na janela da cidade, as notas que não vão hoje (agendadas ou tiradas pelo Romaneio) aparecem em “Não vão hoje” com um quadradinho: marque para devolver a nota (ou, na linha do cliente, todas as notas dele) à rota. A cidade deixa de ficar amarela/cinza na hora. Tem “Desfazer” no aviso.'],
        ['Cliente com várias NFs (janela Agendados)', 'Cliente com mais de uma nota agendada aparece em UMA linha só, com a seta ▸ e a quantidade de notas. Clique na linha para abrir as notas (sublinhas) e marcar/desmarcar uma a uma: desmarcar só a NF que você quer devolve apenas ela à rota; as outras continuam agendadas. O quadradinho do cliente marca ou desmarca todas de uma vez (fica “meio marcado” quando só parte das notas está agendada), e o “→ Carro” da linha leva todas as notas do cliente para o carro escolhido; o “→ Carro” de cada sublinha leva só aquela NF.'],
        ['Bipar na janela Agendados', 'No alto da janela Agendados tem o campo de bipar: bipe a chave de 44 dígitos (ou digite a NF) e Enter. A nota é cadastrada como agendamento e sai da rota na hora, igual ao Health Search. A data, o horário e a observação são os do cartão “Bipar NF” da tela Agendamentos.'],
        ['Janela Agendados (Ctrl + " ou Alt+A)', 'O botão Agendados (fica com borda amarela quando há nota agendada hoje) abre uma janela só com as notas de agendamento do dia: o quadradinho funciona como nas outras janelas: MARCADO = a nota fica na rota; DESMARCADO = a nota sai da rota (agendada). Quem você devolve continua na lista, marcada, para dar para tirar de novo. Ou use “→ Carro” para devolver e já pôr no carro escolhido no alto da janela. Vale também na 2ª tela (⇥).'],
        ['Notas', 'Tabela com todas as notas da operação: NF, origem, cliente, cidade, volumes, peso, valor, carro e situação. Clique no título da coluna para ordenar; filtre por carro, origem ou texto; Ctrl+V gira a ordem. Botão direito numa linha edita as informações.'],
        ['Cadastrar clientes na lista', 'Na caixa “Agendamentos cadastrados”, cole uma linha por cliente: NOME; data; hora; observação (data, hora e observação são opcionais). Para valer SÓ numa cidade acrescente @CIDADE, e para valer SÓ para um CNPJ/CPF acrescente #CNPJ. Exemplo: SUPERMED COM IMP DE PROD @CAMBUI #11206099000360. Com CNPJ informado o app usa só o CNPJ (não pega outra filial); sem CNPJ, usa o nome (parte do nome basta).'],
        ['Nota que não está nos XMLs', 'Se a nota bipada ainda NÃO está em nenhum XML, o app consulta o Meu Danfe (precisa da Api-Key em Configurações; cada consulta é cobrada) e já cadastra o agendamento com NOME, ENDEREÇO e CIDADE do cliente, como o Health Search faz. Sem a chave, ele só registra a NF.'],
        ['Bipar NF para agendamento', 'No alto da tela Agendamentos, bipe a chave de 44 dígitos (ou digite o número da NF) e aperte Enter: a nota entra em agendamento NA HORA, com todos os dados dela (cliente, cidade, volumes, valor e origem) e sai da rota. Preencha antes, se quiser, a data, a hora e a observação: elas valem para as próximas bipadas. A lista de agendamentos cadastrados mostra NF, cliente, endereço e cidade (o que já estava só com a chave se completa ao abrir a tela; se faltar, a linha diz o motivo e tem o botão “buscar dados”). Embaixo aparece o que foi bipado, uma linha por nota (verde = entrou; amarelo = a nota ainda não está nos XMLs: ela fica registrada e sai da rota quando o XML entrar). Dá para desfazer com Ctrl+Z ou voltando a nota para a rota na lista.'],
        ['Agendamentos', 'Cole a lista de agendamentos (a lista do Health Search é colada aqui). As notas dessa lista saem da rota. A tela mostra o que está agendado, data e hora; “voltar para a rota” devolve a nota.'],
        ['Divergências', 'Notas sem volumes ou com volumes parciais (informe quantos chegaram). Elas saem da rota e aparecem aqui até serem resolvidas.'],
        ['Contadores', 'Os números do menu mostram quantas notas há em cada situação.']] },

    { id: 'volumetria', t: 'Volumetria', img: 'volumetria', intro: 'A lista dos endereços que recebem MUITO volume, para você se preparar (ajudante, carrinho, espaço no carro).',
      passos: [
        ['Onde fica', 'No menu lateral, logo abaixo de “Folha de rotas” (atalho Alt+Shift+V).'],
        ['A regra dos 17 volumes', 'Só entra o endereço que soma 17 volumes ou mais (as notas do mesmo endereço somam volumes, peso e valor): uma nota avulsa com 17 ou mais, OU várias notas do mesmo endereço (mesma rua, número e CEP) que, somadas, chegam a 17. Exemplo: três notas para a Avenida Pio XII, 100, com 8 volumes cada, viram UMA linha com 24 volumes. Notas agendadas ou tiradas no Romaneios não contam.'],
        ['O que aparece', 'Uma folha no estilo da folha impressa de vans: título “FOLHA DE VOLUMETRIA”, “OPERAÇÃO dia data” e uma tabela de cabeçalho cinza com Cliente, Endereço completo (rua, número, bairro, CEP), Peso, Cidade / UF, Volumes e Valor NF. As cidades vão de A a Z e, dentro da cidade, os maiores volumes vêm primeiro. No fim, UMA linha de total: “TOTAL DESTA LISTA”, só com os endereços que estão na própria planilha. Tirou ou recolocou notas (Romaneios, agendamento, XML novo, bipagem)? A aba se atualiza NA HORA e já pode imprimir.'],
        ['Mudar o número', 'No campo “Mostrar endereços com pelo menos … volumes” você troca o 17 por outro número; o app lembra a sua escolha.'],
        ['Imprimir', 'O botão “Imprimir / salvar PDF” gera a folha de volumetria na HORIZONTAL (A4 paisagem), usando a folha toda, com o cabeçalho padrão (título e a logo da empresa grande no canto).']] },
    { id: 'base', t: 'Base', img: 'base', intro: 'O relatório de tudo que ficou na Base, por cidade, com o histórico dos dias anteriores (D+), para conferir e imprimir.',
      passos: [
        ['Onde fica', 'No menu lateral, logo abaixo de “Paradas”, com a mesma casinha vermelha que marca a cidade da Base no mapa (atalho Alt+Shift+B).'],
        ['O que mostra', 'As notas marcadas como Base E todas as que ainda não foram para nenhum carro (se não está alocada, teoricamente está na Base — a lista encolhe sozinha conforme você aloca). Ficam de fora agendamento, divergência, romaneio tirado e cidade fora de rota. As cidades vêm de A a Z e, dentro de cada uma, as notas pelo nome do cliente (A a Z). Colunas, nesta ordem: Dias de atraso · Data que chegou · NF · Cliente · Volumes · Peso · Valor. Dias de atraso = quantos dias passaram desde a expedição (1 dia laranja, 2 ou mais vermelho); sem a data de expedição o app usa a de emissão.'],
        ['Histórico em tempo real', 'Não existe botão de comparar: o app compara sozinho com as operações anteriores. A coluna “Dias de atraso” (D+) conta pela DATA DA OPERAÇÃO, nunca pela data da NF: a nota que ficou do dia 21/12 aparece no dia 22/12 como D+1; a que ficou em 21 e 22 aparece no dia 23 como D+2, e assim por diante. Nota que nunca passou por aqui é do 1º dia (—). Contam no histórico as notas que NÃO foram alocadas em carro e as com DIVERGÊNCIA; só o agendamento fica de fora. Se você criar depois a operação de um dia que fica no meio (ex.: 19/12 entre 18 e 20), o dia 20/12 já passa a contar o histórico dela. Vale a DATA e as notas daquele dia, não quantas rotas existem nela: pode haver 20 operações do dia 21/12 que elas contam como um dia só (nota que saiu em carro em qualquer uma não ficou na Base). No fim da aba há o “Histórico da Base”: uma linha por dia anterior, com quantas notas ficaram na Base, volumes, valor e quantas ainda estão na Base hoje.'],
        ['Colocada em rota depois', 'Se a nota ficou na Base num dia e NÃO voltou no XML do dia de operação seguinte, o app entende que ela saiu para a rua (esqueceram de pôr no carro ou marcaram Base errado). Ela não conta como Base: no relatório daquele dia vai para a lista “Colocadas em rota depois” e no Histórico da Base aparece na coluna “Em rota depois”. Sem o XML do dia seguinte, nada muda.'],
        ['Porcentagem alocada', 'Nota colocada na Base conta como alocada na porcentagem “alocação nos carros” (Mural, Final de Turno).'],
        ['Totais', 'Cada cidade termina com uma linha TOTAL da cidade (notas, volumes, peso e valor) e o relatório termina com o TOTAL DA BASE, somando todas as cidades.'],
        ['Tirar nota da Base', 'Abra a cidade e marque a nota que está em “não vai hoje” para devolvê-la à rota; a aba se atualiza sozinha. Para imprimir use “Imprimir / salvar PDF” (A4 em pé, mesmo cabeçalho das outras folhas). Cidade não é cortada ao meio: se não couber, passa inteira para a folha seguinte, e o total da Base sai só no fim.']] },
    { id: 'paradas', t: 'Paradas', img: 'paradas', intro: 'O resumo de cada cidade que está na rota, de A a Z, para conferir e imprimir.',
      passos: [
        ['Onde fica', 'No menu lateral, logo abaixo de “Volumetria” (atalho Alt+Shift+P).'],
        ['O que mostra', 'Uma linha por cidade, com Volumes, Paradas, Peso e Valor. PARADAS = quantos clientes (endereços) a cidade tem. No fim, a linha TOTAL com o número de cidades e as somas de volumes, paradas, peso e valor (só do que está na folha).'],
        ['Só o que está na rota', 'Cidades que você tirou no Romaneios (como o DF), agendamentos e divergências NÃO entram. Se você colocar de volta, a aba se atualiza sozinha e já pode reimprimir com a cidade.'],
        ['Imprimir', '“Imprimir / salvar PDF” gera a folha de paradas na VERTICAL (A4 em pé), com o mesmo cabeçalho e estilo das outras folhas.']] },
    { id: 'folha', t: 'Folha de rotas', img: 'folha', intro: 'O documento do dia: uma rota por veículo, pronto para imprimir.',
      passos: [
        ['O que mostra', 'Cabeçalho padrão (igual ao da Volumetria e das Paradas): título “ROTA dd/mm/aaaa”, a hora de emissão e a logo da empresa grande no canto. Um cartão por veículo: o NOME DO MOTORISTA numa faixa colorida (quando tem motorista o número do carro some; sem motorista aparece Carro 3, Van 1…), as cidades em linhas numeradas, uma por linha, e VOLUMES, PARADAS, VALOR e KM TOTAL. No fim, a barra preta com os totais.'],
        ['Ordem e recado de cada rota', 'Na prévia, ARRASTE o quadro da rota (pelo título, o ⠿ do canto) e solte SOBRE outro: os dois trocam de lugar (os vizinhos não se mexem): vale para a folha, a janela Rotas, a impressão e as etiquetas. O último quadro, vermelho, é a BASE (fixo, não arrasta e não entra nos totais). Na última linha de cada cartão você escreve um recado, por exemplo “Coleta de Pirangi” ou “Agendamento Raia”: ele sai impresso e nas etiquetas. Os dois ficam guardados neste aparelho.'],
        ['Aviso de incompleta', 'Se ainda há notas sem carro aparece um aviso amarelo com quantas e quanto valem.'],
        ['Imprimir só alguns veículos', 'Ao clicar em Imprimir abre um pop-up com todos os veículos (Carro 1, Carro 2… Van 1… Caminhão 1), conforme o que está criado. No canto fica a caixa “Todos”. Marque só os que você quer — por exemplo Carro 1, 2 e 3 — e clique em Imprimir: saem só esses (os totais da folha também contam só os marcados). Depois a folha volta a mostrar todos. Dica: imprima, corte os quadradinhos com a régua e entregue a cada motorista.'],
        ['Imprimir', 'A folha sai em 2 páginas quando há notas na Base: a 1ª com todas as rotas em letra grande e a 2ª só com a BASE, em várias colunas. O botão “Imprimir / salvar PDF” abre a impressão (A4 paisagem). O app já pede margem zero ao navegador (só 4 mm de respiro). Se mesmo assim sair data, título e link nas bordas, é uma opção do próprio navegador: na janela de impressão abra “Mais definições”, desmarque “Cabeçalhos e rodapés” e ponha “Margens” em “Nenhuma” (ele lembra dessa escolha). Aí a folha ocupa o máximo do A4. Na impressão a faixa do motorista sai escura (forte também em preto e branco) com letra branca e as linhas de cidade com divisórias. O resto sai em PRETO (volumes, paradas, valor, KM), com cartões enxutos e do mesmo tamanho de letra, e o total numa linha só. A folha SEMPRE cabe numa única página: o app escolhe sozinho o número de colunas e o tamanho da letra para tudo ficar legível.'],
        ['Mandar no WhatsApp', 'Na Folha de rotas, o botão WhatsApp (atalho Alt+Shift+W) pergunta quais veículos vão aparecer e baixa a folha em uma imagem JPEG grande, sem a Base. Anexe a imagem na conversa e marque “HD” para não perder qualidade.'],
        ['Relação de NFs por carro', 'O botão Relação NFs (atalho Alt+Shift+R) pergunta quais veículos e imprime o “explodido” de cada um, em folha própria (A4 em pé): as cidades NA ORDEM em que a rota foi montada e, em cada cidade, as notas com ORIGEM, NF, cliente, endereço, volumes, peso e valor. A origem vem do nome do romaneio: MESA, CAJ (Cajamar) ou DF. Em cada cidade saem primeiro as notas da Mesa, depois as de Cajamar e por último as do DF (dentro de cada origem, clientes de A a Z). Tem o total de cada cidade, o total do carro e o recado da rota. Veículo sem notas não sai.'],
        ['Etiquetas para o motorista', 'Ao lado de Imprimir está o botão Etiquetas (atalho Alt+Shift+E). Escolha os veículos (e, se quiser, marque também a BASE: ela sai como mais uma etiqueta com o que ficou; vem desmarcada e “Todos” não a marca) e saem 4 etiquetas por folha A4 em pé, uma por veículo, bem grandes: nome do motorista, tipo e número do veículo, a sequência das cidades, paradas, volumes, peso e KM (e o recado da rota). Corte a folha ao meio nos dois sentidos, na linha cinza tracejada: cada etiqueta fica com a mesma borda branca nos quatro lados. Imprima com “Margens: Padrão” e escala 100%.'],
        ['Carro vazio também sai', 'Todo veículo criado aparece na folha e na escolha de impressão, mesmo sem notas (o cartão mostra “sem cidades”).']] },

    { id: 'coletas', t: 'Coletas', img: 'coletas', intro: 'Cadastre as cidades onde há coleta no dia. Quando a cidade entra em um carro, o app avisa e escreve o recado na rota.',
      passos: [
        ['Cadastrar', 'Na barra de cima do mapa, botão Coletas (atalho Alt+D). Digite a cidade (a lista ajuda, ex.: Espírito Santo do Pinhal/SP), uma observação se quiser e o dia (já vem o da operação) e clique em Adicionar. Para tirar, use o ✕.'],
        ['O aviso', 'Quando você coloca uma cidade que tem coleta em algum carro, abre um pop-up avisando em qual carro ela entrou.'],
        ['O recado na rota', 'Ao mesmo tempo, o app escreve “Coleta de Espírito Santo do Pinhal” na observação daquela rota: aparece na última linha do cartão da Folha de rotas e nas etiquetas dos motoristas. Você pode editar o texto na Folha.'],
        ['O ! vermelho e a coleta como cliente', 'Toda cidade com coleta pendente ganha um ! VERMELHO em cima, no mapa (está na legenda). Ao abrir a cidade, a coleta aparece como um cliente selecionável: “Coleta em Espírito Santo do Pinhal”. Marque-a (com o carro escolhido) e “Coleta de …” entra na observação da rota; o ! some. Também dá para escolher a rota no seletor da janela Coletas, mesmo para cidade fora de rota.'],
        ['Bolinha laranja (cidade sem nota)', 'Se a coleta é numa cidade que não tem nenhuma nota hoje, ela aparece no mapa como uma BOLINHA LARANJA com “!” (está na legenda, “Coleta s/ nota”). Clique nela, escolha o carro/van que vai fazer a coleta e “Coleta de …” entra na observação da rota; a bolinha some. Escolheu o carro errado? A bolinha fica na COR do carro escolhido e você pode clicar nela de novo para TROCAR de carro (o recado sai da rota antiga e entra na nova) ou tirar de qualquer rota.'],
        ['Cada coleta vale um dia', 'A coleta vale para a data que você escolheu. Passou o dia, ela só fica na lista até você tirar.']] },
    { id: 'nuvem', t: 'Nuvem online: a mesma operação em todo aparelho', img: 'nuvem', intro: 'Sem login e sem senha: todo aparelho com o mesmo CÓDIGO DE ACESSO vê e mexe na mesma operação, ao vivo. Quem montou a rota e foi embora deixa tudo salvo: você abre em outro PC e a rota está lá, do jeito do último clique.',
      passos: [
        ['Como funciona', 'A operação aberta é sincronizada item a item a cada poucos segundos e logo depois de cada clique. Duas pessoas mexendo em notas diferentes não se atrapalham; no MESMO item vale o último clique. Abrir outra operação ou fazer o Final de Turno vale para todos: os outros aparelhos acompanham sozinhos. O selo ☁, embaixo no meio da tela, mostra o estado (ao vivo / enviando / sem internet).'],
        ['Preparar (uma vez)', 'No seu Supabase: SQL Editor → cole o arquivo ferramentas/supabase.sql → Run. Em Project Settings → API Keys copie a chave PUBLICÁVEL (publishable/anon). NUNCA use a chave secreta (secret/service_role) no app.'],
        ['Conectar o primeiro aparelho', 'Configurações → Nuvem online → Abrir a Nuvem (ou Alt+W) → cole a URL do projeto e a chave publicável → deixe o código em branco (o app cria um longo e aleatório) → Conectar. O que já existe neste aparelho sobe para a nuvem.'],
        ['Conectar os outros', 'Em ☁ (Alt+W) copie o “link de acesso” (ou leia o QR no tablet) e abra o link no outro aparelho: ele pergunta se pode conectar. O link leva URL, chave e código só depois do # (não vai a nenhum servidor). Quem tiver o link entra: trate como senha e mande só para quem pode mexer na operação.'],
        ['Sem internet', 'O app continua funcionando e guarda tudo no aparelho; quando a internet volta, envia e recebe. O indicador fica laranja (“sem internet — guardado aqui”). Nada se perde.'],
        ['Segurança dos dados', 'O servidor só recebe o carimbo (SHA-256) do código, nunca o código; as tabelas ficam fechadas e só respondem a quem prova que sabe o código. Se a nuvem trocar uma operação deste aparelho por outra diferente, o app guarda antes uma cópia (Cópias de segurança) e o servidor guarda por 30 dias o que foi sobrescrito. NÃO sobem: chaves de API (Meu Danfe, Spotify, YouTube), TURN e caches.'],
        ['Se o código vazar', '☁ → “Apagar tudo da nuvem…”: apaga o que está lá e este aparelho sai da nuvem; depois conecte de novo com um código NOVO (campo em branco) e mande o novo link só para quem deve ter.'],
        ['Sair deste aparelho', '☁ → “Desconectar este aparelho”: os dados daqui continuam aqui e a nuvem continua com o que já foi enviado.']] },
    { id: 'reentrega', t: 'Reentrega e pedido duplicado', img: 'cidade', intro: 'O app guarda as operações de todos os dias. Quando uma nota que já veio antes aparece de novo, ele avisa para você priorizar a entrega (reentrega) ou perceber um pedido repetido.',
      passos: [
        ['Como o app percebe', 'Ao importar os XMLs, cada nota é comparada com as operações guardadas de dias anteriores (mesma chave de 44 dígitos, ou NF + remetente + destinatário). Só vale a NOTA igual: o mesmo cliente com outra nota (como Unimed) não conta. Nota de agendamento nunca conta.'],
        ['Reentrega D+1, D+2… (a nota que ficou)', 'Reentrega é a nota que já tinha entrado em uma operação de um dia anterior e voltou. O app conta os dias desde a PRIMEIRA vez que a NF entrou: D+1 = de ontem, D+2 = de antes de ontem, e assim por diante (até D+999). Elas entram sozinhas como reentrega, sem pop-up. Na janela da cidade a NF de reentrega D+2 ou mais fica VERMELHA (etiqueta “reentrega D+N”) e a D+1 fica laranja; a linha do cliente que tem mais de uma NF fica laranja e cada NF mostra a própria cor. A conta usa SÓ o histórico do próprio app: a NF 555 que entrou numa operação no dia 12 e volta no dia 14 aparece como D+2. NF que nunca passou por aqui é do 1º dia (D+0) e NÃO é reentrega — as datas de emissão e de expedição do XML não entram mais na conta. Se quiser o pop-up de confirmação de volta, é só pedir.'],
        ['Como aparece', 'No mapa a cidade ganha um CAMINHÃOZINHO: LARANJA = reentrega D+1 (ficou de ontem) e VERMELHO LATEJANDO = D+2 ou mais (urgente). A estrela continua sendo a PRIORIDADE. Na aba Notas, cada linha tem uma faixa de cor: VERDE = nota de hoje, AMARELO = de ontem, VERMELHO = de mais de 1 dia (a legenda fica no canto de cima, à direita). Tudo está na legenda do mapa.'],
        ['Tela Reentregas (antes Avisos)', 'Menu lateral, Painel de Gestão, Reentregas (Alt+Shift+A) ou o botão Reentregas no mapa (Alt+U). Mostra, por dia: PEDIDOS DUPLICADOS (notas que foram bipadas duplicadas) e depois REENTREGAS D+1, D+2… Dentro de cada D+N vem a cidade e, embaixo, as notas com NF, cliente, peso, valor, volumes e a data em que a NF chegou pela primeira vez. Botões: Dia da operação, Últimos 30 dias, Tudo, Copiar lista; dá para filtrar por datas e procurar por NF, cliente ou cidade.'],
        ['Pedido duplicado', 'Agora é a nota BIPADA mais de uma vez na bipagem: ela aparece na seção PEDIDOS DUPLICADOS da tela Reentregas.'],
        ['Cores dos carros e mapa claro', 'As cores dos carros são visíveis sem ser estouradas, e não há vermelho entre elas (vermelho é a Base e o alerta). Carros criados antes ganham sozinhos a cor nova do mesmo lugar. Os nomes das cidades não somem no zoom aberto: ficam menores e, quando não cabem embaixo da bolinha, vão para cima; cidade com mais de 15 notas tem o nome um pouco maior. No cabeçalho do carro, Rastreio fica DOURADO enquanto não marcado e VERDE quando confirmado. No tema claro o mapa é verde-água no estilo do Google Maps (rios azuis, estradas cinza-azuladas com o número); no tema escuro continua o mapa de ruas escurecido.'],
        ['Base (carro fixo, vermelho)', 'Em “Levar para:” o primeiro botão é sempre a BASE (vermelha): serve para as notas que ficaram no galpão e não vão para rota hoje. Marque a cidade/cliente, escolha Base e Concluir. A cidade fica CINZA se só tiver notas da Base; as notas aparecem na Folha de rotas no último quadro (BASE) e, no dia seguinte, entram na regra de reentrega. Para devolver à rota use o botão “voltar para a rota” da cidade. O vermelho não é mais usado nos carros. Se a ÚNICA nota (ou só notas) de uma cidade ficou na Base, a cidade fica VERMELHA no mapa e ganha uma CASINHA vermelha em cima (em vez de cinza); a legenda mostra “Ficou na Base”. Cidade com outras notas continua normal.']] },
    { id: 'turno', t: 'Final de Turno', imgs: [['turno', 'O resumo do Final de Turno']], intro: 'Resume o dia e encerra a operação para começar a próxima.',
      passos: [
        ['Resumo', 'O botão ☀ Final de Turno mostra o resumo (notas, volumes, valor, % alocadas, cidades completas/parciais/pendentes, bipagem, agendamentos, divergências, fora de rota, veículos com KM e o que ficou pendente). Copiar e WhatsApp mandam o texto.'],
        ['Guardar', 'Só “Guardar” grava (com confirmação): registra o turno, faz cópia de segurança, GUARDA a operação (os Relatórios leem dela) e LIMPA a tela: XMLs, notas, veículos e rotas. A próxima importação começa uma nova operação.'],
        ['O que ficou no chão', 'Ao guardar, toda nota que não está em nenhum carro é marcada como NA BASE (menos as de agendamento, que têm data). Ela aparece na aba Base e, se voltar outro dia, conta o D+.'],
        ['Ver guardados', 'Ver guardados lista os turnos anteriores. Cancelar não muda nada.']] },

    { id: 'rel', t: 'Relatórios e Boletim diário', img: 'boletim', intro: 'Painel de Gestão → Relatórios tem duas abas.',
      passos: [
        ['PowerPoint', 'O botão Baixar PowerPoint (Alt+Shift+X) gera um arquivo .pptx do que está na tela: comparativo de dois períodos, um período (mês) ou o boletim do dia. Os textos, as tabelas e as barras podem ser editados no PowerPoint. O arquivo é montado no próprio aparelho. No “Um período” entram também o dia a dia, todas as cidades e todos os clientes, em quantos slides forem precisos.'],
        ['Demanda e valor das entregas', 'Compara períodos (ou mostra um só) com paradas previstas, notas fiscais, ticket por parada, valor, volumes, peso, principais destinos e clientes. Em “Um período” o relatório vem completo: além do resumo e da carga, traz o dia a dia, TODAS as cidades e TODOS os clientes (paradas, notas, volumes, peso e valor, do maior para o menor valor, com total), em quantas folhas A4 forem precisas. Atalhos: mês atual, mês anterior, anterior × atual e últimos 30 dias. Uma parada é um endereço por dia; nota repetida entre operações conta uma vez.'],
        ['Boletim diário', 'Um boletim por dia de operação (◀ ▶, data, Hoje, Último dia): valor da operação, notas, cidades, paradas, volumes e kg com ▲▼ sobre o dia anterior; carga por transporte (Carro, Van, Caminhão, A definir); agendamentos e divergências.'],
        ['Gráficos e comparativos', 'Dois gráficos da semana (volumes e valor, segunda a domingo, com o melhor dia em destaque) e comparativos com o dia anterior, o mesmo dia da semana passada, a semana, o mês e o ano, mais os últimos dias. O histórico começa no dia da primeira rota criada.'],
        ['Imprimir', 'O botão Imprimir gera A4 retrato com a logo em todas as páginas.']] },

    { id: 'celular', t: 'Celular e tablet', imgs: [['toque', 'No celular deitado: as janelas viram folhas; no tablet, painéis pequenos no canto']], intro: 'O Health Log. também abre no celular e no tablet. Ele percebe sozinho que o aparelho é de toque (ou que a tela é pequena) e troca o jeito de mostrar as janelas. Para montar o dia inteiro o ideal é o computador ou o tablet; no celular serve bem para olhar, conferir e ajustar um carro.',
      passos: [
        ['Instalar', 'Android: abra o endereço no Chrome e use “Instalar aplicativo”. iPhone/iPad: no Safari, “Compartilhar → Adicionar à Tela de Início”. Ele vira um ícone, como qualquer aplicativo.'],
        ['Esconder a legenda e a caixa de botões do mapa', 'No tablet e no computador, a LEGENDA fica encostada no limite esquerdo da tela e tem uma setinha (‹) colada nela que a esconde (a seta fica no limite da tela; toque em › para mostrar; atalho Alt+E). Os botões Base, Retorno, Realce e Feriados ficam juntos numa CAIXA encostada no limite direito da tela, com outra setinha (›) colada nela para esconder a caixa inteira (Alt+Y). O que você escolher fica lembrado. Vale no tablet E no computador (telas largas). Com o mapa em OUTRA TELA são duas telas: a legenda e a caixa de botões ficam na tela do mapa (que tem as próprias setas e lembra a sua escolha); na tela principal, que vira só a parede das janelas, as setas somem.'],
        ['Janelas no tablet e no celular', 'No TABLET (tela média, toque) cada janela vira um painel pequeno encostado no canto de baixo à direita (cerca de 400 px), para o mapa continuar à vista; abrir outra janela a coloca por cima. No CELULAR (tela estreita) as janelas sobem de baixo como folhas. Em qualquer um, o ✕ do título fecha e o conteúdo se ajusta ao tamanho.'],
        ['Mover e redimensionar a janela no tablet', 'No tablet as janelas ficam no canto, mas você pode mudar: SEGURE o dedo na janela (de preferência no título) por 2 segundos sem mexer (o aparelho vibra e a janela ganha contorno verde-água = “móvel”). Aí arraste com o dedo para onde quiser e, para mudar o tamanho, arraste as bordas grossas da direita, de baixo ou o canto. Se ficar 3 segundos sem mexer, a janela deixa de ser móvel (tudo fica guardado e volta igual na próxima vez). Mexeu o dedo antes dos 2 segundos? Era só rolagem, nada muda. No celular as janelas continuam sendo folhas fixas.'],
        ['Gire o aparelho', 'No celular em pé aparece um aviso pedindo para virar o aparelho na horizontal. Vire e o app abre. No tablet não é preciso.'],
        ['Janelas viram folhas', 'Cada janela (cidade, veículo, KM, Rotas, Música, Manual…) sobe de baixo como uma folha que ocupa quase toda a tela, uma na frente da outra. Para voltar, toque no ✕. Não há arrastar nem redimensionar: o espaço é aproveitado inteiro.'],
        ['Barra de cima', 'A barra de botões rola para o lado com o dedo. No toque aparecem dois botões a mais, Focar e Manual, que no computador são o Ctrl+F e o Ctrl+M.'],
        ['Editar informações', 'No lugar do botão direito, segure o dedo por meio segundo sobre o cliente ou a nota: abre o Editar informações.'],
        ['O mapa', 'Arraste com um dedo para mover e use o gesto de pinça (dois dedos) para aproximar e afastar. Toque na bolinha para abrir a cidade.'],
        ['O que não existe no celular', 'Atalhos de teclado (use os botões), “Mapa em outra tela” e o botão ⇥ (só fazem sentido com dois monitores). O Spotify não toca dentro do navegador do celular (regra do Spotify): use o aplicativo do Spotify ou a aba YouTube da Música.'],
        ['Seus dados no celular', 'Os dados ficam em cada aparelho, então o celular abre vazio. Para levar uma operação do computador: baixe o arquivo .json da operação e, no celular, use XMLs e Romaneios → Restaurar de um arquivo. Não há sincronização automática entre os dois.']] },

    { id: 'sync', t: 'Sincronização com o tablet', imgs: [['sincronizacao', 'O botão Sincronização mostra o QR Code para o tablet ler']], intro: 'O PC é o mestre e o tablet é um espelho que também comanda: o tablet abre do jeito que o PC está, você mexe fora do galpão e o PC se atualiza sozinho. Como um console portátil que também funciona no dock.',
      passos: [
        ['Ligar o tablet (uma vez por turno)', 'No PC, clique no botão Sincronização (ou Alt+S). Aparece um QR Code. No tablet, abra o Health Log: a tela só mostra “Ler QR Code”. Toque nele e aponte a câmera para o QR Code do PC. Se a câmera do app não abrir, use a câmera normal do tablet e toque no link, ou digite o código que fica em “Código para digitar”.'],
        ['O que o tablet faz', 'Abre exatamente na operação, no veículo e na parte do mapa em que o PC estava. Tudo que você fizer nele (colocar nota em carro, marcar agendamento, observações…) aparece no PC, e o que você fizer no PC aparece no tablet. Uma etiqueta no rodapé mostra “● Sincronizado” ou “○ Sem conexão · N mudanças pendentes”.'],
        ['Sem sinal de Wi-Fi', 'Tudo bem: o tablet continua funcionando e guarda o que você fez. Ele fica tentando em segundo plano, sem parar, e assim que o Wi-Fi volta manda tudo sozinho ao PC. Se as duas pontas mexeram na mesma coisa enquanto estavam separadas, vale o que foi feito no tablet.'],
        ['O que só o PC faz', 'Importar XML, abrir outra operação e o Final de Turno são do PC. No tablet esses botões avisam “faça no PC”.'],
        ['Quando acaba', 'A sincronização só termina quando o PC guarda o Final de Turno (ou clica em “Parar sincronização”). Aí o tablet desconecta e volta para “Ler QR Code” — mesmo que estivesse sem sinal na hora: ele é avisado quando voltar. No dia seguinte, leia o QR Code de novo.'],
        ['Redes diferentes e privacidade', 'O PC e o tablet NÃO precisam estar no mesmo Wi-Fi: basta cada um ter internet (até 4G), sem cadastrar nada. O app tenta primeiro a ligação direta entre os dois aparelhos; se ela não abrir (redes diferentes), passa sozinho para a retransmissão pela internet: a etiqueta mostra “· pela internet” e o resto funciona igual. Tudo que passa pela internet vai CIFRADO com uma chave que só existe no QR Code: os servidores públicos (ntfy.sh, HiveMQ e EMQX) só veem texto embaralhado, não guardam nada e não enxergam notas, clientes nem valores. Opcional, só para quem quiser a ligação direta mesmo entre redes: cadastrar um servidor TURN em Sincronização → Redes diferentes (ex.: conta grátis no metered.ca: crie o app, abra TURN Server, gere a credencial e copie os endereços turn:/turns:, o usuário e a senha para os campos; vários endereços separados por espaço) e leia o QR Code de novo. Paletes/capacidade não entram.'],
        ['O tablet não puxou os dados?', 'Se o teste da conexão mostrar os corretores ✘ e só o ntfy.sh ✔ (rede que bloqueia portas), a versão 1.12.1 já leva tudo pelo ntfy.sh sozinha. As notas, os XMLs, os veículos, as rotas, os agendamentos e as observações vêm do PC logo depois de ler o QR Code (pode levar alguns segundos numa operação grande). Se a etiqueta do tablet mostrar “Sem conexão”, toque nela: aparece o “último problema”, onde parou e o botão “Testar a conexão” (também no PC), que diz com ✔/✘ se o aparelho alcança ntfy.sh e os dois corretores. Confira: o Health Log aberto no PC com a Sincronização ligada, os dois com internet e sem VPN ou rede que bloqueie sites de mensagens (ntfy.sh, broker.hivemq.com, broker.emqx.io).'],
        ['Um tablet por vez', 'Se outro tablet ler o mesmo QR Code, ele assume e o anterior desconecta. Fechar o PC não encerra a sincronização: ao abrir de novo ela volta sozinha.']] },
    { id: 'janelas', t: 'Janelas flutuantes e segunda tela', intro: 'As janelas são como post-its sobre o mapa.',
      passos: [
        ['Mover e redimensionar', 'Arraste pelo título. As bordas direita e de baixo e o canto redimensionam. O conteúdo acompanha o tamanho: encolhe quando a janela fica estreita e cresce (até certo ponto) quando você a alarga, para sempre aproveitar o espaço. Posição e tamanho são lembrados.'],
        ['Janela fora da vista (clique duplo)', 'Se uma janela ficou grande demais ou foi parar fora da tela e o ✕ sumiu, dê um CLIQUE DUPLO no título (a barra de cima da janela): ela se encaixa na tela de agora, diminuindo se precisar, e o ✕ volta a aparecer. Toda janela flutuante tem o ✕ para fechar.'],
        ['Em foco', 'A janela clicada fica em foco (moldura destacada): é nela que Ctrl+V age. A que você mexeu por último vem para a frente.'],
        ['Mapa em outra tela', 'O botão Mapa em outra tela abre o mapa numa janela para o segundo monitor; esta tela vira uma parede para as janelas. TODA janela tem sempre o botão ⇥ (ir para a segunda tela) e ⇤ (voltar), esteja ou não em uso: se a segunda tela ainda não estiver aberta, o clique abre o mapa na outra janela e leva a janela clicada para lá. Vale também para o Focar, a Música e o Manual. A posição e o tamanho na segunda tela são lembrados à parte.'],
        ['A cidade abre onde você deixou', 'A janela da cidade lembra em qual tela você a deixou: se você a mandou para a segunda tela (⇥), a próxima cidade que abrir (mesmo depois de concluir ou fechar a anterior) abre ali, no lugar em que você a deixou. Para voltar à tela principal, use o ⇤ na janela da cidade.'],
        ['Manual na tela (Ctrl+M)', 'Ctrl+M abre o Manual numa janela flutuante (de novo, fecha). As folhas se ajustam à largura da janela e, no sumário, cada linha é um atalho para a folha.'],
        ['Parede', 'Na tela das janelas, o botão Cor de fundo escolhe entre 24 cores (as do tema atual primeiro; no tema claro também há cores ESCURAS, assim o mapa pode ser claro e a tela das janelas escura) ou uma cor livre. No tema claro as janelas acompanham a cor escolhida: fundo escuro deixa as janelas escuras no mesmo tom.'],
        ['Resetar', 'Configurações → Janelas flutuantes → Resetar padrão devolve tamanho e posição de todas.'],
        ['Pop-ups', 'Os pop-ups abrem na mesma tela de onde você clicou.']] },
    { id: 'barra', t: 'Barra de cima: esconder e escolher botões', img: 'barra', intro: 'A barra dos botões (+ Carro, + Van, Música, KM…) pode ficar enxuta ou sumir, e a busca continua à mão.',
      passos: [
        ['Setinha branca (Alt+F)', 'A setinha BRANCA embaixo da barra (Alt+F) esconde a barra inteira: sobra só a faixa de resumo do carro. Clique de novo para voltar. Com a barra escondida, Ctrl+C (Buscar cidade) abre uma janelinha de busca no alto da tela e Ctrl+L abre a busca de notas; os atalhos Alt+letra de todos os botões continuam funcionando.'],
        ['Escolher os botões', 'Configurações → Botões da barra de cima: desligue o que você não usa (+ Van, + Caminhão, Música, KM…). O botão some da barra, mas o atalho continua. “Mostrar todos” devolve tudo. Se desligar Buscar cidade, o Ctrl+C abre a janelinha de busca.']] },
    { id: 'bloco', t: 'Bloco de notas', img: 'bloco', intro: 'Um bloco de notas de verdade, flutuante, para anotar telefone, recado ou lembrete sem sair do mapa.',
      passos: [
        ['Abrir e fechar (Ctrl+N)', 'Botão Bloco na barra de cima ou Ctrl+N (de novo, esconde). A janela abre com o cursor no texto. Nos navegadores comuns o Ctrl+N pode ser da própria aba (abre janela nova): no aplicativo instalado ele é do Bloco; o botão Bloco funciona sempre.'],
        ['Formatar (como no Word)', 'Selecione um trecho e use a segunda linha de botões: N negrito (Ctrl+B), I itálico (Ctrl+I), S sublinhado (Ctrl+U), R riscado, Marca-texto (5 cores e um botão para tirar), Letra (cor normal e 5 cores) e Sem formato. Sem nada selecionado, o botão vale para o que você for digitar. Texto colado de fora entra sem formatação. A impressão sai com a mesma formatação.'],
        ['Escrever', 'Escreva à vontade; o texto fica guardado neste aparelho (não vai para as cópias nem para a nuvem) e volta quando você abrir de novo. Limpar apaga tudo (pede confirmação); A− e A+ mudam o tamanho da letra.'],
        ['Imprimir', 'O botão Imprimir manda as anotações para a impressora (ou salva em PDF): folha A4 em pé, preto no branco, com o logo e a hora. A cor do papel da janela não sai na folha.'],
        ['Cor do papel', 'Os quadradinhos coloridos trocam a cor do papel (amarelo, branco, azul, verde, rosa, lilás, laranja, cinza, escuro, preto) e o último é uma cor livre. Papel escuro deixa a letra clara sozinho. A cor é só do bloco e fica guardada.'],
        ['Como as outras janelas', 'Tem ✕, ⇥ para a segunda tela, arrasta pelo título, redimensiona pelas bordas (tamanho e lugar ficam lembrados) e clique duplo no título encaixa na tela.']] },

    { id: 'musica', t: 'Música (Spotify e YouTube)', imgs: [['musica-spotify', 'Spotify: o player completo'], ['musica-yt', 'YouTube: player, fila e busca']], intro: 'Um player completo de Spotify e de YouTube numa janela flutuante do app, igual às outras janelas. REGRA DE OURO: Ctrl+P (ou o botão ♪) só mostra e esconde a janela — a música CONTINUA tocando. Só o ✕ da janela fecha de vez e para a música.',
      passos: [
        ['Mostrar, esconder e fechar de vez', 'Botão ♪ Música ou Ctrl+P: mostra a janela; de novo, ESCONDE (minimiza) — a música CONTINUA tocando e o botão ♪ ganha um pontinho que pulsa. Para FECHAR DE VEZ (parar a música) use o ✕ da janela. A janela lembra o lugar e o tamanho. Para a segunda tela use o ⇥ do título (com o mapa na outra tela); o YouTube recarrega do mesmo ponto ao mudar de tela.'],
        ['Duas abas', 'No alto: Spotify e YouTube. Uma música de cada vez: ao trocar de aba a outra pausa.'],
        ['O player', 'Capa grande, título, barra de posição (clique para pular), aleatório ⤮, anterior, tocar/pausar, próxima, repetir 🔁 (desligado, lista, uma música), mudo e volume. Quando a janela é pequena o cartão encolhe para sobrar espaço para a lista.'],
        ['Spotify: preparar (uma vez)', 'Abra developer.spotify.com/dashboard, crie um app, ponha a Redirect URI mostrada na janela, marque Web API e Web Playback SDK, copie o Client ID e cole na janela (veja o tutorial do Spotify).'],
        ['Spotify: biblioteca e busca', 'Suas playlists aparecem como cartões e há o cartão Músicas curtidas. Clique num cartão para ABRIR a lista: capa, quantidade de faixas, ▶ Tocar, ⤮ Aleatório e cada faixa com a duração (clique numa faixa para tocá-la; a lista continua depois dela). O ▶ que aparece sobre o cartão toca a lista inteira na hora. A busca acha músicas, playlists e álbuns. O que toca fica destacado com um equalizador.'],
        ['Spotify: fila', 'A aba Fila · a seguir mostra o que toca agora e as próximas músicas; clique numa delas para pular até ela. Tocar dentro do app exige conta Premium (regra do Spotify).'],
        ['YouTube: tocar', 'Na aba YouTube cole o link de um vídeo ou de uma playlist e clique em Buscar (ou Enter). O player toca na janela e, ao acabar um vídeo da fila, toca o próximo.'],
        ['YouTube: buscar e fila', 'Para buscar por nome é preciso uma chave grátis da API do YouTube (veja o tutorial da chave do YouTube). Nos resultados, clique no vídeo para tocar (os resultados viram a fila) ou no ＋ para colocar no fim da fila. Na aba Fila você vê o que vem a seguir, pula para qualquer um, tira com ✕ ou limpa. As buscas recentes ficam como atalhos.'],
        ['YouTube: aleatório, repetir e velocidade', 'Aleatório toca a fila fora de ordem; repetir tem três estados (desligado, repetir a fila, repetir só este vídeo); o botão 1× troca a velocidade (0,75× a 2×).'],
        ['YouTube de verdade', 'Os botões ↗ YouTube e ↗ YouTube Music abrem o site de verdade numa janelinha, na sua conta: busca completa e, com Premium, sem anúncios. O YouTube não deixa colocar o site dentro de outra página, por isso ele abre à parte. No player de dentro da janela os anúncios aparecem como o YouTube decidir e não dá para pular.'],
        ['Atalhos da janela de música', 'Com a janela em foco: Espaço toca/pausa; ← e → andam 5 s; ↑ e ↓ mudam o volume; N próxima; B anterior; S aleatório; R repetir; M mudo.'],
        ['Sem Premium no Spotify', 'Sem Premium use “Ouvir sem login”: cole o link de uma playlist ou álbum e ouça as prévias pelo player incorporado, ou use a aba YouTube.']] },

    { id: 'spotify', t: 'Tutorial: colocar a API do Spotify', intro: 'Passo a passo para ligar o Spotify na janela ♪ Música. É grátis e feito uma vez só por aparelho. Para TOCAR dentro do app a conta precisa ser Premium.',
      passos: [
        ['1. Entrar no painel do Spotify', 'Abra developer.spotify.com/dashboard no navegador e entre com a sua conta do Spotify. Se pedir, aceite os termos de desenvolvedor.'],
        ['2. Criar o app', 'Clique em “Create app”. Em Nome e Descrição escreva o que quiser (ex.: Health Log). Em “Website” pode deixar em branco.'],
        ['3. Redirect URI', 'Abra no Health Log a janela ♪ Música: ela mostra o endereço da “Redirect URI” com o botão Copiar. Cole esse endereço exatamente igual no campo “Redirect URI” do painel e clique em “Add”. Qualquer diferença (barra no fim, http no lugar de https) faz o login falhar.'],
        ['4. APIs usadas', 'Em “Which API/SDKs are you planning to use?” marque “Web API” e “Web Playback SDK”. Aceite os termos e clique em “Save”.'],
        ['5. Copiar o Client ID', 'Abra o app criado, entre em “Settings” e copie o “Client ID” (um texto de 32 letras e números). Não precisa do Client Secret: o Health Log nunca usa nem pede.'],
        ['6. Colar no Health Log', 'Na janela ♪ Música cole o Client ID no campo e clique em Salvar. Depois clique em “Conectar ao Spotify”, entre na sua conta e aceite. Você volta para o app já conectado.'],
        ['7. Conta nova de app (modo desenvolvimento)', 'Todo app novo começa em modo desenvolvimento: só contas cadastradas conseguem entrar. Se a sua não entrar, no painel abra o app → “User Management” e adicione o nome e o e-mail da sua conta do Spotify.'],
        ['Problemas comuns', '“INVALID_CLIENT: Invalid redirect URI”: a Redirect URI do painel não é idêntica à da janela. “Premium required”: tocar dentro do app exige Premium (sem Premium use “Ouvir sem login”). Em outro computador ou navegador repita o passo 6: o Client ID e o login ficam só no aparelho onde foram colocados.']] },

    { id: 'ytchave', t: 'Tutorial: chave do YouTube', intro: 'A busca por nome na aba YouTube usa uma chave grátis do Google. É feito uma vez por aparelho. Sem a chave você ainda cola links.',
      passos: [
        ['1. Projeto no Google Cloud', 'Abra console.cloud.google.com, entre com uma conta Google e crie um projeto (qualquer nome, por exemplo Health Log).'],
        ['2. Ativar a API', 'No menu escolha “APIs e serviços → Biblioteca”, procure por “YouTube Data API v3” e clique em Ativar.'],
        ['3. Criar a chave', 'Em “APIs e serviços → Credenciais” clique em “Criar credenciais → Chave de API” e copie a chave (um texto de uns 39 caracteres).'],
        ['4. Proteger a chave (recomendado)', 'Abra a chave criada e em “Restrições de aplicativo” escolha “Sites (referenciadores HTTP)” e adicione o endereço do Health Log (https://thekingtiago4-bot.github.io/*). Em “Restrições de API” marque só a YouTube Data API v3. Assim, ninguém mais consegue usar a sua chave.'],
        ['5. Colar no Health Log', 'Na janela ♪ Música, aba YouTube, cole a chave no campo “Chave de API” e clique em Salvar. A chave fica só neste aparelho: não vai para operações, cópias de segurança, arquivos baixados nem para o GitHub.'],
        ['A busca dá erro?', 'O app mostra o motivo que o Google devolveu e o que fazer. As causas mais comuns: (1) a chave está restrita a outro site: em Restrições de aplicativo adicione https://thekingtiago4-bot.github.io/* (ou escolha Nenhuma para testar); (2) a YouTube Data API v3 não foi ativada no projeto; (3) a chave foi colada errada; (4) a cota do dia acabou. O site youtube.com abrir normalmente no navegador NÃO prova que a API esteja liberada: são serviços diferentes.'],
        ['Limite do dia', 'A conta grátis tem 10.000 pontos por dia e cada busca gasta 100: dá para umas 100 buscas por dia. Passou disso o YouTube recusa até o dia seguinte; colar link continua funcionando.']] },

    { id: 'glossario', t: 'Glossário: as palavras do app', intro: 'As palavras que mais aparecem, em português simples.',
      passos: [
        ['Operação', 'O dia de trabalho: as notas dos XMLs, os veículos e as rotas daquele dia.'],
        ['Nota (NF)', 'A nota fiscal de uma entrega. Cada nota tem cliente, cidade, volumes e valor.'],
        ['Romaneio', 'O PDF da SoftLog com o motorista, a placa e a origem das notas. Serve para conferir.'],
        ['Parada', 'Um cliente (um endereço) dentro de uma cidade. Uma cidade pode ter várias paradas.'],
        ['Alocada', 'A nota já está dentro de um veículo. Não quer dizer entregue nem conferida.'],
        ['Bipar', 'Passar a nota no leitor de código de barras (ou digitar a chave) para conferir que ela existe.'],
        ['Base', 'De onde os veículos saem e para onde voltam. O padrão é Araraquara (AQA).'],
        ['Fora de rota', 'Cidade que não é atendida (nas listas LKR, BH, Cajamar ou DF). Aparece como bolinha laranja tracejada.'],
        ['Não vai hoje', 'Cidade que você tirou do dia no botão Romaneios. Fica cinza com listras e não entra em carro.'],
        ['Agendamento', 'Nota com data marcada para outro dia. Sai da rota de hoje.'],
        ['Divergência', 'Nota sem volumes ou com volumes faltando. Também sai da rota até ser resolvida.'],
        ['Remetente', 'Quem enviou as notas: Cajamar, Via Minas, Mesa, DF… Vários arquivos do mesmo remetente somam juntos.'],
        ['Reentrega', 'Nota que já veio em um dia anterior e voltou até 4 dias depois: a entrega não saiu antes. O app avisa, marca em laranja e põe um caminhãozinho 🚚 na cidade.'],
        ['Pedido duplicado', 'A mesma nota que voltou depois de mais de 4 dias. Linha vermelha.'],
        ['Observação 📄', 'Um recado seu sobre um cliente ou nota (por exemplo, “recebe até 14h”). Fica guardado para sempre e aparece quando ele estiver na rota.'],
        ['Região e base (Geolocalização)', 'As listas que dizem qual região e qual base atendem cada cidade.']] },

    { id: 'mapanovo', t: 'Mapa novo (opcional)', imgs: [['mapa-novo', 'O mapa novo (Leaflet): ruas, nomes do próprio mapa e a barra de endereços no topo'], ['enderecos', 'A janela Endereços: a linha laranja é um endereço que o mapa não achou']], intro: 'O Health Log tem dois mapas. O Padrão é o de sempre. O Mapa novo (Leaflet) é opcional: mostra as ruas, com os nomes do próprio mapa, e põe cada cliente no endereço dele. Se você não ligar o mapa novo, nada abaixo aparece e o app funciona igual.',
      passos: [
        ['Como ligar e desligar', 'Em Configurações → Motor do mapa, escolha Padrão ou Leaflet. A escolha fica neste aparelho e vale na segunda tela. Para voltar ao de antes, é só escolher Padrão.'],
        ['O que muda no mapa novo', 'Em Configurações → Motor do mapa: Padrão (o mapa de sempre) ou Leaflet (mapa de ruas Leaflet nas cores do app, com régua de escala e os NOMES do próprio mapa, sem repetir os do app, e cada cliente no ENDEREÇO dele (rua e número aparecem bem de perto); arrastar, roda do mouse e pinça no celular). As cidades, rotas e marcas são as mesmas nos dois. O Leaflet precisa de internet para as ruas. A escolha fica neste aparelho e vale na 2ª tela.'],
        ['O botão Endereços só existe no mapa novo', 'Com o mapa Padrão o botão Endereços, a barra de progresso do topo, a janela e o atalho Alt+G ficam escondidos. Eles aparecem sozinhos quando o mapa novo está ligado e em uso.'],
        ['Endereços dos clientes: barra e lista (Alt+G)', 'Com o mapa Leaflet ligado, o app procura no mapa o endereço de TODOS os clientes da operação. Aparece uma barra no topo, de 0 a 100%: a parte verde é o que achou e a parte LARANJA é o que não achou (ex.: “90% · 10 com erro”). Clique na barra, no botão Endereços ou use Alt+G para abrir a lista de todos os endereços. As linhas com erro ficam laranja: corrija a rua, o número ou o bairro e aperte Enter. Se o mapa achar, a linha fica VERDE e o erro some da barra; se não achar, fica AMARELA, o app avisa e o endereço continua em erro (dá para tentar de novo). A correção muda o endereço da nota na operação; o do XML fica guardado. “Tentar de novo os com erro” refaz a busca de todos.'],
        ['Privacidade dos endereços', 'Para achar o ponto no mapa, só saem para a internet a rua, o número, o bairro e a cidade (nunca o nome, o CNPJ nem o valor). Os resultados ficam guardados só neste aparelho por 30 dias.']] },
    { id: 'config', t: 'Configurações e Cadastros', img: 'config', intro: 'Ajustes do aparelho. Nada daqui vai para as cópias de segurança nem para os arquivos baixados.',
      passos: [
        ['Meu Danfe (API)', 'Cole a Api-Key para buscar notas que não estão nos XMLs (cada consulta é cobrada pelo Meu Danfe). A chave fica só neste navegador; o campo não mostra a chave de volta; “Remover chave” apaga.'],
        ['Base de saída', 'A cidade de onde as rotas saem e voltam (padrão Araraquara, AQA).'],
        ['Tema, sons, linha da rota', 'Tema escuro/claro; sons; linha tracejada em movimento ou fixa (inteira, sem setas).'],
        ['Cálculo do KM e visual do mapa', 'Como o Google Maps ou caminho mais curto; mapa Padrão ou Simplificado.'],
        ['Opção escolhida', 'Nas Configurações, a opção que está valendo fica PINTADA com a cor forte do app e um ✓ (as outras ficam só com o contorno). Vale para Música, Visual do mapa, Cálculo do KM e as demais escolhas de dois botões.'],
        ['Música: Completo ou Simplificado', 'Configurações → Música tem duas escolhas, uma para o Spotify e outra para o YouTube. Completo = capa com fundo desfocado e animações. Simplificado = sem fundo desfocado e sem animações (bem mais leve); no YouTube o vídeo vira um mini-player pequeno sobre a miniatura (thumb) e o YouTube usa uma qualidade baixa, gastando menos internet. O YouTube obriga o player a ficar visível, por isso ele não some de vez.'],
        ['Janelas flutuantes e instalar', 'Resetar padrão das janelas e Instalar aplicativo (fica cinza depois de instalado).'],
        ['Cadastros', 'Motoristas cadastrados (nome, origem e placa) e a lista de origens; valem para sempre. Logo abaixo ficam os Agregados (placa, tipo e R$ por KM) que alimentam o valor da janela KM.']] },

    { id: 'faq', t: 'Perguntas e problemas comuns', intro: 'Se algo não saiu como esperado, procure aqui primeiro.',
      passos: [
        ['O mapa está sem estradas ou as linhas estão em curva', 'O app precisa de internet para traçar as estradas. Espere o aviso “Traçando as rodovias…” terminar. Se não terminar, o serviço de rotas pode estar fora do ar: o app avisa e tenta de novo.'],
        ['O KM aparece “calculando…”', 'É normal nos primeiros segundos: cada trecho entre duas cidades é calculado uma vez e guardado por 30 dias. Depois fica instantâneo.'],
        ['Fechei sem querer / perdi uma operação', 'Nada se perde sozinho. Em XMLs e Romaneios há as operações guardadas e as cópias de segurança. Use Restaurar. Também dá para restaurar de um arquivo .json que você baixou.'],
        ['O botão “Mapa em outra tela” não abriu nada', 'O navegador bloqueou a janela nova. Libere os pop-ups para o endereço do Health Log e clique de novo.'],
        ['A música não toca', 'No Spotify, tocar dentro do app exige conta Premium (sem Premium use “Ouvir sem login” ou o YouTube). Se aparecer “não consegui falar com…”, uma extensão (bloqueador de anúncios), o antivírus ou a rede está barrando o endereço: teste em outra rede.'],
        ['A tela parece antiga ou um botão não aparece', 'Aperte Ctrl+F5 para recarregar. O app se atualiza sozinho, mas o navegador às vezes guarda a versão antiga.'],
        ['Posso usar no celular ou no tablet?', 'Pode: veja a seção Celular e tablet. No celular em pé o app pede para virar o aparelho na horizontal.'],
        ['Quero usar em outro computador', 'Os dados ficam em cada aparelho. Baixe a operação (arquivo .json) no primeiro e restaure no segundo, em XMLs e Romaneios → Restaurar de um arquivo.'],
        ['Apertei Ctrl+P e a impressão não abriu', 'É assim mesmo: no app o Ctrl+P é da Música (mostra e esconde a janela; a música continua tocando). Para imprimir use os botões “Imprimir” de cada tela.'],
        ['Como apago tudo?', 'Primeiro baixe o que precisa. Depois, no navegador, “Limpar dados do site” apaga tudo deste aparelho. Para só tirar o que está velho: Configurações → Armazenamento → Limpar dados antigos.']] },

    { id: 'seguranca', t: 'Segurança e privacidade', intro: 'Em poucas palavras: seus dados ficam no seu aparelho e o app não tem senha de administrador para ninguém invadir.',
      passos: [
        ['Onde ficam os dados', 'Operações, observações, preferências e chaves ficam SÓ no navegador deste aparelho. Não existe servidor do Health Log guardando nada, nem login, nem painel de administrador. Por isso ninguém consegue “entrar” colocando algo no endereço (URL) do site: os endereços especiais (como o do mapa em outra janela) só abrem uma tela que já mostra o que está neste aparelho.'],
        ['O que sai para a internet', 'Só o necessário: as coordenadas das cidades para traçar rotas; e, SÓ com o mapa Leaflet ligado e bem de perto, a rua, número, bairro e cidade de cada cliente (para achar o ponto dele no mapa; nunca o nome, o CNPJ ou o valor), o mapa de fundo, os feriados, o Meu Danfe (só a chave da nota que você bipou) e o Spotify/YouTube quando você usa a música.'],
        ['Sincronização com o tablet','Os dados vão direto do PC para o tablet (cifrados). Só o primeiro contato passa pelo ntfy.sh e por um servidor STUN, sem nome de cliente, nota ou valor, e protegido pelo código do QR Code. Nada fica em nuvem.'],
        ['Chaves e senhas', 'A Api-Key do Meu Danfe, o Client ID do Spotify e a chave do YouTube ficam só neste navegador. Não vão para as cópias de segurança, para os arquivos baixados nem para o GitHub. A senha do Spotify o app nem chega a ver.'],
        ['Arquivos baixados', 'O arquivo .json de uma operação tem clientes e valores. Guarde com cuidado e não mande por canais abertos.'],
        ['Proteções do app', 'A página só carrega código do próprio site; textos vindos de XML e de arquivos são tratados antes de aparecer (não executam nada); PDFs são lidos sem permitir código dentro deles; o que você importa é conferido.'],
        ['Boas práticas', 'Bloqueie o computador ao sair, não use computador de outra pessoa para o trabalho, mantenha o navegador atualizado e tire cópias de segurança. Os dados reais da operação nunca devem ir para o GitHub.'],
        ['Limpeza', 'Em Configurações → Armazenamento você vê o que está guardado e limpa o que é velho (rotas em cache vencidas e cópias de segurança muito antigas). As operações nunca são apagadas por ali.']] },

  ];

  /* ---------------------------------------------------------------- ATALHOS (TUDO) ---------------------------------------------------------------- */
  const TECLADO = [
    ['Regra de todos os atalhos', 'O mesmo atalho ABRE na primeira vez e FECHA na segunda. Se fechar fizesse perder algo que você ainda não salvou, o app pergunta antes (“certeza? não está salvo”) e deixa você voltar para salvar.'],
    ['Ctrl + " (aspas)', 'Abre e fecha a janela Agendados: só as notas de agendamento do dia. Marcado = fica na rota; desmarcado = sai da rota (agendada), ou use “→ Carro” para devolver a nota e já pô-la no carro escolhido. (Mesmo do botão Agendados e do Alt+A.)'],
    ['Alt + letra (botões do Montar rotas)', 'Cada botão da tela tem atalho; passe o mouse sobre ele e a dica mostra qual é. Alt+C = + Carro · Alt+V = + Van · Alt+H = + Caminhão · Alt+X = XML · Alt+T = Final de Turno · Alt+K = KM · Alt+P = Pendentes · Alt+R = Romaneios · Alt+O = Rotas · Alt+A = Agendados · Alt+G = Endereços · Alt+S = Sincronização com o tablet · Alt+W = Nuvem online · Alt+Z = cor de fundo (mapa em outra tela) · Alt+J = Instalar o aplicativo · Alt+Q = Enquadrar (com Shift inclui as cidades isoladas) · Alt+M = Outra tela (o mapa em outra tela) · Alt+B = Base · Alt+N = Retorno · Alt+L = Realce · Alt+I = Feriados · Alt+= e Alt+- = aproximar e afastar. (Buscar cidade = Ctrl+C, Buscar nota = Ctrl+L, Música = Ctrl+P, Salvar = Ctrl+S.)'],
    ['Alt + Shift + E / Alt + Shift + F', 'Folha de rotas: Etiquetas / Imprimir. (Alt + U abre os Avisos, no mapa.)'],
    ['Alt + Shift + W', 'Folha de rotas: imagem para o WhatsApp.'],
    ['Alt + Shift + R', 'Folha de rotas: Relação NFs.'],
    ['Alt + Shift + X', 'Relatórios: baixar em PowerPoint.'],
    ['Alt + Shift + 1…0 (menu lateral)', 'Vai direto para a tela: 1 Montar rotas · 2 Notas · 3 XMLs e Romaneios · 4 Folha de rotas · 5 Geolocalização · 6 Relatórios · 7 Agendamentos · 8 Divergências · 9 Configurações · 0 Cadastros. Alt+Shift+A = Avisos · Alt+Shift+V = Volumetria · Alt+Shift+P = Paradas.'],
    ['Ctrl + Espaço', 'Esconde / mostra o menu lateral (o mesmo da seta ‹ na borda do menu).'],
    ['Ctrl + L', 'Buscar nota: abre a janela e leva o cursor para o campo; de novo, fecha (pergunta antes se você estava editando uma nota e não salvou). Enter escolhe, ↑ ↓ navegam, Esc fecha.'],
    ['Ctrl + C', 'Sem nada selecionado e fora de um campo: vai direto para “Buscar cidade”. Com texto selecionado continua copiando.'],
    ['Ctrl + F', 'Abre/fecha o pop-up Focar (um quadradinho por veículo). Vale em qualquer tela e substitui a busca do navegador.'],
    ['Número (1 a 9)', 'Com o Focar aberto (e o cursor fora de campo de texto): vai ao CARRO de mesmo número e enquadra a rota.'],
    ['Ctrl + número', 'Com o Focar aberto: vai à VAN de mesmo número. (Alt + número = Caminhão.)'],
    ['Ctrl + P', 'Mostra e esconde a janela de Música: escondida, a música continua tocando; só o ✕ da janela fecha de vez e para a música. No app o Ctrl+P não imprime.'],
    ['Na janela de Música', 'Espaço toca/pausa · ← → andam 5 s · ↑ ↓ volume · N próxima · B anterior · S aleatório · R repetir · M mudo.'],
    ['Ctrl + N', 'Abre e fecha o Bloco de notas flutuante (no aplicativo instalado; no navegador comum use o botão Bloco).'],
    ['Ctrl + M', 'Abre e fecha a janela flutuante do Manual (para ler sem sair da tela). No sumário, clique numa linha para ir direto à folha.'],
    ['Ctrl + V', 'Na janela em foco, gira a ordem: A–Z → maior volume → maior valor → maior peso → A–Z (Pendentes, clientes da cidade, veículos, Buscar nota) e na tabela de Notas. Dentro de campo continua colando.'],
    ['Ctrl + S', 'Salvar agora: grava e deixa uma cópia de segurança.'],
    ['Ctrl + Z', 'Desfazer a última alteração das rotas (notas movidas, carros, sequência, cidades que não vão hoje). Com a nuvem ou o tablet, desfaz só o que VOCÊ fez: o que o outro aparelho mexeu fica. Não desfaz edição de volumes/valor/endereço.'],
    ['Enter', 'Na janela da cidade: conclui (Concluir → Carro). Em Buscar cidade: abre a cidade (se não tem nota hoje, o mapa só vai até ela). Em Buscar nota, no Bipar notas, no pop-up XML e em campos de confirmação: confirma.'],
    ['Esc', 'Fecha a janela da cidade em foco, o Buscar nota, o editor de regiões e os pop-ups (Cancelar). No pop-up Focar não fecha (use ✕ ou Ctrl+F).'],
    ['↑  ↓', 'Em Buscar nota e em Buscar cidade: escolhe o resultado (Enter abre).'],
    ['Tab', 'Anda entre botões e campos da tela.'],
    ['Enter / Espaço na logo', 'Abre o Mural do dia (pelo teclado).'],
    ['Shift + clique em Enquadrar', 'Segure Shift e clique em “Enquadrar”: o mapa mostra todas as cidades, até as bem distantes que o enquadramento normal deixa de fora.'],
  ];
  const MOUSE = [
    ['Clique na bolinha', 'Abre a janela da cidade (e centra no mapa se veio da busca).'],
    ['Botão direito', 'Num cliente ou nota: Editar informações. No botão Salvar: versões salvas. Em outros lugares é bloqueado (não aparece o menu do Windows); em campos de texto o menu de copiar/colar continua.'],
    ['Arrastar o mapa / roda', 'Mover e aproximar/afastar o mapa. Os botões + e − fazem o mesmo.'],
    ['Passar o mouse', 'Mostra a dica da cidade (clientes, notas, valor, feriado) e os botões escondidos.'],
    ['Duplo clique no contador', 'Na janela Pendentes: mostra ou esconde as cidades completas.'],
    ['Arrastar pelo título', 'Move qualquer janela flutuante; pelas bordas, redimensiona.'],
    ['Arrastar ⠿ (cidade do veículo)', 'Muda a ordem das paradas do veículo (▲ ▼ fazem o mesmo).'],
    ['Clique no cartão do veículo', 'Seleciona o carro, dá zoom na rota dele e mostra as cidades dele na lista Rotas (a janela só dele abre no botão ⧉). O mesmo vale para “Levar para: Carro N”, na janela da cidade: só escolhe o carro.'],
    ['Clique no título da coluna', 'Na tabela Notas: ordena por essa coluna (de novo inverte).'],
    ['Seta ‹ da borda do menu', 'Esconde ou mostra o menu lateral.'],
    ['⇥ / ⇤ no título', 'Manda a janela para a segunda tela / traz de volta. O botão existe em TODA janela: se a segunda tela ainda não estiver aberta, o clique abre o mapa em outra janela e leva a janela para lá.'],
    ['Alargar a janela Rotas', 'Quando cabem dois carros lado a lado, eles viram colunas (e três, quatro… se alargar mais), para não precisar rolar.'],
  ];

  /* ---------------------------------------------------------------- PÁGINAS ---------------------------------------------------------------- */
  const LINHA = 100;   // caracteres por linha (estimativa para quebrar as páginas)
  const linhas = s => Math.ceil(String(s).length / LINHA);
  const CAP = 36;      // linhas úteis por página (sem a cabeça e o rodapé)
  const CUSTO_IMG = 17;

  const fotosDe = s => (s.imgs && s.imgs.length ? s.imgs : s.img ? [[s.img, 'Tela de exemplo (dados de teste)']] : []);
  function secaoEmPaginas(s) {
    const pgs = []; let atual = { itens: [], l: 0 };
    const novo = () => { pgs.push(atual); atual = { itens: [], l: 0 }; };
    atual.l += 3 + linhas(s.intro) + 1;
    atual.l += CUSTO_IMG * fotosDe(s).length;
    s.passos.forEach((p, i) => {
      const custo = 1 + linhas(p[1]) + 0.7;
      if (atual.l + custo > CAP && atual.itens.length) novo();
      atual.itens.push([i, p]); atual.l += custo;
    });
    pgs.push(atual);
    return pgs;
  }
  function tabela2(cab, lista) {
    return '<table class="man-tab"><thead><tr><th>' + esc(cab[0]) + '</th><th>' + esc(cab[1]) + '</th></tr></thead><tbody>' + lista.map(x => '<tr><td><kbd>' + esc(x[0]) + '</kbd></td><td>' + esc(x[1]) + '</td></tr>').join('') + '</tbody></table>';
  }
  M.paginas = function () {
    const versao = (RT.A && RT.A.versao) || '', hoje = new Date().toLocaleDateString('pt-BR');
    const paginas = [];   // { titulo, sub, html }
    // capa
    paginas.push({ capa: true, html: '' });
    // sumário (preenchido depois)
    paginas.push({ sumario: true, html: '' });
    const idx = [];
    for (const s of MAN) {
      const pgs = secaoEmPaginas(s);
      pgs.forEach((pg, k) => {
        const primeira = k === 0;
        const html = (primeira ? '<p class="man-intro">' + esc(s.intro) + '</p>' + fotosDe(s).map(f => '<figure class="man-foto"><img src="manual/' + esc(f[0]) + '.jpg" alt="' + esc(f[1]) + '" loading="lazy"><figcaption>' + esc(f[1]) + ' (dados de teste)</figcaption></figure>').join('') : '') +
          '<ol class="man-passos" start="' + (pg.itens[0][0] + 1) + '">' + pg.itens.map(([i, p]) => '<li><b>' + esc(p[0]) + '</b><span>' + esc(p[1]) + '</span></li>').join('') + '</ol>';
        paginas.push({ titulo: s.t + (primeira ? '' : ' (continuação)'), sub: 'Manual do usuário', html, secao: s.id, primeira });
      });
    }
    // atalhos (teclado e mouse), em páginas próprias
    paginas.push({ titulo: 'Atalhos do teclado', sub: 'Manual do usuário', secao: 'atalhos', primeira: true, html: '<p class="man-intro">Todos os atalhos do Health Log. Quem usa muito fica bem mais rápido: Ctrl+L para achar nota, Ctrl+C para achar cidade, Ctrl+F para focar um veículo, Ctrl+Z para desfazer, Ctrl+M para abrir este manual e Ctrl+P para a música. <b>Lembrete:</b> o Ctrl+P mostra e esconde a janela de música, que continua tocando escondida; só o ✕ da janela fecha de vez.</p>' + tabela2(['Tecla', 'O que faz'], TECLADO) });
    paginas.push({ titulo: 'Mouse e toque', sub: 'Manual do usuário', secao: 'mouse', primeira: true, html: '<p class="man-intro">Tudo o que se faz com o mouse (e, no toque, com o dedo).</p>' + tabela2(['Ação', 'O que faz'], MOUSE) + '<p class="man-dica">Dica: com o mapa em outra tela, os mesmos atalhos valem em qualquer uma das duas telas.</p>' });
    // numeração e sumário
    paginas.forEach((p, i) => { p.n = i + 1; });
    const lista = [];
    for (const s of MAN) lista.push([s.t, paginas.find(p => p.secao === s.id && p.primeira).n]);
    lista.push(['Atalhos do teclado', paginas.find(p => p.secao === 'atalhos').n]); lista.push(['Mouse e toque', paginas.find(p => p.secao === 'mouse').n]);
    const sum = paginas[1];
    sum.titulo = 'Sumário'; sum.sub = 'Manual do usuário';
    sum.html = '<ol class="man-sum">' + lista.map((x, i) => '<li><button type="button" class="man-sum-i" data-man-pag="' + x[1] + '" title="Ir para a página ' + x[1] + '"><span class="n">' + (i + 1) + '</span><span class="t">' + esc(x[0]) + '</span><i></i><span class="p">' + x[1] + '</span></button></li>').join('') + '</ol>';
    paginas[0].versao = versao; paginas[0].hoje = hoje;
    return paginas;
  };
  const cab = (titulo, sub, pag) => '<div class="rl-cab"><div><span>MANUAL DO USUÁRIO &nbsp;/&nbsp; ' + esc(sub) + '</span><h2>' + esc(titulo) + '</h2></div><img src="icons/healthlog.png" alt="Health Log"></div>';
  M.render = function (alvo) {
    const raiz = alvo || $('#man-saida'); if (!raiz) return;
    const pgs = M.paginas(), total = pgs.length, tela = !alvo;
    raiz.innerHTML = pgs.map(p => {
      if (p.capa) return '<section class="rl-pag man-pag man-capa" data-pg="1"><div class="man-capa-topo"><img src="icons/healthlog.png" alt="Health Log"></div><div class="man-capa-meio"><span>MANUAL DO USUÁRIO</span><h1>Health Log.</h1><p>Eficiência Máxima Em Roteirização</p></div><div class="man-capa-rod"><b>Versão ' + esc(p.versao) + '</b><span>' + esc(p.hoje) + ' · Desenvolvido por Tiago</span></div></section>';
      return '<section class="rl-pag man-pag" data-pg="' + p.n + '"' + (tela ? ' id="man-p' + p.n + '"' : '') + '>' + cab(p.titulo, p.sub, p.n) + '<div class="man-corpo">' + p.html + '</div><div class="man-rod"><span>Health Log. · Manual do usuário</span><b>página ' + p.n + ' de ' + total + '</b></div></section>';
    }).join('');
  };
  /* clicar numa linha do sumário leva direto à folha (na tela do Manual e na janela flutuante) */
  const irPagina = (raiz, n) => { const pg = raiz.querySelector('[data-pg="' + n + '"]'); if (pg) pg.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const ligarSumario = raiz => { raiz.addEventListener('click', e => { const b = e.target.closest('[data-man-pag]'); if (b) irPagina(raiz, +b.dataset.manPag); }); };
  /* janela flutuante do Manual (Ctrl+M): as folhas A4 se ajustam à largura da janela */
  M.renderJanela = function () {
    const raiz = $('#man-jan-saida'); if (!raiz) return;
    if (!raiz.dataset.lig) {
      raiz.dataset.lig = '1'; ligarSumario(raiz);
      raiz.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('.man-foto')) e.target.closest('.man-foto').remove(); }, true);
      const ajustar = () => { const c = raiz.parentElement; if (!c || !c.clientWidth) return; raiz.style.setProperty('--mz', Math.max(0.35, Math.min(1.4, (c.clientWidth - 22) / 794)).toFixed(3)); };
      if (typeof ResizeObserver === 'function') new ResizeObserver(ajustar).observe(raiz.parentElement);
      raiz.__ajustar = ajustar;
    }
    M.render(raiz); if (raiz.__ajustar) raiz.__ajustar();
  };
  M.ligar = function () {
    const raiz = $('#man-saida'); if (!raiz || raiz.dataset.lig) return; raiz.dataset.lig = '1';
    raiz.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('.man-foto')) e.target.closest('.man-foto').remove(); }, true);
    ligarSumario(raiz);
    $('#bt-imprimir-man').onclick = () => U.imprimir('man');
  };
  M.secoes = MAN; M.teclado = TECLADO; M.mouse = MOUSE;
})(typeof window !== 'undefined' ? window : globalThis);
