# Fodinha, Ludo, Dobble, Uno, Forca, Mímica, Monopoly, Banco Imobiliário, Dominó & Adedonha

Jogos de mesa multiplayer em Next.js + PartyServer (Cloudflare Workers/Durable Objects) + Supabase (login). Depois do login,
`/lobby` é o menu onde se escolhe o jogo:

| Jogo | Lobby | Partida |
| --- | --- | --- |
| Fodinha | `/lobby/fodinha` | `/game/[sala]` (binding `Main`, `party/server.ts`) |
| Ludo | `/lobby/ludo` | `/ludo/[sala]` (binding `Ludo`, `party/ludo.ts`) |
| Dobble (Spot It!) | `/lobby/dobble` | `/dobble/[sala]` (binding `Dobble`, `party/dobble.ts`) |
| Uno | `/lobby/uno` | `/uno/[sala]` (binding `Uno`, `party/uno.ts`) |
| Forca | `/lobby/forca` | `/forca/[sala]` (binding `Forca`, `party/forca.ts`) |
| Mímica Love Songs | `/lobby/mimica` | `/mimica/[sala]` (binding `Mimica`, `party/mimica.ts`) |
| Monopoly | `/lobby/monopoly` | `/monopoly/[sala]` (binding `Monopoly`, `party/monopoly.ts`) |
| Banco Imobiliário | `/lobby/banco` | `/banco/[sala]` (binding `Banco`, `party/monopoly.ts`) |
| Dominó | `/lobby/domino` | `/domino/[sala]` (binding `Domino`, `party/domino.ts`) |
| Adedonha (Stop) | `/lobby/adedonha` | `/adedonha/[sala]` (binding `Adedonha`, `party/adedonha.ts`) |

Ludo, Dobble e Uno têm "Contra Bots": é uma sala comum do servidor com a URL
`?bots=3&level=hard&color=red` (Ludo), `?bots=3&level=hard&mode=tower` (Dobble) ou `?bots=3&level=hard` (Uno) — o dono
da sala monta e começa a partida sozinho, e o servidor joga pelos bots (como o Modo Teste da Fodinha).
A **Forca** não tem bots: quem escolhe a palavra da rodada é uma pessoa (digitando), e a dica é falada numa call.
**Monopoly** e **Banco Imobiliário** também têm "Contra Bots": `?bots=3&level=hard&limit=40` (limit = rodadas; sem ele, até a falência).
O **Dominó** também: `?bots=3&level=hard&target=6` (com 3 bots são duplas, você e um bot contra dois bots; target = pontos da partida).
A **Adedonha** não tem bots: é pra jogar com gente, de 2 a 10 pessoas.
A **Mímica Love Songs** também não tem bots, e a call é do próprio jogo: videochamada WebRTC dentro da sala (ver
[Videochamada](#videochamada-mímica)).

## Rodando

```bash
cp .dev.vars.example .dev.vars   # uma vez: SUPABASE_URL e SUPABASE_ANON_KEY do Worker (mesmo projeto do .env.local)
npm run dev            # Next em :3000
npm run party:dev      # room servers (os dez jogos) em :1999 — `wrangler dev`
npm test               # vitest
npm run typecheck:worker   # tipos do Worker (o `tsc` da raiz é o do navegador)
```

Os dez jogos rodam no MESMO Worker (`worker/index.ts`, configurado em `wrangler.jsonc`): um Durable Object
por jogo, uma instância por sala. O nome do binding é o segmento da URL (`/parties/ludo/ABCD`), então o código de
sala de um jogo nunca colide com o de outro. O cliente acha o Worker por `NEXT_PUBLIC_PARTY_HOST`
(o nome antigo `NEXT_PUBLIC_PARTYKIT_HOST` ainda vale como reserva).

## Como é feito

Ludo, Dobble, Uno, Forca e Mímica seguem o mesmo molde: regras como funções puras → controlador (permissões + o que
acontece sozinho) → room server fino → telas.

- `src/lib/<jogo>/engine.ts` — regras puras. Ludo: sair da base com 6, capturas, casas seguras,
  barreira, três 6 perdem a vez, chegada exata. Dobble: baralho de 55 cartas (plano projetivo de
  ordem 7 — duas cartas quaisquer têm UM símbolo em comum), modos Torre e Poço, castigo por erro. Uno: 108 cartas,
  Pular/Inverter/+2/Coringa/+4 (o +4 só sem a cor atual na mão — o servidor confere), comprar e jogar, gritar UNO e
  ser pego por quem viu. Forca (2 a 4 pessoas): a cada rodada uma pessoa escolhe a palavra ou frase digitando (sem
  categoria), as outras chutam e dividem UM boneco de 10 partes (cabeça, tronco, braços, pernas, olhos, nariz, boca e
  o chapéu por último), a vez passa a cada chute, chute da palavra inteira custa 2 partes se errar, 40 s por jogada
  com chute automático, e o escolhedor ganha 10 por parte desenhada se a mesa acertar (nada se o boneco fechar). Mímica (2 a 8 pessoas): a cada turno
  uma pessoa recebe uma carta de 4 músicas — 3 do Brasil e 1 internacional, sorteadas de 600 (300 do Brasil e 300 do mundo dos últimos ~40 anos — muita MPB e rock nacional,
  pagode, axé, sertanejo, hits dos anos 80/90/2000 e de hoje —, curadas por década e conferidas nos totais do Spotify; veja o
  cabeçalho de `src/lib/mimica/songs.ts` pra como foram escolhidas e como trocar uma) — e escolhe uma em 25 s; faz a mímica por 90 s enquanto as outras
  digitam o título (sem acento nem pontuação, com perdão de um errinho — mas nunca o título de OUTRA música do catálogo);
  acerta o primeiro: valor da música (10 Brasil / 15 mundo) + 1 a 5 pela rapidez, e quem fez a mímica leva o valor; na metade
  do tempo aparece a primeira letra de cada palavra; quem faz a mímica pode aceitar um chute que o servidor recusou. Não existe a
  carta "faixa extra" do jogo de caixa.
- `src/lib/<jogo>/controller.ts` — aplica as ações dos jogadores com permissões (host, vez) e dirige o
  que acontece sozinho: bots, passar a vez, contagem regressiva, segurar a rodada ganha na mesa
  (como a vaza da Fodinha). Tempos em `timing.ts`.
- `worker/` — a ÚNICA ponta que conhece o PartyServer: `adapter.ts` embrulha um servidor de sala num `Server` do
  PartyServer, `index.ts` exporta uma classe por jogo e roteia as requisições (`routePartykitRequest`). Os servidores
  de sala (`party/*.ts`) só dependem das interfaces de `party/room-types.ts`, por isso a troca PartyKit → PartyServer
  não mexeu em regra de jogo nem nos testes de integração (`party/test-utils.ts` liga as mesmas interfaces a uma
  sala de mentira).
- `party/game-room.ts` — base dos room servers: autentica pelo token do Supabase (login recusado fecha
  com 4001; Supabase inalcançável/lento fecha com 4002 depois de 3s, e a tela diz qual dos dois),
  prazo de graça no lobby, jogador caído vira "desconectado", sala vazia pausa, estado no storage do
  próprio room (nenhuma tabela nova) e resultado em `match_history` (`room_id` com prefixo `LUDO:` /
  `DOBBLE:` / `UNO:` / `FORCA:`). `party/<jogo>.ts` só diz o que é específico de cada jogo.
- Dobble: o servidor nunca manda o monte nem as cartas viradas pra baixo (`toView` só tem o que está
  virado pra cima), e cada clique de símbolo leva o número da rodada pra um clique atrasado não valer.
- Uno e Forca guardam segredo, cada um do seu jeito. **Uno**: a mão de cada jogador só vai pra ele — a base `GameRoom`
  tem `perViewer()` + `stateMessage(state, viewer)` e manda UMA mensagem por conexão (`toView(state, viewerId)`: a
  própria mão e o que dá pra jogar; dos outros só a contagem; o monte nunca sai do servidor). **Forca**: a palavra só
  existe no servidor — também por pessoa: `toView(state, viewerId)` manda o padrão com as letras já chutadas, a
  palavra inteira só pra quem escolheu e, pra todo mundo, depois que a rodada acaba (a vez e o prazo usam o relógio
  do servidor, como no Dobble). Sala salva no formato antigo volta pro lobby em vez de quebrar.
- `src/lib/party/usePartyRoom.ts` — conexão com a sala (token, join, códigos de fechamento) usada
  pelas telas dos dois jogos; `src/components/ConnectionProblem.tsx` é o painel de "não conectou".
- `src/components/ludo/`, `dobble/`, `uno/` e `forca/` — UI: tabuleiro em SVG com peões animados casa a
  casa e dado 3D (Ludo); cartas circulares com 8 emojis, castigo, carta voando pro vencedor (Dobble); mão em leque,
  monte, pilha com a cor valendo e seletor de cor do Coringa (Uno); forca em SVG que vai se desenhando (o boneco ganha rosto e chapéu), campo pra escolher a palavra, palavra/frase que se revela, teclado A–Z (e o do computador) e barra do tempo da vez (Forca);
  sons sintetizados (`src/lib/audio.ts`) e layout por container query (retrato/paisagem).

## Monopoly e Banco Imobiliário

Um **motor só** (`src/lib/monopoly/`), duas **edições** em dados (`editions/`): cada edição tem o próprio binding/servidor
(`/parties/monopoly/<sala>` e `/parties/banco/<sala>` — o mesmo código de sala em cada jogo é uma sala diferente), prefixo
de histórico (`MONOPOLY:` / `BANCO:`), lobby e rota de partida.

| | Monopoly | Banco Imobiliário |
| --- | --- | --- |
| Tabuleiro | clássico americano (Mediterranean Avenue ... Boardwalk) | bairros do Rio e de São Paulo (Leblon, Av. Paulista, Ipanema, Morumbi...) |
| Dinheiro / salário | $1.500 / $200 | R$ 2.500 / R$ 200 |
| Casa livre recusada | **leilão** entre todos | a propriedade só fica livre (**sem leilão**) |
| Cartas | Sorte + Caixa Comunitária (16 + 16) | um baralho só, "Sorte ou Revés" (24); "Habeas Corpus" sai da prisão |
| Transportes | 4 ferrovias (25/50/100/200) + 2 serviços (4×/10× os dados) | 6 companhias (25 ... 400 pela quantidade) |
| Casa especial | Taxa de Luxo | "Lucros ou Dividendos" (+R$ 100) |

As ruas ficam nas mesmas casas e têm a mesma economia (preço, aluguel por casa, custo da casa) nas duas — o equilíbrio é o do
Monopoly clássico. Os nomes dos bairros e das companhias do Banco Imobiliário seguem o tabuleiro clássico; os **valores** (preços,
aluguéis, cartas) são uma adaptação equilibrada, não uma cópia do jogo de caixa. Regras: construir só com o grupo de cor inteiro e
**parelho** (o banco tem 32 casas e 12 hotéis), hipoteca (metade; tirar custa +10%), prisão (fiança, carta ou dupla; 3 duplas seguidas
vão pra prisão), dívida (vende casas/hipoteca ou declara falência: tudo vai pro credor), trocas (dinheiro, propriedades e cartas nos dois
sentidos, sem construção no grupo), desistir, e **duração**: até a falência ou 20/40 rodadas (acabou? vence o maior patrimônio).
Quando só sobram bots, a partida acaba por patrimônio. Os bots não propõem trocas (mas respondem às suas).

- `engine.ts` — as regras, puras. Cada ação devolve `{ok, state}` ou `{ok:false, error}` e é testada por `engine.*.test.ts` (regras, cartas, leilão,
  construção/hipoteca, trocas, dívida/falência/limite, ações) mais um **fuzzer** (`engine.fuzz.test.ts`: milhares de ações aleatórias legais conferindo
  invariantes — dinheiro nunca negativo, construção só com o grupo inteiro e parelha, estoque do banco, cartas conservadas, `step` coerente com
  `debt`/`auction`). `actionsFor(state, id)` diz o que cada pessoa pode fazer agora; a tela e os bots usam isso (`view.me`).
- `bot.ts` (fácil/médio/difícil: compra, lances, construção, dívida, resposta a trocas), `controller.ts` (permissões + o que acontece sozinho:
  bots, desconectado vira bot, leilão e troca automáticos), `protocol.ts`, `feed.ts` (histórico), `summary.ts`/`labels.ts` (textos), `geometry.ts`
  (as 40 casas num grid 11×11 e o caminho da peça).
- `party/monopoly.ts` — `MonopolyRoom` e `BancoRoom` (a mesma classe base, uma por edição). Estado por pessoa (`view.me`); o baralho nunca sai do servidor.
- `src/components/monopoly/` — tabuleiro (peças que andam casa a casa, dados, carta tirada no miolo), painéis, leilão, dívida, propriedades
  (construir/hipotecar), trocas, lobby, regras. `monopoly.css` mede o palco e o tabuleiro vira o maior quadrado que cabe.
- O servidor aceita `MONOPOLY_SPEED` / `BANCO_SPEED` nos testes ponta a ponta.

## Dominó

Dominó brasileiro "de bar", duplo seis (28 pedras), de 2 a 4 pessoas (`src/lib/domino/`, `party/domino.ts`, `src/components/domino/`).

- **Mesa:** com 4, duplas fixas (o parceiro senta na frente: lugares 0 e 2 contra 1 e 3), 7 pedras pra cada e nenhum monte. Com 2 ou 3, cada um
  por si, 7 pedras pra cada, e o resto dorme no monte: quem não tem jogada compra até poder jogar ("Comprar" compra até encaixar ou o monte
  acabar); com o monte vazio, passa. Passar é automático: o servidor passa a vez de quem não tem o que fazer.
- **Quem começa:** na primeira mão, quem tem a carroça de sena (6|6), jogando ela. Com 2 ou 3, se a sena dorme no monte, começa a maior carroça
  na mão e, sem carroça, a pedra mais pesada. Nas mãos seguintes começa quem ganhou a anterior, com qualquer pedra.
- **Batida:** simples vale 1, de carroça 2, lá-e-lô 3 (a última pedra encaixava nas duas pontas) e cruzada 4 (carroça que encaixava nas duas).
  **Trancou** (ninguém joga e o monte acabou): conta os pontos na mão (por dupla, com 4), a menor soma leva 1; empate, ninguém marca.
- **Partida:** até 3, 6 (padrão) ou 10 pontos, que o host escolhe. Com 4, o host troca as pessoas de lugar pra montar as duplas.
- **Bots:** fácil (qualquer pedra que encaixa), médio (solta as pesadas e as carroças cedo) e difícil (conta as pedras que já saíram e os
  passes, joga pro número do parceiro, tranca o do adversário e procura batida de carroça, lá-e-lô ou cruzada). Quem cai vira bot médio.
- **Sigilo:** cada pessoa recebe só a própria mão (`perViewer`); dos outros, a contagem; o monte nunca sai do servidor. No fim da mão
  todas as mãos aparecem viradas.
- `chainLayout.ts` desenha a linha como uma cobra que dobra nas bordas da mesa (carroças atravessadas), função pura testada pra nunca
  sobrepor pedra nem sair da mesa com até 28 pedras.

## Adedonha (Stop)

De 2 a 10 pessoas, sem bots (`src/lib/adedonha/`, `party/adedonha.ts`, `src/components/adedonha/`).

- **Lobby:** o host marca as categorias (Nome, CEP, Animal, Fruta/Legume/Verdura, Cor, Objeto, Profissão, Marca, Comida, Parte do corpo,
  Filme/Série, Minha sogra é…; de 3 a 12) e pode criar até 4 suas; escolhe 3, 5, 8 ou 10 rodadas e 60, 90, 120 ou 180 segundos por
  rodada. K, W, X e Y ficam fora do sorteio, a não ser que o host ligue "letras difíceis".
- **Rodada:** o servidor sorteia uma letra que ainda não saiu e todo mundo escreve ao mesmo tempo. As respostas são **secretas** até a
  conferência (`perViewer`: cada um recebe só as suas; dos outros, quantos campos já preencheram). A tela manda as respostas enquanto a
  pessoa digita e o servidor guarda, então recarregar a página não perde nada.
- **STOP:** só dá pra gritar com todos os campos preenchidos. Depois do STOP (ou do tempo acabar) o servidor ainda aceita, por 1,5 s, as
  respostas que já estavam a caminho. Essa janela é tempo de rede: não acelera com `ADEDONHA_SPEED`.
- **Conferência:** resposta vazia ou que não começa com a letra (sem contar acento) vale 0 sozinha. Cada pessoa pode marcar "não vale" nas
  respostas dos outros; a resposta cai quando MAIS da metade dos outros jogadores marca. Todo mundo aperta "Pronto" (ou o tempo acaba, ou o
  host encerra).
- **Pontos:** resposta válida e única vale 10; repetida (sem contar maiúscula, acento e pontuação) vale 5 pra cada; o resto, 0. Empate na
  classificação divide o lugar.

## Temas

`src/lib/themes.ts` é o registro único (ícone, rótulo, fundo, camada escura, versos de carta, bordas, grupo). 23 temas em 3 grupos: Clássicos (os 11 de
sempre), **Hora de Aventura** (Bubbline, Finn & Jake, BMO, Reino de Gelo, Marceline, Reino do Fogo) e Mais temas (Espaço, Neon, Floresta, Praia,
Halloween, Arcade). Os 12 novos são ilustrações em SVG autorais (`public/themes/bg_*.svg` e `card_back_*.svg`) — pra trocar por uma foto basta
apontar `bg`/`cardBacks` da entrada pra outro arquivo. Tema novo = soltar os arquivos em `public/themes/` e acrescentar UMA entrada em `DEFS`
(`src/lib/themes.test.ts` confere ids, arquivos e SVGs).

## Feedback da partida (igual nos cinco jogos)

- **Histórico** (`src/components/feed/EventFeed.tsx`, `src/lib/feed.ts`): cada jogo transforma as mudanças do
  estado em linhas ("Zeca rolou 6", "Bia capturou uma peça sua", "Você achou 🐵 em 0,9 s", "Beto errou: apostou 1,
  fez 0 (+1 ponto 💀)") com funções puras — `diffLudo` / `diffDobble` / `diffFodinha` / `diffUno` / `diffForca` (`src/lib/*/feed.ts`).
  Em tela larga o histórico ocupa um vão fixo do layout (nunca sobrepõe nada); em qualquer tela, o botão
  do cabeçalho abre a lista completa.
- **Fim de partida** (`src/components/GameOverPanel.tsx`, `src/lib/gameResult.ts`): o texto fala com quem olha
  (venceu / ficou em Nº lugar / assistia), a própria linha fica em destaque e cada linha traz as
  estatísticas da partida (Ludo: capturas e seis; Dobble: rodadas ganhas e melhor tempo; Fodinha: acertos; Uno: cartas
  jogadas/compradas, pegadas e UNOs esquecidos; Forca: letras certas, erros, palavras completadas, escolhidas e as que ninguém acertou).
- **Vez fora da aba** (`src/lib/useTurnAlert.ts`): com a aba escondida, o título pisca "🔔 Sua vez!".
- **Som**: os cinco jogos usam o mesmo liga/desliga (`src/lib/audio.ts`).
- Ludo: dado grande no centro do tabuleiro, rastro da última jogada, prévia do caminho e peça "fantasma"
  no destino, uma barrinha de progresso por peça. Dobble: faixa de quem ganhou a rodada com o tempo de
  reação (medido no servidor), "+1" no cartão de quem ganhou, cada jogador com uma cor. Fodinha: medidor
  da soma das apostas, aviso do número bloqueado, "+N 💀" subindo no placar. Uno: quantas cartas cada um tem (com "+1"
  subindo), botão UNO!/PEGAR!. Forca: "+N" nos pontos, tecla marcada com a cor de quem chutou.

## Videochamada (Mímica)

A Mímica tem videochamada dentro da sala (`src/lib/call/`, `src/components/call/`), em malha WebRTC: cada par de pessoas
tem UMA conexão direta de vídeo e áudio. O servidor da sala só repassa a **sinalização** (oferta, resposta, candidatos ICE) —
mensagens `rtc` que `GameRoom` entrega só entre quem está na mesa (`supportsCall()`; quem só assiste fica de fora) — o vídeo
não passa por ele.

- `engine.ts` é o motor (TypeScript puro, testado com conexões de mentira): quem entra manda `hello`, quem já estava responde,
  e **só o lado de menor id oferece** (nunca duas ofertas ao mesmo tempo); quem recarrega manda `hello` de novo e a conexão é refeita.
  `useCall.ts` é o hook (câmera, microfone, estado). Pra pessoa sem câmera ou com a permissão negada a chamada segue "só assistindo"
  (ela ainda **recebe** o vídeo de quem faz a mímica).
- Quem faz a mímica sobe o vídeo em qualidade maior (`bitrate.ts`: ≈4 Mbps de upload repartidos entre as conexões, contra ≈0,9 Mbps
  dos outros) e fica com o **microfone cortado** durante a mímica (regra: sem som). Como é malha, o upload de cada um cresce com a
  mesa: com 8 pessoas todas de câmera ligada, a internet de casa sofre — desligar a câmera de quem só chuta alivia.
- **STUN** (de graça) resolve a maioria das redes. Pra redes fechadas (4G, Wi-Fi de empresa, NAT rígido) é preciso **TURN**, que
  retransmite o vídeo e custa banda. Variáveis de ambiente do **Next** (só no servidor — a rota `POST /api/turn` exige login e
  entrega credenciais temporárias, nada vai embutido no navegador):
  - Cloudflare Realtime TURN: `CLOUDFLARE_TURN_KEY_ID` e `CLOUDFLARE_TURN_API_TOKEN` (credenciais de 24 h por pessoa; cobrança por GB
    retransmitido — confira o preço atual);
  - ou qualquer TURN (coturn, Metered, Twilio...): `TURN_URLS` (separadas por vírgula), `TURN_USERNAME`, `TURN_CREDENTIAL`.
  Sem nenhuma das duas a chamada usa só STUN, e a tela da sala avisa que não há retransmissão.
- Câmera e microfone só liberam em páginas seguras: `https` ou `localhost`. Abrir o site pelo IP da rede local (`http://192.168...`)
  no celular **não** libera a câmera — a pessoa entra só assistindo, com um aviso em português.

## Avisos de serviço fora do ar

O menu de jogos (`/lobby/*`) e a tela de login conferem, a cada 15s, se o servidor de jogo
(`NEXT_PUBLIC_PARTY_HOST`) e o Supabase respondem, e mostram um aviso no topo quando algum
não responde (`src/components/ServiceStatus.tsx`) — e os cartões dos jogos no menu ficam esmaecidos
com "Servidor offline" / "Supabase offline" (continuam clicáveis: o aviso pode ser falso alarme). As
salas fazem o mesmo quando não conseguem conectar: o painel nomeia o serviço que caiu.

## Testes

`npm test` roda tudo (vitest, ~1s). Os testes ficam ao lado do código e cobrem as três camadas dos jogos:

| Camada | O que garante | Onde |
| --- | --- | --- |
| Regras (funções puras) | cada regra de cada jogo, inclusive os cantos (barreiras, três 6, manilhas, castigo no Dobble, +4 só sem a cor, UNO esquecido, acento na Forca) | `src/lib/game`, `src/lib/ludo/engine*.test.ts`, `src/lib/dobble/engine.test.ts`, `src/lib/uno/engine.test.ts`, `src/lib/forca/engine.test.ts` |
| Propriedades e simulações | partidas INTEIRAS jogadas ao acaso (de 2 a 8 mesas) conferindo as invariantes a cada passo: cartas únicas, contas das vazas, tabuleiro válido, partida sempre termina, mesma semente = mesma partida | `simulation.test.ts`, `rules.properties.test.ts` |
| IA dos bots | prioridades (chegar em casa, capturar, fugir do perigo, gritar UNO) e que nunca escolhem jogada ilegal | `src/lib/*/bot.test.ts`, `src/lib/dobble/controller.test.ts` |
| Controladores | permissões (host, vez), timers dos bots, contagem regressiva, pausa — com um relógio manual, sem esperar | `src/lib/*/controller.test.ts` |
| Room servers | integração de verdade: conexões e mensagens de mentira contra o servidor real, com um Supabase de mentira (login, restauração do banco, histórico, reconexão, expulsão, sigilo: a mão do Uno e a palavra da Forca não chegam a quem não pode ver) | `party/*.test.ts` (`party/test-utils.ts` é o kit) |
| Telas (sem navegador) | cartas, dado, tabuleiro, histórico, fim de partida e medidor de apostas renderizados no servidor: quais peças são clicáveis, o que aparece em cada estado | `src/components/**/*.test.tsx` |
| Histórico e estatísticas | o que vira linha do histórico (rolada, captura, acerto com tempo, aposta errada…), contagens da partida no engine, textos do fim de jogo | `src/lib/*/feed.test.ts`, `engine.stats.test.ts`, `summary.test.ts` |
| Avisos de serviço | servidor de jogo/Supabase fora do ar, timeouts, códigos de fechamento da conexão | `src/lib/services.test.ts`, `src/lib/party/roomRules.test.ts` |

Um novo jogo com salas herda de `GameRoom` (`party/game-room.ts`) e ganha o contrato dele testado em
`party/game-room.test.ts` (feito com um "jogo" mínimo inventado lá).

## Teste ponta a ponta

Os room servers aceitam `LUDO_SPEED` / `DOBBLE_SPEED` / `UNO_SPEED` / `FORCA_SPEED` / `MIMICA_SPEED` / `MONOPOLY_SPEED` / `BANCO_SPEED` / `DOMINO_SPEED` / `ADEDONHA_SPEED` (dividem todas as esperas dos bots e
das animações; em produção não existem) pra partidas inteiras rodarem em minutos:
`npx wrangler dev --port 1999 --var LUDO_SPEED:8 --var DOBBLE_SPEED:8 --var UNO_SPEED:8 --var FORCA_SPEED:8 --var MIMICA_SPEED:8`
(um Supabase de mentira também entra por aqui: `--var SUPABASE_URL:http://localhost:4010`, que vale mais que o `.dev.vars`).

### Suítes E2E (`e2e/`): Monopoly, Banco Imobiliário, Dominó e Adedonha

Sobe a pilha de verdade sem credenciais: um Supabase de mentira (`:4010`, reconhece o token `user:<nome>`), o `wrangler dev` (`:1999`),
o `next dev` (`:3000`) e navegadores de verdade (Puppeteer + o Chrome do sistema — `CHROME_PATH` muda o caminho), um por pessoa, já "logados"
com uma sessão falsa. Nada de senha, nada de produção.

```bash
npm run e2e                               # tudo (= node e2e/run.cjs) (uns 10 min)
node e2e/run.cjs menu errors server    # só essas
node e2e/run.cjs solo multi layout     # as duas edições
node e2e/run.cjs domino adedonha       # os jogos novos (uns 3 min)
SPEED=12 node e2e/run.cjs solo-banco   # esperas dos bots ÷12
node e2e/stack.cjs                     # só sobe a pilha (pra abrir o jogo à mão / investigar uma falha)
```

| Suíte | O que prova |
| --- | --- |
| `menu` | o menu tem os 10 jogos; lobby de cada edição (bots, dificuldade, duração, criar/entrar por código, regras); o seletor de 23 temas troca o fundo e guarda a escolha |
| `server` | WebSocket cru: login (4001), as duas edições separadas, permissões (host, vez, etapa), entradas lixo, expulsão, espectador e uma **maratona** de 6 salas jogando partidas inteiras sem uma ação recusada |
| `solo-*` | uma pessoa jogando PELA TELA contra bots do primeiro lance ao fim e à revanche; a tela concorda com o servidor (dinheiro, peças, donos, casas, dados, vez) a cada conferência; histórico gravado |
| `multi-*` | duas pessoas + bot: lobby/host/expulsar, trocas (propor, recusar, cancelar, aceitar), hipoteca, leilão (ou "não comprar" no Banco), espectador, recarregar, reação, cair da conexão (bot assume) e voltar, desistir, fim de jogo e voltar pra sala |
| `layout-*` | 8 tamanhos de tela (monitor, meia tela, celular em pé/deitado, "site desktop"): nada vaza, o tabuleiro é um quadrado inteiro, peças dentro dele, botão principal visível e clicável (`elementFromPoint`); PNGs em `e2e/out/` |
| `errors` | sem login, portão do site, login recusado pelo servidor de jogo, código em minúsculas |
| `domino` | eu + 3 bots em duplas jogando PELA TELA até a meta, com a tela conferida contra o servidor antes de cada jogada (mão, pedras jogáveis, linha, placar) e a escolha da ponta; as mãos dos outros nunca chegam; layout em 6 tamanhos com a linha comprida (pedras dentro da mesa e sem sobrepor); depois duas pessoas com monte (Comprar, meta escolhida só pelo host); histórico com a dupla vencedora |
| `adedonha` | três pessoas, três rodadas: ajustes do lobby, respostas secretas (dos outros e de quem assiste), STOP só com tudo preenchido, resposta digitada no instante do STOP de outra pessoa valendo, repetida 5, letra errada 0, anulação por maioria (1 voto de 2 não anula), rodada que acaba no tempo, recarregar no meio sem perder nada, pontos da tela iguais aos do servidor, fim de jogo e histórico; layout escrevendo e conferindo em 5 tamanhos |

Pré-requisitos: Chrome instalado e as portas 3000/1999/4010 livres (a suíte mata o que estiver nelas e **apaga `.next`** — o Next guarda em cache o que
embutiu de `NEXT_PUBLIC_*`). O Puppeteer vem como dependência transitiva (versão antiga: nada de recursos novos nos scripts). Uma falha de
compilação do Next aparece nos testes como "timeout esperando a tela": rode `node e2e/stack.cjs` e abra a página pra ver o erro.

## Deploy do servidor de jogo (Cloudflare)

O Next continua na Vercel; os room servers vão pra sua conta Cloudflare (o plano gratuito comporta Durable Objects
com SQLite — confira os limites atuais antes de divulgar o jogo):

```bash
npx wrangler login                              # uma vez
npx wrangler secret put SUPABASE_URL            # o mesmo valor do .env.local
npx wrangler secret put SUPABASE_ANON_KEY
npm run party:deploy                            # imprime https://fodinha-party.<subdominio>.workers.dev
```

Depois, na Vercel, defina `NEXT_PUBLIC_PARTY_HOST=fodinha-party.<subdominio>.workers.dev` (sem `https://`) e faça
um novo deploy do Next (variáveis `NEXT_PUBLIC_*` são embutidas no build). O PartyKit antigo continua de pé até
você apagá-lo, então voltar atrás é só restaurar a variável. Nada de dados a migrar: as salas são efêmeras e o
histórico fica no Supabase. Ao adicionar um jogo novo: classe em `worker/index.ts`, binding em `wrangler.jsonc` e uma
migração NOVA (`v2`...) listando a classe — nunca edite a `v1` depois do deploy. A `Mimica` está na `v2`, `Monopoly` + `Banco` na `v3` e `Domino` + `Adedonha` na `v4`; o próximo jogo vai na `v5`.

**Supabase acordado.** O plano gratuito do Supabase pausa o projeto que passa uma semana sem atividade no banco, e nada no
site acessa o Supabase enquanto ninguém joga. Por isso o Worker tem um Cron Trigger diário (`triggers.crons` em
`wrangler.jsonc`, 12:00 UTC) que chama `keepSupabaseAwake` (`party/keepalive.ts`). Ele **escreve** um batimento: chama a
função `keepalive()` do banco, que atualiza a data de uma linha da tabela `keepalive` (só ler pode não contar como
atividade). A função e a tabela são criadas pelo `node db-setup.js` (precisa do `SUPABASE_DB_URL` no `.env.local`); a chave
anônima só consegue chamar a função, nunca mexer na tabela. Enquanto a função não existir, o cron cai pra leitura antiga de
uma linha de `rooms` e avisa no log.

Se a escrita falhar (projeto já pausado, chave trocada, Supabase fora), a execução aparece como falha nos logs do Worker
(painel da Cloudflare, Workers, `fodinha-party`, Logs). O cron só vale enquanto o Worker estiver publicado
(`npm run party:deploy`) e **não acorda** um projeto que já pausou: esse precisa ser restaurado no painel do Supabase (dá
pra restaurar até 90 dias depois da pausa). Testar sem esperar: `npx wrangler dev --test-scheduled` e
`curl "http://localhost:8787/__scheduled?cron=0+12+*+*+*"`.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
