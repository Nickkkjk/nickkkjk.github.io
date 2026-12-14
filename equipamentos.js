/* Aba Equipamentos: corpo holográfico 3D (T-pose) com o que está equipado ou modificado em cada parte do corpo.
   Linhas do holograma tremem com Sanidade baixa e com cada múltiplo da base de Humanitas; o cardiograma de fundo
   acelera conforme a Vida cai e vira uma linha reta quando ela zera. Depende de script.js (ficha, el, $). */

const MEMBROS_EXTERNOS = ['Cabeça', 'Torso', 'Braço Direito', 'Braço Esquerdo', 'Perna Direita', 'Perna Esquerda', 'Cintura', 'Pé Direito', 'Pé Esquerdo', 'Mão Direita', 'Mão Esquerda'];
const MEMBROS_INTERNOS = ['Cérebro', 'Ouvido Direito', 'Ouvido Esquerdo', 'Olho Direito', 'Olho Esquerdo', 'Boca', 'Coração', 'Pulmões', 'Esqueleto', 'Sistema Nervoso'];
const MEMBROS_MODIFICACAO = [...MEMBROS_EXTERNOS, ...MEMBROS_INTERNOS];

const holo = { modo: 'equipamentos', raf: 0, ecg: [], fase: 0, ultimo: 0, yaw: 0, arrastando: false, parouEm: -1e9, modelos: {}, dados: null, tela: null, foco: '', zoom: 1, z: 1, caixas: [] };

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
    let moveu = 0;
    const rotuloEm = (e) => {
      const r = holo.tela.getBoundingClientRect();
      const x = (e.clientX - r.left) * (holo.tela.width / r.width), y = (e.clientY - r.top) * (holo.tela.height / r.height);
      return holo.caixas.find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    };
    holo.tela.addEventListener('pointerdown', (e) => { holo.arrastando = true; moveu = 0; ultimoX = e.clientX; holo.tela.setPointerCapture(e.pointerId); });
    holo.tela.addEventListener('pointermove', (e) => {
      if (!holo.arrastando) { holo.tela.style.cursor = rotuloEm(e) ? 'pointer' : ''; return; }
      moveu += Math.abs(e.clientX - ultimoX);
      holo.yaw += (e.clientX - ultimoX) * 0.01; ultimoX = e.clientX;
    });
    const soltar = (e) => {
      if (!holo.arrastando) return;
      holo.arrastando = false; holo.parouEm = performance.now();
      if (e.type === 'pointerup' && moveu < 5) { // clique: foca (ou volta) a parte do corpo do rótulo
        const b = rotuloEm(e);
        if (b) holo.foco = holo.foco === b.membro ? '' : b.membro;
      }
    };
    holo.tela.addEventListener('pointerup', soltar);
    holo.tela.addEventListener('pointercancel', soltar);
    holo.tela.addEventListener('dblclick', () => { holo.yaw = 0; holo.foco = ''; holo.zoom = 1; });
    holo.tela.addEventListener('wheel', (e) => { e.preventDefault(); holo.zoom = Math.min(3.2, Math.max(1, holo.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
  }
  holo.dados = itensDoCorpo(holo.modo);
  if (holo.foco && !(COLUNAS[holo.modo].esq.includes(holo.foco) || COLUNAS[holo.modo].dir.includes(holo.foco))) holo.foco = '';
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
    if (pct < 50) t += 2.5 + (50 - Math.max(0, pct)) * 0.3;
  }
  const h = ficha.humanitas;
  if (h?.max > 0) t += Math.floor(h.atual / h.max) * 4;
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
