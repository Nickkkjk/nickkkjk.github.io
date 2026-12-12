/* Estúdio musical: aba da ficha (trilhas, instrumentos, piano roll) e administração (liberação de fichas e overlay do OBS).
   Depende de sintetizador.js (Sinte) e dos globais de script.js (ficha, visitada, salvar, el, $, volumeDe, controleVolume). */

const stJog = Sinte.criar();
const st = {
  acesso: null,
  liberadas: {}, // fichas do próprio usuário liberadas pelo administrador
  ficha: '', // ficha carregada no reprodutor
  inicio: 0, // passo em que a reprodução recomeça
  trilha: 0,
  nota: 2, // tamanho padrão das notas novas, em passos
  loop: true,
  ouvir: true,
  publicou: false,
  seq: 0,
  ev: 0,
  temporizadorPub: 0,
  batida: 0,
  quadro: 0,
  rolagemInicial: true,
  // administração
  todas: {},
  aoVivo: new Map(),
  overlay: '',
  fonte: 'auto',
  fichasDe: new Map(),
  abertas: new Set(),
  ultimoOverlay: '',
  temporizadorOverlay: 0,
};
const ST = { CL: 26, AL: 14, REGUA: 20, MARG: 52 };

const stLiberada = () => !!(st.acesso && !visitada && ficha && ficha.tipo !== 'criatura' && st.liberadas[ficha.id]);
const stMusica = () => ficha.estudio;
const stTrilha = () => stMusica().trilhas[st.trilha] || null;
const stTotal = () => stMusica().compassos * Sinte.PASSOS_COMPASSO;
const stBotao = (rotulo, acao, classe = '') => el('button', { type: 'button', className: classe, onclick: acao }, rotulo);

/* ---------- Publicação para o OBS ---------- */

function stPublicar(edicao = false) {
  clearTimeout(st.temporizadorPub);
  if (!stLiberada() || !st.publicou) return;
  const enviar = () => {
    if (!stLiberada()) return;
    const atual = stJog.tocando ? stJog.passo() : -1;
    st.acesso.publicar({
      fichaId: ficha.id,
      nome: String(ficha.nome || '').slice(0, 100),
      musica: JSON.stringify(stMusica()),
      tocando: stJog.tocando,
      passo: atual >= 0 ? atual : st.inicio,
      loop: st.loop,
      ev: st.ev,
      seq: ++st.seq,
    });
  };
  if (edicao) st.temporizadorPub = setTimeout(enviar, 1200); else enviar();
}

function stLimpar() {
  clearTimeout(st.temporizadorPub);
  if (st.publicou && st.acesso) st.acesso.limpar();
  st.publicou = false;
}

setInterval(() => { if (stJog.tocando && st.publicou) stPublicar(); }, 10000); // reenvia a posição, para quem entra no meio da música

/* ---------- Reprodução ---------- */

function stVolume() { stJog.definirVolume(st.ouvir ? volumeDe('estudio') : 0); }
document.addEventListener('limbus-volume', stVolume);
stJog.aoParar(() => { st.inicio = 0; st.ev++; stPublicar(); stAtualizarTransporte(); stDesenhar(); });

async function stAlternar() {
  if (!(await stJog.ativar())) { avisar('O navegador não liberou o áudio. Clique de novo no botão.'); return; }
  stJog.carregar(stMusica());
  stJog.definirLoop(st.loop);
  stVolume();
  if (stJog.tocando) {
    const atual = stJog.passo();
    st.inicio = atual >= 0 ? atual : st.inicio;
    stJog.pausar();
  } else stJog.tocar(st.inicio);
  st.publicou = true;
  st.ev++;
  stPublicar();
  stAtualizarTransporte();
  stQuadros();
}

function stParar() {
  stJog.parar();
  st.inicio = 0;
  st.ev++;
  stPublicar();
  stAtualizarTransporte();
  stDesenhar();
}

function stIrPara(passo) {
  passo = Math.max(0, Math.min(stTotal() - 1, passo));
  if (stJog.tocando) {
    stJog.tocar(passo);
    st.ev++;
    stPublicar();
  } else {
    st.inicio = passo;
    if (st.publicou) { st.ev++; stPublicar(); }
  }
  stDesenhar();
}

/* A música mudou (nota, parâmetro, trilha): atualiza o reprodutor, salva e republica sem reiniciar. */
function stMudou() {
  stJog.carregar(stMusica());
  salvar();
  stPublicar(true);
  stDesenhar();
}

/* ---------- Interface: transporte ---------- */

let stEspectro = null;

function stAtualizarTransporte() {
  const botao = $('#estTocar');
  if (botao) botao.textContent = stJog.tocando ? '⏸ Pausar' : '▶ Tocar';
  const aviso = $('#estStatus');
  if (aviso) {
    aviso.textContent = !st.acesso ? ''
      : st.publicou ? (stJog.tocando ? 'Transmitindo para o overlay do OBS' : 'Em pausa — o overlay do OBS acompanha')
        : 'O overlay do OBS passa a acompanhar quando você apertar Tocar';
  }
}

function stMontarTransporte() {
  const m = stMusica();
  const bpm = el('input', { type: 'number', min: 40, max: 240, step: 1, value: m.bpm, ariaLabel: 'Andamento (BPM)' });
  bpm.addEventListener('change', () => {
    m.bpm = Math.max(40, Math.min(240, Math.trunc(Number(bpm.value)) || 110));
    bpm.value = m.bpm;
    stMudou();
  });
  const compassos = el('select', { ariaLabel: 'Compassos' },
    ...Array.from({ length: Sinte.MAX_COMPASSOS }, (_, i) => el('option', { value: i + 1, selected: m.compassos === i + 1 }, `${i + 1} compasso${i ? 's' : ''}`)));
  compassos.addEventListener('change', () => {
    m.compassos = Number(compassos.value);
    const total = stTotal();
    for (const t of m.trilhas) t.notas = t.notas.filter((n) => n[0] < total).map((n) => [n[0], n[1], Math.min(n[2], total - n[0])]);
    if (st.inicio >= total) st.inicio = 0;
    if (stJog.tocando) stJog.tocar(0);
    stMudou();
    stMontarRolo();
  });
  const loop = el('input', { type: 'checkbox', checked: st.loop });
  loop.addEventListener('change', () => { st.loop = loop.checked; stJog.definirLoop(st.loop); stPublicar(); });
  const ouvir = el('input', { type: 'checkbox', checked: st.ouvir });
  ouvir.addEventListener('change', () => { st.ouvir = ouvir.checked; stVolume(); });
  const tamanho = el('select', { ariaLabel: 'Tamanho da nota nova' },
    ...[[1, '1 passo (1/16)'], [2, '2 passos (1/8)'], [4, '4 passos (1/4)'], [8, '8 passos (1/2)'], [16, '16 passos (1 compasso)']]
      .map(([v, r]) => el('option', { value: v, selected: v === st.nota }, r)));
  tamanho.addEventListener('change', () => { st.nota = Number(tamanho.value); });
  stEspectro = el('canvas', { className: 'est-espectro', width: 160, height: 36, ariaHidden: 'true' });
  $('#estTransporte').replaceChildren(
    el('div', { className: 'est-linha' },
      el('button', { type: 'button', id: 'estTocar', className: 'primario', onclick: stAlternar }, '▶ Tocar'),
      stBotao('■ Parar', stParar),
      el('label', { className: 'est-check' }, loop, 'Repetir'),
      el('label', { className: 'est-check' }, ouvir, 'Ouvir aqui'),
      el('label', { className: 'campo est-pequeno' }, 'BPM', bpm),
      el('label', { className: 'campo est-medio' }, 'Duração', compassos),
      el('label', { className: 'campo est-medio' }, 'Nota nova', tamanho),
      controleVolume('estudio', 'Volume do Estúdio'),
      stEspectro));
  stAtualizarTransporte();
}

/* ---------- Interface: trilhas e instrumento ---------- */

function stMontarTrilhas() {
  const m = stMusica();
  if (st.trilha >= m.trilhas.length) st.trilha = Math.max(0, m.trilhas.length - 1);
  const chips = m.trilhas.map((t, i) => {
    const cor = Sinte.CORES[i % Sinte.CORES.length];
    const nome = el('button', { type: 'button', className: 'est-chip-nome', ariaPressed: String(i === st.trilha), onclick: () => { st.trilha = i; stMontarTrilhas(); stMontarEditor(); stDesenhar(); } }, el('i', { style: `background:${cor}` }), t.nome);
    const mudo = el('button', { type: 'button', className: 'est-mini', ariaPressed: String(t.mudo), title: 'Silenciar', onclick: () => { t.mudo = !t.mudo; stMontarTrilhas(); stMudou(); } }, 'M');
    const solo = el('button', { type: 'button', className: 'est-mini', ariaPressed: String(t.solo), title: 'Solo', onclick: () => { t.solo = !t.solo; stMontarTrilhas(); stMudou(); } }, 'S');
    return el('div', { className: 'est-chip' + (i === st.trilha ? ' ativa' : '') }, nome, mudo, solo);
  });
  const novo = el('select', { ariaLabel: 'Adicionar trilha', disabled: m.trilhas.length >= Sinte.MAX_TRILHAS },
    el('option', { value: '' }, '+ Nova trilha…'),
    ...Object.entries(Sinte.INSTRUMENTOS).map(([k, v]) => el('option', { value: k }, v.nome)));
  novo.addEventListener('change', () => {
    if (!novo.value) return;
    const t = Sinte.novaTrilha(novo.value);
    t.nome = Sinte.INSTRUMENTOS[novo.value].nome;
    m.trilhas.push(t);
    st.trilha = m.trilhas.length - 1;
    stMontarTrilhas(); stMontarEditor(); stMudou();
  });
  $('#estTrilhas').replaceChildren(...chips, novo);
}

function stSlider(rotulo, valor, min, max, passo, aplicar, formato = (v) => String(v)) {
  const saida = el('output', {}, formato(valor));
  const faixa = el('input', { type: 'range', min, max, step: passo, value: valor, ariaLabel: rotulo });
  faixa.addEventListener('input', () => { const v = Number(faixa.value); aplicar(v); saida.textContent = formato(v); stMudou(); });
  faixa.addEventListener('change', stPrevia);
  return el('label', { className: 'est-slider' }, el('span', {}, rotulo), faixa, saida);
}

function stPrevia() {
  const t = stTrilha();
  if (t && stJog.ctx) stJog.previa(t, Sinte.INSTRUMENTOS[t.inst].bateria ? 0 : 60);
}

function stMontarEditor() {
  const t = stTrilha();
  const caixa = $('#estEditor');
  if (!t) { caixa.replaceChildren(el('p', { className: 'vazio' }, 'Sem trilhas. Adicione uma acima.')); return; }
  const base = Sinte.INSTRUMENTOS[t.inst];
  const m = stMusica();
  const nome = el('input', { type: 'text', maxLength: 24, value: t.nome, ariaLabel: 'Nome da trilha' });
  nome.addEventListener('input', () => { t.nome = nome.value.slice(0, 24) || base.nome; stMudou(); });
  nome.addEventListener('change', stMontarTrilhas);
  const inst = el('select', { ariaLabel: 'Instrumento' },
    ...Object.entries(Sinte.INSTRUMENTOS).map(([k, v]) => el('option', { value: k, selected: k === t.inst }, v.nome)));
  inst.addEventListener('change', () => {
    const novo = Sinte.novaTrilha(inst.value);
    const mudouTipo = !!Sinte.INSTRUMENTOS[inst.value].bateria !== !!base.bateria;
    Object.assign(t, { ...novo, id: t.id, nome: t.nome === base.nome ? novo.nome : t.nome, notas: mudouTipo ? [] : t.notas, mudo: t.mudo, solo: t.solo });
    stMontarTrilhas(); stMontarEditor(); stMudou(); stPrevia();
  });
  const onda = el('select', { ariaLabel: 'Forma de onda' },
    ...Sinte.ONDAS.map(([k, r]) => el('option', { value: k, selected: k === t.onda }, r)));
  onda.addEventListener('change', () => { t.onda = onda.value; stMontarEditor(); stMudou(); stPrevia(); });
  const sons = [];
  if (!base.bateria) {
    sons.push(el('label', { className: 'campo' }, 'Forma de onda', onda));
    if (t.onda === 'custom') {
      sons.push(el('div', { className: 'est-harmonicos' },
        el('p', { className: 'dica' }, 'Harmônicos: cada barra é a força de um múltiplo da frequência (1ª = nota base). Misture para criar o seu timbre.'),
        el('div', { className: 'est-barras' }, ...t.harm.map((h, i) => stSlider(`${i + 1}ª`, h, 0, 1, 0.01, (v) => { t.harm[i] = v; }, (v) => v.toFixed(2))))));
    }
    sons.push(
      stSlider('Ataque', t.env.a, 0, 2, 0.005, (v) => { t.env.a = v; }, (v) => v.toFixed(2) + ' s'),
      stSlider('Decaimento', t.env.d, 0, 2, 0.005, (v) => { t.env.d = v; }, (v) => v.toFixed(2) + ' s'),
      stSlider('Sustentação', t.env.s, 0, 1, 0.01, (v) => { t.env.s = v; }, (v) => Math.round(v * 100) + '%'),
      stSlider('Liberação', t.env.r, 0, 3, 0.01, (v) => { t.env.r = v; }, (v) => v.toFixed(2) + ' s'),
      stSlider('Filtro (corte)', Math.log10(t.filtro.f), 2, Math.log10(20000), 0.01, (v) => { t.filtro.f = Math.round(10 ** v); }, (v) => Math.round(10 ** v) + ' Hz'),
      stSlider('Ressonância', t.filtro.q, 0.1, 18, 0.1, (v) => { t.filtro.q = v; }, (v) => v.toFixed(1)),
      stSlider('Desafino (coro)', t.desafino, 0, 50, 1, (v) => { t.desafino = v; }, (v) => v + ' cents'),
      stSlider('Oitava', t.oitava, -2, 2, 1, (v) => { t.oitava = v; }, (v) => (v > 0 ? '+' : '') + v));
  }
  sons.push(
    stSlider('Volume', t.vol, 0, 1, 0.01, (v) => { t.vol = v; }, (v) => Math.round(v * 100) + '%'),
    stSlider('Panorama', t.pan, -1, 1, 0.05, (v) => { t.pan = v; }, (v) => (v === 0 ? 'centro' : v < 0 ? 'E ' + Math.round(-v * 100) : 'D ' + Math.round(v * 100))));
  caixa.replaceChildren(
    el('div', { className: 'est-cabeca' },
      el('label', { className: 'campo' }, 'Nome da trilha', nome),
      el('label', { className: 'campo' }, 'Instrumento', inst),
      stBotao('Redefinir som', () => {
        const novo = Sinte.novaTrilha(t.inst);
        Object.assign(t, { ...novo, id: t.id, nome: t.nome, notas: t.notas, mudo: t.mudo, solo: t.solo });
        stMontarEditor(); stMudou(); stPrevia();
      }),
      stBotao('Limpar notas', async () => { if (t.notas.length && !(await confirmar(`Apagar todas as notas de "${t.nome}"?`))) return; t.notas = []; stMudou(); }),
      stBotao('Remover trilha', async () => {
        if (!(await confirmar(`Remover a trilha "${t.nome}"?`))) return;
        m.trilhas.splice(st.trilha, 1);
        st.trilha = Math.max(0, st.trilha - 1);
        stMontarTrilhas(); stMontarEditor(); stMudou();
      }, 'perigo')),
    el('div', { className: 'est-sons' }, ...sons));
}

/* ---------- Piano roll ---------- */

function stLinhas(t) {
  if (Sinte.INSTRUMENTOS[t.inst].bateria) return [5, 4, 3, 2, 1, 0].map((v) => ({ v, r: Sinte.PECAS_BATERIA[v], preta: false, c: true }));
  const linhas = [];
  for (let v = Sinte.NOTA_MAX; v >= Sinte.NOTA_MIN; v--) linhas.push({ v, r: Sinte.nomeNota(v), preta: [1, 3, 6, 8, 10].includes(v % 12), c: v % 12 === 0 });
  return linhas;
}

function stMontarRolo() {
  const janela = el('div', { className: 'est-janela', id: 'estJanela', tabIndex: 0, ariaLabel: 'Piano roll' });
  const quadro = el('canvas', { id: 'estQuadro' });
  const espaco = el('div', { className: 'est-espaco', id: 'estEspaco' });
  janela.append(quadro, espaco);
  $('#estRolo').replaceChildren(janela, el('p', { className: 'dica' }, 'Clique numa linha para criar uma nota (arraste para a direita para alongar). Clique numa nota para apagá-la; arraste a ponta direita para redimensionar. Clique na régua para mudar a posição.'));
  janela.addEventListener('scroll', stDesenhar);
  stLigarQuadro(quadro, janela);
  st.rolagemInicial = true;
  stDesenhar();
}

function stDesenhar() {
  const janela = $('#estJanela');
  const quadro = $('#estQuadro');
  const t = ficha && ficha.estudio ? stTrilha() : null;
  if (!janela || !quadro || !t || janela.offsetParent === null) return;
  const { CL, AL, REGUA, MARG } = ST;
  const linhas = stLinhas(t);
  const total = stTotal();
  const L = janela.clientWidth;
  const A = janela.clientHeight;
  const espaco = $('#estEspaco');
  espaco.style.width = MARG + total * CL + 'px';
  espaco.style.height = REGUA + linhas.length * AL + 'px';
  if (st.rolagemInicial && !Sinte.INSTRUMENTOS[t.inst].bateria) { janela.scrollTop = Math.max(0, (Sinte.NOTA_MAX - 76) * AL); st.rolagemInicial = false; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (quadro.width !== Math.round(L * dpr) || quadro.height !== Math.round(A * dpr)) {
    quadro.width = Math.round(L * dpr);
    quadro.height = Math.round(A * dpr);
    quadro.style.width = L + 'px';
    quadro.style.height = A + 'px';
  }
  const c = quadro.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement);
  const cor = (n) => css.getPropertyValue(n).trim();
  const sx = janela.scrollLeft;
  const sy = janela.scrollTop;
  const X = (col) => MARG + col * CL - sx;
  const Y = (lin) => REGUA + lin * AL - sy;
  const corTrilha = Sinte.CORES[st.trilha % Sinte.CORES.length];
  c.fillStyle = cor('--campo') || '#221a16';
  c.fillRect(0, 0, L, A);
  c.save();
  c.beginPath();
  c.rect(MARG, REGUA, L - MARG, A - REGUA);
  c.clip();
  linhas.forEach((l, i) => {
    const y = Y(i);
    if (y > A || y + AL < REGUA) return;
    c.fillStyle = l.preta ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.025)';
    c.fillRect(MARG, y, L, AL);
    c.fillStyle = l.c ? 'rgba(227,178,97,.22)' : 'rgba(255,255,255,.05)';
    c.fillRect(MARG, y + AL - 1, L, 1);
  });
  for (let p = Math.max(0, Math.floor(sx / CL)); p <= Math.min(total, Math.ceil((sx + L) / CL)); p++) {
    const x = X(p);
    c.fillStyle = p % 16 === 0 ? 'rgba(227,178,97,.75)' : p % 4 === 0 ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.07)';
    c.fillRect(x, REGUA, 1, A);
  }
  // Notas das outras trilhas, apagadas, como referência.
  const drum = !!Sinte.INSTRUMENTOS[t.inst].bateria;
  if (!drum) {
    stMusica().trilhas.forEach((o, k) => {
      if (k === st.trilha || Sinte.INSTRUMENTOS[o.inst].bateria) return;
      c.fillStyle = Sinte.CORES[k % Sinte.CORES.length] + '33';
      for (const [p, v, d] of o.notas) {
        const lin = Sinte.NOTA_MAX - v;
        c.fillRect(X(p) + 1, Y(lin) + 2, d * CL - 2, AL - 4);
      }
    });
  }
  for (const [p, v, d] of t.notas) {
    const lin = drum ? 5 - v : Sinte.NOTA_MAX - v;
    const x = X(p);
    if (x > L || x + d * CL < MARG) continue;
    c.fillStyle = corTrilha;
    c.fillRect(x + 1, Y(lin) + 1, d * CL - 2, AL - 2);
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillRect(x + 1, Y(lin) + 1, d * CL - 2, 2);
  }
  // Posição de reprodução / ponto de início.
  const atual = stJog.tocando ? stJog.passo() : -1;
  const px = X(atual >= 0 ? atual : st.inicio);
  c.fillStyle = stJog.tocando ? 'rgba(255,255,255,.9)' : 'rgba(227,178,97,.7)';
  c.fillRect(px, REGUA, 2, A);
  c.restore();
  // Teclas (esquerda) e régua (topo) fixas.
  c.fillStyle = cor('--painel') || '#171210';
  c.fillRect(0, REGUA, MARG, A);
  c.font = '10px system-ui, sans-serif';
  c.textBaseline = 'middle';
  linhas.forEach((l, i) => {
    const y = Y(i);
    if (y > A || y + AL < REGUA) return;
    c.fillStyle = l.preta ? '#241d18' : '#cfc3ae';
    c.fillRect(0, y, MARG - 3, AL - 1);
    if (l.c || drum) { c.fillStyle = l.preta ? '#b3a18a' : '#17130a'; c.fillText(l.r, 4, y + AL / 2); }
  });
  c.fillStyle = cor('--painel') || '#171210';
  c.fillRect(0, 0, L, REGUA);
  c.fillStyle = cor('--fraco') || '#b3a18a';
  c.textBaseline = 'middle';
  for (let p = Math.max(0, Math.floor(sx / CL)); p < Math.min(total, Math.ceil((sx + L) / CL)); p += 4) {
    const x = X(p);
    if (x < MARG - 2) continue;
    c.fillText(p % 16 === 0 ? String(p / 16 + 1) : '·', x + 3, REGUA / 2);
  }
  c.fillStyle = corTrilha;
  c.fillRect(px - 4, 0, 10, 4);
  c.fillStyle = cor('--borda') || '#5a4330';
  c.fillRect(0, REGUA - 1, L, 1);
  c.fillRect(MARG - 1, 0, 1, A);
}

function stLigarQuadro(quadro, janela) {
  const { CL, AL, REGUA, MARG } = ST;
  let acao = null;
  const posicao = (e) => {
    const r = quadro.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return { x, y, col: Math.floor((x + janela.scrollLeft - MARG) / CL), lin: Math.floor((y + janela.scrollTop - REGUA) / AL) };
  };
  const valorDe = (t, lin) => (Sinte.INSTRUMENTOS[t.inst].bateria ? 5 - lin : Sinte.NOTA_MAX - lin);
  quadro.addEventListener('pointerdown', async (e) => {
    const t = stTrilha();
    if (!t) return;
    const { x, y, col, lin } = posicao(e);
    stJog.ativar();
    if (y < REGUA) { if (x >= MARG && col >= 0 && col < stTotal()) stIrPara(col); return; }
    if (x < MARG || col < 0 || col >= stTotal() || lin < 0 || lin >= stLinhas(t).length) return;
    const v = valorDe(t, lin);
    const existente = [...t.notas].reverse().find((n) => n[1] === v && col >= n[0] && col < n[0] + n[2]);
    if (existente) {
      const fim = MARG + (existente[0] + existente[2]) * CL - janela.scrollLeft;
      if (fim - x <= 7 && !Sinte.INSTRUMENTOS[t.inst].bateria) acao = { tipo: 'tamanho', nota: existente };
      else { t.notas.splice(t.notas.indexOf(existente), 1); stMudou(); return; }
    } else {
      if (t.notas.length >= 500) { avisar('Esta trilha já tem o máximo de 500 notas.'); return; }
      const dur = Sinte.INSTRUMENTOS[t.inst].bateria ? 1 : Math.max(1, Math.min(st.nota, stTotal() - col));
      const nota = [col, v, dur];
      t.notas.push(nota);
      acao = { tipo: 'criar', nota };
      stJog.previa(t, v);
    }
    quadro.setPointerCapture(e.pointerId);
    stMudou();
  });
  quadro.addEventListener('pointermove', (e) => {
    const t = stTrilha();
    if (t && !acao) {
      const { x, y, col, lin } = posicao(e);
      const v = y >= REGUA && x >= MARG ? valorDe(t, lin) : -1;
      const n = [...t.notas].reverse().find((k) => k[1] === v && col >= k[0] && col < k[0] + k[2]);
      quadro.style.cursor = n && !Sinte.INSTRUMENTOS[t.inst].bateria && MARG + (n[0] + n[2]) * CL - janela.scrollLeft - x <= 7 ? 'ew-resize' : n ? 'not-allowed' : 'crosshair';
      return;
    }
    if (!acao) return;
    const { col } = posicao(e);
    const nota = acao.nota;
    if (Sinte.INSTRUMENTOS[t.inst].bateria) return;
    const dur = Math.max(1, Math.min(stTotal() - nota[0], col - nota[0] + 1));
    if (dur !== nota[2]) { nota[2] = dur; stMudou(); }
  });
  const soltar = () => { acao = null; };
  quadro.addEventListener('pointerup', soltar);
  quadro.addEventListener('pointercancel', soltar);
}

window.addEventListener('resize', () => stDesenhar());

/* Quadros de animação: posição de reprodução e espectro. */
function stQuadros() {
  cancelAnimationFrame(st.quadro);
  const aba = $('#aba-estudio');
  if (!aba || aba.hidden) return;
  stDesenhar();
  stEspectroDesenhar();
  if (stJog.tocando) st.quadro = requestAnimationFrame(stQuadros);
}

function stEspectroDesenhar() {
  if (!stEspectro || !stEspectro.isConnected) return;
  const c = stEspectro.getContext('2d');
  c.clearRect(0, 0, stEspectro.width, stEspectro.height);
  const d = stJog.espectro();
  if (!d || !stJog.tocando) return;
  const barras = 32;
  const l = stEspectro.width / barras;
  for (let i = 0; i < barras; i++) {
    const v = d[Math.floor(i ** 1.45 * 0.9) + 1] / 255;
    c.fillStyle = '#e3b261';
    c.fillRect(i * l + 1, stEspectro.height * (1 - v), l - 2, stEspectro.height * v);
  }
}

/* ---------- Ficha: ligação com a aba ---------- */

function renderEstudio() {
  const ok = stLiberada();
  const botao = $('#abaEstudioBtn');
  if (botao) botao.hidden = !ok;
  if (!ok) {
    const aba = $('#aba-estudio');
    if (aba && !aba.hidden) mostrarAba('pericias');
    if (st.ficha) { stJog.parar(); stLimpar(); st.ficha = ''; }
    return;
  }
  if (st.ficha !== ficha.id) {
    if (st.ficha) { stJog.parar(); stLimpar(); }
    st.ficha = ficha.id;
    st.inicio = 0;
    st.trilha = 0;
  }
  if (!ficha.estudio) ficha.estudio = Sinte.musicaInicial();
  stJog.carregar(stMusica());
  stMontarTransporte();
  stMontarTrilhas();
  stMontarEditor();
  stMontarRolo();
}
RENDER.estudio = renderEstudio;

document.querySelector('[data-aba="estudio"]')?.addEventListener('click', () => {
  if (stLiberada()) { stDesenhar(); stQuadros(); }
});

/* ---------- Administração: liberação de fichas ---------- */

function stRenderLiberacao() {
  const painel = $('#painelEstudio');
  if (!painel) return;
  const admin = !!st.acesso?.ehAdmin;
  painel.hidden = !admin;
  if (!admin) return;
  const aviso = $('#avisoEstudio');
  const contas = [{ uid: st.acesso.meuUid, nome: 'Você (administrador)' }, ...App.contas().filter((c) => c.uid !== st.acesso.meuUid)];
  $('#listaEstudio').replaceChildren(...contas.map((conta) => {
    const marcadas = Object.values(st.todas[conta.uid] || {}).filter(Boolean).length;
    const detalhes = el('details', { className: 'est-conta', open: st.abertas.has(conta.uid) },
      el('summary', {}, el('strong', {}, conta.nome), el('span', { className: 'dica' }, marcadas ? ` · ${marcadas} liberada${marcadas > 1 ? 's' : ''}` : '')));
    const corpo = el('div', { className: 'est-fichas' });
    detalhes.append(corpo);
    const preencher = async () => {
      if (!st.fichasDe.has(conta.uid)) {
        corpo.replaceChildren(el('p', { className: 'dica' }, 'Carregando personagens…'));
        try { st.fichasDe.set(conta.uid, await st.acesso.listarFichas(conta.uid)); } catch (erro) { corpo.replaceChildren(el('p', { className: 'erro' }, `Não foi possível listar (${erro.code || 'erro'}).`)); return; }
      }
      const lista = st.fichasDe.get(conta.uid);
      corpo.replaceChildren(...(lista.length ? lista.map((f) => {
        const caixa = el('input', { type: 'checkbox', checked: !!st.todas[conta.uid]?.[f.id] });
        caixa.addEventListener('change', () => st.acesso.liberar(conta.uid, f.id, caixa.checked));
        return el('label', { className: 'est-check' }, caixa, f.nome || 'Personagem sem nome');
      }) : [el('p', { className: 'dica' }, 'Nenhum personagem.')]));
    };
    detalhes.addEventListener('toggle', () => {
      if (detalhes.open) { st.abertas.add(conta.uid); preencher(); } else st.abertas.delete(conta.uid);
    });
    if (detalhes.open) preencher();
    return detalhes;
  }));
  void aviso;
}

/* ---------- Administração: overlay do OBS ---------- */

function stAoVivoEscolhido() {
  const lista = [...st.aoVivo.values()].filter((d) => d.musica);
  if (!lista.length) return null;
  if (st.fonte !== 'auto') { const d = lista.find((x) => x.uid === st.fonte); if (d) return d; }
  const tocando = lista.filter((d) => d.tocando);
  return (tocando.length ? tocando : lista).sort((a, b) => (b.atualizadoEm || 0) - (a.atualizadoEm || 0))[0];
}

function stNomeConta(uid) { return uid === st.acesso?.meuUid ? 'Você' : App.contas().find((c) => c.uid === uid)?.nome || 'Jogador'; }

function stAgendarOverlay() {
  clearTimeout(st.temporizadorOverlay);
  st.temporizadorOverlay = setTimeout(stPublicarOverlay, 350);
}

function stPublicarOverlay() {
  if (!st.acesso?.ehAdmin || !st.overlay) return;
  const d = stAoVivoEscolhido();
  let dados = '';
  if (d) {
    let musica = null;
    try { musica = JSON.parse(d.musica); } catch { /* ignora */ }
    if (musica) dados = JSON.stringify({ n: d.nome || '', q: stNomeConta(d.uid), m: musica, t: !!d.tocando, p: d.passo || 0, l: d.loop !== false, e: d.ev || 0 });
  }
  if (dados === st.ultimoOverlay) return;
  st.ultimoOverlay = dados;
  st.acesso.overlay.publicar(st.overlay, dados);
}

function stRenderOverlay() {
  const caixa = $('#ovEstudio');
  if (!caixa) return;
  const admin = !!st.acesso?.ehAdmin;
  caixa.hidden = !admin;
  if (!admin) return;
  const titulo = el('h3', {}, 'Overlay do Estúdio');
  const lista = [...st.aoVivo.values()].filter((d) => d.musica);
  const fonte = el('select', { ariaLabel: 'Qual personagem aparece no overlay' },
    el('option', { value: 'auto', selected: st.fonte === 'auto' }, 'Automático (quem tocou por último)'),
    ...lista.map((d) => el('option', { value: d.uid, selected: st.fonte === d.uid }, `${d.nome || 'Personagem'} — ${stNomeConta(d.uid)}`)));
  fonte.addEventListener('change', () => { st.fonte = fonte.value; st.ultimoOverlay = ''; stAgendarOverlay(); });
  const no = el('p', { className: 'dica' }, lista.length ? '' : 'Nenhum jogador usando o Estúdio agora.');
  if (!st.overlay) {
    caixa.replaceChildren(titulo,
      el('p', { className: 'dica' }, 'Cria um link secreto para uma Fonte de Navegador no OBS. Ele toca a música do Estúdio do personagem que estiver em uso e mostra o piano roll e o espectro.'),
      stBotao('Criar link do overlay do Estúdio', () => st.acesso.overlay.criar(), 'primario'));
    return;
  }
  if (caixa.querySelector('input[type=text]')) {
    const antigo = caixa.querySelector('select');
    if (antigo) antigo.replaceWith(fonte);
    caixa.querySelector('.est-no-ar')?.replaceWith(no);
    no.className = 'dica est-no-ar';
    return;
  }
  const endereco = new URL('overlay-estudio.html', location.href);
  endereco.search = '?k=' + st.overlay;
  endereco.hash = '';
  const campo = el('input', { type: 'text', readOnly: true, value: endereco.href, ariaLabel: 'Link do overlay do Estúdio' });
  campo.addEventListener('focus', () => campo.select());
  no.className = 'dica est-no-ar';
  caixa.replaceChildren(titulo,
    el('div', { className: 'mg-barra' }, campo,
      stBotao('Copiar', async () => { try { await navigator.clipboard.writeText(endereco.href); App.status('Link copiado.'); } catch { campo.select(); } }),
      stBotao('Gerar novo link', async () => {
        if (!(await confirmar('Gerar um novo link? O link atual deixa de funcionar.', 'Gerar novo link'))) return;
        const antigo = st.overlay;
        st.ultimoOverlay = '';
        await st.acesso.overlay.apagar(antigo);
        st.acesso.overlay.criar();
      }, 'perigo')),
    el('label', { className: 'campo' }, 'Personagem no ar', fonte),
    no,
    el('p', { className: 'dica' }, 'Fonte de Navegador, 1920x1080. Para ouvir o som no OBS, marque "Controlar áudio via OBS" na fonte. O overlay atualiza enquanto esta página estiver aberta.'));
}

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarEstudio(acesso) {
    st.acesso = acesso;
    $('#painelEstudio').hidden = !acesso.ehAdmin;
    stRenderLiberacao();
    stRenderOverlay();
  },
  sairEstudio() {
    stJog.parar();
    st.acesso = null;
    st.liberadas = {};
    st.todas = {};
    st.aoVivo.clear();
    st.fichasDe.clear();
    st.overlay = '';
    st.ultimoOverlay = '';
    st.ficha = '';
    st.publicou = false;
    clearTimeout(st.temporizadorOverlay);
    clearTimeout(st.temporizadorPub);
    $('#painelEstudio').hidden = true;
    $('#ovEstudio').replaceChildren();
    renderEstudio();
  },
  avisoEstudio(mensagem) { const a = $('#avisoEstudio'); if (a) a.textContent = mensagem; },
  definirEstudioLiberadas(mapa) {
    st.liberadas = mapa || {};
    if (ficha) renderEstudio();
  },
  definirEstudioTodas(mapa) { st.todas = mapa || {}; stRenderLiberacao(); },
  definirEstudioAoVivo(lista) { st.aoVivo = new Map(lista.map((d) => [d.uid, d])); stRenderOverlay(); stAgendarOverlay(); },
  definirOverlayEstudio(info) {
    const novo = info?.token || '';
    if (novo !== st.overlay) { st.overlay = novo; st.ultimoOverlay = ''; $('#ovEstudio').replaceChildren(); }
    stRenderOverlay();
    stAgendarOverlay();
  },
});
{
  const antes = window.App.contasMudaram;
  window.App.contasMudaram = () => { antes?.(); stRenderLiberacao(); stRenderOverlay(); };
}
