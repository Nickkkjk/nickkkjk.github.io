/* Aba Equipamentos: corpo holográfico (T-pose) com o que está equipado ou modificado em cada parte do corpo.
   Linhas do holograma tremem com Sanidade baixa e com cada múltiplo da base de Humanitas; o cardiograma de fundo
   acelera conforme a Vida cai e vira uma linha reta quando ela zera. Depende de script.js (ficha, el, $). */

const NS_SVG = 'http://www.w3.org/2000/svg';
const MEMBROS_EXTERNOS = ['Cabeça', 'Torso', 'Braço Direito', 'Braço Esquerdo', 'Perna Direita', 'Perna Esquerda', 'Cintura', 'Pé Direito', 'Pé Esquerdo', 'Mão Direita', 'Mão Esquerda'];
const MEMBROS_INTERNOS = ['Cérebro', 'Ouvido Direito', 'Ouvido Esquerdo', 'Olho Direito', 'Olho Esquerdo', 'Boca', 'Coração', 'Pulmões', 'Esqueleto', 'Sistema Nervoso'];
const MEMBROS_MODIFICACAO = [...MEMBROS_EXTERNOS, ...MEMBROS_INTERNOS];

const holo = { modo: 'equipamentos', raf: 0, ecg: [], fase: 0, ultimo: 0, semente: 1, filtro: null, estatico: false };

const svg = (tag, attrs = {}, ...filhos) => {
  const no = document.createElementNS(NS_SVG, tag);
  for (const [k, v] of Object.entries(attrs)) no.setAttribute(k, v);
  no.append(...filhos.filter(Boolean));
  return no;
};

/* Medidas por gênero: ombros, cintura e quadris (meia-largura). */
const MEDIDAS_CORPO = {
  Masculino: { S: 64, W: 46, H: 50 },
  Feminino: { S: 52, W: 38, H: 62 },
  Outro: { S: 58, W: 42, H: 56 },
};

function geometriaCorpo(genero) {
  const m = MEDIDAS_CORPO[genero] || MEDIDAS_CORPO.Outro;
  const cx = 380;
  const perna = Math.round(m.H * 0.5);
  return { ...m, cx, pernaE: cx + perna, pernaD: cx - perna };
}

/* Pontos (x, y) de cada parte do corpo, do ponto de vista de quem olha (o "direito" do personagem fica à esquerda). */
function ancoras(g) {
  const { cx } = g;
  return {
    'Cabeça': [cx - 4, 40], 'Cérebro': [cx, 52], 'Ouvido Direito': [cx - 25, 70], 'Ouvido Esquerdo': [cx + 25, 70],
    'Olho Direito': [cx - 10, 66], 'Olho Esquerdo': [cx + 10, 66], 'Boca': [cx, 88],
    'Coração': [cx + 14, 176], 'Pulmões': [cx - 16, 168], 'Esqueleto': [cx - 6, 214], 'Sistema Nervoso': [cx + 8, 240],
    'Torso': [cx - g.S + 20, 205], 'Cintura': [cx + 4, 292],
    'Braço Direito': [cx - g.S - 40, 140], 'Braço Esquerdo': [cx + g.S + 40, 140],
    'Mão Direita': [cx - 204, 140], 'Mão Esquerda': [cx + 204, 140],
    'Perna Direita': [g.pernaD, 440], 'Perna Esquerda': [g.pernaE, 440],
    'Pé Direito': [g.pernaD, 602], 'Pé Esquerdo': [g.pernaE, 602],
  };
}

const COLUNAS = {
  equipamentos: {
    esq: ['Mão Direita', 'Braço Direito', 'Torso', 'Cintura', 'Perna Direita', 'Pé Direito'],
    dir: ['Cabeça', 'Mão Esquerda', 'Braço Esquerdo', 'Perna Esquerda', 'Pé Esquerdo'],
    ly: { 'Mão Direita': 118, 'Braço Direito': 176, 'Torso': 236, 'Cintura': 300, 'Perna Direita': 400, 'Pé Direito': 560,
      'Cabeça': 40, 'Mão Esquerda': 118, 'Braço Esquerdo': 176, 'Perna Esquerda': 400, 'Pé Esquerdo': 560 },
  },
  modificacoes: {
    esq: ['Ouvido Direito', 'Olho Direito', 'Mão Direita', 'Braço Direito', 'Pulmões', 'Torso', 'Esqueleto', 'Cintura', 'Perna Direita', 'Pé Direito'],
    dir: ['Cérebro', 'Cabeça', 'Ouvido Esquerdo', 'Olho Esquerdo', 'Boca', 'Mão Esquerda', 'Braço Esquerdo', 'Coração', 'Sistema Nervoso', 'Perna Esquerda', 'Pé Esquerdo'],
  },
};

/* Itens por parte do corpo conforme o modo. Trajes (corpo inteiro) vêm à parte. */
function itensDoCorpo(modo) {
  const porMembro = new Map();
  const trajes = [];
  for (const i of ficha.itens || []) {
    if (modo === 'equipamentos') {
      if (i.funcao === 'Traje' && i.equipado) trajes.push(i);
      else if ((i.funcao === 'Acessório' || i.funcao === 'Vestimenta') && i.equipado && i.membro) {
        porMembro.set(i.membro, [...(porMembro.get(i.membro) || []), i]);
      }
    } else if (i.funcao === 'Modificação Corporal' && i.membro) {
      porMembro.set(i.membro, [...(porMembro.get(i.membro) || []), i]);
    }
  }
  return { porMembro, trajes };
}

function formasCorpo(g) {
  const { cx, S, W, H } = g;
  const y0 = 126;
  const torso = `M${cx - S},${y0 + 2} Q${cx - S + 4},${y0 - 6} ${cx - 18},${y0 - 8} L${cx + 18},${y0 - 8} Q${cx + S - 4},${y0 - 6} ${cx + S},${y0 + 2}
    L${cx + S - 6},176 Q${cx + W + 8},215 ${cx + W},256 Q${cx + H},286 ${cx + H},310 L${cx - H},310 Q${cx - H},286 ${cx - W},256 Q${cx - W - 8},215 ${cx - S + 6},176 Z`;
  const braco = (lado) => {
    const s = lado === 'e' ? 1 : -1;
    const x1 = cx + s * (S - 8);
    const x2 = cx + s * 196;
    return `M${x1},128 L${x2},130 Q${x2 + s * 10},140 ${x2},152 L${x1},152 Z`;
  };
  const maoCx = (lado) => cx + (lado === 'e' ? 204 : -204);
  const perna = (xc) => {
    const l = xc - H * 0.46;
    const r = xc + H * 0.46;
    return `M${l},306 L${r},306 Q${r - 3},440 ${r - 7},470 L${r - 9},586 L${l + 9},586 L${l + 7},470 Q${l + 3},440 ${l},306 Z`;
  };
  return { torso, braco, maoCx, perna };
}

function desenharCorpoSvg(modo) {
  const g = geometriaCorpo(ficha.genero);
  const f = formasCorpo(g);
  const pos = ancoras(g);
  const { porMembro, trajes } = itensDoCorpo(modo);
  const cfg = COLUNAS[modo];
  const ly = (membro, i, n) => cfg.ly?.[membro] ?? 22 + i * (590 / Math.max(1, n - 1));

  const raiz = svg('svg', { viewBox: '0 0 760 640', class: 'holo-svg' + (trajes.length ? ' com-traje' : ''), role: 'img', 'aria-label': `Corpo holográfico (${ficha.genero})` });
  const defs = svg('defs', {},
    svg('pattern', { id: 'holoGrade', width: 10, height: 6, patternUnits: 'userSpaceOnUse' },
      svg('path', { d: 'M0,.5 H10 M.5,0 V6', class: 'holo-grade' })),
    (holo.filtro = svg('filter', { id: 'holoTremor', x: '-10%', y: '-10%', width: '120%', height: '120%' },
      svg('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.015 0.6', numOctaves: 1, seed: 1, result: 'ruido' }),
      svg('feDisplacementMap', { in: 'SourceGraphic', in2: 'ruido', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G' }))));
  raiz.append(defs);

  const corpo = svg('g', { class: 'holo-corpo', filter: 'url(#holoTremor)' });
  const forma = (no) => { no.setAttribute('class', 'holo-forma'); corpo.append(no); };
  forma(svg('ellipse', { cx: g.cx, cy: 72, rx: 24, ry: 30 }));
  forma(svg('rect', { x: g.cx - 9, y: 98, width: 18, height: 26, rx: 4 }));
  forma(svg('path', { d: f.torso }));
  forma(svg('path', { d: f.braco('e') }));
  forma(svg('path', { d: f.braco('d') }));
  forma(svg('ellipse', { cx: f.maoCx('e'), cy: 141, rx: 22, ry: 13 }));
  forma(svg('ellipse', { cx: f.maoCx('d'), cy: 141, rx: 22, ry: 13 }));
  forma(svg('path', { d: f.perna(g.pernaD) }));
  forma(svg('path', { d: f.perna(g.pernaE) }));
  forma(svg('ellipse', { cx: g.pernaD - 4, cy: 600, rx: 24, ry: 10 }));
  forma(svg('ellipse', { cx: g.pernaE + 4, cy: 600, rx: 24, ry: 10 }));
  if (ficha.genero === 'Feminino') {
    corpo.append(svg('ellipse', { cx: g.cx - 15, cy: 184, rx: 13, ry: 10, class: 'holo-detalhe' }), svg('ellipse', { cx: g.cx + 15, cy: 184, rx: 13, ry: 10, class: 'holo-detalhe' }));
  } else if (ficha.genero === 'Masculino') {
    corpo.append(svg('path', { d: `M${g.cx - 30},176 Q${g.cx - 14},190 ${g.cx},180 Q${g.cx + 14},190 ${g.cx + 30},176`, class: 'holo-detalhe' }));
  }
  corpo.append(svg('path', { d: `M${g.cx},126 V306`, class: 'holo-detalhe' }));
  raiz.append(corpo, svg('rect', { class: 'holo-varredura', x: 0, y: 0, width: 760, height: 14 }));

  const camada = svg('g', { class: 'holo-rotulos' });
  const rotular = (membro, i, n, lado) => {
    const [ax, ay] = pos[membro];
    const itens = porMembro.get(membro) || [];
    const y = ly(membro, i, n);
    const x = lado === 'esq' ? 8 : 752;
    const ancora = lado === 'esq' ? 'start' : 'end';
    const ponta = lado === 'esq' ? x + 128 : x - 128;
    const cheio = itens.length > 0;
    const texto = itens.map((it) => it.nome).join(', ') || '—';
    camada.append(
      svg('path', { d: `M${ponta},${y + 6} L${ponta + (lado === 'esq' ? 14 : -14)},${y + 6} L${ax},${ay}`, class: 'holo-lider' + (cheio ? ' cheio' : '') }),
      svg('circle', { cx: ax, cy: ay, r: cheio ? 5 : 3.5, class: 'holo-ponto' + (cheio ? ' cheio' : '') }),
      svg('text', { x, y, 'text-anchor': ancora, class: 'holo-membro' }, membro),
      svg('text', { x, y: y + 16, 'text-anchor': ancora, class: 'holo-item' + (cheio ? ' cheio' : '') },
        texto.length > 17 ? texto.slice(0, 16) + '…' : texto));
  };
  cfg.esq.forEach((m, i) => rotular(m, i, cfg.esq.length, 'esq'));
  cfg.dir.forEach((m, i) => rotular(m, i, cfg.dir.length, 'dir'));
  raiz.append(camada);
  if (trajes.length) {
    raiz.append(svg('text', { x: 380, y: 628, 'text-anchor': 'middle', class: 'holo-traje' }, 'TRAJE: ' + trajes.map((t) => t.nome).join(', ')));
  }
  return raiz;
}

function listaHolo(modo) {
  const { porMembro, trajes } = itensDoCorpo(modo);
  const linhas = [];
  for (const t of trajes) linhas.push(el('div', { className: 'holo-linha' }, el('span', {}, 'Traje'), el('strong', {}, t.nome)));
  const ordem = modo === 'equipamentos' ? MEMBROS_EXTERNOS : MEMBROS_MODIFICACAO;
  for (const m of ordem) for (const i of porMembro.get(m) || []) linhas.push(el('div', { className: 'holo-linha' }, el('span', {}, m), el('strong', {}, i.nome)));
  return linhas.length ? linhas : [el('p', { className: 'dica' }, modo === 'equipamentos'
    ? 'Nada equipado. Marque a caixa de um Acessório, Traje ou Vestimenta no Inventário.'
    : 'Nenhuma modificação corporal. Crie um item com a função "Modificação Corporal" no Inventário.')];
}

function renderEquipamentos() {
  const corpo = $('#holoCorpo');
  if (!corpo || !ficha) return;
  corpo.replaceChildren(desenharCorpoSvg(holo.modo));
  $('#holoLista').replaceChildren(...listaHolo(holo.modo));
  document.querySelectorAll('[data-equip-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.equipModo === holo.modo)));
  holoLigar();
}

/* ---------- Animação: tremor do holograma e cardiograma ---------- */

/* Intensidade do tremor (px): Sanidade abaixo de 50% e cada múltiplo da base de Humanitas somam. */
function tremorAtual() {
  const s = ficha.barras?.sanidade;
  let t = 0;
  if (s?.max > 0) {
    const pct = (s.atual / s.max) * 100;
    if (pct < 50) t += 1.2 + (50 - Math.max(0, pct)) * 0.18;
  }
  const h = ficha.humanitas;
  if (h?.max > 0) t += Math.floor(h.atual / h.max) * 1.6;
  return t;
}

/* Batimentos por minuto conforme a Vida; 0 = linha reta. */
function bpmAtual() {
  const v = ficha.barras?.vida;
  if (!v || !(v.max > 0) || v.atual <= 0) return 0;
  const pct = Math.min(1, v.atual / v.max);
  return Math.round(55 + (1 - pct) * 130);
}

/* Formato de um batimento (P, QRS, T) para fase 0..1. */
function pulsoEcg(f) {
  const g = (c, l, a) => a * Math.exp(-((f - c) ** 2) / (2 * l * l));
  return g(0.18, 0.025, 0.12) + g(0.36, 0.008, -0.14) + g(0.40, 0.010, 1) + g(0.44, 0.010, -0.28) + g(0.64, 0.045, 0.22);
}

function desenharEcg(dt) {
  const tela = $('#holoEcg');
  if (!tela) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = Math.max(1, Math.round(tela.clientWidth * dpr));
  const A = Math.max(1, Math.round(tela.clientHeight * dpr));
  if (tela.width !== L || tela.height !== A) { tela.width = L; tela.height = A; holo.ecg = []; }
  const bpm = bpmAtual();
  const amostras = Math.round(L / (2 * dpr)); // 2 px por amostra
  const passo = Math.max(1, Math.round(dt * 90)); // ~90 amostras por segundo
  for (let i = 0; i < passo; i++) {
    let v = 0;
    if (bpm > 0) {
      holo.fase = (holo.fase + (bpm / 60) / 90) % 1;
      v = pulsoEcg(holo.fase);
    }
    holo.ecg.push(v);
  }
  if (holo.ecg.length > amostras) holo.ecg.splice(0, holo.ecg.length - amostras);
  const c = tela.getContext('2d');
  c.clearRect(0, 0, L, A);
  const meio = A * 0.62;
  const escala = A * 0.34;
  c.lineWidth = 2 * dpr;
  c.lineJoin = 'round';
  c.strokeStyle = bpm > 0 ? 'rgba(90, 230, 255, .55)' : 'rgba(255, 90, 90, .7)';
  c.shadowColor = c.strokeStyle;
  c.shadowBlur = 8 * dpr;
  c.beginPath();
  const x0 = L - holo.ecg.length * 2 * dpr;
  holo.ecg.forEach((v, i) => { const x = x0 + i * 2 * dpr; const y = meio - v * escala; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
  c.stroke();
  c.shadowBlur = 0;
  c.fillStyle = c.strokeStyle;
  c.font = `${12 * dpr}px system-ui, sans-serif`;
  c.textAlign = 'center'; c.fillText(bpm > 0 ? `${bpm} BPM` : 'SEM SINAIS VITAIS', L / 2, A - 4 * dpr);
}

function quadroHolo(agora) {
  const palco = $('#holoPalco');
  if (!palco || palco.offsetParent === null) { holo.raf = 0; return; }
  const dt = Math.min(0.1, (agora - (holo.ultimo || agora)) / 1000);
  holo.ultimo = agora;
  desenharEcg(dt);
  const t = tremorAtual();
  const mover = holo.filtro?.querySelector('feDisplacementMap');
  if (mover) {
    if (t > 0) {
      if (agora - (holo.ultimoRuido || 0) > 45) {
        holo.ultimoRuido = agora;
        holo.semente = (holo.semente % 997) + 1;
        holo.filtro.querySelector('feTurbulence').setAttribute('seed', holo.semente);
      }
      mover.setAttribute('scale', (t * (0.8 + Math.random() * 0.5)).toFixed(2));
    } else mover.setAttribute('scale', '0');
  }
  holo.raf = requestAnimationFrame(quadroHolo);
}

function holoLigar() {
  if (holo.raf) return;
  holo.ultimo = 0;
  holo.raf = requestAnimationFrame(quadroHolo);
}

document.querySelectorAll('[data-equip-modo]').forEach((b) => b.addEventListener('click', () => {
  holo.modo = b.dataset.equipModo;
  renderEquipamentos();
}));
document.querySelector('[data-aba="equipamentos"]')?.addEventListener('click', () => setTimeout(renderEquipamentos, 0));
window.renderEquipamentos = renderEquipamentos;
