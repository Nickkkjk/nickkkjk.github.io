'use strict';
/* Index de criaturas: os jogadores só leem; o administrador cria e edita as páginas.
   Cada item da página é editável e ocultável (para os jogadores) separadamente.
   Compartilha o escopo global com script.js (el, $, rotulado, campoImagem, novoId, ...). */

const RISCOS_INDICE = ['Nenhum', 'Zayin', 'Teth', 'He', 'Waw', 'Aleph'];
const COR_RISCO = { Nenhum: '#9a9a9a', Zayin: '#4dd04d', Teth: '#3aa0ff', He: '#f3d23a', Waw: '#b36bff', Aleph: '#ff4a4a' };
const TRABALHOS = [['instinto', 'Instinto'], ['analise', 'Análise'], ['conexao', 'Conexão'], ['repressao', 'Repressão']];
const ICONE_TRABALHO = { instinto: 'ui/instinto.webp', analise: 'ui/analise.webp', conexao: 'ui/conex_o.webp', repressao: 'ui/repress_o.webp' };
const LINHAS_TRABALHO = ['0', 'I', 'II', 'III'];
const CHAVES_FIXAS = ['img', 'nome', 'codigo', 'risco', 'dano', ...TRABALHOS.flatMap(([k]) => LINHAS_TRABALHO.map((_, i) => `${k}:${i}`)), 'presente', 'arma', 'traje'];
const LIMITE_IMAGEM_INDICE = 900000;

let acessoIndice = null;
const paginasIndice = new Map(); // id -> página (completa para o admin; pública para os jogadores)
const imagensIndice = new Map(); // id -> data URL
let vistaIndice = null; // null = lista; id = página aberta
const recentes = new Map(); // id -> instante da última edição local (o admin ignora o eco do servidor)

const curto = (v, n = 120) => texto(v).slice(0, n);

/* ---------- Dano de trabalho: expressão de dados ---------- */

/* Aceita dados (d20, 2d20), números, + - * /, parênteses: "(d20)*2", "2d6+3", "20". Retorna { dados, total } ou null. */
function avaliarExpressao(entrada) {
  const t = texto(entrada).toLowerCase().replace(/[\s]+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '.');
  if (!t || t.length > 60 || !/^[0-9d.+\-*/()]+$/.test(t)) return null;
  let i = 0;
  const dados = [];
  const falha = () => { throw new Error('expressão inválida'); };
  const numeroLido = () => {
    const m = /^\d+(\.\d+)?/.exec(t.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const primario = () => {
    if (t[i] === '(') {
      i++;
      const v = soma();
      if (t[i] !== ')') falha();
      i++;
      return v;
    }
    let qtd = numeroLido();
    if (t[i] === 'd') {
      i++;
      const lados = numeroLido();
      if (lados === null || !Number.isInteger(lados) || lados < 1 || lados > 1000) falha();
      if (qtd === null) qtd = 1;
      if (!Number.isInteger(qtd) || qtd < 1 || qtd > 100) falha();
      let total = 0;
      for (let k = 0; k < qtd; k++) { const r = rolar(lados); dados.push(r); total += r; }
      return total;
    }
    if (qtd === null) falha();
    return qtd;
  };
  const unario = () => {
    if (t[i] === '-') { i++; return -unario(); }
    if (t[i] === '+') { i++; return unario(); }
    return primario();
  };
  const produto = () => {
    let v = unario();
    while (t[i] === '*' || t[i] === '/') {
      const op = t[i++];
      const d = unario();
      if (op === '/' && d === 0) falha();
      v = op === '*' ? v * d : v / d;
    }
    return v;
  };
  function soma() {
    let v = produto();
    while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + produto() : v - produto();
    return v;
  }
  try {
    const total = soma();
    if (i !== t.length || !Number.isFinite(total) || Math.abs(total) > 1e7) return null;
    return { dados, total: Math.round(total * 100) / 100 };
  } catch { return null; }
}

/* ---------- Dados ---------- */

const refImagem = (r) => {
  if (!r || typeof r !== 'object' || !/^[a-z0-9-]{1,40}$/.test(texto(r.i))) return null;
  const c = r.c;
  const crop = c && typeof c === 'object' && [c.x, c.y, c.w, c.h, c.nl, c.na].every((n) => Number.isFinite(n))
    && c.w > 0 && c.h > 0 && c.nl > 0 && c.na > 0
    ? { x: c.x, y: c.y, w: c.w, h: c.h, nl: c.nl, na: c.na } : null;
  return { i: r.i, c: crop };
};

function normalizarPagina(bruta) {
  const p = bruta && typeof bruta === 'object' ? bruta : {};
  // Valores de preferência de trabalho: texto livre (antes eram números; números antigos viram texto).
  const arr4 = (v) => Array.from({ length: 4 }, (_, i) => curto(Array.isArray(v) && v[i] !== undefined && v[i] !== null ? String(v[i]) : '', 20).trim());
  const risco = (v) => (RISCOS_INDICE.includes(v) ? v : 'Nenhum');
  const ego = (e) => ({ nome: curto(e?.nome, 80), risco: risco(e?.risco), desc: curto(e?.desc ?? e?.efeito, 1500) });
  const ocultos = {};
  if (p.ocultos && typeof p.ocultos === 'object') for (const [k, v] of Object.entries(p.ocultos)) if (v === true) ocultos[curto(k, 40)] = true;
  // Antes, o tipo inteiro era oculto de uma vez: passa a valer para cada uma das 4 linhas.
  for (const [k] of TRABALHOS) {
    if (ocultos[k]) { LINHAS_TRABALHO.forEach((_, i) => { ocultos[`${k}:${i}`] = true; }); delete ocultos[k]; }
  }
  return {
    id: /^[a-z0-9-]{1,40}$/.test(texto(p.id)) ? p.id : novoId(),
    criada: numero(p.criada, 0),
    nome: curto(p.nome, 80),
    codigo: curto(p.codigo, 30),
    risco: risco(p.risco),
    img: refImagem(p.img),
    dano: { expr: curto(p.dano?.expr, 60) },
    regras: (Array.isArray(p.regras) ? p.regras : []).slice(0, 40)
      .filter((r) => r && typeof r === 'object')
      .map((r) => ({ id: /^[a-z0-9-]{1,40}$/.test(texto(r.id)) ? r.id : novoId(), texto: curto(r.texto, 1500) })),
    trabalho: Object.fromEntries(TRABALHOS.map(([k]) => [k, arr4(p.trabalho?.[k])])),
    presente: ego(p.presente),
    arma: ego(p.arma),
    traje: ego(p.traje),
    ocultos,
  };
}

const paginaNova = () => normalizarPagina({
  id: novoId(), criada: Date.now(), ocultos: Object.fromEntries(CHAVES_FIXAS.map((k) => [k, true])),
});

/* Cópia pública: só o que o administrador liberou. */
function versaoPublica(p) {
  const o = p.ocultos;
  const c = JSON.parse(JSON.stringify(p));
  if (o.img) c.img = null;
  if (o.nome) c.nome = '';
  if (o.codigo) c.codigo = '';
  if (o.risco) c.risco = 'Nenhum';
  if (o.dano) c.dano = { expr: '' };
  c.regras = c.regras.filter((r) => !o['regra:' + r.id]);
  for (const [k] of TRABALHOS) LINHAS_TRABALHO.forEach((_, i) => { if (o[`${k}:${i}`]) c.trabalho[k][i] = ''; });
  for (const k of ['presente', 'arma', 'traje']) if (o[k]) c[k] = { nome: '', risco: 'Nenhum', desc: '' };
  return c;
}

function salvarPagina(p) {
  recentes.set(p.id, Date.now());
  paginasIndice.set(p.id, p);
  acessoIndice?.salvarPagina(p.id, JSON.stringify(p), JSON.stringify(versaoPublica(p)));
}

/* ---------- Imagens ---------- */

const dadosImagemValidos = (v) => /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(texto(v)) && v.length < LIMITE_IMAGEM_INDICE;

async function lerImagemIndice(id) {
  if (!id) return '';
  if (!imagensIndice.has(id)) {
    const dados = await acessoIndice?.lerImagem(id).catch(() => '');
    if (!dadosImagemValidos(dados)) return '';
    imagensIndice.set(id, dados);
  }
  return imagensIndice.get(id);
}

/* Caixa que mostra a imagem. Em WebP animado, o recorte é aplicado por CSS (a animação continua). */
function imagemDados(dados, crop, classe = '') {
  const caixa = el('div', { className: 'ind-img ' + classe });
  if (!dados) { caixa.classList.add('vazia'); return caixa; }
  const img = el('img', { src: dados, alt: '', draggable: false });
  if (crop) {
    caixa.style.aspectRatio = `${crop.w} / ${crop.h}`;
    caixa.classList.add('recortada');
    img.style.width = (crop.nl / crop.w) * 100 + '%';
    img.style.marginLeft = -(crop.x / crop.w) * 100 + '%';
    img.style.marginTop = -(crop.y / crop.w) * 100 + '%';
  }
  caixa.append(img);
  return caixa;
}

function imagemIndice(ref, classe = '') {
  const caixa = el('div', { className: 'ind-img vazia ' + classe });
  if (!ref) return caixa;
  lerImagemIndice(ref.i).then((dados) => {
    if (dados) caixa.replaceWith(imagemDados(dados, ref.c, classe));
  });
  return caixa;
}

const idsImagensPagina = (p) => [p.img].filter(Boolean).map((r) => r.i);

function apagarImagensIndice(ids) {
  ids.forEach((id) => { imagensIndice.delete(id); acessoIndice?.excluirImagem(id); });
}

/* ---------- Edição (reaproveita a janela #modal e o recortador de imagens) ---------- */

function campoTextoIndice(rotulo, valor, { longo = false, max = 120, numero: num = false, passo = 1, min, maxNum } = {}) {
  const entrada = el(longo ? 'textarea' : 'input', { value: valor ?? '', maxLength: max });
  if (num) Object.assign(entrada, { type: 'number', step: passo });
  if (num && min !== undefined) entrada.min = min;
  if (num && maxNum !== undefined) entrada.max = maxNum;
  if (longo) entrada.rows = 4;
  return { no: rotulado(rotulo, entrada), ler: () => entrada.value, entrada };
}

function campoSelecao(rotulo, opcoes, valor, rotuloDe = (o) => o || '—') {
  const sel = el('select', {}, ...opcoes.map((o) => el('option', { value: o }, rotuloDe(o))));
  sel.value = valor;
  return { no: rotulado(rotulo, sel), ler: () => sel.value };
}

function campoFoto(rotulo, ref) {
  const foto = { nova: undefined, atual: '', ocupada: false, corteAnim: null, desenhar: () => {} };
  const no = campoImagem({ chave: 'imagem', rotulo, tipo: 'imagem' }, null, foto, {}, {
    obter: () => (ref ? lerImagemIndice(ref.i) : Promise.resolve('')),
    previa: (dados, crop) => imagemDados(dados, crop, 'previa-ind'),
    quadrado: false,
    animacao: true,
    crop: ref?.c || null,
  });
  /* Grava a imagem nova (ou apaga a antiga) e devolve a referência final. */
  const resolver = () => {
    if (foto.nova === undefined) return ref || null;
    if (ref) apagarImagensIndice([ref.i]);
    if (!foto.nova) return null;
    const id = novoId();
    imagensIndice.set(id, foto.nova);
    acessoIndice?.enviarImagem(id, foto.nova);
    return { i: id, c: foto.corteAnim || null };
  };
  return { no, foto, resolver };
}

function abrirEditorIndice(titulo, campos, aoConfirmar, extras = []) {
  $('#modalTitulo').textContent = titulo;
  $('#modalErro').textContent = '';
  $('#modalConfirmar').disabled = false;
  $('#modalExcluir').hidden = true;
  $('#modalCampos').replaceChildren(...campos.map((c) => c.no), ...extras);
  const fotos = campos.filter((c) => c.foto).map((c) => c.foto);
  window.edicaoIndice = (evento) => {
    evento.preventDefault();
    if (fotos.some((f) => f.ocupada)) return;
    const erro = aoConfirmar();
    if (erro) { $('#modalErro').textContent = erro; return; }
    $('#modal').close();
  };
  $('#modal').showModal();
}
$('#modal').addEventListener('close', () => { window.edicaoIndice = null; });

const campoRisco = (valor) => campoSelecao('Nível de risco', RISCOS_INDICE, valor, (o) => o);

function editarBloco(p, bloco) {
  const fim = () => { salvarPagina(p); desenharIndice(); };
  if (bloco === 'basico') {
    const f = campoFoto('Imagem', p.img);
    const nome = campoTextoIndice('Nome', p.nome, { max: 80 });
    const codigo = campoTextoIndice('Código (ex.: O-03-03)', p.codigo, { max: 30 });
    const risco = campoRisco(p.risco);
    abrirEditorIndice('Informações básicas', [f, nome, codigo, risco], () => {
      p.img = f.resolver(); p.nome = nome.ler().trim(); p.codigo = codigo.ler().trim(); p.risco = risco.ler(); fim();
    });
  } else if (bloco === 'dano') {
    const expr = campoTextoIndice('Dano de trabalho (ex.: d20, 2d20, (d20)*2, 20)', p.dano.expr, { max: 60 });
    abrirEditorIndice('Dano de trabalho', [expr], () => {
      const v = expr.ler().trim();
      if (v && !avaliarExpressao(v)) return 'Expressão inválida. Use dados e números com + - * / e parênteses, como 2d6+3 ou (d20)*2.';
      p.dano = { expr: v };
      fim();
    });
  } else if (bloco.startsWith('trabalho:')) {
    const [k, n] = bloco.slice(9).split(':');
    const i = Number(n);
    if (!p.trabalho[k] || !(i >= 0 && i < 4)) return;
    const nome = TRABALHOS.find(([c]) => c === k)[1];
    const linha = campoTextoIndice(`Valor da linha ${LINHAS_TRABALHO[i]}`, p.trabalho[k][i], { max: 20 });
    abrirEditorIndice(`${nome}: linha ${LINHAS_TRABALHO[i]}`, [linha], () => {
      p.trabalho[k][i] = curto(linha.ler(), 20).trim(); fim();
    });
  } else if (bloco.startsWith('regra:')) {
    const regra = p.regras.find((r) => r.id === bloco.slice(6));
    if (!regra) return;
    const t = campoTextoIndice('Regra', regra.texto, { longo: true, max: 1500 });
    const excluir = el('button', {
      type: 'button', className: 'perigo', onclick: async () => {
        if (!(await confirmar('Excluir esta regra?'))) return;
        p.regras = p.regras.filter((r) => r !== regra);
        delete p.ocultos['regra:' + regra.id];
        $('#modal').close();
        fim();
      },
    }, 'Excluir regra');
    abrirEditorIndice('Regra de gerenciamento', [t], () => { regra.texto = t.ler().trim(); fim(); }, [excluir]);
  } else if (['presente', 'arma', 'traje'].includes(bloco)) {
    const titulos = { presente: 'Presente E.G.O.', arma: 'Arma E.G.O.', traje: 'Traje E.G.O.' };
    const e = p[bloco];
    const nome = campoTextoIndice('Nome', e.nome, { max: 80 });
    const risco = campoRisco(e.risco);
    const desc = campoTextoIndice('Descrição', e.desc, { longo: true, max: 1500 });
    abrirEditorIndice(titulos[bloco], [nome, risco, desc], () => {
      p[bloco] = { nome: nome.ler().trim(), risco: risco.ler(), desc: desc.ler().trim() };
      fim();
    });
  }
}

/* ---------- Desenho da página ---------- */

const souAdmin = () => !!acessoIndice?.ehAdmin;

function ferramentas(p, chave, bloco) {
  const oculto = !!p.ocultos[chave];
  return el('span', { className: 'ind-ferr' },
    el('button', { type: 'button', title: 'Editar', ariaLabel: 'Editar', onclick: () => editarBloco(p, bloco) }, '✎'),
    el('button', {
      type: 'button', className: oculto ? 'off' : 'on', ariaLabel: oculto ? 'Oculto para os jogadores' : 'Visível para os jogadores',
      title: oculto ? 'Oculto para os jogadores (clique para mostrar)' : 'Visível para os jogadores (clique para ocultar)',
      onclick: () => { if (oculto) delete p.ocultos[chave]; else p.ocultos[chave] = true; salvarPagina(p); desenharIndice(); },
    }, oculto ? '🚫' : '👁'));
}

/* Um item da página: para jogadores, "???" quando oculto; para o administrador, sempre o conteúdo + ferramentas. */
function itemIndice(p, chave, bloco, conteudo, classe = '') {
  const oculto = !!p.ocultos[chave];
  const caixa = el('div', { className: 'ind-item ' + classe + (oculto ? ' oculto' : '') });
  if (oculto && !souAdmin()) { caixa.append(el('span', { className: 'ind-oculto' }, '???')); return caixa; }
  caixa.append(conteudo());
  if (souAdmin()) caixa.append(ferramentas(p, chave, bloco));
  return caixa;
}

const painelInd = (titulo, ...filhos) => el('section', { className: 'ind-painel' }, el('h3', {}, titulo), ...filhos);

function textoRisco(risco) {
  return el('span', { className: 'ind-risco', style: `color:${COR_RISCO[risco]}` },
    risco !== 'Nenhum' ? el('img', { src: `ui/Risk_${risco}.webp`, alt: '' }) : null, risco.toUpperCase());
}

function desenharPagina(p) {
  const it = (chave, bloco, conteudo, classe) => itemIndice(p, chave, bloco, conteudo, classe);

  const basicas = painelInd('Informações Básicas',
    it('img', 'basico', () => imagemIndice(p.img, 'principal'), 'foto'),
    it('nome', 'basico', () => el('strong', { className: 'ind-nome' }, p.nome || '(sem nome)')),
    el('div', { className: 'ind-linha' },
      it('codigo', 'basico', () => el('span', { className: 'ind-codigo' }, p.codigo || '—')),
      it('risco', 'basico', () => textoRisco(p.risco))));

  const dano = painelInd('Dano de Trabalho', it('dano', 'dano', () => {
    const resultado = el('span', { className: 'ind-rolagem', role: 'status' });
    return el('div', { className: 'ind-dano' },
      el('div', { className: 'ind-dano-linha' },
        el('code', {}, p.dano.expr || '—'),
        p.dano.expr && avaliarExpressao(p.dano.expr) ? el('button', {
          type: 'button', className: 'primario', onclick: () => {
            const r = avaliarExpressao(p.dano.expr);
            resultado.textContent = r ? (r.dados.length ? `[${r.dados.join(', ')}] = ${r.total}` : String(r.total)) : '';
          },
        }, 'Rolar') : null),
      resultado);
  }));

  const regras = painelInd('Regras de Gerenciamento',
    ...p.regras.map((r, i) => it('regra:' + r.id, 'regra:' + r.id, () =>
      el('fieldset', { className: 'ind-regra' }, el('legend', {}, 'Regra ' + (i + 1)), el('p', {}, ...formatar(r.texto))))),
    !p.regras.length && !souAdmin() ? el('p', { className: 'dica' }, 'Nenhuma regra.') : null,
    souAdmin() ? el('button', {
      type: 'button', className: 'primario', onclick: () => {
        const r = { id: novoId(), texto: '' };
        p.regras.push(r);
        p.ocultos['regra:' + r.id] = true;
        salvarPagina(p);
        desenharIndice();
        editarBloco(p, 'regra:' + r.id);
      },
    }, '+ Adicionar regra') : null);

  const preferencias = painelInd('Preferências de Trabalho', el('div', { className: 'ind-trabalhos' },
    ...TRABALHOS.map(([k, rotulo]) => el('div', { className: 'ind-trabalho' },
      el('div', { className: 'ind-trabalho-topo' }, el('img', { src: ICONE_TRABALHO[k], alt: '' }), el('h4', {}, rotulo)),
      ...LINHAS_TRABALHO.map((l, i) => it(`${k}:${i}`, `trabalho:${k}:${i}`, () =>
        el('div', { className: 'ind-lin' }, el('span', {}, l), el('b', {}, p.trabalho[k][i] || '—')), 'linha'))))));

  const painelEgo = (titulo, chave) => painelInd(titulo, it(chave, chave, () => el('div', { className: 'ind-ego' },
    textoRisco(p[chave].risco),
    el('strong', {}, p[chave].nome || '(sem nome)'),
    p[chave].desc ? el('p', {}, ...formatar(p[chave].desc)) : null)));
  const presente = painelEgo('Presente E.G.O.', 'presente');
  const arma = painelEgo('Arma E.G.O.', 'arma');
  const traje = painelEgo('Traje E.G.O.', 'traje');

  return el('div', { className: 'ind-pagina' },
    el('div', { className: 'ind-col' }, basicas, dano),
    el('div', { className: 'ind-col' }, regras, preferencias),
    el('div', { className: 'ind-col' }, presente, el('div', { className: 'ind-egos' }, arma, traje)));
}

function desenharLista() {
  const paginas = [...paginasIndice.values()].sort((a, b) => a.criada - b.criada);
  if (!paginas.length) {
    return el('p', { className: 'dica ind-vazio' }, souAdmin() ? 'Nenhuma página ainda. Use "Nova Página".' : 'Nenhuma página no Index por enquanto.');
  }
  return el('div', { className: 'ind-lista' }, ...paginas.map((p) => el('button', {
    type: 'button', className: 'ind-cartao', onclick: () => { vistaIndice = p.id; desenharIndice(); },
  },
  p.ocultos.img && !souAdmin() ? el('div', { className: 'ind-img vazia' }, el('span', { className: 'ind-oculto' }, '???')) : imagemIndice(p.img, 'cartao'),
  el('strong', {}, p.ocultos.nome && !souAdmin() ? '???' : p.nome || '(sem nome)'),
  p.ocultos.risco && !souAdmin() ? el('span', { className: 'ind-risco' }, '???') : textoRisco(p.risco))));
}

function desenharIndice() {
  if (!$('#indice').open) return;
  const pagina = vistaIndice ? paginasIndice.get(vistaIndice) : null;
  if (vistaIndice && !pagina) vistaIndice = null;
  $('#indiceVoltar').hidden = !pagina;
  $('#indiceNova').hidden = !!pagina || !souAdmin();
  $('#indiceExcluir').hidden = !pagina || !souAdmin();
  $('#indiceTitulo').textContent = pagina ? (pagina.ocultos.nome && !souAdmin() ? 'Criatura' : pagina.nome || 'Criatura') : 'Index';
  $('#indiceCorpo').replaceChildren(pagina ? desenharPagina(pagina) : desenharLista());
}

/* ---------- Botões ---------- */

$('#btnIndex').addEventListener('click', () => {
  vistaIndice = null;
  $('#indice').showModal();
  desenharIndice();
});
$('#indiceFechar').addEventListener('click', () => $('#indice').close());
$('#indiceVoltar').addEventListener('click', () => { vistaIndice = null; desenharIndice(); });
$('#indiceNova').addEventListener('click', () => {
  if (!souAdmin()) return;
  const p = paginaNova();
  salvarPagina(p);
  vistaIndice = p.id;
  desenharIndice();
  editarBloco(p, 'basico');
});
$('#indiceExcluir').addEventListener('click', async () => {
  const p = paginasIndice.get(vistaIndice);
  if (!p || !souAdmin() || !(await confirmar('Excluir esta página do Index? Isso não pode ser desfeito.', 'Excluir página'))) return;
  apagarImagensIndice(idsImagensPagina(p));
  paginasIndice.delete(p.id);
  acessoIndice.excluirPagina(p.id);
  vistaIndice = null;
  desenharIndice();
});

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarIndice(acesso) {
    acessoIndice = acesso;
    $('#avisoIndice').textContent = '';
  },

  sairIndice() {
    acessoIndice = null;
    paginasIndice.clear();
    imagensIndice.clear();
    recentes.clear();
    vistaIndice = null;
    $('#indice').close();
    $('#indiceCorpo').replaceChildren();
  },

  avisoIndice(mensagem) { $('#avisoIndice').textContent = mensagem; },

  definirIndice(documentos) {
    const vistos = new Set();
    for (const d of documentos) {
      let bruto = null;
      try { bruto = JSON.parse(d.dados); } catch { /* documento ilegível */ }
      if (!bruto) continue;
      vistos.add(d.id);
      // O administrador ignora o eco do que acabou de salvar, para não desfazer uma edição em andamento.
      if (souAdmin() && Date.now() - (recentes.get(d.id) || 0) < 4000 && paginasIndice.has(d.id)) continue;
      const pagina = normalizarPagina({ ...bruto, id: d.id });
      paginasIndice.set(d.id, pagina);
      // Presente, arma e traje não têm mais imagem: remove as antigas e regrava a página já limpa.
      const antigas = ['presente', 'arma', 'traje'].map((k) => refImagem(bruto[k]?.img)).filter(Boolean).map((r) => r.i);
      if (antigas.length && souAdmin()) { apagarImagensIndice(antigas); salvarPagina(pagina); }
    }
    for (const id of [...paginasIndice.keys()]) {
      if (!vistos.has(id) && Date.now() - (recentes.get(id) || 0) > 4000) paginasIndice.delete(id);
    }
    desenharIndice();
  },
});
