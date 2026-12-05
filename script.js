'use strict';

const CHAVE = 'fichas-rpg-v1';
const ATRIBUTOS = ['Agilidade', 'Intelecto', 'Vigor', 'Presença', 'Força'];
const BARRAS = [['vida', 'Vida'], ['sanidade', 'Sanidade'], ['energia', 'Energia']];
const CLASSES_EGO = ['Base', 'Zayin', 'Teth', 'He', 'Waw', 'Aleph'];
const CLASSES_PRESENTE = ['Zayin', 'Teth', 'He', 'Waw', 'Aleph', 'Especial'];
const CATEGORIAS = ['0', '1', '2', '3', '4'];
const PERICIAS_FIXAS = ['Iniciativa', 'Reflexos', 'Fortitude', 'Ocultismo', 'Arma', 'Vontade'];
const BANNERS = {
  limbus: 'Limbus Company', wrath: 'Raiva', lust: 'Luxúria', sloth: 'Preguiça', gluttony: 'Gula',
  gloom: 'Lamento', pride: 'Orgulho', envy: 'Inveja', checkup: 'LCB Check-up', sisyphe: 'Grand Magasin Sisyphe',
  dreams: 'La Manchaland: Sonhos', nightmares: 'La Manchaland: Pesadelos', mnestic: 'Experiência Mnéstica',
  pilgrimage: 'Peregrinação da Compaixão', nightsky: 'Céu Noturno Projetado',
};
const MOEDAS_MAXIMAS = 10;
// [máximo no nível 1, ganho por nível seguinte]
const FORMULAS = {
  vida: [(a) => 16 + a.Vigor, (a) => 3 + a.Vigor],
  sanidade: [() => 16, () => 4],
  energia: [(a) => 3 + a.Presença, (a) => 3 + a.Presença],
};
// Nome exibido -> nome usado nos arquivos da pasta icones/
const AFINIDADES = {
  Inveja: 'Envy', Lamento: 'Gloom', Gula: 'Gluttony', Luxúria: 'Lust',
  Orgulho: 'Pride', Preguiça: 'Sloth', Raiva: 'Wrath',
};
const TIPOS = {
  Cortante: 'Slash', Contundente: 'Blunt', Perfurante: 'Pierce',
  'Contra-Ataque': 'Counter', Guarda: 'Guard', Esquiva: 'Evade',
};
const HABILIDADES_MAO = ['1', '2', '3'];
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

/* ---------- Dados ---------- */

const idImagem = (v) => (/^[a-z0-9-]{1,40}$/.test(texto(v)) ? v : '');
const imagemValida = (v) =>
  /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(texto(v)) && v.length < 400000;

/* Cada imagem fica em um documento próprio na nuvem; a ficha guarda só o identificador. */
const imagens = new Map(); // id -> data URL

async function obterImagem(id) {
  if (!id) return '';
  if (!imagens.has(id)) {
    const dados = await nuvem?.lerImagem(id).catch(() => '');
    if (!imagemValida(dados)) return '';
    imagens.set(id, dados);
  }
  return imagens.get(id);
}

function guardarImagem(dados) {
  const id = novoId();
  imagens.set(id, dados);
  nuvem?.enviarImagem(id, dados);
  return id;
}

/* Apaga as imagens que nenhuma ficha usa mais. */
const idsImagens = (f) => [f.foto, ...[...f.itens, ...f.egos].map((x) => x.imagem)].filter(Boolean);

function liberarImagens(ids) {
  const emUso = new Set(estado.fichas.flatMap(idsImagens));
  ids.filter((id) => id && !emUso.has(id)).forEach((id) => {
    imagens.delete(id);
    nuvem?.excluirImagem(id);
  });
}

function elementoImagem(id, classe) {
  const img = el('img', { className: classe, alt: '' });
  img.hidden = true;
  obterImagem(id).then((dados) => { if (dados) { img.src = dados; img.hidden = false; } });
  return img;
}

/* Recorta o centro em quadrado (sem distorcer) e reduz para no máximo 480x480. */
async function prepararImagem(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const original = new Image();
    original.src = url;
    await original.decode();
    const lado = Math.min(original.naturalWidth, original.naturalHeight);
    const tela = el('canvas', { width: Math.min(480, lado), height: Math.min(480, lado) });
    const ctx = tela.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(original, (original.naturalWidth - lado) / 2, (original.naturalHeight - lado) / 2,
      lado, lado, 0, 0, tela.width, tela.height);
    for (const qualidade of [0.85, 0.7, 0.5]) {
      let dados = tela.toDataURL('image/webp', qualidade);
      // Navegadores sem WebP devolvem PNG, que é bem maior: usa JPEG.
      if (!dados.startsWith('data:image/webp')) dados = tela.toDataURL('image/jpeg', qualidade);
      if (imagemValida(dados)) return dados;
    }
    throw new Error('imagem grande demais');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function molduraEgo({ afinidade, imagem }, dados) {
  const foto = dados === undefined ? elementoImagem(imagem, 'foto') : el('img', { className: 'foto', alt: '' });
  if (dados) foto.src = dados;
  else if (dados === '') foto.hidden = true;
  return el('div', { className: 'moldura-ego' + (afinidade ? '' : ' sem-afinidade') }, foto,
    afinidade ? el('img', { className: 'borda', src: `ui/E.G.O_Border_${AFINIDADES[afinidade]}.webp`, alt: afinidade }) : null);
}

function molduraItem({ imagem }, dados) {
  const foto = dados === undefined ? elementoImagem(imagem, 'foto') : el('img', { className: 'foto', alt: '' });
  if (dados) foto.src = dados;
  else if (dados === '') foto.hidden = true;
  return el('div', { className: 'moldura-item' }, el('img', { className: 'borda', src: 'ui/Item_Frame.webp', alt: '' }), foto);
}

/* Garante as perícias fixas no topo, aproveitando as que já existirem com o mesmo nome. */
function comFixas(pericias) {
  const restantes = [...pericias];
  const fixas = PERICIAS_FIXAS.map((nome) => {
    const mesmoNome = (p) => texto(p.nome).trim().toLowerCase() === nome.toLowerCase();
    let i = restantes.findIndex((p) => p.fixa === true && mesmoNome(p));
    if (i < 0) i = restantes.findIndex(mesmoNome);
    const atual = i < 0 ? { id: 'fixa-' + nome.toLowerCase() } : restantes.splice(i, 1)[0];
    return { ...atual, nome, fixa: true };
  });
  return [...fixas, ...restantes.map((p) => ({ ...p, fixa: false }))];
}

function maximoPadrao(f, chave) {
  const [base, porNivel] = FORMULAS[chave];
  return Math.max(0, Math.round(base(f.atributos) + (f.nivel - 1) * porNivel(f.atributos)));
}

/* Atualiza os máximos automáticos. Quem estava com a barra cheia continua cheio. */
function recalcular(f) {
  for (const [chave] of BARRAS) {
    const b = f.barras[chave];
    if (b.manual) continue;
    const novo = maximoPadrao(f, chave);
    b.atual = b.atual >= b.max ? novo : Math.min(b.atual, novo);
    b.max = novo;
  }
}

const normalizarMoedas = (v) => lista(v).slice(0, MOEDAS_MAXIMAS)
  .map((m) => ({ id: texto(m.id) || novoId(), descricao: texto(m.descricao) }));
const contagemPecados = (v) => Object.fromEntries(
  Object.keys(AFINIDADES).map((a) => [a, Math.max(0, Math.trunc(numero(v?.[a])))]));

/* Campos comuns a um ataque e às suas variantes. */
function golpe(a) {
  return {
    id: texto(a.id) || novoId(),
    nome: texto(a.nome),
    descricao: texto(a.descricao),
    dano: texto(a.dano),
    afinidade: Object.hasOwn(AFINIDADES, a.afinidade) ? a.afinidade : '',
    poder: PODERES.includes(String(a.poder)) ? String(a.poder) : '',
    tipo: Object.hasOwn(TIPOS, a.tipo) ? a.tipo : '',
    moedas: normalizarMoedas(a.moedas),
  };
}

function normalizarMao(mao) {
  const tamanho = limitar(Math.trunc(numero(mao?.tamanho, 3)), 0, MAO_MAXIMA);
  const cartas = Array.from({ length: tamanho }, (_, i) => {
    const carta = String(mao?.cartas?.[i]);
    return HABILIDADES_MAO.includes(carta) ? carta : '';
  });
  return { tamanho, cartas };
}

/* Completa e valida uma ficha (também usada ao importar arquivos). */
function normalizar(f = {}) {
  const comId = (item) => ({ id: texto(item.id) || novoId(), nome: texto(item.nome) });
  const descritivo = (item) => ({ ...comId(item), descricao: texto(item.descricao) });
  const atributos = {};
  ATRIBUTOS.forEach((a) => { atributos[a] = numero(f.atributos?.[a], 1); });
  const nivel = limitar(Math.trunc(numero(f.nivel, 1)), 1, 999);
  const barras = {};
  BARRAS.forEach(([chave]) => {
    const salva = f.barras?.[chave];
    // Fichas antigas tinham 20 como padrão; outro valor foi escolhido pelo jogador.
    const manual = typeof salva?.manual === 'boolean' ? salva.manual
      : salva?.max !== undefined && Number(salva.max) !== 20;
    const max = manual ? Math.max(0, numero(salva.max, 20)) : maximoPadrao({ atributos, nivel }, chave);
    barras[chave] = { max, atual: limitar(numero(salva?.atual, max), 0, max), manual };
  });
  const humanitasMax = Math.max(0, numero(f.humanitas?.max, 10));
  const limites = {};
  CATEGORIAS.slice(1).forEach((c) => { limites[c] = Math.max(0, numero(f.limites?.[c], 5 - Number(c))); });
  const par = (item) => ({ ...comId(item), valor: numero(item.valor) });

  return {
    id: texto(f.id) || novoId(),
    nome: texto(f.nome),
    jogador: texto(f.jogador),
    atributos,
    barras,
    nivel,
    humanitas: { max: humanitasMax, atual: limitar(numero(f.humanitas?.atual), 0, humanitasMax) },
    foto: idImagem(f.foto),
    banner: Object.hasOwn(BANNERS, f.banner) ? f.banner : 'limbus',
    defesa: numero(f.defesa, 10),
    esquiva: numero(f.esquiva),
    bloqueio: numero(f.bloqueio),
    resistencias: lista(f.resistencias).map(par),
    fraquezas: lista(f.fraquezas).map(par),
    pericias: comFixas(lista(f.pericias)).map((p) => ({
      ...comId(p),
      treino: limitar(Math.trunc(numero(p.treino)), 0, 3),
      bonus: numero(p.bonus),
      dados: limitar(Math.trunc(numero(p.dados, 1)), 1, 20),
      fixa: p.fixa === true,
    })),
    pesoMax: Math.max(0, numero(f.pesoMax, 10)),
    limites,
    itens: lista(f.itens).map((i) => ({
      ...descritivo(i),
      categoria: CATEGORIAS.includes(String(i.categoria)) ? String(i.categoria) : '0',
      peso: Math.max(0, numero(i.peso, 1)),
      imagem: idImagem(i.imagem),
    })),
    egos: lista(f.egos).map((e) => ({
      ...comId(e),
      classe: CLASSES_EGO.includes(e.classe) ? e.classe : 'Base',
      normal: texto(e.normal),
      corrosao: texto(e.corrosao),
      afinidade: Object.hasOwn(AFINIDADES, e.afinidade) ? e.afinidade : '',
      imagem: idImagem(e.imagem),
      custos: contagemPecados(e.custos),
      moedas: normalizarMoedas(e.moedas),
      moedasCorrosao: normalizarMoedas(e.moedasCorrosao),
      emCorrosao: e.classe !== 'Base' && CLASSES_EGO.includes(e.classe) && e.emCorrosao === true,
    })),
    presentes: lista(f.presentes).map((p) => ({
      ...descritivo(p),
      classe: CLASSES_PRESENTE.includes(p.classe) ? p.classe : 'Especial',
    })),
    habilidades: lista(f.habilidades).map(descritivo),
    ataques: lista(f.ataques).map((a) => ({
      ...golpe(a),
      habilidade: HABILIDADES_MAO.includes(String(a.habilidade)) ? String(a.habilidade) : '',
      variantes: lista(a.variantes).map(golpe),
    })),
    notas: Object.fromEntries(NOTAS.map((n) => [n, texto(f.notas?.[n]).slice(0, 60000)])),
    recursos: contagemPecados(f.recursos),
    mao: normalizarMao(f.mao),
  };
}

let estado;
let ficha;
let temporizador = null;
let nuvem = null; // preenchido por nuvem.js quando há login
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

function barra(chave, rotulo, emEdicao) {
  const b = ficha.barras[chave];
  const preenchimento = el('div', { className: 'preenchimento' });
  preenchimento.style.background = `var(--${chave})`;
  const desenhar = () => { preenchimento.style.width = (b.max ? (b.atual / b.max) * 100 : 0) + '%'; };
  desenhar();

  const porcentagem = el('span', { className: 'porcentagem' });
  const atualizarPorcentagem = () => {
    porcentagem.textContent = (b.max ? Math.round((b.atual / b.max) * 100) : 0) + '%';
  };
  atualizarPorcentagem();
  let automatico = null;
  let valores = [el('span', { className: 'valor-barra' }, `${b.atual} / ${b.max}`), porcentagem];
  if (emEdicao) {
    const atual = el('input', { type: 'number', value: b.atual, ariaLabel: rotulo + ' atual' });
    const max = el('input', { type: 'number', value: b.max, min: 0, ariaLabel: rotulo + ' máxima' });
    const aplicar = () => {
      const novoMax = Math.max(0, numero(max.value));
      if (novoMax !== b.max) b.manual = true;
      b.max = novoMax;
      b.atual = limitar(numero(atual.value), 0, b.max);
      atual.value = b.atual;
      max.value = b.max;
      desenhar();
      atualizarPorcentagem();
      salvar();
    };
    atual.addEventListener('change', aplicar);
    max.addEventListener('change', aplicar);
    valores = [atual, '/', max, porcentagem];
    automatico = el('button', {
      type: 'button',
      className: 'automatico',
      onclick: () => {
        b.manual = false;
        recalcular(ficha);
        renderBarras();
        salvar();
      },
    }, `↺ Máximo pelo nível (${maximoPadrao(ficha, chave)})`);
  }

  const passos = [-5, -1, 1, 5].map((d) => el('button', {
    type: 'button',
    ariaLabel: `${rotulo} ${d > 0 ? '+' : ''}${d}`,
    onclick: () => {
      b.atual = limitar(b.atual + d, 0, b.max);
      renderBarras();
      $(`[aria-label="${rotulo} ${d > 0 ? '+' : ''}${d}"]`).focus();
      salvar();
    },
  }, (d > 0 ? '+' : '−') + Math.abs(d)));

  return el('div', { className: 'barra' },
    el('div', { className: 'barra-topo' }, el('strong', {}, rotulo), ...valores),
    el('div', { className: 'trilho' }, preenchimento),
    el('div', { className: 'passos' }, ...passos),
    automatico);
}

/* ---------- Lateral ---------- */

function renderPares(tipo) {
  const linhas = ficha[tipo].map((item) => el('div', { className: 'par' },
    el('input', {
      value: item.nome, placeholder: 'Nome', ariaLabel: 'Nome',
      oninput: (e) => { item.nome = e.target.value; salvar(); },
    }),
    campoNumero(item.valor, (v) => { item.valor = v; }, { ariaLabel: 'Valor' }),
    el('button', { type: 'button', className: 'perigo', ariaLabel: 'Remover', onclick: () => remover(tipo, item) }, '×')));
  $('#' + tipo).replaceChildren(...(linhas.length ? linhas : [vazio('Nada adicionado.')]));
}

function renderBarras() {
  $('#barras').replaceChildren(...BARRAS.map(([chave, rotulo]) => barra(chave, rotulo, editando.has('status'))));
}

/* Quanto maior a Humanitas em relação à máxima, mais perigo. */
function renderHumanitas() {
  const h = ficha.humanitas;
  const razao = h.max ? h.atual / h.max : 0;
  const perigo = razao >= 1 ? 'Crítico' : razao >= 0.75 ? 'Perigo' : razao >= 0.5 ? 'Instável' : 'Estável';
  const cor = `hsl(${Math.round(120 * (1 - razao))} 85% 55%)`;
  let fracao = [el('strong', {}, String(h.atual)), el('span', {}, '/'), el('strong', {}, String(h.max))];
  if (editando.has('humanitas')) {
    const atual = el('input', { type: 'number', min: 0, value: h.atual, ariaLabel: 'Humanitas atual' });
    const max = el('input', { type: 'number', min: 0, value: h.max, ariaLabel: 'Humanitas máxima' });
    const aplicar = () => {
      h.max = Math.max(0, numero(max.value));
      h.atual = limitar(numero(atual.value), 0, h.max);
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
  enchimento.style.width = Math.min(100, razao * 100) + '%';
  enchimento.style.background = cor;
  const bloco = el('div', { className: 'humanitas' + (razao >= 0.75 ? ' alerta' : '') },
    el('div', { className: 'fracao' }, ...fracao),
    el('div', { className: 'trilho' }, enchimento),
    el('div', { className: 'perigo-texto' }, perigo),
    el('div', { className: 'passos dois' }, ...[-1, 1].map((d) => el('button', {
      type: 'button',
      ariaLabel: `Humanitas ${d > 0 ? '+1' : '-1'}`,
      onclick: () => { h.atual = limitar(h.atual + d, 0, h.max); renderHumanitas(); salvar(); },
    }, d > 0 ? '+1' : '−1'))));
  bloco.style.setProperty('--cor', cor);
  $('#humanitas').replaceChildren(bloco);
}

function renderDestaques() {
  const aposAtributo = () => { recalcular(ficha); renderBarras(); salvar(); };
  $('#atributos').replaceChildren(...ATRIBUTOS.map((a) =>
    quadro(a, ficha.atributos[a], (v) => { ficha.atributos[a] = v; }, editando.has('atributos'), aposAtributo)));
  renderBarras();
  renderHumanitas();
  $('#defesa').replaceChildren(...[['defesa', 'Defesa'], ['esquiva', 'Esquiva'], ['bloqueio', 'Bloqueio']].map(
    ([chave, rotulo]) => quadro(rotulo, ficha[chave], (v) => { ficha[chave] = v; }, editando.has('defesa'))));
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
}

document.querySelectorAll('[data-editar]').forEach((botao) => {
  botao.addEventListener('click', () => alternarEdicao(botao.dataset.editar));
  botao.closest('section').addEventListener('keydown', (e) => {
    const painel = botao.dataset.editar;
    if (e.key === 'Enter' && e.target.closest('#' + (painel === 'status' ? 'barras' : painel))) {
      alternarEdicao(painel);
    }
  });
});

function renderRetrato() {
  $('#retrato').replaceChildren(molduraFoto(ficha.foto));
}

function molduraFoto(id, dados) {
  const img = dados === undefined ? elementoImagem(id, 'foto') : el('img', { className: 'foto', alt: '' });
  if (dados) img.src = dados;
  else if (dados === '') img.hidden = true;
  return el('div', { className: 'retrato' }, img);
}

$('#btnAparencia').addEventListener('click', () => abrirModal('aparencia', ficha));
$('#nivel').addEventListener('change', (e) => {
  ficha.nivel = limitar(Math.trunc(numero(e.target.value, 1)), 1, 999);
  e.target.value = ficha.nivel;
  recalcular(ficha);
  renderBarras();
  salvar();
});

function renderLateral() {
  $('#nivel').value = ficha.nivel;
  renderRetrato();
  $('#nome').value = ficha.nome;
  $('#jogador').value = ficha.jogador;
  renderDestaques();
  renderPares('resistencias');
  renderPares('fraquezas');
}

/* ---------- Dados e rolagens ---------- */

const rolar = (lados) => 1 + Math.floor(Math.random() * lados);

function mostrarRolagem(titulo, dados, escolhido, resumo) {
  $('#rolagemTitulo').textContent = titulo;
  $('#rolagemDados').replaceChildren(...dados.map((d, i) =>
    el('span', { className: i === escolhido ? 'escolhido' : '' }, String(d))));
  $('#rolagemTotal').textContent = resumo;
  $('#rolagem').hidden = false;
}

const totalFixo = (p) => p.treino * 3 + p.bonus;
const comSinal = (n) => (n < 0 ? '− ' : '+ ') + Math.abs(n);

function rolarPericia(p) {
  const dados = Array.from({ length: p.dados }, () => rolar(20));
  const maior = Math.max(...dados);
  mostrarRolagem(p.nome || 'Perícia', dados, dados.indexOf(maior),
    `${maior} ${comSinal(totalFixo(p))} = ${maior + totalFixo(p)}`);
}

/* Aceita fórmulas como "2d6+3" ou "1d8 + 1d4 - 1". Retorna null se inválida. */
function rolarDano(formula) {
  const limpa = formula.replace(/\s+/g, '').toLowerCase();
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(limpa)) return null;
  const dados = [];
  let total = 0;
  for (const termo of limpa.match(/[+-]?[^+-]+/g)) {
    const sinal = termo.startsWith('-') ? -1 : 1;
    const corpo = termo.replace(/^[+-]/, '');
    if (corpo.includes('d')) {
      const [qtd, lados] = corpo.split('d').map((n, i) => (i === 0 && n === '' ? 1 : Number(n)));
      if (qtd > 100 || lados < 1) return null;
      for (let i = 0; i < qtd; i++) {
        const r = rolar(lados);
        dados.push(r);
        total += sinal * r;
      }
    } else {
      total += sinal * Number(corpo);
    }
  }
  return { dados, total };
}

/* ---------- Perícias ---------- */

function renderPericias() {
  const linhas = ficha.pericias.map((p) => {
    const resultado = el('span', { className: 'resultado', title: 'Somado ao maior d20' });
    const atualizar = () => { resultado.textContent = (totalFixo(p) < 0 ? '' : '+') + totalFixo(p); };
    atualizar();

    const treino = el('select', {}, ...[0, 1, 2, 3].map((n) => el('option', { value: n }, `${n} (+${n * 3})`)));
    treino.value = p.treino;
    treino.addEventListener('change', () => { p.treino = Number(treino.value); atualizar(); salvar(); });

    const dados = el('input', { type: 'number', min: 1, max: 20, value: p.dados });
    dados.addEventListener('change', () => {
      p.dados = limitar(Math.trunc(numero(dados.value, 1)), 1, 20);
      dados.value = p.dados;
      salvar();
    });

    return el('div', { className: 'pericia' },
      rotulado(p.fixa ? 'Nome (fixa)' : 'Nome', el('input', {
        value: p.nome, readOnly: p.fixa, oninput: (e) => { p.nome = e.target.value; salvar(); },
      }), 'cresce'),
      rotulado('Treinamento', treino),
      rotulado('Bônus', campoNumero(p.bonus, (v) => { p.bonus = v; atualizar(); }), 'curto'),
      rotulado('Dados (d20)', dados, 'curto'),
      resultado,
      el('button', { type: 'button', className: 'primario', onclick: () => rolarPericia(p) }, 'Rolar'),
      el('button', {
        type: 'button', className: 'perigo remover' + (p.fixa ? ' invisivel' : ''), disabled: p.fixa,
        ariaLabel: 'Remover perícia', onclick: () => remover('pericias', p),
      }, '×'));
  });
  $('#pericias').replaceChildren(...(linhas.length ? linhas : [vazio('Nenhuma perícia adicionada.')]));
}

/* Parece 50/50, mas a Sanidade pesa: de 5% (zerada) a 95% (cheia) de chance de cara. */
function chanceDeCara(sanidade) {
  const razao = sanidade.max ? sanidade.atual / sanidade.max : 0.5;
  return 0.05 + 0.9 * limitar(razao, 0, 1);
}

$('#btnMoeda').addEventListener('click', () => {
  const cara = Math.random() < chanceDeCara(ficha.barras.sanidade);
  const imagem = $('#moedaImagem');
  const botao = $('#btnMoeda');
  const resultado = $('#moedaResultado');
  botao.disabled = true;
  resultado.textContent = 'Girando…';
  imagem.src = 'icones/MoedaCoroa.webp';
  imagem.classList.add('girando');
  const idFicha = ficha.id;
  setTimeout(() => {
    imagem.classList.remove('girando');
    botao.disabled = false;
    if (idFicha !== ficha.id) return;
    imagem.src = `icones/Moeda${cara ? 'Cara' : 'Coroa'}.webp`;
    resultado.textContent = cara ? 'Cara!' : 'Coroa';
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
  if (r) mostrarRolagem(formula, r.dados, -1, 'Total: ' + r.total);
  else mostrarRolagem('Dado inválido', [], -1, 'Digite algo como d6+6 ou 2d10-1.');
});

/* ---------- Inventário ---------- */

const quantos = (categoria, ignorar) =>
  ficha.itens.filter((i) => i.categoria === categoria && i !== ignorar).length;

function atualizarCarga() {
  const carga = Math.round(ficha.itens.reduce((soma, i) => soma + i.peso, 0) * 100) / 100;
  const acima = carga > ficha.pesoMax;
  $('#pesoTexto').textContent = `Carregando ${carga} de ${ficha.pesoMax}` + (acima ? ' (sobrecarregado!)' : '');
  $('#pesoTexto').className = acima ? 'excedido' : '';
  const largura = ficha.pesoMax ? Math.min(100, (carga / ficha.pesoMax) * 100) : (carga ? 100 : 0);
  $('#pesoBarra').style.width = largura + '%';
  $('#pesoBarra').classList.toggle('excedido', acima);
}

function renderLimites() {
  $('#limites').replaceChildren(...CATEGORIAS.map((c) => {
    const contagem = el('span', {});
    const atualizar = () => {
      const max = c === '0' ? '∞' : ficha.limites[c];
      contagem.textContent = `Categoria ${c}: ${quantos(c)}/${max}`;
      contagem.className = c !== '0' && quantos(c) > ficha.limites[c] ? 'excedido' : '';
    };
    atualizar();
    const controle = c === '0'
      ? el('input', { value: 'Ilimitado', disabled: true })
      : campoNumero(ficha.limites[c], (v) => {
          ficha.limites[c] = Math.max(0, Math.trunc(v));
          atualizar();
        }, { min: 0, step: 1 });
    return rotulado(contagem, controle);
  }));
}

/* ---------- Efeitos de status (definidos em efeitos.txt) ---------- */

const efeitos = new Map(); // nome sem acentos e minúsculo -> efeito
const chaveEfeito = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/* Blocos "[Nome]" seguidos de linhas "campo: valor". */
function lerEfeitos(conteudo) {
  const encontrados = [];
  let atual = null;
  let campo = '';
  for (const bruta of conteudo.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (linha.startsWith('#')) continue;
    const titulo = linha.match(/^\[([^\[\]]+)\]$/);
    if (titulo) {
      atual = { nome: titulo[1].trim(), icone: '', descricao: '', contador: '', potencia: '' };
      encontrados.push(atual);
      campo = '';
      continue;
    }
    if (!atual) continue;
    const par = linha.match(/^([^:]+):(.*)$/);
    const nomeCampo = par ? chaveEfeito(par[1]) : '';
    if (['icone', 'descricao', 'contador', 'potencia'].includes(nomeCampo)) {
      campo = nomeCampo;
      atual[campo] = par[2].trim();
    } else if (campo === 'descricao') {
      atual.descricao += '\n' + linha;
    }
  }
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

let efeitoAberto = null;

function mostrarEfeito(alvo, efeito) {
  const dica = $('#dicaEfeito');
  const limites = [['Contador', efeito.contador], ['Potência', efeito.potencia]]
    .map(([rotulo, v]) => limiteEfeito(v) && `${rotulo}: ${limiteEfeito(v)}`)
    .filter(Boolean);
  dica.replaceChildren(
    el('strong', {}, iconeEfeito(efeito), efeito.nome),
    el('p', {}, efeito.descricao.trim() || 'Sem descrição.'),
    ...(limites.length ? [el('small', {}, limites.join(' · '))] : []));
  dica.hidden = false;
  const caixa = alvo.getBoundingClientRect();
  const abaixo = caixa.bottom + 6;
  dica.style.left = limitar(caixa.left, 8, Math.max(8, window.innerWidth - dica.offsetWidth - 8)) + 'px';
  dica.style.top = (abaixo + dica.offsetHeight > window.innerHeight
    ? Math.max(8, caixa.top - dica.offsetHeight - 6) : abaixo) + 'px';
  efeitoAberto = alvo;
}

function esconderEfeito() {
  $('#dicaEfeito').hidden = true;
  efeitoAberto = null;
}

function marcaEfeito(efeito) {
  const marca = el('span', { className: 'efeito', tabIndex: 0, role: 'button' },
    iconeEfeito(efeito), el('strong', {}, efeito.nome));
  const abrir = () => mostrarEfeito(marca, efeito);
  marca.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') abrir(); });
  marca.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') esconderEfeito(); });
  marca.addEventListener('click', abrir);
  marca.addEventListener('focus', abrir);
  marca.addEventListener('blur', esconderEfeito);
  return marca;
}

/* Troca cada [Nome] conhecido pela marca do efeito. O resto continua como texto. */
function comEfeitos(conteudo) {
  return conteudo.split(/(\[[^\[\]\n]+\])/).map((parte) => {
    const efeito = parte.startsWith('[') && efeitos.get(chaveEfeito(parte.slice(1, -1)));
    return efeito ? marcaEfeito(efeito) : parte;
  });
}

document.addEventListener('pointerdown', (e) => {
  if (efeitoAberto && !efeitoAberto.contains(e.target)) esconderEfeito();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') esconderEfeito(); });
window.addEventListener('scroll', esconderEfeito, true);

/* Lista "Inserir efeito": escreve [Nome] onde o cursor estava por último. */
function ligarInsercao(seletor, area) {
  let ultima = null;
  area.addEventListener('focusin', (e) => { if (e.target.tagName === 'TEXTAREA') ultima = e.target; });
  seletor.addEventListener('change', () => {
    const nome = seletor.value;
    seletor.value = '';
    const visiveis = [...area.querySelectorAll('textarea')].filter((t) => t.offsetParent);
    const destino = visiveis.includes(ultima) ? ultima : visiveis[0];
    if (!nome || !destino) return;
    const marca = `[${nome}]`;
    if (destino.maxLength > 0 && destino.value.length + marca.length > destino.maxLength) return;
    destino.setRangeText(marca, destino.selectionStart, destino.selectionEnd, 'end');
    destino.dispatchEvent(new Event('input', { bubbles: true }));
    destino.focus();
  });
}

function preencherSeletores() {
  document.querySelectorAll('.inserir-efeito').forEach((s) => {
    s.replaceChildren(el('option', { value: '' }, '✦ Inserir efeito no texto…'),
      ...[...efeitos.values()].map((f) => el('option', { value: f.nome }, f.nome)));
    s.hidden = !efeitos.size;
  });
}

/* As anotações são caixas sempre editáveis, então os efeitos aparecem numa prévia. */
function previaNota() {
  const nota = [...document.querySelectorAll('.nota')].find((t) => !t.hidden);
  const partes = nota ? comEfeitos(nota.value) : [];
  const temEfeito = partes.some((p) => typeof p !== 'string');
  $('#previaNota').hidden = !temEfeito;
  $('#previaNota').replaceChildren(...(temEfeito ? partes : []));
}

async function carregarEfeitos() {
  try {
    const resposta = await fetch('efeitos.txt', { cache: 'no-cache' });
    if (!resposta.ok) throw new Error('HTTP ' + resposta.status);
    for (const efeito of lerEfeitos(await resposta.text())) efeitos.set(chaveEfeito(efeito.nome), efeito);
  } catch (erro) {
    console.warn('Não foi possível ler efeitos.txt:', erro.message);
    return;
  }
  preencherSeletores();
  ['itens', 'egos', 'presentes', 'habilidades', 'ataques'].forEach((tipo) => RENDER[tipo]());
  previaNota();
}

/* ---------- Cartões ---------- */

function seloRisco(classe) {
  if (classe === 'Base') return null;
  if (classe === 'Especial') {
    return el('span', { className: 'selo especial' }, el('img', { src: 'ui/Star_UI.webp', alt: '' }), 'Especial');
  }
  return el('img', { className: 'selo', src: `ui/Risk_${classe}.webp`, alt: classe, title: classe });
}

/* Moldura da afinidade e poder, com o símbolo do tipo no centro. */
function iconeAtaque({ afinidade, poder, tipo }) {
  if (!afinidade || !poder || !tipo) return null;
  const descricao = `${afinidade}, poder ${poder}, ${tipo}`;
  return el('div', { className: 'icone-ataque', role: 'img', ariaLabel: descricao, title: descricao },
    el('img', { className: 'moldura', src: arquivoIcone(AFINIDADES[afinidade] + poder), alt: '' }),
    el('img', { className: 'simbolo', src: arquivoIcone(TIPOS[tipo]), alt: '' }));
}

function cartao(tipo, item, { etiqueta, extra = [], corpo, classe = '', icone = null, selo = null, rodape = null }) {
  return el('article', { className: 'cartao ' + classe },
    el('div', { className: 'cabecalho' },
      el('div', { className: 'titulo' }, icone, selo,
        etiqueta ? el('span', { className: 'etiqueta' }, etiqueta) : null, el('strong', {}, item.nome)),
      el('div', { className: 'acoes' },
        ...extra,
        el('button', { type: 'button', onclick: () => abrirModal(tipo, item) }, 'Editar'),
        el('button', { type: 'button', className: 'perigo', onclick: () => remover(tipo, item) }, 'Excluir'))),
    corpo ? el('p', {}, ...comEfeitos(corpo)) : null,
    rodape);
}

const ordenar = (itens, ordem, chave) =>
  [...itens].sort((a, b) => ordem.indexOf(a[chave]) - ordem.indexOf(b[chave]));

function preencher(id, cartoes, mensagem) {
  $('#' + id).replaceChildren(...(cartoes.length ? cartoes : [vazio(mensagem)]));
}

function renderItens() {
  preencher('itens', ordenar(ficha.itens, CATEGORIAS, 'categoria').map((i) =>
    cartao('itens', i, {
      etiqueta: `Categoria ${i.categoria} · Peso ${i.peso}`, corpo: i.descricao, icone: molduraItem(i),
    })),
  'Inventário vazio.');
  $('#pesoMax').value = ficha.pesoMax;
  renderLimites();
  atualizarCarga();
}

function renderEgos() {
  preencher('egos', ordenar(ficha.egos, CLASSES_EGO, 'classe').map((e) => {
    const alternar = e.classe === 'Base' ? [] : [el('button', {
      type: 'button',
      onclick: () => { e.emCorrosao = !e.emCorrosao; renderEgos(); salvar(); },
    }, e.emCorrosao ? 'Ver normal' : 'Ver corrosão')];
    return cartao('egos', e, {
      etiqueta: [e.classe === 'Base' && 'Base', e.afinidade, e.classe !== 'Base' && (e.emCorrosao ? 'Corrosão' : 'Normal')]
        .filter(Boolean).join(' · '),
      selo: seloRisco(e.classe),
      icone: molduraEgo(e),
      extra: alternar,
      corpo: e.emCorrosao ? e.corrosao : e.normal,
      classe: e.emCorrosao ? 'corrosao' : '',
      rodape: el('div', {}, listaCustos(e.custos), listaMoedas(e.emCorrosao ? e.moedasCorrosao : e.moedas)),
    });
  }), 'Nenhum E.G.O. criado.');
}

function renderPresentes() {
  preencher('presentes', ordenar(ficha.presentes, CLASSES_PRESENTE, 'classe').map((p) =>
    cartao('presentes', p, { selo: seloRisco(p.classe), corpo: p.descricao })), 'Nenhum presente criado.');
}

function renderHabilidades() {
  preencher('habilidades', ficha.habilidades.map((h) =>
    cartao('habilidades', h, { corpo: h.descricao })), 'Nenhuma habilidade adicionada.');
}

function listaMoedas(moedas) {
  if (!moedas.length) return null;
  return el('ul', { className: 'moedas' }, ...moedas.map((m, i) =>
    el('li', {}, iconeMoeda(i), el('span', {}, ...comEfeitos(m.descricao)))));
}

function listaCustos(custos) {
  const usados = Object.entries(AFINIDADES).filter(([nome]) => custos[nome] > 0);
  if (!usados.length) return null;
  return el('div', { className: 'custos' }, el('span', {}, 'Custo:'), ...usados.map(([nome, arquivo]) =>
    el('span', { className: 'custo', title: nome },
      el('img', { src: arquivoIcone('Sin' + arquivo), alt: nome }), '×' + custos[nome])));
}

const resumoGolpe = (g) =>
  [g.afinidade, g.poder && 'Poder ' + g.poder, g.tipo, g.dano].filter(Boolean).join(' · ');

function botaoDano(g) {
  if (!g.dano) return null;
  return el('button', {
    type: 'button',
    className: 'primario',
    onclick: () => {
      const r = rolarDano(g.dano);
      if (r) mostrarRolagem(g.nome + ' (dano)', r.dados, -1, 'Total: ' + r.total);
      else mostrarRolagem(g.nome, [], -1, 'Fórmula inválida. Use algo como 2d6+3.');
    },
  }, 'Rolar dano');
}

function blocoVariante(ataque, v) {
  return el('div', { className: 'variante' },
    el('div', { className: 'cabecalho' },
      el('div', { className: 'titulo' }, iconeAtaque(v),
        el('span', { className: 'etiqueta' }, resumoGolpe(v) || 'Variante'), el('strong', {}, v.nome)),
      el('div', { className: 'acoes' },
        botaoDano(v),
        el('button', { type: 'button', onclick: () => abrirModal('variantes', v) }, 'Editar'),
        el('button', {
          type: 'button',
          className: 'perigo',
          onclick: () => {
            if (!confirm(`Excluir a variante "${v.nome}"?`)) return;
            ataque.variantes = ataque.variantes.filter((x) => x !== v);
            renderAtaques();
            salvar();
          },
        }, 'Excluir'))),
    v.descricao ? el('p', {}, ...comEfeitos(v.descricao)) : null,
    listaMoedas(v.moedas));
}

function renderAtaques() {
  preencher('ataques', ficha.ataques.map((a) => cartao('ataques', a, {
    etiqueta: [resumoGolpe(a), a.habilidade && 'Habilidade ' + a.habilidade].filter(Boolean).join(' · '),
    icone: iconeAtaque(a),
    corpo: a.descricao,
    extra: [
      botaoDano(a),
      el('button', {
        type: 'button',
        onclick: () => abrirModal('variantes', null, { destino: a.variantes, base: { ...a, nome: '', descricao: '', moedas: [] } }),
      }, '+ Variante'),
    ],
    rodape: el('div', {}, listaMoedas(a.moedas), a.variantes.length
      ? el('div', { className: 'variantes' }, ...a.variantes.map((v) => blocoVariante(a, v)))
      : null),
  })), 'Nenhum ataque adicionado.');
  renderMao(); // a mão mostra os ataques ligados a cada habilidade
}

/* Habilidade 1: 3/6, Habilidade 2: 2/6, Habilidade 3: 1/6. Cada carta é sorteada à parte. */
const sortearHabilidade = () => ['1', '1', '1', '2', '2', '3'][rolar(6) - 1];

function renderMao() {
  const { mao } = ficha;
  $('#maoTamanho').value = mao.tamanho;
  $('#btnRepor').disabled = !mao.cartas.includes('');
  $('#btnNovaMao').disabled = !mao.tamanho;
  preencher('mao', mao.cartas.map((carta, i) => {
    const escolha = el('select', { ariaLabel: `Carta ${i + 1}` },
      el('option', { value: '' }, 'Vazio'),
      ...HABILIDADES_MAO.map((n) => el('option', { value: n }, 'Habilidade ' + n)));
    escolha.value = carta;
    escolha.addEventListener('change', () => { mao.cartas[i] = escolha.value; renderMao(); salvar(); });
    const ligados = carta ? ficha.ataques.filter((a) => a.habilidade === carta) : [];
    return el('div', { className: 'carta h' + (carta || '0') },
      el('strong', { className: 'numero-carta' }, carta || '–'),
      ...ligados.map((a) => el('div', { className: 'ligado' }, iconeAtaque(a), el('span', {}, a.nome))),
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
  ficha.mao.cartas = ficha.mao.cartas.map((c) => c || sortearHabilidade());
  renderMao();
  salvar();
});
$('#btnNovaMao').addEventListener('click', () => {
  ficha.mao.cartas = ficha.mao.cartas.map(sortearHabilidade);
  renderMao();
  salvar();
});

function renderRecursos() {
  $('#recursos').replaceChildren(...Object.entries(AFINIDADES).map(([nome, arquivo]) => {
    const input = campoNumero(ficha.recursos[nome], (v) => {
      ficha.recursos[nome] = Math.max(0, Math.trunc(v));
    }, { min: 0, step: 1, ariaLabel: 'Recursos de ' + nome });
    input.addEventListener('change', () => { input.value = ficha.recursos[nome]; });
    const passo = (d) => () => {
      ficha.recursos[nome] = Math.max(0, ficha.recursos[nome] + d);
      input.value = ficha.recursos[nome];
      salvar();
    };
    return el('div', { className: 'recurso' },
      el('img', { src: arquivoIcone('Sin' + arquivo), alt: '' }),
      el('span', {}, nome),
      input,
      el('div', { className: 'recurso-passos' },
        el('button', { type: 'button', ariaLabel: 'Gastar ' + nome, onclick: passo(-1) }, '−'),
        el('button', { type: 'button', ariaLabel: 'Ganhar ' + nome, onclick: passo(1) }, '+')));
  }));
}

function renderNotas() {
  document.querySelectorAll('.nota').forEach((t) => { t.value = ficha.notas[t.dataset.campo]; });
  previaNota();
}

function mostrarNota(nome) {
  document.querySelectorAll('.nota').forEach((t) => { t.hidden = t.dataset.campo !== nome; });
  document.querySelectorAll('[data-nota]').forEach((b) => b.setAttribute('aria-selected', b.dataset.nota === nome));
  previaNota();
}
document.querySelectorAll('[data-nota]').forEach((b) => b.addEventListener('click', () => mostrarNota(b.dataset.nota)));
document.querySelectorAll('.nota').forEach((t) => t.addEventListener('input', () => {
  ficha.notas[t.dataset.campo] = t.value;
  previaNota();
  salvar();
}));
mostrarNota('anotacoes');

const RENDER = {
  resistencias: () => renderPares('resistencias'),
  fraquezas: () => renderPares('fraquezas'),
  pericias: renderPericias,
  itens: renderItens,
  egos: renderEgos,
  presentes: renderPresentes,
  habilidades: renderHabilidades,
  ataques: renderAtaques,
  variantes: renderAtaques,
  recursos: renderRecursos,
  notas: renderNotas,
  moeda: renderMoeda,
};

function remover(tipo, item) {
  if (item.nome && !confirm(`Excluir "${item.nome}"?`)) return;
  ficha[tipo] = ficha[tipo].filter((x) => x !== item);
  liberarImagens([item.imagem]);
  RENDER[tipo]();
  salvar();
}

/* ---------- Modal de criação e edição ---------- */

const CAMPO_NOME = { chave: 'nome', rotulo: 'Nome', obrigatorio: true };
const CAMPO_DESCRICAO = { chave: 'descricao', rotulo: 'Descrição', tipo: 'textarea' };

const FORMULARIOS = {
  itens: {
    titulo: 'item',
    campos: [
      CAMPO_NOME,
      { chave: 'categoria', rotulo: 'Categoria', opcoes: CATEGORIAS },
      { chave: 'peso', rotulo: 'Peso', tipo: 'number', padrao: 1 },
      { chave: 'imagem', rotulo: 'Imagem', tipo: 'imagem' },
      CAMPO_DESCRICAO,
    ],
    validar(dados, original) {
      const c = dados.categoria;
      const mudou = !original || original.categoria !== c;
      if (mudou && c !== '0' && quantos(c, original) >= ficha.limites[c]) {
        return `Limite da categoria ${c} atingido (${ficha.limites[c]}).`;
      }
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
      { chave: 'afinidade', rotulo: 'Afinidade', opcoes: Object.keys(AFINIDADES) },
      { chave: 'poder', rotulo: 'Poder', opcoes: PODERES },
      { chave: 'tipo', rotulo: 'Tipo', opcoes: Object.keys(TIPOS) },
      { chave: 'dano', rotulo: 'Dano (ex.: 2d6+3)' },
      CAMPO_DESCRICAO,
      { chave: 'moedas', rotulo: 'Moedas', tipo: 'moedas' },
    ],
    validar: (dados) => (dados.dano.trim() && !rolarDano(dados.dano) ? 'Dano inválido. Use algo como 2d6+3.' : ''),
  },
};
FORMULARIOS.variantes = { ...FORMULARIOS.ataques, titulo: 'variante' };
FORMULARIOS.ataques = {
  ...FORMULARIOS.ataques,
  campos: [
    ...FORMULARIOS.ataques.campos.slice(0, -2),
    {
      chave: 'habilidade',
      rotulo: 'Habilidade na mão (opcional)',
      opcoes: [['', 'Nenhuma'], ...HABILIDADES_MAO.map((n) => [n, 'Habilidade ' + n])],
    },
    ...FORMULARIOS.ataques.campos.slice(-2),
  ],
};
FORMULARIOS.aparencia = {
  titulo: 'Foto e banner',
  campos: [
    { chave: 'foto', rotulo: 'Foto do personagem', tipo: 'imagem' },
    { chave: 'banner', rotulo: 'Banner', tipo: 'banner' },
  ],
};

let edicao = null;

const iconeMoeda = (i) => el('img', { className: 'moeda-icone', src: `icones/Moeda${i + 1}.webp`, alt: `Moeda ${i + 1}` });

/* Lista editável de moedas; "value" devolve as moedas preenchidas na tela. */
function campoMoedas(rotulo, iniciais) {
  const itens = (iniciais || []).map((m) => ({ ...m }));
  const linhas = el('div', {});
  const mais = el('button', { type: 'button' }, '+ Moeda');
  const desenhar = () => {
    linhas.replaceChildren(...itens.map((m, i) => el('div', { className: 'moeda-linha' },
      iconeMoeda(i),
      el('textarea', {
        value: m.descricao, ariaLabel: `${rotulo} ${i + 1}`,
        oninput: (e) => { m.descricao = e.target.value; },
      }),
      el('button', {
        type: 'button', className: 'perigo', ariaLabel: `Remover moeda ${i + 1}`,
        onclick: () => { itens.splice(i, 1); desenhar(); },
      }, '×'))));
    mais.disabled = itens.length >= MOEDAS_MAXIMAS;
  };
  mais.addEventListener('click', () => {
    itens.push({ id: novoId(), descricao: '' });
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

function campoBanner(rotulo, atual) {
  let escolhido = atual || 'limbus';
  const opcoes = Object.entries(BANNERS).map(([chave, nome]) => el('button', {
    type: 'button', title: nome, ariaLabel: 'Banner ' + nome, 'data-banner': chave,
    onclick: () => { escolhido = chave; marcar(); },
  }, el('img', { src: `ui/banners/${chave}.webp`, alt: '', loading: 'lazy' }), el('span', {}, nome)));
  const marcar = () => opcoes.forEach((b) => b.setAttribute('aria-pressed', b.dataset.banner === escolhido));
  marcar();
  return {
    no: el('fieldset', {}, el('legend', {}, rotulo), el('div', { className: 'banners' }, ...opcoes)),
    controle: { get value() { return escolhido; } },
  };
}

/* Campo de envio de imagem, com prévia. A imagem só é guardada ao confirmar. */
function campoImagem(campo, original, foto, controles) {
  const previa = el('div', { className: 'previa' });
  const arquivo = el('input', { type: 'file', accept: 'image/*' });
  const retirar = el('button', { type: 'button' }, 'Remover imagem');
  foto.desenhar = () => {
    const dados = foto.nova ?? foto.atual;
    if (campo.chave === 'foto') previa.replaceChildren(molduraFoto('', dados));
    else previa.replaceChildren(controles.afinidade
      ? molduraEgo({ afinidade: controles.afinidade.value }, dados)
      : molduraItem({}, dados));
    retirar.hidden = !dados;
  };
  obterImagem(original?.[campo.chave]).then((dados) => { foto.atual = dados; foto.desenhar(); });
  arquivo.addEventListener('change', async () => {
    if (!arquivo.files[0]) return;
    foto.ocupada = true;
    $('#modalConfirmar').disabled = true;
    $('#modalErro').textContent = '';
    try {
      foto.nova = await prepararImagem(arquivo.files[0]);
      foto.desenhar();
    } catch (erro) {
      console.error(erro);
      $('#modalErro').textContent = 'Não foi possível ler essa imagem. Tente PNG, JPG ou WebP.';
    }
    foto.ocupada = false;
    $('#modalConfirmar').disabled = false;
  });
  retirar.addEventListener('click', () => { foto.nova = ''; arquivo.value = ''; foto.desenhar(); });
  return el('div', {}, previa, rotulado(campo.rotulo, arquivo), retirar);
}

function abrirModal(tipo, original = null, { destino = null, base = null } = {}) {
  const config = FORMULARIOS[tipo];
  const controles = {};
  const rotulos = {};
  $('#modalTitulo').textContent = tipo === 'aparencia' ? config.titulo : (original ? 'Editar ' : 'Novo: ') + config.titulo;
  $('#modalErro').textContent = '';
  const foto = { nova: undefined, atual: '', ocupada: false, desenhar: () => {} };
  $('#modalConfirmar').disabled = false;
  $('#modalCampos').replaceChildren(...config.campos.map((campo) => {
    if (campo.tipo === 'imagem') return campoImagem(campo, original, foto, controles);
    const especial = { moedas: campoMoedas, custos: campoCustos, banner: campoBanner }[campo.tipo];
    if (especial) {
      const { no, controle } = especial(campo.rotulo, (original || base)?.[campo.chave]);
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
    if (campo.tipo === 'number') { controle.min = 0; controle.step = 'any'; }
    controle.name = campo.chave;
    const valor = (original || base)?.[campo.chave] ?? campo.padrao;
    if (valor !== undefined && valor !== '') controle.value = valor;
    controles[campo.chave] = controle;
    rotulos[campo.chave] = rotulado(campo.rotulo, controle);
    return rotulos[campo.chave];
  }));

  if (tipo === 'egos') {
    const ajustar = () => {
      rotulos.corrosao.hidden = rotulos.moedasCorrosao.hidden = controles.classe.value === 'Base';
    };
    controles.classe.addEventListener('change', ajustar);
    ajustar();
  }

  if (tipo === 'ataques' || tipo === 'variantes') {
    const previa = el('div', { className: 'previa' });
    const desenhar = () => previa.replaceChildren(iconeAtaque({
      afinidade: controles.afinidade.value, poder: controles.poder.value, tipo: controles.tipo.value,
    }));
    ['afinidade', 'poder', 'tipo'].forEach((c) => controles[c].addEventListener('change', desenhar));
    desenhar();
    $('#modalCampos').prepend(previa);
  }

  if (tipo === 'egos') controles.afinidade.addEventListener('change', foto.desenhar);
  foto.desenhar();

  $('#modalEfeito').hidden = !efeitos.size || !$('#modalCampos').querySelector('textarea, fieldset');
  if (tipo === 'aparencia') $('#modalEfeito').hidden = true;
  edicao = { tipo, original, controles, foto, destino };
  $('#modal').showModal();
}

$('#modalForm').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const { tipo, original, controles, foto, destino } = edicao;
  if (foto.ocupada) return;
  const config = FORMULARIOS[tipo];
  if (tipo === 'aparencia') {
    const antiga = ficha.foto;
    if (foto.nova !== undefined) ficha.foto = foto.nova ? guardarImagem(foto.nova) : '';
    ficha.banner = controles.banner.value;
    if (antiga !== ficha.foto) liberarImagens([antiga]);
    $('#modal').close();
    renderRetrato();
    salvar();
    return;
  }
  const dados = {};
  config.campos.filter((c) => c.tipo !== 'imagem').forEach((c) => { dados[c.chave] = controles[c.chave].value; });
  dados.nome = dados.nome.trim();
  if (!dados.nome) { $('#modalErro').textContent = 'Informe um nome.'; return; }

  const erro = config.validar?.(dados, original);
  if (erro) { $('#modalErro').textContent = erro; return; }

  if ('peso' in dados) dados.peso = Math.max(0, numero(dados.peso));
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

function renderLista() {
  $('#listaFichas').replaceChildren(...estado.fichas.map((f) => el('button', {
    type: 'button',
    className: 'item-ficha',
    onclick: () => mostrarFicha(f.id),
  },
  elementoImagem(f.foto, 'foto'),
  el('img', { className: 'fundo', src: `ui/banners/${f.banner}.webp`, alt: '' }),
  el('span', { className: 'info' },
    el('strong', {}, f.nome || 'Ficha sem nome'),
    el('span', {}, f.jogador || 'Sem jogador'),
    el('span', { className: 'nivel' }, 'Nível ' + f.nivel),
    ...BARRAS.map(([chave, rotulo]) =>
      el('span', { className: chave }, `${rotulo} ${f.barras[chave].atual}/${f.barras[chave].max}`))))));
}

function mostrarLista() {
  gravarPendente();
  renderLista();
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
  if (ficha?.id !== id) editando.clear();
  ficha = estado.fichas.find((f) => f.id === id) || estado.fichas[0];
  estado.atual = ficha.id;
  $('#rolagem').hidden = true;
  renderLista();
  renderLateral();
  Object.values(RENDER).forEach((render) => render());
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
  if (foraDoMenu || e.target.closest('button')) $('#menu').close();
});
$('#btnFichas').addEventListener('click', mostrarLista);
$('#btnNovaLista').addEventListener('click', () => adicionarFicha(normalizar()));
$('#btnNova').addEventListener('click', () => adicionarFicha(normalizar()));
$('#btnDuplicar').addEventListener('click', () => {
  const copia = JSON.parse(JSON.stringify(ficha));
  copia.id = novoId();
  copia.nome = (copia.nome || 'Ficha sem nome') + ' (cópia)';
  adicionarFicha(normalizar(copia));
});
$('#btnExcluir').addEventListener('click', () => {
  if (!confirm(`Excluir a ficha "${ficha.nome || 'sem nome'}"? Isso não pode ser desfeito.`)) return;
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
    else if (!confirm('Uma imagem não pôde ser carregada. Exportar sem ela?')) return;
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
    const nova = normalizar(dados);
    nova.id = novoId();
    for (const item of [...nova.itens, ...nova.egos]) {
      const conteudo = dados.imagens?.[item.imagem];
      if (imagemValida(conteudo)) item.imagem = guardarImagem(conteudo);
    }
    if (imagemValida(dados.imagens?.[nova.foto])) nova.foto = guardarImagem(dados.imagens[nova.foto]);
    adicionarFicha(nova);
  } catch {
    alert('Arquivo inválido: escolha uma ficha exportada por este site.');
  }
});

/* ---------- Eventos gerais ---------- */

$('#nome').addEventListener('input', (e) => { ficha.nome = e.target.value; renderLista(); salvar(); });
$('#jogador').addEventListener('input', (e) => { ficha.jogador = e.target.value; salvar(); });

$('#pesoMax').addEventListener('input', (e) => {
  if (e.target.value === '') return;
  ficha.pesoMax = Math.max(0, numero(e.target.value));
  atualizarCarga();
  salvar();
});

document.querySelectorAll('[data-add]').forEach((botao) => botao.addEventListener('click', () => {
  const tipo = botao.dataset.add;
  ficha[tipo].push({ id: novoId(), nome: '', valor: 0 });
  RENDER[tipo]();
  $(`#${tipo} .par:last-child input`).focus();
  salvar();
}));

document.querySelectorAll('[data-novo]').forEach((botao) =>
  botao.addEventListener('click', () => abrirModal(botao.dataset.novo)));

$('#formPericia').addEventListener('submit', (e) => {
  e.preventDefault();
  const campos = e.target.elements;
  const nome = campos.namedItem('nome').value.trim();
  if (!nome) return;
  if (PERICIAS_FIXAS.some((p) => p.toLowerCase() === nome.toLowerCase())) {
    alert(`"${nome}" já é uma perícia fixa. Edite a que está na lista.`);
    return;
  }
  ficha.pericias.push({
    id: novoId(),
    nome,
    treino: Number(campos.treino.value),
    bonus: numero(campos.bonus.value),
    dados: limitar(Math.trunc(numero(campos.dados.value, 1)), 1, 20),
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

$('#fecharRolagem').addEventListener('click', () => { $('#rolagem').hidden = true; });
window.addEventListener('pagehide', () => { if (temporizador) gravar(); });

/* ---------- Ligação com a nuvem (usada por nuvem.js) ---------- */

const gravarPendente = () => { if (temporizador) gravar(); };

/* Tela de carregamento: fica visível por pelo menos um instante. */
const DICAS = [
  'Quanto maior a Sanidade, maiores as chances de a moeda girar cara.',
  'Quanto mais perto a Humanitas estiver da máxima, maior o perigo.',
  'Use Exportar no menu para guardar uma cópia da sua ficha.',
  'Ligue um ataque a uma Habilidade para vê-lo aparecer na sua mão.',
  'Nas perícias, só o maior d20 conta.',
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

  entrarNuvem(adaptador, fichas) {
    gravarPendente();
    $('#modal').close();
    nuvem = adaptador;
    estado = { fichas, atual: fichas[0].id };
    abrirFicha(estado.atual);
    mostrarLista();
  },

  sairNuvem() {
    $('#menu').close();
    if (!nuvem) return;
    gravarPendente();
    $('#modal').close();
    nuvem = null;
    imagens.clear();
    estado = carregar();
    abrirFicha(estado.atual);
  },

  /* Alterações feitas em outro aparelho. */
  aplicarRemoto(alteradas, removidas) {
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

ligarInsercao($('#modalEfeito'), $('#modalCampos'));
ligarInsercao($('#notaEfeito'), $('#aba-notas'));

estado = carregar();
mostrarAba('pericias');
abrirFicha(estado.atual);
mostrarLista();
carregarEfeitos();
