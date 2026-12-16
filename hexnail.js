'use strict';
/* Hex Nail: minigame em que o jogador controla uma "alma" (círculo vermelho = hitbox) dentro de uma arena,
   desviando de ataques, como nas lutas de Undertale. As "cenas" são arquivos em hexnail/ (ver hexnail/LEIA-ME.txt)
   e só são baixadas (JSON, imagens, vídeos e sons) quando alguém vai jogá-las.
   Compartilha o escopo global com script.js e minigames.js (el, $, tela, botao, abrirJanela, encerrar, sessao, mg...). */

const HX_W = 1280;
const HX_H = 720;
const HX_RAIO = 9; // raio da alma (a hitbox do jogador)
const HX_PASTA = 'hexnail/';
const HX_CHAVE_FEITAS = 'limbus.hx.feitas';
const HX_FACILIDADES = {
  linear: (t) => t,
  suave: (t) => t * t * (3 - 2 * t),
  entra: (t) => t * t,
  sai: (t) => 1 - (1 - t) * (1 - t),
  degrau: () => 0,
};
const HX_ROTULO_FACILIDADE = { linear: 'Linear', suave: 'Suave', entra: 'Acelera', sai: 'Desacelera', degrau: 'Degrau (salta)' };
const HX_PROPS = { x: 'X', y: 'Y', w: 'Largura', h: 'Altura', rot: 'Rotação (°)', alpha: 'Opacidade (0 a 1)', vol: 'Volume (0 a 1)', dano: 'Dano' };
const HX_EXT_VIDEO = ['mp4', 'webm', 'ogv', 'mov', 'm4v'];
const HX_EXT_IMAGEM = ['png', 'apng', 'gif', 'webp', 'jpg', 'jpeg', 'avif', 'svg', 'bmp'];
const HX_EXT_SOM = ['mp3', 'ogg', 'wav', 'm4a', 'flac', 'opus', 'aac'];
const hxExt = (nome) => String(nome || '').split('?')[0].split('.').pop().toLowerCase();
const hxEhVideo = (nome) => HX_EXT_VIDEO.includes(hxExt(nome));

/* ---------- Dados da cena ---------- */

const hxNum = (v, padrao) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? padrao : Number(v));
const hxArquivoSeguro = (a) => typeof a === 'string' && a.length > 0 && a.length < 200 && !a.includes('..') && !/^[a-z]+:|^\/|\\|[?*"<>|\u0000-\u001f]/i.test(a);

/* Propriedades que cada tipo de item pode animar. */
function hxPropsDe(item) {
  if (item.tipo === 'arena') return ['x', 'y', 'w', 'h', 'alpha'];
  if (item.tipo === 'som') return ['vol'];
  const lista = ['x', 'y', 'w', 'h', 'rot', 'alpha'];
  if (item.tipo === 'imagem' && hxEhVideo(item.arquivo)) lista.push('vol');
  if (item.hit === 'dano') lista.push('dano');
  return lista;
}

function hxNormalizarItem(b, tipo, indice) {
  b = b && typeof b === 'object' ? b : {};
  const arena = tipo === 'arena';
  const item = {
    id: typeof b.id === 'string' && b.id ? b.id.slice(0, 40) : 'e' + indice,
    nome: String(b.nome || (arena ? 'Arena' : tipo === 'imagem' ? 'Imagem' : tipo === 'hitbox' ? 'Hitbox' : 'Som')).slice(0, 60),
    tipo,
    x: hxNum(b.x, HX_W / 2),
    y: hxNum(b.y, HX_H / 2),
    w: Math.max(1, hxNum(b.w, arena ? 300 : tipo === 'som' ? 0 : 100)),
    h: Math.max(1, hxNum(b.h, arena ? 300 : tipo === 'som' ? 0 : 100)),
    rot: hxNum(b.rot, 0),
    alpha: limitar(hxNum(b.alpha, 1), 0, 1),
    vol: limitar(hxNum(b.vol, 1), 0, 1),
    dano: Math.max(0, hxNum(b.dano, 3)),
    kf: {},
  };
  if (!arena) {
    item.arquivo = hxArquivoSeguro(b.arquivo) ? b.arquivo : '';
    item.ini = Math.max(0, hxNum(b.ini, 0));
    item.fim = Math.max(item.ini, hxNum(b.fim, 9999));
    item.loop = b.loop === true;
    item.camada = b.camada === 'fundo' ? 'fundo' : 'frente';
    item.hit = tipo === 'som' ? 'nenhuma' : ['nenhuma', 'dano', 'solido'].includes(b.hit) ? b.hit : tipo === 'hitbox' ? 'dano' : 'nenhuma';
    item.forma = b.forma === 'elipse' ? 'elipse' : 'retangulo';
    item.hitEsc = limitar(hxNum(b.hitEsc, 0.8), 0.05, 3);
    item.cor = /^#[0-9a-f]{6}$/i.test(b.cor) ? b.cor : '#ff3030';
    item.visivel = b.visivel !== false;
  }
  const permitidas = new Set(['x', 'y', 'w', 'h', 'rot', 'alpha', 'vol', 'dano']);
  for (const [prop, lista] of Object.entries(b.kf && typeof b.kf === 'object' ? b.kf : {})) {
    if (!permitidas.has(prop) || !Array.isArray(lista)) continue;
    item.kf[prop] = lista.slice(0, 500)
      .map((k) => ({ t: Math.max(0, hxNum(k?.t, 0)), v: hxNum(k?.v, 0), e: Object.hasOwn(HX_FACILIDADES, k?.e) ? k.e : 'linear' }))
      .sort((a, c) => a.t - c.t);
    if (!item.kf[prop].length) delete item.kf[prop];
  }
  return item;
}

function hxNormalizar(bruto) {
  bruto = bruto && typeof bruto === 'object' ? bruto : {};
  const cena = {
    versao: 1,
    nome: String(bruto.nome || 'Cena sem nome').slice(0, 80),
    descricao: String(bruto.descricao || '').slice(0, 300),
    duracao: limitar(hxNum(bruto.duracao, 20), 1, 600),
    vida: limitar(Math.trunc(hxNum(bruto.vida, 20)), 1, 999),
    velocidade: limitar(hxNum(bruto.velocidade, 260), 40, 1200),
    invul: limitar(hxNum(bruto.invul, 1), 0, 10),
    arena: hxNormalizarItem(bruto.arena, 'arena', 0),
    elementos: [],
  };
  const usados = new Set();
  (Array.isArray(bruto.elementos) ? bruto.elementos : []).slice(0, 300).forEach((e, i) => {
    if (!['imagem', 'hitbox', 'som'].includes(e?.tipo)) return;
    const item = hxNormalizarItem(e, e.tipo, i + 1);
    while (usados.has(item.id)) item.id += 'x';
    usados.add(item.id);
    cena.elementos.push(item);
  });
  return cena;
}

function hxValor(item, prop, t) {
  const k = item.kf?.[prop];
  if (!k?.length) return item[prop];
  if (t <= k[0].t) return k[0].v;
  for (let i = 0; i < k.length - 1; i++) {
    if (t < k[i + 1].t) {
      const f = (t - k[i].t) / Math.max(1e-9, k[i + 1].t - k[i].t);
      return k[i].v + (k[i + 1].v - k[i].v) * HX_FACILIDADES[k[i].e || 'linear'](f);
    }
  }
  return k[k.length - 1].v;
}

const hxAtivo = (item, t) => item.tipo === 'arena' || (t >= item.ini && t < item.fim);

/* ---------- Palco (usado pelo jogo e pelo editor) ---------- */

const hxUrlSegura = (base, arquivo) => base + arquivo.split('/').map(encodeURIComponent).join('/');

/* ctx.urlDe(item) devolve o endereço da mídia (ou '' se ainda não existe). */
function hxMontarPalco(cena, ctx) {
  const raiz = el('div', { className: 'hx-palco' });
  const quadro = el('div', { className: 'hx-quadro' });
  raiz.append(quadro);
  const arena = el('div', { className: 'hx-arena' });
  quadro.append(arena);
  const nos = [];
  cena.elementos.forEach((item, i) => {
    const e = { item, no: null, midia: null, ativa: false };
    if (item.tipo === 'som') {
      const a = new Audio();
      a.preload = 'auto';
      const url = ctx.urlDe(item);
      if (url) a.src = url;
      a.loop = item.loop;
      e.midia = a;
    } else {
      const no = el('div', { className: 'hx-item hx-' + item.tipo });
      no.dataset.id = item.id;
      no.style.zIndex = String((item.camada === 'fundo' ? 10 : 2000) + i);
      if (item.tipo === 'imagem') {
        const url = ctx.urlDe(item);
        if (url && hxEhVideo(item.arquivo)) {
          const v = el('video', { muted: false, playsInline: true, loop: item.loop, preload: 'auto' });
          v.src = url;
          no.append(v);
          e.midia = v;
        } else if (url) {
          const im = el('img', { alt: '', draggable: false });
          im.src = url;
          no.append(im);
        } else if (ctx.editor) no.classList.add('sem-arquivo');
      }
      quadro.append(no);
      e.no = no;
    }
    nos.push(e);
  });
  return { raiz, quadro, arena, nos, cena };
}

function hxEscalar(palco) {
  const p = palco.raiz;
  const k = Math.min(p.clientWidth / HX_W, p.clientHeight / HX_H) || 1;
  palco.k = k;
  palco.quadro.style.transform = `translate(-50%, -50%) scale(${k})`;
}

/* Posiciona tudo no instante t. "tocando" liga o som e o vídeo; sem ele, o vídeo só mostra o quadro de t. */
function hxAtualizarPalco(palco, t, tocando, seek, volGlobal = 1) {
  const { cena } = palco;
  const ar = cena.arena;
  const ax = hxValor(ar, 'x', t);
  const ay = hxValor(ar, 'y', t);
  const aw = Math.max(1, hxValor(ar, 'w', t));
  const ah = Math.max(1, hxValor(ar, 'h', t));
  Object.assign(palco.arena.style, { width: aw + 'px', height: ah + 'px', transform: `translate(${ax - aw / 2}px, ${ay - ah / 2}px)`, opacity: String(limitar(hxValor(ar, 'alpha', t), 0, 1)) });
  for (const e of palco.nos) {
    const it = e.item;
    const ativo = hxAtivo(it, t);
    const vol = limitar(hxValor(it, 'vol', t), 0, 1) * volGlobal;
    if (e.midia) {
      e.midia.volume = limitar(vol, 0, 1);
      const dur = e.midia.duration;
      const rel = Math.max(0, t - it.ini);
      const alvo = Number.isFinite(dur) && dur > 0 ? (it.loop ? rel % dur : Math.min(rel, dur)) : rel;
      if (!ativo) {
        if (!e.midia.paused) e.midia.pause();
      } else if (tocando) {
        if (!e.ativa || seek) { try { e.midia.currentTime = alvo; } catch { /* ainda sem metadados */ } }
        if (e.midia.paused) e.midia.play().catch(() => {});
      } else {
        if (!e.midia.paused) e.midia.pause();
        if (seek || e.ativa !== ativo) { try { e.midia.currentTime = alvo; } catch { /* ainda sem metadados */ } }
      }
    }
    e.ativa = ativo;
    if (!e.no) continue;
    e.no.style.display = ativo ? '' : 'none';
    if (!ativo) continue;
    const w = Math.max(1, hxValor(it, 'w', t));
    const h = Math.max(1, hxValor(it, 'h', t));
    const x = hxValor(it, 'x', t);
    const y = hxValor(it, 'y', t);
    e.no.style.width = w + 'px';
    e.no.style.height = h + 'px';
    e.no.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${hxValor(it, 'rot', t)}deg)`;
    const a = limitar(hxValor(it, 'alpha', t), 0, 1);
    if (it.tipo === 'hitbox') {
      e.no.style.opacity = it.visivel ? String(a) : '0';
      e.no.style.background = it.hit === 'solido' ? 'rgba(80,140,255,.35)' : hxRgba(it.cor, 0.55);
      e.no.style.borderColor = it.hit === 'solido' ? '#6fa3ff' : it.cor;
      e.no.style.borderRadius = it.forma === 'elipse' ? '50%' : '0';
    } else e.no.style.opacity = String(a);
  }
}

const hxRgba = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;

function hxParar(palco) {
  for (const e of palco?.nos || []) {
    if (e.midia) { e.midia.pause(); e.midia.removeAttribute('src'); e.midia.load(); }
  }
}

/* ---------- Colisão ---------- */

/* Formas de hitbox ativas no instante t: { x, y, hw, hh, rot, forma, modo, dano }. */
function hxFormas(cena, t) {
  const formas = [];
  for (const it of cena.elementos) {
    if (it.tipo === 'som' || it.hit === 'nenhuma' || !hxAtivo(it, t)) continue;
    const esc = it.tipo === 'hitbox' ? 1 : it.hitEsc;
    formas.push({
      x: hxValor(it, 'x', t), y: hxValor(it, 'y', t),
      hw: Math.max(0.5, (hxValor(it, 'w', t) * esc) / 2), hh: Math.max(0.5, (hxValor(it, 'h', t) * esc) / 2),
      rot: hxValor(it, 'rot', t), forma: it.forma, modo: it.hit,
      dano: it.hit === 'dano' ? Math.max(0, hxValor(it, 'dano', t)) : 0,
    });
  }
  return formas;
}

/* Se o círculo (px, py, r) toca a forma, devolve a posição para onde ele seria empurrado; senão null. */
function hxEmpurrao(g, px, py, r) {
  const rad = (g.rot * Math.PI) / 180;
  const co = Math.cos(rad);
  const si = Math.sin(rad);
  const dx = px - g.x;
  const dy = py - g.y;
  const lx = dx * co + dy * si;
  const ly = -dx * si + dy * co;
  let nx;
  let ny;
  if (g.forma === 'elipse') {
    const a = g.hw + r;
    const b = g.hh + r;
    const q = (lx / a) ** 2 + (ly / b) ** 2;
    if (q >= 1) return null;
    if (q < 1e-9) { nx = a; ny = 0; } else { const s = 1 / Math.sqrt(q); nx = lx * s; ny = ly * s; }
  } else {
    const cx = limitar(lx, -g.hw, g.hw);
    const cy = limitar(ly, -g.hh, g.hh);
    const ddx = lx - cx;
    const ddy = ly - cy;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 >= r * r) return null;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = cx + (ddx / d) * r; ny = cy + (ddy / d) * r; }
    else if (g.hw - Math.abs(lx) < g.hh - Math.abs(ly)) { nx = (lx >= 0 ? 1 : -1) * (g.hw + r); ny = ly; }
    else { nx = lx; ny = (ly >= 0 ? 1 : -1) * (g.hh + r); }
  }
  return { x: g.x + nx * co - ny * si, y: g.y + nx * si + ny * co };
}

/* ---------- Carregamento ---------- */

const hxCaminhoCena = (id) => HX_PASTA + id.split('/').map(encodeURIComponent).join('/');
const hxBaseDe = (id) => HX_PASTA + id.split('/').slice(0, -1).map((p) => encodeURIComponent(p) + '/').join('');

async function hxLerLista() {
  const r = await fetch(HX_PASTA + 'lista.txt', { cache: 'no-cache' });
  if (!r.ok) throw new Error('lista');
  return (await r.text()).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [id, nome, descricao] = l.split('|').map((x) => x.trim());
    return { id, nome: nome || id, descricao: descricao || '' };
  }).filter((c) => caminhoSeguro(c.id));
}

/* Baixa o JSON da cena e todos os arquivos que ela usa (só agora, na hora de jogar). */
async function hxBaixarCena(id, aoProgresso) {
  const r = await fetch(hxCaminhoCena(id), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Cena "${id}" não encontrada.`);
  let bruto;
  try { bruto = await r.json(); } catch { throw new Error(`A cena "${id}" não é um JSON válido.`); }
  const cena = hxNormalizar(bruto);
  const base = hxBaseDe(id);
  const arquivos = [...new Set(cena.elementos.map((e) => e.arquivo).filter(Boolean))];
  const urls = new Map();
  const faltando = [];
  let feitos = 0;
  await Promise.all(arquivos.map(async (a) => {
    try {
      const res = await fetch(hxUrlSegura(base, a), { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      urls.set(a, URL.createObjectURL(await res.blob()));
    } catch { faltando.push(a); }
    feitos += 1;
    aoProgresso?.(feitos, arquivos.length);
  }));
  return { cena, urls, faltando, id };
}

/* ---------- Jogo ---------- */

const hxFeitas = () => new Set(lerLocal(HX_CHAVE_FEITAS, []));

function hxLimpar() {
  const h = sessao?.hex;
  if (!h) return;
  cancelAnimationFrame(h.raf);
  document.removeEventListener('keydown', h.aoTecla, true);
  document.removeEventListener('keyup', h.aoSoltar, true);
  window.removeEventListener('blur', h.aoPerderFoco);
  window.removeEventListener('resize', h.aoRedimensionar);
  hxDescartarCena(h);
  h.palcoRaiz?.remove();
}

function hxDescartarCena(h) {
  hxParar(h.palco);
  for (const u of h.urls?.values() || []) URL.revokeObjectURL(u);
  h.urls = null;
  h.palco?.raiz.remove();
  h.palco = null;
  h.jogo = null;
}

function hxAbrir() {
  if (mg.bloqueado && !mg.acesso?.ehAdmin) return;
  abrirJanela(false);
  hxIniciarSessao();
  hxTelaSelecao();
}

function hxIniciarSessao(forcado = null) {
  const s = sessao;
  const h = {
    ids: [], i: 0, forcado, resultados: [], palco: null, urls: null, jogo: null, raf: 0, teclas: new Set(),
    palcoRaiz: el('div', { className: 'hx-raiz' }),
  };
  s.hex = h;
  s.fase = 'hex';
  mgDlg.insertBefore(h.palcoRaiz, mgCamada);
  h.aoTecla = (e) => {
    if (sessao !== s || !h.jogo) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      h.teclas.add(e.code);
      e.preventDefault();
    }
  };
  h.aoSoltar = (e) => { h.teclas.delete(e.code); };
  h.aoPerderFoco = () => { h.teclas.clear(); if (h.jogo?.fase === 'jogando') hxPausar(); };
  h.aoRedimensionar = () => { if (h.palco) hxEscalar(h.palco); };
  document.addEventListener('keydown', h.aoTecla, true);
  document.addEventListener('keyup', h.aoSoltar, true);
  window.addEventListener('blur', h.aoPerderFoco);
  window.addEventListener('resize', h.aoRedimensionar);
  return h;
}

async function hxTelaSelecao() {
  const s = sessao;
  const h = s?.hex;
  if (!h) return;
  hxDescartarCena(h);
  s.fase = 'hex';
  tela(el('h2', {}, 'Hex Nail'), el('p', {}, 'Carregando lista de cenas…'));
  let lista = [];
  let erro = '';
  try { lista = await hxLerLista(); } catch { erro = 'Não foi possível ler hexnail/lista.txt. Confira se a pasta "hexnail" foi publicada.'; }
  if (sessao !== s) return;
  const feitas = hxFeitas();
  const marcadas = new Set(h.marcadas || []);
  const caixas = lista.map((c) => {
    const caixa = el('input', { type: 'checkbox', checked: marcadas.has(c.id), ariaLabel: c.nome });
    caixa.addEventListener('change', () => { if (caixa.checked) marcadas.add(c.id); else marcadas.delete(c.id); h.marcadas = [...marcadas]; contar(); });
    return { c, caixa };
  });
  const iniciar = botao('Treinar selecionadas', () => hxComecarSequencia(lista.filter((c) => marcadas.has(c.id)).map((c) => c.id)), 'primario');
  const contar = () => { iniciar.disabled = !marcadas.size; iniciar.textContent = marcadas.size ? `Treinar selecionadas (${marcadas.size})` : 'Treinar selecionadas'; };
  contar();
  const admin = !!mg.acesso?.ehAdmin;
  tela(
    el('img', { className: 'mg-banner', src: 'ui/hexnail.webp', alt: '' }),
    el('h2', {}, 'Hex Nail'),
    el('p', { className: 'dica' }, 'Mova a alma (círculo vermelho) com WASD ou as setas. Segure Shift para ir mais devagar. Esc pausa. Marque quantas cenas quiser.'),
    erro ? el('p', { className: 'mg-erro' }, erro) : null,
    !erro && !lista.length ? el('p', { className: 'dica' }, 'Nenhuma cena na lista ainda.') : null,
    el('div', { className: 'mg-musicas' }, ...caixas.map(({ c, caixa }) => el('label', { className: 'mg-musica hx-cena' }, caixa,
      el('div', { className: 'info' }, el('strong', {}, c.nome), el('small', {}, (feitas.has(c.id) ? '✓ já superada' : '') + (c.descricao ? (feitas.has(c.id) ? ' · ' : '') + c.descricao : '') || ' '))))),
    el('div', { className: 'botoes' },
      botao('Todas', () => { lista.forEach((c) => marcadas.add(c.id)); caixas.forEach((x) => { x.caixa.checked = true; }); h.marcadas = [...marcadas]; contar(); }),
      botao('Nenhuma', () => { marcadas.clear(); caixas.forEach((x) => { x.caixa.checked = false; }); h.marcadas = []; contar(); }),
      iniciar),
    el('div', { className: 'botoes' }, admin ? botao('Editor de cenas', () => { encerrar(true); hxEditorAbrir(); }) : null, fecharTopo()),
  );
}

function hxComecarSequencia(ids) {
  const h = sessao?.hex;
  if (!h || !ids.length) return;
  h.ids = ids;
  h.i = 0;
  h.resultados = [];
  hxPrepararCena();
}

async function hxPrepararCena() {
  const s = sessao;
  const h = s?.hex;
  if (!h) return;
  hxDescartarCena(h);
  const id = h.ids[h.i];
  s.fase = 'hex-carregando';
  tela(el('h2', {}, 'Carregando…'), el('p', { id: 'hxProgresso' }, `Baixando a cena ${h.i + 1} de ${h.ids.length} e seus arquivos.`));
  try {
    const dados = h.teste
      ? { cena: hxNormalizar(JSON.parse(h.teste.json)), urls: new Map(), faltando: [] } // teste vindo do editor
      : await hxBaixarCena(id, (n, total) => { const p = $('#hxProgresso'); if (p) p.textContent = `Baixando arquivos… ${n}/${total}`; });
    if (sessao !== s) { for (const u of dados.urls.values()) URL.revokeObjectURL(u); return; }
    h.urls = dados.urls;
    h.cena = dados.cena;
    h.faltando = dados.faltando;
    h.palco = hxMontarPalco(dados.cena, { urlDe: h.teste ? h.teste.urlDe : (it) => h.urls.get(it.arquivo) || '' });
    h.palcoRaiz.replaceChildren(h.palco.raiz);
    hxEscalar(h.palco);
    hxAtualizarPalco(h.palco, 0, false, true);
    hxTelaPronto();
  } catch (erro) {
    if (sessao !== s) return;
    telaMensagem('Não foi possível carregar', erro.message || 'Erro desconhecido.',
      s.travado ? botao('Pular cena', () => hxRegistrar(false, true)) : botao('Voltar', hxTelaSelecao));
  }
}

function hxTelaPronto() {
  const s = sessao;
  const h = s.hex;
  const c = h.cena;
  s.fase = 'hex-pronto';
  tela(
    el('h2', {}, c.nome),
    el('p', { className: 'dica' }, `Cena ${h.i + 1} de ${h.ids.length} · ${Math.round(c.duracao)} s · vida ${c.vida}`),
    c.descricao ? el('p', {}, c.descricao) : null,
    h.faltando.length ? el('p', { className: 'mg-erro' }, `Arquivos não encontrados: ${h.faltando.slice(0, 4).join(', ')}${h.faltando.length > 4 ? '…' : ''}`) : null,
    s.travado ? el('p', {}, 'O administrador pediu que você faça estas cenas. A janela só fecha depois que terminar.') : null,
    el('p', { className: 'dica' }, 'WASD ou setas movem a alma. Shift = devagar. Esc = pausa.'),
    el('div', { className: 'botoes' },
      botao('Começar', hxComecarCena, 'primario'),
      s.travado ? null : botao(h.teste ? 'Voltar ao editor' : 'Voltar', h.teste ? () => encerrar(true) : hxTelaSelecao)),
  );
}

function hxComecarCena() {
  const s = sessao;
  const h = s.hex;
  const c = h.cena;
  mgCamada.replaceChildren();
  const centro = el('img', { className: 'hx-alma-centro', src: 'ui/jogadorcentro.png', alt: '' });
  const alma = el('div', { className: 'hx-alma' }, el('img', { className: 'hx-alma-base', src: 'ui/jogadorbase.png', alt: '' }), centro);
  const hud = el('div', { className: 'hx-hud' },
    el('div', { className: 'hx-vida' }, el('span', { className: 'hx-vida-txt' }), el('div', { className: 'hx-barra' }, el('div', { className: 'hx-barra-cheia' }))),
    el('div', { className: 'hx-tempo' }));
  const pausaBtn = botao('⏸ Pausar', hxPausar);
  pausaBtn.className = 'hx-pausa';
  h.palco.quadro.append(alma);
  h.palco.raiz.append(hud, pausaBtn);
  const ar = c.arena;
  h.jogo = {
    fase: 'jogando', t: 0, hp: c.vida, x: hxValor(ar, 'x', 0), y: hxValor(ar, 'y', 0), invul: 0.6, alma, centro, dirX: 0, dirY: 0, hud,
    txtVida: hud.querySelector('.hx-vida-txt'), cheia: hud.querySelector('.hx-barra-cheia'), txtTempo: hud.querySelector('.hx-tempo'),
  };
  s.fase = 'hex-jogando';
  h.ultimo = performance.now();
  hxDesenhar(h);
  h.raf = requestAnimationFrame(hxQuadro);
}

function hxQuadro(agora) {
  const s = sessao;
  const h = s?.hex;
  if (!h?.jogo) return;
  h.raf = requestAnimationFrame(hxQuadro);
  const dt = Math.min(0.05, Math.max(0, (agora - h.ultimo) / 1000));
  h.ultimo = agora;
  if (h.jogo.fase === 'jogando') hxPasso(h, dt);
}

function hxPasso(h, dt) {
  const j = h.jogo;
  const c = h.cena;
  j.t += dt;
  const k = h.teclas;
  let vx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  let vy = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
  const norma = Math.hypot(vx, vy);
  if (norma) {
    const vel = c.velocidade * (k.has('ShiftLeft') || k.has('ShiftRight') ? 0.4 : 1);
    vx = (vx / norma) * vel * dt;
    vy = (vy / norma) * vel * dt;
  }
  j.x += vx;
  j.y += vy;
  if (norma) { j.dirX += (vx / dt / c.velocidade - j.dirX) * Math.min(1, dt * 18); j.dirY += (vy / dt / c.velocidade - j.dirY) * Math.min(1, dt * 18); }
  else { j.dirX *= Math.max(0, 1 - dt * 10); j.dirY *= Math.max(0, 1 - dt * 10); }
  const formas = hxFormas(c, j.t);
  for (let volta = 0; volta < 3; volta++) {
    for (const f of formas) {
      if (f.modo !== 'solido') continue;
      const p = hxEmpurrao(f, j.x, j.y, HX_RAIO);
      if (p) { j.x = p.x; j.y = p.y; }
    }
    hxPrenderNaArena(c, j);
  }
  j.invul = Math.max(0, j.invul - dt);
  if (!j.invul) {
    let dano = 0;
    for (const f of formas) if (f.modo === 'dano' && f.dano > 0 && hxEmpurrao(f, j.x, j.y, HX_RAIO)) dano = Math.max(dano, f.dano);
    if (dano) {
      j.hp = Math.max(0, j.hp - dano);
      j.invul = c.invul;
      j.golpe = performance.now();
    }
  }
  hxDesenhar(h);
  if (j.hp <= 0) hxFim(false);
  else if (j.t >= c.duracao) hxFim(true);
}

function hxPrenderNaArena(c, j) {
  const ar = c.arena;
  const ax = hxValor(ar, 'x', j.t);
  const ay = hxValor(ar, 'y', j.t);
  const hw = Math.max(0, hxValor(ar, 'w', j.t) / 2 - HX_RAIO);
  const hh = Math.max(0, hxValor(ar, 'h', j.t) / 2 - HX_RAIO);
  j.x = limitar(j.x, ax - hw, ax + hw);
  j.y = limitar(j.y, ay - hh, ay + hh);
}

function hxDesenhar(h) {
  const j = h.jogo;
  hxAtualizarPalco(h.palco, j.t, j.fase === 'jogando', false, volumeDe('minigames'));
  j.alma.style.transform = `translate(${j.x - HX_RAIO}px, ${j.y - HX_RAIO}px)`;
  j.centro.style.transform = `translate(${j.dirX * 5.5}px, ${j.dirY * 5.5}px)`;
  j.alma.classList.toggle('piscando', j.invul > 0 && Math.floor(j.invul * 10) % 2 === 0);
  j.txtVida.textContent = `HP ${Math.ceil(j.hp)} / ${h.cena.vida}`;
  j.cheia.style.width = (100 * j.hp) / h.cena.vida + '%';
  j.txtTempo.textContent = `${Math.max(0, h.cena.duracao - j.t).toFixed(1)} s`;
}

function hxPausar() {
  const s = sessao;
  const h = s?.hex;
  const j = h?.jogo;
  if (!j || j.fase !== 'jogando') return;
  j.fase = 'pausa';
  s.fase = 'hex-pausa';
  h.teclas.clear();
  hxAtualizarPalco(h.palco, j.t, false, false, volumeDe('minigames'));
  tela(
    el('h2', {}, 'Pausado'),
    el('div', { className: 'botoes' },
      botao('Continuar', hxRetomar, 'primario'),
      s.travado ? null : botao('Sair para a lista', hxTelaSelecao)));
}

function hxRetomar() {
  const s = sessao;
  const j = s?.hex?.jogo;
  if (!j || j.fase !== 'pausa') return;
  mgCamada.replaceChildren();
  j.fase = 'jogando';
  s.fase = 'hex-jogando';
  s.hex.ultimo = performance.now();
  hxAtualizarPalco(s.hex.palco, j.t, true, true, volumeDe('minigames'));
}

/* Esc: pausa, volta ou sai (se a janela não estiver travada). */
function hxEsc() {
  const s = sessao;
  const j = s.hex.jogo;
  if (j?.fase === 'jogando') hxPausar();
  else if (j?.fase === 'pausa') hxRetomar();
  else if (!s.travado) encerrar(true);
}

function hxFim(venceu) {
  const h = sessao?.hex;
  const j = h?.jogo;
  if (!j || j.fase === 'fim') return;
  j.fase = 'fim';
  hxParar(h.palco);
  hxRegistrar(venceu, false);
}

/* Guarda o resultado da cena e mostra a tela seguinte. */
function hxRegistrar(venceu, pulada) {
  const s = sessao;
  const h = s.hex;
  const id = h.ids[h.i];
  cancelAnimationFrame(h.raf);
  h.resultados.push({ id, nome: h.cena?.nome || id, venceu });
  if (venceu && !h.teste) {
    const feitas = hxFeitas();
    feitas.add(id);
    gravarLocal(HX_CHAVE_FEITAS, [...feitas]);
  }
  const ultima = h.i >= h.ids.length - 1;
  if (h.forcado) {
    if (ultima) { hxConcluirForcado(); return; }
    tela(
      el('h2', {}, pulada ? 'Cena pulada' : venceu ? 'Você sobreviveu!' : 'Derrotado…'),
      el('p', {}, `Faltam ${h.ids.length - h.i - 1} cena(s).`),
      el('div', { className: 'botoes' }, botao('Próxima cena', () => { h.i += 1; hxPrepararCena(); }, 'primario')));
    return;
  }
  if (h.teste) {
    tela(
      el('h2', {}, venceu ? 'Você sobreviveu!' : 'Derrotado…'),
      el('div', { className: 'botoes' }, botao('Testar de novo', () => { h.resultados.pop(); hxPrepararCena(); }, 'primario'), botao('Voltar ao editor', () => encerrar(true))));
    return;
  }
  tela(
    el('h2', {}, venceu ? 'Você sobreviveu!' : 'Derrotado…'),
    el('p', {}, h.cena?.nome || id),
    el('div', { className: 'botoes' },
      botao('Tentar de novo', () => { h.resultados.pop(); hxPrepararCena(); }, 'primario'),
      ultima ? botao('Ver resumo', hxResumo) : botao('Próxima cena', () => { h.i += 1; hxPrepararCena(); }),
      botao('Voltar à lista', hxTelaSelecao)));
}

function hxResumo() {
  const h = sessao.hex;
  hxDescartarCena(h);
  tela(
    el('h2', {}, 'Resumo'),
    el('div', { className: 'mg-resultado' }, ...h.resultados.flatMap((r) => [el('span', {}, r.nome), el('b', {}, r.venceu ? 'Sobreviveu' : 'Derrotado')])),
    el('div', { className: 'botoes' }, botao('Voltar à lista', hxTelaSelecao, 'primario'), fecharTopo()));
}

function hxConcluirForcado() {
  const s = sessao;
  const h = s.hex;
  const vencidas = h.resultados.filter((r) => r.venceu).length;
  const tudo = vencidas === h.ids.length;
  mg.feito = s.nonce;
  s.travado = false;
  mg.acesso?.concluir(tudo ? 'vitoria' : 'derrota', vencidas);
  hxDescartarCena(h);
  tela(
    el('h2', {}, tudo ? 'Vitória!' : 'Concluído'),
    el('p', {}, `Você sobreviveu a ${vencidas} de ${h.ids.length} cena(s).`),
    el('div', { className: 'mg-resultado' }, ...h.resultados.flatMap((r) => [el('span', {}, r.nome), el('b', {}, r.venceu ? 'Sobreviveu' : 'Derrotado')])),
    el('div', { className: 'botoes' }, botao('Fechar', () => encerrar(true), 'primario')));
}

/* Convocação do administrador: as cenas vêm no campo "musica", separadas por "|". */
function hxConvocar(doc) {
  const ids = String(doc.musica || '').split('|').filter(caminhoSeguro);
  if (!ids.length) return;
  abrirJanela(true, doc.nonce);
  const h = hxIniciarSessao(doc);
  tela(el('h2', {}, 'Minigame obrigatório'), el('p', {}, 'O administrador pediu que você faça cenas de Hex Nail.'));
  h.ids = ids;
  h.i = 0;
  hxPrepararCena();
}

$('#btnHexNail').addEventListener('click', hxAbrir);
