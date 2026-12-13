'use strict';
/* Editor de beatmaps do Singing Machine (somente administradores).
   Pista na vertical como no jogo (futuro em cima, linha de acerto embaixo), com forma de onda, grade de batidas,
   play/pausa/retroceder, notas editáveis com o mouse e exportação do arquivo de beatmap.
   Usa o que minigames.js já define (lerMapa, lerLista, carregarAudio, COR_NOTA, imagensNota...). */

const emDlg = $('#editorMapa');
let em = null; // estado do editor aberto
let emCriado = false;
const emR = {}; // referências de elementos
let emCtxAudio = null;

const emFmt = (s) => {
  const n = Math.max(0, s);
  const m = Math.floor(n / 60);
  return `${m}:${(n - m * 60).toFixed(3).padStart(6, '0')}`;
};

/* ---------- Abrir / fechar ---------- */

function emAbrir() {
  if (!mg.acesso?.ehAdmin) return;
  if (!emCriado) emMontar();
  if (!emDlg.open) emDlg.showModal();
  if (!em) emNovoVazio();
  emAjustarCanvas();
  emPreencher();
  cancelAnimationFrame(em.raf);
  em.raf = requestAnimationFrame(emQuadro);
}

async function emFechar(forcar = false) {
  if (em?.sujo && !forcar && !(await confirmar('Há alterações que não foram exportadas. Fechar mesmo assim?', 'Descartar'))) return;
  if (em) {
    cancelAnimationFrame(em.raf);
    em.audio?.pause();
    if (em.audio) { em.audio.removeAttribute('src'); em.audio.load(); }
    if (em.urlLocal) URL.revokeObjectURL(em.urlLocal);
  }
  em = null;
  if (emDlg.open) emDlg.close();
}

function emNovoVazio() {
  em = {
    notas: [], letras: [], sel: null, titulo: '', artista: '', audioNome: '', videoNome: '', bpm: 120, offset: 0, queda: 1.8,
    snap: true, div: 2, zoom: 220, audio: null, urlLocal: null, picos: null, duracao: 0, anc: { a: 0, p: 0 }, T: 0,
    bips: true, desfazer: [], refazer: [], sujo: false, arrasto: null, gravando: new Map(), ultimoT: 0, raf: 0, idMapa: '',
  };
}

/* ---------- Dados ---------- */

const emCopia = () => JSON.stringify({ n: em.notas, l: em.letras, b: em.bpm, o: em.offset, q: em.queda });
function emGuardar() {
  em.desfazer.push(emCopia());
  if (em.desfazer.length > 100) em.desfazer.shift();
  em.refazer.length = 0;
  em.sujo = true;
}
function emRestaurar(txt) {
  const d = JSON.parse(txt);
  em.notas = d.n;
  em.letras = d.l || [];
  em.bpm = d.b;
  em.offset = d.o;
  em.queda = d.q;
  em.sel = null;
  emPreencher();
}
function emDesfazer() {
  if (!em?.desfazer.length) return;
  em.refazer.push(emCopia());
  emRestaurar(em.desfazer.pop());
}
function emRefazer() {
  if (!em?.refazer.length) return;
  em.desfazer.push(emCopia());
  emRestaurar(em.refazer.pop());
}

function emCarregarMapa(mapa, idMapa) {
  const sujo = false;
  em.idMapa = idMapa;
  em.titulo = mapa.titulo;
  em.artista = mapa.artista;
  em.audioNome = mapa.audio;
  em.videoNome = mapa.video;
  em.bpm = mapa.bpm || 0;
  em.offset = mapa.offset || 0;
  em.queda = mapa.queda;
  em.notas = mapa.notas.map((n) => ({ t: n.t, lane: n.lane, dur: n.dur }));
  em.letras = mapa.letras.map((l) => ({ t: l.t, texto: l.texto, dur: l.dur }));
  em.sel = null;
  em.desfazer = [];
  em.refazer = [];
  em.sujo = sujo;
}

const emOrdenar = () => em.notas.sort((a, b) => a.t - b.t || a.lane - b.lane);
function emLimparDuplicadas() {
  const vistos = new Set();
  em.notas = em.notas.filter((n) => {
    const k = `${n.lane}:${Math.round(n.t * 1000)}`;
    if (vistos.has(k) && n !== em.sel) return false;
    vistos.add(k);
    return true;
  });
  emOrdenar();
}

function emSerializar() {
  const l = ['# Beatmap do Singing Machine (gerado pelo editor)'];
  if (em.titulo) l.push(`titulo: ${em.titulo}`);
  if (em.artista) l.push(`artista: ${em.artista}`);
  l.push(`audio: ${em.audioNome}`);
  if (em.videoNome) l.push(`video: ${em.videoNome}`);
  if (em.bpm > 0) l.push(`bpm: ${em.bpm}`);
  if (em.offset) l.push(`offset: ${em.offset}`);
  l.push(`queda: ${em.queda}`, '', '# tempo(s)  notas  [:duração(s)]');
  const grupos = new Map();
  for (const n of [...em.notas].sort((a, b) => a.t - b.t || a.lane - b.lane)) {
    const chave = `${n.t.toFixed(3)}|${n.dur > 0 ? n.dur.toFixed(3) : 0}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(n.lane === LANE_ABERTA ? 0 : n.lane + 1);
  }
  for (const [chave, lanes] of grupos) {
    const [t, dur] = chave.split('|');
    l.push(`${t} ${[...new Set(lanes)].sort((a, b) => a - b).join('+')}${dur !== '0' ? ':' + dur : ''}`);
  }
  if (em.letras.length) {
    l.push('', '# letras: tempo "texto" [:duração]   (texto vazio apaga a letra da tela)');
    for (const x of [...em.letras].sort((a, b) => a.t - b.t)) l.push(`${x.t.toFixed(3)} "${x.texto.replace(/["“”]/g, "'").replace(/\s+/g, ' ').trim()}"${x.dur > 0 ? ':' + x.dur.toFixed(3) : ''}`);
  }
  return l.join('\n') + '\n';
}

/* ---------- Música ---------- */

function emContexto() {
  emCtxAudio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (emCtxAudio.state === 'suspended') emCtxAudio.resume().catch(() => {});
  return emCtxAudio;
}

async function emCalcularPicos(url) {
  try {
    const bruto = await (await fetch(url)).arrayBuffer();
    const buf = await emContexto().decodeAudioData(bruto);
    const dados = buf.getChannelData(0);
    const bloco = Math.max(1, Math.floor(buf.sampleRate / 100));
    const picos = new Float32Array(Math.ceil(dados.length / bloco));
    let max = 0.0001;
    for (let i = 0; i < picos.length; i++) {
      let m = 0;
      for (let j = i * bloco, f = Math.min(dados.length, j + bloco); j < f; j++) { const v = Math.abs(dados[j]); if (v > m) m = v; }
      picos[i] = m;
      if (m > max) max = m;
    }
    for (let i = 0; i < picos.length; i++) picos[i] /= max;
    return picos;
  } catch { return null; }
}

async function emUsarAudio(url, nome) {
  const meu = em;
  emR.aviso.textContent = 'Carregando áudio…';
  try {
    const a = await carregarAudio({ audioUrl: url, audio: nome });
    if (em !== meu) { a.removeAttribute('src'); return; }
    if (em.audio) { em.audio.pause(); em.audio.removeAttribute('src'); em.audio.load(); }
    em.audio = a;
    em.duracao = a.duration || 0;
    em.anc = { a: 0, p: performance.now() };
    a.playbackRate = Number(emR.velocidade.value);
    a.addEventListener('ended', () => emAtualizarPlay());
    a.addEventListener('durationchange', () => { if (em?.audio === a && Number.isFinite(a.duration)) em.duracao = a.duration; });
    emAtualizarPlay();
    emR.aviso.textContent = '';
    emCalcularPicos(url).then((p) => { if (em === meu && em.audio === a) em.picos = p; });
  } catch (erro) {
    emR.aviso.textContent = erro.message;
  }
}

async function emAbrirDaLista(id) {
  if (em?.sujo && !(await confirmar('Há alterações não exportadas. Abrir outra música e descartar?', 'Descartar'))) return;
  emR.aviso.textContent = 'Carregando beatmap…';
  try {
    const r = await fetch(urlMusica(id), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`Beatmap "${id}" não encontrado.`);
    const mapa = lerMapa(await r.text(), id);
    emPararAudio();
    emCarregarMapa(mapa, id);
    emPreencher();
    if (mapa.audioUrl) await emUsarAudio(mapa.audioUrl, mapa.audio);
    else emR.aviso.textContent = 'O beatmap não aponta para um áudio. Escolha um arquivo de áudio abaixo.';
  } catch (erro) {
    emR.aviso.textContent = erro.message;
  }
}

function emPararAudio() {
  if (em?.audio) { em.audio.pause(); em.audio.removeAttribute('src'); em.audio.load(); em.audio = null; }
  if (em) { em.picos = null; em.duracao = 0; }
  if (em?.urlLocal) { URL.revokeObjectURL(em.urlLocal); em.urlLocal = null; }
}

async function emAudioLocal(arquivo) {
  if (!arquivo) return;
  if (em.urlLocal) URL.revokeObjectURL(em.urlLocal);
  em.urlLocal = URL.createObjectURL(arquivo);
  if (!em.audioNome) em.audioNome = arquivo.name;
  em.sujo = true;
  emPreencher();
  await emUsarAudio(em.urlLocal, arquivo.name);
}

async function emBeatmapLocal(arquivo) {
  if (!arquivo) return;
  if (em?.sujo && !(await confirmar('Há alterações não exportadas. Importar e descartar?', 'Descartar'))) return;
  const mapa = lerMapa(await arquivo.text(), em.idMapa || '');
  emCarregarMapa(mapa, em.idMapa);
  em.sujo = false;
  emPreencher();
  emR.aviso.textContent = mapa.avisos.length ? `Avisos: ${mapa.avisos.slice(0, 3).join('; ')}` : (em.audio ? '' : 'Beatmap importado. Escolha o arquivo de áudio correspondente.');
}

/* ---------- Relógio e transporte ---------- */

function emTempo() {
  const a = em.audio;
  if (!a) return em.T;
  const agora = performance.now();
  let t;
  if (a.paused) t = a.currentTime;
  else {
    if (a.currentTime !== em.anc.a) em.anc = { a: a.currentTime, p: agora };
    t = em.anc.a + ((agora - em.anc.p) / 1000) * a.playbackRate;
  }
  em.T = Math.min(Math.max(0, t), em.duracao || t);
  return em.T;
}

function emIr(t) {
  const alvo = Math.min(Math.max(0, t), em.duracao || Math.max(0, t));
  if (em.audio) em.audio.currentTime = alvo;
  em.T = alvo;
  em.anc = { a: alvo, p: performance.now() };
  em.ultimoT = alvo;
}

function emTocar() {
  if (!em?.audio) return;
  emContexto();
  if (em.audio.paused) {
    if (em.audio.ended || em.T >= em.duracao - 0.05) emIr(0);
    em.anc = { a: em.audio.currentTime, p: performance.now() };
    em.audio.play().catch(() => {});
  } else em.audio.pause();
  em.ultimoT = em.T;
  emAtualizarPlay();
}
function emAtualizarPlay() { if (emR.play) emR.play.textContent = em?.audio && !em.audio.paused ? '⏸ Pausar' : '▶ Tocar'; }

function emBip(lane) {
  const c = emContexto();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'triangle';
  o.frequency.value = [330, 370, 415, 494, 554][lane];
  g.gain.setValueAtTime(0.18, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.12);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.13);
}

/* ---------- Grade e conversões ---------- */

function emGeo() {
  const { width: w, height: h } = emR.tela.getBoundingClientRect();
  const larg = Math.min(w * 0.96, 560);
  return { w, h, x0: (w - larg) / 2, larg, lw: larg / 5, hitY: h * 0.8 };
}
const emYde = (t, g) => g.hitY - (t - em.T) * em.zoom;
const emTde = (y, g) => em.T + (g.hitY - y) / em.zoom;

function emPasso() { return em.bpm > 0 ? 60 / em.bpm / em.div : 0; }
function emSnap(t) {
  const p = emPasso();
  if (!em.snap || !p) return Math.max(0, Math.round(t * 1000) / 1000);
  return Math.max(0, Math.round((em.offset + Math.round((t - em.offset) / p) * p) * 1000) / 1000);
}

/* ---------- Edição com o mouse ---------- */

function emAcharNota(x, y, g) {
  let achada = null;
  for (const n of em.notas) {
    const aberta = n.lane === LANE_ABERTA;
    const cx = aberta ? g.x0 + g.larg / 2 : g.x0 + n.lane * g.lw + g.lw / 2;
    const yn = emYde(n.t, g);
    if (Math.abs(x - cx) > (aberta ? g.larg / 2 : g.lw * 0.45)) continue;
    if (aberta && achada && !(n.dur > 0)) continue; // as notas comuns têm preferência no clique
    if (n.dur > 0) {
      const yt = emYde(n.t + n.dur, g);
      if (Math.abs(y - yt) < 9) return { n, modo: 'duracao' };
      if (y >= yt && y <= yn + 14) achada = { n, modo: 'mover' };
    }
    if (Math.abs(y - yn) < g.lw * (aberta ? 0.2 : 0.42)) achada = { n, modo: 'mover' };
  }
  return achada;
}

function emPonto(e) {
  const r = emR.tela.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function emBaixar(e) {
  if (!em || e.button === 2) return;
  const g = emGeo();
  const { x, y } = emPonto(e);
  const lane = Math.floor((x - g.x0) / g.lw);
  const achada = emAcharNota(x, y, g);
  emR.tela.setPointerCapture(e.pointerId);
  if (achada) {
    em.sel = achada.n;
    emGuardar();
    em.arrasto = { ...achada, dt: emTde(y, g) - achada.n.t, mexeu: false };
  } else if (lane >= 0 && lane < 5) {
    emGuardar();
    const n = { t: emSnap(emTde(y, g)), lane, dur: 0 };
    em.notas.push(n);
    em.sel = n;
    emOrdenar();
    em.arrasto = { n, modo: 'mover', dt: 0, mexeu: true };
    if (em.audio?.paused === false) emBip(lane);
  } else em.sel = null;
  emMostrarSel();
}
function emMover(e) {
  if (!em?.arrasto) return;
  const g = emGeo();
  const { x, y } = emPonto(e);
  const { n, modo, dt } = em.arrasto;
  em.arrasto.mexeu = true;
  if (modo === 'duracao') {
    const fim = emSnap(emTde(y, g));
    const dur = Math.round((fim - n.t) * 1000) / 1000;
    n.dur = dur >= 0.2 ? dur : 0;
  } else {
    n.t = emSnap(emTde(y, g) - dt);
    if (n.lane !== LANE_ABERTA) n.lane = Math.min(4, Math.max(0, Math.floor((x - g.x0) / g.lw)));
  }
  em.sujo = true;
  emMostrarSel();
}
function emSoltar() {
  if (!em?.arrasto) return;
  if (!em.arrasto.mexeu) em.desfazer.pop();
  em.arrasto = null;
  emLimparDuplicadas();
  emMostrarSel();
}

/* ---------- Painel lateral ---------- */

/* Letras (lyrics): lista editável; cada uma aparece no topo da tela do jogo a partir do seu tempo. */
function emDesenharLetras() {
  if (!emR.letrasLista) return;
  const ordenar = () => em.letras.sort((a, b) => a.t - b.t);
  emR.letrasLista.replaceChildren(...(em.letras.length ? em.letras.map((x) => {
    const t = el('input', { type: 'number', min: 0, step: 0.001, value: x.t.toFixed(3), ariaLabel: 'Tempo da letra (s)', className: 'em-letra-t' });
    t.addEventListener('change', () => { emGuardar(); x.t = Math.max(0, numero(String(t.value).replace(',', '.'), x.t)); ordenar(); emDesenharLetras(); });
    const txt = el('input', { type: 'text', maxLength: 140, value: x.texto, placeholder: '(vazio = apaga a letra)', ariaLabel: 'Texto da letra', className: 'em-letra-txt' });
    txt.addEventListener('change', () => { emGuardar(); x.texto = txt.value.replace(/["“”]/g, "'").slice(0, 140); });
    const dur = el('input', { type: 'number', min: 0, step: 0.1, value: x.dur ? x.dur.toFixed(2) : '0', ariaLabel: 'Duração da letra (s, 0 = até a próxima)', title: 'Duração em segundos (0 = até a próxima letra)', className: 'em-letra-d' });
    dur.addEventListener('change', () => { emGuardar(); x.dur = Math.max(0, numero(String(dur.value).replace(',', '.'), 0)); });
    return el('div', { className: 'em-letra' }, t, txt, dur,
      el('button', { type: 'button', title: 'Ir para este ponto', onclick: () => emIr(x.t) }, '▶'),
      el('button', { type: 'button', className: 'perigo', ariaLabel: 'Excluir letra', onclick: () => { emGuardar(); em.letras = em.letras.filter((y) => y !== x); emDesenharLetras(); } }, '✕'));
  }) : [el('p', { className: 'dica' }, 'Nenhuma letra ainda.')]));
}

function emMostrarSel() {
  const n = em?.sel;
  emR.selBox.hidden = !n;
  if (!n) return;
  emR.selT.value = n.t.toFixed(3);
  emR.selLane.value = String(n.lane === LANE_ABERTA ? 0 : n.lane + 1);
  emR.selDur.value = n.dur ? n.dur.toFixed(3) : '0';
}

function emPreencher() {
  if (!em || !emCriado) return;
  emR.titulo.value = em.titulo;
  emR.artista.value = em.artista;
  emR.audioNome.value = em.audioNome;
  emR.videoNome.value = em.videoNome;
  emR.bpm.value = em.bpm;
  emR.offset.value = em.offset;
  emR.queda.value = em.queda;
  emR.snap.checked = em.snap;
  emR.div.value = String(em.div);
  emR.zoom.value = em.zoom;
  emR.bips.checked = em.bips;
  emDesenharLetras();
  emMostrarSel();
  emAtualizarPlay();
}

function emMontar() {
  emCriado = true;
  const campo = (rotulo, entrada) => el('label', { className: 'em-campo' }, el('span', {}, rotulo), entrada);
  const texto = (chave, max = 80) => {
    const i = el('input', { type: 'text', maxLength: max });
    i.addEventListener('input', () => { em[chave] = i.value; em.sujo = true; });
    return i;
  };
  const numeroCampo = (chave, min, max, passo, aposMudar) => {
    const i = el('input', { type: 'number', min, max, step: passo });
    i.addEventListener('change', () => {
      emGuardar();
      em[chave] = limitar(numero(String(i.value).replace(',', '.'), em[chave]), min, max);
      i.value = em[chave];
      aposMudar?.();
    });
    return i;
  };
  const botaoEm = (rotulo, acao, classe = '') => el('button', { type: 'button', className: classe, onclick: (e) => { acao(e); e.currentTarget.blur(); } }, rotulo);

  emR.tela = el('canvas', { id: 'emTela' });
  emR.palco = el('div', { id: 'emPalco' }, emR.tela);
  emR.play = botaoEm('▶ Tocar', emTocar, 'primario');
  emR.tempo = el('span', { className: 'em-tempo' }, '0:00.000 / 0:00.000');
  emR.scrub = el('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, className: 'em-scrub' });
  emR.scrub.addEventListener('input', () => { if (em) emIr(Number(emR.scrub.value) / 1000); });
  emR.velocidade = el('select', {}, ...[0.5, 0.75, 1].map((v) => el('option', { value: String(v), selected: v === 1 }, `${v}x`)));
  emR.velocidade.addEventListener('change', () => { if (em?.audio) em.audio.playbackRate = Number(emR.velocidade.value); });
  emR.zoom = el('input', { type: 'range', min: 60, max: 600, step: 10, value: 220 });
  emR.zoom.addEventListener('input', () => { if (em) em.zoom = Number(emR.zoom.value); });
  emR.bips = el('input', { type: 'checkbox', checked: true });
  emR.bips.addEventListener('change', () => { if (em) em.bips = emR.bips.checked; });
  const transporte = el('div', { id: 'emTransporte' },
    el('div', { className: 'em-linha' },
      botaoEm('⏮', () => emIr(0)), botaoEm('⏪ 5s', () => emIr(em.T - 5)), botaoEm('◀ 1s', () => emIr(em.T - 1)),
      emR.play, botaoEm('1s ▶', () => emIr(em.T + 1)), botaoEm('5s ⏩', () => emIr(em.T + 5)), emR.tempo),
    emR.scrub,
    el('div', { className: 'em-linha' },
      el('label', { className: 'em-mini' }, 'Velocidade ', emR.velocidade),
      el('label', { className: 'em-mini' }, 'Zoom ', emR.zoom),
      el('label', { className: 'em-mini' }, emR.bips, ' Som das notas')));

  emR.aviso = el('p', { className: 'mg-erro', role: 'status' });
  emR.titulo = texto('titulo');
  emR.artista = texto('artista');
  emR.audioNome = texto('audioNome', 120);
  emR.videoNome = texto('videoNome', 120);
  emR.bpm = numeroCampo('bpm', 0, 400, 0.01);
  emR.offset = numeroCampo('offset', 0, 600, 0.001);
  emR.queda = numeroCampo('queda', 0.8, 4, 0.1);
  emR.snap = el('input', { type: 'checkbox', checked: true });
  emR.snap.addEventListener('change', () => { em.snap = emR.snap.checked; });
  emR.div = el('select', {}, ...[[1, '1 por batida'], [2, '1/2 de batida'], [3, '1/3 (tercina)'], [4, '1/4 de batida'], [6, '1/6'], [8, '1/8']].map(([v, r]) => el('option', { value: String(v) }, r)));
  emR.div.addEventListener('change', () => { em.div = Number(emR.div.value); });

  const arquivoAudio = el('input', { type: 'file', accept: 'audio/*', hidden: true });
  arquivoAudio.addEventListener('change', () => { emAudioLocal(arquivoAudio.files[0]); arquivoAudio.value = ''; });
  const arquivoMapa = el('input', { type: 'file', accept: '.txt,text/plain', hidden: true });
  arquivoMapa.addEventListener('change', () => { emBeatmapLocal(arquivoMapa.files[0]); arquivoMapa.value = ''; });
  emR.lista = el('select', {}, el('option', { value: '' }, '(escolha uma música)'));
  emR.lista.addEventListener('change', () => { if (emR.lista.value) emAbrirDaLista(emR.lista.value); });

  const mudancaNota = (fn) => () => { if (!em?.sel) return; emGuardar(); fn(em.sel); emOrdenar(); emLimparDuplicadas(); emMostrarSel(); };
  emR.selT = el('input', { type: 'number', min: 0, step: 0.001 });
  emR.selT.addEventListener('change', mudancaNota((n) => { n.t = Math.max(0, numero(emR.selT.value, n.t)); }));
  emR.selLane = el('select', {}, ...[1, 2, 3, 4, 5].map((v) => el('option', { value: String(v) }, `Faixa ${v} (${ROTULO_TECLA[v - 1]})`)), el('option', { value: '0' }, `Nota Aberta (${ROTULO_TECLA[LANE_ABERTA]})`));
  emR.selLane.addEventListener('change', mudancaNota((n) => { n.lane = Number(emR.selLane.value) === 0 ? LANE_ABERTA : Number(emR.selLane.value) - 1; }));
  emR.selDur = el('input', { type: 'number', min: 0, step: 0.001 });
  emR.selDur.addEventListener('change', mudancaNota((n) => { const d = Math.max(0, numero(emR.selDur.value, n.dur)); n.dur = d >= 0.2 ? d : 0; }));
  const novaAberta = () => {
    if (!em) return;
    emGuardar();
    const n = { t: emSnap(emTempo()), lane: LANE_ABERTA, dur: 0 };
    em.notas.push(n);
    emOrdenar();
    em.sel = n;
    em.sujo = true;
    emMostrarSel();
  };
  emR.novaAberta = botaoEm('+ Nota Aberta no cursor', novaAberta);
  emR.letrasLista = el('div', { className: 'em-letras' });
  const novaLetra = () => {
    if (!em) return;
    emGuardar();
    em.letras.push({ t: emSnap(emTempo()), texto: 'Nova letra', dur: 0 });
    em.letras.sort((a, b) => a.t - b.t);
    emDesenharLetras();
    const campos = emR.letrasLista.querySelectorAll('.em-letra-txt');
    const i = em.letras.findIndex((x) => x.texto === 'Nova letra');
    campos[i]?.focus(); campos[i]?.select();
  };
  emR.selBox = el('section', { className: 'em-bloco', hidden: true },
    el('h3', {}, 'Nota selecionada'), campo('Tempo (s)', emR.selT), campo('Faixa', emR.selLane), campo('Duração (s, 0 = toque)', emR.selDur),
    botaoEm('Excluir nota', emExcluir));

  const deslocar = el('input', { type: 'number', step: 10, value: 0 });
  const saida = el('textarea', { className: 'mg-gravacao', readOnly: true });
  const exportar = () => { saida.value = emSerializar(); return saida.value; };
  const lateral = el('aside', { id: 'emLateral' },
    el('div', { className: 'em-linha' }, el('h2', {}, 'Editor de beatmaps'), botaoEm('Fechar', () => emFechar())),
    emR.aviso,
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Abrir'),
      campo('Música do site', emR.lista),
      el('div', { className: 'em-linha' },
        botaoEm('Novo (escolher áudio)', () => { if (em.sujo || em.notas.length) { confirmar('Começar um beatmap novo e descartar o atual?', 'Descartar').then((ok) => { if (ok) { emPararAudio(); emNovoVazio(); emPreencher(); arquivoAudio.click(); } }); } else arquivoAudio.click(); }),
        botaoEm('Áudio do computador', () => arquivoAudio.click()),
        botaoEm('Importar .txt', () => arquivoMapa.click())), arquivoAudio, arquivoMapa),
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Dados'),
      campo('Título', emR.titulo), campo('Artista', emR.artista), campo('Arquivo de áudio', emR.audioNome), campo('Arquivo de vídeo (opcional)', emR.videoNome),
      campo('BPM (0 = sem grade)', emR.bpm), campo('Offset: segundo da batida 0', emR.offset), campo('Queda (s)', emR.queda),
      el('p', { className: 'dica' }, 'Os nomes de áudio e vídeo são relativos à pasta do beatmap.')),
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Grade'),
      el('label', { className: 'em-mini' }, emR.snap, ' Prender notas à grade'), campo('Divisão', emR.div),
      botaoEm('Marcar offset aqui', () => { emGuardar(); em.offset = Math.round(em.T * 1000) / 1000; emPreencher(); }),
      el('p', { className: 'dica' }, 'Toque até uma batida forte, pause nela e use "Marcar offset aqui". Ajuste o BPM até a grade acompanhar a música.')),
    el('section', { className: 'em-bloco' }, emR.novaAberta, el('p', { className: 'dica' }, 'Nota Aberta: barra branca que cobre as 5 faixas. Aqui no editor o Espaço sempre toca/pausa, então crie-a pelo botão acima (ou pela tecla dela, se você a trocou nas configurações).')),
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Letras (Lyrics)'),
      botaoEm('+ Letra no cursor', novaLetra), emR.letrasLista,
      el('p', { className: 'dica' }, 'A letra aparece no topo da tela a partir do tempo indicado e fica até a próxima (ou até a duração, se houver). Deixe o texto vazio para apagar a letra da tela.')),
    emR.selBox,
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Ferramentas'),
      botaoEm('Ajustar todas as notas à grade', () => { if (!emPasso()) { avisar('Defina um BPM maior que 0.'); return; } emGuardar(); em.notas.forEach((n) => { n.t = emSnap(n.t); if (n.dur) n.dur = Math.max(0, emSnap(n.t + n.dur) - n.t); if (n.dur < 0.2) n.dur = 0; }); emLimparDuplicadas(); }),
      el('div', { className: 'em-linha' }, el('label', { className: 'em-mini' }, 'Deslocar tudo (ms) ', deslocar),
        botaoEm('Aplicar', () => { const ms = numero(deslocar.value, 0); if (!ms) return; emGuardar(); em.notas.forEach((n) => { n.t = Math.max(0, Math.round((n.t + ms / 1000) * 1000) / 1000); }); em.letras.forEach((x) => { x.t = Math.max(0, Math.round((x.t + ms / 1000) * 1000) / 1000); }); emOrdenar(); emDesenharLetras(); })),
      el('div', { className: 'em-linha' }, botaoEm('Desfazer', emDesfazer), botaoEm('Refazer', emRefazer),
        botaoEm('Apagar todas', async () => { if (em.notas.length && await confirmar('Apagar todas as notas?', 'Apagar')) { emGuardar(); em.notas = []; em.sel = null; emMostrarSel(); } }))),
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Exportar'),
      el('p', { className: 'dica' }, 'Salve o .txt na pasta da música (musicas/…) e registre-o em musicas/lista.txt.'),
      el('div', { className: 'em-linha' },
        botaoEm('Baixar .txt', () => {
          const nome = ((em.idMapa.split('/').pop() || em.titulo || 'beatmap').replace(/\.txt$/i, '').replace(/[^\w\-. ]+/g, '') || 'beatmap') + '.txt';
          const a = el('a', { href: URL.createObjectURL(new Blob([exportar()], { type: 'text/plain' })), download: nome });
          document.body.append(a); a.click(); a.remove(); em.sujo = false;
        }, 'primario'),
        botaoEm('Copiar texto', async () => { exportar(); saida.select(); try { await navigator.clipboard.writeText(saida.value); } catch { document.execCommand?.('copy'); } em.sujo = false; }),
        botaoEm('Ver texto', exportar)),
      saida),
    el('section', { className: 'em-bloco' }, el('h3', {}, 'Atalhos'),
      el('p', { className: 'dica' }, 'Espaço: tocar/pausar · ← →: ±1 s (Shift: ±5 s) · Home: início · A S D F G ou 1–5: insere nota no cursor (segurar cria nota longa) · Clique na pista: nova nota · Arraste: mover · Arraste a ponta de uma nota longa: duração · Delete: apagar · Ctrl+Z / Ctrl+Y: desfazer/refazer · Roda do mouse: avançar/voltar · Ctrl+roda: zoom')));

  emDlg.replaceChildren(el('div', { id: 'emEsquerda' }, emR.palco, transporte), lateral);

  emR.tela.addEventListener('pointerdown', emBaixar);
  emR.tela.addEventListener('pointermove', emMover);
  emR.tela.addEventListener('pointerup', emSoltar);
  emR.tela.addEventListener('pointercancel', emSoltar);
  emR.tela.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!em) return;
    const g = emGeo();
    const { x, y } = emPonto(e);
    const a = emAcharNota(x, y, g);
    if (a) { emGuardar(); em.notas = em.notas.filter((n) => n !== a.n); if (em.sel === a.n) em.sel = null; emMostrarSel(); }
  });
  emR.tela.addEventListener('wheel', (e) => {
    if (!em) return;
    e.preventDefault();
    if (e.ctrlKey) { em.zoom = limitar(em.zoom * (e.deltaY < 0 ? 1.1 : 0.9), 60, 600); emR.zoom.value = em.zoom; return; }
    emIr(em.T - (e.deltaY / em.zoom) * 1.2);
  }, { passive: false });

  emDlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (em?.sel) { em.sel = null; emMostrarSel(); } else emFechar();
  });
  window.addEventListener('resize', () => { if (em) emAjustarCanvas(); });
  document.addEventListener('keydown', emTecla);
  document.addEventListener('keyup', emTeclaSolta);

  emCarregarLista();
}

async function emCarregarLista() {
  try {
    const lista = await lerLista();
    emR.lista.replaceChildren(el('option', { value: '' }, '(escolha uma música)'), ...lista.map((m) => el('option', { value: m.id }, m.nome + (m.artista ? ' — ' + m.artista : ''))));
  } catch { emR.aviso.textContent = 'Não foi possível ler musicas/lista.txt.'; }
}

function emExcluir() {
  if (!em?.sel) return;
  emGuardar();
  em.notas = em.notas.filter((n) => n !== em.sel);
  em.sel = null;
  emMostrarSel();
}

/* ---------- Teclado ---------- */

function emTecla(e) {
  if (!em || !emDlg.open || document.querySelector('dialog#aviso[open]')) return;
  const alvo = e.target;
  const digitando = alvo instanceof HTMLElement && (alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT' || (alvo.tagName === 'INPUT' && !['range', 'checkbox'].includes(alvo.type)));
  if (digitando) return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) emRefazer(); else emDesfazer(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); emRefazer(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const lane = e.code === 'Space' ? -1 : TECLAS_NOTA.findIndex((c) => c.includes(e.code)); // no editor o Espaço sempre toca/pausa
  if (lane >= 0) {
    e.preventDefault();
    if (e.repeat || em.gravando.has(e.code)) return;
    emGuardar();
    const n = { t: emSnap(emTempo()), lane, dur: 0 };
    em.notas.push(n);
    emOrdenar();
    em.sel = n;
    em.gravando.set(e.code, { n, t0: emTempo() });
    if (em.bips) emBip(lane);
    emMostrarSel();
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) emTocar(); if (alvo instanceof HTMLButtonElement) alvo.blur(); return; }
  if (e.code === 'ArrowLeft') { e.preventDefault(); emIr(em.T - (e.shiftKey ? 5 : 1)); return; }
  if (e.code === 'ArrowRight') { e.preventDefault(); emIr(em.T + (e.shiftKey ? 5 : 1)); return; }
  if (e.code === 'Home') { e.preventDefault(); emIr(0); return; }
  if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); emExcluir(); }
}

function emTeclaSolta(e) {
  if (!em) return;
  const g = em.gravando.get(e.code);
  if (!g) return;
  em.gravando.delete(e.code);
  const dur = emTempo() - g.t0;
  if (dur >= 0.3 && em.audio && !em.audio.paused) { g.n.dur = Math.max(0, emSnap(g.n.t + dur) - g.n.t); if (g.n.dur < 0.2) g.n.dur = 0; emMostrarSel(); }
}

/* ---------- Desenho ---------- */

function emAjustarCanvas() {
  const r = emR.palco.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (emR.tela.width !== w || emR.tela.height !== h) { emR.tela.width = w; emR.tela.height = h; }
  emR.dpr = dpr;
}

function emQuadro() {
  if (!em) return;
  em.raf = requestAnimationFrame(emQuadro);
  emAjustarCanvas();
  const T = emTempo();
  // som das notas que passam pelo cursor
  if (em.audio && !em.audio.paused && em.bips && T >= em.ultimoT && T - em.ultimoT < 0.3) {
    for (const n of em.notas) if (n.t > em.ultimoT && n.t <= T) emBip(n.lane);
  }
  em.ultimoT = T;
  emR.tempo.textContent = `${emFmt(T)} / ${emFmt(em.duracao)}`;
  if (document.activeElement !== emR.scrub && em.duracao) { emR.scrub.max = Math.round(em.duracao * 1000); emR.scrub.value = Math.round(T * 1000); }
  emDesenhar();
}

function emDesenhar() {
  const c = emR.tela.getContext('2d');
  const g = emGeo();
  const { w, h, x0, larg, lw, hitY } = g;
  c.setTransform(emR.dpr, 0, 0, emR.dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  c.fillStyle = '#0a0605';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#16100d';
  c.fillRect(x0, 0, larg, h);
  const tTopo = emTde(0, g);
  const tBase = emTde(h, g);
  // forma de onda
  if (em.picos) {
    c.fillStyle = 'rgba(200,150,90,.22)';
    for (let y = 0; y < h; y += 2) {
      const i = Math.round(emTde(y, g) * 100);
      if (i < 0 || i >= em.picos.length) continue;
      const a = em.picos[i] * larg * 0.48;
      c.fillRect(x0 + larg / 2 - a, y, a * 2, 2);
    }
  }
  // grade
  c.font = '11px system-ui, sans-serif';
  c.textBaseline = 'middle';
  const passo = emPasso();
  if (em.bpm > 0) {
    const batida = 60 / em.bpm;
    const k0 = Math.floor((tBase - em.offset) / (batida / em.div));
    const k1 = Math.ceil((tTopo - em.offset) / (batida / em.div));
    for (let k = Math.max(0, k0); k <= k1; k++) {
      const t = em.offset + k * (batida / em.div);
      const y = emYde(t, g);
      const batidaInteira = k % em.div === 0;
      const compasso = batidaInteira && (k / em.div) % 4 === 0;
      c.fillStyle = compasso ? 'rgba(255,220,150,.55)' : batidaInteira ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.09)';
      c.fillRect(x0, y, larg, compasso ? 2 : 1);
      if (compasso) { c.fillStyle = '#e8c27a'; c.textAlign = 'right'; c.fillText(emFmt(t), x0 - 6, y); }
    }
  } else {
    for (let s = Math.max(0, Math.floor(tBase)); s <= tTopo; s++) {
      const y = emYde(s, g);
      c.fillStyle = 'rgba(255,255,255,.2)';
      c.fillRect(x0, y, larg, 1);
      if (s % 5 === 0) { c.fillStyle = '#e8c27a'; c.textAlign = 'right'; c.fillText(emFmt(s), x0 - 6, y); }
    }
  }
  void passo;
  for (let i = 0; i <= 5; i++) { c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x0 + i * lw - 1, 0, 2, h); }
  // marcador da queda (região visível no jogo)
  c.fillStyle = 'rgba(255,255,255,.04)';
  const yQueda = hitY - em.queda * em.zoom;
  c.fillRect(x0, Math.max(0, yQueda), larg, hitY - Math.max(0, yQueda));
  c.strokeStyle = 'rgba(255,255,255,.25)';
  c.setLineDash([5, 5]);
  c.beginPath(); c.moveTo(x0, yQueda); c.lineTo(x0 + larg, yQueda); c.stroke();
  c.setLineDash([]);
  c.fillStyle = 'rgba(255,255,255,.4)';
  c.textAlign = 'left';
  c.fillText('topo da tela no jogo', x0 + larg + 6, yQueda);
  // notas
  for (const n of em.notas) {
    const y = emYde(n.t, g);
    const yt = n.dur > 0 ? emYde(n.t + n.dur, g) : y;
    if (y < -lw || yt > h + lw) continue;
    const aberta = n.lane === LANE_ABERTA;
    const cx = aberta ? x0 + larg / 2 : x0 + n.lane * lw + lw / 2;
    const sel = n === em.sel;
    if (aberta) {
      if (n.dur > 0) { c.fillStyle = 'rgba(255,255,255,' + (sel ? '.45' : '.28') + ')'; c.fillRect(x0 + lw * 0.1, yt, larg - lw * 0.2, y - yt); }
      barraAberta(c, cx, y, lw, 1, sel ? 1 : 0.9, sel);
      continue;
    }
    if (n.dur > 0) {
      c.fillStyle = COR_NOTA[n.lane] + (sel ? 'ee' : 'aa');
      c.fillRect(cx - lw * 0.13, yt, lw * 0.26, y - yt);
      c.fillStyle = '#fff';
      c.fillRect(cx - lw * 0.2, yt - 3, lw * 0.4, 6);
    }
    const img = imagensNota[n.lane];
    if (img?.complete && img.naturalWidth) {
      const esc = Math.min((lw * 0.8) / img.naturalWidth, (lw * 0.86) / img.naturalHeight);
      c.drawImage(img, cx - (img.naturalWidth * esc) / 2, y - (img.naturalHeight * esc) / 2, img.naturalWidth * esc, img.naturalHeight * esc);
    } else { c.fillStyle = COR_NOTA[n.lane]; c.beginPath(); c.arc(cx, y, lw * 0.3, 0, Math.PI * 2); c.fill(); }
    if (sel) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(cx, y, lw * 0.46, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1; }
  }
  // letras: marcas na linha do tempo e pré-visualização no topo
  c.font = '600 12px system-ui, sans-serif';
  c.textAlign = 'left';
  for (const x of em.letras) {
    const y = emYde(x.t, g);
    if (y < -10 || y > h + 10) continue;
    c.fillStyle = '#e8c27a';
    c.fillRect(x0 + larg + 2, y - 1, 6, 2);
    c.fillText('♪ ' + (x.texto || '(apaga)').slice(0, 22), x0 + larg + 12, y + 4);
  }
  { const Tl = emTempo(); desenharLetra(c, letraEm(em.letras, Tl), Tl, w / 2, 8, w); }
  // linha de acerto / cursor
  c.fillStyle = 'rgba(255,90,70,.9)';
  c.fillRect(x0 - 10, hitY - 1, larg + 20, 3);
  for (let l = 0; l < 5; l++) {
    const cx = x0 + l * lw + lw / 2;
    c.beginPath(); c.arc(cx, hitY, lw * 0.3, 0, Math.PI * 2);
    c.strokeStyle = COR_NOTA[l]; c.lineWidth = 2; c.stroke(); c.lineWidth = 1;
    c.fillStyle = '#ffffffcc'; c.textAlign = 'center'; c.font = `700 ${Math.round(lw * 0.22)}px system-ui, sans-serif`;
    c.fillText(ROTULO_TECLA[l], cx, hitY + lw * 0.52);
  }
  c.fillStyle = '#ffffffaa'; c.textAlign = 'center'; c.font = `700 ${Math.round(lw * 0.17)}px system-ui, sans-serif`;
  c.fillText(`NOTA ABERTA · ${ROTULO_TECLA[LANE_ABERTA]}`, x0 + larg / 2, hitY + lw * 0.85);
  if (!em.audio) {
    c.fillStyle = '#e8c27a'; c.textAlign = 'center'; c.font = '600 16px system-ui, sans-serif';
    c.fillText('Escolha uma música do site ou um áudio do computador →', w / 2, h * 0.3);
  }
}

/* ---------- Ligação com o resto ---------- */

prepararImagens();
$('#btnEditorMapas').addEventListener('click', emAbrir);

const emSairOriginal = window.App.sairMinigames;
window.App.sairMinigames = function sairMinigamesEditor() {
  emSairOriginal?.call(window.App);
  if (em) emFechar(true);
  $('#btnEditorMapas').hidden = true;
};
const emEntrarOriginal = window.App.entrarMinigames;
window.App.entrarMinigames = function entrarMinigamesEditor(acesso) {
  emEntrarOriginal?.call(window.App, acesso);
  $('#btnEditorMapas').hidden = !acesso.ehAdmin;
};
