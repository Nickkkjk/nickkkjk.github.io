'use strict';

const CHAVE = 'fichas-rpg-v1';
const ATRIBUTOS = ['Agilidade', 'Intelecto', 'Vigor', 'Presença', 'Força'];
const BARRAS = [['vida', 'Vida'], ['sanidade', 'Sanidade'], ['energia', 'Energia']];
const CLASSES_EGO = ['Base', 'Zayin', 'Teth', 'He', 'Waw', 'Aleph'];
const CLASSES_PRESENTE = ['Zayin', 'Teth', 'He', 'Waw', 'Aleph', 'Especial'];
const CATEGORIAS = ['0', '1', '2', '3', '4'];
const PERICIAS_FIXAS = ['Iniciativa', 'Reflexos', 'Fortitude', 'Ocultismo', 'Arma'];
// Nome exibido -> nome usado nos arquivos da pasta icones/
const AFINIDADES = {
  Inveja: 'Envy', Lamento: 'Gloom', Gula: 'Gluttony', Luxúria: 'Lust',
  Orgulho: 'Pride', Preguiça: 'Sloth', Raiva: 'Wrath',
};
const TIPOS = { Cortante: 'Slash', Contundente: 'Blunt', Perfurante: 'Pierce' };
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
function liberarImagens(ids) {
  const emUso = new Set(estado.fichas.flatMap((f) => [...f.itens, ...f.egos].map((x) => x.imagem)));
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

/* Completa e valida uma ficha (também usada ao importar arquivos). */
function normalizar(f = {}) {
  const comId = (item) => ({ id: texto(item.id) || novoId(), nome: texto(item.nome) });
  const descritivo = (item) => ({ ...comId(item), descricao: texto(item.descricao) });
  const atributos = {};
  ATRIBUTOS.forEach((a) => { atributos[a] = numero(f.atributos?.[a], 1); });
  const barras = {};
  BARRAS.forEach(([chave]) => {
    const max = Math.max(0, numero(f.barras?.[chave]?.max, 20));
    barras[chave] = { max, atual: limitar(numero(f.barras?.[chave]?.atual, max), 0, max) };
  });
  const limites = {};
  CATEGORIAS.slice(1).forEach((c) => { limites[c] = Math.max(0, numero(f.limites?.[c], 5 - Number(c))); });
  const par = (item) => ({ ...comId(item), valor: numero(item.valor) });

  return {
    id: texto(f.id) || novoId(),
    nome: texto(f.nome),
    jogador: texto(f.jogador),
    atributos,
    barras,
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
      emCorrosao: e.classe !== 'Base' && CLASSES_EGO.includes(e.classe) && e.emCorrosao === true,
    })),
    presentes: lista(f.presentes).map((p) => ({
      ...descritivo(p),
      classe: CLASSES_PRESENTE.includes(p.classe) ? p.classe : 'Especial',
    })),
    habilidades: lista(f.habilidades).map(descritivo),
    ataques: lista(f.ataques).map((a) => ({
      ...descritivo(a),
      dano: texto(a.dano),
      afinidade: Object.hasOwn(AFINIDADES, a.afinidade) ? a.afinidade : '',
      poder: PODERES.includes(String(a.poder)) ? String(a.poder) : '',
      tipo: Object.hasOwn(TIPOS, a.tipo) ? a.tipo : '',
    })),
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
function quadro(rotulo, valor, aoMudar, emEdicao) {
  const conteudo = emEdicao
    ? campoNumero(valor, aoMudar, { ariaLabel: rotulo })
    : el('strong', {}, String(valor));
  return el('div', { className: 'quadro' }, conteudo, el('span', {}, rotulo));
}

function barra(chave, rotulo, emEdicao) {
  const b = ficha.barras[chave];
  const preenchimento = el('div', { className: 'preenchimento' });
  preenchimento.style.background = `var(--${chave})`;
  const desenhar = () => { preenchimento.style.width = (b.max ? (b.atual / b.max) * 100 : 0) + '%'; };
  desenhar();

  let valores = [el('span', { className: 'valor-barra' }, `${b.atual} / ${b.max}`)];
  if (emEdicao) {
    const atual = el('input', { type: 'number', value: b.atual, ariaLabel: rotulo + ' atual' });
    const max = el('input', { type: 'number', value: b.max, min: 0, ariaLabel: rotulo + ' máxima' });
    const aplicar = () => {
      b.max = Math.max(0, numero(max.value));
      b.atual = limitar(numero(atual.value), 0, b.max);
      atual.value = b.atual;
      max.value = b.max;
      desenhar();
      salvar();
    };
    atual.addEventListener('change', aplicar);
    max.addEventListener('change', aplicar);
    valores = [atual, '/', max];
  }

  const passos = [-5, -1, 1, 5].map((d) => el('button', {
    type: 'button',
    ariaLabel: `${rotulo} ${d > 0 ? '+' : ''}${d}`,
    onclick: () => {
      b.atual = limitar(b.atual + d, 0, b.max);
      renderDestaques();
      $(`[aria-label="${rotulo} ${d > 0 ? '+' : ''}${d}"]`).focus();
      salvar();
    },
  }, (d > 0 ? '+' : '−') + Math.abs(d)));

  return el('div', { className: 'barra' },
    el('div', { className: 'barra-topo' }, el('strong', {}, rotulo), ...valores),
    el('div', { className: 'trilho' }, preenchimento),
    el('div', { className: 'passos' }, ...passos));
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

function renderDestaques() {
  $('#atributos').replaceChildren(...ATRIBUTOS.map((a) =>
    quadro(a, ficha.atributos[a], (v) => { ficha.atributos[a] = v; }, editando.has('atributos'))));
  $('#barras').replaceChildren(...BARRAS.map(([chave, rotulo]) => barra(chave, rotulo, editando.has('status'))));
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

function renderLateral() {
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

/* ---------- Cartões ---------- */

/* Moldura da afinidade e poder, com o símbolo do tipo no centro. */
function iconeAtaque({ afinidade, poder, tipo }) {
  if (!afinidade || !poder || !tipo) return null;
  const descricao = `${afinidade}, poder ${poder}, ${tipo}`;
  return el('div', { className: 'icone-ataque', role: 'img', ariaLabel: descricao, title: descricao },
    el('img', { className: 'moldura', src: arquivoIcone(AFINIDADES[afinidade] + poder), alt: '' }),
    el('img', { className: 'simbolo', src: arquivoIcone(TIPOS[tipo]), alt: '' }));
}

function cartao(tipo, item, { etiqueta, extra = [], corpo, classe = '', icone = null }) {
  return el('article', { className: 'cartao ' + classe },
    el('div', { className: 'cabecalho' },
      el('div', { className: 'titulo' }, icone,
        etiqueta ? el('span', { className: 'etiqueta' }, etiqueta) : null, el('strong', {}, item.nome)),
      el('div', { className: 'acoes' },
        ...extra,
        el('button', { type: 'button', onclick: () => abrirModal(tipo, item) }, 'Editar'),
        el('button', { type: 'button', className: 'perigo', onclick: () => remover(tipo, item) }, 'Excluir'))),
    corpo ? el('p', {}, corpo) : null);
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
      etiqueta: [e.classe, e.afinidade, e.classe !== 'Base' && (e.emCorrosao ? 'Corrosão' : 'Normal')]
        .filter(Boolean).join(' · '),
      icone: molduraEgo(e),
      extra: alternar,
      corpo: e.emCorrosao ? e.corrosao : e.normal,
      classe: e.emCorrosao ? 'corrosao' : '',
    });
  }), 'Nenhum E.G.O. criado.');
}

function renderPresentes() {
  preencher('presentes', ordenar(ficha.presentes, CLASSES_PRESENTE, 'classe').map((p) =>
    cartao('presentes', p, { etiqueta: p.classe, corpo: p.descricao })), 'Nenhum presente criado.');
}

function renderHabilidades() {
  preencher('habilidades', ficha.habilidades.map((h) =>
    cartao('habilidades', h, { corpo: h.descricao })), 'Nenhuma habilidade adicionada.');
}

function renderAtaques() {
  preencher('ataques', ficha.ataques.map((a) => cartao('ataques', a, {
    etiqueta: [a.afinidade, a.poder && 'Poder ' + a.poder, a.tipo, a.dano].filter(Boolean).join(' · '),
    icone: iconeAtaque(a),
    corpo: a.descricao,
    extra: a.dano ? [el('button', {
      type: 'button',
      className: 'primario',
      onclick: () => {
        const r = rolarDano(a.dano);
        if (r) mostrarRolagem(a.nome + ' (dano)', r.dados, -1, 'Total: ' + r.total);
        else mostrarRolagem(a.nome, [], -1, 'Fórmula inválida. Use algo como 2d6+3.');
      },
    }, 'Rolar dano')] : [],
  })), 'Nenhum ataque adicionado.');
}

const RENDER = {
  resistencias: () => renderPares('resistencias'),
  fraquezas: () => renderPares('fraquezas'),
  pericias: renderPericias,
  itens: renderItens,
  egos: renderEgos,
  presentes: renderPresentes,
  habilidades: renderHabilidades,
  ataques: renderAtaques,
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
      { chave: 'normal', rotulo: 'Variação normal', tipo: 'textarea' },
      { chave: 'corrosao', rotulo: 'Variação corrosão', tipo: 'textarea' },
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
    ],
    validar: (dados) => (dados.dano.trim() && !rolarDano(dados.dano) ? 'Dano inválido. Use algo como 2d6+3.' : ''),
  },
};

let edicao = null;

/* Campo de envio de imagem, com prévia. A imagem só é guardada ao confirmar. */
function campoImagem(campo, original, foto, controles) {
  const previa = el('div', { className: 'previa' });
  const arquivo = el('input', { type: 'file', accept: 'image/*' });
  const retirar = el('button', { type: 'button' }, 'Remover imagem');
  foto.desenhar = () => {
    const dados = foto.nova ?? foto.atual;
    previa.replaceChildren(controles.afinidade
      ? molduraEgo({ afinidade: controles.afinidade.value }, dados)
      : molduraItem({}, dados));
    retirar.hidden = !dados;
  };
  obterImagem(original?.imagem).then((dados) => { foto.atual = dados; foto.desenhar(); });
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

function abrirModal(tipo, original = null) {
  const config = FORMULARIOS[tipo];
  const controles = {};
  const rotulos = {};
  $('#modalTitulo').textContent = (original ? 'Editar ' : 'Novo: ') + config.titulo;
  $('#modalErro').textContent = '';
  const foto = { nova: undefined, atual: '', ocupada: false, desenhar: () => {} };
  $('#modalConfirmar').disabled = false;
  $('#modalCampos').replaceChildren(...config.campos.map((campo) => {
    if (campo.tipo === 'imagem') return campoImagem(campo, original, foto, controles);
    let controle;
    if (campo.opcoes) controle = el('select', {}, ...campo.opcoes.map((o) => el('option', { value: o }, o)));
    else if (campo.tipo === 'textarea') controle = el('textarea', {});
    else controle = el('input', { type: campo.tipo || 'text', required: !!campo.obrigatorio });
    if (campo.tipo === 'number') { controle.min = 0; controle.step = 'any'; }
    controle.name = campo.chave;
    const valor = original ? original[campo.chave] : campo.padrao;
    if (valor !== undefined && valor !== '') controle.value = valor;
    controles[campo.chave] = controle;
    rotulos[campo.chave] = rotulado(campo.rotulo, controle);
    return rotulos[campo.chave];
  }));

  if (tipo === 'egos') {
    const ajustar = () => { rotulos.corrosao.hidden = controles.classe.value === 'Base'; };
    controles.classe.addEventListener('change', ajustar);
    ajustar();
  }

  if (tipo === 'ataques') {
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

  edicao = { tipo, original, controles, foto };
  $('#modal').showModal();
}

$('#modalForm').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const { tipo, original, controles, foto } = edicao;
  if (foto.ocupada) return;
  const config = FORMULARIOS[tipo];
  const dados = {};
  config.campos.filter((c) => c.tipo !== 'imagem').forEach((c) => { dados[c.chave] = controles[c.chave].value; });
  dados.nome = dados.nome.trim();
  if (!dados.nome) { $('#modalErro').textContent = 'Informe um nome.'; return; }

  const erro = config.validar?.(dados, original);
  if (erro) { $('#modalErro').textContent = erro; return; }

  if ('peso' in dados) dados.peso = Math.max(0, numero(dados.peso));
  if (tipo === 'egos' && dados.classe === 'Base') {
    dados.corrosao = '';
    dados.emCorrosao = false;
  }

  const anterior = original?.imagem;
  if (config.campos.some((c) => c.tipo === 'imagem')) {
    if (foto.nova !== undefined) dados.imagem = foto.nova ? guardarImagem(foto.nova) : '';
    else dados.imagem = anterior || '';
  }

  if (original) Object.assign(original, dados);
  else ficha[tipo].push({ id: novoId(), ...dados });
  if (anterior !== dados.imagem) liberarImagens([anterior]);

  $('#modal').close();
  RENDER[tipo]();
  salvar();
});

$('#modalCancelar').addEventListener('click', () => $('#modal').close());

/* ---------- Gerenciamento de fichas ---------- */

function renderLista() {
  $('#listaFichas').replaceChildren(...estado.fichas.map((f) =>
    el('option', { value: f.id }, f.nome || 'Ficha sem nome')));
  $('#listaFichas').value = ficha.id;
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
  abrirFicha(nova.id);
  gravar();
}

$('#listaFichas').addEventListener('change', (e) => { abrirFicha(e.target.value); gravar(); });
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
  const usadas = [...ficha.itens, ...ficha.egos].map((x) => x.imagem);
  estado.fichas = estado.fichas.filter((f) => f !== ficha);
  liberarImagens(usadas);
  if (!estado.fichas.length) estado.fichas.push(normalizar());
  abrirFicha(estado.fichas[0].id);
  gravar();
});
$('#btnSalvar').addEventListener('click', gravar);

$('#btnExportar').addEventListener('click', async () => {
  const copia = JSON.parse(JSON.stringify(ficha));
  copia.imagens = {};
  for (const { imagem } of [...copia.itens, ...copia.egos]) {
    const dados = await obterImagem(imagem);
    if (dados) copia.imagens[imagem] = dados;
    else if (imagem && !confirm('Uma imagem não pôde ser carregada. Exportar sem ela?')) return;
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

window.App = {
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
  },

  sairNuvem() {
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
    let reabrir = removidas.includes(ficha.id);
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
  },
};

estado = carregar();
mostrarAba('pericias');
abrirFicha(estado.atual);
