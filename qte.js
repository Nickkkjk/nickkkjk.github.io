/* QTE: o administrador, numa tela preta, dispara teclas e cliques nas telas dos jogadores escolhidos. */

const qt = {
  acesso: null,
  marcados: new Set(),
  tempo: Number(lerLocal('limbus.qteTempo', 3)) || 3,
  tela: null,
  ativos: new Set(), // QTE de tecla pendentes (lado do jogador)
  pendentes: new Set(), // todos os QTE na tela (tecla e clique)
};

const qtBotao = (rotulo, acao, classe = '') => el('button', { type: 'button', className: classe, onclick: acao }, rotulo);
const qtNome = (uid) => App.contas().find((c) => c.uid === uid)?.nome || 'Jogador';

/* ---------- Administrador: painel ---------- */

function qtRenderPainel() {
  const painel = $('#painelQte');
  const admin = !!qt.acesso?.ehAdmin;
  painel.hidden = !admin;
  if (!admin) return;
  const contas = App.contas().filter((c) => c.uid !== qt.acesso.meuUid);
  for (const uid of [...qt.marcados]) if (!contas.some((c) => c.uid === uid)) qt.marcados.delete(uid);
  const iniciar = qtBotao('Iniciar QTE', () => qtIniciar(), 'primario');
  iniciar.disabled = !qt.marcados.size;
  const lista = el('div', { className: 'qte-lista' }, ...(contas.length ? contas.map((c) => {
    const caixa = el('input', { type: 'checkbox', checked: qt.marcados.has(c.uid), ariaLabel: c.nome });
    caixa.addEventListener('change', () => { if (caixa.checked) qt.marcados.add(c.uid); else qt.marcados.delete(c.uid); iniciar.disabled = !qt.marcados.size; });
    return el('label', { className: 'qte-check' }, caixa, c.nome);
  }) : [el('p', { className: 'dica' }, 'Nenhuma outra conta registrada.')]));
  const tempo = el('input', { type: 'number', min: 0.5, max: 60, step: 0.5, value: qt.tempo, ariaLabel: 'Tempo de reação em segundos' });
  tempo.addEventListener('change', () => {
    qt.tempo = Math.min(60, Math.max(0.5, Number(tempo.value) || 3));
    tempo.value = qt.tempo;
    gravarLocal('limbus.qteTempo', qt.tempo);
  });
  $('#qteConteudo').replaceChildren(
    el('h3', {}, 'Jogadores'),
    el('div', { className: 'mg-barra' },
      qtBotao('Todos', () => { contas.forEach((c) => qt.marcados.add(c.uid)); qtRenderPainel(); }),
      qtBotao('Nenhum', () => { qt.marcados.clear(); qtRenderPainel(); })),
    lista,
    el('div', { className: 'qte-config' }, el('label', { className: 'campo' }, 'Tempo para reagir (segundos)', tempo), iniciar));
}

/* ---------- Administrador: tela preta ---------- */

const qtAleatorio = () => 0.1 + Math.random() * 0.8;
const rotuloTecla = (t) => ({ ' ': 'Espaço', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Tab: 'Tab', Backspace: '⌫' }[t] || (t.length === 1 ? t.toUpperCase() : t));

function qtIniciar() {
  if (qt.tela || !qt.marcados.size) return;
  const alvos = [...qt.marcados];
  const tempo = qt.tempo;
  const tela = el('div', { className: 'qte-tela', tabIndex: -1 });
  const resultados = el('div', { className: 'qte-resultados' });
  const sair = qtBotao('Sair (Esc)', () => encerrar());
  tela.append(el('div', { className: 'qte-hud' }, sair, el('span', {}, `${alvos.length} jogador(es) · ${tempo} s · digite uma tecla, clique ou segure e arraste`)), resultados);
  document.body.append(tela);
  qt.tela = { tela, resultados };
  tela.focus();
  try { tela.requestFullscreen?.()?.catch(() => {}); } catch { /* sem tela cheia */ }

  const eco = (classe, x, y, texto) => {
    const e = el('div', { className: 'qte-eco ' + classe, style: `left:${x * 100}%;top:${y * 100}%;--tempo:${tempo}s` }, texto);
    tela.append(e);
    setTimeout(() => e.remove(), tempo * 1000 + 100);
  };
  const enviar = (evento, ms = tempo * 1000) => qt.acesso.enviar(alvos, { tecla: '', ...evento, tempo: Math.round(ms) });
  const aoTecla = (e) => {
    if (e.key === 'Escape') return; // sai pelo fullscreenchange ou pelo keyup abaixo
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph', 'Dead', 'Unidentified'].includes(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    const tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const x = qtAleatorio();
    const y = qtAleatorio();
    enviar({ tipo: 'tecla', tecla: tecla.slice(0, 20), x, y });
    eco('', x, y, rotuloTecla(tecla));
  };
  const aoSoltar = (e) => { if (e.key === 'Escape') encerrar(); };
  const NS = 'http://www.w3.org/2000/svg';
  const limitar01 = (v) => Math.min(0.97, Math.max(0.03, v));
  let gesto = null;
  const aoPressionar = (e) => {
    if (e.target.closest('.qte-hud') || e.button > 0 || gesto) return;
    tela.setPointerCapture(e.pointerId);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'qte-eco-trilha');
    svg.setAttribute('width', innerWidth);
    svg.setAttribute('height', innerHeight);
    const linha = document.createElementNS(NS, 'polyline');
    svg.append(linha);
    tela.append(svg);
    gesto = { pts: [[e.clientX, e.clientY]], dist: 0, inicio: performance.now(), svg, linha, id: e.pointerId };
  };
  const aoMover = (e) => {
    if (!gesto || e.pointerId !== gesto.id) return;
    const ult = gesto.pts[gesto.pts.length - 1];
    const d = Math.hypot(e.clientX - ult[0], e.clientY - ult[1]);
    if (d < 6) return;
    gesto.dist += d;
    gesto.pts.push([e.clientX, e.clientY]);
    gesto.linha.setAttribute('points', gesto.pts.map((p) => p.join(',')).join(' '));
  };
  const aoSoltarPonteiro = (e) => {
    if (!gesto || e.pointerId !== gesto.id) return;
    const g = gesto;
    gesto = null;
    const [x, y] = [limitar01(g.pts[0][0] / innerWidth), limitar01(g.pts[0][1] / innerHeight)];
    if (e.type === 'pointercancel') { g.svg.remove(); return; }
    if (g.dist < 15) {
      g.svg.remove();
      enviar({ tipo: 'clique', x, y });
      eco('anel', x, y, '');
      return;
    }
    // Reduz a no máximo 50 pontos (sempre mantendo o primeiro e o último), em frações da tela, numa lista simples.
    const alvo = g.pts.length > 50 ? Array.from({ length: 50 }, (_, i) => g.pts[Math.round((i * (g.pts.length - 1)) / 49)]) : g.pts;
    const pontos = alvo.flatMap((p) => [Math.round(limitar01(p[0] / innerWidth) * 10000) / 10000, Math.round(limitar01(p[1] / innerHeight) * 10000) / 10000]);
    const duracao = performance.now() - g.inicio;
    // Tempo para o jogador: o configurado, ou o suficiente para refazer o movimento com folga.
    enviar({ tipo: 'arrastar', x: pontos[0], y: pontos[1], pontos }, Math.max(tempo * 1000, duracao * 1.5 + 1500));
    g.svg.style.setProperty('--tempo', tempo + 's');
    g.svg.classList.add('some');
    setTimeout(() => g.svg.remove(), tempo * 1000 + 200);
  };
  const aoSairTelaCheia = () => { if (!document.fullscreenElement && qt.tela && qt.tela.cheia) encerrar(); };
  document.addEventListener('keydown', aoTecla, true);
  document.addEventListener('keyup', aoSoltar, true);
  tela.addEventListener('pointerdown', aoPressionar);
  tela.addEventListener('pointermove', aoMover);
  tela.addEventListener('pointerup', aoSoltarPonteiro);
  tela.addEventListener('pointercancel', aoSoltarPonteiro);
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement === tela) qt.tela.cheia = true; aoSairTelaCheia(); });
  qt.tela.limpar = () => {
    document.removeEventListener('keydown', aoTecla, true);
    document.removeEventListener('keyup', aoSoltar, true);
  };
  function encerrar() {
    if (!qt.tela) return;
    qt.tela.limpar();
    const t = qt.tela.tela;
    qt.tela = null;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    t.remove();
  }
  qt.tela.encerrar = encerrar;
}

/* ---------- Jogador ---------- */

/* A camada fica dentro do diálogo modal aberto, se houver (o resto da página fica inerte atrás dele e a camada não receberia cliques). */
function qtCamada() {
  let c = $('#qteCamada');
  if (!c) {
    c = el('div', { id: 'qteCamada', className: 'qte-camada' });
    // Enquanto há QTE na tela, nada do que está atrás recebe cliques, toques, rolagem ou menu de contexto.
    for (const tipo of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'auxclick']) {
      c.addEventListener(tipo, (e) => {
        if (e.target === c || e.target.classList?.contains('qte-item')) { e.preventDefault(); }
        e.stopPropagation();
      });
    }
    for (const tipo of ['wheel', 'touchmove']) c.addEventListener(tipo, (e) => e.preventDefault(), { passive: false });
  }
  const modais = [...document.querySelectorAll('dialog[open]')].filter((d) => d.matches(':modal'));
  const destino = modais[modais.length - 1] || document.body;
  if (c.parentElement !== destino) destino.append(c);
  return c;
}

/* Enquanto houver QTE na tela: tira o foco do que estiver ativo e confere de tempos em tempos se um diálogo novo não cobriu a camada. */
function qtTravar() {
  try { document.activeElement?.blur?.(); } catch { /* sem foco */ }
  if (qt.vigia) return;
  qt.vigia = setInterval(() => {
    if (!qt.pendentes.size) { clearInterval(qt.vigia); qt.vigia = 0; return; }
    qtCamada();
  }, 400);
}

function qtReceber(d) {
  if (!d || !['tecla', 'clique', 'arrastar'].includes(d.tipo)) return;
  if (d.tipo === 'arrastar') { qtReceberArrasto(d); return; }
  const tempo = Math.min(60000, Math.max(500, Number(d.tempo) || 3000));
  const x = Math.min(0.94, Math.max(0.06, Number(d.x) || 0.5));
  const y = Math.min(0.9, Math.max(0.1, Number(d.y) || 0.5));
  const item = el('div', { className: 'qte-item', style: `left:${x * 100}%;top:${y * 100}%;--tempo:${tempo}ms` });
  const registro = { item, tecla: d.tecla, tipo: d.tipo, fim: false };
  const terminar = (ok) => {
    if (registro.fim) return;
    registro.fim = true;
    qt.ativos.delete(registro);
    qt.pendentes.delete(registro);
    qtCamada().classList.toggle('ativa', qt.pendentes.size > 0);
    clearTimeout(registro.relogio);
    item.classList.add(ok ? 'acertou' : 'errou');
    setTimeout(() => item.remove(), 500);
    qt.acesso?.resultado(ok, d.tipo);
  };
  if (d.tipo === 'clique') {
    const alvo = el('div', { className: 'qte-alvo', role: 'button', ariaLabel: 'Clique aqui' });
    alvo.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); terminar(true); });
    item.append(el('div', { className: 'qte-rotulo' }, 'Clique!'), alvo);
  } else {
    item.append(el('div', { className: 'qte-rotulo' }, 'Aperte!'), el('div', { className: 'qte-tecla' }, rotuloTecla(String(d.tecla)), el('i')));
    qt.ativos.add(registro);
  }
  registro.relogio = setTimeout(() => terminar(false), tempo);
  qt.pendentes.add(registro);
  registro.terminar = terminar;
  qtCamada().append(item);
  qtCamada().classList.add('ativa');
  qtTravar();
  try { navigator.vibrate?.(120); } catch { /* sem vibração */ }
  if (typeof tocar === 'function') tocar('abrir');
}


/* Arrastar: o jogador deve segurar no ponto inicial e seguir o mesmo caminho até o fim, sem soltar. */
function qtReceberArrasto(d) {
  const L0 = innerWidth;
  const A0 = innerHeight;
  const bruto = Array.isArray(d.pontos) ? d.pontos.map(Number) : [];
  if (bruto.length < 4 || bruto.length > 120 || bruto.length % 2 || bruto.some((v) => !Number.isFinite(v))) return;
  const pts = [];
  for (let i = 0; i < bruto.length; i += 2) pts.push([Math.min(0.98, Math.max(0.02, bruto[i])) * L0, Math.min(0.98, Math.max(0.02, bruto[i + 1])) * A0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  if (total < 20) return;
  const tempo = Math.min(60000, Math.max(800, Number(d.tempo) || 4000));
  const TOL = Math.max(64, 0.07 * Math.min(L0, A0));
  const NS = 'http://www.w3.org/2000/svg';
  const no = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const lista = (p) => p.map((q) => q.join(',')).join(' ');
  const svg = no('svg', { class: 'qte-trilha', width: L0, height: A0 });
  svg.append(
    no('polyline', { points: lista(pts), class: 'qte-trilha-borda' }),
    no('polyline', { points: lista(pts), class: 'qte-trilha-linha' }));
  const feito = no('polyline', { points: '', class: 'qte-trilha-feito' });
  svg.append(feito);
  const fim = pts[pts.length - 1];
  svg.append(no('circle', { cx: fim[0], cy: fim[1], r: 30, class: 'qte-trilha-fim' }), no('circle', { cx: fim[0], cy: fim[1], r: 9, class: 'qte-trilha-ponto' }));
  const fantasma = no('circle', { r: 15, class: 'qte-trilha-fantasma' });
  const mover = no('animateMotion', { dur: `${Math.min(3.2, Math.max(0.8, total / 450))}s`, repeatCount: 'indefinite', path: 'M' + pts.map((p) => p.join(' ')).join(' L') });
  fantasma.append(mover);
  svg.append(fantasma);

  const item = el('div', { className: 'qte-item', style: `left:${pts[0][0]}px;top:${pts[0][1]}px;--tempo:${tempo}ms` });
  const alvo = el('div', { className: 'qte-alvo', role: 'button', ariaLabel: 'Segure aqui e arraste' });
  item.append(el('div', { className: 'qte-rotulo' }, 'Segure e arraste!'), alvo);
  const registro = { item, tipo: 'arrastar', fim: false, limpar: () => svg.remove() };
  let progresso = 0;
  let segurando = false;
  const terminar = (ok) => {
    if (registro.fim) return;
    registro.fim = true;
    qt.pendentes.delete(registro);
    qtCamada().classList.toggle('ativa', qt.pendentes.size > 0);
    clearTimeout(registro.relogio);
    item.classList.add(ok ? 'acertou' : 'errou');
    svg.classList.add(ok ? 'acertou' : 'errou');
    setTimeout(() => { item.remove(); svg.remove(); }, 500);
    qt.acesso?.resultado(ok, 'arrastar');
  };
  const projetar = (px, py) => {
    const de = progresso - 0.05 * total;
    const ate = progresso + 0.3 * total;
    let melhor = { d: Infinity, s: progresso };
    for (let i = 0; i < pts.length - 1; i++) {
      if (cum[i + 1] < de || cum[i] > ate) continue;
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const len2 = vx * vx + vy * vy || 1;
      const t = Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / len2));
      const dist = Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
      if (dist < melhor.d) melhor = { d: dist, s: cum[i] + t * Math.sqrt(len2) };
    }
    return melhor;
  };
  const atualizarFeito = () => {
    const p = [pts[0]];
    for (let i = 1; i < pts.length && cum[i] <= progresso; i++) p.push(pts[i]);
    feito.setAttribute('points', lista(p));
  };
  alvo.style.touchAction = 'none';
  alvo.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (segurando || registro.fim) return;
    segurando = true;
    alvo.classList.add('segurando');
    try { alvo.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  });
  alvo.addEventListener('pointermove', (e) => {
    if (!segurando || registro.fim) return;
    const r = projetar(e.clientX, e.clientY);
    if (r.d > TOL) { terminar(false); return; }
    progresso = Math.max(progresso, r.s);
    atualizarFeito();
    if (progresso >= total - Math.min(50, total * 0.2)) terminar(true);
  });
  const soltou = () => { if (segurando && !registro.fim) terminar(false); };
  alvo.addEventListener('pointerup', soltou);
  alvo.addEventListener('pointercancel', soltou);
  registro.relogio = setTimeout(() => terminar(false), tempo);
  qt.pendentes.add(registro);
  const camada = qtCamada();
  camada.append(svg, item);
  camada.classList.add('ativa');
  qtTravar();
  try { navigator.vibrate?.(120); } catch { /* sem vibração */ }
  if (typeof tocar === 'function') tocar('abrir');
}

/* Teclado: com QTE na tela, nenhuma tecla chega à ficha. Só vale a tecla pedida (F5/F11/F12 seguem livres). */
const TECLAS_LIVRES = ['F5', 'F11', 'F12'];
function qtTeclado(e) {
  if (!qt.pendentes.size || TECLAS_LIVRES.includes(e.key)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.type !== 'keydown' || e.repeat) return;
  const tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const alvo = [...qt.ativos].find((r) => r.tecla === tecla);
  if (alvo) alvo.terminar(true);
}
for (const tipo of ['keydown', 'keyup', 'keypress']) window.addEventListener(tipo, qtTeclado, true);
window.addEventListener('beforeinput', (e) => { if (qt.pendentes.size) e.preventDefault(); }, true);

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarQte(acesso) { qt.acesso = acesso; qtRenderPainel(); },
  sairQte() {
    qt.tela?.encerrar?.();
    qt.acesso = null;
    qt.marcados.clear();
    for (const r of [...qt.pendentes]) { clearTimeout(r.relogio); r.limpar?.(); r.item.remove(); }
    qt.ativos.clear();
    qt.pendentes.clear();
    $('#qteCamada')?.classList.remove('ativa');
    $('#qteCamada')?.replaceChildren();
    $('#painelQte').hidden = true;
  },
  avisoQte(mensagem) { $('#avisoQte').textContent = mensagem; },
  receberQte: qtReceber,
  resultadoQte({ uid, ok, tipo }) {
    const alvo = qt.tela?.resultados;
    if (!alvo) return;
    const linha = el('div', { className: ok ? 'ok' : 'erro' }, `${qtNome(uid)} ${ok ? '✔ acertou' : '✘ errou'} (${({ tecla: 'tecla', arrastar: 'arrastar' }[tipo] || 'clique')})`);
    alvo.append(linha);
    while (alvo.children.length > 8) alvo.firstChild.remove();
    setTimeout(() => linha.remove(), 5000);
  },
});
{
  const antes = window.App.contasMudaram;
  window.App.contasMudaram = () => { antes?.(); qtRenderPainel(); };
}
