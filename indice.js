'use strict';
/* Index de criaturas: os jogadores só leem; o administrador cria e edita as páginas.
   Cada item da página é editável e ocultável (para os jogadores) separadamente.
   Compartilha o escopo global com script.js (el, $, rotulado, campoImagem, novoId, ...). */

const RISCOS_INDICE = ['Nenhum', 'Zayin', 'Teth', 'He', 'Waw', 'Aleph'];
const COR_RISCO = { Nenhum: '#9a9a9a', Zayin: '#4dd04d', Teth: '#3aa0ff', He: '#f3d23a', Waw: '#b36bff', Aleph: '#ff4a4a' };
const TIPOS_DANO = ['', 'Vermelho', 'Branco', 'Preto', 'Pálido'];
const COR_DANO = { Vermelho: '#e0393a', Branco: '#f2f2f2', Preto: '#7d5fd0', Pálido: '#3fd0d8' };
const TRABALHOS = [['instinto', 'Instinto'], ['analise', 'Análise'], ['conexao', 'Conexão'], ['repressao', 'Repressão']];
const LINHAS_TRABALHO = ['0', 'I', 'II', 'III'];
const RESISTENCIAS = [['vermelho', 'Vermelho'], ['branco', 'Branco'], ['preto', 'Preto'], ['palido', 'Pálido']];
const CHAVES_FIXAS = ['img', 'nome', 'codigo', 'risco', 'dano', 'res', 'instinto', 'analise', 'conexao', 'repressao', 'presente', 'arma', 'traje'];
const LIMITE_IMAGEM_INDICE = 900000;

let acessoIndice = null;
const paginasIndice = new Map(); // id -> página (completa para o admin; pública para os jogadores)
const imagensIndice = new Map(); // id -> data URL
let vistaIndice = null; // null = lista; id = página aberta
const recentes = new Map(); // id -> instante da última edição local (o admin ignora o eco do servidor)

const inteiro = (v, min = -9999, max = 9999) => limitar(Math.trunc(numero(v)), min, max);
const curto = (v, n = 120) => texto(v).slice(0, n);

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
  const arr4 = (v) => Array.from({ length: 4 }, (_, i) => inteiro(Array.isArray(v) ? v[i] : 0));
  const faixa = (v, a, b) => [inteiro(Array.isArray(v) ? v[0] : a, 0, 999), inteiro(Array.isArray(v) ? v[1] : b, 0, 999)];
  const risco = (v) => (RISCOS_INDICE.includes(v) ? v : 'Nenhum');
  const dano = (v) => (TIPOS_DANO.includes(v) ? v : '');
  const ocultos = {};
  if (p.ocultos && typeof p.ocultos === 'object') for (const [k, v] of Object.entries(p.ocultos)) if (v === true) ocultos[curto(k, 40)] = true;
  return {
    id: /^[a-z0-9-]{1,40}$/.test(texto(p.id)) ? p.id : novoId(),
    criada: numero(p.criada, 0),
    nome: curto(p.nome, 80),
    codigo: curto(p.codigo, 30),
    risco: risco(p.risco),
    img: refImagem(p.img),
    dano: { tipo: dano(p.dano?.tipo), min: inteiro(p.dano?.min, 0, 999), max: inteiro(p.dano?.max, 0, 999) },
    res: { bom: faixa(p.res?.bom, 8, 10), normal: faixa(p.res?.normal, 4, 7), ruim: faixa(p.res?.ruim, 0, 3) },
    regras: (Array.isArray(p.regras) ? p.regras : []).slice(0, 40)
      .filter((r) => r && typeof r === 'object')
      .map((r) => ({ id: /^[a-z0-9-]{1,40}$/.test(texto(r.id)) ? r.id : novoId(), texto: curto(r.texto, 1500) })),
    trabalho: Object.fromEntries(TRABALHOS.map(([k]) => [k, arr4(p.trabalho?.[k])])),
    presente: {
      nome: curto(p.presente?.nome, 80), parte: curto(p.presente?.parte, 60), efeito: curto(p.presente?.efeito, 800),
      prob: inteiro(p.presente?.prob, 0, 100), img: refImagem(p.presente?.img),
    },
    arma: {
      nome: curto(p.arma?.nome, 80), risco: risco(p.arma?.risco), img: refImagem(p.arma?.img), tipo: dano(p.arma?.tipo),
      dano: curto(p.arma?.dano, 30), vel: curto(p.arma?.vel, 30), alc: curto(p.arma?.alc, 30),
    },
    traje: {
      nome: curto(p.traje?.nome, 80), risco: risco(p.traje?.risco), img: refImagem(p.traje?.img),
      res: Object.fromEntries(RESISTENCIAS.map(([k]) => [k, { v: curto(p.traje?.res?.[k]?.v, 10), t: curto(p.traje?.res?.[k]?.t, 30) }])),
    },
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
  if (o.dano) c.dano = { tipo: '', min: 0, max: 0 };
  if (o.res) c.res = { bom: [0, 0], normal: [0, 0], ruim: [0, 0] };
  c.regras = c.regras.filter((r) => !o['regra:' + r.id]);
  for (const [k] of TRABALHOS) if (o[k]) c.trabalho[k] = [0, 0, 0, 0];
  if (o.presente) c.presente = { nome: '', parte: '', efeito: '', prob: 0, img: null };
  if (o.arma) c.arma = { nome: '', risco: 'Nenhum', img: null, tipo: '', dano: '', vel: '', alc: '' };
  if (o.traje) c.traje = { nome: '', risco: 'Nenhum', img: null, res: Object.fromEntries(RESISTENCIAS.map(([k]) => [k, { v: '', t: '' }])) };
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

const idsImagensPagina = (p) => [p.img, p.presente.img, p.arma.img, p.traje.img].filter(Boolean).map((r) => r.i);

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
    const tipo = campoSelecao('Tipo de dano', TIPOS_DANO, p.dano.tipo);
    const min = campoTextoIndice('Mínimo', p.dano.min, { num: true, min: 0 });
    const max = campoTextoIndice('Máximo', p.dano.max, { num: true, min: 0 });
    abrirEditorIndice('Dano de trabalho', [tipo, min, max], () => {
      p.dano = { tipo: tipo.ler(), min: inteiro(min.ler(), 0, 999), max: inteiro(max.ler(), 0, 999) }; fim();
    });
  } else if (bloco === 'res') {
    const campos = [['bom', 'Bom'], ['normal', 'Normal'], ['ruim', 'Ruim']].map(([k, r]) => ({
      k, min: campoTextoIndice(r + ' — mínimo', p.res[k][0], { num: true, min: 0 }), max: campoTextoIndice(r + ' — máximo', p.res[k][1], { num: true, min: 0 }),
    }));
    abrirEditorIndice('Faixas de resultado', campos.flatMap((c) => [c.min, c.max]), () => {
      campos.forEach((c) => { p.res[c.k] = [inteiro(c.min.ler(), 0, 999), inteiro(c.max.ler(), 0, 999)]; }); fim();
    });
  } else if (bloco.startsWith('trabalho:')) {
    const k = bloco.slice(9);
    const nome = TRABALHOS.find(([c]) => c === k)[1];
    const linhas = LINHAS_TRABALHO.map((l, i) => campoTextoIndice('Linha ' + l, p.trabalho[k][i], { num: true }));
    abrirEditorIndice('Preferência de trabalho: ' + nome, linhas, () => {
      p.trabalho[k] = linhas.map((l) => inteiro(l.ler())); fim();
    });
  } else if (bloco.startsWith('regra:')) {
    const regra = p.regras.find((r) => r.id === bloco.slice(6));
    if (!regra) return;
    const t = campoTextoIndice('Regra', regra.texto, { longo: true, max: 1500 });
    const excluir = el('button', {
      type: 'button', className: 'perigo', onclick: () => {
        if (!confirm('Excluir esta regra?')) return;
        p.regras = p.regras.filter((r) => r !== regra);
        delete p.ocultos['regra:' + regra.id];
        $('#modal').close();
        fim();
      },
    }, 'Excluir regra');
    abrirEditorIndice('Regra de gerenciamento', [t], () => { regra.texto = t.ler().trim(); fim(); }, [excluir]);
  } else if (bloco === 'presente') {
    const f = campoFoto('Imagem', p.presente.img);
    const nome = campoTextoIndice('Nome', p.presente.nome, { max: 80 });
    const parte = campoTextoIndice('Parte (ex.: Chapéu)', p.presente.parte, { max: 60 });
    const efeito = campoTextoIndice('Efeito', p.presente.efeito, { longo: true, max: 800 });
    const prob = campoTextoIndice('Probabilidade de aquisição (%)', p.presente.prob, { num: true, min: 0, maxNum: 100 });
    abrirEditorIndice('Presente E.G.O.', [f, nome, parte, efeito, prob], () => {
      p.presente = { img: f.resolver(), nome: nome.ler().trim(), parte: parte.ler().trim(), efeito: efeito.ler().trim(), prob: inteiro(prob.ler(), 0, 100) }; fim();
    });
  } else if (bloco === 'arma') {
    const f = campoFoto('Imagem', p.arma.img);
    const nome = campoTextoIndice('Nome', p.arma.nome, { max: 80 });
    const risco = campoRisco(p.arma.risco);
    const tipo = campoSelecao('Tipo de dano', TIPOS_DANO, p.arma.tipo);
    const dano = campoTextoIndice('Dano (ex.: 5-7)', p.arma.dano, { max: 30 });
    const vel = campoTextoIndice('Velocidade', p.arma.vel, { max: 30 });
    const alc = campoTextoIndice('Alcance', p.arma.alc, { max: 30 });
    abrirEditorIndice('Arma E.G.O.', [f, nome, risco, tipo, dano, vel, alc], () => {
      p.arma = { img: f.resolver(), nome: nome.ler().trim(), risco: risco.ler(), tipo: tipo.ler(), dano: dano.ler().trim(), vel: vel.ler().trim(), alc: alc.ler().trim() }; fim();
    });
  } else if (bloco === 'traje') {
    const f = campoFoto('Imagem', p.traje.img);
    const nome = campoTextoIndice('Nome', p.traje.nome, { max: 80 });
    const risco = campoRisco(p.traje.risco);
    const res = RESISTENCIAS.map(([k, r]) => ({
      k, v: campoTextoIndice(r + ' — multiplicador (ex.: 0.9)', p.traje.res[k].v, { max: 10 }),
      t: campoTextoIndice(r + ' — situação (ex.: Resistente)', p.traje.res[k].t, { max: 30 }),
    }));
    abrirEditorIndice('Traje E.G.O.', [f, nome, risco, ...res.flatMap((r) => [r.v, r.t])], () => {
      p.traje = {
        img: f.resolver(), nome: nome.ler().trim(), risco: risco.ler(),
        res: Object.fromEntries(res.map((r) => [r.k, { v: r.v.ler().trim(), t: r.t.ler().trim() }])),
      };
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
const faixaTexto = ([a, b]) => `${a} - ${b}`;
const seloTipo = (tipo) => (tipo ? el('span', { className: 'ind-tipo' }, el('i', { style: `background:${COR_DANO[tipo]}` }), tipo) : el('span', { className: 'ind-tipo' }, '—'));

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

  const dano = painelInd('Dano de Trabalho', it('dano', 'dano', () => el('div', { className: 'ind-dano' },
    seloTipo(p.dano.tipo), el('span', {}, faixaTexto([p.dano.min, p.dano.max])))));

  const resultados = painelInd('Faixas de Resultado', it('res', 'res', () => el('ul', { className: 'ind-resultados' },
    ...[['bom', 'Bom', '#4dd04d'], ['normal', 'Normal', '#f3d23a'], ['ruim', 'Ruim', '#ff4a4a']].map(([k, r, cor]) =>
      el('li', { style: `color:${cor}` }, el('span', {}, r), el('b', {}, faixaTexto(p.res[k])))))));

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
    ...TRABALHOS.map(([k, rotulo]) => it(k, 'trabalho:' + k, () => el('div', { className: 'ind-trabalho' },
      el('h4', {}, rotulo),
      el('ul', {}, ...LINHAS_TRABALHO.map((l, i) => el('li', {}, el('span', {}, l), el('b', {}, String(p.trabalho[k][i])))))), 'trabalho'))));

  const presente = painelInd('Presente E.G.O.', it('presente', 'presente', () => el('div', { className: 'ind-presente' },
    imagemIndice(p.presente.img, 'mini'),
    el('div', {},
      el('strong', {}, p.presente.nome || '(sem nome)'),
      p.presente.parte ? el('span', {}, p.presente.parte) : null,
      p.presente.efeito ? el('p', {}, ...formatar(p.presente.efeito)) : null,
      el('em', {}, `Probabilidade de aquisição: ${p.presente.prob}%`)))));

  const arma = painelInd('Arma E.G.O.', it('arma', 'arma', () => el('div', { className: 'ind-ego' },
    imagemIndice(p.arma.img, 'ego'),
    textoRisco(p.arma.risco),
    el('strong', {}, p.arma.nome || '(sem nome)'),
    el('dl', {},
      el('dt', {}, 'Tipo'), el('dd', {}, seloTipo(p.arma.tipo)),
      el('dt', {}, 'Dano'), el('dd', {}, p.arma.dano || '—'),
      el('dt', {}, 'Velocidade'), el('dd', {}, p.arma.vel || '—'),
      el('dt', {}, 'Alcance'), el('dd', {}, p.arma.alc || '—')))));

  const traje = painelInd('Traje E.G.O.', it('traje', 'traje', () => el('div', { className: 'ind-ego' },
    imagemIndice(p.traje.img, 'ego'),
    textoRisco(p.traje.risco),
    el('strong', {}, p.traje.nome || '(sem nome)'),
    el('dl', {}, ...RESISTENCIAS.flatMap(([k, r]) => [
      el('dt', { style: `color:${COR_DANO[r]}` }, r + (p.traje.res[k].v ? ` (${p.traje.res[k].v})` : '')),
      el('dd', {}, p.traje.res[k].t || '—')])))));

  return el('div', { className: 'ind-pagina' },
    el('div', { className: 'ind-col' }, basicas, dano, resultados),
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
$('#indiceExcluir').addEventListener('click', () => {
  const p = paginasIndice.get(vistaIndice);
  if (!p || !souAdmin() || !confirm('Excluir esta página do Index? Isso não pode ser desfeito.')) return;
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
      paginasIndice.set(d.id, normalizarPagina({ ...bruto, id: d.id }));
    }
    for (const id of [...paginasIndice.keys()]) {
      if (!vistos.has(id) && Date.now() - (recentes.get(id) || 0) > 4000) paginasIndice.delete(id);
    }
    desenharIndice();
  },
});
