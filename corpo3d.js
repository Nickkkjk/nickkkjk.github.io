/* Modelo 3D procedural do corpo (sem arquivos externos) e seu desenho holográfico em canvas.
   Cada parte é um "tubo": estações ao longo de um eixo com raios (a, b) na seção elíptica; o holograma é desenhado como
   anéis horizontais e meridianos verticais, em perspectiva. Eixo y = para cima; o personagem olha para +z
   (o lado "direito" dele fica em -x, à esquerda de quem vê). Depende de equipamentos.js (holo, tremorAtual, pulsoEcg). */

const PERFIS = {
  Masculino: { H: 180, S: 19, Cx: 17, Cz: 10.5, busto: 0, peito: 1, W: 15, Wz: 9.5, Hp: 16.5, Hz: 10, grossura: 1, cabeca: 1, perna: 9.5, pescoco: 5.8, cabelo: 'curto', gluteo: 1 },
  Feminino: { H: 168, S: 16, Cx: 14.5, Cz: 9.5, busto: 1, peito: 0, W: 11.5, Wz: 8.5, Hp: 17.5, Hz: 10.5, grossura: 0.86, cabeca: 0.96, perna: 10, pescoco: 4.6, cabelo: 'longo', gluteo: 1.15 },
  Outro: { H: 174, S: 17.5, Cx: 15.5, Cz: 10, busto: 0.35, peito: 0.35, W: 13.5, Wz: 9, Hp: 16.8, Hz: 10.2, grossura: 0.94, cabeca: 0.98, perna: 9.8, pescoco: 5.2, cabelo: '', gluteo: 1.05 },
};
const ANEL = 20; // pontos por anel

const COR_ORGAO = {
  'Cérebro': '205,150,255', 'Olho Direito': '120,205,255', 'Olho Esquerdo': '120,205,255', 'Ouvido Direito': '255,185,140', 'Ouvido Esquerdo': '255,185,140',
  'Boca': '255,125,150', 'Coração': '255,70,85', 'Pulmões': '110,185,255', 'Esqueleto': '236,242,246', 'Sistema Nervoso': '255,236,90',
};
const COR_OURO = '232,194,122';
const hash01 = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

function construirModelo(genero) {
  const p = PERFIS[genero] || PERFIS.Outro;
  const { H, S, grossura: gr } = p;
  const cab = p.cabeca;
  const cy = H - 13;
  const ySh = H - 35, yC = H - 50, yW = H - 75, yH = H - 92;
  const yb = ySh - 3; // altura dos braços
  const pele = [];
  const orgaos = {};
  const org = (nome) => (orgaos[nome] ||= { tubos: [], linhas: [], juntas: [] });

  const tubo = (lista, eixo, est, extra = {}) => (Array.isArray(lista) ? lista : lista.tubos).push({ eixo, est, ...extra });
  /* elipsoide como tubo vertical (n faixas) */
  const elipsoide = (lista, [cx, cyy, cz], rx, ry, rz, n = 7, extra = {}) => {
    const est = [];
    for (let i = 0; i <= n; i++) {
      const t = -1 + (2 * i) / n;
      const r = Math.sqrt(Math.max(0.02, 1 - t * t));
      est.push({ p: [cx, cyy + t * ry, cz], a: rx * r, b: rz * r });
    }
    tubo(lista, 'y', est, { subdiv: 1, mer: 6, ...extra });
  };
  const linha = (alvo, pts, extra = {}) => alvo.linhas.push({ pts, ...extra });
  const juntas = (alvo, ...pts) => alvo.juntas.push(...pts);

  /* ===== PELE ===== */
  // cabeça: [dy, kx, kz, dz]
  const prof = [[-13, 0.1, 0.12, 2.2], [-11.8, 0.36, 0.42, 1.6], [-10, 0.55, 0.62, 1], [-8, 0.74, 0.8, 0.5], [-5, 0.92, 0.95, 0], [-1, 1, 1, 0], [4, 1, 1, -0.3], [8, 0.94, 0.95, -0.5], [11, 0.75, 0.8, -0.5], [12.6, 0.42, 0.45, -0.3], [13.2, 0.08, 0.08, 0]];
  tubo(pele, 'y', prof.map(([dy, kx, kz, dz]) => ({ p: [0, cy + dy * cab, dz * cab], a: 9 * kx * cab, b: 10.6 * kz * cab })), { subdiv: 1 });
  tubo(pele, 'z', [[8.6, cy + 1, 0.9, 1.6], [10.4, cy - 1, 1.1, 2.3], [12.2, cy - 3, 1.5, 1.1], [12.7, cy - 3.2, 0.5, 0.4]].map(([z, y, a, b]) => ({ p: [0, y, z], a: a * cab, b: b * cab })), { subdiv: 1, mer: 6 }); // nariz
  tubo(pele, 'x', [-6.2, -3, 0, 3, 6.2].map((x, i) => ({ p: [x * cab, cy + 3.6 - (i === 2 ? 0 : 0.2), 9 * cab], a: 0.7, b: i === 2 ? 1.5 : 1.1 })), { subdiv: 1, mer: 4 }); // sobrancelhas
  tubo(pele, 'x', [-3.4, -1.5, 0, 1.5, 3.4].map((x, i) => ({ p: [x * cab, cy - 6.2, (9.2 - Math.abs(x) * 0.25) * cab], a: i === 2 ? 1.1 : 0.8, b: 1.3 })), { subdiv: 1, mer: 4 }); // lábios
  for (const l of [-1, 1]) {
    elipsoide(pele, [l * 3.8 * cab, cy + 1.2, 8.4 * cab], 1.6, 1.2, 1.1, 4, { mer: 4 }); // olhos
    tubo(pele, 'x', [9.0, 9.9, 10.8].map((d, i) => ({ p: [l * d * cab, cy - 0.8, -0.5], a: [2.8, 3.3, 1.4][i], b: [1.5, 2.2, 0.8][i] })), { subdiv: 1, mer: 4 }); // orelhas
  }
  if (p.cabelo === 'curto') {
    tubo(pele, 'y', [[3, 0.98], [6, 1.0], [9, 0.96], [11.4, 0.78], [12.8, 0.45], [13.6, 0.08]].map(([dy, k]) => ({ p: [0, cy + dy * cab, -0.9], a: 9.6 * k * cab, b: 11.3 * k * cab })), { subdiv: 1, mer: 8 });
  } else if (p.cabelo === 'longo') {
    tubo(pele, 'y', [[-2, 0.9, -1.5], [3, 1.03, -1.2], [7, 1.04, -0.8], [10.5, 0.85, -0.6], [12.6, 0.46, -0.5], [13.6, 0.08, 0]].map(([dy, k, dz]) => ({ p: [0, cy + dy * cab, dz], a: 9.7 * k * cab, b: 11.4 * k * cab })), { subdiv: 1, mer: 8 });
    tubo(pele, 'y', [{ p: [0, cy - 2, -9.2], a: 9.5, b: 3.2 }, { p: [0, cy - 12, -10.4], a: 9, b: 3.6 }, { p: [0, cy - 24, -10], a: 7.4, b: 3.4 }, { p: [0, cy - 36, -9.3], a: 5.2, b: 2.8 }, { p: [0, cy - 42, -9], a: 1.6, b: 1.2 }], { subdiv: 2, mer: 8 });
  }
  tubo(pele, 'y', [[H - 23, p.pescoco], [H - 28, p.pescoco - 0.3], [H - 32, p.pescoco + 0.4], [H - 35.5, p.pescoco + 2.4]].map(([y, r]) => ({ p: [0, y, -0.8], a: r, b: r * 1.02 })), { subdiv: 2 });
  // tronco
  const bz = p.busto * 1.4;
  tubo(pele, 'y', [
    { p: [0, ySh + 3, 0], a: S * 0.4, b: 6.5 },
    { p: [0, ySh, 0], a: S * 0.85, b: 8 },
    { p: [0, ySh - 3, 0], a: S, b: 8.6 },
    { p: [0, ySh - 8, 0], a: p.Cx + 1.5, b: p.Cz - 0.3 },
    { p: [0, yC + 4, bz * 0.25], a: p.Cx + 0.3, b: p.Cz + bz * 0.5 },
    { p: [0, yC, bz * 0.3], a: p.Cx, b: p.Cz + bz * 0.5 },
    { p: [0, yC - 8, 0], a: p.Cx - 0.7, b: p.Cz + 0.1 },
    { p: [0, yW + 8, 0.2], a: p.W + 1.2, b: p.Wz + 0.8 },
    { p: [0, yW, 0.2], a: p.W, b: p.Wz },
    { p: [0, yW - 8, -0.2], a: (p.W + p.Hp) / 2 + 0.5, b: p.Wz + 0.6 },
    { p: [0, yH + 3, -0.6], a: p.Hp, b: p.Hz + 0.2 },
    { p: [0, yH - 4, -1.2], a: p.Hp - 0.3, b: p.Hz + 0.5 },
    { p: [0, yH - 10, -0.6], a: p.Hp - 1.5, b: p.Hz - 0.5 },
  ], { subdiv: 3 });
  for (const l of [-1, 1]) {
    if (p.busto > 0.1) elipsoide(pele, [l * (4.8 + p.Cx * 0.12), yC - 1.5, p.Cz - 0.6], 4.7 * p.busto + 1.4, 4.4 * p.busto + 1.2, 4.4 * p.busto + 1.4, 6, { mer: 8 });
    if (p.peito > 0.1) elipsoide(pele, [l * 6, yC + 3, p.Cz - 1.6], 6.2 * p.peito + 1, 4.4 * p.peito + 1, 2.4 * p.peito + 0.6, 5, { mer: 6 });
    elipsoide(pele, [l * 5.4, yH - 3.5, -(p.Hz - 1.2)], 6.3 * p.gluteo, 6.8 * p.gluteo, 5.4 * p.gluteo, 6, { mer: 8 }); // glúteos
    tubo(pele, 'x', [[2, 5.6, 3.6], [(S - 3) / 2, 5.0, 4.4], [S - 4, 3.2, 1.6]].map(([x, z, y]) => ({ p: [l * x, ySh - 1.2 + (x > 10 ? 0.3 : 0), z], a: 0.8, b: 0.8 })), { subdiv: 2, mer: 4 }); // clavículas
  }
  // braços (T-pose)
  const BRACO = [[0, 5.4, 5.4], [3, 6.2, 6.2], [9, 5.6, 5.8], [16, 4.7, 5.2], [23, 4.4, 4.8], [28, 3.7, 3.9], [31, 3.8, 4], [38, 4.1, 4.3], [47, 3.2, 3.4], [54, 2.6, 2.8], [57, 2.2, 3.8], [62, 1.9, 4.4], [67, 1.7, 4.2]];
  const FINGERS = [[-3.3, 8.2], [-1.2, 9.4], [1, 8.6], [3, 6.8]];
  for (const l of [-1, 1]) {
    const x0 = l * (S - 4);
    tubo(pele, 'x', BRACO.map(([d, a, b]) => ({ p: [x0 + l * d, yb, 0], a: a * gr, b: b * gr })), { subdiv: 2 });
    FINGERS.forEach(([zf, len]) => {
      tubo(pele, 'x', [[0, 1.25], [0.35, 1.1], [0.7, 0.95], [1, 0.5]].map(([f, r]) => ({ p: [x0 + l * (67 + f * len), yb, zf], a: r, b: r })), { subdiv: 1, mer: 4 });
    });
    tubo(pele, 'x', [[58, 4.2, 1.7], [64, 7.2, 1.45], [69, 9.4, 1.1], [72, 10.4, 0.6]].map(([d, z, r]) => ({ p: [x0 + l * d, yb - 0.4, z], a: r, b: r })), { subdiv: 2, mer: 4 }); // polegar
  }
  // pernas e pés
  const topoPerna = yH - 6, baixoPerna = 8;
  const yPerna = (f) => topoPerna - (topoPerna - baixoPerna) * f;
  const PERNA = [[0, 9.4, 9.4, 0], [0.08, 9.1, 9.4, 0], [0.2, 8.2, 8.4, 0.2], [0.35, 6.4, 6.8, 0.4], [0.45, 5.3, 5.6, 0.6], [0.5, 4.9, 5.2, 0.8], [0.57, 5.2, 5.6, -0.5], [0.66, 5.2, 5.6, -0.9], [0.78, 4.2, 4.4, -0.4], [0.9, 3.3, 3.4, 0], [0.97, 3, 3.1, 0], [1, 3.2, 3.4, 0.2]];
  for (const l of [-1, 1]) {
    const x = l * p.perna;
    tubo(pele, 'y', PERNA.map(([f, a, b, dz]) => ({ p: [x, yPerna(f), dz], a: a * gr, b: b * gr })), { subdiv: 2 });
    elipsoide(pele, [x, yPerna(0.5), 4.4 * gr], 2.8 * gr, 3.2 * gr, 1.6, 4, { mer: 5 }); // joelho
    tubo(pele, 'z', [[-5.5, 3, 3.2], [-3, 3.6, 3.6], [2, 4, 3.3], [8, 4.1, 2.4], [13, 4.2, 1.8], [17, 3.9, 1.5]].map(([z, a, b]) => ({ p: [x, 3.8 + (z > 8 ? -0.4 : 0), z], a, b })), { subdiv: 2 });
    [[-2.8, 5.2], [-0.8, 3.8], [0.7, 3.2], [2, 2.8], [3.1, 2.4]].forEach(([o, len]) => {
      tubo(pele, 'z', [[0, 1.4], [0.5, 1.25], [1, 0.7]].map(([f, r]) => ({ p: [x + l * o, 2.6, 17 + f * len], a: r, b: r })), { subdiv: 1, mer: 4 });
    });
  }

  /* ===== ÓRGÃOS ===== */
  // Cérebro
  const ce = org('Cérebro');
  for (const l of [-1, 1]) {
    elipsoide(ce, [l * 3.4 * cab, cy + 1.8, -0.8], 4.6 * cab, 5.8 * cab, 7.8 * cab, 8, { mer: 8 });
    for (let k = 0; k < 6; k++) { // giros (sulcos)
      const t = -0.7 + k * 0.28, r = Math.sqrt(1 - t * t);
      const pts = [];
      for (let i = 0; i <= 28; i++) { const f = (i / 28) * Math.PI * 2; const w = 1 + 0.09 * Math.sin(7 * f + k * 1.3); pts.push([l * 3.4 * cab + Math.cos(f) * 4.6 * cab * r * w * 1.02, cy + 1.8 + t * 5.8 * cab, -0.8 + Math.sin(f) * 7.8 * cab * r * w * 1.02]); }
      linha(ce, pts, { larg: 0.7 });
    }
  }
  elipsoide(ce, [0, cy - 4.2, -5.6 * cab], 4.2, 2.4, 3.4, 5, { mer: 8 }); // cerebelo
  tubo(ce.tubos, 'y', [{ p: [0, cy - 3, -2.8], a: 1.9, b: 1.9 }, { p: [0, cy - 8, -3.4], a: 1.7, b: 1.7 }, { p: [0, H - 31, -3.6], a: 1.5, b: 1.5 }], { subdiv: 2, mer: 6 });
  // Olhos
  for (const [nome, l] of [['Olho Direito', -1], ['Olho Esquerdo', 1]]) {
    const o = org(nome);
    const ex = l * 3.8 * cab, ez = 7.6 * cab;
    elipsoide(o, [ex, cy + 1.2, ez], 2, 2, 2, 7, { mer: 8 });
    tubo(o.tubos, 'z', [{ p: [ex, cy + 1.2, ez + 1.75], a: 1, b: 1 }, { p: [ex, cy + 1.2, ez + 2.05], a: 0.75, b: 0.75 }], { subdiv: 1, mer: 6 });
    elipsoide(o, [ex, cy + 1.2, ez + 0.4], 1.1, 1.1, 1.1, 4, { mer: 6 });
    linha(o, [[ex, cy + 1.2, ez - 2], [ex * 0.8, cy + 0.9, ez - 5], [ex * 0.3, cy + 0.2, -0.5], [0, cy - 0.8, -3.5]], { larg: 1.2 });
    linha(o, [[ex + l * 1.4, cy + 1.2, ez - 1.4], [ex + l * 1.6, cy + 1.6, ez - 6.2]], { larg: 0.9 });
    linha(o, [[ex - l * 1.4, cy + 1.2, ez - 1.4], [ex - l * 1.5, cy + 0.8, ez - 6.2]], { larg: 0.9 });
  }
  // Ouvidos
  for (const [nome, l] of [['Ouvido Direito', -1], ['Ouvido Esquerdo', 1]]) {
    const o = org(nome);
    const ex = l * 6.4 * cab, ey = cy - 1.6;
    const espiral = [];
    for (let i = 0; i <= 40; i++) { const f = (i / 40) * Math.PI * 5; const r = 2 - (i / 40) * 1.5; espiral.push([ex + l * (i / 40) * 1.1, ey + Math.cos(f) * r, 0.3 + Math.sin(f) * r]); }
    linha(o, espiral, { larg: 1.2 });
    for (let k = 0; k < 3; k++) { // canais semicirculares
      const c = [];
      for (let i = 0; i <= 18; i++) { const f = (i / 18) * Math.PI * 2; const u = Math.cos(f) * 1.7, v = Math.sin(f) * 1.7; c.push(k === 0 ? [ex, ey + 2.4 + u, v] : k === 1 ? [ex + u, ey + 2.4 + v * 0.3, 1.2 + v] : [ex + u * 0.8, ey + 2.2 + v, -1.3 + u * 0.4]); }
      linha(o, c, { larg: 0.8 });
    }
    linha(o, [[l * 9.4 * cab, ey + 0.4, 1], [l * 8.2 * cab, ey - 0.1, 0.6], [ex + l * 1.4, ey - 0.4, 0.3]], { larg: 1.4 }); // canal auditivo
    tubo(o.tubos, 'x', [{ p: [l * 7.8 * cab, ey - 0.1, 0.6], a: 1.25, b: 1.25 }, { p: [l * 7.95 * cab, ey - 0.1, 0.6], a: 1.2, b: 1.2 }], { subdiv: 1, mer: 6 }); // tímpano
    linha(o, [[ex, ey, 0.3], [l * 4.2, cy - 4, -3.4], [0, cy - 5, -3.8]], { larg: 1 }); // nervo
  }
  // Boca
  const bo = org('Boca');
  const arco = (x) => 8.7 - (x / 6) ** 2 * 3.3;
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.85;
    linha(bo, [[x, cy - 5, arco(x)], [x, cy - 6.5, arco(x)]], { larg: 1.6 });
    linha(bo, [[x, cy - 7, arco(x)], [x, cy - 8.4, arco(x)]], { larg: 1.6 });
  }
  const gengiva = (y) => { const pts = []; for (let i = -6; i <= 6; i++) pts.push([i * 0.75, y, arco(i * 0.75) - 0.5]); return pts; };
  linha(bo, gengiva(cy - 4.8), { larg: 1 }); linha(bo, gengiva(cy - 8.6), { larg: 1 });
  tubo(bo.tubos, 'z', [[0.5, 2.4, 1.0, -7.6], [3.5, 3, 1.3, -7.2], [6.5, 2.7, 1.1, -7.4], [8, 2, 0.7, -7.6]].map(([z, a, b, dy]) => ({ p: [0, cy + dy + 0.3, z], a, b })), { subdiv: 2, mer: 6 }); // língua
  linha(bo, [[0, cy - 7.6, 0.5], [0, cy - 12, -1.5], [0, H - 28, -1.2]], { larg: 1.4 }); // garganta
  // Pulmões e vias aéreas
  const pu = org('Pulmões');
  const lobo = (c, rx, ry, rz, l) => elipsoide(pu, c, rx, ry, rz, 6, { mer: 8, anim: { tipo: 'respira', c: [l * 6, yC, 1.5] } });
  lobo([-6.4, yC + 5.2, 1.4], 4.6, 5.2, 6.2, -1); lobo([-6.9, yC - 0.6, 2.2], 5.2, 3.8, 6.4, -1); lobo([-6.2, yC - 5.4, -0.4], 5.2, 4.8, 6.4, -1);
  lobo([6.4, yC + 5.2, 1.4], 4.4, 5.2, 6.2, 1); lobo([6.6, yC - 2.4, 0.8], 5, 6.2, 6.6, 1);
  tubo(pu.tubos, 'y', [{ p: [0, H - 29, -0.6], a: 1.5, b: 1.5 }, { p: [0, yC + 14, 0], a: 1.5, b: 1.5 }, { p: [0, yC + 8, 0.6], a: 1.5, b: 1.5 }], { subdiv: 4, mer: 6 });
  const ramo = (p0, dir, len, prof2, l) => {
    const p1 = [p0[0] + dir[0] * len, p0[1] + dir[1] * len, p0[2] + dir[2] * len];
    linha(pu, [p0, p1], { larg: Math.max(0.6, prof2 * 0.5), anim: { tipo: 'respira', c: [l * 6, yC, 1.5] } });
    if (prof2 <= 0) return;
    const n = Math.hypot(...dir);
    for (const s of [-1, 1]) {
      const d2 = [dir[0] * 0.7 + s * 0.55 * n * 0.9, dir[1] * 0.75 - 0.25 * n * (prof2 % 2 ? 1 : -0.4), dir[2] * 0.7 + s * 0.35 * n];
      ramo(p1, d2, len * 0.72, prof2 - 1, l);
    }
  };
  for (const l of [-1, 1]) ramo([0, yC + 8, 0.6], [l * 0.6, -0.55, 0.12], 6.5, 3, l);
  // Coração (pulsa com o cardiograma)
  const co = org('Coração');
  const hc = [3.2, yC + 0.5, 4.6];
  const lat = { tipo: 'latido', c: hc };
  elipsoide(co, [hc[0] + 0.8, hc[1] - 1.2, hc[2] + 0.4], 3.6, 4.7, 3.4, 8, { mer: 8, anim: lat });
  elipsoide(co, [hc[0] - 1.7, hc[1] + 2.4, hc[2] - 0.4], 2.4, 2.1, 2.3, 5, { mer: 6, anim: lat });
  elipsoide(co, [hc[0] + 3, hc[1] + 2.2, hc[2] - 0.2], 2.1, 1.9, 2, 5, { mer: 6, anim: lat });
  linha(co, [[hc[0] - 0.6, hc[1] + 3.8, hc[2] + 0.6], [hc[0] - 0.8, yC + 8.8, 3.6], [-1.5, yC + 10.4, 2.4], [-3.2, yC + 8.4, 0.4], [-2.6, yC + 3, -2.4], [-1.6, yW + 4, -3.4]], { larg: 1.9, anim: lat }); // aorta
  linha(co, [[hc[0] - 3, hc[1] + 3, hc[2]], [-4.6, yC + 8, 2.6], [-4.4, yC + 14, 2]], { larg: 1.4, anim: lat }); // veia cava
  linha(co, [[hc[0], hc[1] - 5.2, hc[2] + 0.4], [hc[0] + 1.4, hc[1] - 0.2, hc[2] + 3.4], [hc[0] + 0.6, hc[1] + 3, hc[2] + 1.8]], { larg: 0.8, anim: lat }); // artéria coronária
  // Esqueleto
  const es = org('Esqueleto');
  tubo(es.tubos, 'y', prof.map(([dy, kx, kz, dz]) => ({ p: [0, cy + dy * cab * 0.97, dz * cab * 0.9 - 0.3], a: 8.1 * kx * cab, b: 9.7 * kz * cab })), { subdiv: 1, mer: 10 }); // crânio
  for (const l of [-1, 1]) tubo(es.tubos, 'z', [{ p: [l * 3.9 * cab, cy + 1.2, 6.8 * cab], a: 1.9, b: 1.7 }, { p: [l * 3.9 * cab, cy + 1.2, 8.6 * cab], a: 1.6, b: 1.4 }], { subdiv: 1, mer: 6 }); // órbitas
  tubo(es.tubos, 'y', [{ p: [0, cy - 13, 1.8], a: 1.4, b: 1.2 }, { p: [0, cy - 10, 0.4], a: 6.2, b: 7.2 }, { p: [0, cy - 6, -1.4], a: 7.2, b: 8.2 }], { subdiv: 1, mer: 8 }); // mandíbula
  const yTopoColuna = H - 31, yBaseColuna = yH + 3;
  const zEspinha = (t) => -3.4 + 1.6 * Math.cos(t * Math.PI * 3 + 0.4) * (0.6 + 0.4 * t);
  const NV = 24;
  const colunaPts = [];
  for (let i = 0; i < NV; i++) {
    const t = i / (NV - 1);
    const y = yTopoColuna - t * (yTopoColuna - yBaseColuna);
    const z = zEspinha(t);
    const a = 1.5 + t * 1.6, b = 1.2 + t * 1.2;
    tubo(es.tubos, 'y', [{ p: [0, y + 0.75, z], a, b }, { p: [0, y - 0.75, z], a, b }], { subdiv: 1, mer: 6 });
    linha(es, [[0, y, z - b], [0, y - 0.9, z - b - 2.4 - t * 0.6]], { larg: 1 });
    if (i % 2 === 0 || i < 7) linha(es, [[-a - 1.8 - t, y, z - 0.8], [-a, y, z], [a, y, z], [a + 1.8 + t, y, z - 0.8]], { larg: 0.8 });
    colunaPts.push([0, y, z]);
  }
  tubo(es.tubos, 'y', [{ p: [0, yH + 3, -4.2], a: 5, b: 2.2 }, { p: [0, yH - 4, -5.2], a: 4, b: 1.8 }, { p: [0, yH - 10, -6.4], a: 2.4, b: 1.2 }, { p: [0, yH - 15, -6.8], a: 0.8, b: 0.6 }], { subdiv: 2, mer: 6 }); // sacro e cóccix
  for (let k = 0; k < 10; k++) { // costelas
    const yk = H - 38 - k * 3.3;
    const rx = (p.Cx - 1.2) * (0.5 + 0.5 * Math.sin((Math.PI * (k + 1.6)) / 11.6));
    const z0 = zEspinha((yTopoColuna - yk) / (yTopoColuna - yBaseColuna)) , z1 = p.Cz - 2.4;
    for (const l of [-1, 1]) {
      const pts = [];
      const fim = k < 7 ? Math.PI : Math.PI * 0.82;
      for (let i = 0; i <= 18; i++) { const f = (i / 18) * fim; pts.push([l * (1.6 + (rx - 1.6) * Math.sin(f)), yk - 3.2 * (f / Math.PI) - (k * 0.12), z0 + (z1 - z0) * (1 - Math.cos(f)) / 2]); }
      linha(es, pts, { larg: 1.5 });
    }
  }
  linha(es, [[0, H - 37, p.Cz - 2.2], [0, H - 62, p.Cz - 3]], { larg: 2.2 }); // esterno
  for (const l of [-1, 1]) {
    const x0 = l * (S - 4);
    linha(es, [[l * 1.4, ySh - 1, p.Cz - 3.4], [l * (S - 5), ySh - 1.4, 2.2], [x0, yb + 1, 0]], { larg: 1.6 }); // clavícula
    linha(es, [[l * (S - 7), ySh - 3, -4.2], [l * (S - 12), ySh - 15, -5], [l * (S - 3), ySh - 7, -4], [l * (S - 7), ySh - 3, -4.2]], { larg: 1.1 }); // escápula
    // braço
    linha(es, [[x0, yb, 0], [x0 + l * 28, yb, 0]], { larg: 2.2 });
    linha(es, [[x0 + l * 28, yb, 0.7], [x0 + l * 54, yb, 1.1]], { larg: 1.6 });
    linha(es, [[x0 + l * 28, yb, -0.8], [x0 + l * 54, yb, -1.1]], { larg: 1.4 });
    FINGERS.forEach(([zf, len]) => {
      linha(es, [[x0 + l * 55, yb, zf * 0.7], [x0 + l * 67, yb, zf]], { larg: 1.1 });
      linha(es, [[x0 + l * 67, yb, zf], [x0 + l * (67 + len * 0.45), yb, zf], [x0 + l * (67 + len * 0.78), yb, zf], [x0 + l * (67 + len * 0.98), yb, zf]], { larg: 1 });
    });
    linha(es, [[x0 + l * 55, yb, 1.6], [x0 + l * 61, yb, 4.2], [x0 + l * 67, yb, 7.2], [x0 + l * 71, yb, 9.6]], { larg: 1 });
    juntas(es, [x0, yb, 0], [x0 + l * 28, yb, 0], [x0 + l * 54, yb, 0]);
    // pelve e perna
    const xl = l * p.perna;
    const yJ = yPerna(0.5), yT = yPerna(1) + 1;
    linha(es, [[l * 3, yH + 3, -3.8], [l * (p.Hp - 1), yH + 4.5, -1], [l * (p.Hp + 0.4), yH - 1.5, 2], [l * (p.Hp - 3.5), yH - 8.5, 3], [l * 3.6, yH - 6.5, 4.6], [l * 1.2, yH - 4, 4.8]], { larg: 1.6 });
    linha(es, [[xl, yH - 6, 0.4], [xl, yJ, 0.8]], { larg: 2.4 }); // fêmur
    linha(es, [[xl, yJ - 1, 0.6], [xl, yT, 0.2]], { larg: 2 }); // tíbia
    linha(es, [[xl + l * 2, yJ - 1.5, -0.7], [xl + l * 1.8, yT + 0.5, -0.8]], { larg: 1.2 }); // fíbula
    elipsoide(es, [xl, yJ, 4.2], 1.5, 1.7, 0.8, 3, { mer: 4 }); // patela
    linha(es, [[xl, 6.5, -0.5], [xl, 3, -4.4]], { larg: 1.6 }); // calcâneo
    [-2.8, -0.8, 0.7, 2, 3.1].forEach((o, i) => {
      const lens = [5.2, 3.8, 3.2, 2.8, 2.4][i];
      linha(es, [[xl, 6, 0.8], [xl + l * o, 3.2, 16]], { larg: 1 });
      linha(es, [[xl + l * o, 2.8, 16.5], [xl + l * o, 2.6, 17 + lens * 0.55], [xl + l * o, 2.6, 17 + lens * 0.97]], { larg: 0.9 });
    });
    juntas(es, [xl, yH - 6, 0.4], [xl, yJ, 0.8], [xl, yT, 0.2]);
  }
  juntas(es, ...colunaPts.filter((_, i) => i % 6 === 0));
  // Sistema nervoso
  const sn = org('Sistema Nervoso');
  linha(sn, [[0, cy - 8, -3.4], ...colunaPts.map(([x, y, z]) => [x, y, z + 0.1]), [0, yW - 3, zEspinha(0.8) + 0.1]], { larg: 2 }); // medula
  for (let k = 0; k < 10; k++) { // nervos intercostais
    const yk = H - 38 - k * 3.3;
    const z0 = zEspinha((yTopoColuna - yk) / (yTopoColuna - yBaseColuna));
    const rx = (p.Cx - 0.6) * (0.5 + 0.5 * Math.sin((Math.PI * (k + 1.6)) / 11.6));
    for (const l of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const f = (i / 10) * 2.1; pts.push([l * (1.6 + (rx - 1.6) * Math.sin(f)), yk - 0.2 - 1.8 * (f / Math.PI), z0 + (p.Cz - 2.4 - z0) * (1 - Math.cos(f)) / 2]); }
      linha(sn, pts, { larg: 0.7 });
    }
  }
  const nervoMembro = (pts, larg = 1.1) => linha(sn, pts, { larg });
  for (const l of [-1, 1]) {
    const x0 = l * (S - 4);
    nervoMembro([[0, ySh - 4, -3.6], [l * 5, ySh - 2, -2.4], [x0, yb, -1.2], [x0 + l * 28, yb + 0.6, -1.6], [x0 + l * 54, yb, -1]], 1.5);
    nervoMembro([[l * 3, ySh - 6, -3], [l * 9, ySh - 5, 0.8], [x0 + l * 24, yb - 0.5, 2], [x0 + l * 54, yb, 1.2]], 1);
    FINGERS.forEach(([zf, len]) => nervoMembro([[x0 + l * 54, yb, 0.4], [x0 + l * 66, yb + 0.3, zf], [x0 + l * (67 + len * 0.95), yb + 0.2, zf]], 0.8));
    nervoMembro([[x0 + l * 54, yb, 1], [x0 + l * 62, yb, 4.6], [x0 + l * 71, yb, 9.4]], 0.8);
    const xl = l * p.perna;
    nervoMembro([[0, yH + 2, -4.8], [l * 3, yH - 3, -5], [xl, yH - 9, -3.4], [xl, yPerna(0.5), -2.4], [xl, yPerna(0.95), -1.8], [xl, 6, 0]], 1.6);
    [-2.8, -0.8, 0.7, 2, 3.1].forEach((o, i) => nervoMembro([[xl, 6, 0.5], [xl + l * o, 3, 15], [xl + l * o, 2.8, 17 + [5.2, 3.8, 3.2, 2.8, 2.4][i] * 0.9]], 0.7));
    linha(sn, [[l * 1.6, cy - 4, -3.2], [l * 4, cy - 1.5, 1.5]], { larg: 0.8 }); // nervos cranianos (rosto)
    juntas(sn, [l * 5, ySh - 2, -2.4], [xl, yH - 9, -3.4]);
  }
  linha(sn, [[0, cy - 6, -3.2], [0, cy + 0.6, 4.4], [0, cy - 6.4, 8.2]], { larg: 0.7 });
  juntas(sn, ...colunaPts.filter((_, i) => i % 3 === 0).map(([x, y, z]) => [x + 0.3, y, z + 0.2]));

  // pré-calcula os anéis (pontos 3D) com interpolação entre estações
  const preparar = (t) => {
    const aneis = [];
    const n = t.est.length;
    for (let i = 0; i < n - 1; i++) {
      const sub = t.subdiv ?? 1;
      for (let k = 0; k < sub + (i === n - 2 ? 1 : 0); k++) {
        const f = k / sub;
        const e0 = t.est[i], e1 = t.est[i + 1];
        const mix = (u, v) => u + (v - u) * f;
        const c = [mix(e0.p[0], e1.p[0]), mix(e0.p[1], e1.p[1]), mix(e0.p[2], e1.p[2])];
        const a = mix(e0.a, e1.a), b = mix(e0.b, e1.b);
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
  };
  pele.forEach(preparar);
  Object.values(orgaos).forEach((o) => o.tubos.forEach(preparar));

  const A = {
    'Cabeça': [0, H - 0.5, 0], 'Cérebro': [0, cy + 4, -0.8],
    'Ouvido Direito': [-6.4 * cab, cy - 1.6, 0.3], 'Ouvido Esquerdo': [6.4 * cab, cy - 1.6, 0.3],
    'Olho Direito': [-3.8 * cab, cy + 1.2, 9.4 * cab], 'Olho Esquerdo': [3.8 * cab, cy + 1.2, 9.4 * cab], 'Boca': [0, cy - 6.2, 8.6 * cab],
    'Coração': [hc[0] + 0.8, hc[1] - 1.2, hc[2] + 2.8], 'Pulmões': [-9, yC + 2, 4], 'Esqueleto': [-4, yC - 8, p.Cz - 2.6], 'Sistema Nervoso': [0, yC - 18, zEspinha(0.45) - 1.4],
    'Torso': [-p.Cx + 4, yC - 4, p.Cz - 0.6], 'Cintura': [0, yW, p.Wz],
    'Braço Direito': [-(S + 20), yb, 0], 'Braço Esquerdo': [S + 20, yb, 0],
    'Mão Direita': [-(S + 66), yb, 0], 'Mão Esquerda': [S + 66, yb, 0],
    'Perna Direita': [-p.perna, yPerna(0.3), 6], 'Perna Esquerda': [p.perna, yPerna(0.3), 6],
    'Pé Direito': [-p.perna, 3.8, 10], 'Pé Esquerdo': [p.perna, 3.8, 10],
  };
  return { pele, orgaos, A, H };
}

const modeloDe = (genero) => (holo.modelos[genero] ||= construirModelo(genero));

/* ---------- Desenho ---------- */

function desenharCorpo3d(agora) {
  const tela = holo.tela;
  if (!tela || !holo.dados) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = Math.max(1, Math.round(tela.clientWidth * dpr));
  const A = Math.max(1, Math.round(tela.clientHeight * dpr));
  if (tela.width !== L || tela.height !== A) { tela.width = L; tela.height = A; }
  const c = tela.getContext('2d');
  c.clearRect(0, 0, L, A);
  const esc = L / 760;
  const m = modeloDe(ficha.genero);
  const { porMembro, trajes } = holo.dados;
  const traje = trajes.length > 0;
  const interno = holo.modo === 'modificacoes';
  const ocioso = !holo.arrastando && agora - holo.parouEm > 2500 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yaw = holo.yaw + (ocioso ? 0.5 * Math.sin(agora / 3200) : 0);
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), pit = 0.1, cp = Math.cos(pit), sp = Math.sin(pit);
  const escala = (A * 0.7) / 180;
  const ox = L / 2, oy = A * 0.5;
  const D = 420;
  const tre = tremorAtual() * esc * dpr; // px de tremor
  const balde = Math.floor(agora / 40);
  const bpm = bpmAtual();
  const latido = bpm > 0 ? Math.max(0, pulsoEcg(holo.fase)) : 0;
  const respira = Math.sin(agora / 1500);
  // faixas de "defeito" do holograma quando o tremor é forte
  const faixas = [];
  if (tre > 5 * esc) for (let i = 0; i < 2; i++) if (hash01(balde * 1.7 + i * 9.1) > 0.45) faixas.push([hash01(balde * 3.1 + i) * A, (0.04 + hash01(balde + i * 5) * 0.08) * A, (hash01(balde * 2.3 + i * 4) - 0.5) * tre * 3.2]);
  const proj0 = ([x, y, z]) => {
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
    const y2 = (y - 90) * cp - z1 * sp, z2 = (y - 90) * sp + z1 * cp;
    const k = D / (D - z2);
    return [ox + x1 * escala * k, oy - y2 * escala * k, z2];
  };
  // câmera: aproximação (zoom) em direção à parte do corpo em foco, com animação suave
  const alvoZ = holo.foco ? zoomDe(holo.foco, m) : holo.zoom;
  holo.z += (alvoZ - holo.z) * 0.14;
  const Z = holo.z;
  const pf = holo.foco ? proj0(m.A[holo.foco]) : [ox, oy];
  const mistura = Math.min(1, Math.max(0, (Z - 1) / Math.max(0.01, (holo.foco ? alvoZ : Z) - 1)));
  const cx0 = holo.foco ? ox + (pf[0] - ox) * mistura : ox;
  const cy0 = holo.foco ? oy + (pf[1] - oy) * mistura : oy;
  const proj = (q, jx = 0, jy = 0) => {
    const r = proj0(q);
    let sx = ox + (r[0] - cx0) * Z + jx, sy2 = oy + (r[1] - cy0) * Z + jy;
    for (const [fy, fh, fd] of faixas) if (sy2 > fy && sy2 < fy + fh) sx += fd;
    return [sx, sy2, r[2]];
  };
  const mexe = (q, anim) => {
    if (!anim) return q;
    const k = anim.tipo === 'latido' ? 1 + 0.13 * latido : 1 + 0.035 * respira;
    return [anim.c[0] + (q[0] - anim.c[0]) * k, anim.c[1] + (q[1] - anim.c[1]) * k, anim.c[2] + (q[2] - anim.c[2]) * k];
  };
  const jit = (ti, ri, qi) => (tre > 0
    ? [(hash01(balde * 7.1 + ti * 13 + ri) - 0.5) * 2 * tre * 1.6 + (hash01(balde * 3.3 + ti * 31 + ri * 7 + qi) - 0.5) * tre * 1.4, (hash01(balde * 5.7 + ti * 17 + ri * 3 + qi) - 0.5) * tre * 1.4]
    : [0, 0]);
  const novosBaldes = () => [[], [], [], []];
  const guardar = (baldes, a, b) => {
    const z = (a[2] + b[2]) / 2;
    baldes[Math.min(3, Math.max(0, Math.floor(((z + 40) / 80) * 4)))].push(a[0], a[1], b[0], b[1]);
  };
  const tuboParaBaldes = (t, ti, baldes) => {
    const pts = t.aneis.map((anel, ri) => anel.map((q, qi) => { const [jx, jy] = jit(ti, ri, qi); return proj(mexe(q, t.anim), jx, jy); }));
    pts.forEach((anel) => { for (let i = 0; i < anel.length; i++) guardar(baldes, anel[i], anel[(i + 1) % anel.length]); });
    const passo = Math.max(1, Math.round(ANEL / (t.mer ?? 10)));
    for (let r = 0; r < pts.length - 1; r++) for (let i = 0; i < ANEL; i += passo) guardar(baldes, pts[r][i], pts[r + 1][i]);
  };
  const linhaParaBaldes = (ln, ti, baldes) => {
    const pts = ln.pts.map((q, qi) => { const [jx, jy] = jit(ti, 99, qi); return proj(mexe(q, ln.anim), jx * 0.6, jy * 0.6); });
    for (let i = 0; i < pts.length - 1; i++) guardar(baldes, pts[i], pts[i + 1]);
  };
  const tracar = (baldes, cor, mult, largura) => {
    if (holo.foco) mult *= 0.8;
    const alfas = [0.14, 0.3, 0.55, 0.92];
    const tremeluz = tre > 0 ? 0.78 + 0.22 * hash01(balde * 1.37) : 1;
    c.lineWidth = Math.max(1, largura * dpr);
    baldes.forEach((seg, q) => {
      if (!seg.length) return;
      c.strokeStyle = `rgba(${cor},${Math.min(1, alfas[q] * mult * tremeluz)})`;
      c.beginPath();
      for (let i = 0; i < seg.length; i += 4) { c.moveTo(seg[i], seg[i + 1]); c.lineTo(seg[i + 2], seg[i + 3]); }
      c.stroke();
    });
  };
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // pele
  const corPele = traje ? COR_OURO : '90,230,255';
  const bp = novosBaldes();
  m.pele.forEach((t, i) => tuboParaBaldes(t, i, bp));
  c.shadowColor = `rgba(${corPele},.9)`;
  c.shadowBlur = (interno ? 2 : 6) * dpr;
  tracar(bp, corPele, interno ? 0.3 : 1, 1.05);
  c.shadowBlur = 0;
  // órgãos (modo Modificações)
  if (interno) {
    let ti = 100;
    for (const [nome, o] of Object.entries(m.orgaos)) {
      const modificado = (porMembro.get(nome) || []).length > 0;
      const cor = modificado ? COR_OURO : COR_ORGAO[nome];
      const bo = novosBaldes();
      o.tubos.forEach((t) => tuboParaBaldes(t, ti++, bo));
      c.shadowColor = `rgba(${cor},.9)`;
      c.shadowBlur = (modificado ? 9 : 4) * dpr;
      const f = !holo.foco || holo.foco === nome ? 1 : 0.28;
      tracar(bo, cor, (modificado ? 1.25 : 1) * f, modificado ? 1.5 : 1.1);
      const bl = novosBaldes();
      o.linhas.forEach((ln) => linhaParaBaldes(ln, ti++, bl));
      tracar(bl, cor, (modificado ? 1.3 : 1.15) * f, modificado ? 1.9 : 1.4);
      c.shadowBlur = 0;
      c.fillStyle = `rgba(${cor},.95)`;
      c.globalAlpha = f;
      for (const j of o.juntas) { const [x, y] = proj(j); c.beginPath(); c.arc(x, y, (modificado ? 2.4 : 1.8) * dpr, 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1;
    }
  }
  // varredura
  const yv = ((agora / 4000) % 1) * A;
  const grad = c.createLinearGradient(0, yv - 14 * dpr, 0, yv + 14 * dpr);
  grad.addColorStop(0, 'rgba(150,245,255,0)'); grad.addColorStop(0.5, 'rgba(150,245,255,.16)'); grad.addColorStop(1, 'rgba(150,245,255,0)');
  c.fillStyle = grad;
  c.fillRect(0, yv - 14 * dpr, L, 28 * dpr);
  // rótulos e linhas-guia
  const cfg = COLUNAS[holo.modo];
  const fs = Math.max(10, 14 * esc) * dpr;
  holo.caixas = [];
  for (const [lado, x, alinhar] of [['esq', 10 * esc * dpr, 'left'], ['dir', L - 10 * esc * dpr, 'right']]) {
    const lista = cfg[lado];
    lista.forEach((membro, i) => {
      const itens = porMembro.get(membro) || [];
      const cheio = itens.length > 0;
      const y = (cfg.ly?.[membro] ?? 22 + i * (590 / Math.max(1, lista.length - 1))) * (A / 640);
      const [px, py] = proj(m.A[membro]);
      const ponta = lado === 'esq' ? x + 128 * esc * dpr : x - 128 * esc * dpr;
      c.strokeStyle = cheio ? 'rgba(232,194,122,.85)' : 'rgba(90,230,255,.28)';
      c.lineWidth = Math.max(1, dpr);
      c.beginPath(); c.moveTo(ponta, y + fs * 0.45); c.lineTo(ponta + (lado === 'esq' ? 14 : -14) * esc * dpr, y + fs * 0.45); c.lineTo(px, py); c.stroke();
      c.fillStyle = cheio ? '#e8c27a' : 'rgba(90,230,255,.55)';
      c.beginPath(); c.arc(px, py, (cheio ? 5 : 3.5) * esc * dpr, 0, Math.PI * 2); c.fill();
      if (cheio) { c.strokeStyle = '#fff'; c.lineWidth = dpr; c.stroke(); }
      c.textAlign = alinhar;
      c.textBaseline = 'alphabetic';
      c.font = `600 ${fs * 0.8}px system-ui, sans-serif`;
      c.fillStyle = COR_ORGAO[membro] ? `rgba(${COR_ORGAO[membro]},.9)` : 'rgba(90,230,255,.8)';
      c.fillText(membro.toUpperCase(), x, y);
      const larg = 132 * esc * dpr;
      holo.caixas.push({ membro, x0: lado === 'esq' ? x : x - larg, x1: lado === 'esq' ? x + larg : x, y0: y - fs, y1: y + fs * 1.6 });
      if (holo.foco === membro) { c.strokeStyle = '#fff'; c.lineWidth = dpr; c.strokeRect(lado === 'esq' ? x - 4 * dpr : x - larg, y - fs * 1.1, larg + 4 * dpr, fs * 2.9); }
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
  c.fillText(holo.foco ? 'clique no rótulo de novo (ou dê dois cliques) para voltar à visão geral' : 'arraste para girar · clique em um rótulo para ampliar · role para dar zoom', L / 2, 16 * dpr);
}

/* Quanto ampliar ao focar uma parte do corpo. */
function zoomDe(membro, m) {
  const y = m.A[membro][1];
  if (/Mão/.test(membro)) return 3.6;
  if (/Pé/.test(membro)) return 3.4;
  if (/Olho|Ouvido|Boca|Cérebro|Cabeça/.test(membro)) return 4.6;
  if (/Braço/.test(membro)) return 2.8;
  if (/Perna/.test(membro)) return 2.2;
  return y > m.H * 0.55 ? 3 : 2.6;
}
