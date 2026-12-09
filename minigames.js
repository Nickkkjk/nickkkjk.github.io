'use strict';
/* Treinar Minigames: aba lateral da tela inicial, bloqueio pelo administrador, convocação de jogadores
   e o primeiro minigame, "Singing Machine" (ritmo de 5 notas).
   As músicas ficam na pasta "musicas" (veja musicas/LEIA-ME.txt). Nada delas é baixado ao entrar no site:
   a lista, o beatmap, o áudio e o vídeo só são pedidos quando alguém escolhe (ou é forçado a jogar) uma música.
   Compartilha o escopo global com script.js (el, $, texto, limitar, avisar). */

const NOTAS_IMG = ['primeiranota', 'segundanota', 'terceiranota', 'quartanota', 'quintanota'].map((n) => `ui/${n}.webp`);
const COR_NOTA = ['#5fb36a', '#ff8a3a', '#b36bff', '#5ab8ff', '#f2c14e'];
const TECLAS_NOTA = [['KeyA', 'Digit1'], ['KeyS', 'Digit2'], ['KeyD', 'Digit3'], ['KeyF', 'Digit4'], ['KeyG', 'Digit5']];
const ROTULO_TECLA = ['A', 'S', 'D', 'F', 'G'];
const JANELA = { perfeito: 0.05, bom: 0.095, ok: 0.14 };
const PONTOS = { perfeito: 100, bom: 70, ok: 40 };
const SAUDE = { perfeito: 2.5, bom: 1.8, ok: 1, erro: -8, errado: -4 };
const CHAVE_RECORDES = 'limbus.mg.recordes';
const CHAVE_LATENCIA = 'limbus.mg.latencia';

const mg = {
  acesso: null,
  bloqueado: false,
  forcado: null, // convocação do próprio jogador
  feito: '', // nonce da última convocação já jogada aqui
  forcados: new Map(), // uid -> convocação (administrador)
  marcados: new Set(),
  lista: null,
};
let sessao = null; // jogo aberto na janela

const mgDlg = $('#minigame');
const mgCamada = $('#mgCamada');
const mgTela = $('#mgTela');
const mgCtx = mgTela.getContext('2d');
const mgVideo = $('#mgVideo');

/* ---------- Armazenamento local (só conveniência do aparelho) ---------- */

function lerLocal(chave, padrao) {
  try { const v = JSON.parse(localStorage.getItem(chave)); return v ?? padrao; } catch { return padrao; }
}
function gravarLocal(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento */ }
}

/* ---------- Lista de músicas e beatmaps ---------- */

const caminhoSeguro = (p) => typeof p === 'string' && p.length < 200 && /^[\w\-. À-ÿ/]+$/.test(p) && !p.includes('..') && !p.startsWith('/');
const urlMusica = (p) => 'musicas/' + p.split('/').map(encodeURIComponent).join('/');

async function lerLista() {
  const r = await fetch('musicas/lista.txt', { cache: 'no-cache' });
  if (!r.ok) throw new Error('lista');
  const itens = [];
  for (const linha of (await r.text()).replace(/^﻿/, '').split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) continue;
    const [caminho, nome, artista, dificuldade] = t.split('|').map((x) => x.trim());
    if (!caminhoSeguro(caminho)) continue;
    itens.push({ id: caminho, nome: nome || caminho.split('/').pop().replace(/\.[^.]+$/, ''), artista: artista || '', dificuldade: dificuldade || '' });
  }
  return itens;
}

const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/* Formato do beatmap (texto): linhas "chave: valor" e linhas de nota "tempo notas[:duração]".
   tempo: segundos ("12.5") ou batidas ("16b", usa bpm e offset). notas: 1 a 5, juntas com "+" para acordes. */
function lerMapa(bruto, id) {
  const m = { titulo: '', artista: '', audio: '', video: '', bpm: 0, offset: 0, queda: 1.8, notas: [], avisos: [] };
  const pasta = id.includes('/') ? id.slice(0, id.lastIndexOf('/') + 1) : '';
  const tempo = (s, comOffset) => {
    const batidas = /b$/i.test(s);
    const n = Number(s.replace(/b$/i, ''));
    if (!Number.isFinite(n) || n < 0) return null;
    if (!batidas) return n;
    if (!(m.bpm > 0)) return null;
    return (comOffset ? m.offset : 0) + (n * 60) / m.bpm;
  };
  let numeroLinha = 0;
  for (const linhaBruta of bruto.replace(/^﻿/, '').split(/\r?\n/)) {
    numeroLinha++;
    const linha = linhaBruta.trim();
    if (!linha || linha.startsWith('#') || linha.startsWith('//')) continue;
    const cab = /^([A-Za-zÀ-ÿ_]+)\s*[:=]\s*(.*)$/.exec(linha);
    if (cab) {
      const valor = cab[2].replace(/\s+#.*$/, '').trim();
      const chave = semAcento(cab[1]);
      if (['titulo', 'nome', 'title'].includes(chave)) m.titulo = valor.slice(0, 80);
      else if (['artista', 'artist'].includes(chave)) m.artista = valor.slice(0, 80);
      else if (['audio', 'musica', 'som'].includes(chave)) m.audio = valor;
      else if (chave === 'video') m.video = valor;
      else if (chave === 'bpm') m.bpm = limitar(numero(valor), 0, 400);
      else if (['offset', 'deslocamento', 'inicio', 'atraso'].includes(chave)) m.offset = limitar(numero(valor.replace(',', '.')), 0, 600);
      else if (['queda', 'velocidade'].includes(chave)) m.queda = limitar(numero(valor.replace(',', '.'), 1.8), 0.8, 4);
      continue;
    }
    const nota = /^(\d+(?:[.,]\d+)?b?)\s+([1-5](?:\s*[+,\s]\s*[1-5])*)(?:\s*[:~]\s*(\d+(?:[.,]\d+)?b?))?(?:\s+#.*)?$/i.exec(linha);
    if (!nota) { m.avisos.push(`linha ${numeroLinha}: "${linha.slice(0, 30)}" não entendida`); continue; }
    const t = tempo(nota[1].replace(',', '.'), true);
    const dur = nota[3] ? tempo(nota[3].replace(',', '.'), false) : 0;
    if (t === null || dur === null) { m.avisos.push(`linha ${numeroLinha}: tempo inválido (batidas exigem "bpm:")`); continue; }
    for (const faixa of new Set(nota[2].match(/[1-5]/g).map(Number))) {
      m.notas.push({ t, lane: faixa - 1, dur: dur >= 0.2 ? dur : 0, estado: 'viva' });
    }
  }
  m.notas.sort((a, b) => a.t - b.t || a.lane - b.lane);
  if (m.audio && caminhoSeguro(pasta + m.audio)) m.audioUrl = urlMusica(pasta + m.audio);
  if (m.video && caminhoSeguro(pasta + m.video)) m.videoUrl = urlMusica(pasta + m.video);
  return m;
}

function carregarAudio(mapa) {
  return new Promise((resolve, reject) => {
    if (!mapa.audioUrl) { reject(new Error('O beatmap não aponta para um arquivo de áudio ("audio:").')); return; }
    const a = new Audio();
    a.preload = 'auto';
    let pronto = false;
    const fim = (erro) => { if (pronto) return; pronto = true; clearTimeout(espera); if (erro) reject(erro); else resolve(a); };
    const espera = setTimeout(() => (a.readyState >= 3 ? fim() : fim(new Error('O áudio demorou demais para carregar.'))), 30000);
    a.addEventListener('canplaythrough', () => fim(), { once: true });
    a.addEventListener('error', () => fim(new Error(`Não foi possível carregar o áudio "${mapa.audio}".`)), { once: true });
    a.src = mapa.audioUrl;
  });
}

function carregarVideo(mapa) {
  return new Promise((resolve) => {
    if (!mapa.videoUrl) { resolve(false); return; }
    let pronto = false;
    const fim = (ok) => { if (pronto) return; pronto = true; clearTimeout(espera); resolve(ok); };
    const espera = setTimeout(() => fim(mgVideo.readyState >= 2), 15000);
    mgVideo.addEventListener('loadeddata', () => fim(true), { once: true });
    mgVideo.addEventListener('error', () => fim(false), { once: true });
    mgVideo.loop = true;
    mgVideo.muted = true;
    mgVideo.src = mapa.videoUrl;
    mgVideo.load();
  });
}

function limparMidia() {
  if (sessao?.audio) {
    sessao.audio.pause();
    sessao.audio.removeAttribute('src');
    sessao.audio.load();
    sessao.audio = null;
  }
  mgVideo.pause();
  mgVideo.removeAttribute('src');
  mgVideo.load();
}

/* ---------- Janela do minigame ---------- */

const imagensNota = [];
function prepararImagens() {
  if (imagensNota.length) return;
  for (const src of NOTAS_IMG) { const i = new Image(); i.src = src; imagensNota.push(i); }
}

function abrirJanela(travado, nonce = '') {
  encerrar(false);
  prepararImagens();
  sessao = {
    travado, nonce, fase: 'tela', raf: 0, audio: null, mapa: null, entrada: null, lista: null,
    press: [0, 0, 0, 0, 0], ponteiros: new Map(), luzes: [0, 0, 0, 0, 0], efeitos: [], julgamento: null, cancelado: false,
  };
  if (!mgDlg.open) mgDlg.showModal();
  layout();
  return sessao;
}

/* Fecha o jogo atual. "fechar" também fecha a janela. */
function encerrar(fechar = true) {
  if (sessao) {
    cancelAnimationFrame(sessao.raf);
    sessao.cancelado = true;
    sessao.travado = false;
    limparMidia();
  }
  sessao = null;
  mgCamada.replaceChildren();
  mgCtx.clearRect(0, 0, mgTela.width, mgTela.height);
  if (fechar && mgDlg.open) mgDlg.close();
}

const tela = (...filhos) => { mgCamada.replaceChildren(el('div', { className: 'mg-tela' }, ...filhos)); };
const botao = (rotulo, acao, classe = '') => el('button', { type: 'button', className: classe, onclick: acao }, rotulo);
const fecharTopo = () => (sessao?.travado ? null : botao('Fechar', () => encerrar(true)));

function telaMensagem(titulo, mensagem, ...botoes) {
  tela(el('h2', {}, titulo), el('p', {}, mensagem), el('div', { className: 'botoes' }, ...botoes.filter(Boolean)));
}

mgDlg.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!sessao) { mgDlg.close(); return; }
  if (sessao.fase === 'jogando' || sessao.fase === 'contagem') pausar();
  else if (sessao.fase === 'pausa') retomar();
  else if (!sessao.travado) encerrar(true);
});
// Alguns navegadores fecham a janela com um segundo Esc; se o jogador está travado, ela volta.
mgDlg.addEventListener('close', () => { if (sessao?.travado) mgDlg.showModal(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && sessao?.fase === 'jogando') pausar(); });

/* ---------- Seleção de música ---------- */

function abrirSelecao() {
  if (mg.bloqueado && !mg.acesso?.ehAdmin) return;
  abrirJanela(false);
  telaSelecao();
}

async function telaSelecao() {
  const s = sessao;
  if (!s) return;
  s.fase = 'tela';
  tela(el('h2', {}, 'Singing Machine'), el('p', {}, 'Carregando lista de músicas…'));
  let lista = [];
  let erro = '';
  try { lista = await lerLista(); } catch { erro = 'Não foi possível ler musicas/lista.txt. Confira se a pasta "musicas" foi publicada.'; }
  if (sessao !== s) return;
  mg.lista = lista;
  const recordes = lerLocal(CHAVE_RECORDES, {});
  const admin = !!mg.acesso?.ehAdmin;
  const latencia = el('input', { type: 'range', min: -300, max: 300, step: 5, value: lerLocal(CHAVE_LATENCIA, 0) });
  const latenciaTexto = el('span', {}, `${latencia.value} ms`);
  latencia.addEventListener('input', () => { latenciaTexto.textContent = `${latencia.value} ms`; gravarLocal(CHAVE_LATENCIA, Number(latencia.value)); });
  tela(
    el('img', { className: 'mg-banner', src: 'ui/musicabanner.webp', alt: '' }),
    el('h2', {}, 'Singing Machine'),
    el('p', { className: 'dica' }, `Teclas: ${ROTULO_TECLA.join(' ')} (ou 1 a 5), ou toque nas 5 faixas.`),
    erro ? el('p', { className: 'mg-erro' }, erro) : null,
    !erro && !lista.length ? el('p', { className: 'dica' }, 'Nenhuma música na lista ainda.') : null,
    el('div', { className: 'mg-musicas' }, ...lista.map((m) => el('div', { className: 'mg-musica' },
      el('div', { className: 'info' }, el('strong', {}, m.nome),
        el('small', {}, [m.artista, m.dificuldade, recordes[m.id] ? `Recorde: ${recordes[m.id]}` : ''].filter(Boolean).join(' · ') || ' ')),
      botao('Jogar', () => iniciarMusica(m.id, false), 'primario'),
      admin ? botao('Gravar', () => iniciarMusica(m.id, true), '') : null))),
    el('label', { className: 'mg-ajuste' }, el('span', {}, 'Ajuste de latência: ', latenciaTexto,
      ' (se você acerta sempre atrasado, por exemplo com fone Bluetooth, aumente)'), latencia),
    el('div', { className: 'botoes' }, admin ? botao('Editor de beatmaps', () => { encerrar(true); emAbrir(); }) : null, fecharTopo()),
  );
}

/* ---------- Carregar e preparar uma música ---------- */

async function iniciarMusica(id, gravando) {
  const s = sessao;
  if (!s) return;
  s.fase = 'carregando';
  s.entrada = { id, gravando };
  tela(el('h2', {}, 'Carregando…'), el('p', {}, 'Baixando a música, o beatmap e o vídeo desta faixa.'));
  try {
    if (!caminhoSeguro(id)) throw new Error('Caminho de música inválido.');
    const r = await fetch(urlMusica(id), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`Beatmap "${id}" não encontrado.`);
    const mapa = lerMapa(await r.text(), id);
    if (sessao !== s) return;
    const [audio, temVideo] = await Promise.all([carregarAudio(mapa), carregarVideo(mapa)]);
    if (sessao !== s) { audio.removeAttribute('src'); return; }
    s.audio = audio;
    s.mapa = mapa;
    s.temVideo = temVideo;
    audio.addEventListener('ended', () => {
      if (sessao !== s) return;
      if (s.fase === 'jogando') terminar(); else if (s.fase === 'gravando') terminarGravacao();
    });
    audio.addEventListener('playing', () => {
      if (sessao !== s) return;
      s.ancora = { a: audio.currentTime, p: performance.now() };
      if (s.fase === 'contagem' || s.fase === 'retomando') s.fase = s.gravando ? 'gravando' : 'jogando';
      if (temVideo) mgVideo.play().catch(() => {});
    });
    telaPronto();
  } catch (erro) {
    if (sessao !== s) return;
    limparMidia();
    telaMensagem('Não foi possível carregar', erro.message || 'Erro desconhecido.',
      s.travado ? botao('Fechar', () => { s.travado = false; encerrar(true); }) : botao('Voltar', telaSelecao));
  }
}

function telaPronto() {
  const s = sessao;
  const m = s.mapa;
  s.fase = 'pronto';
  const gravando = s.entrada.gravando;
  tela(
    el('img', { className: 'mg-banner', src: 'ui/musicabanner.webp', alt: '' }),
    el('h2', {}, m.titulo || s.entrada.id),
    el('p', { className: 'dica' }, [m.artista, `${m.notas.length} notas`, s.temVideo ? 'com vídeo' : ''].filter(Boolean).join(' · ')),
    s.travado ? el('p', {}, 'O administrador pediu que você jogue esta música. A janela só fecha depois que você terminar (vitória ou derrota).') : null,
    gravando ? el('p', { className: 'dica' }, 'Modo gravação: ouça a música e aperte as teclas nas batidas. No fim, você recebe as linhas prontas para colar no beatmap.') : null,
    m.avisos.length ? el('p', { className: 'mg-erro' }, `Avisos do beatmap: ${m.avisos.slice(0, 3).join('; ')}${m.avisos.length > 3 ? '…' : ''}`) : null,
    el('div', { className: 'botoes' },
      botao(gravando ? 'Começar a gravar' : 'Começar', () => comecar(gravando), 'primario'),
      s.travado ? null : botao('Voltar', () => { limparMidia(); s.audio = null; telaSelecao(); })),
  );
}

/* ---------- Partida ---------- */

function comecar(gravando) {
  const s = sessao;
  const m = s.mapa;
  s.gravando = gravando;
  s.notas = m.notas.map((n) => ({ ...n, estado: 'viva' }));
  s.ini = 0;
  s.pontos = 0;
  s.saude = 50;
  s.combo = 0;
  s.maxCombo = 0;
  s.cont = { perfeito: 0, bom: 0, ok: 0, erro: 0, errado: 0 };
  s.fim = s.notas.reduce((x, n) => Math.max(x, n.t + n.dur), 0);
  s.efeitos = [];
  s.julgamento = null;
  s.gravacao = [];
  s.press.fill(0);
  s.ponteiros.clear();
  s.teclasAbertas?.clear();
  s.ultimoT = -3;
  s.inicioPerf = performance.now() + 3000;
  s.tocando = false;
  s.audio.currentTime = 0;
  mgVideo.currentTime = 0;
  s.fase = 'contagem';
  telaJogo();
  s.raf = requestAnimationFrame(mgQuadro);
}

function telaJogo() {
  const s = sessao;
  const topo = el('div', { className: 'mg-topo' },
    s.gravando ? botao('Terminar gravação', () => terminarGravacao()) : null,
    botao('⏸ Pausar', pausar));
  mgCamada.replaceChildren(topo);
}

function pausar() {
  const s = sessao;
  if (!s || !['jogando', 'contagem'].includes(s.fase)) return;
  s.faseAntes = s.fase;
  s.fase = 'pausa';
  s.audio?.pause();
  mgVideo.pause();
  s.pausadoEm = performance.now();
  tela(el('h2', {}, 'Pausado'),
    el('div', { className: 'botoes' },
      botao('Continuar', retomar, 'primario'),
      s.travado ? null : botao('Sair da música', () => { encerrar(false); abrirJanela(false); telaSelecao(); })));
}

function retomar() {
  const s = sessao;
  if (!s || s.fase !== 'pausa') return;
  telaJogo();
  if (s.faseAntes === 'contagem' && !s.tocando) {
    s.inicioPerf += performance.now() - s.pausadoEm;
    s.fase = 'contagem';
    return;
  }
  s.fase = 'retomando';
  s.audio.play().catch(() => {});
}

/* Relógio da música: o tempo do áudio, interpolado entre as atualizações do navegador. */
function tempoJogo() {
  const s = sessao;
  if (s.fase === 'contagem') {
    const t = (performance.now() - s.inicioPerf) / 1000;
    if (t >= 0 && !s.tocando) { s.tocando = true; s.audio.play().catch(() => {}); }
    return s.tocando ? 0 : t;
  }
  const a = s.audio.currentTime;
  const p = performance.now();
  if (a !== s.ancora.a) s.ancora = { a, p };
  const t = s.audio.paused || s.fase === 'retomando' ? a : s.ancora.a + (p - s.ancora.p) / 1000;
  s.ultimoT = Math.max(s.ultimoT, t);
  return s.ultimoT;
}

const latenciaS = () => lerLocal(CHAVE_LATENCIA, 0) / 1000;

function julgar(nome, texto, cor) {
  sessao.julgamento = { texto, cor, t0: performance.now() };
}

const multiplicador = (combo) => Math.min(4, 1 + Math.floor(combo / 10));

function acertar(n, dt) {
  const s = sessao;
  const grau = Math.abs(dt) <= JANELA.perfeito ? 'perfeito' : Math.abs(dt) <= JANELA.bom ? 'bom' : 'ok';
  s.cont[grau]++;
  s.combo++;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.pontos += PONTOS[grau] * multiplicador(s.combo);
  s.saude = Math.min(100, s.saude + SAUDE[grau]);
  n.estado = n.dur > 0 ? 'segurando' : 'acertada';
  s.efeitos.push({ lane: n.lane, t0: performance.now() });
  julgar(grau, { perfeito: 'Perfeito!', bom: 'Bom', ok: 'Ok' }[grau], { perfeito: '#ffe36a', bom: '#8fe08f', ok: '#9ec5ff' }[grau]);
}

function errar(n) {
  const s = sessao;
  n.estado = 'perdida';
  s.cont.erro++;
  s.combo = 0;
  s.saude = Math.max(0, s.saude + SAUDE.erro);
  julgar('erro', 'Errou', '#ff6a6a');
}

function apertar(lane) {
  const s = sessao;
  if (!s) return;
  s.luzes[lane] = performance.now();
  if (s.fase === 'gravando') {
    s.gravacao.push({ lane, t: tempoJogo() - latenciaS(), fim: null });
    return;
  }
  if (s.fase !== 'jogando') return;
  const T = tempoJogo();
  const lat = latenciaS();
  let melhor = null;
  let proxima = 9;
  for (let i = s.ini; i < s.notas.length; i++) {
    const n = s.notas[i];
    if (n.t + lat - T > 0.3) break;
    if (n.lane !== lane || n.estado !== 'viva') continue;
    const dt = T - (n.t + lat);
    if (Math.abs(dt) <= JANELA.ok && (!melhor || Math.abs(dt) < Math.abs(melhor.dt))) melhor = { n, dt };
    proxima = Math.min(proxima, Math.abs(dt));
  }
  if (melhor) { acertar(melhor.n, melhor.dt); return; }
  if (proxima <= 0.25) return; // um pouco cedo ou tarde demais: sem punição
  // Apertar sem nota por perto: quebra o combo (evita "chover" nas teclas).
  s.cont.errado++;
  s.combo = 0;
  s.saude = Math.max(0, s.saude + SAUDE.errado);
  julgar('errado', 'Sem nota', '#ff9a6a');
}

function soltar(lane) {
  const s = sessao;
  if (s?.fase === 'gravando') {
    const g = [...s.gravacao].reverse().find((x) => x.lane === lane && x.fim === null);
    if (g) g.fim = tempoJogo() - latenciaS();
  }
}

function pressionar(lane, origem) {
  const s = sessao;
  if (!s || !['jogando', 'gravando'].includes(s.fase)) return;
  s.press[lane]++;
  if (s.press[lane] === 1) apertar(lane);
  return origem;
}
function liberar(lane) {
  const s = sessao;
  if (!s || s.press[lane] <= 0) return;
  s.press[lane]--;
  if (s.press[lane] === 0) soltar(lane);
}

function atualizar(dt) {
  const s = sessao;
  if (!['contagem', 'jogando', 'gravando'].includes(s.fase)) return;
  const T = tempoJogo();
  if (s.fase !== 'jogando') return;
  const lat = latenciaS();
  for (let i = s.ini; i < s.notas.length; i++) {
    const n = s.notas[i];
    if (n.t + lat - T > 0.3) break;
    if (n.estado === 'viva' && T - (n.t + lat) > JANELA.ok) errar(n);
    else if (n.estado === 'segurando') {
      const fimNota = n.t + n.dur + lat;
      if (T >= fimNota) { n.estado = 'acertada'; s.efeitos.push({ lane: n.lane, t0: performance.now() }); }
      else if (s.press[n.lane] > 0) {
        s.pontos += 60 * multiplicador(s.combo) * dt;
        s.saude = Math.min(100, s.saude + 1.2 * dt);
      } else if (T < fimNota - 0.12) n.estado = 'solta';
    }
  }
  while (s.ini < s.notas.length && !['viva', 'segurando'].includes(s.notas[s.ini].estado) && T - (s.notas[s.ini].t + s.notas[s.ini].dur) > 1) s.ini++;
  if (s.saude <= 0) terminar();
  else if (T > s.fim + 1.2 || s.audio.ended) terminar();
}

/* ---------- Resultado ---------- */

function terminar() {
  const s = sessao;
  if (!s || s.fase === 'resultado') return;
  const vitoria = s.saude > 0;
  s.fase = 'resultado';
  cancelAnimationFrame(s.raf);
  s.audio.pause();
  mgVideo.pause();
  const total = s.notas.length;
  const c = s.cont;
  const precisao = total ? (c.perfeito + c.bom * 0.7 + c.ok * 0.4) / total : 0;
  const pontos = Math.round(s.pontos);
  const rank = !vitoria ? 'D' : precisao >= 0.95 ? 'S' : precisao >= 0.85 ? 'A' : precisao >= 0.7 ? 'B' : precisao >= 0.5 ? 'C' : 'D';
  const recordes = lerLocal(CHAVE_RECORDES, {});
  const novoRecorde = vitoria && pontos > (recordes[s.entrada.id] || 0);
  if (novoRecorde) { recordes[s.entrada.id] = pontos; gravarLocal(CHAVE_RECORDES, recordes); }
  // Resultado da convocação do administrador: só a primeira partida conta.
  if (s.travado) {
    mg.feito = s.nonce;
    s.travado = false;
    mg.acesso?.concluir(vitoria ? 'vitoria' : 'derrota', pontos);
  }
  mgCtx.clearRect(0, 0, mgTela.width, mgTela.height);
  const linha = (rotulo, valor) => [el('span', {}, rotulo), el('b', {}, String(valor))];
  tela(
    el('h2', {}, vitoria ? 'Vitória!' : 'Derrota…'),
    el('div', { className: 'mg-rank' }, rank),
    el('p', {}, novoRecorde ? 'Novo recorde!' : vitoria ? 'Você terminou a música.' : 'A energia da plateia acabou.'),
    el('div', { className: 'mg-resultado' },
      ...linha('Pontuação', pontos), ...linha('Maior combo', s.maxCombo), ...linha('Precisão', Math.round(precisao * 100) + '%'),
      ...linha('Perfeitas', c.perfeito), ...linha('Boas', c.bom), ...linha('Ok', c.ok), ...linha('Erradas', c.erro), ...linha('Sem nota', c.errado)),
    el('div', { className: 'botoes' },
      botao('Jogar de novo', () => comecar(false), 'primario'),
      botao('Escolher outra', () => { const t = s.travado; encerrar(false); abrirJanela(t); telaSelecao(); }),
      botao('Fechar', () => encerrar(true))),
  );
}

/* Gravação de beatmap (administrador): cada tecla apertada vira uma linha de nota. */
function terminarGravacao() {
  const s = sessao;
  if (!s || s.fase === 'resultado') return;
  s.fase = 'resultado';
  cancelAnimationFrame(s.raf);
  const fim = tempoJogo();
  s.audio.pause();
  mgVideo.pause();
  const lista = [...s.gravacao].filter((g) => g.t >= 0).sort((a, b) => a.t - b.t);
  const grupos = [];
  for (const g of lista) {
    const dur = (g.fim ?? fim) - g.t;
    const anterior = grupos[grupos.length - 1];
    if (anterior && g.t - anterior.t <= 0.04) { anterior.lanes.add(g.lane + 1); anterior.durs.push(dur); } else grupos.push({ t: g.t, lanes: new Set([g.lane + 1]), durs: [dur] });
  }
  const linhas = grupos.map((g) => {
    const dur = Math.min(...g.durs);
    return `${g.t.toFixed(3)} ${[...g.lanes].sort().join('+')}${dur >= 0.3 ? ':' + dur.toFixed(2) : ''}`;
  });
  const area = el('textarea', { className: 'mg-gravacao', readOnly: true, value: linhas.join('\n') });
  mgCtx.clearRect(0, 0, mgTela.width, mgTela.height);
  tela(
    el('h2', {}, 'Gravação pronta'),
    el('p', { className: 'dica' }, `${linhas.length} notas. Cole estas linhas no arquivo do beatmap (depois do cabeçalho) e ajuste à mão se quiser.`),
    area,
    el('div', { className: 'botoes' },
      botao('Copiar', async () => { area.select(); try { await navigator.clipboard.writeText(area.value); } catch { document.execCommand?.('copy'); } }, 'primario'),
      botao('Gravar de novo', () => comecar(true)),
      botao('Fechar', () => encerrar(true))),
  );
}

/* ---------- Desenho ---------- */

let tamanho = { w: 0, h: 0, dpr: 1 };
function layout() {
  const w = mgDlg.clientWidth;
  const h = mgDlg.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (w === tamanho.w && h === tamanho.h && dpr === tamanho.dpr) return;
  tamanho = { w, h, dpr };
  mgTela.width = Math.max(1, Math.round(w * dpr));
  mgTela.height = Math.max(1, Math.round(h * dpr));
  mgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function geometria() {
  const { w, h } = tamanho;
  const larg = Math.min(w * 0.96, 520);
  return { x0: (w - larg) / 2, larg, lw: larg / 5, hitY: h * 0.84, w, h };
}

function desenhar() {
  const s = sessao;
  const g = geometria();
  const { x0, larg, lw, hitY, w, h } = g;
  const agora = performance.now();
  const T = s.fase === 'contagem' ? tempoJogo() : s.audio ? s.ultimoT : 0;
  mgCtx.clearRect(0, 0, w, h);
  // Pista
  mgCtx.fillStyle = 'rgba(0,0,0,.6)';
  mgCtx.fillRect(x0, 0, larg, h);
  for (let i = 0; i <= 5; i++) {
    mgCtx.fillStyle = 'rgba(255,255,255,.12)';
    mgCtx.fillRect(x0 + i * lw - 1, 0, 2, h);
  }
  mgCtx.fillStyle = 'rgba(255,255,255,.18)';
  mgCtx.fillRect(x0, hitY - 2, larg, 4);
  // Alvos
  for (let l = 0; l < 5; l++) {
    const cx = x0 + l * lw + lw / 2;
    const ativo = s.press[l] > 0;
    const brilho = Math.max(0, 1 - (agora - s.luzes[l]) / 220);
    mgCtx.beginPath();
    mgCtx.arc(cx, hitY, lw * 0.38, 0, Math.PI * 2);
    mgCtx.fillStyle = ativo ? COR_NOTA[l] + 'cc' : `rgba(0,0,0,${0.55})`;
    mgCtx.fill();
    mgCtx.lineWidth = 3;
    mgCtx.strokeStyle = COR_NOTA[l];
    mgCtx.globalAlpha = 0.55 + 0.45 * Math.max(brilho, ativo ? 1 : 0);
    mgCtx.stroke();
    mgCtx.globalAlpha = 1;
    mgCtx.fillStyle = ativo ? '#000' : '#ffffffcc';
    mgCtx.font = `700 ${Math.round(lw * 0.3)}px system-ui, sans-serif`;
    mgCtx.textAlign = 'center';
    mgCtx.textBaseline = 'middle';
    mgCtx.fillText(ROTULO_TECLA[l], cx, hitY);
  }
  // Notas
  const queda = s.mapa.queda;
  const vel = (hitY + lw) / queda;
  const lat = latenciaS();
  if (!s.gravando) {
    for (let i = s.ini; i < s.notas.length; i++) {
      const n = s.notas[i];
      if (n.t - T > queda + 0.1) break;
      const y = hitY - (n.t - T) * vel;
      if (n.estado === 'acertada') continue;
      const cx = x0 + n.lane * lw + lw / 2;
      const apagada = n.estado === 'perdida' || n.estado === 'solta';
      if (n.dur > 0) {
        const topo = hitY - (n.t + n.dur - T) * vel;
        const base = n.estado === 'segurando' ? Math.min(y, hitY) : y;
        mgCtx.globalAlpha = apagada ? 0.25 : 0.75;
        mgCtx.fillStyle = COR_NOTA[n.lane];
        mgCtx.fillRect(cx - lw * 0.13, topo, lw * 0.26, Math.max(0, base - topo));
        mgCtx.globalAlpha = 1;
      }
      if (n.estado === 'segurando') continue;
      const img = imagensNota[n.lane];
      if (!img?.complete || !img.naturalWidth) continue;
      const escala = Math.min((lw * 0.84) / img.naturalWidth, (lw * 0.92) / img.naturalHeight);
      const iw = img.naturalWidth * escala;
      const ih = img.naturalHeight * escala;
      mgCtx.globalAlpha = apagada ? 0.3 : 1;
      mgCtx.drawImage(img, cx - iw / 2, y - ih / 2, iw, ih);
      mgCtx.globalAlpha = 1;
    }
  }
  // Brilho dos acertos
  s.efeitos = s.efeitos.filter((e) => agora - e.t0 < 350);
  for (const e of s.efeitos) {
    const k = (agora - e.t0) / 350;
    mgCtx.beginPath();
    mgCtx.arc(x0 + e.lane * lw + lw / 2, hitY, lw * (0.4 + k * 0.5), 0, Math.PI * 2);
    mgCtx.strokeStyle = COR_NOTA[e.lane];
    mgCtx.globalAlpha = 1 - k;
    mgCtx.lineWidth = 4;
    mgCtx.stroke();
    mgCtx.globalAlpha = 1;
  }
  mgCtx.textAlign = 'center';
  mgCtx.textBaseline = 'middle';
  // Julgamento
  if (s.julgamento) {
    const k = (agora - s.julgamento.t0) / 700;
    if (k < 1) {
      mgCtx.globalAlpha = 1 - k;
      mgCtx.fillStyle = s.julgamento.cor;
      mgCtx.font = `700 ${Math.round(lw * 0.32)}px system-ui, sans-serif`;
      mgCtx.fillText(s.julgamento.texto, x0 + larg / 2, hitY - lw * 0.95 - k * 18);
      mgCtx.globalAlpha = 1;
    }
  }
  // Painel de status
  if (s.gravando) {
    mgCtx.fillStyle = '#fff';
    mgCtx.font = '700 20px system-ui, sans-serif';
    mgCtx.fillText(`Gravando… ${Math.max(0, T).toFixed(1)} s · ${s.gravacao.length} teclas`, x0 + larg / 2, 34);
  } else {
    mgCtx.fillStyle = 'rgba(0,0,0,.55)';
    mgCtx.fillRect(x0, 0, larg, 78);
    mgCtx.fillStyle = '#fff';
    mgCtx.font = '700 24px system-ui, sans-serif';
    mgCtx.fillText(String(Math.round(s.pontos)), x0 + larg / 2, 22);
    mgCtx.font = '600 14px system-ui, sans-serif';
    mgCtx.fillStyle = '#e8c27a';
    mgCtx.fillText(`Combo ${s.combo} · x${multiplicador(s.combo)}`, x0 + larg / 2, 46);
    const pct = limitar(s.saude, 0, 100) / 100;
    mgCtx.fillStyle = '#ffffff30';
    mgCtx.fillRect(x0 + 12, 62, larg - 24, 8);
    mgCtx.fillStyle = pct > 0.5 ? '#5fd35f' : pct > 0.25 ? '#e8c74a' : '#e8503a';
    mgCtx.fillRect(x0 + 12, 62, (larg - 24) * pct, 8);
  }
  // Contagem regressiva
  if (s.fase === 'contagem' && T < 0) {
    mgCtx.fillStyle = '#fff';
    mgCtx.font = '700 72px system-ui, sans-serif';
    mgCtx.fillText(String(Math.ceil(-T)), x0 + larg / 2, h * 0.4);
  }
  void lat;
}

let mgUltimoQuadro = 0;
function mgQuadro(agora) {
  const s = sessao;
  if (!s || !['contagem', 'jogando', 'gravando', 'pausa', 'retomando'].includes(s.fase)) return;
  s.raf = requestAnimationFrame(mgQuadro);
  layout();
  const dt = Math.min(0.1, Math.max(0, (agora - mgUltimoQuadro) / 1000));
  mgUltimoQuadro = agora;
  atualizar(dt);
  if (sessao === s && s.fase !== 'resultado') desenhar();
}

/* ---------- Entradas ---------- */

function faixaDoPonto(e) {
  const g = geometria();
  const r = mgTela.getBoundingClientRect();
  const l = Math.floor((e.clientX - r.left - g.x0) / g.lw);
  return l >= 0 && l < 5 ? l : -1;
}
mgTela.addEventListener('pointerdown', (e) => {
  const s = sessao;
  if (!s || !['jogando', 'gravando'].includes(s.fase)) return;
  const l = faixaDoPonto(e);
  if (l < 0) return;
  e.preventDefault();
  try { mgTela.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  s.ponteiros.set(e.pointerId, l);
  pressionar(l, 'ponteiro');
});
const soltarPonteiro = (e) => {
  const s = sessao;
  const l = s?.ponteiros.get(e.pointerId);
  if (l === undefined) return;
  s.ponteiros.delete(e.pointerId);
  liberar(l);
};
mgTela.addEventListener('pointerup', soltarPonteiro);
mgTela.addEventListener('pointercancel', soltarPonteiro);

const faixaDaTecla = (codigo) => TECLAS_NOTA.findIndex((c) => c.includes(codigo));
document.addEventListener('keydown', (e) => {
  if (!sessao || !mgDlg.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const l = faixaDaTecla(e.code);
  if (l < 0 || !['jogando', 'gravando'].includes(sessao.fase)) return;
  e.preventDefault();
  sessao.teclasAbertas ??= new Set();
  sessao.teclasAbertas.add(e.code);
  pressionar(l, 'teclado');
});
document.addEventListener('keyup', (e) => {
  const s = sessao;
  if (!s?.teclasAbertas?.has(e.code)) return;
  s.teclasAbertas.delete(e.code);
  liberar(faixaDaTecla(e.code));
});
window.addEventListener('blur', () => { if (sessao?.fase === 'jogando') pausar(); });

/* ---------- Aba lateral ---------- */

function renderAba() {
  const admin = !!mg.acesso?.ehAdmin;
  const trava = $('#mgTrava');
  trava.hidden = !admin;
  $('#mgBloquear').checked = mg.bloqueado;
  const bloqueadoParaMim = mg.bloqueado && !admin;
  $('#btnSinging').disabled = bloqueadoParaMim || !mg.acesso;
  $('#mgAviso').textContent = bloqueadoParaMim ? 'Bloqueado pelo administrador.' : mg.bloqueado ? 'Bloqueado para os jogadores.' : '';
}
$('#btnSinging').addEventListener('click', abrirSelecao);
$('#mgBloquear').addEventListener('change', (e) => mg.acesso?.bloquear(e.target.checked));

/* ---------- Painel do administrador ---------- */

const ROTULO_ESTADO = { pendente: 'Aguardando', vitoria: 'Venceu', derrota: 'Perdeu' };

function renderAdminMinigames() {
  const admin = !!mg.acesso?.ehAdmin;
  $('#painelMinigames').hidden = !admin;
  if (!admin) return;
  const contas = App.contas().filter((c) => c.uid !== mg.acesso.meuUid);
  $('#mgJogadores').replaceChildren(...contas.map((c) => {
    const f = mg.forcados.get(c.uid);
    const estado = !f ? null : f.status === 'pendente' ? 'pendente' : f.resultado === 'vitoria' ? 'vitoria' : 'derrota';
    const caixa = el('input', { type: 'checkbox', checked: mg.marcados.has(c.uid) });
    caixa.addEventListener('change', () => { if (caixa.checked) mg.marcados.add(c.uid); else mg.marcados.delete(c.uid); });
    return el('label', { className: 'mg-jogador' }, caixa,
      el('span', { className: 'quem' }, el('strong', {}, c.nome), el('small', {}, c.email)),
      estado ? el('span', { className: `mg-estado ${estado}` }, ROTULO_ESTADO[estado] + (f.status === 'concluido' && typeof f.pontos === 'number' ? ` · ${Math.round(f.pontos)} pts` : '')) : null,
      f ? botao(f.status === 'pendente' ? 'Cancelar' : 'Limpar', (ev) => { ev.preventDefault(); mg.acesso.cancelar(c.uid); }) : null);
  }));
}

async function carregarListaAdmin() {
  const seletor = $('#mgForcarMusica');
  try {
    const lista = await lerLista();
    mg.lista = lista;
    seletor.replaceChildren(...(lista.length ? lista.map((m) => el('option', { value: m.id }, m.nome + (m.artista ? ' — ' + m.artista : ''))) : [el('option', { value: '' }, '(nenhuma música na lista)')]));
  } catch {
    seletor.replaceChildren(el('option', { value: '' }, '(não foi possível ler musicas/lista.txt)'));
  }
}
$('#mgRecarregar').addEventListener('click', carregarListaAdmin);
$('#mgTodos').addEventListener('click', () => { App.contas().forEach((c) => { if (c.uid !== mg.acesso?.meuUid) mg.marcados.add(c.uid); }); renderAdminMinigames(); });
$('#mgNenhum').addEventListener('click', () => { mg.marcados.clear(); renderAdminMinigames(); });
$('#mgForcar').addEventListener('click', async () => {
  const musica = $('#mgForcarMusica').value;
  const uids = [...mg.marcados];
  if (!musica) { avisar('Escolha uma música (a lista vem de musicas/lista.txt).'); return; }
  if (!uids.length) { avisar('Marque ao menos um jogador.'); return; }
  if (!(await confirmar(`Forçar ${uids.length} jogador(es) a jogar agora? A janela deles só fecha depois que terminarem a música.`, 'Forçar'))) return;
  mg.acesso.forcar(uids, $('#mgForcarJogo').value, musica);
});

/* ---------- Convocação do jogador ---------- */

function convocar(doc) {
  if (doc.jogo !== 'singing' || !caminhoSeguro(doc.musica)) return;
  const s = abrirJanela(true, doc.nonce);
  tela(el('h2', {}, 'Minigame obrigatório'), el('p', {}, 'O administrador pediu que você jogue Singing Machine.'));
  iniciarMusica(doc.musica, false);
  void s;
}

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarMinigames(acesso) {
    mg.acesso = acesso;
    renderAba();
    if (acesso.ehAdmin) { renderAdminMinigames(); carregarListaAdmin(); }
  },

  sairMinigames() {
    mg.acesso = null;
    mg.bloqueado = false;
    mg.forcado = null;
    mg.feito = '';
    mg.forcados.clear();
    mg.marcados.clear();
    encerrar(true);
    renderAba();
    renderAdminMinigames();
    $('#avisoMinigames').textContent = '';
  },

  avisoMinigames(mensagem) { $('#avisoMinigames').textContent = mensagem; },

  definirMinigames(config) {
    mg.bloqueado = config?.bloqueado === true;
    renderAba();
  },

  definirForcado(doc) {
    mg.forcado = doc;
    if (doc && doc.status === 'pendente' && doc.nonce !== mg.feito && sessao?.nonce !== doc.nonce) { convocar(doc); return; }
    // O administrador cancelou a convocação com a janela aberta: libera o fechamento.
    if (sessao?.travado && sessao.nonce && (!doc || doc.nonce !== sessao.nonce || doc.status !== 'pendente')) {
      sessao.travado = false;
      if (['tela', 'pronto', 'carregando'].includes(sessao.fase)) telaMensagem('Convocação cancelada', 'O administrador cancelou o minigame.', botao('Fechar', () => encerrar(true)));
    }
  },

  definirForcados(lista) {
    mg.forcados = new Map(lista.map((d) => [d.uid, d]));
    renderAdminMinigames();
  },

  contasMudaram() { renderAdminMinigames(); },
});

renderAba();
