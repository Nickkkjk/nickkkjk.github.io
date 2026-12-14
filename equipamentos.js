/* Aba Equipamentos: corpo holográfico 3D (T-pose) com o que está equipado ou modificado em cada parte do corpo.
   Linhas do holograma tremem com Sanidade baixa e com cada múltiplo da base de Humanitas; o cardiograma de fundo
   acelera conforme a Vida cai e vira uma linha reta quando ela zera. Depende de script.js (ficha, el, $). */

const MEMBROS_EXTERNOS = ['Cabeça', 'Torso', 'Braço Direito', 'Braço Esquerdo', 'Perna Direita', 'Perna Esquerda', 'Cintura', 'Pé Direito', 'Pé Esquerdo', 'Mão Direita', 'Mão Esquerda'];
const MEMBROS_INTERNOS = ['Cérebro', 'Ouvido Direito', 'Ouvido Esquerdo', 'Olho Direito', 'Olho Esquerdo', 'Boca', 'Coração', 'Pulmões', 'Esqueleto', 'Sistema Nervoso'];
const MEMBROS_MODIFICACAO = [...MEMBROS_EXTERNOS, ...MEMBROS_INTERNOS];

const holo = { modo: 'equipamentos', raf: 0, ecg: [], fase: 0, ultimo: 0, yaw: 0, arrastando: false, parouEm: -1e9, modelos: {}, dados: null, tela: null };

/* ---------- Modelo 3D procedural (sem arquivos externos) ----------
   Cada parte é um "tubo": estações ao longo de um eixo, com raios (a, b) na seção elíptica. O holograma é desenhado como
   anéis horizontais e meridianos verticais, projetados em perspectiva. Eixo y = para cima; o personagem olha para +z
   (a parte "direita" dele fica em -x, à esquerda de quem vê). */
const PERFIS = {
  Masculino: { H: 180, S: 19, Cx: 17, Cz: 10.5, bustoZ: 0, W: 15, Wz: 9.5, Hp: 16.5, Hz: 10, grossura: 1, cabeca: 1, perna: 9.5, pescoco: 5.8, cabelo: false },
  Feminino: { H: 168, S: 16, Cx: 14.5, Cz: 9.5, bustoZ: 3, W: 11.5, Wz: 8.5, Hp: 17.5, Hz: 10.5, grossura: 0.86, cabeca: 0.96, perna: 10, pescoco: 4.6, cabelo: true },
  Outro: { H: 174, S: 17.5, Cx: 15.5, Cz: 10, bustoZ: 0.8, W: 13.5, Wz: 9, Hp: 16.8, Hz: 10.2, grossura: 0.94, cabeca: 0.98, perna: 9.8, pescoco: 5.2, cabelo: false },
};
const ANEL = 22; // pontos por anel

function construirModelo(genero) {
  const p = PERFIS[genero] || PERFIS.Outro;
  const { H, S, grossura: gr } = p;
  const ySh = H - 35;
  const tubos = [];
  const tubo = (eixo, est, extra = {}) => tubos.push({ eixo, est, ...extra });
  const cabeca = p.cabeca;
  // cabeça (ovo) e pescoço
  const cy = H - 13;
  const perfilCabeca = [[-13, 0.0], [-11.5, 0.55], [-8, 0.88], [-3, 1], [3, 1], [8, 0.9], [11.5, 0.62], [13, 0.12]];
  tubo('y', perfilCabeca.map(([dy, k]) => ({ p: [0, cy + dy * cabeca, 0], a: 9.2 * k * cabeca, b: 10.8 * k * cabeca })), { subdiv: 1 });
  tubo('y', [{ p: [0, H - 24, 0], a: p.pescoco, b: p.pescoco }, { p: [0, H - 29, 0], a: p.pescoco, b: p.pescoco }, { p: [0, H - 34, 0], a: p.pescoco + 1.5, b: p.pescoco + 1.5 }], { subdiv: 1 });
  if (p.cabelo) {
    tubo('y', [{ p: [0, H - 6, -2], a: 10, b: 11.5 }, { p: [0, H - 16, -5], a: 10.6, b: 13 }, { p: [0, H - 30, -9], a: 7, b: 7 }, { p: [0, H - 46, -10], a: 4.2, b: 4.2 }, { p: [0, H - 54, -10], a: 1.2, b: 1.2 }], { subdiv: 1, cabelo: true });
  }
  // tronco
  const yC = H - 50, yW = H - 75, yH = H - 92;
  tubo('y', [
    { p: [0, ySh + 2, 0], a: S * 0.55, b: 7 },
    { p: [0, ySh - 2, 0], a: S, b: 8.5 },
    { p: [0, ySh - 9, 0], a: p.Cx + 1.5, b: p.Cz },
    { p: [0, yC, p.bustoZ * 0.5], a: p.Cx, b: p.Cz + p.bustoZ },
    { p: [0, yC - 9, 0], a: (p.Cx + p.W) / 2 + 0.5, b: (p.Cz + p.Wz) / 2 },
    { p: [0, yW, 0], a: p.W, b: p.Wz },
    { p: [0, yW - 8, 0], a: (p.W + p.Hp) / 2 + 1, b: (p.Wz + p.Hz) / 2 },
    { p: [0, yH, 0], a: p.Hp, b: p.Hz },
    { p: [0, yH - 8, 0], a: p.Hp - 0.5, b: p.Hz - 0.5 },
  ], { subdiv: 2 });
  // braços (T-pose) e mãos
  for (const lado of [-1, 1]) {
    const x0 = lado * (S - 4);
    const yb = ySh - 3;
    const est = [
      [0, 5.6], [14, 5.2], [28, 4.3], [41, 3.9], [54, 3.2], [58, 3.6], [66, 4.2], [73, 3.4], [78, 1.6],
    ].map(([d, r]) => ({ p: [x0 + lado * d, yb, 0], a: r * gr, b: r * gr * (d > 56 ? 0.45 : 1) }));
    tubo('x', est, { subdiv: 1 });
  }
  // pernas e pés
  for (const lado of [-1, 1]) {
    const x = lado * p.perna;
    const topo = yH - 4;
    const hs = (f) => topo - (topo - 7) * f;
    const est = [[0, 9.2], [0.18, 8.2], [0.45, 5.8], [0.6, 5.2], [0.78, 4.4], [0.92, 3.3], [1, 3.2]]
      .map(([f, r]) => ({ p: [x, hs(f), 0], a: r * gr, b: r * gr * 1.05 }));
    tubo('y', est, { subdiv: 2 });
    tubo('z', [[-5, 3.6, 3.2], [3, 4.3, 3.2], [12, 3.9, 2.2], [19, 2.4, 1.3]].map(([z, a, b]) => ({ p: [x, 4, z], a, b })), { subdiv: 1 });
  }
  // pontos de referência (para os rótulos), no mesmo espaço do modelo
  const A = {
    'Cabeça': [0, H - 1, 0], 'Cérebro': [0, H - 10, 0],
    'Ouvido Direito': [-9.4 * cabeca, cy, 0], 'Ouvido Esquerdo': [9.4 * cabeca, cy, 0],
    'Olho Direito': [-3.8, cy + 1, 10 * cabeca], 'Olho Esquerdo': [3.8, cy + 1, 10 * cabeca], 'Boca': [0, cy - 6, 9.4 * cabeca],
    'Coração': [3.5, yC + 2, 5], 'Pulmões': [-5.5, yC + 4, 2], 'Esqueleto': [0, yC - 8, -2], 'Sistema Nervoso': [0, yC - 18, -5],
    'Torso': [-p.Cx + 5, yC - 2, p.Cz - 1], 'Cintura': [0, yW, p.Wz],
    'Braço Direito': [-(S + 20), ySh - 3, 0], 'Braço Esquerdo': [S + 20, ySh - 3, 0],
    'Mão Direita': [-(S + 70), ySh - 3, 0], 'Mão Esquerda': [S + 70, ySh - 3, 0],
    'Perna Direita': [-p.perna, yH * 0.55, 6], 'Perna Esquerda': [p.perna, yH * 0.55, 6],
    'Pé Direito': [-p.perna, 5, 10], 'Pé Esquerdo': [p.perna, 5, 10],
  };
  // pré-calcula anéis (pontos 3D) com interpolação entre estações
  for (const t of tubos) {
    const aneis = [];
    const n = t.est.length;
    for (let i = 0; i < n - 1; i++) {
      const sub = t.subdiv ?? 1;
      for (let k = 0; k < sub + (i === n - 2 ? 1 : 0); k++) {
        const f = k / sub;
        const e0 = t.est[i], e1 = t.est[i + 1];
        const m = (u, v) => u + (v - u) * f;
        const c = [m(e0.p[0], e1.p[0]), m(e0.p[1], e1.p[1]), m(e0.p[2], e1.p[2])];
        const a = m(e0.a, e1.a), b = m(e0.b, e1.b);
        const pts = [];
        for (let j = 0; j < ANEL; j++) {
          const f2 = (j / ANEL) * Math.PI * 2;
          const ca = Math.cos(f2) * a, sb = Math.sin(f2) * b;
          pts.push(t.eixo === 'y' ? [c[0] + ca, c[1], c[2] + sb] : t.eixo === 'x' ? [c[0], c[1] + ca, c[2] + sb] : [c[0] + ca, c[1] + sb, c[2]]);
        }
        aneis.push(pts);
      }
    }
    t.aneis = aneis;
  }
  return { tubos, A, H };
}

const modeloDe = (genero) => (holo.modelos[genero] ||= construirModelo(genero));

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


/* ---------- Desenho 3D (canvas 2D, projeção em perspectiva) ---------- */

const hash01 = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

function desenharCorpo3d(agora) {
  const tela = holo.tela;
  if (!tela || !holo.dados) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = Math.max(1, Math.round(tela.clientWidth * dpr));
  const A = Math.max(1, Math.round(tela.clientHeight * dpr));
  if (tela.width !== L || tela.height !== A) { tela.width = L; tela.height = A; }
  const c = tela.getContext('2d');
  c.clearRect(0, 0, L, A);
  const esc = L / 760; // unidades do layout de 760x640
  const m = modeloDe(ficha.genero);
  const { porMembro, trajes } = holo.dados;
  const traje = trajes.length > 0;
  const ocioso = !holo.arrastando && agora - holo.parouEm > 2500 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yaw = holo.yaw + (ocioso ? 0.5 * Math.sin(agora / 3200) : 0);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), pit = 0.1, cp = Math.cos(pit), sp = Math.sin(pit);
  const escala = (A * 0.7) / 180;
  const ox = L / 2, oy = A * 0.5;
  const D = 420;
  const tremor = tremorAtual() * esc * dpr;
  const balde = Math.floor(agora / 45);
  const proj = ([x, y, z], jx = 0, jy = 0) => {
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y2 = (y - 90) * cp - z1 * sp, z2 = (y - 90) * sp + z1 * cp;
    const k = D / (D - z2);
    return [ox + x1 * escala * k + jx, oy - y2 * escala * k + jy, z2];
  };
  const cor = traje ? '232,194,122' : '90,230,255';
  c.lineWidth = Math.max(1, 1.1 * dpr);
  c.lineCap = 'round';
  const baldes = [[], [], [], []];
  const guardar = (a, b, z) => {
    const q = Math.min(3, Math.max(0, Math.floor(((z + 40) / 80) * 4)));
    baldes[q].push(a[0], a[1], b[0], b[1]);
  };
  m.tubos.forEach((t, ti) => {
    const pts = t.aneis.map((anel, ri) => {
      const dx = (hash01(balde * 7.1 + ti * 13 + ri) - 0.5) * 2 * tremor * 1.4;
      return anel.map((q, qi) => proj(q, dx + (hash01(balde * 3.3 + ti * 31 + ri * 7 + qi) - 0.5) * tremor * 0.5, (hash01(balde * 5.7 + ti * 17 + ri * 3 + qi) - 0.5) * tremor * 0.5));
    });
    pts.forEach((anel) => { // anéis horizontais
      for (let i = 0; i < anel.length; i++) { const a = anel[i], b = anel[(i + 1) % anel.length]; guardar(a, b, (a[2] + b[2]) / 2); }
    });
    for (let r = 0; r < pts.length - 1; r++) { // meridianos verticais
      for (let i = 0; i < ANEL; i += 2) { const a = pts[r][i], b = pts[r + 1][i]; guardar(a, b, (a[2] + b[2]) / 2); }
    }
  });
  const alfas = [0.14, 0.3, 0.55, 0.9];
  c.shadowColor = `rgba(${cor},.9)`;
  c.shadowBlur = 6 * dpr;
  baldes.forEach((seg, q) => {
    c.strokeStyle = `rgba(${cor},${alfas[q]})`;
    c.beginPath();
    for (let i = 0; i < seg.length; i += 4) { c.moveTo(seg[i], seg[i + 1]); c.lineTo(seg[i + 2], seg[i + 3]); }
    c.stroke();
  });
  c.shadowBlur = 0;
  // varredura
  const yv = ((agora / 4000) % 1) * A;
  const grad = c.createLinearGradient(0, yv - 14 * dpr, 0, yv + 14 * dpr);
  grad.addColorStop(0, 'rgba(150,245,255,0)'); grad.addColorStop(0.5, 'rgba(150,245,255,.16)'); grad.addColorStop(1, 'rgba(150,245,255,0)');
  c.fillStyle = grad;
  c.fillRect(0, yv - 14 * dpr, L, 28 * dpr);
  // rótulos e linhas-guia
  const cfg = COLUNAS[holo.modo];
  const fs = Math.max(10, 14 * esc) * dpr;
  const colunas = [['esq', 10 * esc * dpr, 'left'], ['dir', L - 10 * esc * dpr, 'right']];
  for (const [lado, x, alinhar] of colunas) {
    const lista = cfg[lado];
    lista.forEach((membro, i) => {
      const itens = porMembro.get(membro) || [];
      const cheio = itens.length > 0;
      const y = (cfg.ly?.[membro] ?? 22 + i * (590 / Math.max(1, lista.length - 1))) * (A / 640);
      const [px, py] = proj(m.A[membro]);
      const largura = 128 * esc * dpr;
      const ponta = lado === 'esq' ? x + largura : x - largura;
      c.strokeStyle = cheio ? 'rgba(232,194,122,.85)' : 'rgba(90,230,255,.28)';
      c.lineWidth = Math.max(1, dpr);
      c.beginPath(); c.moveTo(ponta, y + fs * 0.45); c.lineTo(ponta + (lado === 'esq' ? 14 : -14) * esc * dpr, y + fs * 0.45); c.lineTo(px, py); c.stroke();
      c.fillStyle = cheio ? '#e8c27a' : 'rgba(90,230,255,.55)';
      c.beginPath(); c.arc(px, py, (cheio ? 5 : 3.5) * esc * dpr, 0, Math.PI * 2); c.fill();
      if (cheio) { c.strokeStyle = '#fff'; c.lineWidth = dpr; c.stroke(); }
      c.textAlign = alinhar;
      c.textBaseline = 'alphabetic';
      c.font = `600 ${fs * 0.8}px system-ui, sans-serif`;
      c.fillStyle = 'rgba(90,230,255,.8)';
      c.fillText(membro.toUpperCase(), x, y);
      c.font = `600 ${fs * 1.2}px system-ui, sans-serif`;
      c.fillStyle = cheio ? '#fff' : 'rgba(190,235,245,.45)';
      const texto = itens.map((it) => it.nome).join(', ') || '—';
      c.fillText(texto.length > 17 ? texto.slice(0, 16) + '…' : texto, x, y + fs * 1.35);
    });
  }
  if (traje) {
    c.textAlign = 'center'; c.font = `700 ${fs * 1.15}px system-ui, sans-serif`; c.fillStyle = '#e8c27a';
    c.fillText('TRAJE: ' + trajes.map((t) => t.nome).join(', '), L / 2, A - 22 * dpr);
  }
  c.textAlign = 'center'; c.font = `${fs * 0.75}px system-ui, sans-serif`; c.fillStyle = 'rgba(190,235,245,.4)';
  c.fillText('arraste para girar', L / 2, 16 * dpr);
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
  if (!holo.tela) {
    holo.tela = el('canvas', { className: 'holo-3d', ariaLabel: 'Modelo 3D do corpo (arraste para girar)', role: 'img' });
    corpo.replaceChildren(holo.tela);
    let ultimoX = 0;
    holo.tela.addEventListener('pointerdown', (e) => { holo.arrastando = true; ultimoX = e.clientX; holo.tela.setPointerCapture(e.pointerId); });
    holo.tela.addEventListener('pointermove', (e) => { if (!holo.arrastando) return; holo.yaw += (e.clientX - ultimoX) * 0.01; ultimoX = e.clientX; });
    const soltar = () => { if (holo.arrastando) { holo.arrastando = false; holo.parouEm = performance.now(); } };
    holo.tela.addEventListener('pointerup', soltar);
    holo.tela.addEventListener('pointercancel', soltar);
    holo.tela.addEventListener('dblclick', () => { holo.yaw = 0; });
  }
  holo.dados = itensDoCorpo(holo.modo);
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
  desenharCorpo3d(agora);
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
