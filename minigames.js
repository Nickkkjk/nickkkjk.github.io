'use strict';
/* Treinar Minigames: aba lateral da tela inicial, bloqueio pelo administrador, convocação de jogadores
   e o primeiro minigame, "Singing Machine" (ritmo de 5 notas).
   As músicas ficam na pasta "musicas" (veja musicas/LEIA-ME.txt). Nada delas é baixado ao entrar no site:
   a lista, o beatmap, o áudio e o vídeo só são pedidos quando alguém escolhe (ou é forçado a jogar) uma música.
   Compartilha o escopo global com script.js (el, $, texto, limitar, avisar). */

const NOTAS_IMG = ['primeiranota', 'segundanota', 'terceiranota', 'quartanota', 'quintanota'].map((n) => `ui/${n}.webp`);
const COR_NOTA = ['#4cc04a', '#e5393a', '#e6c52c', '#3b8fe0', '#e88a2a', '#f4f1ea']; // a 6ª (índice 5) é a Nota Aberta
const LANE_ABERTA = 5;
const posLane = (lane) => (lane === LANE_ABERTA ? 0 : lane - 2); // posição horizontal em larguras de faixa; a aberta fica no centro

/* Nota Aberta: barra branca arredondada que cobre as 5 faixas. */
function barraAberta(c, cx, y, lw, sc, alpha, forte = false, contorno = false) {
  const w = lw * 4.9 * sc;
  const h = lw * 0.22 * sc;
  const r = h / 2;
  c.save();
  c.globalAlpha = alpha;
  c.beginPath();
  c.moveTo(cx - w / 2 + r, y - h / 2);
  c.lineTo(cx + w / 2 - r, y - h / 2);
  c.arc(cx + w / 2 - r, y, r, -Math.PI / 2, Math.PI / 2);
  c.lineTo(cx - w / 2 + r, y + h / 2);
  c.arc(cx - w / 2 + r, y, r, Math.PI / 2, -Math.PI / 2);
  c.closePath();
  if (contorno) { // alvo: só o contorno (não esconde as letras das faixas); enche quando a tecla está apertada
    if (forte) { c.fillStyle = 'rgba(255,255,255,.4)'; c.fill(); }
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3 * sc;
    c.stroke();
    c.restore();
    return;
  }
  c.shadowColor = '#ffffff';
  c.shadowBlur = (forte ? 26 : 14) * sc;
  c.fillStyle = '#ffffff';
  c.fill();
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(0,0,0,.14)';
  c.fillRect(cx - w / 2 + r, y + h * 0.1, w - 2 * r, h * 0.28);
  c.restore();
}
const TECLAS_PADRAO = [['KeyA', 'Digit1'], ['KeyS', 'Digit2'], ['KeyD', 'Digit3'], ['KeyF', 'Digit4'], ['KeyG', 'Digit5'], ['Space']];
const ROTULO_PADRAO = ['A', 'S', 'D', 'F', 'G', 'Espaço'];
const TECLAS_NOTA = TECLAS_PADRAO.map((t) => [...t]); // mudam conforme a configuração do jogador
const ROTULO_TECLA = [...ROTULO_PADRAO];
const CHAVE_TECLAS = 'limbus.mg.teclas';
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
  aoVivo: new Map(), // uid -> placar ao vivo publicado pelo jogador convocado (administrador)
  overlay: '', // código do link do overlay da música (administrador)
  marcados: new Set(),
  lista: null,
  pontuacoes: [], // [{ uid, nome, musicas: { idMusica: { pontos, rank, em } } }] de todos os jogadores
  meus: {}, // minhas melhores pontuações (otimista: inclui o que acabei de gravar)
  painelPlacar: null, // { id, cont }: painel de placares da tela de seleção (atualizado ao vivo)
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

/* ---------- Teclas configuráveis ---------- */

function aplicarTeclas(pares) {
  for (let i = 0; i < 6; i++) {
    if (pares?.[i]) { TECLAS_NOTA[i] = [pares[i].c]; ROTULO_TECLA[i] = pares[i].l; } else { TECLAS_NOTA[i] = [...TECLAS_PADRAO[i]]; ROTULO_TECLA[i] = ROTULO_PADRAO[i]; }
  }
}
(function carregarTeclas() {
  const salvo = lerLocal(CHAVE_TECLAS, null);
  // Configurações antigas têm só 5 teclas: a da Nota Aberta usa o padrão (Espaço).
  const lista = Array.isArray(salvo) && salvo.length === 5 ? [...salvo, { c: 'Space', l: 'Espaço' }] : salvo;
  const valido = Array.isArray(lista) && lista.length === 6 && lista.every((x) => x && typeof x.c === 'string' && typeof x.l === 'string')
    && new Set(lista.map((x) => x.c)).size === 6;
  if (valido) aplicarTeclas(lista.map((x) => ({ c: x.c.slice(0, 30), l: x.l.slice(0, 6) })));
})();

const rotuloDaTecla = (e) => {
  if (e.key.length === 1) return e.key === ' ' ? 'Espaço' : e.key.toUpperCase();
  return { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }[e.key] || e.code.replace(/^(Key|Digit|Numpad)/, '');
};
let capturaTecla = null; // { lane, aoMudar }

function pararCaptura() {
  if (!capturaTecla) return;
  document.removeEventListener('keydown', aoCapturar, true);
  capturaTecla = null;
}
function aoCapturar(e) {
  if (!capturaTecla) return;
  e.preventDefault();
  e.stopPropagation();
  const { lane, aoMudar } = capturaTecla;
  if (e.code === 'Escape') { setTimeout(() => { pararCaptura(); aoMudar(); }, 0); return; }
  if (/^(Tab|Enter|Shift|Control|Alt|Meta|ContextMenu|CapsLock|F\d+)/.test(e.code)) return; // teclas reservadas
  const atuais = ROTULO_TECLA.map((l, i) => ({ c: TECLAS_NOTA[i][0], l }));
  const outra = TECLAS_NOTA.findIndex((t, i) => i !== lane && t.includes(e.code));
  const novo = atuais.map((x) => ({ ...x }));
  novo[lane] = { c: e.code, l: rotuloDaTecla(e) };
  if (outra >= 0) novo[outra] = atuais[lane]; // troca com a faixa que já usava essa tecla
  aplicarTeclas(novo);
  gravarLocal(CHAVE_TECLAS, novo);
  pararCaptura();
  aoMudar();
}

/* Linha de botões "Suas teclas" para a tela de seleção e a de preparo. */
function blocoTeclas() {
  const caixa = el('div', { className: 'mg-teclas' });
  const desenhar = () => {
    const personalizado = lerLocal(CHAVE_TECLAS, null) !== null;
    caixa.replaceChildren(...[
      el('span', { className: 'dica' }, capturaTecla
        ? `Aperte a nova tecla ${capturaTecla.lane === LANE_ABERTA ? 'da Nota Aberta' : 'da faixa ' + (capturaTecla.lane + 1)} (Esc cancela)…`
        : 'Suas teclas (clique para mudar; também dá para tocar nas faixas):'),
      el('div', { className: 'mg-teclas-lista' }, ...ROTULO_TECLA.map((l, i) => {
        const b = el('button', { type: 'button', className: 'mg-tecla' + (capturaTecla?.lane === i ? ' ouvindo' : ''), onclick: () => {
          pararCaptura();
          capturaTecla = { lane: i, aoMudar: desenhar };
          document.addEventListener('keydown', aoCapturar, true);
          desenhar();
        } }, capturaTecla?.lane === i ? '?' : (i === LANE_ABERTA ? `Aberta: ${l}` : l));
        b.style.borderColor = COR_NOTA[i];
        if (i === LANE_ABERTA) b.title = 'Nota Aberta (cobre as 5 faixas)';
        return b;
      })),
      personalizado ? el('button', { type: 'button', onclick: () => { pararCaptura(); aplicarTeclas(null); try { localStorage.removeItem(CHAVE_TECLAS); } catch { /* sem armazenamento */ } desenhar(); } }, 'Restaurar padrão') : null,
    ].filter(Boolean));
  };
  desenhar();
  return caixa;
}

// Aceita nomes comuns de arquivo (com parênteses, colchetes, vírgulas, etc.); bloqueia subir de pasta e caracteres de caminho especiais.
const caminhoSeguro = (p) => typeof p === 'string' && p.length > 0 && p.length < 200 && !/[\\?:*"<>|\u0000-\u001f]/.test(p) && !p.includes('..') && !p.startsWith('/');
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

/* Formato do beatmap (texto): linhas "chave: valor" e linhas de nota "tempo notas[:duração]".
   Letras: "tempo \"texto\"[:duração]".
   tempo: segundos ("12.5") ou batidas ("16b", usa bpm e offset). notas: 1 a 5, juntas com "+" para acordes. */
function lerMapa(bruto, id) {
  const m = { titulo: '', artista: '', audio: '', video: '', bpm: 0, offset: 0, queda: 1.8, notas: [], letras: [], avisos: [] };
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
      else if (['video', 'fundo', 'background', 'clipe'].includes(chave)) m.video = valor;
      else if (chave === 'bpm') m.bpm = limitar(numero(valor), 0, 400);
      else if (['offset', 'deslocamento', 'inicio', 'atraso'].includes(chave)) m.offset = limitar(numero(valor.replace(',', '.')), 0, 600);
      else if (['queda', 'velocidade'].includes(chave)) m.queda = limitar(numero(valor.replace(',', '.'), 1.8), 0.8, 4);
      else m.avisos.push(`linha ${numeroLinha}: campo "${cab[1]}" não reconhecido`);
      continue;
    }
    const letra = /^(\d+(?:[.,]\d+)?b?)\s+["“]([^"”]*)["”](?:\s*[:~]\s*(\d+(?:[.,]\d+)?b?))?(?:\s+#.*)?$/i.exec(linha);
    if (letra) {
      const t = tempo(letra[1].replace(',', '.'), true);
      const dur = letra[3] ? tempo(letra[3].replace(',', '.'), false) : 0;
      if (t === null || dur === null) { m.avisos.push(`linha ${numeroLinha}: tempo inválido (batidas exigem "bpm:")`); continue; }
      m.letras.push({ t, texto: letra[2].trim().slice(0, 140), dur: dur > 0 ? dur : 0 });
      continue;
    }
    const nota = /^(\d+(?:[.,]\d+)?b?)\s+([0-5](?:\s*[+,\s]\s*[0-5])*)(?:\s*[:~]\s*(\d+(?:[.,]\d+)?b?))?(?:\s+#.*)?$/i.exec(linha);
    if (!nota) { m.avisos.push(`linha ${numeroLinha}: "${linha.slice(0, 30)}" não entendida`); continue; }
    const t = tempo(nota[1].replace(',', '.'), true);
    const dur = nota[3] ? tempo(nota[3].replace(',', '.'), false) : 0;
    if (t === null || dur === null) { m.avisos.push(`linha ${numeroLinha}: tempo inválido (batidas exigem "bpm:")`); continue; }
    for (const faixa of new Set(nota[2].match(/[0-5]/g).map(Number))) {
      m.notas.push({ t, lane: faixa === 0 ? LANE_ABERTA : faixa - 1, dur: dur >= 0.2 ? dur : 0, estado: 'viva' });
    }
  }
  m.notas.sort((a, b) => a.t - b.t || a.lane - b.lane);
  m.letras.sort((a, b) => a.t - b.t);
  if (m.audio && caminhoSeguro(pasta + m.audio)) m.audioUrl = urlMusica(pasta + m.audio);
  if (/^https:\/\/\S+$/i.test(m.video)) m.videoUrl = m.video; // vídeo hospedado fora do site
  else if (m.video && caminhoSeguro(pasta + m.video)) m.videoUrl = urlMusica(pasta + m.video);
  else if (m.video) m.avisos.push(`vídeo "${m.video.slice(0, 40)}" inválido: use o nome do arquivo (na pasta da música) ou um link https://`);
  return m;
}

function carregarAudio(mapa) {
  return new Promise((resolve, reject) => {
    if (!mapa.audioUrl) { reject(new Error('O beatmap não aponta para um arquivo de áudio ("audio:").')); return; }
    const a = new Audio();
    a.preload = 'auto';
    a.volume = volumeDe('minigames');
    let pronto = false;
    const fim = (erro) => { if (pronto) return; pronto = true; clearTimeout(espera); if (erro) reject(erro); else resolve(a); };
    const espera = setTimeout(() => (a.readyState >= 3 ? fim() : fim(new Error('O áudio demorou demais para carregar.'))), 30000);
    a.addEventListener('canplaythrough', () => fim(), { once: true });
    a.addEventListener('error', () => fim(new Error(`Não foi possível carregar o áudio "${mapa.audio}".`)), { once: true });
    a.src = mapa.audioUrl;
  });
}

const MOTIVO_VIDEO = {
  1: 'o carregamento foi interrompido',
  2: 'erro de rede ou arquivo não encontrado (confira o nome e se o arquivo foi publicado)',
  3: 'o arquivo de vídeo está corrompido',
  4: 'formato não suportado ou arquivo não encontrado (use MP4 H.264 ou WebM)',
};

function carregarVideo(mapa) {
  return new Promise((resolve) => {
    if (!mapa.videoUrl) { resolve(false); return; }
    // Sem limite de tamanho nem de tempo: basta o primeiro quadro chegar, o restante é baixado enquanto toca.
    let pronto = false;
    const fim = (ok, motivo = '') => {
      if (pronto) return;
      pronto = true;
      clearInterval(vigia);
      for (const ev of ['loadeddata', 'canplay']) mgVideo.removeEventListener(ev, aoCarregar);
      mgVideo.removeEventListener('error', aoFalhar);
      if (!ok) { mapa.erroVideo = motivo; console.warn('Vídeo de fundo não carregou:', motivo, mapa.videoUrl); }
      resolve(ok);
    };
    const aoCarregar = () => fim(true);
    const aoFalhar = () => fim(false, MOTIVO_VIDEO[mgVideo.error?.code] || 'não foi possível abrir o vídeo');
    mgVideo.addEventListener('loadeddata', aoCarregar);
    mgVideo.addEventListener('canplay', aoCarregar);
    mgVideo.addEventListener('error', aoFalhar);
    // Alguns navegadores (celular, economia de dados) só baixam os metadados até o vídeo tocar: não espera para sempre.
    let tentativas = 0;
    const vigia = setInterval(() => { if (++tentativas >= 20 && mgVideo.readyState >= 1) fim(true); }, 500);
    mgVideo.loop = true;
    mgVideo.muted = true;
    mgVideo.defaultMuted = true;
    mgVideo.playsInline = true;
    mgVideo.preload = 'auto';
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
    press: [0, 0, 0, 0, 0, 0], ponteiros: new Map(), luzes: [0, 0, 0, 0, 0, 0], efeitos: [], julgamento: null, cancelado: false,
  };
  if (!mgDlg.open) mgDlg.showModal();
  layout();
  return sessao;
}

/* Fecha o jogo atual. "fechar" também fecha a janela. */
function encerrar(fechar = true) {
  pararCaptura();
  if (sessao) {
    if (sessao.hex) hxLimpar();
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

const tela = (...filhos) => { mgCamada.replaceChildren(el('div', { className: 'mg-tela' }, ...filhos, controleVolume('minigames', 'Volume do minigame', 'mg-vol'))); };
document.addEventListener('limbus-volume', () => { if (sessao?.audio) sessao.audio.volume = volumeDe('minigames'); });
const botao = (rotulo, acao, classe = '') => el('button', { type: 'button', className: classe, onclick: acao }, rotulo);
const fecharTopo = () => (sessao?.travado ? null : botao('Fechar', () => encerrar(true)));

function telaMensagem(titulo, mensagem, ...botoes) {
  tela(el('h2', {}, titulo), el('p', {}, mensagem), el('div', { className: 'botoes' }, ...botoes.filter(Boolean)));
}

mgDlg.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (capturaTecla) return; // Esc só cancela a escolha da tecla
  if (sessao?.hex) { hxEsc(); return; }
  if (!sessao) { mgDlg.close(); return; }
  if (sessao.fase === 'jogando' || sessao.fase === 'contagem') pausar();
  else if (sessao.fase === 'pausa') retomar();
  else if (!sessao.travado) encerrar(true);
});
// Alguns navegadores fecham a janela com um segundo Esc; se o jogador está travado, ela volta.
mgDlg.addEventListener('close', () => { if (sessao?.travado) mgDlg.showModal(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && sessao?.fase === 'jogando') pausar();
  if (document.hidden && sessao?.hex?.jogo?.fase === 'jogando') hxPausar();
});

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
  mg.painelPlacar = null;
  const recordes = lerLocal(CHAVE_RECORDES, {});
  const admin = !!mg.acesso?.ehAdmin;
  const latencia = el('input', { type: 'range', min: -300, max: 300, step: 5, value: lerLocal(CHAVE_LATENCIA, 0) });
  const latenciaTexto = el('span', {}, `${latencia.value} ms`);
  latencia.addEventListener('input', () => { latenciaTexto.textContent = `${latencia.value} ms`; gravarLocal(CHAVE_LATENCIA, Number(latencia.value)); latenciaCache = Number(latencia.value) / 1000; });
  const esquerda = el('div', { className: 'mg-col' },
    el('img', { className: 'mg-banner', src: 'ui/musicabanner.webp', alt: '' }),
    el('h2', {}, 'Singing Machine'),
    blocoTeclas(),
    erro ? el('p', { className: 'mg-erro' }, erro) : null,
    !erro && !lista.length ? el('p', { className: 'dica' }, 'Nenhuma música na lista ainda.') : null,
    el('div', { className: 'mg-musicas' }, ...lista.map((m) => el('div', { className: 'mg-musica' },
      el('div', { className: 'info' }, el('strong', {}, m.nome),
        el('small', {}, [m.artista, m.dificuldade, recordes[m.id] ? `Recorde: ${recordes[m.id]}` : ''].filter(Boolean).join(' · ') || ' '),
        ),
      botao('Jogar', () => iniciarMusica(m.id, false), 'primario'),
      admin ? botao('Gravar', () => iniciarMusica(m.id, true), '') : null))),
    el('label', { className: 'mg-ajuste' }, el('span', {}, 'Ajuste de latência: ', latenciaTexto,
      ' (se você acerta sempre atrasado, por exemplo com fone Bluetooth, aumente)'), latencia),
    el('div', { className: 'botoes' }, admin ? botao('Editor de beatmaps', () => { encerrar(true); emAbrir(); }) : null, fecharTopo()),
  );
  tela(el('div', { className: 'mg-duas' }, esquerda, painelPlacares(lista)));
  document.querySelector('.mg-tela')?.classList.add('larga');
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
      if (temVideo) mgVideo.play().catch((erro) => console.warn('Vídeo de fundo não pôde tocar:', erro.name));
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
    m.videoUrl && !s.temVideo ? el('p', { className: 'mg-erro' }, `O vídeo de fundo não carregou: ${m.erroVideo || 'motivo desconhecido'}.`) : null,
    s.travado ? el('p', {}, 'O administrador pediu que você jogue esta música. A janela só fecha depois que você terminar (vitória ou derrota).') : null,
    gravando ? el('p', { className: 'dica' }, 'Modo gravação: ouça a música e aperte as teclas nas batidas. No fim, você recebe as linhas prontas para colar no beatmap.') : null,
    gravando ? null : blocoTeclas(),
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

let latenciaCache = null; // evita ler o localStorage a cada quadro
const latenciaS = () => (latenciaCache ??= (Number(lerLocal(CHAVE_LATENCIA, 0)) || 0) / 1000);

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
  if (vitoria && !s.gravando) registrarPontuacao(s.entrada.id, pontos, rank);
  aoVivo(s, true, vitoria ? 'vitoria' : 'derrota'); // só vale na primeira partida da convocação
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
    if (anterior && g.t - anterior.t <= 0.04) { anterior.lanes.add(g.lane === LANE_ABERTA ? 0 : g.lane + 1); anterior.durs.push(dur); } else grupos.push({ t: g.t, lanes: new Set([g.lane === LANE_ABERTA ? 0 : g.lane + 1]), durs: [dur] });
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

/* Pista em perspectiva (como no Guitar Hero 3): "d" é a distância em segundos de queda
   (0 = linha de acerto, 1 = fundo da pista). A posição vertical é linear na escala 1/(1+K·d). */
const PERSPECTIVA_K = 1.7;
function geometria() {
  const { w, h } = tamanho;
  const larg = Math.min(w * 0.9, 600);
  return { cx: w / 2, larg, lw: larg / 5, hitY: h * 0.84, topY: h * 0.07, sFar: 1 / (1 + PERSPECTIVA_K), w, h };
}
const escalaDeD = (d) => 1 / (1 + PERSPECTIVA_K * Math.max(d, -0.3));
const yDeEscala = (g, sc) => g.topY + ((g.hitY - g.topY) * (sc - g.sFar)) / (1 - g.sFar);
const escalaDeY = (g, y) => Math.max(g.sFar, g.sFar + ((y - g.topY) / (g.hitY - g.topY)) * (1 - g.sFar));

/* Notas longas que o jogador está segurando agora, uma por faixa. */
function visiveisSegurando(s) {
  const lista = [];
  for (let i = s.ini; i < s.notas.length; i++) {
    const n = s.notas[i];
    if (n.estado === 'segurando' && s.press[n.lane] > 0 && !lista.some((x) => x.lane === n.lane)) lista.push(n);
    else if (n.t > (s.ultimoT ?? 0) + 0.5) break;
  }
  return lista;
}

/* ---------- Medidor de estilo (inspirado no style meter do Devil May Cry 5) ---------- */

const ESTILOS_COMBO = [
  { l: 'D', nome: 'Dismal', min: 3, cor: '#9aa0a6' },
  { l: 'C', nome: 'Crazy', min: 10, cor: '#5fc0ff' },
  { l: 'B', nome: 'Badass', min: 20, cor: '#7be07b' },
  { l: 'A', nome: 'Apocalyptic', min: 35, cor: '#ffd24a' },
  { l: 'S', nome: 'Savage', min: 55, cor: '#ff9a3a' },
  { l: 'SS', nome: 'Sick Style', min: 80, cor: '#ff5a3a' },
  { l: 'SSS', nome: "Smokin' Sexy Style", min: 110, cor: '#ff2a4a' },
];
/* Opacidade de uma nota conforme a distância (d: 1 = fundo da pista, 0 = linha de acerto); nunca negativa. */
const fadeFundo = (d) => { const k = limitar((1 - d) * 4, 0, 1); return k * k * (3 - 2 * k); };
let mgFonteTitulo = '';

/* Posição e escala do medidor de estilo na tela. */
function posEstilo(g) {
  const esc = limitar(g.h / 850, 0.6, 1.15);
  return { x: Math.min(g.w - 105 * esc, g.cx + g.larg / 2 + 30 + 100 * esc), y: g.h * 0.3, esc };
}

/* ---------- Efeitos visuais do medidor de estilo ---------- */

const reduzirMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rgbaHex = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
const aleatorio = (a, b) => a + Math.random() * (b - a);

function tremerTela(forca) {
  if (reduzirMovimento() || !mgTela.animate) return;
  mgTela.animate([
    { transform: 'translate(0,0)' }, { transform: `translate(${forca}px,${-forca / 2}px)` },
    { transform: `translate(${-forca}px,${forca / 2}px)` }, { transform: `translate(${forca / 2}px,${forca / 3}px)` },
    { transform: 'translate(0,0)' },
  ], { duration: 280, easing: 'ease-out' });
}

/* Atualiza o estado dos efeitos: subir de estilo, subir o multiplicador, quebrar o combo e brasas. */
function atualizarFx(s, g, agora) {
  const f = (s.fx ??= { idx: -1, mult: 1, combo: 0, ondas: [], parts: [], textos: [], flash: null, ultimo: agora, brasa: 0 });
  const dt = Math.min(0.05, Math.max(0, (agora - f.ultimo) / 1000));
  f.ultimo = agora;
  let idx = -1;
  for (let i = 0; i < ESTILOS_COMBO.length; i++) if (s.combo >= ESTILOS_COMBO[i].min) idx = i;
  const mult = multiplicador(s.combo);
  const m = posEstilo(g);
  const r = ESTILOS_COMBO[Math.max(0, idx)];
  if (idx > f.idx && idx >= 0) {
    f.ondas.push({ t0: agora, cor: r.cor, grossura: 10 + idx * 3 });
    f.flash = { t0: agora, cor: r.cor, forca: 0.16 + idx * 0.04, x: m.x, y: m.y };
    const n = 16 + idx * 7;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const vel = aleatorio(180, 420 + idx * 40);
      f.parts.push({ x: m.x, y: m.y, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel, g: 0, atrito: 2.2, vida: 0, dura: aleatorio(0.45, 0.9), cor: Math.random() < 0.4 ? '#ffffff' : r.cor, tam: aleatorio(1.5, 3.5), risco: true });
    }
    if (idx >= 1) tremerTela(3 + idx * 1.6);
  }
  if (mult > f.mult) {
    f.ondas.push({ t0: agora, cor: '#ffe9a8', grossura: 6 });
    f.textos.push({ t0: agora, txt: `x${mult}!`, cor: idx >= 0 ? r.cor : '#ffe9a8' });
  }
  if (s.combo < f.combo && f.combo >= ESTILOS_COMBO[0].min) {
    f.flash = { t0: agora, cor: '#ff3030', forca: 0.22, x: m.x, y: m.y };
    for (let i = 0; i < 22; i++) {
      f.parts.push({ x: m.x + aleatorio(-60, 60), y: m.y + aleatorio(-40, 40), vx: aleatorio(-160, 160), vy: aleatorio(-220, -20), g: 900, atrito: 0.3, vida: 0, dura: aleatorio(0.6, 1.1), cor: Math.random() < 0.5 ? '#ff4a4a' : '#7a1c1c', tam: aleatorio(2, 5), risco: false });
    }
    tremerTela(5);
  }
  // brasas que sobem pelos lados da pista a partir de B
  if (idx >= 2 && s.fase === 'jogando') {
    f.brasa += dt * (10 + (idx - 2) * 14);
    while (f.brasa >= 1 && f.parts.length < 420) {
      f.brasa--;
      const lado = Math.random() < 0.5 ? -1 : 1;
      f.parts.push({ x: g.cx + lado * (g.larg / 2 + aleatorio(-20, 90)), y: g.h + 10, vx: aleatorio(-25, 25), vy: -aleatorio(90, 260 + idx * 30), g: -20, atrito: 0.1, vida: 0, dura: aleatorio(1.2, 2.4), cor: Math.random() < 0.5 ? r.cor : '#fff3c4', tam: aleatorio(1.5, 3.2), risco: false, brasa: true, fase: Math.random() * 6 });
    }
  }
  f.idx = idx;
  f.mult = mult;
  f.combo = s.combo;
  return { f, dt, idx, r };
}

/* Atrás das notas: brilho nas bordas da tela, chama no rodapé e ondas que correm pela pista. */
function fxFundo(c, s, g, agora, est) {
  const { f, idx, r } = est;
  const { w, h, cx, larg, hitY } = g;
  const sBase = escalaDeY(g, h);
  if (idx >= 1) {
    const ciclo = s.mapa?.bpm > 0 ? 60000 / s.mapa.bpm : 500;
    const pulso = 0.5 + 0.5 * Math.cos((agora / ciclo) * Math.PI * 2);
    const forca = (0.05 + idx * 0.04) * (0.65 + 0.35 * pulso);
    c.save();
    for (const lado of [0, 1]) {
      const x0 = lado ? w : 0;
      const gr = c.createLinearGradient(x0, 0, lado ? w - 220 : 220, 0);
      gr.addColorStop(0, rgbaHex(r.cor, forca));
      gr.addColorStop(1, rgbaHex(r.cor, 0));
      c.fillStyle = gr;
      c.fillRect(lado ? w - 220 : 0, 0, 220, h);
    }
    if (idx >= 3) {
      const alto = h * (0.16 + idx * 0.035);
      const gr = c.createLinearGradient(0, h, 0, h - alto);
      const tremor = 0.8 + 0.2 * Math.sin(agora / 70) * Math.sin(agora / 110);
      gr.addColorStop(0, rgbaHex(r.cor, 0.3 * tremor));
      gr.addColorStop(1, rgbaHex(r.cor, 0));
      c.fillStyle = gr;
      c.fillRect(0, h - alto, w, alto);
    }
    if (idx >= 4) {
      c.globalCompositeOperation = 'lighter';
      c.lineWidth = 3;
      c.strokeStyle = rgbaHex(r.cor, 0.35 + 0.25 * pulso);
      c.shadowColor = r.cor;
      c.shadowBlur = 18;
      for (const lado of [-1, 1]) {
        c.beginPath();
        c.moveTo(cx + lado * (larg / 2) * g.sFar, g.topY);
        c.lineTo(cx + lado * (larg / 2) * sBase, h);
        c.stroke();
      }
    }
    c.restore();
  }
  // ondas de choque: uma linha que corre da linha de acerto até o fundo da pista
  f.ondas = f.ondas.filter((o) => agora - o.t0 < 650);
  for (const o of f.ondas) {
    const k = (agora - o.t0) / 650;
    const sc = escalaDeD(k * 0.98);
    const y = yDeEscala(g, sc);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (1 - k) * 0.9;
    c.strokeStyle = o.cor;
    c.shadowColor = o.cor;
    c.shadowBlur = 20;
    c.lineWidth = o.grossura * sc;
    c.beginPath();
    c.moveTo(cx - (larg / 2) * sc, y);
    c.lineTo(cx + (larg / 2) * sc, y);
    c.stroke();
    c.restore();
  }
}

/* Na frente das notas: partículas, clarão e os textos "x2!", "x3!"... */
function fxFrente(c, s, g, agora, est) {
  const { f, dt } = est;
  const { w, h } = g;
  if (f.flash && !reduzirMovimento()) {
    const k = (agora - f.flash.t0) / 380;
    if (k >= 1) f.flash = null;
    else {
      const gr = c.createRadialGradient(f.flash.x, f.flash.y, 0, f.flash.x, f.flash.y, Math.max(w, h) * 0.75);
      gr.addColorStop(0, rgbaHex(f.flash.cor, f.flash.forca * (1 - k) * 1.6));
      gr.addColorStop(1, rgbaHex(f.flash.cor, 0));
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }
  }
  if (f.parts.length) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (let i = f.parts.length - 1; i >= 0; i--) {
      const p = f.parts[i];
      p.vida += dt;
      if (p.vida >= p.dura) { f.parts.splice(i, 1); continue; }
      const ax = p.x;
      const ay = p.y;
      p.vy += p.g * dt;
      const amort = Math.max(0, 1 - p.atrito * dt);
      p.vx *= amort;
      p.vy *= p.atrito > 1 ? amort : 1;
      if (p.brasa) p.vx += Math.sin(agora / 260 + p.fase) * 40 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const vida = 1 - p.vida / p.dura;
      c.globalAlpha = vida * (p.brasa ? 0.85 : 1);
      c.strokeStyle = p.cor;
      c.fillStyle = p.cor;
      if (p.risco) {
        c.lineWidth = p.tam;
        c.beginPath();
        c.moveTo(ax - p.vx * 0.03, ay - p.vy * 0.03);
        c.lineTo(p.x, p.y);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(p.x, p.y, p.tam * (p.brasa ? 0.6 + vida * 0.6 : 1), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
  f.textos = f.textos.filter((t) => agora - t.t0 < 900);
  for (const t of f.textos) {
    const k = (agora - t.t0) / 900;
    const m = posEstilo(g);
    c.save();
    c.translate(g.cx, g.hitY - g.lw * 1.9 - k * 60);
    const escala = 1 + 0.6 * Math.max(0, 1 - k * 6);
    c.scale(escala, escala);
    c.transform(1, 0, -0.2, 1, 0, 0);
    c.globalAlpha = 1 - k * k;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 italic ${Math.round(g.lw * 0.62)}px ${mgFonteTitulo}`;
    c.lineWidth = 6;
    c.lineJoin = 'round';
    c.strokeStyle = '#120405';
    c.strokeText('MULT ' + t.txt, 0, 0);
    c.shadowColor = t.cor;
    c.shadowBlur = 22;
    c.fillStyle = t.cor;
    c.fillText('MULT ' + t.txt, 0, 0);
    c.restore();
    void m;
  }
}

function desenharEstilo(c, s, g, agora) {
  mgFonteTitulo ||= getComputedStyle(document.documentElement).getPropertyValue('--titulo').trim() || 'Impact, sans-serif';
  const e = (s.estilo ??= { idx: -1, subiu: 0, bump: 0, combo: 0, quebra: null });
  let idx = -1;
  for (let i = 0; i < ESTILOS_COMBO.length; i++) if (s.combo >= ESTILOS_COMBO[i].min) idx = i;
  if (idx > e.idx && idx >= 0) e.subiu = agora;
  if (s.combo > e.combo) e.bump = agora;
  if (s.combo < e.combo && e.combo >= ESTILOS_COMBO[0].min) {
    const anterior = ESTILOS_COMBO[Math.max(0, e.idx)];
    e.quebra = { ...anterior, t0: agora };
  }
  e.idx = idx;
  e.combo = s.combo;
  const esc = limitar(g.h / 850, 0.6, 1.15);
  const livre = g.w - (g.cx + g.larg / 2);
  const cx = Math.min(g.w - 105 * esc, g.cx + g.larg / 2 + 30 + 100 * esc);
  const cy = g.h * 0.3;
  const compacto = livre < 150 * esc;
  c.save();
  c.globalAlpha = compacto ? 0.9 : 1;
  c.translate(cx, cy);
  c.scale(esc, esc);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const letra = (txt, cor, tamanho, extra = {}) => {
    c.save();
    c.transform(1, 0, -0.2, 1, 0, 0);
    c.font = `700 italic ${tamanho}px ${mgFonteTitulo}`;
    c.lineJoin = 'round';
    c.lineWidth = tamanho * 0.12;
    c.strokeStyle = '#120405';
    c.strokeText(txt, 0, 0);
    c.fillStyle = extra.sombra || '#0000';
    if (extra.sombra) c.fillText(txt, 5, 5);
    const gr = c.createLinearGradient(0, -tamanho * 0.5, 0, tamanho * 0.5);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.45, cor);
    gr.addColorStop(1, '#3a0a0a');
    c.fillStyle = gr;
    c.fillText(txt, 0, 0);
    c.restore();
  };
  if (e.quebra) {
    const k = (agora - e.quebra.t0) / 700;
    if (k >= 1) e.quebra = null;
    else {
      for (const metade of [-1, 1]) {
        c.save();
        c.beginPath();
        c.rect(-150, metade < 0 ? -150 : 0, 300, 150);
        c.clip();
        c.globalAlpha = (1 - k) * 0.9;
        c.translate(metade * k * 26, metade * k * 40);
        c.rotate(metade * k * 0.35);
        letra(e.quebra.l, '#ff4a4a', 120, {});
        c.restore();
      }
    }
  }
  if (idx >= 0) {
    const r = ESTILOS_COMBO[idx];
    const tSubiu = (agora - e.subiu) / 450;
    const tBump = (agora - e.bump) / 160;
    const escala = 1 + (tSubiu < 1 ? 0.55 * (1 - tSubiu) : 0) + (tBump < 1 ? 0.1 * (1 - tBump) : 0);
    // faixas de fundo, no estilo "pincelada"
    c.save();
    c.transform(1, 0, -0.2, 1, 0, 0);
    c.fillStyle = 'rgba(10,2,3,.55)';
    c.fillRect(-120, -95, 240, 190);
    c.fillStyle = r.cor + '55';
    c.fillRect(-120, 78, 240, 6);
    c.fillRect(-120, -95, 240, 3);
    c.restore();
    if (idx >= 3 && !reduzirMovimento()) {
      // raios girando atrás da letra
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.rotate(agora / (3600 - idx * 350));
      c.fillStyle = rgbaHex(r.cor, 0.05 + idx * 0.015);
      for (let i = 0; i < 14; i++) {
        c.rotate((Math.PI * 2) / 14);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-16, -210);
        c.lineTo(16, -210);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
    c.save();
    c.scale(escala, escala);
    if (idx >= 5 && !reduzirMovimento()) c.translate(aleatorio(-1.6, 1.6), aleatorio(-1.6, 1.6));
    if (tSubiu < 1) { c.shadowColor = r.cor; c.shadowBlur = 30 * (1 - tSubiu); }
    else if (idx >= 1) { c.shadowColor = r.cor; c.shadowBlur = 10 + idx * 2 + (6 + idx) * Math.sin(agora / 170); }
    letra(r.l, r.cor, r.l.length > 2 ? 104 : 124, { sombra: r.cor + '88' });
    c.restore();
    // nome do estilo
    c.save();
    c.transform(1, 0, -0.2, 1, 0, 0);
    c.font = `700 italic ${r.nome.length > 12 ? 17 : 24}px ${mgFonteTitulo}`;
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.strokeStyle = '#120405';
    c.strokeText(r.nome.toUpperCase() + '!', 0, 70);
    c.fillStyle = '#fff';
    c.fillText(r.nome.toUpperCase() + '!', 0, 70);
    c.restore();
    // medidor vertical (progresso até o próximo estilo)
    const prox = ESTILOS_COMBO[idx + 1];
    const prog = prox ? limitar((s.combo - r.min) / (prox.min - r.min), 0, 1) : 1;
    c.save();
    c.transform(1, 0, -0.2, 1, 0, 0);
    const bx = 112;
    c.fillStyle = 'rgba(0,0,0,.65)';
    c.fillRect(bx, -80, 12, 160);
    const seg = 16;
    for (let i = 0; i < seg; i++) {
      const cheio = i / seg < prog;
      c.fillStyle = cheio ? r.cor : 'rgba(255,255,255,.12)';
      c.fillRect(bx + 2, 76 - (i + 1) * (156 / seg), 8, 156 / seg - 2);
    }
    c.restore();
  }
  // contador de combo
  if (s.combo >= 2) {
    c.save();
    c.textAlign = 'center';
    c.font = `700 italic 46px ${mgFonteTitulo}`;
    c.lineWidth = 6;
    c.strokeStyle = '#120405';
    const y = idx >= 0 ? 118 : 0;
    const tBump = (agora - e.bump) / 160;
    c.translate(0, y);
    if (tBump < 1) c.scale(1 + 0.15 * (1 - tBump), 1 + 0.15 * (1 - tBump));
    c.strokeText(String(s.combo), 0, 0);
    c.fillStyle = '#fff';
    c.fillText(String(s.combo), 0, 0);
    c.font = `700 italic 16px ${mgFonteTitulo}`;
    c.fillStyle = '#e8c27a';
    c.strokeText(`COMBO · x${multiplicador(s.combo)}`, 0, 30);
    c.fillText(`COMBO · x${multiplicador(s.combo)}`, 0, 30);
    c.restore();
  }
  c.restore();
}

function desenhar() {
  const s = sessao;
  const g = geometria();
  const { cx, larg, lw, hitY, topY, sFar, w, h } = g;
  const c = mgCtx;
  const agora = performance.now();
  const T = s.fase === 'contagem' ? tempoJogo() : s.audio ? s.ultimoT : 0;
  const queda = s.mapa.queda;
  const sBase = escalaDeY(g, h);
  const xLado = (lado, sc) => cx + lado * (larg / 2) * sc; // lado: -1 esquerda, +1 direita
  c.clearRect(0, 0, w, h);

  // Pista em trapézio, esmaecendo no fundo
  const grad = c.createLinearGradient(0, topY, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.35, 'rgba(0,0,0,.5)');
  grad.addColorStop(1, 'rgba(0,0,0,.78)');
  c.beginPath();
  c.moveTo(xLado(-1, sFar), topY);
  c.lineTo(xLado(1, sFar), topY);
  c.lineTo(xLado(1, sBase), h);
  c.lineTo(xLado(-1, sBase), h);
  c.closePath();
  c.fillStyle = grad;
  c.fill();
  // linhas das faixas e bordas
  for (let i = 0; i <= 5; i++) {
    const lado = (i - 2.5) / 2.5;
    const borda = i === 0 || i === 5;
    const lg = c.createLinearGradient(0, topY, 0, h);
    lg.addColorStop(0, borda ? 'rgba(232,194,122,0)' : 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, borda ? 'rgba(232,194,122,.85)' : 'rgba(255,255,255,.2)');
    lg.addColorStop(1, borda ? 'rgba(232,194,122,.95)' : 'rgba(255,255,255,.28)');
    c.strokeStyle = lg;
    c.lineWidth = borda ? 3 : 1.5;
    c.beginPath();
    c.moveTo(xLado(lado, sFar), topY);
    c.lineTo(xLado(lado, sBase), h);
    c.stroke();
  }
  const estFx = atualizarFx(s, g, agora);
  fxFundo(c, s, g, agora, estFx);
  // marcas de tempo que correm pela pista (batidas, ou segundos se não houver BPM)
  const passo = s.mapa.bpm > 0 ? 60 / s.mapa.bpm : 1;
  const origem = s.mapa.bpm > 0 ? s.mapa.offset : 0;
  for (let k = Math.max(0, Math.ceil((T - 0.25 - origem) / passo)); origem + k * passo <= T + queda; k++) {
    const d = (origem + k * passo - T) / queda;
    const sc = escalaDeD(d);
    const y = yDeEscala(g, sc);
    c.strokeStyle = `rgba(255,255,255,${(k % 4 === 0 ? 0.22 : 0.1) * limitar((1 - d) * 2, 0, 1)})`;
    c.lineWidth = k % 4 === 0 ? 2 : 1;
    c.beginPath();
    c.moveTo(xLado(-1, sc), y);
    c.lineTo(xLado(1, sc), y);
    c.stroke();
  }
  // linha de acerto
  c.fillStyle = 'rgba(255,255,255,.3)';
  c.fillRect(xLado(-1, 1), hitY - 2, larg, 4);

  // Alvos (elipses, vistos em ângulo)
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  {
    // Alvo da Nota Aberta: barra branca atrás das elipses, com a tecla escrita logo abaixo
    const ativoA = s.press[LANE_ABERTA] > 0;
    const brilhoA = Math.max(0, 1 - (agora - s.luzes[LANE_ABERTA]) / 220);
    barraAberta(c, cx, hitY, lw, 1, ativoA ? 1 : 0.45 + 0.55 * brilhoA, ativoA, true);
    c.fillStyle = ativoA ? '#fff' : '#ffffffaa';
    c.font = `700 ${Math.round(lw * 0.17)}px system-ui, sans-serif`;
    c.fillText(`ABERTA · ${ROTULO_TECLA[LANE_ABERTA]}`, cx, hitY + lw * 0.5);
  }
  for (let l = 0; l < 5; l++) {
    const x = cx + (l - 2) * lw;
    const ativo = s.press[l] > 0;
    const brilho = Math.max(0, 1 - (agora - s.luzes[l]) / 220);
    c.beginPath();
    c.ellipse(x, hitY, lw * 0.4, lw * 0.27, 0, 0, Math.PI * 2);
    c.fillStyle = ativo ? COR_NOTA[l] + 'cc' : 'rgba(0,0,0,.6)';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = COR_NOTA[l];
    c.globalAlpha = 0.55 + 0.45 * Math.max(brilho, ativo ? 1 : 0);
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = ativo ? '#000' : '#ffffffcc';
    c.font = `700 ${Math.round(lw * 0.24)}px system-ui, sans-serif`;
    c.fillText(ROTULO_TECLA[l], x, hitY + lw * 0.02);
  }

  // Notas: das mais distantes para as mais próximas
  if (!s.gravando) {
    const visiveis = [];
    for (let i = s.ini; i < s.notas.length; i++) {
      const n = s.notas[i];
      if (n.t - T > queda + 0.05) break;
      if (n.estado !== 'acertada') visiveis.push(n);
    }
    for (let i = visiveis.length - 1; i >= 0; i--) {
      const n = visiveis[i];
      const d = (n.t - T) / queda;
      const sc = escalaDeD(d);
      const x = cx + posLane(n.lane) * lw * sc;
      const y = yDeEscala(g, sc);
      if (n.dur <= 0 && y > h + lw * sc) continue; // a barra de uma nota longa continua visível mesmo com a cabeça fora da tela
      const apagada = n.estado === 'perdida' || n.estado === 'solta';
      const surge = fadeFundo(d); // entra suavemente no fundo da pista
      if (n.dur > 0) {
        const d1 = n.estado === 'segurando' ? 0 : d;
        const d2 = Math.min(1, (n.t + n.dur - T) / queda);
        if (d2 > d1) {
          const s1 = escalaDeD(d1);
          const s2 = escalaDeD(d2);
          const y1 = yDeEscala(g, s1);
          const y2 = yDeEscala(g, s2);
          const x1 = cx + posLane(n.lane) * lw * s1;
          const x2 = cx + posLane(n.lane) * lw * s2;
          const meia = n.lane === LANE_ABERTA ? 2.35 : 0.13; // a Nota Aberta segura uma faixa larga
          // degradê de transparência: a ponta distante da barra surge aos poucos, sem "pular" na tela
          const gr = c.createLinearGradient(0, y2, 0, y1);
          const rgb = [1, 3, 5].map((i) => parseInt(COR_NOTA[n.lane].slice(i, i + 2), 16));
          const amostras = 8;
          for (let k = 0; k <= amostras; k++) {
            const dk = d2 + ((d1 - d2) * k) / amostras;
            const posicao = y1 === y2 ? 0 : (yDeEscala(g, escalaDeD(dk)) - y2) / (y1 - y2);
            gr.addColorStop(limitar(posicao, 0, 1), `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(apagada ? 0.25 : 0.8) * (n.lane === LANE_ABERTA ? 0.45 : 1) * fadeFundo(dk)})`);
          }
          c.fillStyle = gr;
          c.beginPath();
          c.moveTo(x1 - lw * meia * s1, y1);
          c.lineTo(x1 + lw * meia * s1, y1);
          c.lineTo(x2 + lw * meia * s2, y2);
          c.lineTo(x2 - lw * meia * s2, y2);
          c.closePath();
          c.fill();
        }
      }
      if (n.estado === 'segurando') continue;
      if (n.lane === LANE_ABERTA) { barraAberta(c, x, y, lw, sc, (apagada ? 0.3 : 1) * surge); continue; }
      const img = imagensNota[n.lane];
      if (!img?.complete || !img.naturalWidth) continue;
      const escala = Math.min((lw * 0.84) / img.naturalWidth, (lw * 0.92) / img.naturalHeight) * sc;
      const iw = img.naturalWidth * escala;
      const ih = img.naturalHeight * escala;
      c.globalAlpha = (apagada ? 0.3 : 1) * surge;
      c.drawImage(img, x - iw / 2, y - ih / 2, iw, ih);
      c.globalAlpha = 1;
    }
  }

  // Faíscas nas notas longas seguradas, quando o estilo do combo está em A ou acima
  const idxA = ESTILOS_COMBO.findIndex((r) => r.l === 'A');
  const faiscas = (s.faiscas ??= []);
  const dtF = Math.min(0.05, Math.max(0, (agora - (s.faiscaT ?? agora)) / 1000));
  s.faiscaT = agora;
  if (s.fase === 'jogando' && s.combo >= ESTILOS_COMBO[idxA].min) {
    const nivel = ESTILOS_COMBO.reduce((m, r, i) => (s.combo >= r.min ? i : m), idxA) - idxA; // 0 em A, 1 em S...
    for (const n of visiveisSegurando(s)) {
      s.faiscaResto = (s.faiscaResto ?? 0) + dtF * (55 + nivel * 25);
      while (s.faiscaResto >= 1) {
        s.faiscaResto--;
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
        const vel = lw * (1.6 + Math.random() * 2.4);
        faiscas.push({
          x: cx + posLane(n.lane) * lw + (Math.random() - 0.5) * lw * (n.lane === LANE_ABERTA ? 4.4 : 0.5), y: hitY - lw * 0.05,
          vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel, vida: 0, dura: 0.3 + Math.random() * 0.4,
          cor: Math.random() < 0.45 ? '#fff6c8' : Math.random() < 0.5 ? '#ffd24a' : COR_NOTA[n.lane], tam: 1.5 + Math.random() * 2.2,
        });
      }
    }
  }
  if (faiscas.length) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (let i = faiscas.length - 1; i >= 0; i--) {
      const f = faiscas[i];
      f.vida += dtF;
      if (f.vida >= f.dura) { faiscas.splice(i, 1); continue; }
      f.vy += lw * 6 * dtF; // gravidade
      const x0 = f.x;
      const y0 = f.y;
      f.x += f.vx * dtF;
      f.y += f.vy * dtF;
      c.globalAlpha = 1 - f.vida / f.dura;
      c.strokeStyle = f.cor;
      c.lineWidth = f.tam;
      c.beginPath();
      c.moveTo(x0 - f.vx * 0.02, y0 - f.vy * 0.02);
      c.lineTo(f.x, f.y);
      c.stroke();
    }
    c.restore();
  }

  // Brilho dos acertos
  s.efeitos = s.efeitos.filter((e) => agora - e.t0 < 350);
  for (const e of s.efeitos) {
    const k = (agora - e.t0) / 350;
    c.beginPath();
    if (e.lane === LANE_ABERTA) c.ellipse(cx, hitY, lw * (2.5 + k * 0.5), lw * (0.14 + k * 0.3), 0, 0, Math.PI * 2);
    else c.ellipse(cx + (e.lane - 2) * lw, hitY, lw * (0.42 + k * 0.5), lw * (0.28 + k * 0.33), 0, 0, Math.PI * 2);
    c.strokeStyle = COR_NOTA[e.lane];
    c.globalAlpha = 1 - k;
    c.lineWidth = 4;
    c.stroke();
    c.globalAlpha = 1;
  }
  // Julgamento
  if (s.julgamento) {
    const k = (agora - s.julgamento.t0) / 700;
    if (k < 1) {
      c.globalAlpha = 1 - k;
      c.fillStyle = s.julgamento.cor;
      c.font = `700 ${Math.round(lw * 0.3)}px system-ui, sans-serif`;
      c.fillText(s.julgamento.texto, cx, hitY - lw * 1.15 - k * 18);
      c.globalAlpha = 1;
    }
  }

  fxFrente(c, s, g, agora, estFx);

  // Painel de status
  if (s.gravando) {
    c.fillStyle = '#fff';
    c.font = '700 20px system-ui, sans-serif';
    c.fillText(`Gravando… ${Math.max(0, T).toFixed(1)} s · ${s.gravacao.length} teclas`, cx, 34);
  } else {
    c.fillStyle = '#fff';
    c.font = '700 26px system-ui, sans-serif';
    c.lineWidth = 4;
    c.strokeStyle = '#000';
    c.strokeText(String(Math.round(s.pontos)), cx, 24);
    c.fillText(String(Math.round(s.pontos)), cx, 24);
    // medidor de energia da plateia (vertical, à esquerda)
    const pct = limitar(s.saude, 0, 100) / 100;
    const mx = Math.max(8, cx - larg / 2 - 30);
    const my0 = h * 0.2;
    const alto = hitY - my0;
    c.fillStyle = 'rgba(0,0,0,.6)';
    c.fillRect(mx, my0, 14, alto);
    c.fillStyle = pct > 0.5 ? '#5fd35f' : pct > 0.25 ? '#e8c74a' : '#e8503a';
    c.fillRect(mx + 2, my0 + alto - (alto - 4) * pct - 2, 10, (alto - 4) * pct);
    c.strokeStyle = 'rgba(232,194,122,.8)';
    c.lineWidth = 2;
    c.strokeRect(mx, my0, 14, alto);
    desenharEstilo(c, s, g, agora);
  }
  desenharLetra(c, letraEm(s.mapa.letras, T), T, cx, 62, w);
  // Contagem regressiva
  if (s.fase === 'contagem' && T < 0) {
    c.fillStyle = '#fff';
    c.font = '700 72px system-ui, sans-serif';
    c.fillText(String(Math.ceil(-T)), cx, h * 0.4);
  }
}

/* Placar ao vivo: só quem foi convocado pelo administrador publica (para o overlay do OBS). */
function aoVivo(s, forcar = false, resultado = '') {
  if (!s.nonce || mg.feito === s.nonce || s.gravando || !mg.acesso?.publicarAoVivo || !s.mapa) return;
  const fase = s.fase === 'resultado' ? 'fim' : s.fase === 'retomando' ? 'pausa' : s.fase;
  if (!['contagem', 'jogando', 'pausa', 'fim'].includes(fase)) return;
  const agora = performance.now();
  const mudou = fase !== s.aoVivoFase;
  if (!forcar && !mudou && (fase === 'pausa' || agora - s.aoVivoEm < 800)) return;
  s.aoVivoFase = fase;
  s.aoVivoEm = agora;
  const dur = s.audio && Number.isFinite(s.audio.duration) && s.audio.duration > 0 ? s.audio.duration : s.fim + 1;
  mg.acesso.publicarAoVivo({
    musica: s.entrada?.id || '', nonce: s.nonce, fase,
    pontos: Math.round(s.pontos), combo: s.combo, maxCombo: s.maxCombo, saude: Math.round(limitar(s.saude, 0, 100)),
    t: Math.round(Math.max(-5, s.ultimoT) * 100) / 100, dur: Math.round(dur * 10) / 10, resultado,
  });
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
  if (sessao === s && s.fase !== 'resultado') { desenhar(); aoVivo(s); }
}

/* ---------- Entradas ---------- */

function faixaDoPonto(e) {
  const g = geometria();
  const r = mgTela.getBoundingClientRect();
  const sc = escalaDeY(g, e.clientY - r.top);
  const yRel = e.clientY - r.top;
  // Faixa estreita abaixo das elipses: toque na Nota Aberta
  if (yRel > g.hitY + g.lw * 0.33 && yRel < g.hitY + g.lw * 0.9 && Math.abs(e.clientX - r.left - g.cx) <= g.lw * 2.5) return LANE_ABERTA;
  const l = Math.floor((e.clientX - r.left - g.cx) / (sc * g.lw) + 2.5);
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
  $('#btnHexNail').disabled = bloqueadoParaMim || !mg.acesso;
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
    return el('label', { className: 'mg-jogador', title: c.email }, caixa,
      el('span', { className: 'quem' }, el('strong', {}, c.nome)),
      estado ? el('span', { className: `mg-estado ${estado}` }, ROTULO_ESTADO[estado] + (f.status === 'concluido' && typeof f.pontos === 'number' ? ` · ${Math.round(f.pontos)} pts` : '')) : null,
      f ? el('button', { type: 'button', className: 'mg-x', title: f.status === 'pendente' ? 'Cancelar convocação' : 'Limpar resultado', 'aria-label': 'Limpar', onclick: (ev) => { ev.preventDefault(); mg.acesso.cancelar(c.uid); } }, '✕') : null);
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
  const hex = $('#mgForcarJogo').value === 'hexnail';
  const musica = hex ? [...document.querySelectorAll('#mgForcarCenas input:checked')].map((c) => c.value).join('|') : $('#mgForcarMusica').value;
  const uids = [...mg.marcados];
  if (hex && !musica) { avisar('Marque ao menos uma cena de Hex Nail.'); return; }
  if (hex && musica.length >= 200) { avisar('Cenas demais para uma convocação só (limite de 200 caracteres nos nomes). Marque menos cenas.'); return; }
  if (!musica) { avisar('Escolha uma música (a lista vem de musicas/lista.txt).'); return; }
  if (!uids.length) { avisar('Marque ao menos um jogador.'); return; }
  if (!(await confirmar(`Forçar ${uids.length} jogador(es) a jogar agora? A janela deles só fecha depois que terminarem a música.`, 'Forçar'))) return;
  mg.acesso.forcar(uids, $('#mgForcarJogo').value, musica);
});

/* Troca entre música (Singing Machine) e lista de cenas (Hex Nail) no painel do administrador. */
async function carregarCenasAdmin() {
  const caixa = $('#mgForcarCenas');
  try {
    const lista = await hxLerLista();
    caixa.replaceChildren(...(lista.length ? lista.map((c) => el('label', {}, el('input', { type: 'checkbox', value: c.id }), c.nome)) : [el('span', { className: 'dica' }, '(nenhuma cena na lista)')]));
  } catch { caixa.replaceChildren(el('span', { className: 'dica' }, '(não foi possível ler hexnail/lista.txt)')); }
}
function ajustarJogoAdmin() {
  const hex = $('#mgForcarJogo').value === 'hexnail';
  $('#mgForcarMusica').hidden = hex;
  $('#mgForcarCenas').hidden = !hex;
  if (hex) carregarCenasAdmin();
}
$('#mgForcarJogo').addEventListener('change', ajustarJogoAdmin);
$('#mgRecarregar').addEventListener('click', () => { if ($('#mgForcarJogo').value === 'hexnail') carregarCenasAdmin(); });
$('#btnEditorHex').addEventListener('click', () => hxEditorAbrir());

/* ---------- Overlay da música (administrador) ---------- */

const ROTULO_FASE = { espera: 'Aguardando', contagem: 'Começando', jogando: 'Jogando', pausa: 'Pausado', fim: 'Terminou' };
const nomeDaConta = (uid) => App.contas().find((c) => c.uid === uid)?.nome || 'Jogador';

/* Junta a convocação mais recente com o placar ao vivo de cada convocado. */
function montarOverlayMusica() {
  const todos = [...mg.forcados.values()].filter((f) => f.jogo === 'singing' && typeof f.nonce === 'string');
  if (!todos.length) return null;
  const nonce = todos.reduce((a, f) => (f.nonce > a ? f.nonce : a), '');
  const grupo = todos.filter((f) => f.nonce === nonce);
  let dur = 0;
  const jogadores = grupo.map((f) => {
    const v = mg.aoVivo.get(f.uid);
    const vivo = v && v.nonce === nonce;
    if (vivo && v.dur > dur) dur = v.dur;
    if (vivo) return { n: nomeDaConta(f.uid), s: v.fase, p: v.pontos, c: v.combo, m: v.maxCombo, t: v.t, x: v.resultado || '' };
    if (f.status === 'concluido') return { n: nomeDaConta(f.uid), s: 'fim', p: Math.round(Number(f.pontos) || 0), c: 0, m: 0, t: 0, x: f.resultado || '' };
    return { n: nomeDaConta(f.uid), s: 'espera', p: 0, c: 0, m: 0, t: 0, x: '' };
  }).sort((a, b) => a.n.localeCompare(b.n));
  return { v: 1, musica: grupo[0].musica, dur, jogadores };
}

let ovTemporizador = 0;
let ovUltimo = null;
function agendarOverlayMusica() {
  if (!mg.acesso?.ehAdmin) return;
  renderOverlayMusica();
  clearTimeout(ovTemporizador);
  ovTemporizador = setTimeout(() => {
    if (!mg.overlay || !mg.acesso?.overlayMusica) return;
    const dados = montarOverlayMusica();
    const texto = dados ? JSON.stringify(dados) : '';
    const chave = mg.overlay + '|' + texto;
    if (chave === ovUltimo) return;
    ovUltimo = chave;
    mg.acesso.overlayMusica.publicar(mg.overlay, texto);
  }, 350);
}

function renderOverlayMusica() {
  const admin = !!mg.acesso?.ehAdmin;
  $('#painelOverlay').hidden = !admin;
  if (!admin) return;
  const caixa = $('#ovMusica');
  if (!mg.overlay) {
    caixa.replaceChildren(
      el('h3', {}, 'Overlay da música'),
      el('p', { className: 'dica' }, 'Cria um link secreto para usar como Fonte de Navegador no OBS. Ele mostra, ao vivo, os jogadores forçados a jogar uma música.'),
      botao('Criar link do overlay', () => mg.acesso.overlayMusica.criar(), 'primario'));
  } else if (!caixa.querySelector('input')) {
    const endereco = new URL('overlay-musica.html', location.href);
    endereco.search = '?k=' + mg.overlay;
    endereco.hash = '';
    const campo = el('input', { type: 'text', readOnly: true, value: endereco.href, ariaLabel: 'Link do overlay da música' });
    campo.addEventListener('focus', () => campo.select());
    caixa.replaceChildren(
      el('h3', {}, 'Overlay da música'),
      el('div', { className: 'mg-barra' }, campo,
        botao('Copiar', async () => { try { await navigator.clipboard.writeText(endereco.href); App.status('Link copiado.'); } catch { campo.select(); } }),
        botao('Gerar novo link', async () => {
          if (!(await confirmar('Gerar um novo link? O link atual deixa de funcionar.', 'Gerar novo link'))) return;
          const antigo = mg.overlay;
          ovUltimo = null;
          await mg.acesso.overlayMusica.apagar(antigo);
          mg.acesso.overlayMusica.criar();
        }, 'perigo')),
      el('p', { className: 'dica' }, 'Fonte de Navegador, 1920x1080. O overlay atualiza enquanto esta página estiver aberta.'));
  }
  const grupo = montarOverlayMusica();
  const lista = $('#ovAoVivo');
  lista.replaceChildren(...(grupo ? grupo.jogadores.map((j) => el('div', { className: 'mg-jogador' },
    el('span', { className: 'quem' }, el('strong', {}, j.n)),
    el('span', { className: `mg-estado ${j.s === 'fim' ? (j.x === 'vitoria' ? 'vitoria' : 'derrota') : j.s === 'espera' ? 'pendente' : ''}` },
      `${ROTULO_FASE[j.s] || j.s} · ${j.p} pts${j.s === 'jogando' ? ` · x${j.c}` : ''}`))) : [el('p', { className: 'dica' }, 'Nenhum jogador convocado agora.')]));
}

/* ---------- Convocação do jogador ---------- */

function convocar(doc) {
  if (doc.jogo === 'hexnail') { hxConvocar(doc); return; }
  if (doc.jogo !== 'singing' || !caminhoSeguro(doc.musica)) return;
  const s = abrirJanela(true, doc.nonce);
  tela(el('h2', {}, 'Minigame obrigatório'), el('p', {}, 'O administrador pediu que você jogue Singing Machine.'));
  iniciarMusica(doc.musica, false);
  void s;
}

/* ---------- Pontuações de todos os jogadores, por música ---------- */

const rotuloNome = (d) => d.nome || 'Jogador';

/* Lista (já ordenada) de quem tem pontuação na música. */
function ranquear(idMusica) {
  return mg.pontuacoes
    .map((d) => ({ uid: d.uid, nome: rotuloNome(d), ...(d.musicas?.[idMusica] || {}) }))
    .filter((x) => Number.isFinite(x.pontos))
    .sort((a, b) => b.pontos - a.pontos || (a.em || 0) - (b.em || 0));
}

/* Redesenha a lista do painel de placares (a música escolhida no menu do painel). */
function preencherPlacar() {
  const b = mg.painelPlacar;
  if (!b) return;
  const lista = b.id ? ranquear(b.id) : [];
  b.cont.replaceChildren(...(!b.id ? [el('p', { className: 'dica' }, 'Nenhuma música na lista.')]
    : lista.length ? lista.map((x, i) => el('div', { className: 'mg-placar-linha' + (x.uid === mg.acesso?.meuUid ? ' eu' : '') },
      el('span', { className: 'pos' }, `${i + 1}º`),
      el('span', { className: 'nome' }, x.nome),
      el('b', {}, String(x.pontos)),
      el('span', { className: 'rank' }, x.rank || '')))
      : [el('p', { className: 'dica' }, 'Ninguém terminou esta música ainda.')]));
}

/* Menu separado, à direita: escolha uma música e veja as pontuações de todos os jogadores. */
function painelPlacares(lista) {
  const menu = el('select', { ariaLabel: 'Música do placar' }, ...lista.map((m) => el('option', { value: m.id }, m.nome)));
  const cont = el('div', { className: 'mg-placar-lista' });
  mg.painelPlacar = { id: lista[0]?.id || '', cont };
  menu.addEventListener('change', () => { mg.painelPlacar.id = menu.value; preencherPlacar(); });
  preencherPlacar();
  return el('aside', { className: 'mg-placares' }, el('h3', {}, '🏆 Placares'), menu, cont);
}

function registrarPontuacao(idMusica, pontos, rank) {
  if (!mg.acesso?.salvarPontuacao || pontos <= (mg.meus[idMusica]?.pontos || 0)) return;
  mg.meus[idMusica] = { pontos, rank, em: Date.now() };
  mg.acesso.salvarPontuacao(mg.meus);
  preencherPlacar();
}

/* Junta o que está na nuvem com os recordes que este navegador já tinha (de antes do placar existir). */
function sincronizarPontuacoes() {
  if (!mg.acesso?.salvarPontuacao) return;
  const meu = mg.pontuacoes.find((d) => d.uid === mg.acesso.meuUid);
  let mudou = false;
  for (const [id, v] of Object.entries(meu?.musicas || {})) {
    if (!(mg.meus[id]?.pontos >= v.pontos)) mg.meus[id] = v;
  }
  for (const [id, pontos] of Object.entries(lerLocal(CHAVE_RECORDES, {}))) {
    if (Number.isFinite(pontos) && pontos > (mg.meus[id]?.pontos || 0) && caminhoSeguro(id)) { mg.meus[id] = { pontos, rank: '', em: Date.now() }; mudou = true; }
  }
  if (mudou) mg.acesso.salvarPontuacao(mg.meus);
}

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarMinigames(acesso) {
    mg.acesso = acesso;
    renderAba();
    $('#btnEditorHex').hidden = !acesso.ehAdmin;
    if (acesso.ehAdmin) { renderAdminMinigames(); carregarListaAdmin(); renderOverlayMusica(); }
  },

  sairMinigames() {
    mg.acesso = null;
    $('#btnEditorHex').hidden = true;
    mg.pontuacoes = [];
    mg.meus = {};
    mg.painelPlacar = null;
    mg.bloqueado = false;
    mg.forcado = null;
    mg.feito = '';
    mg.forcados.clear();
    mg.aoVivo.clear();
    mg.overlay = '';
    ovUltimo = null;
    clearTimeout(ovTemporizador);
    $('#painelOverlay').hidden = true;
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
      if (['tela', 'pronto', 'carregando', 'hex', 'hex-pronto', 'hex-carregando'].includes(sessao.fase)) telaMensagem('Convocação cancelada', 'O administrador cancelou o minigame.', botao('Fechar', () => encerrar(true)));
    }
  },

  definirPontuacoes(lista) {
    mg.pontuacoes = lista;
    sincronizarPontuacoes();
    preencherPlacar();
  },

  definirForcados(lista) {
    mg.forcados = new Map(lista.map((d) => [d.uid, d]));
    renderAdminMinigames();
    agendarOverlayMusica();
  },

  definirAoVivo(lista) {
    mg.aoVivo = new Map(lista.map((d) => [d.uid, d]));
    agendarOverlayMusica();
  },

  definirOverlayMusica(info) {
    const novo = info?.token || '';
    if (novo !== mg.overlay) { mg.overlay = novo; ovUltimo = null; $('#ovMusica').replaceChildren(); }
    agendarOverlayMusica();
  },

  contasMudaram() { renderAdminMinigames(); agendarOverlayMusica(); },
});

renderAba();

/* ---------- Abas da administração (Cena, Contas, Combates, Minigames, Overlay) ---------- */

(() => {
  const barra = $('#abasAdmin');
  const abas = [...barra.querySelectorAll('button')];
  const CHAVE = 'limbus.adminAba';
  let atual = lerLocal(CHAVE, 'painelAlheias');
  const painelDe = (b) => document.getElementById(b.dataset.alvo);
  function atualizar() {
    const disponiveis = abas.filter((b) => !painelDe(b).hidden);
    barra.hidden = !disponiveis.length;
    if (!disponiveis.some((b) => b.dataset.alvo === atual)) atual = disponiveis[0]?.dataset.alvo ?? atual;
    for (const b of abas) {
      const ok = !painelDe(b).hidden;
      b.hidden = !ok;
      b.setAttribute('aria-selected', String(ok && b.dataset.alvo === atual));
      painelDe(b).classList.toggle('aba-oculta', b.dataset.alvo !== atual);
    }
  }
  for (const b of abas) b.addEventListener('click', () => { atual = b.dataset.alvo; gravarLocal(CHAVE, atual); atualizar(); });
  const obs = new MutationObserver(atualizar);
  for (const b of abas) obs.observe(painelDe(b), { attributes: true, attributeFilter: ['hidden'] });
  atualizar();
})();
