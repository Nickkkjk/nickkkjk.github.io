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
  tela.append(el('div', { className: 'qte-hud' }, sair, el('span', {}, `${alvos.length} jogador(es) · ${tempo} s · digite uma tecla ou clique`)), resultados);
  document.body.append(tela);
  qt.tela = { tela, resultados };
  tela.focus();
  try { tela.requestFullscreen?.()?.catch(() => {}); } catch { /* sem tela cheia */ }

  const eco = (classe, x, y, texto) => {
    const e = el('div', { className: 'qte-eco ' + classe, style: `left:${x * 100}%;top:${y * 100}%;--tempo:${tempo}s` }, texto);
    tela.append(e);
    setTimeout(() => e.remove(), tempo * 1000 + 100);
  };
  const enviar = (evento) => qt.acesso.enviar(alvos, { tecla: '', ...evento, tempo: Math.round(tempo * 1000) });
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
  const aoClicar = (e) => {
    if (e.target.closest('.qte-hud')) return;
    const x = Math.min(0.97, Math.max(0.03, e.clientX / innerWidth));
    const y = Math.min(0.97, Math.max(0.03, e.clientY / innerHeight));
    enviar({ tipo: 'clique', x, y });
    eco('anel', x, y, '');
  };
  const aoSairTelaCheia = () => { if (!document.fullscreenElement && qt.tela && qt.tela.cheia) encerrar(); };
  document.addEventListener('keydown', aoTecla, true);
  document.addEventListener('keyup', aoSoltar, true);
  tela.addEventListener('pointerdown', aoClicar);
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

function qtCamada() {
  let c = $('#qteCamada');
  if (!c) { c = el('div', { id: 'qteCamada', className: 'qte-camada' }); document.body.append(c); }
  return c;
}

function qtReceber(d) {
  if (!d || !['tecla', 'clique'].includes(d.tipo)) return;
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
  try { navigator.vibrate?.(120); } catch { /* sem vibração */ }
  if (typeof tocar === 'function') tocar('abrir');
}

document.addEventListener('keydown', (e) => {
  if (!qt.ativos.size || e.repeat) return;
  const tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const alvo = [...qt.ativos].find((r) => r.tecla === tecla);
  if (!alvo) return;
  e.preventDefault();
  e.stopPropagation();
  alvo.terminar(true);
}, true);

/* ---------- Ligação com nuvem.js ---------- */

Object.assign(window.App, {
  entrarQte(acesso) { qt.acesso = acesso; qtRenderPainel(); },
  sairQte() {
    qt.tela?.encerrar?.();
    qt.acesso = null;
    qt.marcados.clear();
    for (const r of [...qt.ativos]) { clearTimeout(r.relogio); r.item.remove(); }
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
    const linha = el('div', { className: ok ? 'ok' : 'erro' }, `${qtNome(uid)} ${ok ? '✔ acertou' : '✘ errou'} (${tipo === 'tecla' ? 'tecla' : 'clique'})`);
    alvo.append(linha);
    while (alvo.children.length > 8) alvo.firstChild.remove();
    setTimeout(() => linha.remove(), 5000);
  },
});
{
  const antes = window.App.contasMudaram;
  window.App.contasMudaram = () => { antes?.(); qtRenderPainel(); };
}
