// Overlay da música para o OBS: lê, sem login, o placar que o administrador publica no Firestore
// e desenha a pista (as notas do beatmap) acompanhando o jogador que está na frente.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const $ = (s) => document.querySelector(s);
const COR_NOTA = ['#4cc04a', '#e5393a', '#e6c52c', '#3b8fe0', '#e88a2a', '#f4f1ea'];
const LANE_ABERTA = 5; // Nota Aberta: barra branca que cobre as 5 faixas
const posLane = (lane) => (lane === LANE_ABERTA ? 0 : lane - 2);
/* Nota Aberta: barra branca arredondada que cobre as 5 faixas. */
function barraAberta(c, cx, y, lw, sc, alpha) {
  const w = lw * 4.9 * sc;
  const h = lw * 0.22 * sc;
  const r = h / 2;
  c.save();
  c.globalAlpha = Math.min(1, Math.max(0, alpha));
  c.shadowColor = '#ffffff';
  c.shadowBlur = 14 * sc;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(cx - w / 2 + r, y - h / 2);
  c.lineTo(cx + w / 2 - r, y - h / 2);
  c.arc(cx + w / 2 - r, y, r, -Math.PI / 2, Math.PI / 2);
  c.lineTo(cx - w / 2 + r, y + h / 2);
  c.arc(cx - w / 2 + r, y, r, Math.PI / 2, -Math.PI / 2);
  c.closePath();
  c.fill();
  c.restore();
}

const IMAGENS = ['primeiranota', 'segundanota', 'terceiranota', 'quartanota', 'quintanota'].map((n) => {
  const i = new Image();
  i.src = `ui/${n}.webp`;
  return i;
});
const PERSPECTIVA_K = 1.7;
const ROTULO = { espera: 'Aguardando', contagem: 'Começando', jogando: 'Jogando', pausa: 'Pausado' };

const aviso = (mensagem) => { $('#aviso').textContent = mensagem; };
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const limitar = (n, a, b) => Math.min(b, Math.max(a, n));
const caminhoSeguro = (p) => typeof p === 'string' && p.length > 0 && p.length < 200 && !/[\\?:*"<>|\u0000-\u001f]/.test(p) && !p.includes('..') && !p.startsWith('/');

function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(props)) {
    if (chave in no) no[chave] = valor;
    else no.setAttribute(chave, valor);
  }
  no.append(...filhos.filter((f) => f !== null && f !== undefined));
  return no;
}

/* Lê só o que a pista precisa do beatmap (mesmo formato do jogo; veja musicas/LEIA-ME.txt). */
function lerMapa(bruto) {
  const m = { titulo: '', artista: '', bpm: 0, offset: 0, queda: 1.8, notas: [], letras: [] };
  const tempo = (s, comOffset) => {
    const batidas = /b$/i.test(s);
    const n = Number(s.replace(/b$/i, ''));
    if (!Number.isFinite(n) || n < 0) return null;
    if (!batidas) return n;
    if (!(m.bpm > 0)) return null;
    return (comOffset ? m.offset : 0) + (n * 60) / m.bpm;
  };
  for (const bruta of bruto.replace(/^﻿/, '').split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith('#') || linha.startsWith('//')) continue;
    const cab = /^([A-Za-zÀ-ÿ_]+)\s*[:=]\s*(.*)$/.exec(linha);
    if (cab) {
      const valor = cab[2].replace(/\s+#.*$/, '').trim();
      const chave = semAcento(cab[1]);
      const num = (v, padrao = 0) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : padrao; };
      if (['titulo', 'nome', 'title'].includes(chave)) m.titulo = valor.slice(0, 80);
      else if (['artista', 'artist'].includes(chave)) m.artista = valor.slice(0, 80);
      else if (chave === 'bpm') m.bpm = limitar(num(valor), 0, 400);
      else if (['offset', 'deslocamento', 'inicio', 'atraso'].includes(chave)) m.offset = limitar(num(valor), 0, 600);
      else if (['queda', 'velocidade'].includes(chave)) m.queda = limitar(num(valor, 1.8), 0.8, 4);
      continue;
    }
    const letra = /^(\d+(?:[.,]\d+)?b?)\s+["“]([^"”]*)["”](?:\s*[:~]\s*(\d+(?:[.,]\d+)?b?))?(?:\s+#.*)?$/i.exec(linha);
    if (letra) {
      const t = tempo(letra[1].replace(',', '.'), true);
      const dur = letra[3] ? tempo(letra[3].replace(',', '.'), false) : 0;
      if (t !== null && dur !== null) m.letras.push({ t, texto: letra[2].trim().slice(0, 140), dur: dur > 0 ? dur : 0 });
      continue;
    }
    const nota = /^(\d+(?:[.,]\d+)?b?)\s+([0-5](?:\s*[+,\s]\s*[0-5])*)(?:\s*[:~]\s*(\d+(?:[.,]\d+)?b?))?(?:\s+#.*)?$/i.exec(linha);
    if (!nota) continue;
    const t = tempo(nota[1].replace(',', '.'), true);
    const dur = nota[3] ? tempo(nota[3].replace(',', '.'), false) : 0;
    if (t === null || dur === null) continue;
    for (const faixa of new Set(nota[2].match(/[0-5]/g).map(Number))) m.notas.push({ t, lane: faixa === 0 ? LANE_ABERTA : faixa - 1, dur: dur >= 0.2 ? dur : 0 });
  }
  m.notas.sort((a, b) => a.t - b.t || a.lane - b.lane);
  m.letras.sort((a, b) => a.t - b.t);
  return m;
}

const estado = {
  dados: null, mapa: null, musica: '', recebido: new Map(),
  ref: '', suave: 0, ultimo: 0,
};

async function carregarMapa(id) {
  estado.musica = id;
  estado.mapa = null;
  $('#titulo').textContent = '';
  if (!caminhoSeguro(id)) return;
  try {
    const r = await fetch('musicas/' + id.split('/').map(encodeURIComponent).join('/'), { cache: 'no-cache' });
    if (!r.ok) throw new Error('beatmap não encontrado');
    const mapa = lerMapa(await r.text());
    if (estado.musica !== id) return;
    estado.mapa = mapa;
    $('#titulo').textContent = [mapa.titulo, mapa.artista].filter(Boolean).join(' — ');
  } catch (erro) {
    console.error(erro);
    if (estado.musica === id) aviso('Não foi possível ler o beatmap desta música.');
  }
}

/* Jogador que a pista acompanha: quem ainda joga e tem a maior pontuação. */
function referencia() {
  const jogando = (estado.dados?.jogadores || []).filter((j) => ['contagem', 'jogando', 'pausa'].includes(j.s));
  return jogando.sort((a, b) => b.p - a.p || b.t - a.t)[0] || null;
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function desenharLista(d) {
  const caixa = $('#jogadores');
  const jogadores = [...d.jogadores].sort((a, b) => b.p - a.p || a.n.localeCompare(b.n));
  const ref = referencia();
  caixa.replaceChildren(
    el('h2', {}, 'Singing Machine'),
    ...jogadores.map((j, i) => el('div', { className: `jogador ${j.s}${j.s === 'fim' ? ' ' + (j.x === 'vitoria' ? 'vitoria' : 'derrota') : ''}${ref && ref.n === j.n ? ' foco' : ''}` },
      el('span', { className: 'pos' }, String(i + 1)),
      el('span', { className: 'nome' }, j.n),
      el('span', { className: 'pts' }, String(j.p)),
      el('span', { className: 'info' }, j.s === 'fim' ? (j.x === 'vitoria' ? 'Venceu' : 'Perdeu') : ROTULO[j.s] || ''),
      el('span', { className: 'combo' }, j.s === 'jogando' || j.s === 'pausa' ? el('b', {}, 'x' + j.c) : `máx x${j.m}`))));
}

function aoReceber(texto) {
  let d = null;
  try { d = texto ? JSON.parse(texto) : null; } catch { d = null; }
  if (!d || !Array.isArray(d.jogadores) || !d.jogadores.length) {
    estado.dados = null;
    for (const id of ['jogadores', 'palco', 'resumo']) $('#' + id).hidden = true;
    return;
  }
  const agora = performance.now();
  for (const j of d.jogadores) {
    const r = estado.recebido.get(j.n);
    if (!r || r.t !== j.t || r.s !== j.s) estado.recebido.set(j.n, { t: j.t, s: j.s, em: agora });
  }
  estado.dados = d;
  if (d.musica !== estado.musica) carregarMapa(d.musica);
  for (const id of ['jogadores', 'palco', 'resumo']) $('#' + id).hidden = false;
  desenharLista(d);
}

/* ---------- Pista em perspectiva (a mesma do jogo) ---------- */

const pista = $('#pista');
const c = pista.getContext('2d');
const escalaDeD = (d) => 1 / (1 + PERSPECTIVA_K * Math.max(d, -0.3));

/* Letra (lyrics) mostrada no topo da tela: a última cujo tempo já passou, até a próxima ou até acabar a duração (se houver).
   Retorna { texto, t, dur } ou null (texto vazio = apaga a letra). */
function letraEm(letras, T) {
  let atual = null;
  for (const l of letras || []) { if (l.t <= T) atual = l; else break; }
  if (!atual || !atual.texto || (atual.dur > 0 && T > atual.t + atual.dur)) return null;
  return atual;
}

/* Desenha a letra centralizada, quebrando em linhas, com contorno para ler sobre qualquer vídeo. */
function desenharLetra(c, l, T, cx, y, w) {
  if (!l) return;
  const alfa = limitar((T - l.t) / 0.18, 0, 1) * (l.dur > 0 ? limitar((l.t + l.dur - T) / 0.25, 0, 1) : 1);
  if (alfa <= 0) return;
  const tam = Math.round(limitar(w * 0.04, 18, 38));
  const maxL = Math.min(w * 0.92, 1000);
  c.save();
  c.font = `700 ${tam}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  const linhas = [];
  let atual = '';
  for (const palavra of l.texto.split(/\s+/)) {
    const teste = atual ? atual + ' ' + palavra : palavra;
    if (atual && c.measureText(teste).width > maxL) { linhas.push(atual); atual = palavra; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  const alto = tam * 1.25;
  const larguraMax = Math.max(...linhas.map((x) => c.measureText(x).width));
  c.globalAlpha = alfa;
  c.fillStyle = 'rgba(0,0,0,.45)';
  const pad = tam * 0.45;
  c.beginPath();
  c.roundRect(cx - larguraMax / 2 - pad, y - pad * 0.6, larguraMax + pad * 2, alto * linhas.length + pad * 1.2, tam * 0.4);
  c.fill();
  c.lineJoin = 'round';
  c.lineWidth = Math.max(3, tam * 0.16);
  c.strokeStyle = '#000';
  c.fillStyle = '#fff';
  linhas.forEach((x, i) => { c.strokeText(x, cx, y + i * alto); c.fillText(x, cx, y + i * alto); });
  c.restore();
}

function desenharPista(T, ref) {
  const dpr = window.devicePixelRatio || 1;
  const w = pista.clientWidth;
  const h = pista.clientHeight;
  if (!w || !h) return;
  if (pista.width !== Math.round(w * dpr) || pista.height !== Math.round(h * dpr)) {
    pista.width = Math.round(w * dpr);
    pista.height = Math.round(h * dpr);
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const larg = Math.min(w * 0.9, 600);
  const lw = larg / 5;
  const g = { hitY: h * 0.84, topY: h * 0.12, sFar: 1 / (1 + PERSPECTIVA_K) };
  const cx = w / 2;
  const yDe = (sc) => g.topY + ((g.hitY - g.topY) * (sc - g.sFar)) / (1 - g.sFar);
  const sBase = g.sFar + ((h - g.topY) / (g.hitY - g.topY)) * (1 - g.sFar);
  const xLado = (lado, sc) => cx + lado * (larg / 2) * sc;

  const grad = c.createLinearGradient(0, g.topY, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.35, 'rgba(0,0,0,.5)');
  grad.addColorStop(1, 'rgba(0,0,0,.78)');
  c.beginPath();
  c.moveTo(xLado(-1, g.sFar), g.topY);
  c.lineTo(xLado(1, g.sFar), g.topY);
  c.lineTo(xLado(1, sBase), h);
  c.lineTo(xLado(-1, sBase), h);
  c.closePath();
  c.fillStyle = grad;
  c.fill();
  for (let i = 0; i <= 5; i++) {
    const lado = (i - 2.5) / 2.5;
    const borda = i === 0 || i === 5;
    const lg = c.createLinearGradient(0, g.topY, 0, h);
    lg.addColorStop(0, borda ? 'rgba(232,194,122,0)' : 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, borda ? 'rgba(232,194,122,.85)' : 'rgba(255,255,255,.2)');
    lg.addColorStop(1, borda ? 'rgba(232,194,122,.95)' : 'rgba(255,255,255,.28)');
    c.strokeStyle = lg;
    c.lineWidth = borda ? 3 : 1.5;
    c.beginPath();
    c.moveTo(xLado(lado, g.sFar), g.topY);
    c.lineTo(xLado(lado, sBase), h);
    c.stroke();
  }
  const mapa = estado.mapa;
  const queda = mapa?.queda || 1.8;
  if (mapa) {
    const passo = mapa.bpm > 0 ? 60 / mapa.bpm : 1;
    const origem = mapa.bpm > 0 ? mapa.offset : 0;
    for (let k = Math.max(0, Math.ceil((T - 0.25 - origem) / passo)); origem + k * passo <= T + queda; k++) {
      const d = (origem + k * passo - T) / queda;
      const sc = escalaDeD(d);
      const y = yDe(sc);
      c.strokeStyle = `rgba(255,255,255,${(k % 4 === 0 ? 0.22 : 0.1) * limitar((1 - d) * 2, 0, 1)})`;
      c.lineWidth = k % 4 === 0 ? 2 : 1;
      c.beginPath();
      c.moveTo(xLado(-1, sc), y);
      c.lineTo(xLado(1, sc), y);
      c.stroke();
    }
  }
  c.fillStyle = 'rgba(255,255,255,.3)';
  c.fillRect(xLado(-1, 1), g.hitY - 2, larg, 4);
  barraAberta(c, cx, g.hitY, lw, 1, 0.3);
  for (let l = 0; l < 5; l++) {
    const x = cx + (l - 2) * lw;
    c.beginPath();
    c.ellipse(x, g.hitY, lw * 0.4, lw * 0.27, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,.6)';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = COR_NOTA[l];
    c.globalAlpha = 0.7;
    c.stroke();
    c.globalAlpha = 1;
  }
  if (!mapa || !ref) return;

  const visiveis = mapa.notas.filter((n) => n.t - T <= queda + 0.05 && n.t + n.dur - T >= -0.12);
  for (let i = visiveis.length - 1; i >= 0; i--) {
    const n = visiveis[i];
    const d = (n.t - T) / queda;
    const sc = escalaDeD(d);
    const x = cx + posLane(n.lane) * lw * sc;
    const y = yDe(sc);
    const surge = limitar((1 - d) * 4, 0, 1);
    if (n.dur > 0) {
      const d1 = Math.max(d, 0);
      const d2 = Math.min(1, (n.t + n.dur - T) / queda);
      if (d2 > d1) {
        const s1 = escalaDeD(d1);
        const s2 = escalaDeD(d2);
        const y1 = yDe(s1);
        const y2 = yDe(s2);
        const x1 = cx + posLane(n.lane) * lw * s1;
        const x2 = cx + posLane(n.lane) * lw * s2;
        const meia = n.lane === LANE_ABERTA ? 2.35 : 0.13;
        c.globalAlpha = (n.lane === LANE_ABERTA ? 0.36 : 0.8) * surge;
        c.fillStyle = COR_NOTA[n.lane];
        c.beginPath();
        c.moveTo(x1 - lw * meia * s1, y1);
        c.lineTo(x1 + lw * meia * s1, y1);
        c.lineTo(x2 + lw * meia * s2, y2);
        c.lineTo(x2 - lw * meia * s2, y2);
        c.closePath();
        c.fill();
        c.globalAlpha = 1;
      }
    }
    if (d < -0.03) continue; // a cabeça da nota some ao passar da linha de acerto
    if (n.lane === LANE_ABERTA) { barraAberta(c, x, y, lw, sc, surge); continue; }
    const img = IMAGENS[n.lane];
    if (!img.complete || !img.naturalWidth) continue;
    const escala = Math.min((lw * 0.84) / img.naturalWidth, (lw * 0.92) / img.naturalHeight) * sc;
    c.globalAlpha = surge;
    c.drawImage(img, x - (img.naturalWidth * escala) / 2, y - (img.naturalHeight * escala) / 2, img.naturalWidth * escala, img.naturalHeight * escala);
    c.globalAlpha = 1;
  }
  desenharLetra(c, letraEm(mapa.letras, T), T, cx, h * 0.04, w);
  if (ref.s === 'contagem' && T < 0) {
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 72px Oswald, sans-serif';
    c.fillText(String(Math.ceil(-T)), cx, h * 0.4);
  }
}

/* ---------- Quadro a quadro: relógio da música, maior combo e tempo restante ---------- */

function quadro(agora) {
  requestAnimationFrame(quadro);
  const d = estado.dados;
  if (!d) return;
  const dt = Math.min(0.1, Math.max(0, (agora - estado.ultimo) / 1000));
  estado.ultimo = agora;
  const ref = referencia();
  let T = 0;
  if (ref) {
    const r = estado.recebido.get(ref.n);
    const alvo = (r?.t ?? ref.t) + (['contagem', 'jogando'].includes(ref.s) && r ? (agora - r.em) / 1000 : 0);
    if (estado.ref !== ref.n || Math.abs(alvo - estado.suave) > 0.6) estado.suave = alvo;
    else estado.suave += (alvo - estado.suave) * Math.min(1, dt * 8);
    estado.ref = ref.n;
    T = estado.suave;
  } else estado.ref = '';
  desenharPista(T, ref);

  let melhor = { v: 0, n: '' };
  for (const j of d.jogadores) {
    const v = Math.max(j.m || 0, ['jogando', 'pausa'].includes(j.s) ? j.c || 0 : 0);
    if (v > melhor.v) melhor = { v, n: j.n };
  }
  const caixaCombo = $('#maiorCombo');
  caixaCombo.querySelector('strong').textContent = String(melhor.v);
  caixaCombo.querySelector('span').textContent = melhor.n;
  const caixaTempo = $('#tempo');
  const dur = d.dur || 0;
  let restante = null;
  if (ref && dur) restante = Math.max(0, dur - Math.max(0, T));
  else if (!ref && d.jogadores.every((j) => j.s === 'fim')) restante = 0;
  caixaTempo.querySelector('strong').textContent = restante === null ? '--:--' : mmss(Math.ceil(restante));
  caixaTempo.querySelector('span').textContent = ref ? ref.n : '';
  caixaTempo.classList.toggle('curto', restante !== null && restante > 0 && restante <= 10);
}

async function iniciar() {
  const token = new URLSearchParams(location.search).get('k') || '';
  if (!token) return aviso('Link incompleto: falta o código (?k=...).');
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) return aviso('firebase-config.js não está preenchido.');
  const [appSdk, db] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
  const banco = db.getFirestore(appSdk.initializeApp(firebaseConfig));
  requestAnimationFrame(quadro);
  db.onSnapshot(db.doc(banco, 'overlaysMusica', token), (doc) => {
    if (!doc.exists()) {
      aoReceber('');
      return aviso('Link inválido ou desativado. Gere outro no site.');
    }
    aviso('');
    aoReceber(doc.data().dados);
  }, (erro) => {
    console.error(erro);
    aviso('Não foi possível ler o overlay (' + erro.code + '). Confira se o firestore.rules foi publicado.');
  });
}

iniciar().catch((erro) => { console.error(erro); aviso('Falha ao conectar ao Firebase.'); });
