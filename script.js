'use strict';

const CHAVE = 'fichas-rpg-v1';
const ATRIBUTOS = ['Força', 'Vigor', 'Agilidade', 'Carisma', 'Raciocínio', 'Sabedoria'];
const ATRIBUTO_ANTIGO = { Mental: 'Raciocínio' }; // fichas e perícias criadas antes da divisão do Mental
const RES_FISICAS = { corte: ['Corte', 'Slash'], contundente: ['Contundente', 'Blunt'], perfuracao: ['Perfuração', 'Pierce'] };
const ESTADOS_RES = ['normal', 'fatal', 'ineficaz'];
const LEGADO_RES = { normal: 1, fatal: 2, ineficaz: 0.5 }; // fichas antigas guardavam o estado, não o valor
/* Multiplicador da resistência: número (aceita vírgula). Antigos: normal 1, fatal 2, ineficaz 0,5. */
function valorRes(v) {
  if (Object.hasOwn(LEGADO_RES, v)) return LEGADO_RES[v];
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? limitar(Math.round(n * 100) / 100, 0, 99) : 1;
}
/* Normal = 1, Fatal ≥ 2, Ineficaz ≤ 0,5 (o resto usa o ícone Normal). */
const estadoRes = (v) => (v >= 2 ? 'fatal' : v <= 0.5 ? 'ineficaz' : 'normal');
const textoRes = (v) => String(v).replace('.', ',');
const ROTULO_RES = { normal: 'Normal', fatal: 'Fatal', ineficaz: 'Ineficaz' };
const ARQUIVO_RES = { normal: 'Normal', fatal: 'Fatal', ineficaz: 'Ineffective' };
const EMOCAO_PARTES = 4; // a 4ª parte (ciano) é a última; mais um ponto sobe o nível e zera
const BARRAS = [['vida', 'Vida'], ['sanidade', 'Sanidade']];
const SANIDADE_MIN = -45; // a Sanidade é um valor fixo entre -45 e 45 (não tem fórmula nem máximo editável)
const SANIDADE_MAX = 45;
const CLASSES_EGO = ['Base', 'Zayin', 'Teth', 'He', 'Waw', 'Aleph'];
const CLASSES_PRESENTE = ['Zayin', 'Teth', 'He', 'Waw', 'Aleph', 'Especial'];
const GENEROS = ['Masculino', 'Feminino', 'Outro'];
const FUNCOES_ITEM = ['Acessório', 'Traje', 'Vestimenta', 'Modificação Corporal', 'Arma', 'Item Operacional', 'Varia'];
const FUNCOES_EQUIPAVEIS = ['Acessório', 'Traje', 'Vestimenta', 'Modificação Corporal', 'Arma']; // ganham caixa de equipar
const COM_GRAU = ['Arma', 'Modificação Corporal']; // itens que têm o campo Grau
const FUNCOES_COM_MEMBRO = ['Acessório', 'Vestimenta', 'Modificação Corporal'];
const MEMBROS_EQUIPAMENTO = ['Cabeça', 'Torso', 'Braço Direito', 'Braço Esquerdo', 'Perna Direita', 'Perna Esquerda', 'Cintura', 'Pé Direito', 'Pé Esquerdo', 'Mão Direita', 'Mão Esquerda'];
const MEMBROS_TODOS = [...MEMBROS_EQUIPAMENTO, 'Cérebro', 'Ouvido Direito', 'Ouvido Esquerdo', 'Olho Direito', 'Olho Esquerdo', 'Boca', 'Coração', 'Pulmões', 'Esqueleto', 'Sistema Nervoso'];
const MEMBROS_VESTIMENTA = [...MEMBROS_EQUIPAMENTO, 'Mãos', 'Pés', 'Outro'];
const membrosDa = (funcao) => (funcao === 'Modificação Corporal' ? MEMBROS_TODOS : funcao === 'Vestimenta' ? MEMBROS_VESTIMENTA : MEMBROS_EQUIPAMENTO);
// Perícia fixa e o atributo que ela soma ('varia' = o jogador escolhe, na ficha).
const PERICIAS_DEF = [
  ['Acrobacia', 'Agilidade'], ['Artes', 'Carisma'], ['Atletismo', 'Vigor'], ['Atualidades', 'Sabedoria'], ['Arma', 'varia'],
  ['Crime', 'Agilidade'], ['Combate', 'Força'], ['Fortitude', 'Vigor'], ['Furtividade', 'Agilidade'], ['Iniciativa', 'Agilidade'],
  ['Intimidação', 'Carisma'], ['Intuição', 'Raciocínio'], ['Investigação', 'Raciocínio'], ['Medicina', 'Sabedoria'], ['Percepção', 'Raciocínio'],
  ['Pontaria', 'Agilidade'], ['Química', 'Sabedoria'], ['Reflexos', 'Agilidade'], ['Social', 'Carisma'], ['Sobrevivência', 'Sabedoria'],
  ['Tática', 'Raciocínio'], ['Tecnologia', 'Raciocínio'], ['Vontade', 'Raciocínio'],
];
const PERICIAS_FIXAS = PERICIAS_DEF.map(([nome]) => nome);
const ABREV_ATRIBUTO = { Força: 'For', Vigor: 'Vig', Agilidade: 'Agi', Carisma: 'Car', Raciocínio: 'Rac', Sabedoria: 'Sab' };
/* Atributo somado por uma perícia fixa (null nas perícias criadas pelo jogador). */
function atributoDaPericia(p) {
  if (!p.fixa) return ATRIBUTOS.includes(p.atr) ? p.atr : null; // perícia criada pelo jogador: atributo opcional, à escolha
  const def = PERICIAS_DEF.find(([nome]) => nome.toLowerCase() === texto(p.nome).trim().toLowerCase());
  if (!def) return null;
  return def[1] === 'varia' ? (ATRIBUTOS.includes(p.atr) ? p.atr : 'Força') : def[1];
}
const MOEDAS_MAXIMAS = 10;
// Informações que podem ser mostradas ou ocultadas em combate.
const CAMPOS_COMBATE = [
  ['nome', 'Nome'], ['foto', 'Foto'], ['nivel', 'Nível'], ['vida', 'Vida'], ['sanidade', 'Sanidade'],
  ['humanitas', 'Humanitas'], ['atributos', 'Atributos'], ['deslocamento', 'Deslocamento'],
  ['resistencias', 'Resistências e fraquezas'], ['efeitos', 'Efeitos'], ['pericias', 'Perícias'],
  ['habilidades', 'Habilidades'], ['mao', 'Mão de habilidades (overlay)'], ['ataques', 'Ataques (todos)'],
  ['itens', 'Inventário'], ['panico', 'Tipo de Pânico'], ['risco', 'Nível de Risco'],
];
// Criaturas: níveis de risco; não têm inventário, E.G.O.s, presentes, anotações nem raridade.
const RISCOS = ['Nenhum', 'Boato', 'Mito Urbano', 'Lenda Urbana', 'Praga Urbana', 'Pesadelo Urbano', 'Estrela da Cidade', 'Impuritas Civitatis'];
const RISCO_ANTIGO = { Zayin: 'Boato', Teth: 'Mito Urbano', He: 'Lenda Urbana', Waw: 'Praga Urbana', Aleph: 'Pesadelo Urbano' };
const iconeRisco = (r) => 'ui/Risk_' + r.normalize('NFD').replace(/\p{M}/gu, '').replace(/\b\p{L}/gu, (c) => c.toUpperCase()).replace(/\s+/g, '') + '.webp';
const ORDENS = ['custom', 'az', 'za'];
const SO_ID_COMBATE = ['itens'];
const camposCombate = (criatura) => CAMPOS_COMBATE.filter(([c]) => (criatura ? !SO_ID_COMBATE.includes(c) : c !== 'risco'));
// Fórmulas padrão: máximo no nível 1 (base) e ganho por nível seguinte. Cada ficha pode alterar as suas.
const FORMULAS = {
  vida: { base: '16+Vigor', nivel: '3+Vigor' },
};
// Nome exibido -> nome usado nos arquivos da pasta icones/
const AFINIDADES = {
  Inveja: 'Envy', Lamento: 'Gloom', Gula: 'Gluttony', Luxúria: 'Lust',
  Orgulho: 'Pride', Preguiça: 'Sloth', Raiva: 'Wrath',
};
// Tipos de ataque -> arquivo do ícone em icones/ (os dois "Em Massa" usam o mesmo ícone)
const TIPOS = {
  'Corpo-A-Corpo': 'AtqCorpo', 'À Distância': 'AtqDistancia',
  'Em Massa: Soma': 'AtqMassa', 'Em Massa: Individual': 'AtqMassa', 'Instantânea': 'AtqInstantanea',
};
/* Tipo do ataque: Guarda e Esquiva não causam dano; Contra-Ataque usa o ícone amarelo do tipo de dano. */
const TIPOS_ATAQUE = ['Guarda', 'Esquiva', 'Contra-Ataque'];
const TIPOS_DANO = ['Cortante', 'Perfurante', 'Contundente'];
const semDano = (tipo) => tipo === 'Guarda' || tipo === 'Esquiva';
/* Texto livre antigo ("cortante", "Perfuração"...) vira uma das três opções, se combinar. */
const danoValido = (v) => {
  const t = String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return TIPOS_DANO.find((d) => t.length >= 3 && d.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().startsWith(t.slice(0, 4))) || '';
};
const BARALHO_TAMANHO = 9; // cartas do baralho; cada posição guarda um ataque
const CARTAS_BARALHO = Array.from({ length: BARALHO_TAMANHO }, (_, i) => String(i + 1));
const NOTAS = ['anotacoes', 'miscelanea', 'historia'];
const MAO_MAXIMA = 20;
const PODERES = ['1', '2', '3'];
const ICONES_PNG = ['Gloom2', 'Gloom3', 'Gluttony1', 'Gluttony2']; // os demais são .webp
const arquivoIcone = (nome) => `icones/${nome}.${ICONES_PNG.includes(nome) ? 'png' : 'webp'}`;

const $ = (s) => document.querySelector(s);
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const numero = (v, padrao = 0) => (v === '' || v === null || !Number.isFinite(Number(v)) ? padrao : Number(v));
const texto = (v) => (typeof v === 'string' ? v : '');
const lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

/* Cria elementos sem innerHTML, para que o texto digitado nunca vire código. */
function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(props)) {
    if (chave.startsWith('on')) no.addEventListener(chave.slice(2), valor);
    else if (chave in no) no[chave] = valor;
    else no.setAttribute(chave, valor);
  }
  no.append(...filhos.filter((f) => f !== null && f !== undefined));
  return no;
}

const chaveEfeito = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/* Calcula fórmulas como "16+Vigor*2", sem usar eval. Retorna null se a fórmula for inválida. */
function calcular(formula, atributos) {
  if (typeof formula !== 'string' || formula.length > 80) return null;
  const valores = new Map(ATRIBUTOS.map((a) => [chaveEfeito(a), atributos[a]]));
  valores.set('mental', atributos['Raciocínio']); // fórmulas antigas
  const partes = chaveEfeito(formula).match(/\d+(?:[.,]\d+)?|[a-z]+|\S/g) || [];
  let i = 0;
  const fator = () => {
    const p = partes[i++];
    if (p === '-') return -fator();
    if (p === '+') return fator();
    if (p === '(') {
      const v = soma();
      return partes[i++] === ')' ? v : NaN;
    }
    if (/^\d/.test(p || '')) return Number(p.replace(',', '.'));
    return valores.has(p) ? valores.get(p) : NaN;
  };
  const produto = () => {
    let v = fator();
    while (partes[i] === '*' || partes[i] === '/') v = partes[i++] === '*' ? v * fator() : v / fator();
    return v;
  };
  function soma() {
    let v = produto();
    while (partes[i] === '+' || partes[i] === '-') v = partes[i++] === '+' ? v + produto() : v - produto();
    return v;
  }
  const total = soma();
  return i === partes.length && Number.isFinite(total) ? total : null;
}

/* ---------- Sons (pasta sons/) ---------- */

const CHAVE_SOM = 'limbus-som';
let somLigado = true;
try { somLigado = localStorage.getItem(CHAVE_SOM) !== 'nao'; } catch { /* sem armazenamento */ }
const sons = new Map();

/* Volumes (0 a 1) por área do site; "geral" multiplica todos os outros. Ficam só neste aparelho. */
const CHAVE_VOLUMES = 'limbus-volumes';
const CANAIS_VOLUME = [['geral', 'Geral'], ['efeitos', 'Efeitos do site'], ['minigames', 'Minigames']];
const volumes = { geral: 1, efeitos: 1, minigames: 1 };
try {
  const salvos = JSON.parse(localStorage.getItem(CHAVE_VOLUMES) || '{}');
  for (const [k] of CANAIS_VOLUME) if (typeof salvos[k] === 'number' && Number.isFinite(salvos[k])) volumes[k] = Math.min(1, Math.max(0, salvos[k]));
} catch { /* sem armazenamento */ }
const volumeDe = (canal) => volumes.geral * volumes[canal];
function definirVolume(canal, valor) {
  volumes[canal] = Math.min(1, Math.max(0, Number(valor) || 0));
  try { localStorage.setItem(CHAVE_VOLUMES, JSON.stringify(volumes)); } catch { /* sem armazenamento */ }
  document.dispatchEvent(new CustomEvent('limbus-volume'));
}
/* Controle deslizante ligado a um canal; todos os controles do mesmo canal ficam sincronizados. */
function controleVolume(canal, rotulo, classe = '') {
  const faixa = el('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(volumes[canal] * 100), ariaLabel: `Volume: ${rotulo}` });
  const valor = el('output', {}, '');
  const mostrar = () => { faixa.value = Math.round(volumes[canal] * 100); valor.textContent = faixa.value + '%'; };
  faixa.addEventListener('input', () => definirVolume(canal, faixa.value / 100));
  const aoMudar = () => { if (faixa.isConnected) mostrar(); else document.removeEventListener('limbus-volume', aoMudar); };
  document.addEventListener('limbus-volume', aoMudar);
  mostrar();
  return el('label', { className: 'controle-volume ' + classe }, el('span', {}, rotulo), faixa, valor);
}

function tocar(nome, volume = 0.45) {
  if (!somLigado) return;
  if (!sons.has(nome)) sons.set(nome, new Audio(`sons/${nome}.mp3`));
  const som = sons.get(nome);
  som.volume = Math.min(1, Math.max(0, volume * volumeDe('efeitos')));
  som.currentTime = 0;
  som.play()?.catch(() => {}); // o navegador só libera o som depois de um clique
}

/* ---------- Dados ---------- */

const idImagem = (v) => (/^[a-z0-9-]{1,40}$/.test(texto(v)) ? v : '');
const IMAGEM_MAX = 900000; // caracteres do data URL (documento do Firestore tem 1 MiB)
const imagemValida = (v) =>
  /^data:(image\/(webp|jpeg|png|gif)|video\/webm);base64,[A-Za-z0-9+/=]+$/.test(texto(v)) && v.length < IMAGEM_MAX;
const ehVideo = (d) => /^data:video\//.test(texto(d));
/* Imagem que se mexe (GIF, WebM ou WebP animado): não pode ser recortada no canvas sem perder a animação. */
function ehAnimado(d) {
  d = texto(d);
  if (ehVideo(d) || d.startsWith('data:image/gif')) return true;
  if (!d.startsWith('data:image/webp')) return false;
  try {
    const b = Uint8Array.from(atob(d.slice(d.indexOf(',') + 1, d.indexOf(',') + 65)), (c) => c.charCodeAt(0));
    return b.length > 20 && String.fromCharCode(...b.slice(12, 16)) === 'VP8X' && (b[20] & 2) === 2;
  } catch { return false; }
}
/* Primeiro quadro de um vídeo, para as miniaturas (listas, combate). */
async function quadroDoVideo(dados) {
  const v = el('video', { muted: true, preload: 'auto' });
  v.src = dados;
  await new Promise((ok) => { v.onloadeddata = ok; v.onerror = ok; setTimeout(ok, 4000); });
  if (!v.videoWidth) return '';
  const tela = el('canvas', { width: v.videoWidth, height: v.videoHeight });
  tela.getContext('2d').drawImage(v, 0, 0);
  return tela.toDataURL('image/webp', 0.8);
}
/* Imagem ou vídeo em loop, conforme o conteúdo. */
function elementoMidia(dados, classe = 'foto') {
  if (ehVideo(dados)) {
    const v = el('video', { className: classe, loop: true, muted: true, autoplay: true, playsInline: true });
    v.muted = true;
    v.src = dados;
    v.play?.().catch(() => {});
    return v;
  }
  return el('img', { className: classe, alt: '', src: dados });
}

/* Cada imagem fica em um documento próprio na nuvem; a ficha guarda só o identificador. */
const imagens = new Map(); // id -> data URL

/* De quem são os dados abertos: do jogador visitado (administrador) ou os próprios. */
const armazem = () => (visitada ? visitada.adaptador : nuvem);

async function obterImagem(id, origem = armazem()) {
  if (!id) return '';
  if (!imagens.has(id)) {
    const dados = await origem?.lerImagem(id).catch(() => '');
    if (!imagemValida(dados)) return '';
    imagens.set(id, dados);
  }
  return imagens.get(id);
}

function guardarImagem(dados) {
  const id = novoId();
  imagens.set(id, dados);
  armazem()?.enviarImagem(id, dados);
  return id;
}

/* Apaga as imagens que nenhuma ficha usa mais. */
const idsImagens = (f) => [f.foto, f.fotoMachucado, f.fotoSanidade, f.fotoAmbos, f.token, f.baseId?.foto, f.baseId?.token, ...f.ids.flatMap((i) => [i.foto, i.token]), ...[...f.itens, ...f.egos].map((x) => x.imagem)].filter(Boolean);

function liberarImagens(ids) {
  const doDono = visitada
    ? [...alheias.values()].filter((a) => a.uid === visitada.uid).map((a) => a.ficha)
    : estado.fichas;
  const emUso = new Set(doDono.flatMap(idsImagens));
  ids.filter((id) => id && !emUso.has(id)).forEach((id) => {
    imagens.delete(id);
    armazem()?.excluirImagem(id);
  });
}

function elementoImagem(id, classe, origem) {
  const img = el('img', { className: classe, alt: '' });
  img.hidden = true;
  obterImagem(id, origem).then(async (dados) => {
    if (dados && ehVideo(dados)) dados = await quadroDoVideo(dados);
    if (dados) { img.src = dados; img.hidden = false; }
  });
  return img;
}

/* Reduz para no máximo "limite" px. "origem" é um arquivo ou o endereço de uma imagem.
   "corte" ({ x, y, w, h }, em pixels da imagem original) escolhe o trecho; sem ele, usa a imagem
   inteira (ou o centro em quadrado, com "recortar"). Mantém a proporção e a transparência. */
async function prepararImagem(origem, { recortar = false, limite = 480, corte = null } = {}) {
  const url = typeof origem === 'string' ? origem : URL.createObjectURL(origem);
  try {
    const original = new Image();
    original.src = url;
    await original.decode();
    const [nl, na] = [original.naturalWidth, original.naturalHeight];
    let { x, y, w, h } = corte || { x: 0, y: 0, w: nl, h: na };
    if (!corte && recortar) {
      w = h = Math.min(nl, na);
      x = (nl - w) / 2;
      y = (na - h) / 2;
    }
    [x, y] = [limitar(x, 0, nl - 1), limitar(y, 0, na - 1)];
    [w, h] = [limitar(w, 1, nl - x), limitar(h, 1, na - y)];
    for (const [maximo, qualidade] of [[limite, 0.85], [limite, 0.7], [limite, 0.5], [Math.min(limite, 320), 0.7]]) {
      const escala = Math.min(1, maximo / Math.max(w, h));
      const tela = el('canvas', {
        width: Math.max(1, Math.round(w * escala)),
        height: Math.max(1, Math.round(h * escala)),
      });
      const ctx = tela.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(original, x, y, w, h, 0, 0, tela.width, tela.height);
      let dados = tela.toDataURL('image/webp', qualidade);
      // Navegadores sem WebP devolvem PNG: usa-o se couber (guarda transparência), senão JPEG.
      if (!dados.startsWith('data:image/webp') && !imagemValida(dados)) dados = tela.toDataURL('image/jpeg', qualidade);
      if (imagemValida(dados)) return dados;
    }
    throw new Error('imagem grande demais');
  } finally {
    if (typeof origem !== 'string') URL.revokeObjectURL(url);
  }
}

function molduraEgo({ afinidade, imagem }, dados, origem) {
  const foto = dados === undefined ? elementoImagem(imagem, 'foto', origem) : el('img', { className: 'foto', alt: '' });
  if (dados) foto.src = dados;
  else if (dados === '') foto.hidden = true;
  return el('div', { className: 'moldura-ego' + (afinidade ? '' : ' sem-afinidade') }, foto,
    afinidade ? el('img', { className: 'borda', src: `ui/E.G.O_Border_${AFINIDADES[afinidade]}.webp`, alt: afinidade }) : null);
}

function molduraItem({ imagem }, dados, origem) {
  const foto = dados === undefined ? elementoImagem(imagem, 'foto', origem) : el('img', { className: 'foto', alt: '' });
  if (dados) foto.src = dados;
  else if (dados === '') foto.hidden = true;
  return el('div', { className: 'moldura-item' }, el('img', { className: 'fundo', src: 'ui/Fundo_Item.webp', alt: '' }), foto);
}

/* Garante as perícias fixas no topo, aproveitando as que já existirem com o mesmo nome. */
function comFixas(pericias) {
  const todas = pericias.map((p) => ({ ...p, fixa: false }));
  const faltando = [];
  PERICIAS_FIXAS.forEach((nome) => {
    const mesmoNome = (p) => texto(p.nome).trim().toLowerCase() === nome.toLowerCase();
    let i = pericias.findIndex((p, k) => p.fixa === true && mesmoNome(p) && !todas[k].fixa);
    if (i < 0) i = todas.findIndex((p) => !p.fixa && mesmoNome(p));
    if (i < 0) faltando.push({ id: 'fixa-' + nome.toLowerCase(), nome, fixa: true });
    else todas[i] = { ...todas[i], nome, fixa: true };
  });
  return [...faltando, ...todas]; // a ordem escolhida pelo jogador é mantida
}

function maximo(f, chave) {
  const b = f.barras[chave];
  const total = calcular(b.base, f.atributos) + (f.nivel - 1) * calcular(b.nivel, f.atributos);
  return Math.max(0, Math.floor(total));
}

/* Atualiza os máximos pelas fórmulas. Quem estava com a barra cheia continua cheio. */
function recalcular(f) {
  for (const [chave] of BARRAS) {
    if (chave === 'sanidade') continue;
    const b = f.barras[chave];
    const novo = maximo(f, chave);
    // Quem estava cheio continua cheio; valores acima do máximo (permitidos) são mantidos.
    b.atual = b.atual === b.max ? novo : b.atual > b.max ? b.atual : Math.min(b.atual, novo);
    b.max = novo;
  }
}

function normalizarBarra(salva, chave, atributos, nivel) {
  const padrao = FORMULAS[chave];
  const valida = (v) => calcular(v, atributos) !== null;
  const b = {
    base: valida(salva?.base) ? salva.base : padrao.base,
    nivel: valida(salva?.nivel) ? salva.nivel : padrao.nivel,
  };
  const calculado = () => maximo({ atributos, nivel, barras: { [chave]: b } }, chave);
  // Fichas antigas com máximo digitado à mão: a diferença vira parte da fórmula base.
  const eraManual = typeof salva?.manual === 'boolean' ? salva.manual
    : salva?.max !== undefined && Number(salva.max) !== 20;
  if (salva && salva.base === undefined && eraManual) {
    const diferenca = Math.trunc(numero(salva.max, calculado())) - calculado();
    if (diferenca) b.base += (diferenca > 0 ? '+' : '') + diferenca;
  }
  b.max = calculado();
  b.atual = Math.max(0, numero(salva?.atual, b.max)); // pode ultrapassar o máximo
  return b;
}

/* Sanidade: valor inteiro entre -45 e 45, começando em 0. Fichas antigas (que usavam máximo) voltam a 0. */
function normalizarSanidade(salva) {
  const atual = salva?.numerico === true ? limitar(Math.trunc(numero(salva.atual)), SANIDADE_MIN, SANIDADE_MAX) : 0;
  return { numerico: true, atual, min: SANIDADE_MIN, max: SANIDADE_MAX };
}

const normalizarMoedas = (v) => lista(v).slice(0, MOEDAS_MAXIMAS)
  .map((m) => ({ id: texto(m.id) || novoId(), descricao: texto(m.descricao), dano: texto(m.dano).slice(0, 80), tipoDano: danoValido(m.tipoDano) }));
const contagemPecados = (v) => Object.fromEntries(
  Object.keys(AFINIDADES).map((a) => [a, Math.max(0, Math.trunc(numero(v?.[a])))]));

const criticoValido = (v) => (String(v ?? '').trim() === '' || !Number.isFinite(Number(v))
  ? '' : limitar(Math.trunc(Number(v)), 1, 20));
const multiplicadorValido = (v) => (String(v ?? '').trim() === '' || !Number.isFinite(Number(v))
  ? '' : Math.max(0, Math.round(Number(v) * 100) / 100));

const custoValido = (v) => (String(v ?? '').trim() === '' || !Number.isFinite(Number(v)) ? '' : limitar(Math.trunc(Number(v)), 0, 10));

/* Campos comuns a um ataque e às suas variantes. */
function golpe(a) {
  return {
    id: texto(a.id) || novoId(),
    nome: texto(a.nome),
    descricao: texto(a.descricao),
    dano: texto(a.dano),
    tipoDano: semDano(a.tipo) ? '' : danoValido(a.tipoDano),
    atributo: ATRIBUTOS.includes(ATRIBUTO_ANTIGO[a.atributo] || a.atributo) ? (ATRIBUTO_ANTIGO[a.atributo] || a.atributo) : '',
    critico: criticoValido(a.critico),
    multiplicador: multiplicadorValido(a.multiplicador),
    custo: custoValido(a.custo),
    // Antes "tipo" era o alcance (Corpo-A-Corpo...): o valor antigo passa para "alcance".
    alcance: Object.hasOwn(TIPOS, a.alcance) ? a.alcance : Object.hasOwn(TIPOS, a.tipo) ? a.tipo : '',
    tipo: TIPOS_ATAQUE.includes(a.tipo) ? a.tipo : '',
    moedas: normalizarMoedas(a.moedas),
  };
}

function normalizarMao(mao) {
  const tamanho = limitar(Math.trunc(numero(mao?.tamanho, 2)), 0, MAO_MAXIMA);
  const cartas = Array.from({ length: tamanho }, (_, i) => {
    const carta = String(mao?.cartas?.[i]);
    return CARTAS_BARALHO.includes(carta) ? carta : '';
  });
  // Descarte: cartas do baralho que já foram sorteadas e só voltam quando o baralho esvazia (ou no botão Resetar).
  const descarte = [...new Set((Array.isArray(mao?.descarte) ? mao.descarte : []).map(String))].filter((c) => CARTAS_BARALHO.includes(c));
  return { tamanho, cartas, descarte };
}

/* Completa e valida uma ficha (também usada ao importar arquivos). */
function normalizar(f = {}) {
  const comId = (item) => ({ id: texto(item.id) || novoId(), nome: texto(item.nome) });
  const descritivo = (item) => ({ ...comId(item), descricao: texto(item.descricao) });
  const atributos = {};
  ATRIBUTOS.forEach((a) => { atributos[a] = numero(f.atributos?.[a] ?? (a === 'Raciocínio' || a === 'Sabedoria' ? f.atributos?.Mental : undefined), 1); });
  const nivel = limitar(Math.trunc(numero(f.nivel, 1)), 1, 999);
  const barras = {};
  BARRAS.forEach(([chave]) => { barras[chave] = chave === 'sanidade' ? normalizarSanidade(f.barras?.sanidade) : normalizarBarra(f.barras?.[chave], chave, atributos, nivel); });
  const humanitasMax = Math.max(0, numero(f.humanitas?.max, 10));
  // Resistências e fraquezas agora são texto livre; as listas antigas viram linhas de texto.
  const textoLivre = (v) => (Array.isArray(v)
    ? lista(v).map((x) => `${texto(x.nome)} ${numero(x.valor)}`.trim()).filter(Boolean).join('\n')
    : texto(v)).slice(0, 5000);

  const criatura = f.tipo === 'criatura';
  const ataquesNorm = (l) => lista(l).map((a) => ({
    ...golpe(a),
    variantes: lista(a.variantes).map(golpe),
  }));
  const r = {
    id: texto(f.id) || novoId(),
    tipo: criatura ? 'criatura' : 'id',
    ordem: {
      pericias: ['custom', 'az', 'za'].includes(f.ordem?.pericias) ? f.ordem.pericias : 'custom',
      habilidades: ['custom', 'az', 'za'].includes(f.ordem?.habilidades) ? f.ordem.habilidades : 'custom',
      itens: ORDENS.includes(f.ordem?.itens) ? f.ordem.itens : 'custom',
    },
    risco: RISCOS.includes(RISCO_ANTIGO[f.risco] || f.risco) ? (RISCO_ANTIGO[f.risco] || f.risco) : 'Boato',
    nome: texto(f.nome),
    atributos,
    barras,
    nivel,
    genero: GENEROS.includes(f.genero) ? f.genero : 'Outro',
    humanitas: { max: humanitasMax, atual: Math.max(0, numero(f.humanitas?.atual)) },
    foto: idImagem(f.foto),
    fotoMachucado: idImagem(f.fotoMachucado),
    fotoSanidade: idImagem(f.fotoSanidade),
    fotoAmbos: idImagem(f.fotoAmbos),
    token: idImagem(f.token),
    deslocamento: numero(f.deslocamento),
    pontosAcao: Math.max(0, Math.trunc(numero(f.pontosAcao, 4))),
    pontosAcaoAtual: Math.max(0, Math.trunc(numero(f.pontosAcaoAtual, Math.max(0, Math.trunc(numero(f.pontosAcao, 4)))))),
    emocao: { pontos: limitar(Math.trunc(numero(f.emocao?.pontos)), 0, EMOCAO_PARTES), nivel: Math.max(0, Math.trunc(numero(f.emocao?.nivel))) },
    resFisicas: Object.fromEntries(Object.keys(RES_FISICAS).map((k) => [k, valorRes(f.resFisicas?.[k])])),
    resistencias: textoLivre(f.resistencias),
    fraquezas: textoLivre(f.fraquezas),
    vantagem: limitar(Math.trunc(numero(f.vantagem)), -20, 20),
    pericias: comFixas(lista(f.pericias).filter((p) => !(p.fixa === true && texto(p.nome).trim().toLowerCase() === 'ocultismo'))).map((p) => ({
      ...comId(p),
      treino: limitar(Math.trunc(numero(p.treino)), 0, 3),
      bonus: numero(p.bonus),
      fixa: p.fixa === true,
      atr: ATRIBUTOS.includes(ATRIBUTO_ANTIGO[p.atr] || p.atr) ? (ATRIBUTO_ANTIGO[p.atr] || p.atr) : '',
    })),
    pesoMax: Math.max(0, numero(f.pesoMax, 10)),
    experiencia: Math.max(0, Math.trunc(numero(f.experiencia))),
    ahn: criatura ? 0 : Math.max(0, Math.trunc(numero(f.ahn))),
    itens: lista(criatura ? null : f.itens).map((i) => ({
      ...descritivo(i),
      peso: Math.max(0, numero(i.peso, 1)),
      grau: COM_GRAU.includes(i.funcao) ? Math.trunc(numero(i.grau)) : 0,
      imagem: idImagem(i.imagem),
      funcao: FUNCOES_ITEM.includes(i.funcao) ? i.funcao : 'Item Operacional',
      membro: FUNCOES_COM_MEMBRO.includes(i.funcao) && membrosDa(i.funcao).includes(i.membro) ? i.membro : '',
      equipado: FUNCOES_EQUIPAVEIS.includes(i.funcao) && i.equipado === true,
    })),
    egos: lista(criatura ? null : f.egos).map((e) => ({
      ...comId(e),
      classe: CLASSES_EGO.includes(e.classe) ? e.classe : 'Base',
      normal: texto(e.normal),
      corrosao: texto(e.corrosao),
      afinidade: Object.hasOwn(AFINIDADES, e.afinidade) ? e.afinidade : '',
      imagem: idImagem(e.imagem),
      custos: contagemPecados(e.custos),
      custoSanidade: Math.max(0, Math.trunc(numero(e.custoSanidade))),
      moedas: normalizarMoedas(e.moedas),
      moedasCorrosao: normalizarMoedas(e.moedasCorrosao),
      emCorrosao: e.classe !== 'Base' && CLASSES_EGO.includes(e.classe) && e.emCorrosao === true,
    })),
    presentes: lista(criatura ? null : f.presentes).map((p) => ({
      ...descritivo(p),
      classe: CLASSES_PRESENTE.includes(p.classe) ? p.classe : 'Especial',
    })),
    habilidades: lista(f.habilidades).map(descritivo),
    ataques: ataquesNorm(f.ataques),
    // IDs: "subfichas" que, ao serem ativadas, trocam nome, foto, token e ataques e adicionam passivas.
    ids: lista(criatura ? null : f.ids).map((i) => ({
      ...descritivo(i),
      raridade: limitar(Math.trunc(numero(i.raridade, 1)), 1, 3),
      foto: idImagem(i.foto),
      token: idImagem(i.token),
      passivas: lista(i.passivas).map(descritivo),
      ataques: ataquesNorm(i.ataques),
    })),
    idAtivo: criatura ? '' : texto(f.idAtivo),
    baseId: !criatura && f.baseId && typeof f.baseId === 'object' ? {
      nome: texto(f.baseId.nome),
      foto: idImagem(f.baseId.foto),
      token: idImagem(f.baseId.token),
      raridade: limitar(Math.trunc(numero(f.baseId.raridade, 1)), 0, 3),
      ataques: ataquesNorm(f.baseId.ataques),
    } : null,
    notas: Object.fromEntries(NOTAS.map((n) => [n, texto(criatura ? '' : f.notas?.[n]).slice(0, 60000)])),
    recursos: contagemPecados(f.recursos),
    mao: normalizarMao(f.mao),
    panico: {
      nome: texto(f.panico?.nome),
      moral: texto(f.panico?.moral).slice(0, 5000),
      panico: texto(f.panico?.panico).slice(0, 5000),
    },
    curiosidades: lista(criatura ? null : f.curiosidades).map((c) => ({ id: texto(c.id) || novoId(), nome: texto(c.nome).trim().slice(0, 600) }))
      .filter((c) => c.nome).slice(0, 50),
    efeitos: lista(f.efeitos).filter((e) => texto(e.nome)).map((e) => ({
      id: texto(e.id) || novoId(),
      nome: texto(e.nome),
      contador: Math.max(0, Math.trunc(numero(e.contador))),
      potencia: Math.max(0, Math.trunc(numero(e.potencia))),
    })),
  };
  // A aba de IDs não existe mais: quem estava com um ID ativo volta ao personagem base.
  if (r.baseId) Object.assign(r, { nome: r.baseId.nome, foto: r.baseId.foto, token: r.baseId.token, ataques: r.baseId.ataques });
  r.idAtivo = '';
  r.baseId = null;
  // Baralho: cada posição guarda o id de um ataque (ou vazio).
  const idsAtaque = new Set(r.ataques.map((a) => a.id));
  r.baralho = Array.from({ length: BARALHO_TAMANHO }, (_, i) => (idsAtaque.has(f.baralho?.[i]) ? f.baralho[i] : ''));
  return r;
}

let estado;
let ficha;
let temporizador = null;
let nuvem = null; // preenchido por nuvem.js quando há login
let visitada = null; // ficha de outro jogador aberta pelo administrador
const alheias = new Map(); // "uid/id" -> { uid, ficha, adaptador }
let donos = new Map(); // uid -> { nome, email }
let gestor = null; // só o administrador: { verConta(uid) }
let semPerfil = []; // contas com fichas que ainda não gravaram nome e e-mail
let contaAberta = null;
let contaCarregando = false;
let acessoCombate = null; // operações de combate na nuvem
let combates = []; // [{ id, nome, criadoEm, membros: [...] }]
const overlayResultados = new Map(); // id do membro -> { rot, val, rodada } (resultado mostrado ao lado do nome)
const rolagensVistas = new Map(); // "combate/membro" -> última rolagem de jogador já tratada
let overlayInfo = null; // { token, combate } do link do OBS (administrador)
let overlayUltimo = '';
let overlayUltimoFotos = '';
const fasesVistas = new Map(); // combate -> "rodada|parte" da última leitura
let overlayTimer = null;
let bloqueado = false; // true se há dados salvos ilegíveis que não podem ser sobrescritos

function carregar() {
  let bruto = null;
  try {
    bruto = localStorage.getItem(CHAVE);
    if (bruto) {
      const dados = JSON.parse(bruto);
      const fichas = lista(dados.fichas).map(normalizar);
      if (fichas.length) {
        return { fichas, atual: fichas.some((f) => f.id === dados.atual) ? dados.atual : fichas[0].id };
      }
    }
  } catch (erro) {
    console.error(erro);
    if (bruto) {
      try { localStorage.setItem(CHAVE + '-copia', bruto); } catch { bloqueado = true; }
    }
  }
  const inicial = normalizar();
  return { fichas: [inicial], atual: inicial.id };
}

function gravar() {
  clearTimeout(temporizador);
  temporizador = null;
  if (nuvem) {
    nuvem.enviar(estado.fichas);
    visitada?.adaptador.enviar([visitada.ficha]);
    publicarCombates(true);
    if (typeof publicarInicio === 'function') publicarInicio();
    return;
  }
  try {
    if (bloqueado) throw new Error('bloqueado');
    localStorage.setItem(CHAVE, JSON.stringify(estado));
    $('#status').textContent = 'Salvo às ' + new Date().toLocaleTimeString('pt-BR');
  } catch {
    $('#status').textContent = 'Não foi possível salvar no navegador. Use Exportar.';
  }
}

/* Salvamento automático, chamado após qualquer alteração. */
function salvar() {
  if (typeof atualizarPalco === 'function') atualizarPalco();
  clearTimeout(temporizador);
  temporizador = setTimeout(gravar, 400);
}

/* ---------- Componentes ---------- */

function campoNumero(valor, aoMudar, props = {}) {
  const input = el('input', { type: 'number', value: valor, step: 'any', ...props });
  input.addEventListener('input', () => {
    if (input.value === '') return;
    aoMudar(numero(input.value));
    salvar();
  });
  input.addEventListener('change', () => {
    if (input.value === '') { input.value = 0; aoMudar(0); salvar(); }
  });
  return input;
}

const rotulado = (rotulo, controle, classe = '') =>
  el('label', { className: 'campo ' + classe }, rotulo, controle);

const vazio = (msg) => el('p', { className: 'vazio' }, msg);

const editando = new Set(); // painéis da lateral em modo de edição

/* Quadro com um valor; vira campo de texto no modo de edição. */
function quadro(rotulo, valor, aoMudar, emEdicao, aoConfirmar) {
  const conteudo = emEdicao
    ? campoNumero(valor, aoMudar, { ariaLabel: rotulo })
    : el('strong', {}, String(valor));
  if (emEdicao && aoConfirmar) conteudo.addEventListener('change', aoConfirmar);
  return el('div', { className: 'quadro' }, conteudo, el('span', {}, rotulo));
}

/* Campo de fórmula; só aplica quando ela é válida. */
function campoFormula(chave, rotulo, parte, nome, aoMudar) {
  const b = ficha.barras[chave];
  const input = el('input', { value: b[parte], maxLength: 80, spellcheck: false, ariaLabel: `${rotulo}: ${nome}` });
  input.addEventListener('change', () => {
    const valida = calcular(input.value, ficha.atributos) !== null;
    input.classList.toggle('invalido', !valida);
    input.title = valida ? '' : 'Fórmula inválida. Use números, + - * / ( ) e nomes de atributos.';
    if (!valida) return;
    b[parte] = input.value.trim();
    recalcular(ficha);
    aoMudar();
    salvar();
  });
  return rotulado(nome, input);
}

/* Sanidade: valor entre -45 e 45, sem fórmula; a barra cresce a partir do zero (meio). */
function barraSanidade(rotulo, emEdicao) {
  const b = ficha.barras.sanidade;
  const preenchimento = el('div', { className: 'preenchimento' });
  const sinal = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const desenhar = () => {
    const parte = (Math.abs(b.atual) / SANIDADE_MAX) * 50;
    preenchimento.style.width = parte + '%';
    preenchimento.style.left = (b.atual >= 0 ? 50 : 50 - parte) + '%';
    preenchimento.style.background = b.atual >= 0 ? 'var(--sanidade)' : '#9b4dff';
  };
  desenhar();
  let valor = el('span', { className: 'valor-barra' }, sinal(b.atual));
  if (emEdicao) {
    valor = el('input', { type: 'number', value: b.atual, min: SANIDADE_MIN, max: SANIDADE_MAX, step: 1, ariaLabel: rotulo + ' atual' });
    valor.addEventListener('change', () => {
      b.atual = limitar(Math.trunc(numero(valor.value)), SANIDADE_MIN, SANIDADE_MAX);
      valor.value = b.atual;
      desenhar();
      renderPanico();
      salvar();
    });
  }
  const passos = [-5, -1, 1, 5].map((d) => el('button', {
    type: 'button',
    ariaLabel: `${rotulo} ${d > 0 ? '+' : ''}${d}`,
    onclick: () => {
      b.atual = limitar(b.atual + d, SANIDADE_MIN, SANIDADE_MAX);
      renderBarras();
      $(`[aria-label="${rotulo} ${d > 0 ? '+' : ''}${d}"]`).focus();
      salvar();
    },
  }, (d > 0 ? '+' : '−') + Math.abs(d)));
  return el('div', { className: 'barra barra-sanidade' },
    el('div', { className: 'barra-topo' }, el('strong', {}, rotulo), valor,
      el('span', { className: 'faixa-sanidade' }, `${SANIDADE_MIN} a ${SANIDADE_MAX}`)),
    el('div', { className: 'trilho bipolar' }, preenchimento),
    el('div', { className: 'passos' }, ...passos));
}

function barra(chave, rotulo, emEdicao) {
  const b = ficha.barras[chave];
  const preenchimento = el('div', { className: 'preenchimento' });
  preenchimento.style.background = `var(--${chave})`;
  const porcentagem = el('span', { className: 'porcentagem' });
  const maximoTexto = el('span', {});
  const desenhar = () => {
    preenchimento.style.width = (b.max ? Math.min(100, (b.atual / b.max) * 100) : 0) + '%';
    porcentagem.textContent = (b.max ? Math.round((b.atual / b.max) * 100) : 0) + '%';
    maximoTexto.textContent = b.max;
  };
  desenhar();

  let formulas = null;
  let valores = [el('span', { className: 'valor-barra' }, `${b.atual} / ${b.max}`), porcentagem];
  if (emEdicao) {
    const atual = el('input', { type: 'number', value: b.atual, ariaLabel: rotulo + ' atual' });
    const atualizar = () => {
      atual.value = b.atual;
      desenhar();
      renderPanico();
    };
    atual.addEventListener('change', () => {
      b.atual = Math.max(0, numero(atual.value));
      atualizar();
      salvar();
    });
    valores = [atual, el('span', { className: 'valor-barra' }, '/ ', maximoTexto), porcentagem];
    const campos = () => [
      campoFormula(chave, rotulo, 'base', 'Base', atualizar),
      campoFormula(chave, rotulo, 'nivel', 'Por nível', atualizar),
      el('button', {
        type: 'button',
        className: 'automatico',
        onclick: () => {
          Object.assign(b, FORMULAS[chave]);
          recalcular(ficha);
          renderBarras();
          salvar();
        },
      }, '↺ Fórmula padrão'),
    ];
    formulas = el('div', { className: 'formulas' }, ...campos());
  }

  const passos = [-5, -1, 1, 5].map((d) => el('button', {
    type: 'button',
    ariaLabel: `${rotulo} ${d > 0 ? '+' : ''}${d}`,
    onclick: () => {
      b.atual = Math.max(0, b.atual + d);
      renderBarras();
      $(`[aria-label="${rotulo} ${d > 0 ? '+' : ''}${d}"]`).focus();
      salvar();
    },
  }, (d > 0 ? '+' : '−') + Math.abs(d)));

  return el('div', { className: 'barra' },
    el('div', { className: 'barra-topo' }, el('strong', {}, rotulo), ...valores),
    el('div', { className: 'trilho' }, preenchimento),
    el('div', { className: 'passos' }, ...passos),
    formulas);
}

/* ---------- Lateral ---------- */

/* Resistências e fraquezas: duas caixas de texto livre, como as anotações. */
function renderTextosLaterais() {
  for (const [chave, rotulo] of [['resistencias', 'Resistências'], ['fraquezas', 'Fraquezas']]) {
    const area = el('textarea', { value: ficha[chave], maxLength: 5000, ariaLabel: rotulo });
    area.addEventListener('input', () => { ficha[chave] = area.value; salvar(); });
    $('#' + chave).replaceChildren(editor(area));
  }
  renderResFisicas();
}

/* Resistências físicas: clicar no ícone alterna Normal → Fatal → Ineficaz. */
function renderResFisicas() {
  $('#resFisicas').replaceChildren(...Object.entries(RES_FISICAS).map(([chave, [nome, ingles]]) => {
    const estado = estadoRes(ficha.resFisicas[chave]);
    const imagem = el('img', { src: `ui/RuinaRes${ingles}Physical${ARQUIVO_RES[estado]}.webp`, alt: '' });
    const rotulo = el('span', {}, ROTULO_RES[estado]);
    const campo = el('input', { type: 'text', inputMode: 'decimal', value: textoRes(ficha.resFisicas[chave]), ariaLabel: `Resistência a ${nome}`, title: 'Multiplicador (aceita vírgula). 1 = normal, 2 ou mais = fatal, 0,5 ou menos = ineficaz' });
    const aplicar = (final) => {
      if (campo.value.trim() === '') { if (!final) return; campo.value = '1'; }
      const n = Number(campo.value.replace(',', '.'));
      if (!Number.isFinite(n)) { if (final) campo.value = textoRes(ficha.resFisicas[chave]); return; }
      ficha.resFisicas[chave] = valorRes(n);
      const e = estadoRes(ficha.resFisicas[chave]);
      imagem.src = `ui/RuinaRes${ingles}Physical${ARQUIVO_RES[e]}.webp`;
      rotulo.textContent = ROTULO_RES[e];
      cartao.className = 'res-fisica ' + e;
      if (final) campo.value = textoRes(ficha.resFisicas[chave]);
      salvar();
    };
    campo.addEventListener('input', () => aplicar(false));
    campo.addEventListener('change', () => aplicar(true));
    const cartao = el('div', { className: 'res-fisica ' + estado }, imagem, el('strong', {}, nome), campo, rotulo);
    return cartao;
  }));
}

function atualizarPalco() {} // o anel de Vida/Sanidade foi removido do Status
document.querySelectorAll('[data-lat]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-lat]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('.lat-aba').forEach((a) => { a.hidden = a.id !== 'lat-' + b.dataset.lat; });
}));

/* ---------- Emoção: 5 partes; ao encher, zera e sobe o Nível de Emoção ---------- */
function mudarEmocao(delta) {
  const e = ficha.emocao;
  e.pontos += delta;
  if (e.pontos > EMOCAO_PARTES) { e.nivel += 1; e.pontos = 0; }
  else if (e.pontos < 0) {
    if (e.nivel > 0) { e.nivel -= 1; e.pontos = EMOCAO_PARTES; } else e.pontos = 0;
  }
  renderEmocao();
  salvar();
}

function renderEmocao() {
  const e = ficha.emocao;
  const nivel = el('input', { type: 'number', min: 0, step: 1, value: e.nivel, ariaLabel: 'Nível de Emoção' });
  nivel.addEventListener('change', () => { ficha.emocao.nivel = Math.max(0, Math.trunc(numero(nivel.value))); nivel.value = ficha.emocao.nivel; salvar(); });
  $('#emocao').replaceChildren(
    el('div', { className: 'emocao-cab' },
      el('strong', {}, 'Emoção'),
      el('label', { className: 'emocao-nivel' }, 'Nível de Emoção', nivel)),
    el('div', { className: 'emocao-partes', role: 'img', ariaLabel: `Emoção ${e.pontos} de ${EMOCAO_PARTES}` },
      ...Array.from({ length: EMOCAO_PARTES }, (_, i) => el('i', { className: (i < e.pontos ? 'cheia' : '') + (i === EMOCAO_PARTES - 1 ? ' ultima' : '') }))),
    el('div', { className: 'emocao-botoes' },
      el('button', { type: 'button', onclick: () => mudarEmocao(-1) }, '−1'),
      el('button', { type: 'button', onclick: () => mudarEmocao(1) }, '+1')));
}

function renderBarras() {
  const emEdicao = editando.has('status');
  const dica = emEdicao
    ? [el('p', { className: 'dica' }, `As fórmulas da Vida aceitam números, + - * / ( ) e: ${ATRIBUTOS.join(', ')}. A Sanidade é fixa, de ${SANIDADE_MIN} a ${SANIDADE_MAX}.`)]
    : [];
  $('#barras').replaceChildren(...dica, ...BARRAS.map(([chave, rotulo]) => (chave === 'sanidade' ? barraSanidade(rotulo, emEdicao) : barra(chave, rotulo, emEdicao))));
  renderPanico();
  atualizarPalco();
  renderEmocao();
  renderRetrato();
}

/* Moral baixa: Sanidade negativa. Pânico: Sanidade no mínimo (-45). */
function estadoSanidade({ atual }) {
  if (atual <= SANIDADE_MIN) return 'panico';
  return atual < 0 ? 'moral' : '';
}

function renderPanico() {
  const { panico } = ficha;
  const situacao = estadoSanidade(ficha.barras.sanidade);
  const selo = situacao === 'panico' ? 'Pânico!' : situacao === 'moral' ? 'Moral baixa' : 'Estável';
  const partes = [el('div', { className: 'situacao ' + situacao, role: 'status' },
    el('img', { src: 'ui/Sanity.webp', alt: '' }), selo)];
  if (editando.has('panico')) {
    const campo = (chave, rotulo) => {
      const area = el('textarea', { value: panico[chave], maxLength: 5000, ariaLabel: rotulo });
      area.addEventListener('input', () => { panico[chave] = area.value; salvar(); });
      return el('div', { className: 'campo' }, rotulo, editor(area));
    };
    partes.push(
      rotulado('Nome', el('input', {
        value: panico.nome, maxLength: 80, oninput: (e) => { panico.nome = e.target.value; salvar(); },
      })),
      campo('moral', 'Descrição de moral baixa'),
      campo('panico', 'Descrição de pânico'));
  } else {
    const bloco = (chave, titulo) => el('div', { className: 'bloco-panico' + (situacao === chave ? ' ativo ' + chave : '') },
      el('h3', {}, titulo),
      el('p', {}, ...(panico[chave] ? formatar(panico[chave]) : ['Sem descrição.'])));
    partes.push(
      el('strong', { className: 'nome-panico' }, panico.nome || 'Sem nome'),
      bloco('moral', 'Moral baixa (Sanidade abaixo de 0)'),
      bloco('panico', `Pânico (Sanidade ${SANIDADE_MIN})`));
  }
  $('#panico').replaceChildren(...partes);
}

/* A Humanitas pode passar do limite; o perigo sobe um nível a cada limite completo. */
const PERIGOS = ['Estável', 'Instável', 'Perigo', 'Crítico'];
const CORES_PERIGO = ['#4fdd5a', '#ffd23f', '#ff8b2b', '#ff3d33'];
const nivelPerigo = ({ atual, max }) => (max ? Math.min(3, Math.floor(atual / max)) : 0);

function renderHumanitas() {
  const h = ficha.humanitas;
  const nivel = nivelPerigo(h);
  const perigo = PERIGOS[nivel];
  const cor = CORES_PERIGO[nivel];
  let fracao = [el('strong', {}, String(h.atual)), el('span', {}, '/'), el('strong', {}, String(h.max))];
  if (editando.has('humanitas')) {
    const atual = el('input', { type: 'number', min: 0, value: h.atual, ariaLabel: 'Humanitas atual' });
    const max = el('input', { type: 'number', min: 0, value: h.max, ariaLabel: 'Humanitas máxima' });
    const aplicar = () => {
      h.max = Math.max(0, numero(max.value));
      h.atual = Math.max(0, numero(atual.value));
      renderHumanitas();
      salvar();
    };
    // espera o foco passar ao próximo campo antes de redesenhar
    [atual, max].forEach((i) => i.addEventListener('change', () => setTimeout(() => {
      const foco = document.activeElement?.ariaLabel;
      aplicar();
      if (foco) $(`#humanitas [aria-label="${foco}"]`)?.focus();
    })));
    fracao = [atual, el('span', {}, '/'), max];
  }
  const enchimento = el('div', { className: 'preenchimento' });
  // a barra completa vale três vezes o limite (início do nível Crítico)
  enchimento.style.width = (h.max ? Math.min(100, (h.atual / (3 * h.max)) * 100) : 0) + '%';
  enchimento.style.background = cor;
  const bloco = el('div', { className: 'humanitas' + (nivel >= 2 ? ' alerta' : '') },
    el('div', { className: 'fracao' }, ...fracao),
    el('div', { className: 'trilho' }, enchimento),
    el('div', { className: 'perigo-texto' }, perigo),
    el('div', { className: 'passos dois' }, ...[-1, 1].map((d) => el('button', {
      type: 'button',
      ariaLabel: `Humanitas ${d > 0 ? '+1' : '-1'}`,
      onclick: () => { h.atual = Math.max(0, h.atual + d); renderHumanitas(); salvar(); },
    }, d > 0 ? '+1' : '−1'))));
  bloco.style.setProperty('--cor', cor);
  $('#humanitas').replaceChildren(bloco);
}

function renderDestaques() {
  const aposAtributo = () => { recalcular(ficha); renderBarras(); renderPericias(); salvar(); };
  $('#atributos').replaceChildren(...ATRIBUTOS.map((a) =>
    quadro(a, ficha.atributos[a], (v) => { ficha.atributos[a] = v; }, editando.has('atributos'), aposAtributo)));
  renderBarras();
  renderHumanitas();
  $('#deslocamento').replaceChildren(
    quadro('Deslocamento', ficha.deslocamento, (v) => { ficha.deslocamento = v; }, editando.has('deslocamento')),
    el('div', { className: 'quadro pa' },
      el('div', { className: 'pa-valores' },
        campoNumero(ficha.pontosAcaoAtual, (v) => { ficha.pontosAcaoAtual = Math.max(0, Math.trunc(v)); }, { min: 0, step: 1, ariaLabel: 'Pontos de Ação atuais' }),
        el('span', {}, '/'),
        editando.has('deslocamento')
          ? campoNumero(ficha.pontosAcao, (v) => { ficha.pontosAcao = Math.max(0, Math.trunc(v)); }, { min: 0, step: 1, ariaLabel: 'Pontos de Ação máximos' })
          : el('strong', { title: 'Máximo: só muda em Editar' }, String(ficha.pontosAcao))),
      el('span', {}, 'Pontos de Ação')));
  document.querySelectorAll('[data-editar]').forEach((botao) => {
    const ativo = editando.has(botao.dataset.editar);
    botao.textContent = ativo ? '✓ Concluir' : '✎ Editar';
    botao.setAttribute('aria-pressed', ativo);
  });
}

function alternarEdicao(painel) {
  document.activeElement?.blur(); // aplica o valor que estiver sendo digitado
  if (!editando.delete(painel)) editando.add(painel);
  renderDestaques();
  if (painel === 'pericias') renderPericias();
}

document.querySelectorAll('[data-editar]').forEach((botao) => {
  botao.addEventListener('click', () => alternarEdicao(botao.dataset.editar));
  botao.closest('section').addEventListener('keydown', (e) => {
    const painel = botao.dataset.editar;
    if (e.key === 'Enter' && botao.dataset.editar !== 'pericias' && e.target.tagName === 'INPUT' && e.target.closest('#' + (painel === 'status' ? 'barras' : painel))) {
      alternarEdicao(painel);
    }
  });
});

/* Qual foto mostrar: Machucado (Vida abaixo de 50%), Pouca Sanidade (abaixo de -25) ou os dois.
   Se a foto do estado não foi enviada, usa a que melhor combina. */
const LIMITE_POUCA_SANIDADE = -25;
function estadoDaFoto() {
  const { vida, sanidade } = ficha.barras;
  const machucado = vida.max > 0 && vida.atual < vida.max * 0.5;
  const pouca = sanidade.atual < LIMITE_POUCA_SANIDADE;
  return machucado && pouca ? 'ambos' : machucado ? 'machucado' : pouca ? 'sanidade' : 'normal';
}
const ROTULO_ESTADO_FOTO = { normal: 'Normal', machucado: 'Machucado', sanidade: 'Pouca Sanidade', ambos: 'Machucado e com pouca sanidade' };
const ORDEM_FOTOS = {
  normal: ['foto', 'fotoSanidade', 'fotoMachucado', 'fotoAmbos'],
  machucado: ['fotoMachucado', 'foto', 'fotoAmbos', 'fotoSanidade'],
  sanidade: ['fotoSanidade', 'foto', 'fotoAmbos', 'fotoMachucado'],
  ambos: ['fotoAmbos', 'fotoMachucado', 'fotoSanidade', 'foto'],
};
function renderRetrato() {
  const caixa = $('#retrato');
  const estado = estadoDaFoto();
  const id = ORDEM_FOTOS[estado].map((c) => ficha[c]).find(Boolean) || '';
  const chave = ficha.id + '|' + id;
  caixa.title = `Personalizar fotos, token e gênero (exibindo: ${ROTULO_ESTADO_FOTO[estado]})`;
  if (caixa.dataset.chave === chave && caixa.firstChild) return;
  caixa.dataset.chave = chave;
  const quadro = el('div', { className: 'retrato-grande' + (id ? '' : ' vazio') });
  caixa.replaceChildren(quadro);
  if (id) {
    obterImagem(id).then((dados) => {
      if (caixa.dataset.chave !== chave) return;
      if (dados) quadro.replaceChildren(elementoMidia(dados)); else quadro.classList.add('vazio');
    });
  }
  atualizarPalco();
}

function molduraFoto(id, dados, origem) {
  const img = dados === undefined ? elementoImagem(id, 'foto', origem) : (dados ? elementoMidia(dados) : el('img', { className: 'foto', alt: '' }));
  if (dados === '') img.hidden = true;
  return el('div', { className: 'retrato' }, img);
}

/* Clicar na foto abre a personalização: foto, token e gênero. */
const CAMPOS_FOTO = [
  ['foto', 'Foto: Normal'],
  ['fotoMachucado', 'Foto: Machucado (Vida abaixo de 50%)'],
  ['fotoSanidade', 'Foto: Pouca Sanidade (abaixo de −25)'],
  ['fotoAmbos', 'Foto: Machucado e com pouca sanidade'],
];
function abrirPersonalizacao() {
  if (document.body.classList.contains('visitando')) return;
  const criatura = ficha.tipo === 'criatura';
  const estados = {};
  const nos = [];
  for (const [chave, titulo] of CAMPOS_FOTO) {
    estados[chave] = { nova: undefined, atual: '', ocupada: false, desenhar: () => {} };
    nos.push(el('h3', {}, titulo), campoImagem({ chave, rotulo: 'Arquivo (PNG, JPG, WEBP, GIF ou WEBM)', tipo: 'imagem' }, ficha, estados[chave], {}, { midia: true, quadrado: false }));
  }
  estados.token = { nova: undefined, atual: '', ocupada: false, desenhar: () => {} };
  const noToken = campoImagem({ chave: 'token', rotulo: 'Imagem do token (PNG com fundo transparente fica melhor)', tipo: 'imagem' }, ficha, estados.token, {});
  const genero = el('select', {}, ...GENEROS.map((g) => el('option', { value: g }, g)));
  genero.value = ficha.genero;
  $('#modalTitulo').textContent = 'Personalizar personagem';
  $('#modalErro').textContent = '';
  $('#modalConfirmar').disabled = false;
  $('#modalExcluir').hidden = true;
  $('#modalCampos').replaceChildren(
    el('p', { className: 'dica' }, 'A foto muda sozinha conforme a Vida e a Sanidade. Se uma foto não for enviada, o site usa a que melhor combinar. Aceita PNG, JPG, WEBP, GIF e WEBM; com transparência quando o formato permitir. GIF e WEBM são mantidos como enviados (até cerca de 650 KB).'),
    ...nos,
    el('h3', {}, 'Token'), noToken,
    ...(criatura ? [] : [rotulado('Gênero', genero)]));
  edicao = { tipo: 'personagem', original: null, controles: {}, foto: estados.foto, destino: null, alvo: null };
  window.edicaoIndice = (evento) => {
    evento.preventDefault();
    if (Object.values(estados).some((f) => f.ocupada)) return;
    const antigas = [];
    for (const [chave, f] of Object.entries(estados)) {
      if (f.nova === undefined) continue;
      antigas.push(ficha[chave]);
      ficha[chave] = f.nova ? guardarImagem(f.nova) : '';
    }
    if (!criatura) {
      ficha.genero = GENEROS.includes(genero.value) ? genero.value : 'Outro';
    }
    const emUso = idsImagens(ficha);
    liberarImagens(antigas.filter((a) => a && !emUso.includes(a)));
    $('#modal').close();
    renderRetrato();
    renderLista();
    salvar();
  };
  $('#modal').showModal();
}
$('#retrato').addEventListener('click', abrirPersonalizacao);
$('#retrato').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirPersonalizacao(); } });
const SELETORES_ORDEM = {};
[['habilidades', 'habilidades', ['custom', 'az', 'za']], ['itens', 'itens', ['custom', 'az', 'za']], ['pericias', 'pericias', ['custom', 'az', 'za']]].forEach(([chave, alvo, modos]) => {
  const rotulos = { custom: 'Personalizada', az: 'A → Z', za: 'Z → A' };
  const sel = el('select', { ariaLabel: 'Ordem' }, ...modos.map((m) => el('option', { value: m }, rotulos[m])));
  sel.addEventListener('change', () => { ficha.ordem[chave] = sel.value; RENDER[alvo](); salvar(); });
  SELETORES_ORDEM[chave] = sel;
  document.querySelector(`[data-ordem="${chave}"]`).append(el('span', {}, 'Ordem:'), sel);
});

$('#risco').addEventListener('change', (e) => {
  ficha.risco = RISCOS.includes(e.target.value) ? e.target.value : 'Boato';
  renderLista();
  salvar();
});
$('#experiencia').addEventListener('change', (e) => {
  ficha.experiencia = Math.max(0, Math.trunc(numero(e.target.value)));
  e.target.value = ficha.experiencia;
  salvar();
});
$('#ahn').addEventListener('change', (e) => {
  ficha.ahn = Math.max(0, Math.trunc(numero(e.target.value)));
  e.target.value = ficha.ahn;
  salvar();
});
$('#nivel').addEventListener('change', (e) => {
  ficha.nivel = limitar(Math.trunc(numero(e.target.value, 1)), 1, 999);
  e.target.value = ficha.nivel;
  recalcular(ficha);
  renderBarras();
  salvar();
});

function renderLateral() {
  $('#nivel').value = ficha.nivel;
  $('#experiencia').value = ficha.experiencia;
  $('#ahn').value = ficha.ahn;
  $('#risco').value = ficha.risco;
  for (const k of Object.keys(SELETORES_ORDEM)) SELETORES_ORDEM[k].value = ficha.ordem[k];
  renderRetrato();
  
  $('#nome').value = ficha.nome;
  renderDestaques();
  renderTextosLaterais();
}

/* ---------- Dados e rolagens ---------- */

const rolar = (lados) => 1 + Math.floor(Math.random() * lados);

function mostrarRolagem(titulo, dados, escolhido, resumo) {
  if (dados.length) tocar('engrenagem');
  $('#rolagemTitulo').textContent = titulo;
  $('#rolagemDados').replaceChildren(...dados.map((d, i) =>
    el('span', { className: i === escolhido ? 'escolhido' : '' }, String(d))));
  $('#rolagemTotal').textContent = resumo;
  $('#rolagem').hidden = false;
}

/* Envia a rolagem ao overlay do OBS: o administrador publica direto; jogadores avisam pelos próprios membros do combate. */
let overlayEvento = null;
function anunciar(ev) {
  if (!acessoCombate) return;
  const e = {
    id: novoId(),
    quem: String(ficha.nome || 'Personagem').slice(0, 40),
    titulo: String(ev.titulo || '').slice(0, 60),
    dados: (ev.dados || []).slice(0, 60),
    esc: Number.isInteger(ev.esc) ? ev.esc : -1,
    resumo: String(ev.resumo || '').slice(0, 120),
  };
  if (ev.moeda) e.moeda = ev.moeda;
  if (ev.golpe) e.golpe = ev.golpe;
  if (ev.res) e.res = { rot: String(ev.res.rot ?? '').slice(0, 30), val: String(ev.res.val ?? '').slice(0, 12) };
  if (acessoCombate.ehAdmin) {
    overlayEvento = e;
    const c = combates.find((x) => x.id === overlayInfo?.combate);
    const m = c?.membros.find((x) => x.fichaId === ficha.id);
    if (m && e.res) overlayResultados.set(m.id, { ...e.res, rodada: c.rodada });
    agendarOverlay();
    return;
  }
  const json = JSON.stringify(e);
  for (const combate of combates) {
    for (const m of combate.membros) {
      if (m.uid === acessoCombate.meuUid && m.fichaId === ficha.id) acessoCombate.atualizar(combate.id, m.id, { rolagem: json });
    }
  }
}

const totalFixo = (p) => p.treino * 3 + p.bonus; // o atributo é só indicativo: não entra no teste
const comSinal = (n) => (n < 0 ? '− ' : '+ ') + Math.abs(n);

/* Vantagem: cada ponto positivo soma 1 d20 (fica o maior); cada ponto negativo também soma 1 d20, mas fica o pior. */
function rolarComVantagem(vantagem) {
  const v = Math.trunc(numero(vantagem));
  const dados = Array.from({ length: 1 + Math.abs(v) }, () => rolar(20));
  const valor = v < 0 ? Math.min(...dados) : Math.max(...dados);
  return { dados, valor, indice: dados.indexOf(valor), v };
}

function rolarPericia(p) {
  const { dados, valor, indice, v } = rolarComVantagem(ficha.vantagem);
  const modo = v > 0 ? ` (vantagem ${v})` : v < 0 ? ` (desvantagem ${-v})` : '';
  const resumo = `${valor} ${comSinal(totalFixo(p))} = ${valor + totalFixo(p)}${modo}`;
  mostrarRolagem(p.nome || 'Perícia', dados, indice, resumo);
  anunciar({ titulo: p.nome || 'Perícia', dados, esc: indice, resumo,
    res: { rot: p.nome || 'Perícia', val: valor + totalFixo(p) } });
}

/* Fórmulas com operações: "(2d4+3)/2", "2d6*2+1", "1d8 + 1d4 - 1". Aceita + - * / (ou x, ×, ÷) e parênteses.
   A divisão é feita com decimais e o total final é arredondado para baixo (em direção ao zero).
   No crítico, dados e valores de fórmulas só com + e - são multiplicados um a um; em fórmulas com * / ou
   parênteses o total é multiplicado. Retorna null se a fórmula for inválida. */
function rolarExpressao(limpa, mult) {
  if (limpa.length > 100) return null;
  const fichas = limpa.match(/\d*d\d+|\d+(?:\.\d+)?|[()+\-*\/]/g);
  if (!fichas || fichas.join('') !== limpa) return null;
  const dados = [];
  let i = 0;
  let falhou = false;
  const unario = () => {
    const t = fichas[i];
    if (t === '-') { i++; return -unario(); }
    if (t === '+') { i++; return unario(); }
    if (t === '(') {
      i++;
      const v = soma();
      if (fichas[i] !== ')') { falhou = true; return 0; }
      i++;
      return v;
    }
    if (t === undefined || /^[)*\/]$/.test(t)) { falhou = true; return 0; }
    i++;
    if (t.includes('d')) {
      const [q, l] = t.split('d').map((n, k) => (k === 0 && n === '' ? 1 : Number(n)));
      if (q > 100 || l < 1 || dados.length + q > 500) { falhou = true; return 0; }
      let v = 0;
      for (let k = 0; k < q; k++) { const r = rolar(l); dados.push(r); v += r; }
      return v;
    }
    return Number(t);
  };
  const produto = () => {
    let v = unario();
    while (!falhou && (fichas[i] === '*' || fichas[i] === '/')) {
      const op = fichas[i++];
      const d = unario();
      if (op === '/' && d === 0) { falhou = true; return 0; }
      v = op === '*' ? v * d : v / d;
    }
    return v;
  };
  function soma() {
    let v = produto();
    while (!falhou && (fichas[i] === '+' || fichas[i] === '-')) {
      const op = fichas[i++];
      const d = produto();
      v = op === '+' ? v + d : v - d;
    }
    return v;
  }
  const total = soma();
  if (falhou || i !== fichas.length || !Number.isFinite(total)) return null;
  return { dados, total: Math.trunc(total * mult) };
}

function rolarDano(formula, mult = 1) {
  const limpa = formula.replace(/\s+/g, '').toLowerCase().replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/,/g, '.');
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(limpa)) return rolarExpressao(limpa, mult);
  const dados = [];
  let total = 0;
  for (const termo of limpa.match(/[+-]?[^+-]+/g)) {
    const sinal = termo.startsWith('-') ? -1 : 1;
    const corpo = termo.replace(/^[+-]/, '');
    if (corpo.includes('d')) {
      const [qtd, lados] = corpo.split('d').map((n, i) => (i === 0 && n === '' ? 1 : Number(n)));
      if (qtd > 100 || lados < 1) return null;
      const vezes = Math.min(Math.round(qtd * mult), 500);
      for (let i = 0; i < vezes; i++) {
        const r = rolar(lados);
        dados.push(r);
        total += sinal * r;
      }
    } else {
      total += sinal * Math.round(Number(corpo) * mult);
    }
  }
  return { dados, total };
}

/* ---------- Perícias ---------- */

function atualizarRotuloVantagem() {
  const v = ficha.vantagem;
  $('#vantagemInfo').textContent = v > 0 ? `Vantagem: ${1 + v} d20, fica o maior.` : v < 0 ? `Desvantagem: ${1 - v} d20, fica o pior.` : 'Sem vantagem: 1 d20.';
}

function renderPericias() {
  const modoOrdem = ficha.ordem.pericias;
  const linhas = porNome(ficha.pericias, modoOrdem).map((p) => {
    const resultado = el('span', { className: 'resultado', title: 'Somado ao maior d20' });
    const atualizar = () => { resultado.textContent = (totalFixo(p) < 0 ? '' : '+') + totalFixo(p); };
    atualizar();

    const treino = el('select', {}, ...[0, 1, 2, 3].map((n) => el('option', { value: n }, `${n} (+${n * 3})`)));
    treino.value = p.treino;
    treino.addEventListener('change', () => { p.treino = Number(treino.value); atualizar(); salvar(); });

    const atr = atributoDaPericia(p);
    let etiquetaAtr = null;
    if (!p.fixa || (atr && p.nome === 'Arma')) { // Arma e perícias próprias deixam escolher o atributo
      etiquetaAtr = el('select', { className: 'pericia-atr', ariaLabel: 'Atributo da perícia', title: 'Atributo da perícia (não é somado ao teste)' },
        ...(p.fixa ? [] : [el('option', { value: '' }, '—')]),
        ...ATRIBUTOS.map((a) => el('option', { value: a }, ABREV_ATRIBUTO[a])));
      etiquetaAtr.value = atr || '';
      etiquetaAtr.addEventListener('change', () => { p.atr = etiquetaAtr.value; atualizar(); salvar(); });
    } else if (atr) {
      etiquetaAtr = el('span', { className: 'pericia-atr', title: `Soma ${atr}` }, ABREV_ATRIBUTO[atr]);
    }
    return el('div', { className: 'pericia sem-rotulos' },
      el('input', {
        value: p.nome, readOnly: p.fixa, ariaLabel: 'Nome da perícia', className: 'cresce',
        oninput: (e) => { p.nome = e.target.value; salvar(); },
      }),
      etiquetaAtr,
      el('span', { className: 'pericia-treino' }, treino),
      campoNumero(p.bonus, (v) => { p.bonus = v; atualizar(); }, { ariaLabel: 'Bônus' }),
      resultado,
      el('button', { type: 'button', className: 'primario', onclick: () => rolarPericia(p) }, 'Rolar'),
      modoOrdem === 'custom' ? el('div', { className: 'mover-par' }, ...botoesMover('pericias', p)) : null,
      editando.has('pericias') && !p.fixa ? el('button', {
        type: 'button', className: 'perigo remover',
        ariaLabel: 'Remover perícia', onclick: () => remover('pericias', p),
      }, '×') : null);
  });
  const vant = $('#vantagem');
  if (vant) { vant.value = ficha.vantagem; atualizarRotuloVantagem(); }
  $('#pericias').replaceChildren(...(linhas.length ? linhas : [vazio('Nenhuma perícia adicionada.')]));
}

/* Parece 50/50, mas a Sanidade pesa: de 5% (-45) a 95% (45), e 50% no zero de chance de cara. */
function chanceDeCara(sanidade) {
  const razao = (limitar(sanidade.atual, SANIDADE_MIN, SANIDADE_MAX) - SANIDADE_MIN) / (SANIDADE_MAX - SANIDADE_MIN);
  return 0.05 + 0.9 * razao;
}

$('#btnMoeda').addEventListener('click', () => {
  const cara = Math.random() < chanceDeCara(ficha.barras.sanidade);
  const imagem = $('#moedaImagem');
  const botao = $('#btnMoeda');
  const resultado = $('#moedaResultado');
  botao.disabled = true;
  resultado.textContent = 'Girando…';
  tocar('engrenagem');
  imagem.src = 'icones/MoedaCoroa.webp';
  imagem.classList.add('girando');
  const idFicha = ficha.id;
  setTimeout(() => {
    imagem.classList.remove('girando');
    botao.disabled = false;
    if (idFicha !== ficha.id) return;
    imagem.src = `icones/Moeda${cara ? 'Cara' : 'Coroa'}.webp`;
    tocar(cara ? 'cara' : 'coroa');
    resultado.textContent = cara ? 'Cara!' : 'Coroa';
    anunciar({ titulo: 'Teste de moeda', moeda: cara ? 'cara' : 'coroa', resumo: cara ? 'Cara!' : 'Coroa',
      res: { rot: 'Moeda', val: cara ? 'Cara' : 'Coroa' } });
    resultado.className = cara ? 'cara' : '';
  }, 800);
});

function renderMoeda() {
  $('#moedaImagem').src = 'icones/MoedaCoroa.webp';
  $('#moedaResultado').textContent = '';
}

$('#formDado').addEventListener('submit', (e) => {
  e.preventDefault();
  const formula = e.target.elements.formula.value.trim();
  const r = rolarDano(formula);
  if (r) {
    mostrarRolagem(formula, r.dados, -1, 'Total: ' + r.total);
    anunciar({ titulo: 'Dados ' + formula, dados: r.dados, resumo: 'Total: ' + r.total });
  }
  else mostrarRolagem('Dado inválido', [], -1, 'Digite algo como d6+6 ou 2d10-1.');
});

/* ---------- Inventário ---------- */

function atualizarCarga() {
  const carga = Math.round(ficha.itens.reduce((soma, i) => soma + i.peso, 0) * 100) / 100;
  const acima = carga > ficha.pesoMax;
  $('#pesoTexto').textContent = `Carregando ${carga} de ${ficha.pesoMax}` + (acima ? ' (sobrecarregado!)' : '');
  $('#pesoTexto').className = acima ? 'excedido' : '';
  const largura = ficha.pesoMax ? Math.min(100, (carga / ficha.pesoMax) * 100) : (carga ? 100 : 0);
  $('#pesoBarra').style.width = largura + '%';
  $('#pesoBarra').classList.toggle('excedido', acima);
}

/* ---------- Efeitos de status (definidos em efeitos.txt) ---------- */

const efeitos = new Map(); // nome sem acentos e minúsculo -> efeito
const CAMPOS_EFEITO = ['icone', 'descricao', 'contador', 'potencia'];
const nomeDoCampo = (linha) => {
  const par = linha.match(/^([^:]+):/);
  return par && CAMPOS_EFEITO.includes(chaveEfeito(par[1])) ? chaveEfeito(par[1]) : '';
};

/* Blocos "[Nome]" seguidos de linhas "campo: valor". */
function lerEfeitos(conteudo) {
  const linhas = conteudo.split(/\r?\n/).map((l) => l.trim()).filter((l) => !l.startsWith('#'));
  const encontrados = [];
  let atual = null;
  let campo = '';
  linhas.forEach((linha, i) => {
    const titulo = linha.match(/^\[([^\[\]]+)\]$/);
    if (titulo) {
      // Dentro de uma descrição, "[Nome]" sozinho é uma citação, a não ser que comece um bloco.
      const seguinte = nomeDoCampo(linhas.slice(i + 1).find(Boolean) || '');
      if (campo !== 'descricao' || seguinte === 'icone' || seguinte === 'descricao') {
        atual = { nome: titulo[1].trim(), icone: '', descricao: '', contador: '', potencia: '' };
        encontrados.push(atual);
        campo = '';
        return;
      }
    }
    if (!atual) return;
    const nome = nomeDoCampo(linha);
    if (nome) {
      campo = nome;
      atual[campo] = linha.slice(linha.indexOf(':') + 1).trim();
    } else if (campo === 'descricao') {
      atual.descricao += '\n' + linha;
    }
  });
  return encontrados;
}

/* "99" -> "máx. 99"; "sim" -> "sem máximo"; vazio ou "não" -> o efeito não usa. */
function limiteEfeito(valor) {
  const v = chaveEfeito(valor);
  if (!v || v === 'nao') return '';
  return v === 'sim' ? 'sem máximo' : 'máx. ' + valor;
}

function iconeEfeito(efeito) {
  if (!efeito.icone) return null;
  const img = el('img', { src: efeito.icone, alt: '' });
  img.addEventListener('error', () => img.remove());
  return img;
}

/* Formatação: **negrito**, *itálico*, __sublinhado__, {18:tamanho} e [Efeito]. */
const MARCACAO = new RegExp([
  '\\[([^\\[\\]\\n]+)\\]',
  '\\*\\*([\\s\\S]+?)\\*\\*(?!\\*)',
  '__([\\s\\S]+?)__(?!_)',
  '(?<![\\p{L}\\p{N}*])\\*(?![\\s*])((?:[^*]|\\*\\*[^*]+\\*\\*)+?)(?<!\\s)\\*(?![\\p{L}\\p{N}*])',
  '\\{(\\d{1,2}):([^{}]*)\\}',
].join('|'), 'u');

/* Converte o texto em elementos. "marca" desenha cada efeito conhecido. */
function formatar(conteudo, marca = marcaEfeito) {
  const nos = [];
  let resto = conteudo;
  while (resto) {
    const achado = resto.match(MARCACAO);
    if (!achado) break;
    const [tudo, nome, negrito, sublinhado, italico, tamanho, dentro] = achado;
    nos.push(resto.slice(0, achado.index));
    resto = resto.slice(achado.index + tudo.length);
    if (nome !== undefined) {
      const efeito = efeitos.get(chaveEfeito(nome));
      nos.push(efeito ? marca(efeito) : tudo);
    } else if (negrito !== undefined) {
      nos.push(el('b', {}, ...formatar(negrito, marca)));
    } else if (sublinhado !== undefined) {
      nos.push(el('u', {}, ...formatar(sublinhado, marca)));
    } else if (italico !== undefined) {
      nos.push(el('i', {}, ...formatar(italico, marca)));
    } else {
      const trecho = el('span', {}, ...formatar(dentro, marca));
      trecho.style.fontSize = limitar(Number(tamanho), 10, 40) + 'px';
      nos.push(trecho);
    }
  }
  nos.push(resto);
  return nos.filter((n) => n !== '');
}

const nomeDeEfeito = (efeito) => el('span', { className: 'efeito' }, iconeEfeito(efeito), el('strong', {}, efeito.nome));

/* Descrição do efeito e, abaixo, a dos efeitos citados nela (e nos citados, sem repetir). */
function explicacao(principal) {
  const fila = [principal];
  const blocos = [];
  for (let i = 0; i < fila.length && i < 8; i++) {
    const efeito = fila[i];
    const limites = [['Contador', efeito.contador], ['Potência', efeito.potencia]]
      .map(([rotulo, v]) => limiteEfeito(v) && `${rotulo}: ${limiteEfeito(v)}`)
      .filter(Boolean);
    const citar = (citado) => {
      if (!fila.includes(citado)) fila.push(citado);
      return nomeDeEfeito(citado);
    };
    blocos.push(el('div', { className: i ? 'citado' : '' },
      el('strong', { className: 'titulo-dica' }, iconeEfeito(efeito), efeito.nome),
      el('p', {}, ...(efeito.descricao.trim() ? formatar(efeito.descricao.trim(), citar) : ['Sem descrição.'])),
      limites.length ? el('small', {}, limites.join(' · ')) : null));
  }
  return blocos;
}

let efeitoAberto = null;
let fecharDepois;

function mostrarEfeito(alvo, efeito) {
  clearTimeout(fecharDepois);
  const dica = $('#dicaEfeito');
  // Janelas abertas ficam acima de tudo; a dica precisa estar dentro delas.
  (alvo.closest('dialog') || document.body).append(dica);
  dica.replaceChildren(...explicacao(efeito));
  dica.hidden = false;
  dica.scrollTop = 0;
  const caixa = alvo.getBoundingClientRect();
  const abaixo = caixa.bottom + 4;
  dica.style.left = limitar(caixa.left, 8, Math.max(8, window.innerWidth - dica.offsetWidth - 8)) + 'px';
  dica.style.top = (abaixo + dica.offsetHeight > window.innerHeight
    ? Math.max(8, caixa.top - dica.offsetHeight - 4) : abaixo) + 'px';
  efeitoAberto = alvo;
}

function esconderEfeito() {
  clearTimeout(fecharDepois);
  $('#dicaEfeito').hidden = true;
  efeitoAberto = null;
}

/* Dá tempo de levar o mouse até a dica (para rolar descrições longas). */
function esconderEmBreve() {
  clearTimeout(fecharDepois);
  fecharDepois = setTimeout(esconderEfeito, 200);
}

function marcaEfeito(efeito) {
  const marca = nomeDeEfeito(efeito);
  marca.tabIndex = 0;
  marca.setAttribute('role', 'button');
  const abrir = () => mostrarEfeito(marca, efeito);
  marca.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') abrir(); });
  marca.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') esconderEmBreve(); });
  marca.addEventListener('click', abrir);
  marca.addEventListener('focus', abrir);
  marca.addEventListener('blur', esconderEfeito);
  return marca;
}

$('#dicaEfeito').addEventListener('pointerenter', () => clearTimeout(fecharDepois));
$('#dicaEfeito').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') esconderEmBreve(); });
$('#dicaEfeito').addEventListener('mousedown', (e) => e.preventDefault()); // mantém o foco na marca
document.addEventListener('pointerdown', (e) => {
  if (efeitoAberto && !efeitoAberto.contains(e.target) && !$('#dicaEfeito').contains(e.target)) esconderEfeito();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') esconderEfeito(); });
window.addEventListener('scroll', (e) => { if (e.target !== $('#dicaEfeito')) esconderEfeito(); }, true);

/* Envolve o trecho selecionado com as marcas de formatação. */
function envolver(area, antes, depois = antes) {
  const [inicio, fim] = [area.selectionStart, area.selectionEnd];
  if (area.maxLength > 0 && area.value.length + antes.length + depois.length > area.maxLength) return;
  area.setRangeText(antes + area.value.slice(inicio, fim) + depois, inicio, fim);
  area.focus();
  area.setSelectionRange(inicio + antes.length, fim + antes.length);
  area.dispatchEvent(new Event('input', { bubbles: true }));
}

const ESTILOS = [['b', 'N', 'Negrito', '**'], ['i', 'I', 'Itálico', '*'], ['u', 'S', 'Sublinhado', '__']];

/* Botões de formatação; "alvo" devolve a caixa de texto em que eles agem. */
function barraFormatacao(alvo) {
  const botoes = ESTILOS.map(([tag, letra, nome, marca]) => el('button', {
    type: 'button', title: `${nome} (Ctrl+${tag.toUpperCase()})`, ariaLabel: nome,
    onmousedown: (e) => e.preventDefault(),
    onclick: () => envolver(alvo(), marca),
  }, el(tag, {}, letra)));
  const tamanho = el('select', { ariaLabel: 'Tamanho da fonte' },
    el('option', { value: '' }, 'Tamanho'),
    ...[['12', 'Pequeno'], ['18', 'Grande'], ['22', 'Maior'], ['28', 'Enorme']]
      .map(([v, nome]) => el('option', { value: v }, `${nome} (${v})`)));
  tamanho.addEventListener('change', () => {
    if (tamanho.value) envolver(alvo(), `{${tamanho.value}:`, '}');
    tamanho.value = '';
  });
  return el('div', { className: 'formatacao' }, ...botoes, tamanho);
}

function atalhos(area) {
  area.addEventListener('keydown', (e) => {
    const estilo = (e.ctrlKey || e.metaKey) && ESTILOS.find(([tag]) => tag === e.key.toLowerCase());
    if (!estilo) return;
    e.preventDefault();
    envolver(area, estilo[3]);
  });
}

const temMarcacao = (nos) => nos.some((n) => typeof n !== 'string');

/* Caixa de texto com botões de formatação e prévia do resultado. */
function editor(area) {
  const previa = el('div', { className: 'previa-texto' });
  const desenhar = () => {
    const nos = formatar(area.value);
    previa.hidden = !temMarcacao(nos);
    previa.replaceChildren(...(previa.hidden ? [] : nos));
  };
  area.addEventListener('input', desenhar);
  atalhos(area);
  desenhar();
  return el('div', { className: 'editor' }, barraFormatacao(() => area), area, previa);
}

/* As anotações são caixas sempre editáveis, então o resultado aparece numa prévia. */
function previaNota() {
  const nota = [...document.querySelectorAll('.nota')].find((t) => !t.hidden);
  const nos = nota ? formatar(nota.value) : [];
  $('#previaNota').hidden = !temMarcacao(nos);
  $('#previaNota').replaceChildren(...(temMarcacao(nos) ? nos : []));
}

/* ---------- Efeitos no personagem ---------- */

/* Valor máximo definido no efeitos.txt (0 = o efeito não usa este número). */
function maximoEfeito(definicao, chave) {
  if (!definicao) return Infinity;
  if (!limiteEfeito(definicao[chave])) return 0;
  return Number(definicao[chave]) || Infinity;
}

function ajusteEfeito(ativo, chave, rotulo, max) {
  const input = el('input', { type: 'number', min: 0, step: 1, value: ativo[chave], ariaLabel: `${rotulo} de ${ativo.nome}` });
  const aplicar = (v) => {
    ativo[chave] = limitar(Math.trunc(v), 0, max);
    input.value = ativo[chave];
    salvar();
  };
  input.addEventListener('change', () => aplicar(numero(input.value)));
  const passo = (d, sinal) => el('button', {
    type: 'button', ariaLabel: `${rotulo} de ${ativo.nome} ${sinal}1`, 'data-som': 'passo',
    onclick: () => aplicar(ativo[chave] + d),
  }, sinal);
  return el('div', { className: 'ajuste' },
    el('span', {}, rotulo + (max === Infinity ? '' : ` (máx. ${max})`)),
    el('div', {}, passo(-1, '−'), input, passo(1, '+')));
}

function renderAtivos() {
  const escolha = $('#novoEfeito');
  const usados = new Set(ficha.efeitos.map((e) => chaveEfeito(e.nome)));
  const livres = [...efeitos].filter(([chave]) => !usados.has(chave)).map(([, f]) => f)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  escolha.replaceChildren(...livres.map((f) => el('option', { value: f.nome }, f.nome)));
  escolha.disabled = $('#btnAddEfeito').disabled = !livres.length;

  preencher('ativos', ficha.efeitos.map((ativo) => {
    const definicao = efeitos.get(chaveEfeito(ativo.nome));
    const ajustes = [['contador', 'Contador'], ['potencia', 'Potência']]
      .map(([chave, rotulo]) => {
        const max = maximoEfeito(definicao, chave);
        return max ? ajusteEfeito(ativo, chave, rotulo, max) : null;
      });
    return el('article', { className: 'cartao ativo-efeito' },
      el('div', { className: 'cabecalho' },
        el('div', { className: 'titulo' }, definicao ? marcaEfeito(definicao) : el('strong', {}, ativo.nome)),
        el('button', {
          type: 'button', className: 'perigo', ariaLabel: 'Remover ' + ativo.nome,
          onclick: () => {
            ficha.efeitos = ficha.efeitos.filter((x) => x !== ativo);
            renderAtivos();
            salvar();
          },
        }, 'Remover')),
      el('div', { className: 'ajustes' }, ...ajustes),
      definicao?.descricao.trim() ? el('p', {}, ...formatar(definicao.descricao.trim())) : null);
  }), efeitos.size ? 'Nenhum efeito no personagem.' : 'Nenhum efeito cadastrado no efeitos.txt.');
}

$('#btnAddEfeito').addEventListener('click', () => {
  const definicao = efeitos.get(chaveEfeito($('#novoEfeito').value));
  if (!definicao) return;
  ficha.efeitos.push({
    id: novoId(),
    nome: definicao.nome,
    contador: Math.min(1, maximoEfeito(definicao, 'contador')),
    potencia: Math.min(1, maximoEfeito(definicao, 'potencia')),
  });
  renderAtivos();
  salvar();
});

async function carregarEfeitos() {
  try {
    const resposta = await fetch('efeitos.txt', { cache: 'no-cache' });
    if (!resposta.ok) throw new Error('HTTP ' + resposta.status);
    for (const efeito of lerEfeitos(await resposta.text())) efeitos.set(chaveEfeito(efeito.nome), efeito);
  } catch (erro) {
    console.warn('Não foi possível ler efeitos.txt:', erro.message);
    return;
  }
  ['itens', 'habilidades', 'ataques', 'efeitos'].forEach((tipo) => RENDER[tipo]());
  renderPanico();
  previaNota();
}

/* ---------- Cartões ---------- */

function seloRisco(classe) {
  if (classe === 'Base' || classe === 'Nenhum') return null;
  if (classe === 'Especial') {
    return el('span', { className: 'selo especial' }, el('img', { src: 'ui/Star_UI.webp', alt: '' }), 'Especial');
  }
  return el('img', { className: 'selo', src: RISCOS.includes(classe) ? iconeRisco(classe) : `ui/Risk_${classe}.webp`, alt: classe, title: classe });
}

/* Custo do ataque: uma estrela para cada ponto. */
function estrelas(custo) {
  const n = Number(custo);
  if (!(n > 0)) return null;
  return el('span', { className: 'custo', role: 'img', ariaLabel: 'Custo ' + n, title: 'Custo ' + n },
    ...Array.from({ length: Math.min(10, n) }, () => el('img', { src: 'ui/Star_UI.webp', alt: '' })));
}

/* Ícone do ataque: Guarda, Esquiva ou o tipo de dano (amarelo no Contra-Ataque), com o alcance pequeno no canto. */
const arquivoPrincipal = (g) => (g.tipo === 'Guarda' ? 'Guarda' : g.tipo === 'Esquiva' ? 'Esquiva'
  : TIPOS_DANO.includes(g.tipoDano) ? (g.tipo === 'Contra-Ataque' ? 'Counter' : '') + g.tipoDano : '');
function iconeAtaque(g) {
  const principal = arquivoPrincipal(g);
  const alcance = Object.hasOwn(TIPOS, g.alcance) ? g.alcance : '';
  if (!principal && !alcance) return null;
  const nome = [g.tipo, principal && !semDano(g.tipo) ? g.tipoDano : '', alcance].filter(Boolean).join(' · ');
  return el('div', { className: 'icone-ataque' + (principal ? '' : ' simples'), role: 'img', ariaLabel: nome, title: nome },
    principal
      ? el('img', { className: 'principal', src: arquivoIcone(principal), alt: '' })
      : el('img', { className: 'simbolo', src: arquivoIcone(TIPOS[alcance]), alt: '' }),
    principal && alcance ? el('img', { className: 'alcance', src: arquivoIcone(TIPOS[alcance]), alt: '' }) : null);
}

/* ---------- Habilidades ---------- */

const habilidadesEfetivas = (f) => f.habilidades;

const abertos = new Set(); // cartões expandidos (tudo começa minimizado)

function cartao(tipo, item, { etiqueta, extra = [], corpo, classe = '', icone = null, selo = null, rodape = null, leitura = false, marca = null }) {
  const chave = tipo + ':' + item.id;
  const nome = el('div', { className: 'nome-cartao' },
    el('div', { className: 'linha-titulo' }, el('strong', {}, item.nome), estrelas(item.custo)),
    etiqueta ? el('span', { className: 'etiqueta' }, etiqueta) : null);
  if (leitura) {
    return el('article', { className: 'cartao ' + classe },
      el('div', { className: 'cabecalho' }, el('div', { className: 'titulo' }, icone, selo, nome)),
      corpo ? el('p', {}, ...formatar(corpo)) : null, rodape);
  }
  const cabeca = el('div', {
    className: 'titulo alternar', role: 'button', tabIndex: 0,
    ariaExpanded: String(abertos.has(chave)), title: 'Expandir ou minimizar',
  }, marca, icone, selo, nome, el('span', { className: 'seta', ariaHidden: 'true' }, '▾'));
  const artigo = el('article', { className: 'cartao ' + classe + (abertos.has(chave) ? '' : ' recolhido') },
    el('div', { className: 'cabecalho' }, cabeca),
    el('div', { className: 'detalhe' },
      el('div', { className: 'acoes' }, ...extra,
        el('button', { type: 'button', onclick: () => abrirModal(tipo, item) }, 'Editar')),
      corpo ? el('p', {}, ...formatar(corpo)) : null,
      rodape));
  const alternar = () => {
    const recolhido = artigo.classList.toggle('recolhido');
    if (recolhido) abertos.delete(chave); else abertos.add(chave);
    cabeca.setAttribute('aria-expanded', String(!recolhido));
  };
  cabeca.addEventListener('click', alternar);
  cabeca.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); }
  });
  return artigo;
}

const porNome = (lista, modo) => {
  if (modo !== 'az' && modo !== 'za') return [...lista];
  const r = [...lista].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base', numeric: true }));
  return modo === 'za' ? r.reverse() : r;
};

/* Ordem "personalizada": setas para cima e para baixo movem o item na lista. */
function mover(tipo, item, passo) {
  const lista = ficha[tipo];
  const i = lista.indexOf(item);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= lista.length) return;
  [lista[i], lista[j]] = [lista[j], lista[i]];
  RENDER[tipo]();
  salvar();
}
const botoesMover = (tipo, item) => [
  el('button', { type: 'button', className: 'mover', title: 'Mover para cima', ariaLabel: 'Mover para cima', onclick: () => mover(tipo, item, -1) }, '↑'),
  el('button', { type: 'button', className: 'mover', title: 'Mover para baixo', ariaLabel: 'Mover para baixo', onclick: () => mover(tipo, item, 1) }, '↓'),
];

const ordenar = (itens, ordem, chave) =>
  [...itens].sort((a, b) => ordem.indexOf(a[chave]) - ordem.indexOf(b[chave]));

function preencher(id, cartoes, mensagem) {
  $('#' + id).replaceChildren(...(cartoes.length ? cartoes : [vazio(mensagem)]));
}

/* Função, membro do corpo e, nas armas, o Grau. */
const etiquetaItem = (i) => [i.funcao, i.membro, COM_GRAU.includes(i.funcao) ? `Grau ${i.grau}` : ''].filter(Boolean).join(' · ');

function caixaEquipar(item) {
  const caixa = el('input', { type: 'checkbox', checked: !!item.equipado, ariaLabel: 'Equipar ' + item.nome, title: item.equipado ? 'Equipado' : 'Equipar' });
  caixa.addEventListener('click', (e) => e.stopPropagation());
  caixa.addEventListener('change', () => { item.equipado = caixa.checked; renderEquipamentos(); salvar(); });
  return el('label', { className: 'marca-equipar', onclick: (e) => e.stopPropagation() }, caixa);
}

function renderItens() {
  const modo = ficha.ordem.itens;
  const lista = porNome(ficha.itens, modo);
  preencher('itens', lista.map((i) =>
    cartao('itens', i, {
      etiqueta: `${etiquetaItem(i)} · Peso ${i.peso}`, corpo: i.descricao, icone: molduraItem(i),
      marca: FUNCOES_EQUIPAVEIS.includes(i.funcao) ? caixaEquipar(i) : null,
      extra: modo === 'custom' ? botoesMover('itens', i) : [],
    })),
  'Inventário vazio.');
  $('#pesoMax').value = ficha.pesoMax;
  atualizarCarga();
  renderEquipamentos();
}

/* ---------- Equipamentos ---------- */

let modoEquip = 'equipamentos'; // ou 'modificacoes'

/* Mostra o que está equipado no inventário, ou as modificações corporais (com a Humanitas). */
function renderEquipamentos() {
  const modificacoes = modoEquip === 'modificacoes';
  document.querySelectorAll('[data-equip]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.equip === modoEquip)));
  $('#equipHumanitas').hidden = !modificacoes;
  const peso = (i) => (i.funcao === 'Traje' ? 0 : i.funcao === 'Arma' ? 1 : 2 + Math.max(0, [...MEMBROS_TODOS, 'Mãos', 'Pés', 'Outro'].indexOf(i.membro)));
  const itens = ficha.itens
    .filter((i) => (modificacoes ? i.funcao === 'Modificação Corporal' : i.funcao !== 'Modificação Corporal' && FUNCOES_EQUIPAVEIS.includes(i.funcao)) && i.equipado)
    .sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
  preencher('equipLista', itens.map((i) => cartao('itens', i, {
    leitura: true,
    etiqueta: etiquetaItem(i),
    icone: molduraItem(i),
    corpo: i.descricao,
    rodape: el('div', { className: 'acoes' },
      el('button', { type: 'button', onclick: () => { i.equipado = false; renderItens(); salvar(); } }, 'Desequipar')),
  })), modificacoes
    ? 'Nenhuma modificação equipada. Marque a caixa de um item "Modificação Corporal" no inventário.'
    : 'Nada equipado. Marque a caixa de um Acessório, Traje, Vestimenta ou Arma no inventário.');
}
document.querySelectorAll('[data-equip]').forEach((b) => b.addEventListener('click', () => { modoEquip = b.dataset.equip; renderEquipamentos(); }));

function renderHabilidades() {
  const modo = ficha.ordem.habilidades;
  preencher('habilidades', [...porNome(ficha.habilidades, modo).map((h) =>
    cartao('habilidades', h, { corpo: h.descricao, extra: modo === 'custom' ? botoesMover('habilidades', h) : [] }))], 'Nenhuma habilidade adicionada.');
}

const textoDanoMoeda = (m) => (m.dano ? 'Dano ' + m.dano + (m.tipoDano ? ' (' + m.tipoDano + ')' : '') : '');

function rolarDanoMoeda(nome, m, i) {
  const r = rolarDano(m.dano, 1);
  const titulo = `${nome} · Moeda ${i + 1} (dano)`;
  if (!r) { mostrarRolagem(titulo, [], -1, 'Fórmula inválida. Use algo como 2d6+3 ou (2d4+3)/2.'); return; }
  const resumo = 'Total: ' + r.total + (m.tipoDano ? ' ' + m.tipoDano : '');
  mostrarRolagem(titulo, r.dados, -1, resumo);
  anunciar({ titulo, dados: r.dados, resumo, res: { rot: 'Dano', val: r.total } });
}

/* "quem" (nome do ataque) liga o botão de rolar o dano de cada moeda. */
function listaMoedas(moedas, quem) {
  if (!moedas.length) return null;
  return el('ul', { className: 'moedas' }, ...moedas.map((m, i) =>
    el('li', {}, iconeMoeda(i),
      el('span', {}, ...formatar(m.descricao)),
      m.dano ? el('span', { className: 'etiqueta dano-moeda' }, textoDanoMoeda(m)) : null,
      m.dano && quem !== undefined ? el('button', {
        type: 'button', className: 'primario', onclick: () => rolarDanoMoeda(quem, m, i),
      }, 'Rolar dano') : null)));
}

function listaCustos(custos, sanidade) {
  const usados = Object.entries(AFINIDADES).filter(([nome]) => custos[nome] > 0);
  if (!usados.length && !sanidade) return null;
  return el('div', { className: 'custos' }, el('span', {}, 'Custo:'), ...usados.map(([nome, arquivo]) =>
    el('span', { className: 'custo', title: nome },
      el('img', { src: arquivoIcone('Sin' + arquivo), alt: nome }), '×' + custos[nome])),
    sanidade ? el('span', { className: 'custo custo-sanidade', title: 'Sanidade' },
      el('img', { src: 'ui/Sanity.webp', alt: 'Sanidade' }), '×' + sanidade) : null);
}

const resumoGolpe = (g) =>
  [g.tipo, g.alcance, g.dano].filter(Boolean).join(' · ');

const subtituloGolpe = (g) => [
  g.dano && 'Dano ' + g.dano + (g.atributo ? ' + ' + g.atributo : '') + (g.tipoDano ? ' (' + g.tipoDano + ')' : ''),
  g.critico !== '' && g.critico != null && 'Crítico ' + g.critico,
  g.multiplicador !== '' && g.multiplicador != null && 'Mult. ×' + g.multiplicador,
].filter(Boolean).join(' · ');

function rolarGolpe(g, critico) {
  const mult = critico ? Number(g.multiplicador) : 1;
  const r = rolarDano(g.dano, mult);
  if (!r) { mostrarRolagem(g.nome, [], -1, 'Fórmula inválida. Use algo como 2d6+3 ou (2d4+3)/2.'); return; }
  const bonus = g.atributo ? Math.round((ficha.atributos[g.atributo] || 0) * mult) : 0;
  const titulo = g.nome + (critico ? ` (crítico ×${mult})` : ' (dano)');
  const resumo = 'Total: ' + (r.total + bonus) + (g.tipoDano ? ' ' + g.tipoDano : '') + (g.atributo ? ` (inclui ${g.atributo}: ${bonus})` : '');
  mostrarRolagem(titulo, r.dados, -1, resumo);
  anunciar({ titulo, dados: r.dados, resumo, golpe: { tipo: g.tipo, tipoDano: g.tipoDano, alcance: g.alcance },
    res: { rot: critico ? 'Crítico' : 'Dano', val: r.total + bonus } });
}

function botoesDano(g) {
  if (!g.dano) return [];
  const botoes = [el('button', { type: 'button', className: 'primario', onclick: () => rolarGolpe(g, false) }, 'Rolar dano')];
  if (Number(g.multiplicador) > 0) {
    botoes.push(el('button', {
      type: 'button', className: 'primario', title: 'Dados e valores somados × ' + g.multiplicador,
      onclick: () => rolarGolpe(g, true),
    }, 'Rolar crítico'));
  }
  return botoes;
}

function blocoVariante(ataque, v) {
  return el('div', { className: 'variante' },
    el('div', { className: 'cabecalho' },
      el('div', { className: 'titulo' }, iconeAtaque(v),
        el('div', { className: 'nome-cartao' }, el('div', { className: 'linha-titulo' }, el('strong', {}, v.nome), estrelas(v.custo)),
          subtituloGolpe(v) ? el('span', { className: 'etiqueta' }, subtituloGolpe(v)) : null)),
      el('div', { className: 'acoes' },
        ...botoesDano(v),
        el('button', { type: 'button', onclick: () => abrirModal('variantes', v) }, 'Editar'))),
    v.descricao ? el('p', {}, ...formatar(v.descricao)) : null,
    listaMoedas(v.moedas, v.nome));
}

function renderAtaques() {
  preencher('ataques', ficha.ataques.map((a) => cartao('ataques', a, {
    etiqueta: subtituloGolpe(a),
    icone: iconeAtaque(a),
    corpo: a.descricao,
    extra: [
      ...botoesDano(a),
      el('button', {
        type: 'button',
        onclick: () => abrirModal('variantes', null, { destino: a.variantes, base: { ...a, nome: '', descricao: '', moedas: [] } }),
      }, '+ Variante'),
    ],
    rodape: el('div', {}, listaMoedas(a.moedas, a.nome), a.variantes.length
      ? el('div', { className: 'variantes' }, ...a.variantes.map((v) => blocoVariante(a, v)))
      : null),
  })), 'Nenhum ataque adicionado.');
  renderBaralho(); // o baralho e a mão usam a lista de ataques
  renderMao();
}

/* ---------- Baralho (9 cartas) e mão ---------- */

const ataqueDaCarta = (f, n) => f.ataques.find((a) => a.id === f.baralho[Number(n) - 1]) || null;

/* Sorteia uma posição do baralho que tenha ataque e ainda não esteja no descarte. A carta sorteada vai para o
   descarte; só quando o baralho esvazia o descarte volta (as cartas que estão na mão continuam fora). */
function sortearCarta(naMao = []) {
  const comAtaque = CARTAS_BARALHO.filter((n) => ataqueDaCarta(ficha, n));
  const restantes = () => comAtaque.filter((n) => !naMao.includes(n) && !ficha.mao.descarte.includes(n));
  let lista = restantes();
  if (!lista.length) {
    ficha.mao.descarte = ficha.mao.descarte.filter((n) => naMao.includes(n));
    lista = restantes();
  }
  if (!lista.length) lista = comAtaque; // só há cartas na mão: repete uma delas
  if (!lista.length) return '';
  const n = lista[rolar(lista.length) - 1];
  if (!ficha.mao.descarte.includes(n)) ficha.mao.descarte.push(n);
  return n;
}

/* Menu para escolher o ataque de uma posição do baralho. */
function escolherAtaqueCarta(i, botao) {
  document.querySelector('.menu-carta')?.remove();
  const fechar = () => { menu.remove(); document.removeEventListener('pointerdown', fora, true); };
  const fora = (e) => { if (!menu.contains(e.target) && e.target !== botao) fechar(); };
  const opcao = (id, rotulo, atq) => el('button', {
    type: 'button', className: ficha.baralho[i] === id ? 'atual' : '',
    onclick: () => { ficha.baralho[i] = id; fechar(); renderBaralho(); renderMao(); salvar(); },
  }, atq ? iconeAtaque(atq) : null, rotulo);
  const menu = el('div', { className: 'menu-carta', role: 'menu', ariaLabel: `Ataque da carta ${i + 1}` },
    opcao('', 'Vazia'), ...ficha.ataques.map((a) => opcao(a.id, a.nome || 'Ataque sem nome', a)));
  botao.parentNode.append(menu);
  document.addEventListener('pointerdown', fora, true);
  menu.querySelector('button.atual, button')?.focus();
}

function renderBaralho() {
  preencher('baralho', CARTAS_BARALHO.map((n, i) => {
    const atq = ataqueDaCarta(ficha, n);
    const botao = el('button', {
      type: 'button', className: 'carta-baralho' + (atq ? ' cheia' : '') + (ficha.mao.descarte.includes(n) ? ' descartada' : ''),
      title: atq ? `Carta ${n}: ${atq.nome}` : `Carta ${n}: vazia. Clique para escolher o ataque.`,
      ariaLabel: `Carta ${n}: ${atq ? atq.nome : 'vazia'}`,
      onclick: () => escolherAtaqueCarta(i, botao),
    }, el('strong', {}, n), atq ? iconeAtaque(atq) : null, el('small', {}, atq ? atq.nome : 'Vazia'));
    return el('div', { className: 'carta-baralho-caixa' }, botao);
  }), '');
}

function renderMao() {
  const { mao } = ficha;
  $('#maoTamanho').value = mao.tamanho;
  $('#btnRepor').disabled = !mao.cartas.includes('');
  $('#btnNovaMao').disabled = !mao.tamanho;
  const comAtaque = CARTAS_BARALHO.filter((n) => ataqueDaCarta(ficha, n));
  const noDescarte = comAtaque.filter((n) => mao.descarte.includes(n));
  $('#descarteInfo').textContent = `Baralho: ${comAtaque.length - noDescarte.length} · Descarte: ${noDescarte.length}` + (noDescarte.length ? ` (${noDescarte.join(', ')})` : '');
  $('#btnResetDescarte').disabled = !mao.descarte.length;
  preencher('mao', mao.cartas.map((carta, i) => {
    const escolha = el('select', { ariaLabel: `Carta ${i + 1} da mão` },
      el('option', { value: '' }, 'Vazio'),
      ...CARTAS_BARALHO.map((n) => {
        const atq = ataqueDaCarta(ficha, n);
        return el('option', { value: n }, `Carta ${n}${atq ? ' — ' + (atq.nome || 'sem nome') : ' (vazia)'}`);
      }));
    escolha.value = carta;
    escolha.addEventListener('change', () => { mao.cartas[i] = escolha.value; renderMao(); salvar(); });
    const atq = carta ? ataqueDaCarta(ficha, carta) : null;
    return el('div', { className: 'carta' + (carta ? ' h1' : ' h0') },
      el('strong', { className: 'numero-carta' }, carta || '–'),
      atq ? el('div', { className: 'ligado' }, iconeAtaque(atq), el('span', {}, atq.nome)) : null,
      escolha,
      el('button', {
        type: 'button', disabled: !carta,
        onclick: () => { mao.cartas[i] = ''; renderMao(); salvar(); },
      }, 'Usar'));
  }), 'A mão está sem espaço para cartas.');
}

$('#maoTamanho').addEventListener('change', (e) => {
  ficha.mao.tamanho = Math.trunc(numero(e.target.value));
  ficha.mao = normalizarMao(ficha.mao);
  renderMao();
  salvar();
});
$('#btnRepor').addEventListener('click', () => {
  const cartas = [...ficha.mao.cartas];
  ficha.mao.cartas = cartas.map((c) => { if (c) return c; const n = sortearCarta(cartas); cartas[cartas.indexOf(c)] = n; return n; });
  renderBaralho();
  renderMao();
  salvar();
});
$('#btnResetDescarte').addEventListener('click', () => {
  ficha.mao.descarte = [];
  renderBaralho();
  renderMao();
  salvar();
});
$('#btnNovaMao').addEventListener('click', () => {
  const nova = [];
  ficha.mao.cartas.forEach(() => nova.push(sortearCarta(nova)));
  ficha.mao.cartas = nova;
  renderBaralho();
  renderMao();
  salvar();
});

function renderCuriosidades() {
  $('#listaCuriosidades').replaceChildren(...(ficha.curiosidades.length
    ? ficha.curiosidades.map((c) => el('article', { className: 'curiosidade' },
      el('p', {}, ...formatar(c.nome)),
      el('button', { type: 'button', onclick: () => abrirModal('curiosidades', c) }, 'Editar')))
    : [vazio('Nenhuma curiosidade ainda. Um fato sobre o personagem pode aparecer na tela inicial!')]));
}
$('#btnAddCuriosidade').addEventListener('click', () => abrirModal('curiosidades'));

function renderNotas() {
  document.querySelectorAll('.nota').forEach((t) => { t.value = ficha.notas[t.dataset.campo]; });
  previaNota();
}

function mostrarNota(nome) {
  const curiosidades = nome === 'curiosidades';
  document.querySelectorAll('.nota').forEach((t) => { t.hidden = t.dataset.campo !== nome; });
  document.querySelectorAll('[data-nota]').forEach((b) => b.setAttribute('aria-selected', b.dataset.nota === nome));
  $('#painelCuriosidades').hidden = !curiosidades;
  $('#formatacaoNotas').hidden = curiosidades;
  previaNota();
}
document.querySelectorAll('[data-nota]').forEach((b) => b.addEventListener('click', () => mostrarNota(b.dataset.nota)));
const notaVisivel = () => [...document.querySelectorAll('.nota')].find((t) => !t.hidden);
$('#formatacaoNotas').append(barraFormatacao(notaVisivel));
document.querySelectorAll('.nota').forEach(atalhos);
document.querySelectorAll('.nota').forEach((t) => t.addEventListener('input', () => {
  ficha.notas[t.dataset.campo] = t.value;
  previaNota();
  salvar();
}));
mostrarNota('anotacoes');

const RENDER = {
  pericias: renderPericias,
  itens: renderItens,
  equipamentos: renderEquipamentos,
  habilidades: renderHabilidades,
  ataques: renderAtaques,
  variantes: renderAtaques,
  notas: renderNotas,
  curiosidades: renderCuriosidades,
  moeda: renderMoeda,
  efeitos: renderAtivos,
  combate: () => renderCombates(),
};

async function remover(tipo, item) {
  if (item.nome && !(await confirmar(`Excluir "${item.nome}"?`))) return false;
  ficha[tipo] = ficha[tipo].filter((x) => x !== item);
  liberarImagens([item.imagem]);
  RENDER[tipo]();
  salvar();
  return true;
}

/* ---------- Modal de criação e edição ---------- */

const CAMPO_NOME = { chave: 'nome', rotulo: 'Nome', obrigatorio: true };
const CAMPO_DESCRICAO = { chave: 'descricao', rotulo: 'Descrição', tipo: 'textarea' };

const FORMULARIOS = {
  itens: {
    titulo: 'item',
    campos: [
      CAMPO_NOME,
      { chave: 'funcao', rotulo: 'Função', opcoes: FUNCOES_ITEM, padrao: 'Item Operacional' },
      { chave: 'membro', rotulo: 'Membro do corpo', opcoes: [] },
      { chave: 'peso', rotulo: 'Peso', tipo: 'number', padrao: 1 },
      { chave: 'grau', rotulo: 'Grau', tipo: 'number', padrao: 0 },
      { chave: 'imagem', rotulo: 'Imagem', tipo: 'imagem' },
      CAMPO_DESCRICAO,
    ],
    validar(dados, original) {
      if (FUNCOES_COM_MEMBRO.includes(dados.funcao) && !dados.membro) return 'Escolha o membro do corpo.';
      return '';
    },
  },
  egos: {
    titulo: 'E.G.O.',
    campos: [
      CAMPO_NOME,
      { chave: 'classe', rotulo: 'Nível de Risco', opcoes: CLASSES_EGO },
      { chave: 'afinidade', rotulo: 'Afinidade', opcoes: Object.keys(AFINIDADES) },
      { chave: 'imagem', rotulo: 'Imagem de fundo', tipo: 'imagem' },
      { chave: 'custos', rotulo: 'Custo em Recursos de Pecado', tipo: 'custos' },
      { chave: 'custoSanidade', rotulo: 'Custo de Sanidade', tipo: 'number', padrao: 0 },
      { chave: 'normal', rotulo: 'Variação normal', tipo: 'textarea' },
      { chave: 'moedas', rotulo: 'Moedas (normal)', tipo: 'moedas' },
      { chave: 'corrosao', rotulo: 'Variação corrosão', tipo: 'textarea' },
      { chave: 'moedasCorrosao', rotulo: 'Moedas (corrosão)', tipo: 'moedas' },
    ],
  },
  presentes: {
    titulo: 'Presente E.G.O.',
    campos: [CAMPO_NOME, { chave: 'classe', rotulo: 'Nível de Risco', opcoes: CLASSES_PRESENTE }, CAMPO_DESCRICAO],
    validar(dados, original) {
      const ocupado = dados.classe !== 'Especial' &&
        ficha.presentes.some((p) => p !== original && p.classe === dados.classe);
      return ocupado ? `Já existe um presente ${dados.classe}. Edite ou exclua o atual.` : '';
    },
  },
  habilidades: { titulo: 'habilidade', campos: [CAMPO_NOME, CAMPO_DESCRICAO] },
  ataques: {
    titulo: 'ataque',
    campos: [
      CAMPO_NOME,
      { chave: 'alcance', rotulo: 'Alcance', opcoes: Object.keys(TIPOS) },
      { chave: 'tipo', rotulo: 'Tipo', opcoes: [['', 'Ataque'], ...TIPOS_ATAQUE] },
      { chave: 'dano', rotulo: 'Dano (ex.: 2d6+3 ou (2d4+3)/2)' },
      { chave: 'tipoDano', rotulo: 'Tipo de dano', opcoes: [['', 'Nenhum'], ...TIPOS_DANO] },
      { chave: 'atributo', rotulo: 'Somar atributo ao dano', opcoes: [['', 'Nenhum'], ...ATRIBUTOS] },
      { chave: 'critico', rotulo: 'Crítico (1 a 20)', tipo: 'number', min: 1, max: 20, passo: 1 },
      { chave: 'custo', rotulo: 'Custo (0 a 10, vira estrelas)', tipo: 'number', min: 0, max: 10, passo: 1 },
      { chave: 'multiplicador', rotulo: 'Multiplicador', tipo: 'number', min: 0, passo: 'any' },
      CAMPO_DESCRICAO,
      { chave: 'moedas', rotulo: 'Moedas', tipo: 'moedas', dano: true },
    ],
    validar(dados) {
      if (dados.dano.trim() && !rolarDano(dados.dano)) return 'Dano inválido. Use algo como 2d6+3 ou (2d4+3)/2.';
      const ruim = dados.moedas.findIndex((m) => String(m.dano || '').trim() && !rolarDano(m.dano));
      if (ruim >= 0) return `Dano inválido na moeda ${ruim + 1}. Use algo como 2d6+3 ou (2d4+3)/2.`;
      const c = String(dados.critico).trim();
      if (c !== '' && (!Number.isInteger(Number(c)) || Number(c) < 1 || Number(c) > 20)) return 'O crítico deve ser um número inteiro de 1 a 20.';
      const cu = String(dados.custo).trim();
      if (cu !== '' && (!Number.isInteger(Number(cu)) || Number(cu) < 0 || Number(cu) > 10)) return 'O custo deve ser um número inteiro de 0 a 10.';
      const m = String(dados.multiplicador).trim();
      if (m !== '' && (!Number.isFinite(Number(m)) || Number(m) < 0)) return 'Multiplicador inválido.';
      return '';
    },
  },
};
FORMULARIOS.variantes = { ...FORMULARIOS.ataques, titulo: 'variante' };
FORMULARIOS.aparencia = {
  titulo: 'Foto',
  campos: [{ chave: 'foto', rotulo: 'Foto do personagem', tipo: 'imagem' }],
};
FORMULARIOS.token = {
  titulo: 'Token do personagem',
  campos: [{ chave: 'token', rotulo: 'Imagem do token (PNG com fundo transparente fica melhor)', tipo: 'imagem' }],
};
FORMULARIOS.curiosidades = {
  titulo: 'curiosidade',
  campos: [{ chave: 'nome', rotulo: 'Fato curioso', tipo: 'textarea' }],
};

let edicao = null;

const iconeMoeda = (i) => el('img', { className: 'moeda-icone', src: `icones/Moeda${i + 1}.webp`, alt: `Moeda ${i + 1}` });

/* Lista editável de moedas; "value" devolve as moedas preenchidas na tela. */
function selecao(rotulo, opcoes, valor, aoMudar) {
  const sel = el('select', { ariaLabel: rotulo }, ...opcoes.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return el('option', { value: v }, t); }));
  sel.value = valor;
  sel.addEventListener('change', () => aoMudar(sel.value));
  return sel;
}

function campoMoedas(rotulo, iniciais, comDano = false) {
  const itens = (iniciais || []).map((m) => ({ ...m }));
  const linhas = el('div', {});
  const mais = el('button', { type: 'button' }, '+ Moeda');
  const desenhar = () => {
    linhas.replaceChildren(...itens.map((m, i) => el('div', { className: 'moeda-linha' },
      iconeMoeda(i),
      el('div', {},
        editor(el('textarea', {
          value: m.descricao, ariaLabel: `${rotulo} ${i + 1}`,
          oninput: (e) => { m.descricao = e.target.value; },
        })),
        comDano ? el('div', { className: 'moeda-dano' },
          el('input', { value: m.dano || '', placeholder: 'Dano (ex.: 1d6+2)', maxLength: 80, ariaLabel: `Dano da moeda ${i + 1}`, oninput: (e) => { m.dano = e.target.value; } }),
          selecao(`Tipo de dano da moeda ${i + 1}`, [['', 'Tipo de dano'], ...TIPOS_DANO], m.tipoDano || '', (v) => { m.tipoDano = v; })) : null),
      el('button', {
        type: 'button', className: 'perigo', ariaLabel: `Remover moeda ${i + 1}`,
        onclick: () => { itens.splice(i, 1); desenhar(); },
      }, '×'))));
    mais.disabled = itens.length >= MOEDAS_MAXIMAS;
  };
  mais.addEventListener('click', () => {
    itens.push({ id: novoId(), descricao: '', dano: '', tipoDano: '' });
    desenhar();
    linhas.lastElementChild.querySelector('textarea').focus();
  });
  desenhar();
  return {
    no: el('fieldset', {}, el('legend', {}, rotulo), linhas, mais),
    controle: { get value() { return itens.map((m) => ({ ...m })); } },
  };
}

function campoCustos(rotulo, iniciais) {
  const entradas = Object.entries(AFINIDADES).map(([nome, arquivo]) => {
    const input = el('input', { type: 'number', min: 0, step: 1, value: iniciais?.[nome] || 0, ariaLabel: 'Custo de ' + nome });
    return { nome, input, no: el('label', { className: 'recurso' },
      el('img', { src: arquivoIcone('Sin' + arquivo), alt: '' }), el('span', {}, nome), input) };
  });
  return {
    no: el('fieldset', {}, el('legend', {}, rotulo), el('div', { className: 'recursos' }, ...entradas.map((e) => e.no))),
    controle: { get value() { return contagemPecados(Object.fromEntries(entradas.map((e) => [e.nome, e.input.value]))); } },
  };
}

/* Avisos e confirmações no estilo do site (no lugar de alert/confirm do navegador). */
let filaAviso = Promise.resolve();
function perguntar(mensagem, { sim = 'OK', nao = null, perigo = false } = {}) {
  const vez = filaAviso.then(() => new Promise((resolver) => {
    const caixa = $('#aviso');
    $('#avisoTexto').textContent = mensagem;
    const ok = $('#avisoSim');
    const cancelar = $('#avisoNao');
    ok.textContent = sim;
    ok.className = perigo ? 'perigo' : 'primario';
    cancelar.hidden = !nao;
    cancelar.textContent = nao || '';
    ok.onclick = () => caixa.close('sim');
    cancelar.onclick = () => caixa.close('nao');
    caixa.returnValue = '';
    caixa.addEventListener('close', () => resolver(caixa.returnValue === 'sim'), { once: true });
    caixa.showModal();
    (nao ? cancelar : ok).focus();
  }));
  filaAviso = vez.catch(() => {});
  return vez;
}
const confirmar = (mensagem, sim = 'Excluir') => perguntar(mensagem, { sim, nao: 'Cancelar', perigo: true });
const avisar = (mensagem) => perguntar(mensagem);

/* WebP animado: o cabeçalho VP8X tem o bit de animação. Não dá para recortá-lo no canvas sem perder a animação,
   então o arquivo original é mantido e o recorte é guardado à parte (usado pelo Index). */
async function primeirosBytes(origem) {
  if (typeof origem === 'string') {
    const i = origem.indexOf(',');
    if (!origem.startsWith('data:') || i < 0) return new Uint8Array();
    try { return Uint8Array.from(atob(origem.slice(i + 1, i + 65)), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(); }
  }
  return new Uint8Array(await origem.slice(0, 64).arrayBuffer());
}
const aTexto = (b, de, ate) => String.fromCharCode(...b.slice(de, ate));
const ehWebpAnimado = (b) => b.length > 20 && aTexto(b, 0, 4) === 'RIFF' && aTexto(b, 8, 12) === 'WEBP'
  && aTexto(b, 12, 16) === 'VP8X' && (b[20] & 2) === 2;
const lerComoDataURL = (arquivo) => new Promise((ok, falha) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = falha;
  r.readAsDataURL(arquivo);
});
const LIMITE_ANIMACAO = 880000;

/* Campo de envio de imagem, com prévia. A imagem só é guardada ao confirmar.
   "extra" (Index): { obter, previa(dados, corte), quadrado, animacao, crop }. */
function campoImagem(campo, original, foto, controles, extra = {}) {
  extra = { ...extra };
  const previa = el('div', { className: 'previa' });
  const arquivo = el('input', { type: 'file', accept: extra.midia ? 'image/png,image/jpeg,image/webp,image/gif,video/webm' : 'image/*' });
  const retirar = el('button', { type: 'button' }, 'Remover imagem');
  foto.desenhar = () => {
    const dados = foto.nova ?? foto.atual;
    if (extra.previa) {
      previa.replaceChildren(extra.previa(dados, foto.nova === undefined ? extra.crop : foto.corteAnim));
      retirar.hidden = !dados;
      return;
    }
    if (extra.midia) previa.replaceChildren(el('div', { className: 'retrato-grande previa-retrato' + (dados ? '' : ' vazio') }, dados ? elementoMidia(dados) : null));
    else if (campo.chave === 'foto') previa.replaceChildren(molduraFoto('', dados));
    else if (campo.chave === 'token') previa.replaceChildren(el('div', { className: 'previa-token' }, dados ? el('img', { src: dados, alt: '' }) : null));
    else previa.replaceChildren(controles.afinidade
      ? molduraEgo({ afinidade: controles.afinidade.value }, dados)
      : molduraItem({}, dados));
    retirar.hidden = !dados;
  };
  (extra.obter ? extra.obter() : obterImagem(original?.[campo.chave])).then((dados) => { foto.atual = dados; foto.desenhar(); });
  const quadrado = extra.quadrado ?? (campo.chave === 'foto' || !!controles.afinidade); // foto e E.G.O.: moldura redonda
  const tamanho = el('input', { type: 'range', min: 96, max: extra.midia ? 720 : 480, step: 16, value: extra.midia ? 720 : 480, ariaLabel: 'Tamanho final máximo' });
  const medida = el('span', {});
  const ajuste = rotulado('Tamanho final (máximo)', tamanho);
  ajuste.append(medida);
  const area = el('div', { className: 'cortador' });
  const reajustar = el('button', { type: 'button' }, 'Recortar a imagem atual');
  ajuste.hidden = area.hidden = true;

  let fonte = ''; // endereço da imagem aberta no recorte
  let fonteCriada = false;
  let versao = 0;
  let corte = null; // { x, y, w, h } em pixels da imagem original
  let animada = false; // WebP animado: mantém o arquivo e guarda só o recorte
  let dadosAnim = '';
  let dimensoes = null;

  const gerar = async () => {
    if (!fonte) return;
    const minha = ++versao;
    foto.ocupada = true;
    $('#modalConfirmar').disabled = true;
    $('#modalErro').textContent = '';
    try {
      let dados;
      if (animada) {
        if (dadosAnim.length > LIMITE_ANIMACAO) throw new Error('animação grande demais');
        dados = dadosAnim;
        foto.corteAnim = {
          x: Math.round(corte.x), y: Math.round(corte.y), w: Math.max(1, Math.round(corte.w)), h: Math.max(1, Math.round(corte.h)),
          nl: dimensoes.nl, na: dimensoes.na,
        };
      } else {
        foto.corteAnim = null;
        dados = await prepararImagem(fonte, { limite: Number(tamanho.value), corte });
      }
      if (minha !== versao) return;
      foto.nova = dados;
      medida.textContent = animada
        ? `Animação mantida · cerca de ${Math.max(1, Math.round(dados.length * 0.75 / 1024))} KB`
        : `até ${tamanho.value} px · cerca de ${Math.max(1, Math.round(dados.length * 0.75 / 1024))} KB`;
      foto.desenhar();
    } catch (erro) {
      console.error(erro);
      $('#modalErro').textContent = erro.message === 'animação grande demais'
        ? 'Animação grande demais (máximo de cerca de 650 KB). Use um arquivo menor.'
        : 'Não foi possível ler essa imagem. Tente PNG, JPG ou WebP.';
    }
    if (minha === versao) {
      foto.ocupada = false;
      $('#modalConfirmar').disabled = false;
    }
  };

  /* Editor de recorte: arraste o quadro para reposicionar e as alças para mudar o tamanho. */
  const abrirCortador = async (origem) => {
    if (fonteCriada) URL.revokeObjectURL(fonte);
    fonteCriada = typeof origem !== 'string';
    fonte = fonteCriada ? URL.createObjectURL(origem) : origem;
    animada = false;
    dadosAnim = '';
    if (extra.animacao && ehWebpAnimado(await primeirosBytes(origem))) {
      animada = true;
      dadosAnim = fonteCriada ? await lerComoDataURL(origem) : origem;
    }
    const imagem = new Image();
    imagem.src = fonte;
    try { await imagem.decode(); } catch {
      fonte = '';
      $('#modalErro').textContent = 'Não foi possível ler essa imagem. Tente PNG, JPG ou WebP.';
      return;
    }
    const [nl, na] = [imagem.naturalWidth, imagem.naturalHeight];
    dimensoes = { nl, na };
    const escala = Math.min(Math.min(440, window.innerWidth - 90) / nl, 320 / na);
    const [L, A] = [Math.max(1, Math.round(nl * escala)), Math.max(1, Math.round(na * escala))];
    const lado = Math.min(L, A);
    const r = quadrado ? { x: (L - lado) / 2, y: (A - lado) / 2, w: lado, h: lado } : { x: 0, y: 0, w: L, h: A };
    const alcas = [[-1, -1], [1, -1], [-1, 1], [1, 1], ...(quadrado ? [] : [[0, -1], [0, 1], [-1, 0], [1, 0]])];
    const moldura = el('div', { className: 'corte' },
      ...alcas.map((a) => el('i', { 'data-h': a.join(',') })));
    const palcoSt = el('div', { className: 'palco' }, el('img', { src: fonte, alt: '', draggable: false, width: L, height: A }), moldura);
    palcoSt.style.width = L + 'px';
    palcoSt.style.height = A + 'px';

    const desenhar = () => {
      Object.assign(moldura.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      corte = { x: r.x / escala, y: r.y / escala, w: r.w / escala, h: r.h / escala };
    };
    let toque = null;
    moldura.addEventListener('pointerdown', (e) => {
      const alca = e.target.dataset.h;
      toque = { x: e.clientX, y: e.clientY, r: { ...r }, alca: alca ? alca.split(',').map(Number) : null };
      moldura.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    moldura.addEventListener('pointermove', (e) => {
      if (!toque) return;
      const [dx, dy] = [e.clientX - toque.x, e.clientY - toque.y];
      const o = toque.r;
      if (!toque.alca) {
        r.x = limitar(o.x + dx, 0, L - o.w);
        r.y = limitar(o.y + dy, 0, A - o.h);
      } else {
        const [hx, hy] = toque.alca;
        let [e1, t1, d1, b1] = [o.x, o.y, o.x + o.w, o.y + o.h];
        if (hx < 0) e1 = limitar(o.x + dx, 0, d1 - 24);
        if (hx > 0) d1 = limitar(o.x + o.w + dx, e1 + 24, L);
        if (hy < 0) t1 = limitar(o.y + dy, 0, b1 - 24);
        if (hy > 0) b1 = limitar(o.y + o.h + dy, t1 + 24, A);
        if (quadrado) {
          // canto oposto fica parado; o quadro continua quadrado
          const [ax, ay] = [hx < 0 ? o.x + o.w : o.x, hy < 0 ? o.y + o.h : o.y];
          const lado1 = limitar(Math.max(d1 - e1, b1 - t1), 24, Math.min(hx < 0 ? ax : L - ax, hy < 0 ? ay : A - ay));
          [e1, d1] = hx < 0 ? [ax - lado1, ax] : [ax, ax + lado1];
          [t1, b1] = hy < 0 ? [ay - lado1, ay] : [ay, ay + lado1];
        }
        Object.assign(r, { x: e1, y: t1, w: d1 - e1, h: b1 - t1 });
      }
      desenhar();
    });
    const soltar = () => { if (toque) { toque = null; gerar(); } };
    moldura.addEventListener('pointerup', soltar);
    moldura.addEventListener('pointercancel', soltar);

    desenhar();
    area.replaceChildren(
      el('p', { className: 'dica' }, quadrado
        ? 'Arraste o quadro para reposicionar e os cantos para ampliar ou reduzir. A moldura é redonda.'
        : 'Arraste o quadro para reposicionar e as bordas ou cantos para recortar livremente.'),
      palcoSt);
    area.hidden = false;
    ajuste.hidden = animada;
    foto.desenhar();
    gerar();
  };

  const base = foto.desenhar;
  foto.desenhar = () => {
    base();
    const atualDados = foto.nova ?? foto.atual;
    reajustar.hidden = !area.hidden || !atualDados || ehAnimado(atualDados);
  };
  /* GIF, WebM e WebP animado: guarda o arquivo como veio, sem recorte. */
  const usarOriginal = async (a) => {
    versao++;
    fonte = '';
    ajuste.hidden = area.hidden = true;
    $('#modalErro').textContent = '';
    if (a.size * 1.34 > IMAGEM_MAX - 100) {
      $('#modalErro').textContent = 'Arquivo grande demais (máximo de cerca de 650 KB). Use um menor.';
      arquivo.value = '';
      return;
    }
    foto.ocupada = true;
    $('#modalConfirmar').disabled = true;
    try {
      const dados = await lerComoDataURL(a);
      if (!imagemValida(dados)) throw new Error('formato');
      foto.nova = dados;
      foto.corteAnim = null;
      medida.textContent = `Mantido como enviado · cerca de ${Math.max(1, Math.round(dados.length * 0.75 / 1024))} KB`;
    } catch {
      $('#modalErro').textContent = 'Não foi possível ler esse arquivo. Tente PNG, JPG, WEBP, GIF ou WEBM.';
    }
    foto.ocupada = false;
    $('#modalConfirmar').disabled = false;
    foto.desenhar();
  };
  arquivo.addEventListener('change', async () => {
    const a = arquivo.files[0];
    if (!a) return;
    if (extra.midia && (a.type === 'video/webm' || a.type === 'image/gif' || ehWebpAnimado(await primeirosBytes(a)))) usarOriginal(a);
    else abrirCortador(a);
  });
  reajustar.addEventListener('click', () => abrirCortador(foto.nova || foto.atual));
  tamanho.addEventListener('input', () => { medida.textContent = `até ${tamanho.value} px…`; });
  tamanho.addEventListener('change', gerar);
  retirar.addEventListener('click', () => {
    versao++;
    foto.ocupada = false;
    $('#modalConfirmar').disabled = false;
    foto.nova = '';
    foto.corteAnim = null;
    arquivo.value = '';
    fonte = '';
    ajuste.hidden = area.hidden = true;
    foto.desenhar();
  });
  return el('div', {}, previa, rotulado(campo.rotulo, arquivo), reajustar, area, ajuste, retirar);
}

function abrirModal(tipo, original = null, { destino = null, base = null, alvo = null } = {}) {
  const config = FORMULARIOS[tipo];
  const controles = {};
  const rotulos = {};
  $('#modalTitulo').textContent = ['aparencia', 'token'].includes(tipo) ? config.titulo : (original ? 'Editar ' : 'Novo: ') + config.titulo;
  $('#modalErro').textContent = '';
  const foto = { nova: undefined, atual: '', ocupada: false, desenhar: () => {} };
  $('#modalConfirmar').disabled = false;
  $('#modalCampos').replaceChildren(...config.campos.map((campo) => {
    if (campo.tipo === 'imagem') return campoImagem(campo, original, foto, controles);
    const especial = { moedas: campoMoedas, custos: campoCustos }[campo.tipo];
    if (especial) {
      const { no, controle } = especial(campo.rotulo, (original || base)?.[campo.chave], campo.dano);
      controles[campo.chave] = controle;
      rotulos[campo.chave] = no;
      return no;
    }
    let controle;
    if (campo.opcoes) {
      controle = el('select', {}, ...campo.opcoes.map((o) => {
        const [value, rotulo] = Array.isArray(o) ? o : [o, o];
        return el('option', { value }, rotulo);
      }));
    }
    else if (campo.tipo === 'textarea') controle = el('textarea', {});
    else controle = el('input', { type: campo.tipo || 'text', required: !!campo.obrigatorio });
    if (campo.tipo === 'number') {
      controle.min = campo.min ?? 0;
      if (campo.max !== undefined) controle.max = campo.max;
      controle.step = campo.passo ?? 'any';
    }
    controle.name = campo.chave;
    const valor = (original || base)?.[campo.chave] ?? campo.padrao;
    if (valor !== undefined && valor !== '') controle.value = valor;
    controles[campo.chave] = controle;
    if (campo.tipo === 'textarea') {
      // Sem <label>: nela, um clique no texto acionaria o primeiro botão de formatação.
      controle.ariaLabel = campo.rotulo;
      rotulos[campo.chave] = el('div', { className: 'campo' }, campo.rotulo, editor(controle));
    } else {
      rotulos[campo.chave] = rotulado(campo.rotulo, controle);
    }
    return rotulos[campo.chave];
  }));

  if (tipo === 'itens') {
    const ajustarMembro = () => {
      const f = controles.funcao.value;
      const precisa = FUNCOES_COM_MEMBRO.includes(f);
      const anterior = controles.membro.value || original?.membro || '';
      controles.membro.replaceChildren(...membrosDa(f).map((m) => el('option', { value: m }, m)));
      controles.membro.value = membrosDa(f).includes(anterior) ? anterior : membrosDa(f)[0];
      rotulos.membro.hidden = !precisa;
    };
    const ajustarGrau = () => { rotulos.grau.hidden = !COM_GRAU.includes(controles.funcao.value); };
    controles.funcao.addEventListener('change', () => { ajustarMembro(); ajustarGrau(); });
    ajustarMembro();
    ajustarGrau();
  }

  if (tipo === 'egos') {
    const ajustar = () => {
      rotulos.corrosao.hidden = rotulos.moedasCorrosao.hidden = controles.classe.value === 'Base';
    };
    controles.classe.addEventListener('change', ajustar);
    ajustar();
  }

  if (tipo === 'ataques' || tipo === 'variantes') {
    const previa = el('div', { className: 'previa' });
    const desenhar = () => {
      const bloqueado = semDano(controles.tipo.value);
      if (bloqueado) controles.tipoDano.value = '';
      controles.tipoDano.disabled = bloqueado; // Guarda e Esquiva não têm tipo de dano
      previa.replaceChildren(iconeAtaque({ tipo: controles.tipo.value, tipoDano: controles.tipoDano.value, alcance: controles.alcance.value }) || '');
    };
    for (const c of ['alcance', 'tipo', 'tipoDano']) controles[c].addEventListener('change', desenhar);
    desenhar();
    $('#modalCampos').prepend(previa);
  }

  if (tipo === 'egos') controles.afinidade.addEventListener('change', foto.desenhar);
  foto.desenhar();

  const excluir = $('#modalExcluir');
  excluir.hidden = !original || tipo === 'aparencia' || tipo === 'token';
  edicao = { tipo, original, controles, foto, destino, alvo };
  $('#modal').showModal();
}

$('#modalExcluir').addEventListener('click', async () => {
  const { tipo, original } = edicao;
  if (!original) return;
  let feito = false;
  if (tipo === 'variantes') {
    const pai = ficha.ataques.find((a) => a.variantes.includes(original));
    if (pai && await confirmar(`Excluir a variante "${original.nome}"?`)) {
      pai.variantes = pai.variantes.filter((x) => x !== original);
      renderAtaques();
      salvar();
      feito = true;
    }
  } else feito = await remover(tipo, original);
  if (feito) $('#modal').close();
});

$('#modalForm').addEventListener('submit', (evento) => {
  if (window.edicaoIndice) { window.edicaoIndice(evento); return; } // janela de personalização do personagem
  evento.preventDefault();
  const { tipo, original, controles, foto, destino, alvo } = edicao;
  if (foto.ocupada) return;
  const config = FORMULARIOS[tipo];
  const dados = {};
  config.campos.filter((c) => c.tipo !== 'imagem').forEach((c) => { dados[c.chave] = controles[c.chave].value; });
  if ('tipoDano' in dados && semDano(dados.tipo)) dados.tipoDano = '';
  if (tipo === 'itens') {
    if (!FUNCOES_COM_MEMBRO.includes(dados.funcao)) dados.membro = '';
    if (!FUNCOES_EQUIPAVEIS.includes(dados.funcao)) dados.equipado = false;
    dados.grau = COM_GRAU.includes(dados.funcao) ? Math.trunc(numero(dados.grau)) : 0;
  }
  dados.nome = dados.nome.trim();
  if (!dados.nome) { $('#modalErro').textContent = tipo === 'curiosidades' ? 'Escreva a curiosidade.' : 'Informe um nome.'; return; }

  const erro = config.validar?.(dados, original);
  if (erro) { $('#modalErro').textContent = erro; return; }

  if ('critico' in dados) dados.critico = criticoValido(dados.critico);
  if ('multiplicador' in dados) dados.multiplicador = multiplicadorValido(dados.multiplicador);
  if ('custo' in dados) dados.custo = custoValido(dados.custo);
  if (tipo === 'ids') dados.raridade = limitar(Math.trunc(numero(dados.raridade, 1)), 1, 3);
  if ('peso' in dados) dados.peso = Math.max(0, numero(dados.peso));
  if ('custoSanidade' in dados) dados.custoSanidade = Math.max(0, Math.trunc(numero(dados.custoSanidade)));
  if (tipo === 'egos' && dados.classe === 'Base') {
    dados.corrosao = '';
    dados.moedasCorrosao = [];
    dados.emCorrosao = false;
  }

  const anterior = original?.imagem;
  if (config.campos.some((c) => c.tipo === 'imagem')) {
    if (foto.nova !== undefined) dados.imagem = foto.nova ? guardarImagem(foto.nova) : '';
    else dados.imagem = anterior || '';
  }

  if (original) Object.assign(original, dados);
  else if (tipo === 'ataques') ficha.ataques.push({ id: novoId(), ...dados, variantes: [] });
  else (destino || ficha[tipo]).push({ id: novoId(), ...dados });
  if (anterior !== dados.imagem) liberarImagens([anterior]);

  $('#modal').close();
  RENDER[tipo]();
  salvar();
});

$('#modalCancelar').addEventListener('click', () => $('#modal').close());

/* ---------- Gerenciamento de fichas ---------- */

const naLista = () => document.body.classList.contains('na-lista');

function cartaoFicha(f, aoAbrir, origem) {
  return el('button', { type: 'button', className: 'item-ficha', onclick: aoAbrir },
    el('span', { className: 'avatar' }, elementoImagem(f.foto, 'foto', origem)),
    el('span', { className: 'info' },
      el('strong', {}, f.nome || 'Personagem sem nome'),
      el('span', { className: 'nivel' }, 'Nível ' + f.nivel),
      f.tipo === 'criatura' ? el('span', { className: 'criatura-tag' }, seloRisco(f.risco)) : null));
}

function nomeDoDono(uid) {
  const dono = donos.get(uid);
  return dono?.nome || dono?.email || `Jogador ${uid.slice(0, 6)}`;
}

/* Criaturas só podem ser criadas pelo administrador. */
function botoesCriatura() {
  const admin = !!acessoCombate?.ehAdmin;
  document.querySelectorAll('.so-admin-criatura').forEach((b) => { b.hidden = !admin; });
}

function renderLista() {
  botoesCriatura();
  $('#listaFichas').replaceChildren(...estado.fichas.map((f) => cartaoFicha(f, () => mostrarFicha(f.id), nuvem)));
  renderAlheias();
}

/* Limpa o que foi carregado de outra conta. */
function fecharConta() {
  gravarPendente();
  contaAberta = null;
  alheias.clear();
  gestor?.fecharConta();
}

function verConta(uid) {
  fecharConta();
  contaAberta = uid;
  contaCarregando = true;
  $('#avisoAlheias').textContent = '';
  renderAlheias();
  gestor.verConta(uid);
}

/* Só para o administrador: as contas registradas e, ao clicar em uma, as fichas dela. */
function renderAlheias() {
  $('#painelAlheias').hidden = !gestor;
  if (!gestor) {
    $('#listaAlheias').replaceChildren();
    return;
  }
  if (contaAberta) {
    const fichas = [...alheias.values()];
    $('#listaAlheias').replaceChildren(
      el('button', { type: 'button', onclick: () => { fecharConta(); renderAlheias(); } }, '← Todas as contas'),
      el('h3', {}, nomeDoDono(contaAberta), el('small', {}, ' ' + (donos.get(contaAberta)?.email || ''))),
      fichas.length
        ? el('div', { className: 'grade-fichas' }, ...fichas.map((a) =>
          cartaoFicha(a.ficha, () => mostrarAlheia(a), a.adaptador)))
        : vazio(contaCarregando ? 'Carregando Personagens…' : 'Esta conta ainda não tem Personagens salvos.'));
    return;
  }
  const uids = [...new Set([...donos.keys(), ...semPerfil])].filter((uid) => uid !== gestor.meuUid)
    .sort((a, b) => nomeDoDono(a).localeCompare(nomeDoDono(b), 'pt-BR'));
  $('#listaAlheias').replaceChildren(uids.length
    ? el('div', { className: 'contas' }, ...uids.map((uid) => el('button', {
      type: 'button', className: 'conta', onclick: () => verConta(uid),
    },
    el('strong', {}, nomeDoDono(uid)),
    el('span', {}, donos.get(uid)?.email || 'E-mail aparece quando a pessoa entrar de novo'))))
    : vazio('Nenhuma outra conta registrada. Cada jogador aparece depois de entrar no site uma vez.'));
}

function mostrarLista() {
  gravarPendente();
  if (visitada) abrirFicha(estado.atual); // volta para as próprias fichas
  renderLista();
  if (typeof renderInicio === 'function') renderInicio();
  $('#rolagem').hidden = true;
  document.body.classList.add('na-lista');
  window.scrollTo(0, 0);
}

function mostrarFicha(id) {
  abrirFicha(id);
  document.body.classList.remove('na-lista');
  window.scrollTo(0, 0);
  salvar();
}

function abrirFicha(id) {
  gravarPendente();
  if (visitada || ficha?.id !== id) editando.clear();
  visitada = null;
  ficha = estado.fichas.find((f) => f.id === id) || estado.fichas[0];
  estado.atual = ficha.id;
  exibirFicha();
}

function exibirFicha() {
  document.body.classList.toggle('visitando', !!visitada);
  document.body.classList.toggle('criatura', ficha.tipo === 'criatura');
  if (ficha.tipo === 'criatura' && document.querySelector('[data-aba].so-id[aria-selected="true"]')) mostrarAba('pericias');
  $('#avisoVisita').textContent = visitada
    ? `Você está editando o personagem de ${nomeDoDono(visitada.uid)}. As alterações valem para o jogador.`
    : '';
  $('#rolagem').hidden = true;
  renderLista();
  renderLateral();
  Object.values(RENDER).forEach((render) => render());
}

function abrirAlheia(entrada) {
  gravarPendente();
  if (visitada !== entrada) editando.clear();
  visitada = entrada;
  ficha = entrada.ficha;
  exibirFicha();
}

function mostrarAlheia(entrada) {
  abrirAlheia(entrada);
  document.body.classList.remove('na-lista');
  window.scrollTo(0, 0);
}

function adicionarFicha(nova) {
  estado.fichas.push(nova);
  mostrarFicha(nova.id);
  gravar();
}

$('#btnMenu').addEventListener('click', () => $('#menu').showModal());
$('#menu').addEventListener('click', (e) => {
  // fecha ao escolher uma opção ou clicar fora
  const foraDoMenu = e.target === $('#menu') && e.offsetX > $('#menu').offsetWidth;
  if (foraDoMenu || e.target.closest('button:not(#btnSom)')) $('#menu').close();
});
$('#btnFichas').addEventListener('click', mostrarLista);
$('#btnNovaLista').addEventListener('click', () => adicionarFicha(normalizar()));
$('#btnNova').addEventListener('click', () => adicionarFicha(normalizar()));
const novaCriatura = () => { if (acessoCombate?.ehAdmin) adicionarFicha(normalizar({ tipo: 'criatura' })); };
$('#btnNovaCriatura').addEventListener('click', novaCriatura);
$('#btnNovaCriaturaMenu').addEventListener('click', novaCriatura);
$('#btnDuplicar').addEventListener('click', () => {
  const copia = JSON.parse(JSON.stringify(ficha));
  copia.id = novoId();
  copia.nome = (copia.nome || 'Personagem sem nome') + ' (cópia)';
  adicionarFicha(normalizar(copia));
});
$('#btnExcluir').addEventListener('click', async () => {
  if (!(await confirmar(`Excluir o personagem "${ficha.nome || 'sem nome'}"? Isso não pode ser desfeito.`))) return;
  nuvem?.excluir(ficha.id);
  const usadas = idsImagens(ficha);
  estado.fichas = estado.fichas.filter((f) => f !== ficha);
  liberarImagens(usadas);
  if (!estado.fichas.length) estado.fichas.push(normalizar());
  abrirFicha(estado.fichas[0].id);
  gravar();
  mostrarLista();
});
$('#btnSalvar').addEventListener('click', gravar);

$('#btnExportar').addEventListener('click', async () => {
  const copia = JSON.parse(JSON.stringify(ficha));
  copia.imagens = {};
  for (const imagem of idsImagens(copia)) {
    const dados = await obterImagem(imagem);
    if (dados) copia.imagens[imagem] = dados;
    else if (!(await confirmar('Uma imagem não pôde ser carregada. Exportar sem ela?', 'Exportar sem ela'))) return;
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' }));
  const nome = (copia.nome || 'ficha').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'ficha';
  const link = el('a', { href: url, download: nome + '.json' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('#btnImportar').addEventListener('click', () => $('#arquivoImportar').click());
$('#arquivoImportar').addEventListener('change', async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    if (!dados || typeof dados !== 'object' || !dados.atributos) throw new Error('formato');
    const nova = normalizar(acessoCombate?.ehAdmin ? dados : { ...dados, tipo: 'id' });
    nova.id = novoId();
    for (const item of [...nova.itens, ...nova.egos]) {
      const conteudo = dados.imagens?.[item.imagem];
      if (imagemValida(conteudo)) item.imagem = guardarImagem(conteudo);
    }
    for (const chave of ['foto', 'fotoMachucado', 'fotoSanidade', 'fotoAmbos']) {
      nova[chave] = imagemValida(dados.imagens?.[nova[chave]]) ? guardarImagem(dados.imagens[nova[chave]]) : '';
    }
    adicionarFicha(nova);
  } catch {
    avisar('Arquivo inválido: escolha um personagem exportado por este site.');
  }
});

/* ---------- Eventos gerais ---------- */

$('#nome').addEventListener('input', (e) => { ficha.nome = e.target.value; renderLista(); salvar(); });

$('#pesoMax').addEventListener('input', (e) => {
  if (e.target.value === '') return;
  ficha.pesoMax = Math.max(0, numero(e.target.value));
  atualizarCarga();
  salvar();
});


document.querySelectorAll('[data-novo]').forEach((botao) =>
  botao.addEventListener('click', () => abrirModal(botao.dataset.novo)));

$('#vantagem').addEventListener('change', (e) => {
  ficha.vantagem = limitar(Math.trunc(numero(e.target.value)), -20, 20);
  e.target.value = ficha.vantagem;
  atualizarRotuloVantagem();
  salvar();
});

$('#formPericia').addEventListener('submit', (e) => {
  e.preventDefault();
  const campos = e.target.elements;
  const nome = campos.namedItem('nome').value.trim();
  if (!nome) return;
  if (PERICIAS_FIXAS.some((p) => p.toLowerCase() === nome.toLowerCase())) {
    avisar(`"${nome}" já é uma perícia fixa. Edite a que está na lista.`);
    return;
  }
  ficha.pericias.push({
    id: novoId(),
    nome,
    treino: Number(campos.treino.value),
    bonus: numero(campos.bonus.value),
    atr: ATRIBUTOS.includes(campos.atr.value) ? campos.atr.value : '',
    fixa: false,
  });
  e.target.reset();
  renderPericias();
  salvar();
});

function mostrarAba(nome) {
  document.querySelectorAll('.aba').forEach((s) => { s.hidden = s.id !== 'aba-' + nome; });
  document.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', b.dataset.aba === nome));
}
document.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => mostrarAba(b.dataset.aba)));

/* Sons de interface. data-som escolhe outro som; "nenhum" quando o botão já toca o seu. */
document.addEventListener('click', (e) => {
  const botao = e.target.closest('button');
  if (!botao || botao.disabled || botao.id === 'btnSom') return;
  const nome = botao.dataset.som
    || (botao.matches('[data-aba], [data-nota], #btnMenu') ? 'abrir'
      : botao.matches('#modalCancelar, #fecharMenu, #fecharRolagem') ? 'fechar'
        : botao.closest('.passos, .recurso-passos, .ajuste') ? 'passo' : 'clique');
  if (nome !== 'nenhum') tocar(nome);
}, true);
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const alvo = e.target.closest('.abas button, .item-ficha');
  if (alvo && !alvo.contains(e.relatedTarget)) tocar('passar', 0.25);
});

function rotuloSom() {
  $('#btnSom').textContent = somLigado ? '🔊 Som: ligado' : '🔇 Som: desligado';
  $('#btnSom').setAttribute('aria-pressed', somLigado);
}
$('#btnSom').addEventListener('click', () => {
  somLigado = !somLigado;
  try { localStorage.setItem(CHAVE_SOM, somLigado ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
  rotuloSom();
  tocar('clique');
});
rotuloSom();
$('#volumes').replaceChildren(el('h3', {}, 'Volumes'), ...CANAIS_VOLUME.map(([k, rotulo]) => controleVolume(k, rotulo)));

$('#fecharRolagem').addEventListener('click', () => { $('#rolagem').hidden = true; });
window.addEventListener('pagehide', () => { if (temporizador) gravar(); });

/* ---------- Combate ---------- */

/* Largura (%) e texto de uma barra; a Sanidade vai de -45 a 45. */
function larguraBarra(chave, atual, max) {
  if (chave === 'sanidade') return limitar(((atual - SANIDADE_MIN) / (SANIDADE_MAX - SANIDADE_MIN)) * 100, 0, 100);
  return max ? limitar((atual / max) * 100, 0, 100) : 0;
}
const textoBarra = (chave, atual, max) => (chave === 'sanidade' ? (atual > 0 ? '+' : '') + atual : `${atual}/${max}`);

/* Cópia da ficha com apenas o que os outros podem ver. visivel = null mostra tudo.
   O que está oculto nem chega a ser enviado. Anotações nunca são compartilhadas. */
function instantaneo(f, visivel, resumo = false) {
  // Resumo: só o que aparece na lista do combate (nome, foto, nível e barras).
  if (resumo) {
    return {
      nome: f.nome, foto: f.foto, nivel: f.nivel,
      fotoMachucado: f.fotoMachucado, fotoSanidade: f.fotoSanidade, fotoAmbos: f.fotoAmbos,
      emocao: f.emocao,
      barras: Object.fromEntries(BARRAS.map(([c]) => [c, { atual: f.barras[c].atual, max: f.barras[c].max }])),
    };
  }
  const ve = (chave) => !visivel || visivel[chave] === true;
  const dados = { tipo: f.tipo };
  if (f.tipo === 'criatura' && ve('risco')) dados.risco = f.risco;
  if (ve('nome')) dados.nome = f.nome;
  if (ve('foto')) Object.assign(dados, { foto: f.foto, fotoMachucado: f.fotoMachucado, fotoSanidade: f.fotoSanidade, fotoAmbos: f.fotoAmbos });
  if (!visivel) Object.assign(dados, { mao: f.mao, baralho: f.baralho, recursos: f.recursos }); // só cópias completas (overlay)
  if (ve('nivel')) Object.assign(dados, { nivel: f.nivel, experiencia: f.experiencia });
  if (ve('itens')) dados.ahn = f.ahn;
  dados.barras = Object.fromEntries(BARRAS.filter(([c]) => ve(c))
    .map(([c]) => [c, { atual: f.barras[c].atual, max: f.barras[c].max, ...(c === 'sanidade' ? { numerico: true } : {}) }]));
  if (ve('sanidade')) dados.emocao = f.emocao;
  if (ve('deslocamento')) Object.assign(dados, { deslocamento: f.deslocamento, pontosAcao: f.pontosAcao, pontosAcaoAtual: f.pontosAcaoAtual });
  if (ve('resistencias')) Object.assign(dados, { resistencias: f.resistencias, fraquezas: f.fraquezas, resFisicas: f.resFisicas });
  for (const chave of ['humanitas', 'atributos', 'efeitos', 'pericias', 'habilidades', 'itens', 'panico']) {
    if (ve(chave)) dados[chave] = chave === 'habilidades' ? habilidadesEfetivas(f) : f[chave];
  }
  // Ataques: todos de uma vez ou só os marcados um a um.
  const alguns = visivel ? f.ataques.filter((a) => visivel['ataque_' + a.id] === true) : [];
  if (ve('ataques')) dados.ataques = f.ataques;
  else if (alguns.length) dados.ataques = alguns;
  return dados;
}

function lerPublico(membro) {
  try {
    const dados = JSON.parse(membro.publico);
    return dados && typeof dados === 'object' ? dados : {};
  } catch {
    return {};
  }
}

const meuMembro = (m) => !!acessoCombate && m.uid === acessoCombate.meuUid;
/* Jogador vê a ficha completa só da própria; as de outros jogadores são restritas ao administrador.
   Fichas do administrador (visivel é um objeto) mostram o que ele liberou. */
const podeVerMembro = (m) => !!acessoCombate?.ehAdmin || meuMembro(m) || (!!m.visivel && typeof m.visivel === 'object');
const detalheEnviado = new Map(); // "combate/membro" -> última cópia completa enviada
const fichaLocal = (m) => (meuMembro(m) ? estado.fichas.find((f) => f.id === m.fichaId) : null);

/* Mantém a cópia compartilhada em dia com as fichas deste usuário (e com a visitada, ao salvar). */
function publicarCombates(incluirVisitada = false) {
  if (!acessoCombate) return;
  for (const combate of combates) {
    for (const m of combate.membros) {
      let origem = fichaLocal(m);
      if (!origem && incluirVisitada && visitada?.uid === m.uid && visitada.ficha.id === m.fichaId) origem = visitada.ficha;
      if (!origem) continue;
      const deJogador = m.visivel === null; // ficha de jogador: a lista só leva o resumo
      const publico = JSON.stringify(instantaneo(origem, m.visivel, deJogador));
      if (publico !== m.publico) {
        m.publico = publico;
        acessoCombate.atualizar(combate.id, m.id, { publico });
      }
      if (deJogador) {
        const completo = JSON.stringify(instantaneo(origem, null));
        const chave = `${combate.id}/${m.id}`;
        if (detalheEnviado.get(chave) !== completo) {
          detalheEnviado.set(chave, completo);
          acessoCombate.atualizarDetalhe(combate.id, m.id, m.uid, completo);
        }
      }
    }
  }
}

const origemDe = (uid) => ({ lerImagem: (id) => acessoCombate.lerImagem(uid, id) });

/* O que mostrar de um membro: a própria ficha (completa) ou a cópia compartilhada. */
function dadosMembro(m) {
  const local = fichaLocal(m);
  // O administrador lê a cópia completa dos jogadores; os demais, só o que a lista mostra.
  const bruto = acessoCombate?.ehAdmin && m.detalhe ? m.detalhe : m.publico;
  const dados = local ? instantaneo(local, null) : lerPublico({ publico: bruto });
  return { dados, f: normalizar(dados), nome: ('nome' in dados) ? (texto(dados.nome) || 'Sem nome') : '???' };
}

/* Rola a perícia Iniciativa de um membro, se a ficha dele mostrar as perícias. */
function iniciativaDe(m) {
  const { dados, f, nome } = dadosMembro(m);
  const pericia = dados.pericias && f.pericias.find((p) => p.nome === 'Iniciativa');
  if (!pericia) return null;
  const r = rolarComVantagem(f.vantagem);
  const rolagens = r.dados;
  const maior = r.valor;
  return { nome, rolagens, maior, bonus: totalFixo(pericia), total: maior + totalFixo(pericia) };
}

function rolarIniciativa(combate, m) {
  const r = iniciativaDe(m);
  if (!r) return;
  mostrarRolagem('Iniciativa de ' + r.nome, r.rolagens, r.rolagens.indexOf(r.maior), `${r.maior} ${comSinal(r.bonus)} = ${r.total}`);
  mudarMembro(combate, m, { iniciativa: r.total });
}

const ordemCombate = (combate) => [...combate.membros].sort((a, b) =>
  (b.iniciativa ?? -Infinity) - (a.iniciativa ?? -Infinity) || a.id.localeCompare(b.id));

function mudarCombate(combate, campos) {
  Object.assign(combate, campos);
  acessoCombate.atualizarCombate(combate.id, campos);
  renderCombates(true);
}

/* Fim de rodada: se marcado, todos rolam a iniciativa de novo. */
function rolarTodos(combate) {
  const resumo = [];
  for (const m of combate.membros) {
    const r = iniciativaDe(m);
    if (!r) continue;
    m.iniciativa = r.total;
    acessoCombate.atualizar(combate.id, m.id, { iniciativa: r.total });
    resumo.push(`${r.nome}: ${r.total}`);
  }
  if (resumo.length) mostrarRolagem('Nova iniciativa', [], -1, resumo.join(' · '));
}

/* Cada rodada tem três partes: Preparação da equipe 1, Preparação da equipe 2 e Ação (as duas equipes). */
const NOMES_FASE = { prep1: 'Preparação · Equipe 1', prep2: 'Preparação · Equipe 2', acao: 'Ação' };
const faseDe = (c) => (c.fase in NOMES_FASE ? c.fase : c.fase === 'acao' ? 'acao' : 'prep1'); // "preparacao" é o formato antigo
const equipeDe = (m) => (m.equipe === 2 ? 2 : 1);
const SEGUINTE = { prep1: 'prep2', prep2: 'acao' };
const ANTERIOR = { acao: 'prep2', prep2: 'prep1' };

/* Quem age em cada parte, por iniciativa: a equipe da preparação ou todos na ação. */
function membrosDaFase(combate, fase = faseDe(combate)) {
  const ordem = ordemCombate(combate);
  return fase === 'acao' ? ordem : ordem.filter((m) => equipeDe(m) === (fase === 'prep1' ? 1 : 2));
}
function membroDaVez(combate) {
  const lista = membrosDaFase(combate);
  return { lista, atual: lista[Math.min(combate.turno, lista.length - 1)] };
}

function proximoTurno(combate) {
  if (!combate.membros.length) return;
  let fase = faseDe(combate);
  let rodada = combate.rodada;
  let turno = Math.min(combate.turno, membrosDaFase(combate, fase).length - 1) + 1;
  if (turno >= membrosDaFase(combate, fase).length) {
    turno = 0;
    do { // pula a preparação de uma equipe vazia
      if (fase === 'acao') {
        fase = 'prep1';
        rodada += 1;
        if (combate.autoRolar) rolarTodos(combate);
      } else fase = SEGUINTE[fase];
    } while (!membrosDaFase(combate, fase).length);
  }
  mudarCombate(combate, { turno, rodada, fase });
}

function turnoAnterior(combate) {
  if (!combate.membros.length) return;
  let fase = faseDe(combate);
  let rodada = combate.rodada;
  let turno = Math.min(combate.turno, membrosDaFase(combate, fase).length - 1) - 1;
  if (turno < 0) {
    do {
      if (fase === 'prep1') {
        if (rodada <= 1) return;
        fase = 'acao';
        rodada -= 1;
      } else fase = ANTERIOR[fase];
    } while (!membrosDaFase(combate, fase).length);
    turno = membrosDaFase(combate, fase).length - 1;
  }
  mudarCombate(combate, { turno, rodada, fase });
}

function mudarMembro(combate, m, campos) {
  Object.assign(m, campos);
  acessoCombate.atualizar(combate.id, m.id, campos);
  renderCombates(true);
}

function mudarVisivel(combate, m, visivel) {
  const origem = fichaLocal(m);
  if (!origem) return;
  mudarMembro(combate, m, { visivel, publico: JSON.stringify(instantaneo(origem, visivel)) });
}

const revelando = new Set(); // membros com o quadro "O que os jogadores veem" aberto

/* Equipe do membro (1 ou 2): o administrador troca; os jogadores só veem. */
function seletorEquipe(combate, m, admin) {
  if (!admin) return el('span', { className: 'etiqueta equipe-membro e' + equipeDe(m) }, 'Equipe ' + equipeDe(m));
  const seletor = el('select', { ariaLabel: 'Equipe de ' + dadosMembro(m).nome, className: 'equipe-membro e' + equipeDe(m) },
    el('option', { value: '1' }, 'Equipe 1'), el('option', { value: '2' }, 'Equipe 2'));
  seletor.value = String(equipeDe(m));
  seletor.addEventListener('change', () => mudarMembro(combate, m, { equipe: Number(seletor.value) === 2 ? 2 : 1 }));
  return seletor;
}

function linhaMembro(combate, m, atual) {
  const admin = acessoCombate.ehAdmin;
  const { dados, f, nome } = dadosMembro(m);
  const podeIniciativa = admin || meuMembro(m);

  let iniciativa = el('strong', {}, m.iniciativa ?? '–');
  if (podeIniciativa) {
    iniciativa = el('input', { type: 'number', value: m.iniciativa ?? '', ariaLabel: 'Iniciativa de ' + nome });
    iniciativa.addEventListener('change', () => {
      mudarMembro(combate, m, { iniciativa: iniciativa.value === '' ? null : numero(iniciativa.value) });
    });
  }

  const vitais = BARRAS.map(([chave, rotulo]) => {
    const b = dados.barras?.[chave];
    const [atual, max] = [numero(b?.atual), numero(b?.max)];
    const enchimento = el('div', { className: 'preenchimento' });
    enchimento.style.width = (b ? larguraBarra(chave, atual, max) : 0) + '%';
    enchimento.style.background = `var(--${chave})`;
    return el('div', { className: 'vital' },
      el('span', {}, rotulo, ' ', el('b', {}, b ? textoBarra(chave, atual, max) : '???')),
      el('div', { className: 'trilho' }, enchimento));
  });

  const situacao = dados.barras?.sanidade ? estadoSanidade(dados.barras.sanidade) : '';
  const foto = el('div', { className: 'foto-membro' }, f.foto ? elementoImagem(f.foto, 'foto', origemDe(m.uid)) : null);

  let controles = null;
  if (admin && meuMembro(m)) {
    const visivel = m.visivel || {};
    const campos = camposCombate(fichaLocal(m)?.tipo === 'criatura');
    const todos = (valor) => Object.fromEntries(campos.map(([c]) => [c, valor]));
    const chave = `${combate.id}/${m.id}`;
    controles = el('details', {
      className: 'revelar',
      open: revelando.has(chave),
      ontoggle: (e) => { revelando[e.target.open ? 'add' : 'delete'](chave); },
    },
    el('summary', {}, 'O que os jogadores veem'),
    el('div', { className: 'passos dois' },
      el('button', { type: 'button', onclick: () => mudarVisivel(combate, m, todos(true)) }, 'Mostrar tudo'),
      el('button', { type: 'button', onclick: () => mudarVisivel(combate, m, {}) }, 'Ocultar tudo')),
    el('div', { className: 'opcoes-visiveis' }, ...campos.flatMap(([campo, rotulo]) => {
      const caixa = el('label', {},
        el('input', {
          type: 'checkbox',
          checked: visivel[campo] === true,
          onchange: (e) => mudarVisivel(combate, m, { ...visivel, [campo]: e.target.checked }),
        }), campo === 'ataques' ? 'Todos os ataques' : rotulo);
      if (campo !== 'ataques') return [caixa];
      const proprios = fichaLocal(m)?.ataques || [];
      return [caixa, ...(proprios.length ? [el('div', { className: 'sub-ataques' }, ...proprios.map((a) => el('label', {},
        el('input', {
          type: 'checkbox',
          checked: visivel.ataques === true || visivel['ataque_' + a.id] === true,
          disabled: visivel.ataques === true,
          onchange: (e) => mudarVisivel(combate, m, { ...visivel, ['ataque_' + a.id]: e.target.checked }),
        }), a.nome || 'Ataque sem nome')))] : [])];
    })));
  }

  return el('li', { className: 'membro' + (meuMembro(m) && !admin ? ' meu' : '') + (m === atual ? ' atual' : '') },
    el('label', { className: 'iniciativa' }, el('span', {}, 'Iniciativa'), iniciativa),
    seletorEquipe(combate, m, admin),
    foto,
    el('div', { className: 'membro-info' },
      podeVerMembro(m)
        ? el('button', { type: 'button', className: 'nome-membro', onclick: () => verMembro(m) }, nome)
        : el('span', { className: 'nome-membro' }, nome),
      dados.tipo === 'criatura' ? el('span', { className: 'etiqueta' }, 'Criatura' + ('risco' in dados ? ' · Risco ' + f.risco : '')) : null,
      situacao ? el('span', { className: 'etiqueta ' + situacao }, situacao === 'panico' ? 'Pânico' : 'Moral baixa') : null,
      el('div', { className: 'vitais' }, ...vitais)),
    el('div', { className: 'acoes' },
      podeIniciativa && dados.pericias
        ? el('button', { type: 'button', 'data-som': 'nenhum', onclick: () => rolarIniciativa(combate, m) }, 'Rolar iniciativa')
        : null,
      podeVerMembro(m) ? el('button', { type: 'button', onclick: () => verMembro(m) }, 'Ver Personagem') : null,
      admin && meuMembro(m)
        ? el('button', { type: 'button', onclick: () => mostrarFicha(m.fichaId) }, 'Abrir e editar')
        : null,
      admin ? el('button', {
        type: 'button', className: 'perigo',
        onclick: async () => {
          if (!(await confirmar(`Tirar ${nome} do combate?`, 'Tirar'))) return;
          combate.membros = combate.membros.filter((x) => x !== m);
          acessoCombate.remover(combate.id, m.id, [...new Set(combate.membros.map((x) => x.uid))]);
          renderCombates(true);
        },
      }, 'Tirar') : null),
    controles);
}

/* Administrador: escolhe a conta e a ficha que entram no combate. */
const escolhas = new Map(); // combate -> { uid, fichaId, fichas }

function formParticipante(combate) {
  if (!escolhas.has(combate.id)) escolhas.set(combate.id, { uid: '', fichaId: '', fichas: [] });
  const escolha = escolhas.get(combate.id);
  const outros = [...new Set([...donos.keys(), ...semPerfil])].filter((uid) => uid !== acessoCombate.meuUid);
  const conta = el('select', { ariaLabel: 'Conta' },
    el('option', { value: '' }, 'Escolha a conta…'),
    el('option', { value: acessoCombate.meuUid }, 'Meus Personagens'),
    ...outros.map((uid) => el('option', { value: uid }, nomeDoDono(uid))));
  conta.value = escolha.uid;
  conta.addEventListener('change', async () => {
    Object.assign(escolha, { uid: conta.value, fichaId: '', fichas: [] });
    conta.blur();
    if (!escolha.uid) return renderCombates(true);
    const uid = escolha.uid;
    try {
      const fichas = uid === acessoCombate.meuUid ? estado.fichas : await acessoCombate.listarFichas(uid);
      if (escolha.uid === uid) escolha.fichas = fichas;
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível ler os personagens dessa conta.');
    }
    renderCombates(true);
  });

  const livres = escolha.fichas.filter((f) => !combate.membros.some((m) => m.uid === escolha.uid && m.fichaId === f.id));
  const lista_ = el('select', { ariaLabel: 'Personagem', disabled: !livres.length },
    el('option', { value: '' }, livres.length ? 'Escolha o personagem…' : 'Sem Personagens disponíveis'),
    ...livres.map((f) => el('option', { value: f.id }, f.nome || 'Personagem sem nome')));
  lista_.value = livres.some((f) => f.id === escolha.fichaId) ? escolha.fichaId : '';
  lista_.addEventListener('change', () => { escolha.fichaId = lista_.value; });

  const equipe = el('select', { ariaLabel: 'Equipe' }, el('option', { value: '1' }, 'Equipe 1'), el('option', { value: '2' }, 'Equipe 2'));
  equipe.value = escolha.equipe === 2 ? '2' : '1';
  equipe.addEventListener('change', () => { escolha.equipe = Number(equipe.value) === 2 ? 2 : 1; });

  return el('div', { className: 'linha-form' },
    rotulado('Conta', conta, 'cresce'),
    rotulado('Personagem', lista_, 'cresce'),
    rotulado('Equipe', equipe),
    el('button', {
      type: 'button', className: 'primario',
      onclick: () => {
        const nova = livres.find((f) => f.id === lista_.value);
        if (!nova) return;
        const minha = escolha.uid === acessoCombate.meuUid;
        const visivel = minha ? {} : null; // as do mestre entram ocultas
        const membro = {
          id: `${escolha.uid}_${nova.id}`,
          uid: escolha.uid,
          fichaId: nova.id,
          iniciativa: null,
          equipe: escolha.equipe === 2 ? 2 : 1,
          visivel,
          publico: JSON.stringify(instantaneo(nova, visivel, !minha)),
        };
        combate.membros.push(membro);
        escolha.fichaId = '';
        let completo = null;
        if (!minha) {
          completo = JSON.stringify(instantaneo(nova, null));
          detalheEnviado.set(`${combate.id}/${membro.id}`, completo);
        }
        acessoCombate.adicionar(combate.id, membro, [...new Set(combate.membros.map((x) => x.uid))], completo);
        renderCombates(true);
      },
    }, 'Adicionar ao combate'));
}

function blocoCombate(combate) {
  const admin = acessoCombate.ehAdmin;
  const ordem = ordemCombate(combate);
  const { lista: daFase, atual } = membroDaVez(combate);
  const nomeAtual = atual ? dadosMembro(atual).nome : '';
  const marcador = el('div', { className: 'contador-turno', role: 'status' },
    el('span', {}, 'Rodada ', el('strong', {}, String(combate.rodada))),
    el('span', {}, 'Parte ', el('strong', {}, NOMES_FASE[faseDe(combate)])),
    el('span', {}, 'Turno ', el('strong', {}, atual ? `${daFase.indexOf(atual) + 1}/${daFase.length} · ${nomeAtual}` : '–')),
    ...(admin ? [
      el('button', {
        type: 'button', disabled: !ordem.length || (combate.rodada <= 1 && faseDe(combate) === 'prep1' && combate.turno <= 0),
        className: 'seta-esq', onclick: () => turnoAnterior(combate),
      }, 'Turno anterior'),
      el('button', { type: 'button', className: 'primario seta-dir', disabled: !ordem.length, onclick: () => proximoTurno(combate) }, 'Próximo turno'),
      el('button', {
        type: 'button',
        onclick: async () => { if (await confirmar('Voltar para a rodada 1, Preparação da equipe 1, turno 1?', 'Reiniciar')) mudarCombate(combate, { rodada: 1, turno: 0, fase: 'prep1' }); },
      }, 'Reiniciar'),
      el('label', { className: 'auto-rolar' },
        el('input', { type: 'checkbox', checked: combate.autoRolar, onchange: (e) => mudarCombate(combate, { autoRolar: e.target.checked }) }),
        'Rolar a iniciativa de todos ao fim de cada rodada')] : []));
  return el('article', { className: 'combate' },
    el('div', { className: 'cabecalho' },
      el('h3', {}, combate.nome),
      admin && overlayInfo ? el('button', {
        type: 'button',
        'aria-pressed': overlayInfo.combate === combate.id,
        onclick: () => {
          const novo = overlayInfo.combate === combate.id ? '' : combate.id;
          overlayInfo.combate = novo;
          overlayUltimo = overlayUltimoFotos = '\0';
          acessoCombate.overlay.atualizar(overlayInfo.token, { combate: novo });
          renderCombates(true);
          publicarOverlay();
        },
      }, overlayInfo.combate === combate.id ? '✓ No overlay (tirar)' : 'Mostrar no overlay') : null,
      admin ? el('button', {
        type: 'button', className: 'perigo',
        onclick: async () => {
          if (!(await confirmar(`Apagar o combate "${combate.nome}"?`, 'Apagar'))) return;
          combates = combates.filter((c) => c !== combate);
          acessoCombate.apagar(combate.id, combate.membros.map((m) => m.id));
          renderCombates(true);
        },
      }, 'Apagar combate') : null),
    marcador,
    ordem.length ? el('ol', { className: 'membros' }, ...ordem.map((m) => linhaMembro(combate, m, atual))) : vazio('Ninguém neste combate ainda.'),
    admin ? formParticipante(combate) : null);
}

let combatePendente = false;

/* Não redesenha enquanto alguém digita ou escolhe numa lista, a não ser que "agora" peça. */
function renderCombates(agora = false) {
  agendarOverlay();
  const foco = document.activeElement;
  if (!agora && foco?.closest('#combatesFicha, #combatesMestre') && foco.matches('input[type="number"], input:not([type]), select')) {
    combatePendente = true;
    return;
  }
  combatePendente = false;
  renderOverlayAdmin();
  const ehAdmin = !!acessoCombate?.ehAdmin;
  $('#painelCombates').hidden = !ehAdmin;
  $('#combatesMestre').replaceChildren(...(!ehAdmin ? []
    : combates.length ? combates.map(blocoCombate) : [vazio('Nenhum combate criado.')]));

  const dono = visitada ? visitada.uid : acessoCombate?.meuUid;
  const meus = combates.filter((c) => c.membros.some((m) => m.uid === dono && m.fichaId === ficha?.id));
  $('#combatesFicha').replaceChildren(...(meus.length ? meus.map(blocoCombate)
    : [vazio('Este personagem não está em nenhum combate.')]));
}

document.addEventListener('focusout', () => setTimeout(() => { if (combatePendente) renderCombates(); }, 0));

$('#formCombate').addEventListener('submit', (e) => {
  e.preventDefault();
  const campo = e.target.elements.nomeCombate;
  const nome = campo.value.trim();
  if (!nome || !acessoCombate?.ehAdmin) return;
  acessoCombate.criar(nome);
  campo.value = '';
});

/* ---------- Overlay do OBS ---------- */

/* Tira a marcação do texto ([Efeito], **negrito**, {18:tamanho}...) e limita o tamanho. */
const limparTexto = (t, max) => String(t || '')
  .replace(/\{\d+:([^}]*)\}/g, '$1').replace(/\[([^\]]*)\]/g, '$1').replace(/\*\*|__|\*/g, '').trim().slice(0, max);

/* Nome que o público pode ver: ficha do administrador com o nome oculto vira "???". */
const nomeOverlay = (m) => (m.visivel && typeof m.visivel === 'object' && m.visivel.nome !== true ? '???' : dadosMembro(m).nome);

/* Fotos do overlay: miniaturas pequenas (publicadas à parte, em "fotos") para caber no documento. */
const miniaturas = new Map(); // id da imagem -> data URL reduzido ('' enquanto carrega ou se falhar)
let fotosDoOverlay = {}; // chave do membro -> id da imagem
const chaveMembro = (id) => { let h = 0; for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

function pedirMiniatura(m, id) {
  if (miniaturas.has(id)) return;
  miniaturas.set(id, '');
  (async () => {
    let dados = await obterImagem(id, origemDe(m.uid));
    if (dados && ehVideo(dados)) dados = await quadroDoVideo(dados);
    if (!dados) return;
    miniaturas.set(id, await prepararImagem(dados, { recortar: true, limite: 72 }));
    agendarOverlay();
  })().catch(() => {});
}

/* Foto que combina com a situação (a mesma ordem da ficha). */
function fotoDoMembro(dados, f) {
  const { vida, sanidade } = dados.barras || {};
  const machucado = !!vida && vida.max > 0 && vida.atual < vida.max * 0.5;
  const pouca = !!sanidade && sanidade.atual < LIMITE_POUCA_SANIDADE;
  const estado = machucado && pouca ? 'ambos' : machucado ? 'machucado' : pouca ? 'sanidade' : 'normal';
  return ORDEM_FOTOS[estado].map((c) => f[c]).find(Boolean) || '';
}

/* Resumo do combate escolhido, só com o que o overlay mostra. */
function montarOverlay(combate) {
  const ordem = ordemCombate(combate);
  if (!ordem.length) return null;
  const fase = faseDe(combate);
  const { lista, atual } = membroDaVez(combate);
  const i = atual ? lista.indexOf(atual) : 0;
  const anterior = atual && (combate.rodada > 1 || fase !== 'prep1' || i > 0) ? lista[(i - 1 + lista.length) % lista.length] : null;
  const proximo = atual && lista.length > 1 ? lista[(i + 1) % lista.length] : null;
  fotosDoOverlay = {};
  const emocoes = { 1: [], 2: [] };
  const equipes = { 1: [], 2: [] };
  for (const m of ordem) {
    const { dados, f } = dadosMembro(m);
    const eq = equipeDe(m);
    // Ficha do administrador: só aparece no overlay o que ele liberou para os jogadores.
    const vis = m.visivel && typeof m.visivel === 'object' ? m.visivel : null;
    const pode = (c) => !vis || vis[c] === true;
    const barra = (c) => (pode(c) && dados.barras?.[c] ? { a: numero(dados.barras[c].atual), m: numero(dados.barras[c].max) } : null);
    const r = overlayResultados.get(m.id);
    const emo = pode('sanidade') && dados.emocao ? limitar(Math.trunc(numero(f.emocao.nivel)), 0, 5) : null;
    if (emo !== null) emocoes[eq].push(emo);
    const k = chaveMembro(m.id);
    const idFoto = pode('foto') ? fotoDoMembro(dados, f) : '';
    if (idFoto) { fotosDoOverlay[k] = idFoto; pedirMiniatura(m, idFoto); }
    equipes[eq].push({
      k,
      nome: nomeOverlay(m),
      ini: m.iniciativa,
      tag: m === atual ? 'atual' : m === proximo ? 'proximo' : m === anterior ? 'ultimo' : '',
      vida: barra('vida'), san: barra('sanidade'), emo,
      ...(r && r.rodada === combate.rodada ? { res: { rot: r.rot, val: r.val } } : {}),
    });
  }
  const media = (v) => (v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 10) / 10 : null);
  const saida = {
    combate: combate.nome,
    rodada: combate.rodada,
    fase,
    e1: equipes[1], e2: equipes[2],
    emo1: media(emocoes[1]), emo2: media(emocoes[2]),
  };
  // Mão no turno de qualquer ficha em que ela exista. Ficha do administrador: só o que ele liberou.
  const { dados, f } = atual ? dadosMembro(atual) : { dados: {}, f: null };
  const vis = atual?.visivel && typeof atual.visivel === 'object' ? atual.visivel : null;
  if (atual && dados.mao && (atual.visivel === null || vis)) {
    const maoVisivel = !vis || vis.mao === true;
    const permitido = (a) => !vis || vis.ataques === true || vis['ataque_' + a.id] === true;
    saida.jogador = nomeOverlay(atual);
    const cartas = f.mao.cartas.filter(Boolean);
    const ataquesDa = (n) => [ataqueDaCarta(f, n)].filter((a) => a && permitido(a));
    saida.mao = cartas.map((n) => (maoVisivel
      ? { n, ataques: ataquesDa(n).map((a) => ({ nome: a.nome, tipo: a.tipo, tipoDano: a.tipoDano, alcance: a.alcance, custo: a.custo || 0 })) }
      : { n: '?', ataques: [] }));
    if (maoVisivel) {
      const vistos = new Set();
      saida.amostras = [];
      for (const n of cartas) {
        for (const a of ataquesDa(n)) {
          if (vistos.has(a.id)) continue;
          vistos.add(a.id);
          saida.amostras.push({
            nome: limparTexto(a.nome, 40), tipo: a.tipo, tipoDano: a.tipoDano, alcance: a.alcance, custo: a.custo || 0,
            descricao: String(a.descricao || '').trim().slice(0, 350),
            moedas: a.moedas.slice(0, 5).map((c) => String(c.descricao || '').trim().slice(0, 200)),
          });
        }
      }
      saida.amostras = saida.amostras.slice(0, 8);
      // O documento do overlay tem limite de tamanho: tira amostras do fim até caber.
      while (saida.amostras.length > 1 && JSON.stringify(saida).length > 17000) saida.amostras.pop();
    }
  }
  return saida;
}

function fotosOverlay() {
  const f = {};
  for (const [k, id] of Object.entries(fotosDoOverlay)) if (miniaturas.get(id)) f[k] = miniaturas.get(id);
  return JSON.stringify(f);
}

function publicarOverlay() {
  if (!acessoCombate?.overlay || !overlayInfo) return;
  const combate = combates.find((c) => c.id === overlayInfo.combate);
  const texto_ = combate ? JSON.stringify(montarOverlay(combate)) : '';
  const dados = texto_ === 'null' ? '' : texto_;
  const fotos = combate ? fotosOverlay() : '{}';
  if (dados === overlayUltimo && fotos === overlayUltimoFotos) return;
  const campos = {};
  if (dados !== overlayUltimo) campos.dados = dados;
  if (fotos !== overlayUltimoFotos) campos.fotos = fotos;
  overlayUltimo = dados;
  overlayUltimoFotos = fotos;
  acessoCombate.overlay.atualizar(overlayInfo.token, campos);
}

function agendarOverlay() {
  clearTimeout(overlayTimer);
  if (acessoCombate?.overlay && overlayInfo) overlayTimer = setTimeout(publicarOverlay, 500);
}

function renderOverlayAdmin() {
  const caixa = $('#overlayObs');
  if (!acessoCombate?.overlay) {
    caixa.replaceChildren();
    return;
  }
  if (!overlayInfo) {
    caixa.replaceChildren(
      el('h3', {}, 'Overlay'),
      el('p', { className: 'dica' }, 'Cria um link secreto, único, para usar como Fonte de Navegador no OBS. Ele mostra o combate e, quando você convoca jogadores para um minigame, o placar do minigame.'),
      el('button', { type: 'button', className: 'primario', onclick: () => acessoCombate.overlay.criar() }, 'Criar link do overlay'));
    return;
  }
  const endereco = new URL('overlay.html', location.href);
  endereco.search = '?k=' + overlayInfo.token;
  endereco.hash = '';
  const campo = el('input', { type: 'text', readOnly: true, value: endereco.href, ariaLabel: 'Link do overlay' });
  campo.addEventListener('focus', () => campo.select());
  const ativo = combates.find((c) => c.id === overlayInfo.combate);
  caixa.replaceChildren(
    el('h3', {}, 'Overlay'),
    el('div', { className: 'linha-form' },
      rotulado('Link (Fonte de Navegador, 1920x1080)', campo, 'cresce'),
      el('button', {
        type: 'button',
        onclick: async () => {
          try { await navigator.clipboard.writeText(endereco.href); App.status('Link copiado.'); } catch { campo.select(); }
        },
      }, 'Copiar'),
      el('button', {
        type: 'button', className: 'perigo',
        onclick: async () => {
          if (await confirmar('Gerar um novo link? O link atual deixa de funcionar.', 'Gerar novo link')) {
            await acessoCombate.overlay.apagar(overlayInfo.token);
            acessoCombate.overlay.criar();
          }
        },
      }, 'Gerar novo link')),
    el('p', { className: 'dica' }, ativo
      ? `Combate no overlay: ${ativo.nome}. Durante um minigame convocado, o placar dele toma o lugar do combate. O overlay atualiza enquanto esta página estiver aberta.`
      : 'Nenhum combate no overlay. Use "Mostrar no overlay" no combate desejado. Minigames convocados aparecem aqui automaticamente.'));
}

/* Janela só de leitura, no mesmo estilo da ficha, com o que está visível de um membro. */
function verMembro(m) {
  if (!podeVerMembro(m)) return;
  const { dados, f, nome } = dadosMembro(m);
  const origem = origemDe(m.uid);
  const textoRico = (t) => (t ? el('p', {}, ...formatar(t)) : null);
  const secoes = []; // [chave, rótulo, nós]

  // Resumo
  const situacao = dados.barras?.sanidade ? estadoSanidade(dados.barras.sanidade) : '';
  const cabecalho = el('header', { className: 'ficha-cab' },
    f.foto ? molduraFoto(f.foto, undefined, origem) : el('div', { className: 'retrato' }),
    el('div', {},
      el('h2', {}, nome),
      el('div', {},
        dados.tipo === 'criatura' ? el('span', { className: 'etiqueta' }, 'Criatura') : null,
        'risco' in dados ? el('span', { className: 'etiqueta' }, 'Risco ', seloRisco(f.risco) || 'Nenhum') : null,
        'nivel' in dados ? el('span', { className: 'etiqueta' }, 'Nível ' + f.nivel) : null,
        'nivel' in dados ? el('span', { className: 'etiqueta' }, 'Experiência ' + f.experiencia) : null,
        dados.itens && dados.ahn !== undefined && f.tipo !== 'criatura' ? el('span', { className: 'etiqueta' }, 'Ahn ' + f.ahn) : null,
        situacao ? el('span', { className: 'etiqueta ' + situacao }, situacao === 'panico' ? 'Pânico' : 'Moral baixa') : null)));

  const barras = BARRAS.map(([chave, rotulo]) => {
    const b = dados.barras?.[chave];
    const [atual, max] = [numero(b?.atual), numero(b?.max)];
    const enchimento = el('div', { className: 'preenchimento' });
    enchimento.style.width = (b ? larguraBarra(chave, atual, max) : 0) + '%';
    enchimento.style.background = `var(--${chave})`;
    return el('div', { className: 'barra' },
      el('div', { className: 'barra-topo' }, el('strong', {}, rotulo),
        el('span', { className: 'valor-barra' }, b ? (chave === 'sanidade' ? textoBarra(chave, atual, max) : `${atual} / ${max}`) : '???'),
        b && chave !== 'sanidade' ? el('span', { className: 'porcentagem' }, (max ? Math.round((atual / max) * 100) : 0) + '%') : null),
      el('div', { className: 'trilho' }, enchimento));
  });
  const resumo = [cabecalho, ...barras];
  const quadros = (pares) => pares.map(([r, v]) => el('div', { className: 'quadro' }, el('strong', {}, String(v)), el('span', {}, r)));
  if (dados.humanitas) {
    const nivel = nivelPerigo(f.humanitas);
    const enchimento = el('div', { className: 'preenchimento' });
    enchimento.style.width = (f.humanitas.max ? Math.min(100, (f.humanitas.atual / (3 * f.humanitas.max)) * 100) : 0) + '%';
    enchimento.style.background = CORES_PERIGO[nivel];
    const bloco = el('div', { className: 'humanitas' },
      el('div', { className: 'fracao' }, el('strong', {}, String(f.humanitas.atual)), el('span', {}, '/'), el('strong', {}, String(f.humanitas.max))),
      el('div', { className: 'trilho' }, enchimento),
      el('div', { className: 'perigo-texto' }, PERIGOS[nivel]));
    bloco.style.setProperty('--cor', CORES_PERIGO[nivel]);
    resumo.push(el('h3', {}, 'Humanitas'), bloco);
  }
  if (dados.atributos) {
    const caixas = quadros(ATRIBUTOS.map((a) => [a, f.atributos[a]]));
    resumo.push(el('h3', {}, 'Atributos'), el('div', { className: 'atributos' }, ...caixas));
  }
  if ('deslocamento' in dados) resumo.push(el('h3', {}, 'Deslocamento'), el('div', { className: 'grade-defesa' }, ...quadros([['Deslocamento', f.deslocamento], ['Pontos de Ação', f.pontosAcaoAtual != null ? `${f.pontosAcaoAtual} / ${f.pontosAcao}` : f.pontosAcao]])));
  if (dados.resistencias !== undefined) {
    const livre = (t) => (t ? el('p', {}, ...formatar(t)) : el('span', { className: 'dica' }, 'nada'));
    resumo.push(el('h3', {}, 'Resistências'), ...(f.resFisicas ? [el('p', {}, Object.entries(RES_FISICAS).map(([k, [n]]) => `${n}: ×${textoRes(valorRes(f.resFisicas[k]))}`).join(' · '))] : []), livre(f.resistencias), el('h3', {}, 'Fraquezas'), livre(f.fraquezas));
  }
  if (dados.panico) {
    resumo.push(el('h3', {}, 'Tipo de Pânico'), el('strong', { className: 'nome-panico' }, f.panico.nome || 'Sem nome'),
      el('div', { className: 'bloco-panico' + (situacao === 'moral' ? ' ativo moral' : '') }, el('h3', {}, 'Moral baixa (< 0)'), el('p', {}, ...formatar(f.panico.moral || 'Sem descrição.'))),
      el('div', { className: 'bloco-panico' + (situacao === 'panico' ? ' ativo panico' : '') }, el('h3', {}, `Pânico (${SANIDADE_MIN})`), el('p', {}, ...formatar(f.panico.panico || 'Sem descrição.'))));
  }
  secoes.push(['resumo', 'Resumo', resumo]);

  const cartoes = (lista_, montar, vazioMsg) => (lista_.length ? [el('div', { className: 'cartoes' }, ...lista_.map(montar))] : [vazio(vazioMsg)]);
  if (dados.efeitos) {
    secoes.push(['efeitos', 'Efeitos', cartoes(f.efeitos, (e) => {
      const def = efeitos.get(chaveEfeito(e.nome));
      const numeros = [['contador', 'Contador'], ['potencia', 'Potência']]
        .filter(([c]) => maximoEfeito(def, c)).map(([c, r]) => `${r} ${e[c]}`).join(' · ');
      return el('article', { className: 'cartao ativo-efeito' },
        el('div', { className: 'titulo' }, def ? marcaEfeito(def) : el('strong', {}, e.nome),
          numeros ? el('span', { className: 'etiqueta' }, numeros) : null),
        def?.descricao.trim() ? el('p', {}, ...formatar(def.descricao.trim())) : null);
    }, 'Nenhum efeito.')]);
  }
  if (dados.pericias) {
    secoes.push(['pericias', 'Perícias', f.pericias.map((p) => el('div', { className: 'pericia-leitura' },
      el('strong', {}, p.nome), el('span', {}, [atributoDaPericia(p) ? ABREV_ATRIBUTO[atributoDaPericia(p)] : '', `treino ${p.treino}`].filter(Boolean).join(' · ')),
      el('b', {}, (totalFixo(p) < 0 ? '' : '+') + totalFixo(p))))]);
  }
  if (dados.ataques) {
    secoes.push(['ataques', 'Ataques', cartoes(f.ataques, (a) => cartao('ataques', a, {
      leitura: true,
      etiqueta: subtituloGolpe(a),
      icone: iconeAtaque(a),
      corpo: a.descricao,
      rodape: el('div', {}, listaMoedas(a.moedas), a.variantes.length ? el('div', { className: 'variantes' }, ...a.variantes.map((v) => el('div', { className: 'variante' },
        el('div', { className: 'titulo' }, iconeAtaque(v), el('div', { className: 'nome-cartao' }, el('strong', {}, v.nome), subtituloGolpe(v) ? el('span', { className: 'etiqueta' }, subtituloGolpe(v)) : null)),
        v.descricao ? el('p', {}, ...formatar(v.descricao)) : null, listaMoedas(v.moedas)))) : null),
    }), 'Nenhum ataque visível.')]);
  }
  if (dados.habilidades) secoes.push(['habilidades', 'Habilidades', cartoes(f.habilidades, (h) => cartao('habilidades', h, { leitura: true, corpo: h.descricao }), 'Nenhuma habilidade.')]);
  if (dados.itens && f.tipo !== 'criatura') {
    secoes.push(['itens', 'Inventário', cartoes(f.itens, (i) => cartao('itens', i, {
      leitura: true, etiqueta: `${etiquetaItem(i)} · Peso ${i.peso}`, corpo: i.descricao, icone: molduraItem(i, undefined, origem),
    }), 'Inventário vazio.')]);
  }

  const paineis = secoes.map(([chave, , nos]) => el('div', { className: 'secao-ficha', 'data-sec': chave }, ...nos));
  const abas = secoes.map(([chave, rotulo]) => el('button', {
    type: 'button', 'data-sec': chave, 'data-som': 'abrir',
    onclick: () => mostrar(chave),
  }, rotulo));
  const mostrar = (escolhida) => {
    paineis.forEach((x) => { x.hidden = x.dataset.sec !== escolhida; });
    abas.forEach((b) => b.setAttribute('aria-selected', b.dataset.sec === escolhida));
  };
  mostrar('resumo');

  $('#membroNome').textContent = 'Personagem em combate';
  $('#membroDados').replaceChildren(el('nav', { className: 'abas' }, ...abas), ...paineis);
  $('#membro').showModal();
  $('#membro').scrollTop = 0;
}

$('#fecharMembro').addEventListener('click', () => $('#membro').close());

/* ---------- Ligação com a nuvem (usada por nuvem.js) ---------- */

const gravarPendente = () => { if (temporizador) gravar(); };

/* Tela de carregamento: fica visível por pelo menos um instante. */
const DICAS = [
  'A foto do personagem muda sozinha: Machucado (Vida abaixo de 50%), Pouca Sanidade (abaixo de −25) ou os dois. Clique nela para enviar cada uma.',
  'A Sanidade vai de −45 a 45. Quanto maior, mais chances de a moeda girar cara.',
  'A barra de Emoção tem 4 partes. Com a 4ª cheia, mais um ponto sobe o Nível de Emoção e zera a barra.',
  'Na aba Ataques, o baralho tem 9 cartas: escolha o ataque de cada posição e sorteie a mão.',
  'Pontos de Ação mostram "atuais / máximos". Os atuais mudam livremente; o máximo só em Editar.',
  'Resistências físicas aceitam vírgula: 1 é normal, 2 ou mais é fatal, 0,5 ou menos é ineficaz.',
  'Perícias: Vantagem positiva rola mais d20 e fica o maior; negativa fica o pior.',
  'Use Exportar no menu para guardar uma cópia do seu personagem.',
];
let inicioCarregamento = 0;
let esperaCarregamento;
let limiteCarregamento;

function carregando(ativo) {
  const tela = $('#carregando');
  clearTimeout(esperaCarregamento);
  if (ativo) {
    if (tela.hidden || !inicioCarregamento) {
      inicioCarregamento = Date.now();
      $('#dica').textContent = DICAS[Math.floor(Math.random() * DICAS.length)];
    }
    tela.hidden = false;
    clearTimeout(limiteCarregamento);
    limiteCarregamento = setTimeout(() => { tela.hidden = true; }, 15000); // nunca prende o site
  } else {
    esperaCarregamento = setTimeout(() => { tela.hidden = true; },
      Math.max(0, 1500 - (Date.now() - inicioCarregamento)));
  }
}
carregando(true);

window.App = {
  carregando,
  normalizar,
  status(mensagem) { $('#status').textContent = mensagem; },

  /* Fichas guardadas no navegador que têm algum conteúdo. */
  fichasLocais() {
    gravarPendente();
    const emBranco = (f) => JSON.stringify({ ...f, id: '' }) === JSON.stringify({ ...normalizar(), id: '' });
    return carregar().fichas.filter((f) => !emBranco(f));
  },

  entrarNuvem(adaptador, fichas, acessoAdmin = null) {
    gravarPendente();
    $('#modal').close();
    visitada = null;
    gestor = acessoAdmin;
    nuvem = adaptador;
    estado = { fichas, atual: fichas[0].id };
    abrirFicha(estado.atual);
    mostrarLista();
  },

  sairNuvem() {
    $('#menu').close();
    if (nuvem) gravarPendente();
    // Dados de outros jogadores não podem sobrar para a próxima conta.
    gestor = null;
    visitada = null;
    contaAberta = null;
    window.App.sairCena?.();
    window.App.sairIndice?.();
    window.App.sairMinigames?.();
    window.App.sairQte?.();
    semPerfil = [];
    alheias.clear();
    donos = new Map();
    $('#avisoAlheias').textContent = '';
    renderAlheias();
    acessoCombate = null;
    overlayInfo = null;
    clearTimeout(overlayTimer);
    combates = [];
    escolhas.clear();
    $('#membro').close();
    $('#membroDados').replaceChildren();
    this.avisoCombates('');
    renderCombates(true);
    if (!nuvem) return;
    $('#modal').close();
    nuvem = null;
    imagens.clear();
    estado = carregar();
    abrirFicha(estado.atual);
  },

  /* Fichas da conta aberta pelo administrador. */
  aplicarAlheias(alteradas, removidas) {
    contaCarregando = false;
    for (const { uid, id } of removidas) {
      const chave = `${uid}/${id}`;
      if (visitada && alheias.get(chave) === visitada) {
        clearTimeout(temporizador); // não recria a ficha que o jogador apagou
        temporizador = null;
        visitada = null;
        $('#modal').close();
        abrirFicha(estado.atual);
        mostrarLista();
        avisar('O jogador excluiu o personagem que estava aberto.');
      }
      alheias.delete(chave);
    }
    for (const { uid, ficha: nova, adaptador } of alteradas) {
      const chave = `${uid}/${nova.id}`;
      const entrada = alheias.get(chave);
      if (!entrada) {
        alheias.set(chave, { uid, ficha: nova, adaptador });
        continue;
      }
      entrada.ficha = nova;
      if (entrada === visitada) {
        $('#modal').close();
        const rolagemAberta = !$('#rolagem').hidden;
        ficha = nova;
        exibirFicha();
        $('#rolagem').hidden = !rolagemAberta;
      }
    }
    renderAlheias();
    if (typeof publicarInicio === 'function') publicarInicio();
  },

  definirDonos(novos) {
    donos = novos;
    renderAlheias();
    renderCombates();
    window.App.contasMudaram?.();
  },

  /* Contas conhecidas pelo administrador (para forçar minigames). */
  contas() {
    return [...new Set([...donos.keys(), ...semPerfil])]
      .map((uid) => ({ uid, nome: nomeDoDono(uid), email: donos.get(uid)?.email || '' }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  },

  definirOverlay(info) {
    // Só republica se o link ou o combate escolhido mudaram; o eco da própria gravação não conta.
    const mudou = !info || !overlayInfo || info.token !== overlayInfo.token || info.combate !== overlayInfo.combate;
    overlayInfo = info;
    if (mudou) { overlayUltimo = overlayUltimoFotos = '\0'; App.definirOverlayMusica?.(); }
    renderCombates(true);
    publicarOverlay();
  },

  entrarCombates(acesso) {
    acessoCombate = acesso;
    botoesCriatura();
    renderCombates();
  },

  definirCombates(novos) {
    combates = novos;
    // Estalo ao mudar de parte (ou de rodada) em qualquer combate; a primeira leitura só registra.
    let mudouFase = false;
    for (const c of novos) {
      const marca = c.rodada + '|' + faseDe(c);
      if (fasesVistas.has(c.id) && fasesVistas.get(c.id) !== marca) mudouFase = true;
      fasesVistas.set(c.id, marca);
    }
    if (mudouFase) tocar('Snap', 0.7);
    if (acessoCombate?.ehAdmin) {
      for (const c of novos) {
        for (const m of c.membros) {
          const chave = c.id + '/' + m.id;
          const bruta = typeof m.rolagem === 'string' ? m.rolagem : '';
          let e = null;
          try { e = bruta ? JSON.parse(bruta) : null; } catch { /* ignora */ }
          const novo = !!bruta && rolagensVistas.has(chave) && rolagensVistas.get(chave) !== bruta;
          rolagensVistas.set(chave, bruta);
          if (novo && e && typeof e === 'object' && c.id === overlayInfo?.combate) {
            overlayEvento = e;
            if (e.res && typeof e.res === 'object') {
              overlayResultados.set(m.id, { rot: String(e.res.rot ?? '').slice(0, 30), val: String(e.res.val ?? '').slice(0, 12), rodada: c.rodada });
            }
            agendarOverlay();
          }
        }
      }
    }
    publicarCombates();
    renderCombates();
  },

  avisoCombates(mensagem) { $('#avisoCombates').textContent = $('#avisoCombatesMestre').textContent = mensagem; },

  contasSemPerfil(uids) {
    semPerfil = uids;
    renderAlheias();
    renderCombates();
    window.App.contasMudaram?.();
  },

  avisoAlheias(mensagem) { $('#avisoAlheias').textContent = mensagem; },

  /* Alterações feitas em outro aparelho. */
  aplicarRemoto(alteradas, removidas) {
    if (visitada) {
      // Atualiza as próprias fichas sem tirar o administrador da ficha visitada.
      estado.fichas = estado.fichas.filter((f) => !removidas.includes(f.id));
      for (const nova of alteradas) {
        const i = estado.fichas.findIndex((f) => f.id === nova.id);
        if (i < 0) estado.fichas.push(nova);
        else estado.fichas[i] = nova;
      }
      if (!estado.fichas.length) estado.fichas.push(normalizar());
      if (!estado.fichas.some((f) => f.id === estado.atual)) estado.atual = estado.fichas[0].id;
      renderLista();
      publicarCombates();
      renderCombates();
      return;
    }
    const perdeuAtual = removidas.includes(ficha.id);
    let reabrir = perdeuAtual;
    estado.fichas = estado.fichas.filter((f) => !removidas.includes(f.id));
    for (const nova of alteradas) {
      const i = estado.fichas.findIndex((f) => f.id === nova.id);
      if (i < 0) estado.fichas.push(nova);
      else estado.fichas[i] = nova;
      if (nova.id === ficha.id) reabrir = true;
    }
    if (!estado.fichas.length) estado.fichas.push(normalizar());
    if (reabrir) {
      $('#modal').close();
      const rolagemAberta = !$('#rolagem').hidden;
      abrirFicha(ficha.id);
      $('#rolagem').hidden = !rolagemAberta;
    } else {
      renderLista();
    }
    if (perdeuAtual && !naLista()) mostrarLista();
    publicarCombates();
    renderCombates();
  },
};

// Avisos de rotina somem sozinhos; erros continuam na tela.
let esconderStatus;
new MutationObserver(() => {
  const aviso = $('#status');
  clearTimeout(esconderStatus);
  aviso.hidden = false;
  if (/^(Salvo|Conectado)/.test(aviso.textContent)) esconderStatus = setTimeout(() => { aviso.hidden = true; }, 3000);
}).observe($('#status'), { childList: true });

estado = carregar();
mostrarAba('pericias');
abrirFicha(estado.atual);
mostrarLista();
carregarEfeitos();
