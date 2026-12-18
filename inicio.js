'use strict';
/* Tela inicial: fato curioso, a Cena de tokens.
   Roda depois de script.js (usa as funções e variáveis dele) e antes de nuvem.js. */

/* ---------- Fato curioso ---------- */

const DICAS_INICIO = [
  'Perícias rolam d20: com mais de um dado de treinamento, vale o maior resultado.',
  'Clique em um item, E.G.O. ou ataque para expandir o cartão. "Editar" abre as opções, inclusive Excluir.',
  'Escreva [Nome do Efeito] em qualquer descrição para mostrar o ícone e a explicação do efeito.',
  'Formatação de texto: **negrito**, *itálico*, __sublinhado__ e {20:texto maior}.',
  'O botão "Rolar crítico" multiplica os dados e os bônus do ataque pelo Multiplicador dele.',
  'A Sanidade vai de −45 a 45: quanto maior, mais chances de a moeda girar cara.',
  'A Humanitas pode passar do limite, mas o perigo sobe a cada múltiplo dele.',
  'Na aba Combate dá para acompanhar iniciativa, vida e sanidade de todos os participantes.',
  'Envie um Token do seu personagem: o mestre pode colocá-lo para andar na Cena.',
  'Em Anotações > Curiosidades você escreve fatos do personagem, e um deles pode aparecer aqui.',
  'Segure um token da Cena com o mouse para arrastá-lo e solte em movimento para jogá-lo.',
];

let acessoCena = null; // preenchido por nuvem.js
const curiosidadesRemotas = new Map(); // uid -> [{ t, f }]
let curiosidadeAtual = null;
let sorteioRemoto = true; // refaz o sorteio uma vez quando chegam os fatos dos outros jogadores

function reunirCuriosidades() {
  const todas = [...DICAS_INICIO, ...DICAS].map((t) => ({ t, f: '' }));
  for (const f of estado?.fichas || []) {
    for (const c of f.curiosidades || []) todas.push({ t: c.nome, f: f.nome || 'Personagem sem nome' });
  }
  for (const [uid, itens] of curiosidadesRemotas) {
    if (uid !== acessoCena?.meuUid) todas.push(...itens);
  }
  return todas;
}

function sortearCuriosidade() {
  const todas = reunirCuriosidades();
  const outras = todas.filter((c) => !curiosidadeAtual || c.t !== curiosidadeAtual.t);
  const lista = outras.length ? outras : todas;
  curiosidadeAtual = lista[Math.floor(Math.random() * lista.length)];
  $('#curiosidade').replaceChildren(
    el('p', { className: 'fato' }, ...formatar(curiosidadeAtual.t)),
    el('footer', {},
      el('span', {}, curiosidadeAtual.f ? '— ' + curiosidadeAtual.f : 'Dica'),
      el('button', { type: 'button', onclick: sortearCuriosidade }, 'Outra')));
}

/* ---------- Dados da Cena ---------- */

const cenaCfg = { itens: [], remotos: new Map() }; // itens do documento; cartões de token de cada jogador
const abreviar = (e) => ({ n: e.nome, c: e.contador, p: e.potencia });
/* Ataques do token: só o necessário para as lutas decorativas da Cena (nome, tipo, afinidade e poder). */
const resumirAtaques = (f, comNome = true) => (f.ataques || []).filter((a) => a.tipo).slice(0, 30)
  .map((a) => ({ n: comNome ? texto(a.nome).slice(0, 40) : '', t: a.tipo, f: a.afinidade || '', p: a.poder || '' }));
const limparAtaques = (lista) => (Array.isArray(lista) ? lista : []).slice(0, 30).filter((a) => a && Object.hasOwn(TIPOS, a.t)).map((a) => ({
  n: texto(a.n).slice(0, 40), t: a.t, f: Object.hasOwn(AFINIDADES, a.f) ? a.f : '', p: PODERES.includes(String(a.p)) ? String(a.p) : '',
}));

/* Cartão público de token de uma ficha: tudo o que os outros jogadores podem ver dela. */
const cartaoToken = (f, jogador) => JSON.stringify({
  f: f.id, nome: f.nome, jogador, token: f.token, efeitos: f.efeitos.map(abreviar), a: resumirAtaques(f),
});

const tokensAlheios = new Map(); // uid/id -> cartão publicado pelo administrador
const tokensEnviados = new Map(); // id da ficha -> cartão já publicado
let curiosidadesEnviadas = null;

/* Chamado a cada gravação: mantém na nuvem os tokens, os fatos curiosos e (admin) a Cena. */
function publicarInicio() {
  if (!acessoCena || !estado) return;
  if (!acessoCena.ehAdmin) {
    const vivos = new Set();
    for (const f of estado.fichas) {
      if (!f.token) continue;
      vivos.add(f.id);
      const cartao = cartaoToken(f, acessoCena.meuNome);
      if (tokensEnviados.get(f.id) !== cartao) {
        tokensEnviados.set(f.id, cartao);
        acessoCena.publicarToken(f.id, cartao);
      }
    }
    for (const id of [...tokensEnviados.keys()]) {
      if (!vivos.has(id)) { tokensEnviados.delete(id); acessoCena.apagarToken(id); }
    }
  }
  const fatos = JSON.stringify(estado.fichas.flatMap((f) => (f.curiosidades || [])
    .map((c) => ({ t: c.nome, f: f.nome || 'Personagem sem nome' }))).slice(0, 100));
  if (fatos !== curiosidadesEnviadas) {
    curiosidadesEnviadas = fatos;
    acessoCena.publicarCuriosidades(fatos);
  }
  if (acessoCena.ehAdmin) {
    // O administrador também mantém o cartão das fichas de outros jogadores que ele abriu.
    const vivos = new Set();
    for (const [chave, a] of alheias) {
      if (!a.ficha.token) continue;
      vivos.add(chave);
      const cartao = cartaoToken(a.ficha, nomeDoDono(a.uid));
      if (tokensAlheios.get(chave) !== cartao) {
        tokensAlheios.set(chave, cartao);
        acessoCena.publicarTokenDe(a.uid, a.ficha.id, cartao);
      }
    }
    for (const chave of [...tokensAlheios.keys()]) {
      if (vivos.has(chave) || !alheias.has(chave)) continue;
      tokensAlheios.delete(chave);
      const [uid, id] = chave.split('/');
      acessoCena.apagarTokenDe(uid, id);
    }
    agendarCena();
  }
}

/* ---------- Administrador: monta a Cena ---------- */

const silhuetas = new Map(); // id da imagem -> PNG todo preto
async function silhueta(id) {
  if (!silhuetas.has(id)) {
    const dados = await obterImagem(id, nuvem);
    if (!dados) return '';
    const img = new Image();
    img.src = dados;
    await img.decode();
    const escala = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = el('canvas', {
      width: Math.max(1, Math.round(img.naturalWidth * escala)),
      height: Math.max(1, Math.round(img.naturalHeight * escala)),
    });
    const ctx = tela.getContext('2d');
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, tela.width, tela.height);
    silhuetas.set(id, tela.toDataURL('image/png'));
  }
  return silhuetas.get(id);
}

/* Itens das minhas fichas levam só o que está liberado; o resto nunca sai do meu navegador. */
async function montarItensCena() {
  const saida = [];
  for (const it of cenaCfg.itens) {
    if (it.t === 'j') {
      saida.push({ i: it.i, t: 'j', uid: it.uid, f: it.f });
      continue;
    }
    const f = estado.fichas.find((x) => x.id === it.f);
    if (!f || !f.token) continue;
    const item = { i: it.i, t: 'm', f: f.id, uid: acessoCena.meuUid, rev: !!it.rev, vn: !!it.vn, ve: !!it.ve };
    if (item.rev) item.token = f.token;
    else item.sil = await silhueta(f.token);
    if (item.vn) { item.nome = f.nome; item.jogador = acessoCena.meuNome; }
    if (item.ve) item.efeitos = f.efeitos.map(abreviar);
    item.at = resumirAtaques(f, item.rev); // token oculto não revela os nomes dos ataques
    saida.push(item);
  }
  return saida;
}

let cenaUltima = '';
let cenaTemporizador = 0;
let cenaVersao = 0;
function agendarCena(agora = false) {
  if (!acessoCena?.ehAdmin) return;
  clearTimeout(cenaTemporizador);
  cenaTemporizador = setTimeout(async () => {
    const minha = ++cenaVersao;
    const itens = JSON.stringify(await montarItensCena());
    if (minha !== cenaVersao || itens === cenaUltima) return;
    cenaUltima = itens;
    acessoCena.publicarCena(itens);
  }, agora ? 0 : 600);
}

function renderCenaAdmin() {
  const painel = $('#painelCena');
  painel.hidden = !acessoCena?.ehAdmin;
  if (painel.hidden) return;
  const noItem = (teste) => cenaCfg.itens.find(teste);
  const alterar = (mudar) => { mudar(); agendarCena(true); renderCenaAdmin(); };
  const miniatura = (id, origem) => elementoImagem(id, '', origem);
  const linhas = [];

  for (const f of estado.fichas.filter((x) => x.token)) {
    const it = noItem((x) => x.t === 'm' && x.f === f.id);
    const marca = (chave, rotulo) => el('label', {},
      el('input', {
        type: 'checkbox', checked: !!it?.[chave],
        onchange: (e) => alterar(() => { it[chave] = e.target.checked; }),
      }), rotulo);
    linhas.push(el('div', { className: 'linha-cena' },
      miniatura(f.token, nuvem),
      el('div', { className: 'quem' }, f.nome || 'Personagem sem nome', el('small', {}, 'Seu Personagem')),
      el('label', {}, el('input', {
        type: 'checkbox', checked: !!it,
        onchange: (e) => alterar(() => {
          if (e.target.checked) cenaCfg.itens.push({ i: novoId(), t: 'm', f: f.id, rev: false, vn: false, ve: false });
          else cenaCfg.itens = cenaCfg.itens.filter((x) => x !== it);
        }),
      }), 'Na Cena'),
      it ? el('div', { className: 'opcoes' }, marca('rev', 'Revelar token'), marca('vn', 'Nome e jogador'), marca('ve', 'Ver efeitos')) : null));
  }

  for (const [chave, c] of cenaCfg.remotos) {
    if (c.uid === acessoCena.meuUid) continue;
    const it = noItem((x) => x.t === 'j' && x.uid === c.uid && x.f === c.f);
    linhas.push(el('div', { className: 'linha-cena' },
      miniatura(c.token, { lerImagem: (id) => acessoCena.lerImagem(c.uid, id) }),
      el('div', { className: 'quem' }, c.nome || 'Personagem sem nome', el('small', {}, nomeDoDono(c.uid))),
      el('label', {}, el('input', {
        type: 'checkbox', checked: !!it,
        onchange: (e) => alterar(() => {
          if (e.target.checked) cenaCfg.itens.push({ i: novoId(), t: 'j', uid: c.uid, f: c.f });
          else cenaCfg.itens = cenaCfg.itens.filter((x) => x !== it);
        }),
      }), 'Na Cena')));
  }
  $('#listaCena').replaceChildren(...(linhas.length ? linhas
    : [vazio('Nenhum token enviado ainda. Cada jogador envia o token pelo personagem (botão "Token").')]));
}

/* ---------- Cena: tokens que andam sobre a grade ---------- */

/* O chão é um retângulo de AW x AD unidades. Posições dos tokens são frações dele (x: esquerda-direita,
   y: fundo-frente) e z é a altura (fração de ZK unidades). A câmera é projetada em perspectiva. */
const AW = 32;
const AD = 20;
const ESC = AW / 16; // as velocidades em fração do chão foram calibradas para 16 unidades de largura
const ZK = 8;
const ALTURA_TOKEN = 2.8;
const REF = 120; // altura em px do elemento do token antes da escala
const Y_MIN = 0.05;
const Y_MAX = 0.95;
const limitesX = () => [0.05, 0.95];
const maisPerto = (x, y) => ({ x: limitar(x, 0.05, 0.95), y: limitar(y, Y_MIN, Y_MAX) });
const naGrade = (x, y) => {
  const p = maisPerto(x, y);
  return Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6;
};
const sortearAlvo = () => ({ x: 0.05 + Math.random() * 0.9, y: Y_MIN + Math.random() * (Y_MAX - Y_MIN) });

const CAM_PADRAO = { tx: 0, tz: 0, yaw: 0, pitch: 0.62, dist: 22 };
const cam = { ...CAM_PADRAO };
const camAlvo = { ...CAM_PADRAO };
const LIMITES_CAM = { pitch: [0.25, 1.35], dist: [5, 60], tx: [-AW / 2 - 4, AW / 2 + 4], tz: [-AD / 2 - 4, AD / 2 + 4] };
const ajustarCam = (c) => {
  for (const k of Object.keys(LIMITES_CAM)) c[k] = limitar(c[k], ...LIMITES_CAM[k]);
  return c;
};

function criarVista(W, H) {
  const { yaw, pitch, dist, tx, tz } = cam;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const r = [cy, 0, -sy];
  const f = [-sy * cp, -sp, -cy * cp];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const C = [tx - f[0] * dist, -f[1] * dist, tz - f[2] * dist];
  return { W, H, r, f, u, C, F: Math.min(H * 1.15, W * 0.62) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function vistaDe(v, x, y, z) { // coordenadas da câmera de um ponto do mundo (em unidades)
  const d = [x - v.C[0], y - v.C[1], z - v.C[2]];
  return [dot(d, v.r), dot(d, v.u), dot(d, v.f)];
}
/* Fração do chão (x, y) e altura (fração z) -> pixels do palco. */
function projetar(v, fx, fy, fz) {
  const [xc, yc, zc0] = vistaDe(v, (fx - 0.5) * AW, fz * ZK, (fy - 0.5) * AD);
  const zc = Math.max(0.1, zc0);
  return { sx: v.W / 2 + (v.F * xc) / zc, sy: v.H / 2 - (v.F * yc) / zc, zc, s: v.F / zc };
}
/* Pixel do palco -> fração do chão, na altura hy (unidades). */
function chao(v, px, py, hy = 0) {
  const d = [0, 1, 2].map((i) => v.f[i] * v.F + v.r[i] * (px - v.W / 2) - v.u[i] * (py - v.H / 2));
  if (d[1] > -1e-6) return null;
  const k = (hy - v.C[1]) / d[1];
  if (k <= 0) return null;
  return { x: (v.C[0] + k * d[0]) / AW + 0.5, y: (v.C[2] + k * d[2]) / AD + 0.5 };
}

const tokensCena = new Map(); // id do item -> token na tela
const palco = $('#cena');
const camada = el('div', { className: 'camada-tokens' });
const avisoVazio = el('p', { className: 'vazio cena-vazia' });
const painelInfo = el('div', { className: 'cena-info', hidden: true });
const fundo = el('canvas', { className: 'cena-fundo' });
const ctxFundo = fundo.getContext('2d');
const botaoCam = (texto, titulo, acao) => el('button', { type: 'button', title: titulo, ariaLabel: titulo, onclick: acao }, texto);
const girar = (campo, passo) => { camAlvo[campo] += passo; ajustarCam(camAlvo); };
const controlesCam = el('div', { className: 'cena-camera' },
  botaoCam('⟲', 'Girar para a esquerda', () => girar('yaw', -0.5)),
  botaoCam('⟳', 'Girar para a direita', () => girar('yaw', 0.5)),
  botaoCam('▲', 'Olhar mais de cima', () => girar('pitch', 0.2)),
  botaoCam('▼', 'Olhar mais de lado', () => girar('pitch', -0.2)),
  botaoCam('+', 'Aproximar', () => { camAlvo.dist *= 0.8; ajustarCam(camAlvo); }),
  botaoCam('−', 'Afastar', () => { camAlvo.dist *= 1.25; ajustarCam(camAlvo); }),
  botaoCam('⌖', 'Centralizar câmera', () => Object.assign(camAlvo, CAM_PADRAO)));
palco.append(fundo, camada, avisoVazio, painelInfo, controlesCam);

const origemImagem = (uid) => ({ lerImagem: (id) => acessoCena.lerImagem(uid, id) });

/* O que cada item mostra para quem está olhando. */
function dadosDoItem(it) {
  if (it.t === 'j') {
    const c = cenaCfg.remotos.get(it.uid + '_' + it.f);
    return c ? {
      nome: c.nome || 'Personagem sem nome', jogador: c.jogador || '', imagem: { uid: it.uid, id: c.token },
      efeitos: c.efeitos, ataques: c.ataques, oculto: false,
    } : null;
  }
  return {
    nome: it.vn ? it.nome || 'Personagem sem nome' : null,
    jogador: it.vn ? it.jogador || '' : null,
    imagem: it.rev ? { uid: it.uid, id: it.token } : { dados: it.sil },
    efeitos: it.ve ? it.efeitos || [] : null,
    ataques: limparAtaques(it.at),
    oculto: !it.rev,
  };
}

function fecharInfo() { painelInfo.hidden = true; }

function abrirInfo(t) {
  const d = t.dados;
  const titulo = d.nome ?? '???';
  const itens = d.efeitos === null ? null : d.efeitos.map((e) => {
    const def = efeitos.get(chaveEfeito(e.n || ''));
    const numeros = [e.c > 0 && 'Contador ' + e.c, e.p > 0 && 'Potência ' + e.p].filter(Boolean).join(' · ');
    return el('li', {}, def ? marcaEfeito(def) : el('strong', {}, e.n), numeros ? el('small', {}, numeros) : null);
  });
  painelInfo.replaceChildren(...[
    el('button', { type: 'button', className: 'fechar', ariaLabel: 'Fechar', onclick: fecharInfo }, '×'),
    el('h3', {}, titulo),
    d.jogador ? el('div', { className: 'dica' }, 'Jogador: ' + d.jogador) : null,
    itens === null ? el('p', { className: 'dica' }, 'Informações ocultas.')
      : itens.length ? el('ul', {}, ...itens) : el('p', { className: 'dica' }, 'Sem efeitos ativos.'),
  ].filter(Boolean));
  painelInfo.hidden = false;
}

function pontoNoChao(e, altura) {
  const r = palco.getBoundingClientRect();
  return chao(criarVista(r.width, r.height), e.clientX - r.left, e.clientY - r.top, altura);
}

function criarToken(it, ehDoce = false) {
  const dica = el('div', { className: 'dica' });
  const exclama = el('div', { className: 'exclama' }, el('img', { alt: '', draggable: false }));
  const sombra = el('div', { className: 'sombra' });
  const img = el('img', { alt: '', draggable: false });
  const corpo = el('div', { className: 'corpo' }, img);
  const anuncio = el('div', { className: 'anuncio' });
  const raiz = el('div', { className: 'token entrando' + (ehDoce ? ' doce' : '') }, sombra, corpo, dica, exclama, anuncio);
  const alvo = sortearAlvo();
  const t = {
    id: it.i, raiz, corpo, img, sombra, dica, exclama, anuncio, doce: ehDoce, dados: null, chaveImagem: '',
    x: alvo.x, y: alvo.y, z: 0, vx: 0, vy: 0, vz: 0, alvo: sortearAlvo(), espera: Math.random() * 2,
    modo: 'anda', proxSocial: performance.now() / 1000 + (4 + Math.random() * 8) / FREQ_SOCIAL, fase: Math.random() * 6.28, giro: 0, altura: 0, toque: null, movimento: 0,
  };
  setTimeout(() => raiz.classList.remove('entrando'), 600);

  raiz.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const g = pontoNoChao(e, ehDoce ? 0.3 : ALTURA_TOKEN / 2);
    if (!g) return;
    raiz.setPointerCapture(e.pointerId);
    t.modo = 'segurado';
    t.vx = t.vy = 0;
    t.toque = { dx: t.x - g.x, dy: t.y - g.y, ini: performance.now(), x0: e.clientX, y0: e.clientY, moveu: false, hist: [] };
    raiz.classList.add('segurado');
  });
  raiz.addEventListener('pointermove', (e) => {
    if (t.modo !== 'segurado' || !t.toque) return;
    const g = pontoNoChao(e, ehDoce ? 0.3 : ALTURA_TOKEN / 2);
    if (!g) return;
    t.x = limitar(g.x + t.toque.dx, 0.02, 0.98);
    t.y = limitar(g.y + t.toque.dy, 0.02, 0.98);
    const agora = performance.now();
    t.toque.hist.push({ x: t.x, y: t.y, t: agora });
    while (t.toque.hist.length > 2 && agora - t.toque.hist[0].t > 110) t.toque.hist.shift();
    if (Math.hypot(e.clientX - t.toque.x0, e.clientY - t.toque.y0) > 6) t.toque.moveu = true;
  });
  const soltar = (e) => {
    if (t.modo !== 'segurado' || !t.toque) return;
    const { toque } = t;
    t.toque = null;
    raiz.classList.remove('segurado');
    if (e.type === 'pointercancel') { t.modo = ehDoce ? 'parado' : naGrade(t.x, t.y) ? 'anda' : 'volta'; return; }
    if (!toque.moveu && performance.now() - toque.ini < 600) {
      t.modo = ehDoce ? 'parado' : 'anda';
      t.espera = 1;
      if (!ehDoce) abrirInfo(t);
      return;
    }
    const h = toque.hist;
    const primeiro = h[0];
    const ultimo = h[h.length - 1];
    const dt = primeiro && ultimo ? (ultimo.t - primeiro.t) / 1000 : 0;
    if (dt > 0.01 && performance.now() - ultimo.t < 120) {
      t.vx = limitar((ultimo.x - primeiro.x) / dt, -3 / ESC, 3 / ESC);
      t.vy = limitar((ultimo.y - primeiro.y) / dt, -3 / ESC, 3 / ESC);
    }
    const veloz = Math.hypot(t.vx, t.vy) * ESC > 0.25;
    if (veloz) {
      t.modo = 'voa'; t.vz = 0.5; t.z = Math.max(t.z, 0.02);
      t.dirGiro = Math.sign(t.vx) || t.dirGiro || 1;
      if (!ehDoce) {
        t.lance = { origem: t, strike: false };
        reagirPerto(t, 9, ['atencao', 'confuso', 'pergunta'], 0.35, [t]);
      }
    } else t.modo = ehDoce ? 'parado' : naGrade(t.x, t.y) ? 'anda' : 'volta';
  };
  raiz.addEventListener('pointerup', soltar);
  raiz.addEventListener('pointercancel', soltar);
  camada.append(raiz);
  return t;
}

/* Atualiza o conteúdo de um token (nome, imagem, privacidade) sem mexer na posição. */
function atualizarDadosToken(t, it) {
  const d = dadosDoItem(it);
  t.dados = d;
  t.dica.replaceChildren(...[
    el('strong', {}, d?.nome ?? '???'),
    d?.jogador ? el('span', {}, 'Jogador: ' + d.jogador) : null,
  ].filter(Boolean));
  const chave = d ? JSON.stringify(d.imagem).slice(0, 80) + (d.imagem.dados || '').length : '';
  if (chave === t.chaveImagem) return;
  t.chaveImagem = chave;
  if (d.imagem.dados) { t.img.src = d.imagem.dados; return; }
  t.img.removeAttribute('src');
  obterImagem(d.imagem.id, origemImagem(d.imagem.uid)).then((dados) => {
    if (dados && t.chaveImagem === chave) t.img.src = dados;
  });
}

function renderCena() {
  if (!acessoCena) {
    avisoVazio.textContent = 'A Cena aparece depois que você entra na sua conta.';
    avisoVazio.hidden = false;
    return;
  }
  const itens = cenaCfg.itens.filter((it) => dadosDoItem(it));
  const ids = new Set(itens.map((it) => it.i));
  for (const [id, t] of tokensCena) {
    if (!ids.has(id)) { t.raiz.remove(); tokensCena.delete(id); }
  }
  for (const it of itens) {
    if (!tokensCena.has(it.i)) tokensCena.set(it.i, criarToken(it));
    atualizarDadosToken(tokensCena.get(it.i), it);
  }
  if (painelInfo.hidden === false && ![...tokensCena.values()].some((t) => t.dados)) fecharInfo();
  avisoVazio.textContent = 'Nenhum token na Cena.';
  avisoVazio.hidden = tokensCena.size > 0;
}

let ultimoQuadro = performance.now();
let vistaAtual = null;
function quadroCena(agora) {
  requestAnimationFrame(quadroCena);
  const dt = Math.min(0.05, (agora - ultimoQuadro) / 1000);
  ultimoQuadro = agora;
  // Não gasta processamento com a Cena quando ela não está sendo vista (aba escondida ou janela por cima, como os minigames).
  if (document.hidden || !palco.offsetParent || document.querySelector('dialog[open]')) return;
  const W = palco.clientWidth;
  const H = palco.clientHeight;
  const relogio = agora / 1000;
  const suave = 1 - Math.exp(-dt * 10);
  for (const k of Object.keys(CAM_PADRAO)) cam[k] += (camAlvo[k] - cam[k]) * suave;
  vistaAtual = criarVista(W, H);
  desenharGrade(vistaAtual, W, H);
  for (const t of tokensCena.values()) moverToken(t, dt, W, H, relogio);
  if (doce) moverToken(doce, dt, W, H, relogio);
  colisoes(relogio);
  verDoce(relogio);
  processarAgenda(relogio);
  if (relogio - ultimoSocial > 0.25) { ultimoSocial = relogio; tickSocial(relogio); }
}

/* Tokens arremessados que batem em outros: trocam de velocidade e fazem barulho de pelúcia. */
function colisoes(relogio) {
  const lista = [...tokensCena.values()];
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i];
      const b = lista[j];
      if ((a.modo !== 'voa' && b.modo !== 'voa') || a.modo === 'segurado' || b.modo === 'segurado') continue;
      if (relogio < (a.colide || 0) || relogio < (b.colide || 0)) continue;
      if (Math.abs(a.z - b.z) > 0.09) continue;
      const dx = b.x - a.x;
      const dy = (b.y - a.y) * 1.8;
      if (Math.hypot(dx, dy) > 0.07) continue;
      const vel = (t) => (t.modo === 'voa' ? Math.hypot(t.vx, t.vy) : 0);
      const va = a.modo === 'voa' ? [a.vx, a.vy] : [0, 0];
      const vb = b.modo === 'voa' ? [b.vx, b.vy] : [0, 0];
      const forca = Math.hypot(va[0] - vb[0], va[1] - vb[1]);
      if (forca * ESC < 0.1) continue;
      const [atq, alvo] = vel(a) >= vel(b) ? [a, b] : [b, a];
      atq.lance ||= { origem: atq, strike: false };
      const { lance } = atq;
      const vx = atq.vx;
      const vy = atq.vy;
      atq.colide = alvo.colide = relogio + 0.25;
      somToken('hit', (forca * ESC) / 1.8);
      if (Math.random() < 0.75) {
        // 75%: o token atingido cai.
        alvo.modo = 'caido';
        alvo.vx = alvo.vy = alvo.vz = 0;
        alvo.lado = Math.sign(vx) || 1;
        alvo.caidoAte = relogio + 1 + Math.random();
        alvo.lance = lance;
        atq.vx *= 0.6;
        atq.vy *= 0.6;
        reacaoAoGolpe(atq, alvo, relogio, true);
      } else {
        // 25%: ele é jogado com a mesma força com que o outro vinha.
        alvo.modo = 'voa';
        alvo.vx = vx;
        alvo.vy = vy;
        alvo.vz = 0.2 + Math.hypot(vx, vy) * 0.15;
        alvo.z = Math.max(alvo.z, 0.01);
        alvo.dirGiro = Math.sign(vx) || 1;
        alvo.lance = lance;
        atq.vx *= 0.35;
        atq.vy *= 0.35;
        reacaoAoGolpe(atq, alvo, relogio, false);
      }
      verStrike(lance);
    }
  }
}

/* Strike: todos os outros tokens derrubados por um mesmo arremesso. */
function verStrike(lance) {
  if (!lance || lance.strike) return;
  const outros = [...tokensCena.values()].filter((t) => t !== lance.origem);
  if (outros.length < 2 || !outros.every((t) => t.modo === 'caido' && t.lance === lance)) return;
  lance.strike = true;
  for (const o of tokensCena.values()) depois(Math.random() * 0.6, () => balao(o, sorteia(['estrela', 'alegre']), 3));
  const faixa = el('div', { className: 'strike' }, 'Strike!');
  palco.append(faixa);
  setTimeout(() => faixa.remove(), 2400);
}

/* ---------- Doce: os tokens se assustam e correm para comer ---------- */

let doce = null;

function jogarDoce() {
  if (doce || !palco.offsetParent) return;
  const d = criarToken({ i: 'doce' }, true);
  d.img.src = 'ui/Doce.webp';
  d.x = 0.2 + Math.random() * 0.6;
  d.y = 0.4 + Math.random() * 0.22;
  d.z = 0.55;
  d.vx = (Math.random() - 0.5) * 0.5;
  d.vy = (Math.random() - 0.5) * 0.3;
  d.modo = 'voa';
  d.nascido = performance.now() / 1000;
  doce = d;
}

function comerDoce(t, relogio) {
  doce.raiz.remove();
  doce = null;
  t.feliz = relogio + 6;
  balao(t, 'estrela', 4);
  for (const o of tokensCena.values()) {
    if (o === t || o.modo !== 'corre') continue;
    o.modo = 'anda';
    o.espera = 0.5;
    if (!o.humor && Math.random() < 0.25) definirHumor(o, 'chateado', null, 12 + Math.random() * 8, relogio);
    else balao(o, sorteia(['preocupado', 'raiva', 'confuso']), 2.2);
  }
  t.sem = relogio + 30 + Math.random() * 30; // não procura doce por 30 a 60 segundos
  t.modo = 'anda';
  t.espera = 0;
}

function verDoce(relogio) {
  if (!doce) return;
  if (relogio - doce.nascido > 180) { doce.raiz.remove(); doce = null; return; } // ninguém quis
  if (doce.modo !== 'parado') { doce.pousouEm = 0; return; }
  if (!doce.pousouEm) { doce.pousouEm = relogio; doce.ultima = relogio - 0.5; }
  if (relogio - doce.pousouEm < 0.5 || relogio - doce.ultima < 0.5) return;
  doce.ultima = relogio;
  for (const t of tokensCena.values()) {
    if (['anda', 'volta', 'conversa', 'isolado', 'vai'].includes(t.modo) && relogio >= (t.sem || 0)) {
      t.meta = null;
      balao(t, 'atencao', 1);
      t.modo = 'susto';
      t.sustoDur = 0.5 + Math.random() * 0.25;
      t.sustoAte = relogio + t.sustoDur;
    }
  }
}

$('#btnDoce').addEventListener('click', jogarDoce);

/* ---------- Sons ---------- */

const piscinasSom = new Map();
let ultimoHit = 0;
/* "forca" (0 a 1+) controla o volume. As batidas seguidas são espaçadas para não virar ruído. */
function somToken(nome, forca = 0.6) {
  if (!somLigado || cenaMuda) return;
  if (nome === 'hit') {
    const agora = performance.now();
    if (agora - ultimoHit < 60) return;
    ultimoHit = agora;
  }
  if (!piscinasSom.has(nome)) piscinasSom.set(nome, { i: 0, lista: [0, 1, 2].map(() => new Audio(`sons/${nome}.mp3`)) });
  const p = piscinasSom.get(nome);
  const som = p.lista[p.i++ % p.lista.length];
  som.volume = limitar(limitar(0.25 + forca * 0.6, 0.2, 0.9) * 0.5 * volumeDe('cena'), 0, 1); // sons da Cena: metade do volume, vezes o controle de volume
  som.currentTime = 0;
  som.play()?.catch(() => {});
}

/* ---------- Balões de conversa ---------- */

const BALOES = ['alegre', 'atencao', 'confuso', 'conversa', 'estrela', 'flor', 'musica', 'preocupado', 'pergunta', 'raiva'];
BALOES.forEach((n) => { new Image().src = `ui/chat-${n}.webp`; });

function balao(t, nome, duracao = 2.2) {
  const img = t.exclama.firstChild;
  const agora = performance.now() / 1000;
  if (t.balaoNome !== nome || agora > (t.balaoAte || 0)) {
    img.src = `ui/chat-${nome}.webp`;
    t.balaoNome = nome;
    img.classList.remove('pop');
    void img.offsetWidth;
    img.classList.add('pop');
  }
  t.balaoAte = agora + duracao;
}

/* ---------- Vida social dos tokens ---------- */

const sorteia = (lista) => lista[Math.floor(Math.random() * lista.length)];
const entre = (a, b) => a + Math.random() * (b - a);
const distU = (a, b) => Math.hypot((a.x - b.x) * AW, (a.y - b.y) * AD);
const ATAQUES = {
  corte: ['slash', 'slash2'],
  contundente: ['blunt', 'blunt2'],
  perfurante: ['pierce', 'pierce2'],
};
const CONVERSA = ['conversa', 'alegre', 'musica', 'estrela', 'confuso', 'pergunta'];
const incomodado = (t) => ['chateado', 'bravo'].includes(t.humor?.tipo);
let ultimoSocial = 0;
const FREQ_SOCIAL = 0.25; // fração da frequência original das reações

/* Sons da Cena podem ser silenciados pelo botão da própria Cena. */
let cenaMuda = false;
try { cenaMuda = localStorage.getItem('limbus-cena-muda') === 'sim'; } catch { /* sem armazenamento */ }
const botaoSomCena = $('#btnSomCena');
const mostrarSomCena = () => {
  botaoSomCena.textContent = cenaMuda ? '🔇' : '🔊';
  botaoSomCena.title = cenaMuda ? 'Ativar os sons da Cena' : 'Silenciar os sons da Cena';
  botaoSomCena.setAttribute('aria-pressed', cenaMuda);
  botaoSomCena.setAttribute('aria-label', botaoSomCena.title);
};
botaoSomCena.addEventListener('click', () => {
  cenaMuda = !cenaMuda;
  try { localStorage.setItem('limbus-cena-muda', cenaMuda ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
  mostrarSomCena();
});
mostrarSomCena();

const agenda = [];
function depois(segundos, fn) { agenda.push({ quando: performance.now() / 1000 + segundos, fn }); }
function processarAgenda(relogio) {
  for (let i = agenda.length - 1; i >= 0; i--) {
    if (agenda[i].quando > relogio) continue;
    const { fn } = agenda.splice(i, 1)[0];
    try { fn(relogio); } catch (erro) { console.error(erro); }
  }
}

function cantoDistante(t) {
  const cantos = [[0.08, 0.1], [0.92, 0.1], [0.08, 0.9], [0.92, 0.9]].map(([x, y]) => {
    const perto = Math.min(9, ...[...tokensCena.values()].filter((o) => o !== t).map((o) => distU(o, { x, y })));
    return { x, y, nota: perto + Math.random() * 5 };
  });
  return cantos.sort((a, b) => b.nota - a.nota)[0];
}

function irIsolar(t) {
  t.meta = null;
  t.alvo = cantoDistante(t);
  t.modo = 'isolado';
}

function definirHumor(t, tipo, alvo, duracao, relogio) {
  t.humor = { tipo, alvo, ate: relogio + duracao };
  t.proxBalao = relogio + 3;
  t.proxSocial = relogio + 1.5;
  if (tipo === 'odeia' || tipo === 'bravo') balao(t, 'raiva', 2);
  else if (tipo === 'gosta') balao(t, 'flor', 2);
  else balao(t, 'preocupado', 2.2);
  if (tipo === 'chateado' && t.modo === 'anda') irIsolar(t);
}

function fimHumor(t) {
  t.humor = null;
  if (t.modo === 'isolado') { t.modo = 'anda'; t.espera = 0.5; }
}

function voltarAoNormal(t) {
  if (t.humor?.tipo === 'chateado') irIsolar(t);
  else { t.modo = 'anda'; t.espera = 0.3; }
}

/* Quem está por perto reage ao que aconteceu com um balão. */
function reagirPerto(origem, raio, bolhas, prob, excluir = []) {
  for (const o of tokensCena.values()) {
    if (excluir.includes(o) || ['segurado', 'voa'].includes(o.modo)) continue;
    if (distU(o, origem) > raio || Math.random() > prob * FREQ_SOCIAL) continue;
    depois(0.15 + Math.random() * 0.5, () => balao(o, sorteia(bolhas), 1.8));
  }
}

/* Um token foi derrubado ou lançado por outro que voava. */
function reacaoAoGolpe(atq, alvo, relogio, caiu) {
  balao(alvo, 'atencao', 1.3);
  if (Math.random() < 0.4 * FREQ_SOCIAL) balao(atq, sorteia(['alegre', 'preocupado', 'confuso']), 2);
  reagirPerto(alvo, 9, caiu ? ['atencao', 'preocupado'] : ['atencao', 'alegre'], 0.4, [alvo, atq]);
  if (caiu && !alvo.humor) {
    const r = Math.random();
    if (r < 0.4) definirHumor(alvo, 'chateado', null, entre(12, 20), relogio);
    else if (r < 0.65) definirHumor(alvo, 'odeia', atq, entre(18, 30), relogio);
  }
}

/* ---- conversas ---- */

function conversar(a, b, tema, relogio) {
  if (!b || b.modo !== 'anda' || a === b) return;
  if (distU(a, b) < 2.5) { comecarConversa(a, b, tema, relogio); return; }
  a.modo = 'vai';
  a.meta = { tok: b, dist: 2.1, ate: relogio + 9, velo: 3, aoChegar: (r) => comecarConversa(a, b, tema, r) };
}

function comecarConversa(a, b, tema, relogio) {
  if (tokensCena.get(a.id) !== a || tokensCena.get(b.id) !== b || b.modo !== 'anda' || a.modo !== 'anda') return;
  const duracao = entre(3.4, 5);
  for (const t of [a, b]) {
    t.modo = 'conversa';
    t.meta = null;
    t.fimConversa = relogio + duracao;
  }
  if (tema === 'gosta') {
    balao(a, 'flor', 1.6);
    depois(1, () => balao(b, sorteia(['flor', 'alegre', 'estrela', 'musica', 'confuso', 'pergunta']), 1.6));
    depois(2.2, () => balao(a, sorteia(['estrela', 'musica', 'flor']), 1.4));
    depois(3.1, () => balao(b, sorteia(['alegre', 'flor', 'conversa']), 1.4));
  } else {
    balao(a, 'conversa', 1.5);
    depois(1, () => balao(b, sorteia(CONVERSA), 1.5));
    depois(2.1, () => balao(a, sorteia(CONVERSA), 1.5));
    depois(3.1, () => balao(b, sorteia(CONVERSA), 1.5));
  }
  depois(duracao, (r) => {
    for (const t of [a, b]) if (t.modo === 'conversa') { t.modo = 'anda'; t.espera = entre(0.6, 2); }
    if (tema !== 'neutro' || tokensCena.get(a.id) !== a || tokensCena.get(b.id) !== b) return;
    const x = Math.random();
    if (x < 0.12 && !a.humor) {
      definirHumor(a, 'gosta', b, entre(20, 30), r);
      if (!b.humor && Math.random() < 0.5) definirHumor(b, 'gosta', a, entre(20, 30), r);
    } else if (x < 0.22 && !a.humor) definirHumor(a, 'odeia', b, entre(18, 30), r);
  });
}

/* ---- ajuda a quem está chateado ou bravo: 25% funciona, 50% nada, 25% dá ruim ---- */

function ajudar(t, triste, relogio) {
  triste.ajudaAte = relogio + 14;
  balao(t, 'preocupado', 1.8);
  t.modo = 'vai';
  t.meta = { tok: triste, dist: 2, ate: relogio + 12, velo: 3.2, aoChegar: (r) => resultadoAjuda(t, triste, r) };
}

function resultadoAjuda(ajudante, triste, relogio) {
  triste.ajudaAte = 0;
  if (!incomodado(triste)) { balao(ajudante, 'pergunta', 1.5); return; }
  ajudante.modo = 'conversa';
  ajudante.fimConversa = relogio + 2.2;
  balao(ajudante, 'conversa', 1.6);
  const sorte = Math.random();
  if (sorte < 0.25) {
    depois(1.1, (r) => {
      balao(ajudante, 'flor', 3);
      balao(triste, 'alegre', 3);
      fimHumor(triste);
      triste.feliz = r + 3;
    });
  } else if (sorte < 0.75) {
    depois(1.3, () => balao(ajudante, 'confuso', 1.6));
  } else {
    depois(1.1, (r) => {
      if (tokensCena.get(triste.id) !== triste) return;
      balao(triste, 'raiva', 2.5);
      fimHumor(triste);
      definirHumor(triste, 'bravo', null, entre(8, 14), r);
      if (triste.modo === 'anda' && tokensCena.get(ajudante.id) === ajudante) atacar(triste, ajudante, r);
    });
  }
}

/* ---- ataques decorativos: o alvo é rebatido para longe ---- */

const TIPO_GOLPE = { Cortante: 'corte', Contundente: 'contundente', Perfurante: 'perfurante' };
const TIPOS_DEFESA = ['Esquiva', 'Contra-Ataque', 'Guarda'];
const CHANCE_DEFESA = 0.6;
const ataquesDe = (t) => t.dados?.ataques || [];

/* Mostra, sobre o token, a moldura (afinidade e poder), o símbolo do tipo e o nome do ataque usado. */
function anunciarAtaque(t, atq, seg = 1.9) {
  const icone = atq.f && atq.p
    ? iconeAtaque({ afinidade: atq.f, poder: atq.p, tipo: atq.t })
    : el('div', { className: 'icone-ataque' }, el('img', { className: 'simbolo solo', src: arquivoIcone(TIPOS[atq.t]), alt: '' }));
  t.anuncio.replaceChildren(el('div', { className: 'anuncio-ataque' }, icone, el('span', {}, atq.n || '???')));
  t.anuncioAte = performance.now() / 1000 + seg;
}

/* Só ataca (corte, contundente, perfuração) quem tem um ataque desse tipo na ficha. */
function atacar(a, b, relogio) {
  const armas = ataquesDe(a).filter((x) => TIPO_GOLPE[x.t]);
  if (!armas.length) { balao(a, 'raiva', 1.5); return; }
  const arma = sorteia(armas);
  const tipo = TIPO_GOLPE[arma.t];
  balao(a, 'raiva', 1.5);
  a.modo = 'vai';
  a.meta = { tok: b, dist: 1.5, ate: relogio + 7, velo: 8.5, aoChegar: (r) => golpear(a, b, tipo, r, arma) };
}

function golpear(a, b, tipo, relogio, arma) {
  if (tokensCena.get(b.id) !== b || ['voa', 'segurado'].includes(b.modo)) return;
  anunciarAtaque(a, arma);
  // Quem tem Esquiva, Contra-Ataque ou Guarda nos ataques pode se defender.
  const defesas = ataquesDe(b).filter((x) => TIPOS_DEFESA.includes(x.t));
  if (defesas.length && Math.random() < CHANCE_DEFESA) { defender(a, b, sorteia(defesas), tipo, relogio); return; }
  golpeVisual(tipo, a, b);
  somToken(sorteia(ATAQUES[tipo]), 0.8);
  arremessar(a, b, relogio);
}

/* Defesa: esquiva (pula para o lado), guarda (aguenta e escorrega) ou contra-ataque (devolve o golpe). */
function defender(a, b, def, tipo, relogio) {
  anunciarAtaque(b, def);
  a.modo = 'anda';
  a.espera = 1.2;
  const dx = (b.x - a.x) * AW;
  const dy = (b.y - a.y) * AD;
  const d = Math.hypot(dx, dy) || 1;
  const lado = Math.random() < 0.5 ? 1 : -1;
  const reacao = (forcaX, forcaY, dur) => { b.reacao = { tipo: def.t, ate: relogio + dur, dur, vx: forcaX / AW, vy: forcaY / AD }; b.espera = Math.max(b.espera || 0, dur + 0.4); };
  if (def.t === 'Esquiva') {
    reacao((-dy / d) * 7 * lado, (dx / d) * 7 * lado, 0.55);
    balao(b, 'estrela', 1.5);
    somToken('hit', 0.2);
  } else if (def.t === 'Guarda') {
    golpeVisual(tipo, a, b);
    somToken(sorteia(ATAQUES.contundente), 0.45);
    reacao((dx / d) * 3, (dy / d) * 3, 0.5);
    balao(b, 'atencao', 1.5);
  } else {
    golpeVisual(tipo, a, b);
    somToken(sorteia(ATAQUES[tipo]), 0.5);
    reacao((-dx / d) * 2, (-dy / d) * 2, 0.4);
    balao(b, 'raiva', 1.5);
    depois(0.35, (r) => {
      if (tokensCena.get(a.id) !== a || tokensCena.get(b.id) !== b || ['voa', 'segurado'].includes(a.modo)) return;
      const contra = sorteia(Object.keys(ATAQUES));
      golpeVisual(contra, b, a);
      somToken(sorteia(ATAQUES[contra]), 0.8);
      arremessar(b, a, r);
    });
  }
}

/* O alvo é rebatido para longe, fica atordoado e pode ficar com raiva de quem bateu. */
function arremessar(a, b, relogio) {
  const dx = (b.x - a.x) * AW;
  const dy = (b.y - a.y) * AD;
  const d = Math.hypot(dx, dy) || 1;
  const forca = entre(22, 30);
  b.vx = ((dx / d) * forca) / AW;
  b.vy = ((dy / d) * forca) / AD;
  b.vz = 0.35;
  b.z = Math.max(b.z, 0.01);
  b.dirGiro = Math.sign(b.vx) || 1;
  b.modo = 'voa';
  b.meta = null;
  b.reacao = null;
  b.colide = relogio + 0.3;
  b.lance = { origem: a, strike: false };
  a.modo = 'anda';
  a.espera = 1.2;
  balao(b, 'atencao', 1.3);
  reagirPerto(b, 9, ['atencao', 'preocupado'], 0.4, [a, b]);
  if (!b.humor || Math.random() < 0.5) {
    const x = Math.random();
    if (x < 0.5) definirHumor(b, 'chateado', null, entre(12, 20), relogio);
    else if (x < 0.85) definirHumor(b, 'odeia', a, entre(18, 30), relogio);
    else definirHumor(b, 'bravo', null, entre(8, 14), relogio);
  }
}

/* Efeito visual do golpe: corte (risco), contundente (onda) ou perfurante (estocada). */
function golpeVisual(tipo, a, b) {
  const v = vistaAtual;
  const pb = projetar(v, b.x, b.y, 0);
  const pa = projetar(v, a.x, a.y, 0);
  const meio = (ALTURA_TOKEN / 2) * pb.s;
  const angulo = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
  const rot = tipo === 'perfurante' ? (angulo * 180) / Math.PI : tipo === 'corte' ? (pb.sx >= pa.sx ? -35 : 35) : 0;
  const k = Math.max(0.5, (pb.s * ALTURA_TOKEN) / 110);
  const marca = el('div', { className: 'golpe g-' + tipo }, el('i'));
  marca.style.transform = `translate(${pb.sx.toFixed(0)}px, ${(pb.sy - meio).toFixed(0)}px) rotate(${rot.toFixed(0)}deg) scale(${k.toFixed(2)})`;
  camada.append(marca);
  setTimeout(() => marca.remove(), 600);
}

/* ---- decisões periódicas ---- */

function novaEmocao(t, outros, relogio) {
  const x = Math.random();
  if (x < 0.3) definirHumor(t, 'odeia', sorteia(outros), entre(18, 30), relogio);
  else if (x < 0.6) definirHumor(t, 'gosta', sorteia(outros), entre(20, 30), relogio);
  else if (x < 0.85) definirHumor(t, 'chateado', null, entre(12, 20), relogio);
  else definirHumor(t, 'bravo', null, entre(8, 14), relogio);
}

function decidir(t, lista, relogio) {
  const outros = lista.filter((o) => o !== t && !o.doce);
  if (!outros.length) return;
  const h = t.humor;
  if (h?.tipo === 'odeia') {
    if (h.alvo && !['voa', 'segurado'].includes(h.alvo.modo) && Math.random() < 0.5) atacar(t, h.alvo, relogio);
    else if (Math.random() < 0.5) balao(t, 'raiva', 1.6);
    return;
  }
  if (h?.tipo === 'gosta') { conversar(t, h.alvo, 'gosta', relogio); return; }
  if (h?.tipo === 'bravo') return;
  const tristes = outros.filter((o) => incomodado(o) && !(o.ajudaAte > relogio));
  if (tristes.length && Math.random() < 0.4) { ajudar(t, sorteia(tristes), relogio); return; }
  const x = Math.random();
  const livres = outros.filter((o) => o.modo === 'anda');
  if (x < 0.55 && livres.length) {
    livres.sort((p, q) => distU(t, p) - distU(t, q));
    conversar(t, Math.random() < 0.6 ? livres[0] : sorteia(livres), 'neutro', relogio);
  } else if (x < 0.8) novaEmocao(t, outros, relogio);
}

function tickSocial(relogio) {
  const lista = [...tokensCena.values()].filter((t) => !t.doce);
  for (const t of lista) {
    if (t.humor?.alvo && tokensCena.get(t.humor.alvo.id) !== t.humor.alvo) fimHumor(t);
    if (t.humor && relogio > t.humor.ate) fimHumor(t);
    if (!t.humor && t.modo === 'isolado') { t.modo = 'anda'; t.espera = 0.5; }
    if (incomodado(t) && relogio >= (t.proxBalao || 0)) {
      balao(t, t.humor.tipo === 'bravo' ? 'raiva' : 'preocupado', 1.8);
      t.proxBalao = relogio + entre(3.5, 5.5) / FREQ_SOCIAL;
    }
  }
  if (lista.length < 2) return;
  for (const t of lista) {
    if (t.modo !== 'anda' || relogio < (t.proxSocial || 0)) continue;
    t.proxSocial = relogio + (t.humor?.tipo === 'gosta' ? entre(2.5, 4.5) : entre(5, 14)) / FREQ_SOCIAL;
    decidir(t, lista, relogio);
  }
}

function moverToken(t, dt, W, H, relogio) {
  let balanco = 0;
  let pulo = 0;
  const feliz = t.feliz > relogio;
  if (t.modo === 'susto') {
    const p = limitar(1 - (t.sustoAte - relogio) / t.sustoDur, 0, 1);
    t.z = 0.06 * Math.sin(Math.PI * Math.min(1, p * 1.6));
    balanco = Math.sin(relogio * 45) * 6;
    if (relogio >= t.sustoAte) { t.modo = 'corre'; t.velo = 3.5 + Math.random() * 2; t.z = 0; }
  } else if (t.modo === 'corre') {
    if (!doce) {
      t.modo = naGrade(t.x, t.y) ? 'anda' : 'volta';
      t.espera = 0.5 + Math.random();
    } else {
      const dx = (doce.x - t.x) * AW;
      const dy = (doce.y - t.y) * AD;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.9 && doce.modo === 'parado') {
        comerDoce(t, relogio);
      } else if (dist > 0.5) {
        const passo = t.velo * dt;
        t.x = limitar(t.x + (dx / dist) * (passo / AW), 0.02, 0.98);
        t.y = limitar(t.y + (dy / dist) * (passo / AD), 0.02, 0.98);
      }
      t.fase += dt * 15;
      balanco = Math.sin(t.fase) * 9;
      pulo = Math.abs(Math.sin(t.fase)) * H * 0.02;
    }
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'vai') {
    const m = t.meta;
    if (!m || tokensCena.get(m.tok.id) !== m.tok || relogio > m.ate || ['voa', 'segurado'].includes(m.tok.modo)) {
      t.meta = null;
      t.modo = 'anda';
      t.espera = 0.4;
    } else {
      const dx = (m.tok.x - t.x) * AW;
      const dy = (m.tok.y - t.y) * AD;
      const dist = Math.hypot(dx, dy);
      if (dist <= m.dist) {
        t.meta = null;
        t.modo = 'anda';
        t.espera = 0.5;
        m.aoChegar(relogio);
      } else {
        const passo = Math.min(m.velo * dt, dist - m.dist + 0.01);
        t.x = limitar(t.x + (dx / dist) * (passo / AW), 0.02, 0.98);
        t.y = limitar(t.y + (dy / dist) * (passo / AD), 0.02, 0.98);
        t.fase += dt * (m.velo > 6 ? 18 : 10);
        balanco = Math.sin(t.fase) * (m.velo > 6 ? 11 : 7);
        pulo = Math.abs(Math.sin(t.fase)) * H * (m.velo > 6 ? 0.02 : 0.014);
      }
    }
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'conversa') {
    balanco = Math.sin(relogio * 5 + t.fase) * 3.5;
    pulo = Math.max(0, Math.sin(relogio * 7 + t.fase * 2)) * H * 0.006;
    if (relogio >= (t.fimConversa || 0)) { t.modo = 'anda'; t.espera = 1; }
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'isolado') {
    const dx = (t.alvo.x - t.x) * AW;
    const dy = (t.alvo.y - t.y) * AD;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.15) {
      const passo = Math.min(1.7 * dt, dist);
      t.x += (dx / dist) * (passo / AW);
      t.y += (dy / dist) * (passo / AD);
      t.fase += dt * 6;
      balanco = Math.sin(t.fase) * 4;
      pulo = Math.abs(Math.sin(t.fase)) * H * 0.008;
    } else balanco = Math.sin(relogio * 1.4 + t.fase) * 2.5;
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'caido') {
    const alvoGiro = Math.round(t.giro / 360) * 360 + 90 * (t.lado || 1);
    t.giro += (alvoGiro - t.giro) * Math.min(1, dt * 9);
    t.z += (0 - t.z) * Math.min(1, dt * 14);
    if (relogio >= t.caidoAte) voltarAoNormal(t);
  } else if (t.modo === 'parado') {
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'anda' || t.modo === 'volta') {
    const rapido = t.modo === 'volta';
    if (t.modo === 'anda' && t.espera > 0) {
      t.espera -= dt;
      balanco = Math.sin(relogio * 2 + t.fase) * 1.2;
      if (t.espera <= 0) t.alvo = sortearAlvo();
    } else {
      if (rapido) t.alvo = maisPerto(t.x, t.y);
      const dx = (t.alvo.x - t.x) * AW;
      const dy = (t.alvo.y - t.y) * AD;
      const dist = Math.hypot(dx, dy);
      const passo = (rapido ? 4.5 : t.humor?.tipo === 'bravo' ? 2.6 : 1.1) * dt; // unidades por segundo
      if (dist <= passo) {
        t.x = t.alvo.x;
        t.y = t.alvo.y;
        t.modo = 'anda';
        t.espera = 1 + Math.random() * 3;
      } else {
        t.x += (dx / dist) * (passo / AW);
        t.y += (dy / dist) * (passo / AD);
        t.fase += dt * 9;
        balanco = Math.sin(t.fase) * 7;
        pulo = Math.abs(Math.sin(t.fase)) * H * 0.014;
      }
    }
    if (t.humor?.tipo === 'bravo') balanco += Math.sin(relogio * 32) * 2.5;
    if (feliz) {
      balanco = Math.sin(relogio * 11 + t.fase) * 10;
      pulo = Math.abs(Math.sin(relogio * 11 + t.fase)) * H * 0.045;
    }
    t.z += (0 - t.z) * Math.min(1, dt * 14);
  } else if (t.modo === 'segurado') {
    t.z += (0.06 - t.z) * Math.min(1, dt * 14);
    balanco = Math.sin(relogio * 14 + t.fase) * 5;
  } else if (t.modo === 'voa') {
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.z += t.vz * dt;
    t.vz -= 2.4 * dt;
    if (t.x < 0.02 || t.x > 0.98) {
      t.x = limitar(t.x, 0.02, 0.98);
      if (!t.doce && Math.abs(t.vx) * ESC > 0.08) somToken('hit', (Math.abs(t.vx) * ESC) / 1.5);
      t.vx *= -0.55;
    }
    if (t.y < 0.02 || t.y > 0.98) {
      t.y = limitar(t.y, 0.02, 0.98);
      if (!t.doce && Math.abs(t.vy) * ESC > 0.08) somToken('hit', (Math.abs(t.vy) * ESC) / 1.5);
      t.vy *= -0.55;
    }
    if (t.z <= 0) {
      t.z = 0;
      if (Math.abs(t.vz) > 0.16) {
        if (!t.doce) somToken('hit', Math.abs(t.vz) / 1.1);
        t.vz = -t.vz * 0.38;
      } else t.vz = 0;
    }
    const atrito = Math.pow(0.5, dt / (t.z > 0 ? 0.9 : 0.16));
    t.vx *= atrito;
    t.vy *= atrito;
    if (Math.abs(t.vx) > 0.02) t.dirGiro = Math.sign(t.vx);
    t.giro += (t.dirGiro || 1) * limitar(Math.hypot(t.vx, t.vy) * ESC * 700 + (t.z > 0 ? 250 : 0), 0, 1100) * dt;
    if (t.z === 0 && t.vz === 0 && Math.hypot(t.vx, t.vy) * ESC < 0.03) {
      if (t.doce) { t.modo = 'parado'; } else {
        t.modo = 'caido'; // arremessado: termina deitado por 1 a 2 segundos
        t.lado = t.dirGiro || 1;
        t.caidoAte = relogio + 1 + Math.random();
        if (t.lance) verStrike(t.lance);
      }
      t.espera = 0.6;
    }
  }
  if (t.reacao) {
    const r = t.reacao;
    if (relogio >= r.ate || ['voa', 'caido', 'segurado'].includes(t.modo)) t.reacao = null;
    else {
      const k = 1 - (r.ate - relogio) / r.dur;
      t.x = limitar(t.x + r.vx * dt, 0.02, 0.98);
      t.y = limitar(t.y + r.vy * dt, 0.02, 0.98);
      const queda = Math.pow(0.5, dt / 0.18);
      r.vx *= queda;
      r.vy *= queda;
      if (r.tipo === 'Guarda') balanco = Math.sin(relogio * 60) * 3;
      else pulo = Math.sin(k * Math.PI) * H * (r.tipo === 'Esquiva' ? 0.06 : 0.03);
    }
  }
  if (t.modo !== 'voa' && t.modo !== 'caido') {
    const base = Math.round(t.giro / 360) * 360;
    t.giro = Math.abs(t.giro - base) < 0.2 ? 0 : t.giro + (base - t.giro) * Math.min(1, dt * 12);
  }
  const altura = REF;
  if (t.altura !== altura) { t.corpo.style.height = altura + 'px'; t.altura = altura; }
  const levanta = t.modo === 'segurado' ? 1.1 : 1;
  const v = vistaAtual;
  const p = projetar(v, t.x, t.y, t.z);
  const q = projetar(v, t.x, t.y, 0);
  const escala = ((t.doce ? 0.9 : ALTURA_TOKEN) * p.s) / altura;
  const salto = pulo * limitar(escala, 0.4, 1.2);
  t.raiz.style.transform = `translate(${p.sx.toFixed(1)}px, ${(p.sy - salto).toFixed(1)}px)`;
  t.raiz.style.zIndex = String(Math.max(1, Math.round(100000 - p.zc * 1000)) + (t.modo === 'segurado' ? 50000 : 0));
  const meia = (altura * escala * levanta) / 2;
  const deitado = Math.abs(Math.sin((t.giro * Math.PI) / 180));
  t.corpo.style.transform = `translate(-50%, -100%) translate(0, ${(meia * 0.75 * deitado).toFixed(1)}px) translate(0, ${(-meia).toFixed(1)}px) rotate(${t.giro.toFixed(1)}deg) translate(0, ${meia.toFixed(1)}px) rotate(${balanco.toFixed(1)}deg) scale(${(escala * levanta).toFixed(3)})`;
  const sombra = ((t.doce ? 0.7 : 1.5) * q.s / 70) * (1 - Math.min(0.6, t.z * 3));
  t.sombra.style.transform = `translate(0, ${(q.sy - p.sy + salto).toFixed(1)}px) scale(${sombra.toFixed(3)}, ${(sombra * 0.55).toFixed(3)})`;
  t.sombra.style.opacity = String(1 - Math.min(0.6, t.z * 2));
  t.dica.style.transform = `translate(-50%, -${(altura * escala + 6).toFixed(0)}px)`;
  const mostra = relogio < (t.balaoAte || 0);
  if (mostra !== t.balaoVis) {
    t.balaoVis = mostra;
    t.exclama.classList.toggle('visivel', mostra);
  }
  const mostraA = relogio < (t.anuncioAte || 0);
  if (mostraA !== t.anuncioVis) { t.anuncioVis = mostraA; t.anuncio.classList.toggle('visivel', mostraA); }
  if (mostraA) t.anuncio.style.transform = `translate(0px, -${(altura * escala + 68 * limitar(escala * 1.15, 0.55, 1.3)).toFixed(0)}px) scale(${limitar(escala * 1.15, 0.55, 1.3).toFixed(2)})`;
  if (mostra) t.exclama.style.transform = `translate(0px, -${(altura * escala + 8).toFixed(0)}px) scale(${limitar(escala * 1.15, 0.55, 1.3).toFixed(2)})`;
}
requestAnimationFrame(quadroCena);

/* Grade vermelha escura desenhada em perspectiva, com neblina no horizonte. */
function desenharGrade(v, W, H) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (fundo.width !== Math.round(W * dpr) || fundo.height !== Math.round(H * dpr)) {
    fundo.width = Math.round(W * dpr);
    fundo.height = Math.round(H * dpr);
  }
  const c = ctxFundo;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const horizonte = H / 2 - v.F * Math.tan(cam.pitch);
  // céu e chão
  const hy = limitar(horizonte, -2000, 4000);
  const ceu = c.createLinearGradient(0, hy - H * 0.6, 0, hy);
  ceu.addColorStop(0, '#060203');
  ceu.addColorStop(1, '#241a0e');
  c.fillStyle = ceu;
  c.fillRect(0, 0, W, Math.max(0, hy));
  c.fillStyle = '#0b0a09';
  c.fillRect(0, Math.max(0, hy), W, H);

  const perto = 0.3;
  const reta = (x0, z0, x1, z1) => {
    let a = vistaDe(v, x0, 0, z0);
    let b = vistaDe(v, x1, 0, z1);
    if (a[2] < perto && b[2] < perto) return;
    if (a[2] < perto) { const k = (perto - a[2]) / (b[2] - a[2]); a = a.map((n, i) => n + (b[i] - n) * k); }
    if (b[2] < perto) { const k = (perto - b[2]) / (a[2] - b[2]); b = b.map((n, i) => n + (a[i] - n) * k); }
    c.moveTo(W / 2 + (v.F * a[0]) / a[2], H / 2 - (v.F * a[1]) / a[2]);
    c.lineTo(W / 2 + (v.F * b[0]) / b[2], H / 2 - (v.F * b[1]) / b[2]);
  };
  const hw = AW / 2;
  const hd = AD / 2;
  const EXT = 72;
  c.lineCap = 'round';
  // grade distante, mais fraca
  c.beginPath();
  for (let i = -EXT; i <= EXT; i += 2) { reta(i, -EXT, i, EXT); reta(-EXT, i, EXT, i); }
  c.strokeStyle = 'rgba(125, 100, 60, .34)';
  c.lineWidth = 1;
  c.stroke();
  // arena
  c.save();
  c.shadowColor = '#b88a3c';
  c.shadowBlur = 6;
  c.beginPath();
  for (let i = -hw; i <= hw; i += 1) if (i % 4) reta(i, -hd, i, hd);
  for (let i = -hd; i <= hd; i += 1) if (i % 4) reta(-hw, i, hw, i);
  c.strokeStyle = 'rgba(165, 130, 72, .85)';
  c.lineWidth = 1.3;
  c.stroke();
  c.beginPath();
  for (let i = -hw; i <= hw; i += 4) reta(i, -hd, i, hd);
  for (let i = -hd; i <= hd; i += 5) reta(-hw, i, hw, i);
  c.strokeStyle = 'rgba(222, 189, 128, .95)';
  c.lineWidth = 2.2;
  c.stroke();
  c.beginPath();
  reta(-hw, -hd, hw, -hd); reta(hw, -hd, hw, hd); reta(hw, hd, -hw, hd); reta(-hw, hd, -hw, -hd);
  c.strokeStyle = '#d9b36a';
  c.lineWidth = 3;
  c.shadowBlur = 14;
  c.stroke();
  c.restore();
  // neblina: o que está longe some no horizonte
  const fim = Math.max(80, (H - horizonte) * 0.55);
  const nevoa = c.createLinearGradient(0, horizonte - 6, 0, horizonte + fim);
  nevoa.addColorStop(0, '#241a0e');
  nevoa.addColorStop(1, 'rgba(36, 26, 14, 0)');
  c.fillStyle = nevoa;
  c.fillRect(0, 0, W, H);
}

/* Câmera: arrastar o fundo move, botão direito (ou Shift) gira, roda do mouse aproxima. */
let arrastoCam = null;
palco.addEventListener('contextmenu', (e) => e.preventDefault());
palco.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.token, .cena-info, .cena-camera')) return;
  fecharInfo();
  const r = palco.getBoundingClientRect();
  const modo = e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey) ? 'gira' : e.button === 0 || e.pointerType !== 'mouse' ? 'move' : null;
  if (!modo) return;
  e.preventDefault();
  palco.setPointerCapture(e.pointerId);
  arrastoCam = { modo, id: e.pointerId, x: e.clientX, y: e.clientY };
  palco.classList.add('arrastando');
  void r;
});
palco.addEventListener('pointermove', (e) => {
  if (!arrastoCam || e.pointerId !== arrastoCam.id) return;
  const r = palco.getBoundingClientRect();
  if (arrastoCam.modo === 'gira') {
    cam.yaw += (e.clientX - arrastoCam.x) * 0.006;
    cam.pitch += (e.clientY - arrastoCam.y) * 0.004;
    ajustarCam(cam);
    Object.assign(camAlvo, cam);
  } else {
    const v = criarVista(r.width, r.height);
    const a = chao(v, arrastoCam.x - r.left, arrastoCam.y - r.top);
    const b = chao(v, e.clientX - r.left, e.clientY - r.top);
    if (a && b) {
      cam.tx += (a.x - b.x) * AW;
      cam.tz += (a.y - b.y) * AD;
      ajustarCam(cam);
      camAlvo.tx = cam.tx;
      camAlvo.tz = cam.tz;
    }
  }
  arrastoCam.x = e.clientX;
  arrastoCam.y = e.clientY;
});
const soltarCam = (e) => {
  if (!arrastoCam || e.pointerId !== arrastoCam.id) return;
  arrastoCam = null;
  palco.classList.remove('arrastando');
};
palco.addEventListener('pointerup', soltarCam);
palco.addEventListener('pointercancel', soltarCam);
palco.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist *= Math.exp(limitar(e.deltaY, -200, 200) * 0.0012);
  ajustarCam(cam);
  camAlvo.dist = cam.dist;
}, { passive: false });

/* ---------- Ligação com script.js e nuvem.js ---------- */

function renderInicio() {
  renderCena();
  renderCenaAdmin();
}

Object.assign(window.App, {
  entrarCena(acesso) {
    acessoCena = acesso;
    $('#avisoCena').textContent = '';
    renderInicio();
    publicarInicio();
    sortearCuriosidade();
  },

  sairCena() {
    acessoCena = null;
    cenaCfg.itens = [];
    cenaCfg.remotos.clear();
    curiosidadesRemotas.clear();
    tokensEnviados.clear();
    tokensAlheios.clear();
    doce?.raiz.remove();
    doce = null;
    curiosidadesEnviadas = null;
    sorteioRemoto = true;
    cenaUltima = '';
    clearTimeout(cenaTemporizador);
    renderInicio();
  },

  avisoCena(mensagem) { $('#avisoCena').textContent = mensagem; },

  definirCena(bruto) {
    let itens = [];
    try { itens = JSON.parse(bruto || '[]'); } catch { /* documento ilegível */ }
    cenaCfg.itens = (Array.isArray(itens) ? itens : []).filter((it) => it && typeof it === 'object' && it.i && (it.t === 'j' || it.t === 'm'));
    if (acessoCena?.ehAdmin) cenaUltima = JSON.stringify(cenaCfg.itens);
    renderInicio();
  },

  definirTokens(lista) {
    cenaCfg.remotos.clear();
    for (const { id, uid, dados } of lista) {
      try {
        const c = JSON.parse(dados);
        if (!idImagem(c.token)) continue;
        cenaCfg.remotos.set(id, {
          uid, f: texto(c.f), nome: texto(c.nome).slice(0, 100), jogador: texto(c.jogador).slice(0, 100), token: c.token,
          ataques: limparAtaques(c.a),
          efeitos: (Array.isArray(c.efeitos) ? c.efeitos : []).slice(0, 40).map((e) => ({
            n: texto(e.n).slice(0, 80), c: Math.max(0, Math.trunc(Number(e.c) || 0)), p: Math.max(0, Math.trunc(Number(e.p) || 0)),
          })),
        });
        // Cartão meu de uma ficha que não tem mais token: sai da nuvem.
        if (acessoCena && !acessoCena.ehAdmin && uid === acessoCena.meuUid && !estado.fichas.some((x) => x.id === c.f && x.token)) {
          acessoCena.apagarToken(c.f);
        }
      } catch { /* cartão ilegível */ }
    }
    renderInicio();
  },

  definirCuriosidades(lista) {
    curiosidadesRemotas.clear();
    for (const { uid, dados } of lista) {
      try {
        curiosidadesRemotas.set(uid, JSON.parse(dados).slice(0, 100)
          .map((c) => ({ t: texto(c.t).slice(0, 600), f: texto(c.f).slice(0, 100) })).filter((c) => c.t));
      } catch { /* ignora */ }
    }
    if (sorteioRemoto && curiosidadesRemotas.size) {
      sorteioRemoto = false;
      sortearCuriosidade();
    }
  },
});

sortearCuriosidade();
renderInicio();
