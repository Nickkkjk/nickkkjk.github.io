// Overlay do Estúdio para o OBS: lê, sem login, a música que o administrador publica no Firestore e a toca
// com o mesmo sintetizador do site, mostrando o piano roll das trilhas e o espectro.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const $ = (s) => document.querySelector(s);
const aviso = (mensagem) => { $('#aviso').textContent = mensagem; };
const jog = window.Sinte.criar();
const PASSOS = window.Sinte.PASSOS_COMPASSO;

let dados = null;
let textoMusica = '';
let chaveEvento = null;
let aberto = 0; // 0 = som ainda não liberado

async function iniciarSom(passo) {
  const ok = await jog.ativar();
  $('#ativarSom').hidden = ok;
  if (!ok) return;
  jog.tocar(passo);
}

function sincronizar(d, forcar = false) {
  const chave = `${d.q}|${d.n}|${d.e}`;
  const evento = forcar || chave !== chaveEvento;
  chaveEvento = chave;
  jog.definirLoop(d.l);
  if (evento) {
    if (d.t) iniciarSom(d.p); else jog.parar();
  } else if (d.t && !jog.tocando) iniciarSom(d.p);
  else if (!d.t && jog.tocando) jog.parar();
}

function aoReceber(texto) {
  if (!texto) { jog.parar(); dados = null; chaveEvento = null; $('#palco').hidden = true; return; }
  let d;
  try { d = JSON.parse(texto); } catch { return; }
  const musica = JSON.stringify(d.m);
  dados = d;
  if (musica !== textoMusica) { textoMusica = musica; jog.carregar(d.m); }
  $('#palco').hidden = false;
  sincronizar(d);
}

$('#ativarSom').addEventListener('click', async () => {
  if (await jog.ativar()) { $('#ativarSom').hidden = true; if (dados) sincronizar(dados, true); }
});

/* ---------- Desenho ---------- */

const canvas = $('#quadro');
function desenhar() {
  requestAnimationFrame(desenhar);
  if (!dados || $('#palco').hidden) return;
  $('#palco').classList.toggle('pausado', !jog.tocando);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = canvas.clientWidth;
  const A = canvas.clientHeight;
  if (!L || !A) return;
  if (canvas.width !== Math.round(L * dpr) || canvas.height !== Math.round(A * dpr)) { canvas.width = Math.round(L * dpr); canvas.height = Math.round(A * dpr); }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, L, A);
  const esc = L / 1888; // medidas projetadas em 1888 px de largura
  const m = jog.musica;
  const total = m.compassos * PASSOS;

  c.fillStyle = 'rgba(18,13,11,.86)';
  c.fillRect(0, 0, L, A);
  c.fillStyle = '#e3b261';
  c.fillRect(0, 0, 6 * esc, A);

  // Cabeçalho
  c.textBaseline = 'middle';
  c.font = `700 ${30 * esc}px Oswald, sans-serif`;
  c.fillStyle = '#fff1cf';
  c.fillText(`♪ ${(dados.n || 'Estúdio').toUpperCase()}`, 28 * esc, 34 * esc);
  const largTitulo = c.measureText(`♪ ${(dados.n || 'Estúdio').toUpperCase()}`).width;
  c.font = `500 ${20 * esc}px Oswald, sans-serif`;
  c.fillStyle = '#b3a18a';
  c.fillText(`${dados.q ? dados.q.toUpperCase() + '  ·  ' : ''}${m.bpm} BPM`, 28 * esc + largTitulo + 22 * esc, 36 * esc);
  // Legenda das trilhas
  let lx = L - 24 * esc;
  c.textAlign = 'right';
  const sol = m.trilhas.some((t) => t.solo);
  [...m.trilhas.keys()].reverse().forEach((i) => {
    const t = m.trilhas[i];
    const calado = sol ? !t.solo : t.mudo;
    c.font = `500 ${18 * esc}px Oswald, sans-serif`;
    const w = c.measureText(t.nome.toUpperCase()).width;
    c.fillStyle = calado ? '#6b5a48' : '#e8dcc3';
    c.fillText(t.nome.toUpperCase(), lx, 36 * esc);
    c.fillStyle = calado ? '#4a3c2e' : window.Sinte.CORES[i % window.Sinte.CORES.length];
    c.beginPath(); c.arc(lx - w - 12 * esc, 36 * esc, 6 * esc, 0, 7); c.fill();
    lx -= w + 40 * esc;
  });
  c.textAlign = 'left';

  // Região do roll (esquerda) e do espectro (direita)
  const x0 = 28 * esc;
  const y0 = 66 * esc;
  const larg = L - 56 * esc - 330 * esc;
  const alt = A - y0 - 24 * esc;
  const melodicas = m.trilhas.filter((t) => !window.Sinte.INSTRUMENTOS[t.inst].bateria);
  const todas = melodicas.flatMap((t) => t.notas.map((n) => n[1]));
  let minN = todas.length ? Math.min(...todas) : 55;
  let maxN = todas.length ? Math.max(...todas) : 67;
  if (maxN - minN < 11) { const meio = (maxN + minN) / 2; minN = Math.floor(meio - 6); maxN = minN + 12; }
  const temBat = m.trilhas.some((t) => window.Sinte.INSTRUMENTOS[t.inst].bateria);
  const altBat = temBat ? 54 * esc : 0;
  const altMel = alt - altBat - (temBat ? 8 * esc : 0);
  const cp = larg / total;
  c.fillStyle = 'rgba(255,255,255,.04)';
  c.fillRect(x0, y0, larg, alt);
  for (let p = 0; p <= total; p += 4) {
    c.fillStyle = p % PASSOS === 0 ? 'rgba(227,178,97,.7)' : 'rgba(255,255,255,.1)';
    c.fillRect(x0 + p * cp, y0, p % PASSOS === 0 ? 2 : 1, alt);
  }
  const hn = altMel / (maxN - minN + 1);
  m.trilhas.forEach((t, i) => {
    const calado = sol ? !t.solo : t.mudo;
    const bat = window.Sinte.INSTRUMENTOS[t.inst].bateria;
    c.fillStyle = window.Sinte.CORES[i % window.Sinte.CORES.length];
    c.globalAlpha = calado ? 0.18 : 0.95;
    for (const [p, v, d] of t.notas) {
      if (bat) {
        const hh = altBat / 6;
        c.fillRect(x0 + p * cp + 1, y0 + alt - altBat + (5 - v) * hh + 1, Math.max(3, cp - 2), hh - 2);
      } else {
        c.fillRect(x0 + p * cp + 1, y0 + (maxN - v) * hn + 1, Math.max(3, d * cp - 2), Math.max(3, hn - 2));
      }
    }
  });
  c.globalAlpha = 1;
  // Cabeça de reprodução
  const pos = jog.tocando ? jog.posicao() : -1;
  const ph = pos >= 0 ? pos : dados.p;
  if (jog.tocando && pos >= 0) {
    c.fillStyle = 'rgba(255,255,255,.12)';
    c.fillRect(x0, y0, ph * cp, alt);
  }
  c.fillStyle = '#fff';
  c.fillRect(x0 + ph * cp - 1, y0 - 6 * esc, 3, alt + 12 * esc);

  // Espectro
  const ex = x0 + larg + 36 * esc;
  const el = L - 28 * esc - ex;
  const d = jog.tocando ? jog.espectro() : null;
  const barras = 28;
  const lb = el / barras;
  for (let i = 0; i < barras; i++) {
    const v = d ? d[Math.floor(i ** 1.45 * 0.9) + 1] / 255 : 0;
    const h = Math.max(3 * esc, v * alt);
    c.fillStyle = '#e3b261';
    c.globalAlpha = 0.35 + v * 0.65;
    c.fillRect(ex + i * lb + 1, y0 + alt - h, lb - 2, h);
  }
  c.globalAlpha = 1;
  void aberto;
}
requestAnimationFrame(desenhar);

/* ---------- Firestore ---------- */

async function iniciar() {
  const token = new URLSearchParams(location.search).get('k') || '';
  if (!token) return aviso('Link incompleto: falta o código (?k=...).');
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) return aviso('firebase-config.js não está preenchido.');
  const [appSdk, db] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
  const banco = db.getFirestore(appSdk.initializeApp(firebaseConfig));
  db.onSnapshot(db.doc(banco, 'overlaysEstudio', token), (doc) => {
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
