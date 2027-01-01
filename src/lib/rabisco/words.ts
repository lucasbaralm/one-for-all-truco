// The Rabisco word list, in three levels. "a|b|c" = the first one is the word on the card and the others are other
// names people use for the same thing in Brazil (all of them count as a correct guess).
//  • easy: one thing with a clear shape;
//  • medium: places, jobs and things with more detail;
//  • hard: actions, ideas and expressions, which take a small scene.

export type WordLevel = "easy" | "medium" | "hard";
export const WORD_LEVELS: readonly WordLevel[] = ["easy", "medium", "hard"];

const EASY = `
abacaxi; abelha; árvore; avião; balão|bexiga; banana; barco; bicicleta|bike; bola; bolo; boné; borboleta; bota; cachorro|cão;
cadeira; café; caixa; cama; caminhão; camisa; caneca; caneta; caracol; carro; casa; cavalo; cebola; cenoura; chave; chapéu; chuva;
cobra; coelho; colher; copo; coração; coroa; dado; dente; elefante; escada; escova de dentes; espada; estrela; faca; flor; fogo;
fogueira; foguete; formiga; galinha; garfo; garrafa; gato; girafa; guarda-chuva|sombrinha; guitarra; ilha; jacaré; janela; lâmpada;
lápis; laranja; leão; livro; lua; maçã; mala; mão; melancia; mesa; meia; milho; montanha; morango; navio; nuvem; óculos; olho; ovo;
panela; pato; peixe; pera; pinguim; pipa|papagaio|pandorga; pirulito; pizza; polvo; porco; porta; prato; presente; queijo; rato;
relógio; robô; sapato; sapo; sino; sofá; sol; sorvete; tartaruga; telefone; tesoura; trem; uva; vaca; vassoura; vela; violão;
xícara; zebra
`;

const MEDIUM = `
acampamento; aeroporto; aquário; arco-íris; astronauta; bailarina; banheira; baralho; baleia; batom; berço; bigode; binóculo; biblioteca;
boneco de neve; brigadeiro; bússola; cachoeira; cacto; calendário; canguru; capacete; caranguejo; carnaval; carteiro; castelo;
cemitério; churrasco; cinema; circo; coco gelado; computador; coqueiro; coruja; dentista; detetive; dinossauro; dragão; elevador;
encanador; escorpião; espantalho; espelho; esqueleto; estátua; extintor; farmácia; farol; fantasma; feira; festa junina;
fone de ouvido; furacão|tornado; futebol; geladeira; gorila; helicóptero; hospital; igreja; jangada; jardineiro; labirinto; ladrão;
lagarta; lanterna; liquidificador; mágico; mamadeira; mandioca|aipim|macaxeira; mapa do tesouro; máquina de lavar; médico;
microfone; microscópio; moinho; morcego; mosquito|pernilongo; motocicleta|moto; mochila; múmia; natal; ninho; ônibus; palhaço;
panqueca; pão de queijo; papai noel; paraquedas; pescador; piano; picolé; pipoca; pirâmide; pirata; piscina; planeta; polícia; ponte;
praia; professor|professora; quadro; rede; regador; rei; sanduíche; semáforo|sinaleira|farol de trânsito; sereia; skate; submarino;
tangerina|mexerica|bergamota; tapioca; teclado; telescópio; tênis; tubarão; vampiro; ventilador; vulcão; xadrez
`;

const HARD = `
abraço; aniversário surpresa; apagão; atrasado; banho de chuva; barriga cheia; briga; cabo de guerra; caça ao tesouro; cair da cama;
cantar no chuveiro; casamento; chute no gol; ciúme; colar na prova; congelado; coração partido; correr atrás do ônibus; cosquinha|cócegas;
cozinhar; dançar; dar a volta por cima; dar com a cara na porta; dar nó em pingo d'água; descobrir o segredo; desmaio; dieta;
dirigir; dor de barriga; dor de dente; dormir no sofá; encontro às cegas; engarrafamento|congestionamento|trânsito; engolir sapo;
entrevista de emprego; enxugar gelo; esconde-esconde|pique-esconde; escorregar na casca de banana; espirro; estar nas nuvens;
fazer as pazes; fim do mundo; fila do banco; fofoca; fome; fotografia; fuga da prisão; gigante; gravidade; guerra de travesseiros;
hora de acordar; horóscopo; imaginação; insônia; invisível; jogar conversa fora; lavar roupa suja; lua de mel; malhar; matar aula;
matar dois coelhos com uma cajadada só; medo de altura; memória; meditação; mentira; mudança; naufrágio; olho gordo; paciência;
pagar mico; paixão; pegar carona; pendurar a chuteira; pensamento; perder o voo; pesadelo; pular corda; pular carnaval; quebra-cabeça;
ressaca; reunião; roer unha; ronco; saudade; segunda-feira; sonho; sono; sorte; soltar a franga; susto; tempestade; ter um branco;
tirar férias; tirar selfie; tomar chá de cadeira; trabalho em equipe; vergonha; viagem no tempo; viajar na maionese; vingança;
vizinho barulhento; volta às aulas; xeque-mate
`;

const parse = (text: string) =>
  text
    .split(";")
    .map((w) => w.replace(/\s+/g, " ").trim())
    .filter(Boolean);

export const WORDS_BY_LEVEL: Record<WordLevel, readonly string[]> = { easy: parse(EASY), medium: parse(MEDIUM), hard: parse(HARD) };
