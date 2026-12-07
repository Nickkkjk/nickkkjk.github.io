'use strict';
/* Tela inicial: fato curioso, botão ShareX e a Cena de tokens.
   Roda depois de script.js (usa as funções e variáveis dele) e antes de nuvem.js. */

/* ---------- Fato curioso ---------- */

const DICAS_INICIO = [
  'Perícias rolam d20: com mais de um dado de treinamento, vale o maior resultado.',
  'Clique em um item, E.G.O. ou ataque para expandir o cartão. "Editar" abre as opções, inclusive Excluir.',
  'Escreva [Nome do Efeito] em qualquer descrição para mostrar o ícone e a explicação do efeito.',
  'Formatação de texto: **negrito**, *itálico*, __sublinhado__ e {20:texto maior}.',
  'O botão "Rolar crítico" multiplica os dados e os bônus do ataque pelo Multiplicador dele.',
  'A Chance de Corrosão dos E.G.O.s sobe 2% para cada 1% de sanidade abaixo de 50%.',
  'A Humanitas pode passar do limite, mas o perigo sobe a cada múltiplo dele.',
  'Na aba Combate dá para acompanhar iniciativa, vida, sanidade e PE de todos os participantes.',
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
    for (const c of f.curiosidades || []) todas.push({ t: c.nome, f: f.nome || 'Ficha sem nome' });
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

/* ---------- ShareX ---------- */

let somShareX = null;
$('#btnShareX').addEventListener('click', () => {
  const botao = $('#btnShareX');
  somShareX ??= new Audio('sons/ShareX.mp3');
  somShareX.volume = 0.85;
  somShareX.currentTime = 0;
  botao.classList.add('tocando');
  somShareX.onended = somShareX.onpause = () => botao.classList.remove('tocando');
  somShareX.play()?.catch(() => botao.classList.remove('tocando'));
});

/* ---------- Dados da Cena ---------- */

const cenaCfg = { itens: [], remotos: new Map() }; // itens do documento; cartões de token de cada jogador
const abreviar = (e) => ({ n: e.nome, c: e.contador, p: e.potencia });

/* Cartão público de token de uma ficha: tudo o que os outros jogadores podem ver dela. */
const cartaoToken = (f) => JSON.stringify({
  f: f.id, nome: f.nome, jogador: f.jogador, token: f.token, efeitos: f.efeitos.map(abreviar),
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
      const cartao = cartaoToken(f);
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
    .map((c) => ({ t: c.nome, f: f.nome || 'Ficha sem nome' }))).slice(0, 100));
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
      const cartao = cartaoToken(a.ficha);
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
    if (item.vn) { item.nome = f.nome; item.jogador = f.jogador; }
    if (item.ve) item.efeitos = f.efeitos.map(abreviar);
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
      el('div', { className: 'quem' }, f.nome || 'Ficha sem nome', el('small', {}, 'Sua ficha')),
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
      el('div', { className: 'quem' }, c.nome || 'Ficha sem nome', el('small', {}, nomeDoDono(c.uid))),
      el('label', {}, el('input', {
        type: 'checkbox', checked: !!it,
        onchange: (e) => alterar(() => {
          if (e.target.checked) cenaCfg.itens.push({ i: novoId(), t: 'j', uid: c.uid, f: c.f });
          else cenaCfg.itens = cenaCfg.itens.filter((x) => x !== it);
        }),
      }), 'Na Cena')));
  }
  $('#listaCena').replaceChildren(...(linhas.length ? linhas
    : [vazio('Nenhum token enviado ainda. Cada jogador envia o token pela ficha (botão "Token").')]));
}

/* ---------- Cena: tokens que andam sobre a grade ---------- */

/* O chão é um retângulo de AW x AD unidades. Posições dos tokens são frações dele (x: esquerda-direita,
   y: fundo-frente) e z é a altura (fração de ZK unidades). A câmera é projetada em perspectiva. */
const AW = 16;
const AD = 10;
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

const CAM_PADRAO = { tx: 0, tz: 0, yaw: 0, pitch: 0.62, dist: 12.5 };
const cam = { ...CAM_PADRAO };
const camAlvo = { ...CAM_PADRAO };
const LIMITES_CAM = { pitch: [0.25, 1.35], dist: [5, 30], tx: [-14, 14], tz: [-10, 10] };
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
      nome: c.nome || 'Ficha sem nome', jogador: c.jogador || '', imagem: { uid: it.uid, id: c.token },
      efeitos: c.efeitos, oculto: false,
    } : null;
  }
  return {
    nome: it.vn ? it.nome || 'Ficha sem nome' : null,
    jogador: it.vn ? it.jogador || '' : null,
    imagem: it.rev ? { uid: it.uid, id: it.token } : { dados: it.sil },
    efeitos: it.ve ? it.efeitos || [] : null,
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
  const exclama = el('div', { className: 'exclama' });
  const sombra = el('div', { className: 'sombra' });
  const img = el('img', { alt: '', draggable: false });
  const corpo = el('div', { className: 'corpo' }, img);
  const raiz = el('div', { className: 'token entrando' + (ehDoce ? ' doce' : '') }, sombra, corpo, dica, exclama);
  const alvo = sortearAlvo();
  const t = {
    id: it.i, raiz, corpo, img, sombra, dica, exclama, doce: ehDoce, dados: null, chaveImagem: '',
    x: alvo.x, y: alvo.y, z: 0, vx: 0, vy: 0, vz: 0, alvo: sortearAlvo(), espera: Math.random() * 2,
    modo: 'anda', fase: Math.random() * 6.28, giro: 0, altura: 0, toque: null, movimento: 0,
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
      t.vx = limitar((ultimo.x - primeiro.x) / dt, -3, 3);
      t.vy = limitar((ultimo.y - primeiro.y) / dt, -3, 3);
    }
    const veloz = Math.hypot(t.vx, t.vy) > 0.25;
    if (veloz) {
      t.modo = 'voa'; t.vz = 0.5; t.z = Math.max(t.z, 0.02);
      t.dirGiro = Math.sign(t.vx) || t.dirGiro || 1;
      if (!ehDoce) t.lance = { origem: t, strike: false };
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
  if (!palco.offsetParent) return;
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
      if (forca < 0.1) continue;
      const [atq, alvo] = vel(a) >= vel(b) ? [a, b] : [b, a];
      atq.lance ||= { origem: atq, strike: false };
      const { lance } = atq;
      const vx = atq.vx;
      const vy = atq.vy;
      atq.colide = alvo.colide = relogio + 0.25;
      somPelucia(forca / 1.8);
      if (Math.random() < 0.75) {
        // 75%: o token atingido cai.
        alvo.modo = 'caido';
        alvo.vx = alvo.vy = alvo.vz = 0;
        alvo.lado = Math.sign(vx) || 1;
        alvo.caidoAte = relogio + 1 + Math.random();
        alvo.lance = lance;
        atq.vx *= 0.6;
        atq.vy *= 0.6;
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
    if ((t.modo === 'anda' || t.modo === 'volta') && relogio >= (t.sem || 0)) {
      t.modo = 'susto';
      t.sustoDur = 0.5 + Math.random() * 0.25;
      t.sustoAte = relogio + t.sustoDur;
    }
  }
}

$('#btnDoce').addEventListener('click', jogarDoce);

/* ---------- Som de pelúcia ---------- */

const piscinaPelucia = [];
let proximaPelucia = 0;
let ultimaPelucia = 0;
function somPelucia(forca) {
  if (!somLigado) return;
  const agora = performance.now();
  if (agora - ultimaPelucia < 60) return;
  ultimaPelucia = agora;
  if (!piscinaPelucia.length) for (let i = 0; i < 4; i++) piscinaPelucia.push(new Audio('sons/pelucia.mp3'));
  const som = piscinaPelucia[proximaPelucia++ % piscinaPelucia.length];
  som.volume = limitar(0.25 + forca * 0.6, 0.2, 0.9);
  som.currentTime = 0;
  som.play()?.catch(() => {});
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
  } else if (t.modo === 'caido') {
    const alvoGiro = Math.round(t.giro / 360) * 360 + 90 * (t.lado || 1);
    t.giro += (alvoGiro - t.giro) * Math.min(1, dt * 9);
    t.z += (0 - t.z) * Math.min(1, dt * 14);
    if (relogio >= t.caidoAte) { t.modo = 'anda'; t.espera = 0.3; }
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
      const passo = (rapido ? 4.5 : 1.1) * dt; // unidades por segundo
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
      if (!t.doce && Math.abs(t.vx) > 0.08) somPelucia(Math.abs(t.vx) / 1.5);
      t.vx *= -0.55;
    }
    if (t.y < 0.02 || t.y > 0.98) {
      t.y = limitar(t.y, 0.02, 0.98);
      if (!t.doce && Math.abs(t.vy) > 0.08) somPelucia(Math.abs(t.vy) / 1.5);
      t.vy *= -0.55;
    }
    if (t.z <= 0) {
      t.z = 0;
      if (Math.abs(t.vz) > 0.16) {
        if (!t.doce) somPelucia(Math.abs(t.vz) / 1.1);
        t.vz = -t.vz * 0.38;
      } else t.vz = 0;
    }
    const atrito = Math.pow(0.5, dt / (t.z > 0 ? 0.9 : 0.16));
    t.vx *= atrito;
    t.vy *= atrito;
    if (Math.abs(t.vx) > 0.02) t.dirGiro = Math.sign(t.vx);
    t.giro += (t.dirGiro || 1) * limitar(Math.hypot(t.vx, t.vy) * 700 + (t.z > 0 ? 250 : 0), 0, 1100) * dt;
    if (t.z === 0 && t.vz === 0 && Math.hypot(t.vx, t.vy) < 0.03) {
      if (t.doce) { t.modo = 'parado'; } else {
        t.modo = 'caido'; // arremessado: termina deitado por 1 a 2 segundos
        t.lado = t.dirGiro || 1;
        t.caidoAte = relogio + 1 + Math.random();
        if (t.lance) verStrike(t.lance);
      }
      t.espera = 0.6;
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
  const emocao = t.modo === 'susto' ? 'assustado' : feliz ? 'feliz' : '';
  if (t.emocao !== emocao) {
    t.emocao = emocao;
    t.raiz.classList.toggle('assustado', emocao === 'assustado');
    t.raiz.classList.toggle('feliz', emocao === 'feliz');
  }
  if (emocao) t.exclama.style.transform = `translate(-50%, -${(altura * escala + 10).toFixed(0)}px)`;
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
  ceu.addColorStop(1, '#2b0b10');
  c.fillStyle = ceu;
  c.fillRect(0, 0, W, Math.max(0, hy));
  c.fillStyle = '#0d0507';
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
  const EXT = 36;
  c.lineCap = 'round';
  // grade distante, mais fraca
  c.beginPath();
  for (let i = -EXT; i <= EXT; i += 2) { reta(i, -EXT, i, EXT); reta(-EXT, i, EXT, i); }
  c.strokeStyle = 'rgba(110, 10, 18, .38)';
  c.lineWidth = 1;
  c.stroke();
  // arena
  c.save();
  c.shadowColor = '#b00014';
  c.shadowBlur = 6;
  c.beginPath();
  for (let i = -hw; i <= hw; i += 1) if (i % 4) reta(i, -hd, i, hd);
  for (let i = -hd; i <= hd; i += 1) if (i % 4) reta(-hw, i, hw, i);
  c.strokeStyle = 'rgba(140, 14, 24, .9)';
  c.lineWidth = 1.3;
  c.stroke();
  c.beginPath();
  for (let i = -hw; i <= hw; i += 4) reta(i, -hd, i, hd);
  for (let i = -hd; i <= hd; i += 5) reta(-hw, i, hw, i);
  c.strokeStyle = 'rgba(190, 22, 34, .95)';
  c.lineWidth = 2.2;
  c.stroke();
  c.beginPath();
  reta(-hw, -hd, hw, -hd); reta(hw, -hd, hw, hd); reta(hw, hd, -hw, hd); reta(-hw, hd, -hw, -hd);
  c.strokeStyle = '#e0303c';
  c.lineWidth = 3;
  c.shadowBlur = 14;
  c.stroke();
  c.restore();
  // neblina: o que está longe some no horizonte
  const fim = Math.max(80, (H - horizonte) * 0.55);
  const nevoa = c.createLinearGradient(0, horizonte - 6, 0, horizonte + fim);
  nevoa.addColorStop(0, '#2b0b10');
  nevoa.addColorStop(1, 'rgba(43, 11, 16, 0)');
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
