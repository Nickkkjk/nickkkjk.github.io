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

// Área em que os tokens andam (em fração do quadro, medida na imagem Grid.png de 1000 x 500).
const Y_MIN = 0.34;
const Y_MAX = 0.665;
const limitesX = (y) => {
  const t = limitar((y - 0.33) / 0.34, 0, 1);
  const borda = 0.1 * (1 - t) + 0.035;
  return [borda, 1 - borda];
};
const maisPerto = (x, y) => {
  const ny = limitar(y, Y_MIN, Y_MAX);
  const [a, b] = limitesX(ny);
  return { x: limitar(x, a, b), y: ny };
};
const naGrade = (x, y) => {
  const p = maisPerto(x, y);
  return Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6;
};
const sortearAlvo = () => {
  const y = Y_MIN + Math.random() * (Y_MAX - Y_MIN);
  const [a, b] = limitesX(y);
  return { x: a + Math.random() * (b - a), y };
};

const tokensCena = new Map(); // id do item -> token na tela
const palco = $('#cena');
const camada = el('div', { className: 'camada-tokens' });
const avisoVazio = el('p', { className: 'vazio cena-vazia' });
const painelInfo = el('div', { className: 'cena-info', hidden: true });
palco.append(camada, avisoVazio, painelInfo);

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

function criarToken(it) {
  const dica = el('div', { className: 'dica' });
  const sombra = el('div', { className: 'sombra' });
  const img = el('img', { alt: '', draggable: false });
  const corpo = el('div', { className: 'corpo' }, img);
  const raiz = el('div', { className: 'token entrando' }, sombra, corpo, dica);
  const alvo = sortearAlvo();
  const t = {
    id: it.i, raiz, corpo, img, sombra, dica, dados: null, chaveImagem: '',
    x: alvo.x, y: alvo.y, z: 0, vx: 0, vy: 0, vz: 0, alvo: sortearAlvo(), espera: Math.random() * 2,
    modo: 'anda', fase: Math.random() * 6.28, giro: 0, altura: 0, toque: null, movimento: 0,
  };
  setTimeout(() => raiz.classList.remove('entrando'), 600);

  raiz.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const r = palco.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    raiz.setPointerCapture(e.pointerId);
    t.modo = 'segurado';
    t.vx = t.vy = 0;
    t.toque = { dx: t.x - px, dy: t.y - py, ini: performance.now(), x0: e.clientX, y0: e.clientY, moveu: false, hist: [] };
    raiz.classList.add('segurado');
  });
  raiz.addEventListener('pointermove', (e) => {
    if (t.modo !== 'segurado' || !t.toque) return;
    const r = palco.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    t.x = limitar(px + t.toque.dx, 0.03, 0.97);
    t.y = limitar(py + t.toque.dy, 0.12, 0.97);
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
    if (e.type === 'pointercancel') { t.modo = naGrade(t.x, t.y) ? 'anda' : 'volta'; return; }
    if (!toque.moveu && performance.now() - toque.ini < 600) {
      t.modo = 'anda';
      t.espera = 1;
      abrirInfo(t);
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
    if (veloz) { t.modo = 'voa'; t.vz = 0.5; t.z = Math.max(t.z, 0.02); } else t.modo = naGrade(t.x, t.y) ? 'anda' : 'volta';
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
function quadroCena(agora) {
  requestAnimationFrame(quadroCena);
  const dt = Math.min(0.05, (agora - ultimoQuadro) / 1000);
  ultimoQuadro = agora;
  if (!palco.offsetParent) return;
  const W = palco.clientWidth;
  const H = palco.clientHeight;
  for (const t of tokensCena.values()) moverToken(t, dt, W, H, agora / 1000);
}

function moverToken(t, dt, W, H, relogio) {
  let balanco = 0;
  let pulo = 0;
  if (t.modo === 'anda' || t.modo === 'volta') {
    const rapido = t.modo === 'volta';
    if (t.modo === 'anda' && t.espera > 0) {
      t.espera -= dt;
      balanco = Math.sin(relogio * 2 + t.fase) * 1.2;
      if (t.espera <= 0) t.alvo = sortearAlvo();
    } else {
      if (rapido) t.alvo = maisPerto(t.x, t.y);
      const dx = t.alvo.x - t.x;
      const dy = (t.alvo.y - t.y) * 2; // a profundidade custa mais para andar
      const dist = Math.hypot(dx, dy);
      const passo = (rapido ? 0.28 : 0.07) * dt;
      if (dist <= passo) {
        t.x = t.alvo.x;
        t.y = t.alvo.y;
        t.modo = 'anda';
        t.espera = 1 + Math.random() * 3;
      } else {
        t.x += (dx / dist) * passo;
        t.y += (dy / dist) * passo * 0.5;
        t.fase += dt * 9;
        balanco = Math.sin(t.fase) * 7;
        pulo = Math.abs(Math.sin(t.fase)) * H * 0.014;
      }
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
    if (t.x < 0.03 || t.x > 0.97) { t.x = limitar(t.x, 0.03, 0.97); t.vx *= -0.55; }
    if (t.y < 0.12 || t.y > 0.97) { t.y = limitar(t.y, 0.12, 0.97); t.vy *= -0.55; }
    if (t.z <= 0) {
      t.z = 0;
      if (Math.abs(t.vz) > 0.16) t.vz = -t.vz * 0.38; else t.vz = 0;
    }
    const atrito = Math.pow(0.5, dt / (t.z > 0 ? 0.9 : 0.16));
    t.vx *= atrito;
    t.vy *= atrito;
    balanco = limitar(t.vx * 40, -35, 35);
    if (t.z === 0 && t.vz === 0 && Math.hypot(t.vx, t.vy) < 0.03) {
      t.modo = naGrade(t.x, t.y) ? 'anda' : 'volta';
      t.espera = 0.6;
    }
  }
  // Perspectiva: quanto mais ao fundo da grade, menor.
  const profundidade = limitar((t.y - Y_MIN) / (Y_MAX - Y_MIN), 0, 1);
  const escala = 0.62 + 0.38 * profundidade;
  const altura = Math.round(H * 0.3);
  if (t.altura !== altura) { t.corpo.style.height = altura + 'px'; t.altura = altura; }
  const levanta = t.modo === 'segurado' ? 1.1 : 1;
  const px = t.x * W;
  const py = t.y * H;
  t.raiz.style.transform = `translate(${px.toFixed(1)}px, ${(py - t.z * H - pulo).toFixed(1)}px)`;
  t.raiz.style.zIndex = String(Math.round(t.y * 1000) + (t.modo === 'segurado' || t.z > 0 ? 500 : 0));
  t.corpo.style.transform = `translate(-50%, -100%) rotate(${balanco.toFixed(1)}deg) scale(${(escala * levanta).toFixed(3)})`;
  const sombra = escala * (1 - Math.min(0.6, t.z * 3));
  t.sombra.style.transform = `translate(0, ${(t.z * H).toFixed(1)}px) scale(${sombra.toFixed(3)})`;
  t.sombra.style.opacity = String(1 - Math.min(0.6, t.z * 2));
  t.dica.style.transform = `translate(-50%, -${(altura * escala + 6).toFixed(0)}px)`;
}
requestAnimationFrame(quadroCena);

palco.addEventListener('pointerdown', (e) => { if (!e.target.closest('.token, .cena-info')) fecharInfo(); });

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
