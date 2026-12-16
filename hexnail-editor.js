'use strict';
/* Editor de cenas do Hex Nail (somente administradores).
   Palco ao vivo (mesmo código do jogo), linha do tempo com keyframes, arrastar/redimensionar com o mouse,
   envio de arquivos locais para prévia e exportação do arquivo da cena (JSON). Usa o que hexnail.js define. */

const heDlg = el('dialog', { id: 'editorHex', ariaLabel: 'Editor de cenas do Hex Nail' });
document.body.append(heDlg);
let he = null; // estado do editor aberto
let heCriado = false;
const heR = {}; // referências de elementos
const HE_CORES_PROP = { x: '#6fa3ff', y: '#6fe0a3', w: '#ffc06f', h: '#ff8f6f', rot: '#c98fff', alpha: '#e6e6e6', vol: '#ff6fc9', dano: '#ff4a4a' };

const heFmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const heItemSel = () => (he.sel === 'arena' ? he.cena.arena : he.cena.elementos.find((e) => e.id === he.sel) || null);
const heArredondar = (v) => Math.round(v * 1000) / 1000;
const heTxt = (v) => (typeof v === 'string' ? v : String(heArredondar(v)));
const HE_ROTULO_REF = { ...HX_PROPS, ini: 'Aparece em (s)', fim: 'Some em (s)' };

function heLimitarProp(prop, v) {
  if (prop === 'alpha' || prop === 'vol') return limitar(v, 0, 1);
  if (prop === 'w' || prop === 'h') return Math.max(1, v);
  if (prop === 'dano' || prop === 'ini' || prop === 'fim') return Math.max(0, v);
  return v;
}

/* Texto digitado -> { v } (número ou expressão válida) ou { erro }. */
function heParseValor(txt, prop) {
  const s = String(txt).trim().replace(/^(-?\d+),(\d+)$/, '$1.$2');
  if (s === '') return { erro: 'Digite um número ou uma expressão.' };
  if (Number.isFinite(Number(s))) return { v: heLimitarProp(prop, Number(s)) };
  const erro = hxValidarExpr(s);
  return erro ? { erro } : { v: s.slice(0, 200) };
}

/* Valor "de verdade" da propriedade no instante atual (texto se for expressão). */
function heBruto(item, prop) {
  const k = item.kf[prop];
  if (!k?.length) return item[prop];
  const ex = k.find((q) => Math.abs(q.t - he.t) < 0.02);
  return ex ? ex.v : hxValor(item, prop, he.t);
}

function heSincVars() {
  const novo = {};
  for (const v of he.cena.variaveis) novo[v.nome] = v.nome in he.vars ? he.vars[v.nome] : hxSortear({ variaveis: [v] })[v.nome];
  he.vars = novo;
}

function heNovoId(base) {
  const slug = base.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'obj';
  let id = slug;
  for (let n = 2; id === 'arena' || he.cena.elementos.some((e) => e.id === id); n++) id = slug + '_' + n;
  return id.slice(0, 40);
}

/* Troca $velho por $novo em todos os valores da cena. */
function heRenomearVar(velho, novo) {
  const re = new RegExp('\\$' + velho + '(?![A-Za-z0-9_])', 'g');
  const troca = (v) => (typeof v === 'string' ? v.replace(re, '$' + novo) : v);
  for (const it of [he.cena.arena, ...he.cena.elementos]) {
    for (const p of [...HX_PROPS_REF]) if (p in it) it[p] = troca(it[p]);
    for (const ks of Object.values(it.kf)) for (const k of ks) k.v = troca(k.v);
  }
}

function heUsosVar(nome) {
  const re = new RegExp('\\$' + nome + '(?![A-Za-z0-9_])');
  let n = 0;
  const conta = (v) => { if (typeof v === 'string' && re.test(v)) n++; };
  for (const it of [he.cena.arena, ...he.cena.elementos]) {
    for (const p of HX_PROPS_REF) if (p in it) conta(it[p]);
    for (const ks of Object.values(it.kf)) for (const k of ks) conta(k.v);
  }
  return n;
}

function heNovaCena() {
  return hxNormalizar({ nome: 'Nova cena', duracao: 20, vida: 20, elementos: [] });
}

function heNovoEstado(cena = heNovaCena()) {
  if (he) heLiberar();
  he = { vars: hxSortear(cena), snap: true, passo: 0.1, loop: false, grade: false, keySel: null, ajuda: null, cena, t: 0, tocando: false, sel: 'arena', prop: 'x', locais: new Map(), base: '', idCena: '', desfazer: [], sujo: false, palco: null, raf: 0, ultimo: 0, arrasto: null };
}

function heLiberar() {
  cancelAnimationFrame(he.raf);
  hxParar(he.palco);
  for (const l of he.locais.values()) URL.revokeObjectURL(l.url);
}

/* ---------- Abrir / fechar ---------- */

function hxEditorAbrir() {
  if (!mg.acesso?.ehAdmin) return;
  if (!heCriado) heMontar();
  if (!he) heNovoEstado();
  if (!heDlg.open) heDlg.showModal();
  heReconstruir();
  heListaCenas();
  he.raf = requestAnimationFrame(heQuadro);
}

async function heFechar(forcar = false) {
  if (he?.sujo && !forcar && !(await confirmar('Há alterações que não foram exportadas. Fechar mesmo assim?', 'Descartar'))) return;
  if (he) { heLiberar(); he = null; }
  if (heDlg.open) heDlg.close();
}

/* ---------- Edição ---------- */

function heGuardar() {
  he.desfazer.push(JSON.stringify(he.cena));
  if (he.desfazer.length > 80) he.desfazer.shift();
  he.sujo = true;
}

function heDesfazer() {
  const ultimo = he.desfazer.pop();
  if (!ultimo) return;
  he.cena = hxNormalizar(JSON.parse(ultimo));
  if (!heItemSel()) he.sel = 'arena';
  heReconstruir();
}

/* Valor da propriedade: se ela tem keyframes, grava (ou cria) um keyframe no instante atual; senão muda o valor fixo. */
function heDefinir(item, prop, v) {
  const k = item.kf[prop];
  if (k?.length) {
    const t = heArredondar(he.t);
    const ex = k.find((q) => Math.abs(q.t - t) < 0.02);
    if (ex) ex.v = v; else { k.push({ t, v, e: 'linear' }); k.sort((a, b) => a.t - b.t); }
  } else item[prop] = v;
  he.sujo = true;
}

function heAnimar(item, prop) {
  heGuardar();
  const bruto = heBruto(item, prop);
  const atual = typeof bruto === 'string' ? bruto : hxValor(item, prop, he.t);
  const t = heArredondar(he.t);
  if (!item.kf[prop]?.length) {
    item.kf[prop] = t > 0.02 ? [{ t: 0, v: item[prop], e: 'linear' }] : [];
  }
  const k = item.kf[prop];
  const ex = k.find((q) => Math.abs(q.t - t) < 0.02);
  if (ex) ex.v = atual; else { k.push({ t, v: atual, e: 'linear' }); k.sort((a, b) => a.t - b.t); }
  he.prop = prop;
  heRenderPainel();
  heRenderTempo();
}

function heAdicionar(tipo) {
  heGuardar();
  const n = he.cena.elementos.length + 1;
  const item = hxNormalizarItem({
    id: heNovoId(tipo + '_' + n), nome: { imagem: 'Imagem', hitbox: 'Hitbox', som: 'Som' }[tipo] + ' ' + n, ini: heArredondar(he.t), fim: 9999,
    x: HX_W / 2, y: HX_H / 2, w: tipo === 'imagem' ? 150 : 80, h: tipo === 'imagem' ? 150 : 80,
  }, tipo, n);
  item.fim = he.cena.duracao;
  he.cena.elementos.push(item);
  he.sel = item.id;
  he.prop = 'x';
  heReconstruir();
}

function heRemover() {
  if (he.sel === 'arena') return;
  heGuardar();
  he.cena.elementos = he.cena.elementos.filter((e) => e.id !== he.sel);
  he.sel = 'arena';
  heReconstruir();
}

function heDuplicar() {
  const it = heItemSel();
  if (!it || it.tipo === 'arena') return;
  heGuardar();
  const copia = hxNormalizarItem({ ...JSON.parse(JSON.stringify(it)), id: heNovoId(it.id + '_copia'), nome: it.nome + ' (cópia)' }, it.tipo, 0);
  he.cena.elementos.push(copia);
  he.sel = copia.id;
  heReconstruir();
}

function heMover(passo) {
  const l = he.cena.elementos;
  const i = l.findIndex((e) => e.id === he.sel);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= l.length) return;
  heGuardar();
  [l[i], l[j]] = [l[j], l[i]];
  heReconstruir();
}

/* ---------- Palco ---------- */

function heUrlDe(item) {
  if (!item.arquivo) return '';
  return he.locais.get(item.arquivo)?.url || (he.base ? hxUrlSegura(he.base, item.arquivo) : '');
}

/* Refaz o palco, o painel e a linha do tempo (quando algo estrutural muda). */
function heReconstruir() {
  heSincVars();
  hxDefinirCtx(he.cena, he.vars);
  hxParar(he.palco);
  he.palco = hxMontarPalco(he.cena, { urlDe: heUrlDe, editor: true });
  he.selecao = el('div', { className: 'he-selecao' }, el('i', { className: 'he-alca' }));
  he.palco.quadro.append(he.selecao);
  he.palco.quadro.classList.toggle('he-com-grade', he.grade);
  heR.palcoCaixa.replaceChildren(he.palco.raiz);
  hxEscalar(he.palco);
  heRenderTopo();
  heRenderLista();
  heRenderVars();
  heRenderPainel();
  heRenderTempo();
  heAtualizar(true);
}

function heAtualizar(seek = false) {
  if (!he.palco) return;
  hxDefinirCtx(he.cena, he.vars);
  hxAtualizarPalco(he.palco, he.t, he.tocando, seek, volumeDe('minigames'));
  const it = heItemSel();
  const sel = he.selecao;
  if (it && sel) {
    const w = Math.max(4, hxValor(it, 'w', he.t));
    const h = Math.max(4, hxValor(it, 'h', he.t));
    const visivel = hxAtivo(it, he.t);
    sel.style.display = visivel && it.tipo !== 'som' ? '' : 'none';
    sel.style.width = w + 'px';
    sel.style.height = h + 'px';
    sel.style.transform = `translate(${hxValor(it, 'x', he.t) - w / 2}px, ${hxValor(it, 'y', he.t) - h / 2}px) rotate(${it.tipo === 'arena' ? 0 : hxValor(it, 'rot', he.t)}deg)`;
  }
  heR.relogio.textContent = `${heFmt(he.t)} / ${heFmt(he.cena.duracao)}`;
  heR.tempo.value = he.t;
  if (document.activeElement !== heR.tempoNum) heR.tempoNum.value = heArredondar(he.t);
  heR.cabeca.style.left = (he.t / he.cena.duracao) * 100 + '%';
  heValoresPainel();
}

function heQuadro(agora) {
  if (!he) return;
  he.raf = requestAnimationFrame(heQuadro);
  if (!heDlg.open || sessao) return; // pausa enquanto o teste está aberto
  if (he.tocando) {
    he.t += Math.min(0.05, (agora - (he.ultimo || agora)) / 1000);
    if (he.t >= he.cena.duracao) { if (he.loop) { he.t = 0; heAtualizar(true); } else { he.t = he.cena.duracao; heTocar(false); } }
    heAtualizar();
  }
  he.ultimo = agora;
}

function heTocar(sim) {
  he.tocando = sim;
  he.ultimo = 0;
  heR.tocar.textContent = sim ? '⏸' : '▶';
  if (sim && he.t >= he.cena.duracao) he.t = 0;
  heAtualizar(true);
}

function heIrPara(t) {
  he.t = limitar(t, 0, he.cena.duracao);
  heAtualizar(true);
}

/* Vai ao keyframe anterior (-1) ou seguinte (+1) do objeto selecionado (soProp: só da propriedade selecionada). */
function heSaltarKey(dir, soProp) {
  const it = heItemSel();
  if (!it) return;
  const tempos = [];
  for (const [prop, ks] of Object.entries(it.kf)) if (!soProp || prop === he.prop) for (const k of ks) tempos.push(k.t);
  const alvo = dir < 0 ? tempos.filter((t) => t < he.t - 0.004).sort((a, b) => b - a)[0] : tempos.filter((t) => t > he.t + 0.004).sort((a, b) => a - b)[0];
  if (alvo === undefined) return;
  he.tocando = false;
  heR.tocar.textContent = '▶';
  heIrPara(alvo);
}

/* Ímã da linha do tempo: gruda na grade, no cursor e nos keyframes/barras próximos (Alt segura o ímã). */
function heImã(t, ev) {
  if (!he.snap || ev?.altKey) return t;
  const limite = he.cena.duracao * 0.008;
  let melhor = null;
  const pontos = [he.t];
  for (const it of [he.cena.arena, ...he.cena.elementos]) {
    for (const ks of Object.values(it.kf)) for (const k of ks) pontos.push(k.t);
    if (it.tipo !== 'arena') pontos.push(hxInicio(it), Math.min(hxTermino(it), he.cena.duracao));
  }
  for (const p of pontos) if (Math.abs(p - t) <= limite && (melhor === null || Math.abs(p - t) < Math.abs(melhor - t))) melhor = p;
  return melhor !== null ? melhor : Math.round(t / he.passo) * he.passo;
}

/* ---------- Arrastar no palco ---------- */

function hePonteiro(e) {
  const r = he.palco.raiz.getBoundingClientRect();
  const k = he.palco.k || 1;
  return { x: (e.clientX - (r.left + r.width / 2)) / k + HX_W / 2, y: (e.clientY - (r.top + r.height / 2)) / k + HX_H / 2 };
}

function hePalcoPressionou(e) {
  if (e.button !== 0) return;
  const p = hePonteiro(e);
  if (e.target.closest('.he-alca')) {
    const it = heItemSel();
    heGuardar();
    he.arrasto = { modo: 'tamanho', it, p0: p, w0: hxValor(it, 'w', he.t), h0: hxValor(it, 'h', he.t) };
  } else {
    const no = e.target.closest('.hx-item');
    const id = no ? no.dataset.id : e.target.closest('.hx-arena') ? 'arena' : null;
    if (!id) return;
    if (he.sel !== id) { he.sel = id; heRenderLista(); heRenderPainel(); heRenderTempo(); }
    const it = heItemSel();
    heGuardar();
    he.arrasto = { modo: 'mover', it, p0: p, x0: hxValor(it, 'x', he.t), y0: hxValor(it, 'y', he.t) };
  }
  heR.palcoCaixa.setPointerCapture(e.pointerId);
  e.preventDefault();
}

function hePalcoMoveu(e) {
  const a = he?.arrasto;
  if (!a) return;
  const p = hePonteiro(e);
  const passo = e.altKey ? 1 : e.shiftKey ? 10 : 1;
  const ajusta = (v) => (e.shiftKey ? Math.round(v / 10) * 10 : Math.round(v * passo) / passo);
  if (a.modo === 'mover') {
    heDefinir(a.it, 'x', ajusta(a.x0 + p.x - a.p0.x));
    heDefinir(a.it, 'y', ajusta(a.y0 + p.y - a.p0.y));
  } else {
    heDefinir(a.it, 'w', Math.max(4, ajusta(a.w0 + 2 * (p.x - a.p0.x))));
    heDefinir(a.it, 'h', Math.max(4, ajusta(a.h0 + 2 * (p.y - a.p0.y))));
  }
  heAtualizar();
  heRenderTempo();
}

function hePalcoSoltou() { he.arrasto = null; }

/* ---------- Interface ---------- */

function heCampoNumero(rotulo, valor, aoMudar, props = {}) {
  const i = el('input', { type: 'number', value: valor, step: 'any', ...props });
  i.addEventListener('change', () => { if (i.value === '') { i.value = valor; return; } aoMudar(Number(i.value)); });
  return { no: el('label', { className: 'he-campo' }, el('span', {}, rotulo), i), input: i };
}

function heCampoExpr(rotulo, bruto, aoMudar, prop) {
  const i = el('input', { type: 'text', inputMode: 'decimal', value: heTxt(bruto), className: typeof bruto === 'string' ? 'expr' : '' });
  i.addEventListener('change', () => {
    const r = heParseValor(i.value, prop);
    if (r.erro) { avisar(r.erro); i.value = heTxt(bruto); return; }
    aoMudar(r.v);
  });
  return { no: el('label', { className: 'he-campo' }, el('span', {}, rotulo), i), input: i };
}

function heRenderTopo() {
  const c = he.cena;
  heR.nome.value = c.nome;
  heR.duracao.value = c.duracao;
  heR.vida.value = c.vida;
  heR.vel.value = c.velocidade;
  heR.invul.value = c.invul;
  heR.tempo.max = c.duracao;
}

function heRenderLista() {
  const linhas = [['arena', 'Arena (área do jogador)', 'arena']];
  he.cena.elementos.forEach((e) => linhas.push([e.id, e.nome, e.tipo]));
  const icone = { arena: '▢', imagem: '🖼', hitbox: '⬛', som: '♪' };
  heR.lista.replaceChildren(...linhas.map(([id, nome, tipo]) => el('button', {
    type: 'button', className: 'he-item' + (id === he.sel ? ' sel' : ''), onclick: () => { he.sel = id; heRenderLista(); heRenderPainel(); heRenderTempo(); heAtualizar(); },
  }, el('span', {}, icone[tipo]), el('b', {}, nome))));
}

function heRenderPainel() {
  const it = heItemSel();
  const caixa = heR.painel;
  if (!it) { caixa.replaceChildren(); return; }
  const arena = it.tipo === 'arena';
  const partes = [];
  const salvar = (fn) => { heGuardar(); fn(); };
  // Nome e ações
  const nome = el('input', { type: 'text', value: it.nome, maxLength: 60 });
  nome.addEventListener('change', () => { salvar(() => { it.nome = nome.value; }); heRenderLista(); heRenderTempo(); });
  partes.push(el('label', { className: 'he-campo largo' }, el('span', {}, 'Nome'), nome));
  partes.push(el('small', { className: 'dica' }, `Para copiar atributos deste objeto em outro, use  @${arena ? 'arena' : it.id}.x  (ou y, w, h, rot, alpha, vol, dano).`));
  if (!arena) {
    partes.push(el('div', { className: 'he-acoes' },
      el('button', { type: 'button', onclick: () => heMover(-1), title: 'Mais para o fundo da lista' }, '▲'),
      el('button', { type: 'button', onclick: () => heMover(1), title: 'Mais para o fim da lista' }, '▼'),
      el('button', { type: 'button', onclick: heDuplicar, title: 'Ctrl+D' }, 'Duplicar'),
      el('button', { type: 'button', onclick: heCentralizar, title: 'Põe o objeto no centro da arena (neste instante)' }, 'Centralizar'),
      el('button', { type: 'button', className: 'perigo', onclick: heRemover }, 'Excluir')));
    // Arquivo
    if (it.tipo !== 'hitbox') {
      const arq = el('input', { type: 'text', value: it.arquivo, placeholder: it.tipo === 'som' ? 'som.mp3' : 'imagem.webp / video.webm', maxLength: 190 });
      arq.addEventListener('change', () => {
        salvar(() => { it.arquivo = hxArquivoSeguro(arq.value.trim()) ? arq.value.trim() : ''; });
        heReconstruir();
      });
      const escolher = el('input', { type: 'file', accept: it.tipo === 'som' ? 'audio/*' : 'image/*,video/*', hidden: true });
      escolher.addEventListener('change', () => {
        const f = escolher.files[0];
        if (!f) return;
        const antigo = he.locais.get(f.name);
        if (antigo) URL.revokeObjectURL(antigo.url);
        he.locais.set(f.name, { url: URL.createObjectURL(f), file: f });
        salvar(() => { it.arquivo = hxArquivoSeguro(f.name) ? f.name : ''; });
        heReconstruir();
      });
      partes.push(el('div', { className: 'he-campo largo' }, el('span', {}, `Arquivo (${it.tipo === 'som' ? 'mp3, ogg, wav…' : 'png, gif, webp, apng, webm, mp4…'})`),
        el('div', { className: 'he-linha' }, arq, el('button', { type: 'button', onclick: () => escolher.click() }, 'Escolher…'), escolher),
        el('small', { className: 'dica' }, 'O arquivo escolhido só serve para a prévia: depois, ponha-o na pasta da cena no site, com este mesmo nome.')));
    }
    const ini = heCampoExpr('Aparece em (s)', it.ini, (v) => { salvar(() => { it.ini = v; if (typeof v === 'number' && typeof it.fim === 'number') it.fim = Math.max(v, it.fim); }); heRenderPainel(); heRenderTempo(); heAtualizar(true); }, 'ini');
    const fim = heCampoExpr('Some em (s)', typeof it.fim === 'number' ? Math.min(it.fim, he.cena.duracao) : it.fim, (v) => { salvar(() => { it.fim = typeof v === 'number' && typeof it.ini === 'number' ? Math.max(it.ini, v) : v; }); heRenderPainel(); heRenderTempo(); heAtualizar(true); }, 'fim');
    partes.push(el('div', { className: 'he-grade' }, ini.no, fim.no));
    const sel = (rotulo, valor, opcoes, aoMudar) => {
      const s = el('select', {}, ...opcoes.map(([v, r]) => el('option', { value: v }, r)));
      s.value = valor;
      s.addEventListener('change', () => { salvar(() => aoMudar(s.value)); heReconstruir(); });
      return el('label', { className: 'he-campo' }, el('span', {}, rotulo), s);
    };
    const marca = (rotulo, valor, aoMudar) => {
      const c = el('input', { type: 'checkbox', checked: valor });
      c.addEventListener('change', () => { salvar(() => aoMudar(c.checked)); heReconstruir(); });
      return el('label', { className: 'he-marca' }, c, rotulo);
    };
    if (it.tipo !== 'hitbox') partes.push(marca(it.tipo === 'som' ? 'Repetir o som' : 'Repetir (vídeo/som)', it.loop, (v) => { it.loop = v; }));
    if (it.tipo !== 'som') {
      partes.push(sel('Camada', it.camada, [['frente', 'Na frente da alma'], ['fundo', 'Atrás da alma']], (v) => { it.camada = v; }));
      partes.push(sel('Colisão', it.hit, it.tipo === 'hitbox'
        ? [['dano', 'Causa dano'], ['solido', 'Sólida (não atravessa, sem dano)'], ['nenhuma', 'Nenhuma']]
        : [['nenhuma', 'Nenhuma (só visual)'], ['dano', 'Causa dano'], ['solido', 'Sólida (não atravessa, sem dano)']], (v) => { it.hit = v; }));
      if (it.hit !== 'nenhuma') {
        partes.push(sel('Forma da colisão', it.forma, [['retangulo', 'Retângulo'], ['elipse', 'Elipse / círculo']], (v) => { it.forma = v; }));
        if (it.tipo === 'imagem') {
          const esc = heCampoNumero('Tamanho da colisão (%)', Math.round(it.hitEsc * 100), (v) => { salvar(() => { it.hitEsc = limitar(v / 100, 0.05, 3); }); }, { min: 5, max: 300 });
          partes.push(esc.no);
        }
      }
      if (it.tipo === 'hitbox') {
        const cor = el('input', { type: 'color', value: it.cor });
        cor.addEventListener('change', () => { salvar(() => { it.cor = cor.value; }); heAtualizar(); });
        partes.push(el('label', { className: 'he-campo' }, el('span', {}, 'Cor (do dano)'), cor));
        partes.push(marca('Mostrar a hitbox na tela', it.visivel, (v) => { it.visivel = v; }));
      }
    }
  }
  // Propriedades animáveis
  const props = hxPropsDe(it);
  partes.push(el('h4', {}, 'Valores no instante atual'));
  partes.push(el('small', { className: 'dica' }, 'Cada valor aceita número ou expressão (ƒ): variáveis aleatórias ($sorte), atributos de outro objeto (@obj.x), t (tempo) e contas.'));
  heR.entradas = {};
  const aplicarExpr = (prop, texto) => {
    heGuardar();
    heDefinir(it, prop, texto);
    heAtualizar(true);
    heRenderTempo();
    heRenderPainel();
  };
  for (const prop of props) {
    const k = it.kf[prop]?.length;
    const bruto = heBruto(it, prop);
    const entrada = el('input', { type: 'text', inputMode: 'decimal', value: heTxt(bruto), className: typeof bruto === 'string' ? 'expr' : '' });
    entrada.addEventListener('change', () => {
      const r = heParseValor(entrada.value, prop);
      if (r.erro) { avisar(r.erro); entrada.value = heTxt(heBruto(it, prop)); return; }
      heGuardar();
      heDefinir(it, prop, r.v);
      entrada.classList.toggle('expr', typeof r.v === 'string');
      heAtualizar(true);
      heRenderTempo();
      if (he.prop === prop) heRenderKeys();
    });
    heR.entradas[prop] = entrada;
    partes.push(el('div', { className: 'he-prop' + (he.prop === prop ? ' sel' : '') },
      el('button', { type: 'button', className: 'he-nome-prop', style: `border-left-color:${HE_CORES_PROP[prop]}`, onclick: () => { he.prop = prop; heRenderPainel(); } }, HX_PROPS[prop]),
      entrada,
      el('button', { type: 'button', className: 'he-key' + (typeof bruto === 'string' ? ' ativo' : ''), title: 'Usar variável, copiar de outro objeto ou escrever uma expressão', onclick: () => { he.ajuda = he.ajuda === prop ? null : prop; heRenderPainel(); } }, 'ƒ'),
      el('button', { type: 'button', className: 'he-key' + (k ? ' ativo' : ''), title: 'Criar keyframe neste instante (anima a propriedade) · tecla K', onclick: () => heAnimar(it, prop) }, '◆'),
      el('small', {}, k ? `${k} key` : 'fixo')));
    if (he.ajuda === prop) {
      const outros = [['arena', 'Arena'], ...he.cena.elementos.filter((e) => e.id !== it.id).map((e) => [e.id, e.nome])];
      const selVar = el('select', {}, el('option', { value: '' }, he.cena.variaveis.length ? 'Usar variável…' : '(sem variáveis)'), ...he.cena.variaveis.map((v) => el('option', { value: v.nome }, `$${v.nome}  (agora ${heTxt(he.vars[v.nome] ?? 0)})`)));
      selVar.addEventListener('change', () => { if (selVar.value) aplicarExpr(prop, '$' + selVar.value); });
      const selObj = el('select', {}, ...outros.map(([id, n]) => el('option', { value: id }, n)));
      const selAtr = el('select', {}, ...HX_PROPS_REF.map((p) => el('option', { value: p }, HE_ROTULO_REF[p])));
      selAtr.value = prop;
      partes.push(el('div', { className: 'he-ajuda' },
        selVar,
        el('div', { className: 'he-linha' }, selObj, selAtr, el('button', { type: 'button', onclick: () => aplicarExpr(prop, `@${selObj.value}.${selAtr.value}`) }, 'Copiar')),
        el('small', { className: 'dica' }, 'Exemplos: $sorte * 2 + 100  ·  @prego.x + 40  ·  640 + sin(t * 3) * 200  ·  lim($vel, 50, 300). Funções: sin cos abs min max round floor ceil sqrt sinal lim.')));
    }
  }
  const outrosObj = [['arena', 'Arena'], ...he.cena.elementos.filter((e) => e.id !== it.id).map((e) => [e.id, e.nome])];
  if (outrosObj.length) {
    const alvo = el('select', {}, ...outrosObj.map(([id, n]) => el('option', { value: id }, n)));
    const marcas = props.map((p) => { const c = el('input', { type: 'checkbox', checked: ['x', 'y'].includes(p), value: p }); return el('label', { className: 'he-marca' }, c, HX_PROPS[p]); });
    partes.push(el('h4', {}, 'Seguir outro objeto'));
    partes.push(el('div', { className: 'he-seguir' }, alvo, el('div', { className: 'he-marcas' }, ...marcas),
      el('button', { type: 'button', onclick: () => {
        const sel = marcas.map((m) => m.querySelector('input')).filter((c) => c.checked).map((c) => c.value);
        if (!sel.length) { avisar('Marque ao menos um atributo para copiar.'); return; }
        heGuardar();
        for (const p of sel) { delete it.kf[p]; it[p] = `@${alvo.value}.${p}`; }
        heReconstruir();
      } }, 'Copiar atributos marcados'),
      el('small', { className: 'dica' }, 'O objeto passa a copiar, a todo instante, os atributos marcados do outro (apaga os keyframes deles). Depois dá para somar um deslocamento, ex.: @arena.x + 100.')));
  }
  heR.keys = el('div', { className: 'he-keys' });
  partes.push(heR.keys);
  caixa.replaceChildren(...partes);
  heRenderKeys();
}

/* Atualiza os números do painel enquanto o tempo passa (sem recriar os campos). */
function heValoresPainel() {
  const it = heItemSel();
  if (!it || !heR.entradas) return;
  for (const [prop, entrada] of Object.entries(heR.entradas)) {
    if (document.activeElement !== entrada) {
      const bruto = heBruto(it, prop);
      entrada.value = heTxt(typeof bruto === 'string' ? bruto : hxValor(it, prop, he.t));
      entrada.classList.toggle('expr', typeof bruto === 'string');
    }
  }
}

function heRenderKeys() {
  const it = heItemSel();
  if (!it || !heR.keys) return;
  const prop = hxPropsDe(it).includes(he.prop) ? he.prop : hxPropsDe(it)[0];
  he.prop = prop;
  const lista = it.kf[prop] || [];
  if (!lista.length) { heR.keys.replaceChildren(el('p', { className: 'dica' }, `${HX_PROPS[prop]} é fixo. Vá até o instante desejado na linha do tempo e clique em ◆ para animar.`)); return; }
  heR.keys.replaceChildren(el('h4', {}, `Keyframes de ${HX_PROPS[prop]}`), ...lista.map((k, i) => {
    const t = el('input', { type: 'number', step: 0.05, min: 0, value: k.t });
    const v = el('input', { type: 'text', inputMode: 'decimal', value: heTxt(k.v), className: typeof k.v === 'string' ? 'expr' : '' });
    const e = el('select', {}, ...Object.entries(HX_ROTULO_FACILIDADE).map(([id, r]) => el('option', { value: id }, r)));
    e.value = k.e;
    t.addEventListener('change', () => { heGuardar(); k.t = Math.max(0, Number(t.value) || 0); lista.sort((a, b) => a.t - b.t); heRenderKeys(); heRenderTempo(); heAtualizar(true); });
    v.addEventListener('change', () => {
      const r = heParseValor(v.value, prop);
      if (r.erro) { avisar(r.erro); v.value = heTxt(k.v); return; }
      heGuardar(); k.v = r.v; v.classList.toggle('expr', typeof r.v === 'string'); heAtualizar(true);
    });
    e.addEventListener('change', () => { heGuardar(); k.e = e.value; heAtualizar(true); });
    return el('div', { className: 'he-key-linha' + (k === he.keySel ? ' sel' : '') }, t, v, e,
      el('button', { type: 'button', title: 'Ir para este instante', onclick: () => { he.keySel = k; heIrPara(k.t); heRenderTempo(); } }, '⌖'),
      el('button', { type: 'button', className: 'perigo', title: 'Remover keyframe', onclick: () => { heGuardar(); if (he.keySel === k) he.keySel = null; lista.splice(i, 1); if (!lista.length) delete it.kf[prop]; heRenderPainel(); heRenderTempo(); heAtualizar(true); } }, '✕'));
  }));
}

function heCentralizar() {
  const it = heItemSel();
  if (!it || it.tipo === 'arena') return;
  heGuardar();
  heDefinir(it, 'x', heArredondar(hxValor(he.cena.arena, 'x', he.t)));
  heDefinir(it, 'y', heArredondar(hxValor(he.cena.arena, 'y', he.t)));
  heRenderPainel();
  heRenderTempo();
  heAtualizar(true);
}

/* ---------- Variáveis aleatórias ---------- */

function heRenderVars() {
  const c = he.cena;
  const num = (valor, aoMudar) => {
    const i = el('input', { type: 'number', step: 'any', value: valor });
    i.addEventListener('change', () => { if (i.value === '') { i.value = valor; return; } aoMudar(Number(i.value)); });
    return i;
  };
  const resortear = (v) => { he.vars[v.nome] = hxSortear({ variaveis: [v] })[v.nome]; };
  const linhas = c.variaveis.map((v, idx) => {
    const nome = el('input', { type: 'text', value: v.nome, maxLength: 30, title: 'Letras, números e _. Use como $' + v.nome });
    nome.addEventListener('change', () => {
      const novo = nome.value.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1');
      if (!novo || HX_RESERVADOS.has(novo) || c.variaveis.some((q, j) => j !== idx && q.nome === novo)) { avisar('Nome inválido ou já usado (t, pi e nomes de funções são reservados).'); nome.value = v.nome; return; }
      heGuardar();
      heRenomearVar(v.nome, novo);
      he.vars[novo] = he.vars[v.nome];
      delete he.vars[v.nome];
      v.nome = novo;
      heRenderVars(); heRenderPainel(); heRenderTempo(); heAtualizar(true);
    });
    const min = num(v.min, (n) => { heGuardar(); v.min = n; if (v.min > v.max) [v.min, v.max] = [v.max, v.min]; resortear(v); heRenderVars(); heRenderPainel(); heAtualizar(true); });
    const max = num(v.max, (n) => { heGuardar(); v.max = n; if (v.min > v.max) [v.min, v.max] = [v.max, v.min]; resortear(v); heRenderVars(); heRenderPainel(); heAtualizar(true); });
    const inteiro = el('input', { type: 'checkbox', checked: v.inteiro, title: 'Só números inteiros' });
    inteiro.addEventListener('change', () => { heGuardar(); v.inteiro = inteiro.checked; resortear(v); heRenderVars(); heRenderPainel(); heAtualizar(true); });
    const re = el('button', { type: 'button', title: 'Sortear só esta variável de novo', onclick: () => { resortear(v); heRenderVars(); heRenderPainel(); heAtualizar(true); } }, '🎲');
    const del = el('button', { type: 'button', className: 'perigo', title: 'Excluir variável', onclick: async () => {
      const usos = heUsosVar(v.nome);
      if (usos && !(await confirmar(`$${v.nome} é usada em ${usos} valor(es). Eles passarão a valer 0. Excluir mesmo assim?`, 'Excluir'))) return;
      heGuardar();
      c.variaveis.splice(idx, 1);
      delete he.vars[v.nome];
      heRenderVars(); heRenderPainel(); heAtualizar(true);
    } }, '✕');
    return el('div', { className: 'he-var' }, nome, min, max, inteiro, el('b', { className: 'he-var-valor', title: 'Valor sorteado para a prévia' }, heTxt(he.vars[v.nome] ?? 0)), re, del);
  });
  heR.vars.replaceChildren(
    el('summary', {}, `Variáveis aleatórias (${c.variaveis.length})`),
    el('div', { className: 'he-vars-corpo' },
      c.variaveis.length ? el('div', { className: 'he-var cab' }, el('span', {}, 'Nome'), el('span', {}, 'Mín.'), el('span', {}, 'Máx.'), el('span', {}, 'Int.'), el('span', {}, 'Agora')) : el('small', { className: 'dica' }, 'Uma variável é um número sorteado entre um mínimo e um máximo (inteiro ou com vírgula). Use-a em qualquer valor como $nome. No jogo ela é sorteada de novo a cada tentativa da cena.'),
      ...linhas,
      el('div', { className: 'he-acoes' },
        el('button', { type: 'button', onclick: () => {
          heGuardar();
          let n = 1;
          while (c.variaveis.some((q) => q.nome === 'sorte' + (n > 1 ? n : ''))) n++;
          const v = { nome: 'sorte' + (n > 1 ? n : ''), min: 0, max: 100, inteiro: true };
          c.variaveis.push(v);
          he.vars[v.nome] = hxSortear({ variaveis: [v] })[v.nome];
          heRenderVars(); heRenderPainel();
        } }, '+ Variável'),
        el('button', { type: 'button', onclick: () => { he.vars = hxSortear(c); heRenderVars(); heRenderPainel(); heAtualizar(true); }, title: 'Sorteia tudo de novo para ver outra versão da cena' }, '🎲 Sortear tudo'))));
}

/* ---------- Linha do tempo ---------- */

function heRenderTempo() {
  const dur = he.cena.duracao;
  const linhas = [{ id: 'arena', item: he.cena.arena, nome: 'Arena' }, ...he.cena.elementos.map((e) => ({ id: e.id, item: e, nome: e.nome }))];
  const pct = (t) => (limitar(t, 0, dur) / dur) * 100 + '%';
  heR.trilhas.replaceChildren(...linhas.map((l) => {
    const it = l.item;
    const sel = l.id === he.sel;
    const trilha = el('div', { className: 'he-trilha' });
    if (it.tipo !== 'arena') {
      const ini = Math.min(hxInicio(it), dur);
      const fim = Math.min(hxTermino(it), dur);
      const barra = el('div', { className: 'he-barra tipo-' + it.tipo, style: `left:${pct(ini)};width:${((fim - ini) / dur) * 100}%` },
        el('i', { className: 'borda e' }), el('i', { className: 'borda d' }));
      barra.addEventListener('pointerdown', (e) => heArrastarBarra(e, it, barra, trilha, e.target.classList.contains('e') ? 'ini' : e.target.classList.contains('d') ? 'fim' : 'tudo'));
      trilha.append(barra);
    }
    for (const [prop, ks] of Object.entries(it.kf)) {
      ks.forEach((k, i) => {
        const d = el('i', { className: 'he-diamante' + (sel && prop === he.prop ? ' foco' : '') + (k === he.keySel ? ' escolhido' : ''), title: `${HX_PROPS[prop]} · ${k.t}s`, style: `left:${pct(k.t)};background:${HE_CORES_PROP[prop]}` });
        d.addEventListener('pointerdown', (e) => heArrastarKey(e, it, prop, k, trilha));
        trilha.append(d);
      });
    }
    const linha = el('div', { className: 'he-linha-tempo' + (sel ? ' sel' : '') },
      el('button', { type: 'button', className: 'he-rotulo', onclick: () => { he.sel = l.id; heRenderLista(); heRenderPainel(); heRenderTempo(); heAtualizar(); } }, l.nome),
      trilha);
    return linha;
  }));
  heR.cabeca.style.left = pct(he.t);
  heR.tempo.max = dur;
}

function heTempoDoPonteiro(e, trilha) {
  const r = trilha.getBoundingClientRect();
  return limitar(((e.clientX - r.left) / r.width) * he.cena.duracao, 0, he.cena.duracao);
}

function heArrastar(e, aoMover, aoSoltar) {
  e.preventDefault();
  e.stopPropagation();
  heGuardar();
  const x0 = e.clientX;
  let moveu = false;
  const mover = (ev) => { if (!moveu && Math.abs(ev.clientX - x0) < 3) return; moveu = true; aoMover(ev); };
  const fim = () => {
    document.removeEventListener('pointermove', mover);
    document.removeEventListener('pointerup', fim);
    if (!moveu) he.desfazer.pop(); // foi só um clique: nada a desfazer
    aoSoltar?.(moveu);
    heRenderPainel(); heRenderTempo(); heAtualizar(true);
  };
  document.addEventListener('pointermove', mover);
  document.addEventListener('pointerup', fim);
}

function heArrastarBarra(e, it, barra, trilha, modo) {
  he.sel = it.id;
  const t0 = heTempoDoPonteiro(e, trilha);
  const ini0 = hxInicio(it);
  const fim0 = Math.min(hxTermino(it), he.cena.duracao);
  heArrastar(e, (ev) => {
    const dt = heTempoDoPonteiro(ev, trilha) - t0;
    if (modo === 'ini') it.ini = heArredondar(limitar(heImã(ini0 + dt, ev), 0, fim0));
    else if (modo === 'fim') it.fim = heArredondar(limitar(heImã(fim0 + dt, ev), ini0, he.cena.duracao));
    else {
      const larg = fim0 - ini0;
      it.ini = heArredondar(limitar(heImã(ini0 + dt, ev), 0, he.cena.duracao - larg));
      it.fim = heArredondar(it.ini + larg);
    }
    heRenderTempo();
    heAtualizar(true);
  });
}

function heArrastarKey(e, it, prop, k, trilha) {
  he.sel = it.id;
  he.prop = prop;
  he.keySel = k;
  heArrastar(e, (ev) => {
    k.t = Math.max(0, heArredondar(heImã(heTempoDoPonteiro(ev, trilha), ev)));
    it.kf[prop].sort((a, b) => a.t - b.t);
    heRenderTempo();
    heAtualizar(true);
  }, (moveu) => {
    if (!moveu) { he.tocando = false; heR.tocar.textContent = '▶'; heIrPara(k.t); } // clique no losango: leva o cursor até ele
  });
}

/* ---------- Arquivo da cena ---------- */

function heExportar() {
  const c = he.cena;
  const texto = JSON.stringify(c, null, 1);
  const usados = [...new Set(c.elementos.map((e) => e.arquivo).filter(Boolean))];
  const nomeArq = (c.nome.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'cena') + '.json';
  const a = el('a', { href: URL.createObjectURL(new Blob([texto], { type: 'application/json' })), download: nomeArq });
  document.body.append(a);
  a.click();
  a.remove();
  he.sujo = false;
  avisar(`Arquivo "${nomeArq}" baixado.\n\n1) Coloque-o numa pasta dentro de "hexnail" (ex.: hexnail/minha-cena/${nomeArq}).\n2) Ponha na mesma pasta ${usados.length ? 'os arquivos usados: ' + usados.join(', ') : 'os arquivos que a cena usar (esta não usa nenhum)'}.\n3) Registre a cena em hexnail/lista.txt:\n   minha-cena/${nomeArq} | ${c.nome} | descrição`);
}

async function heCopiar() {
  try { await navigator.clipboard.writeText(JSON.stringify(he.cena, null, 1)); avisar('JSON da cena copiado.'); } catch { avisar('Não foi possível copiar. Use "Exportar".'); }
}

async function heListaCenas() {
  const sel = heR.abrir;
  try {
    const lista = await hxLerLista();
    sel.replaceChildren(el('option', { value: '' }, 'Abrir da lista…'), ...lista.map((c) => el('option', { value: c.id }, c.nome)));
  } catch { sel.replaceChildren(el('option', { value: '' }, '(não foi possível ler hexnail/lista.txt)')); }
}

async function heAbrirDaLista(id) {
  if (he.sujo && !(await confirmar('Há alterações não exportadas. Abrir outra cena mesmo assim?', 'Descartar'))) { heR.abrir.value = ''; return; }
  try {
    const r = await fetch(hxCaminhoCena(id), { cache: 'no-cache' });
    if (!r.ok) throw new Error('não encontrada');
    const cena = hxNormalizar(await r.json());
    heNovoEstado(cena);
    he.base = hxBaseDe(id);
    he.idCena = id;
    he.raf = requestAnimationFrame(heQuadro);
    heReconstruir();
  } catch (erro) { avisar('Não foi possível abrir a cena: ' + erro.message); }
  heR.abrir.value = '';
}

function heTestar() {
  heTocar(false);
  const json = JSON.stringify(he.cena);
  abrirJanela(false);
  const h = hxIniciarSessao();
  h.teste = { json, urlDe: heUrlDe };
  h.ids = ['(teste)'];
  h.i = 0;
  hxPrepararCena();
}

/* ---------- Montagem ---------- */

function heMontar() {
  heCriado = true;
  const num = (rotulo, aoMudar, props) => {
    const i = el('input', { type: 'number', step: 'any', ...props });
    i.addEventListener('change', () => { if (i.value !== '') { heGuardar(); aoMudar(Number(i.value)); heRenderTopo(); heRenderTempo(); heAtualizar(true); } });
    return { i, no: el('label', { className: 'he-campo' }, el('span', {}, rotulo), i) };
  };
  heR.nome = el('input', { type: 'text', maxLength: 80, placeholder: 'Nome da cena' });
  heR.nome.addEventListener('change', () => { heGuardar(); he.cena.nome = heR.nome.value; });
  const duracao = num('Duração (s)', (v) => { he.cena.duracao = limitar(v, 1, 600); he.t = Math.min(he.t, he.cena.duracao); }, { min: 1, max: 600 });
  const vida = num('Vida', (v) => { he.cena.vida = limitar(Math.trunc(v), 1, 999); }, { min: 1 });
  const vel = num('Velocidade', (v) => { he.cena.velocidade = limitar(v, 40, 1200); }, { min: 40 });
  const invul = num('Invulnerável após dano (s)', (v) => { he.cena.invul = limitar(v, 0, 10); }, { min: 0 });
  Object.assign(heR, { duracao: duracao.i, vida: vida.i, vel: vel.i, invul: invul.i });
  heR.abrir = el('select', { ariaLabel: 'Abrir cena da lista' });
  heR.abrir.addEventListener('change', () => { if (heR.abrir.value) heAbrirDaLista(heR.abrir.value); });
  const arquivoJson = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  arquivoJson.addEventListener('change', async () => {
    const f = arquivoJson.files[0];
    arquivoJson.value = '';
    if (!f) return;
    try { const cena = hxNormalizar(JSON.parse(await f.text())); heNovoEstado(cena); he.raf = requestAnimationFrame(heQuadro); heReconstruir(); } catch { avisar('Esse arquivo não é uma cena válida.'); }
  });
  const topo = el('header', { className: 'he-topo' },
    el('strong', {}, 'Hex Nail · Editor de cenas'),
    heR.nome, duracao.no, vida.no, vel.no, invul.no,
    el('span', { className: 'he-sep' }),
    el('button', { type: 'button', onclick: async () => { if (he.sujo && !(await confirmar('Descartar as alterações e começar uma cena nova?', 'Descartar'))) return; heNovoEstado(); he.raf = requestAnimationFrame(heQuadro); heReconstruir(); } }, 'Nova'),
    heR.abrir,
    el('button', { type: 'button', onclick: () => arquivoJson.click() }, 'Abrir arquivo…'), arquivoJson,
    el('button', { type: 'button', className: 'primario', onclick: heExportar }, 'Exportar JSON'),
    el('button', { type: 'button', onclick: heCopiar }, 'Copiar JSON'),
    el('button', { type: 'button', className: 'primario', onclick: heTestar }, '▶ Testar'),
    el('button', { type: 'button', onclick: () => heFechar() }, 'Fechar'));

  heR.palcoCaixa = el('div', { className: 'he-palco-caixa' });
  heR.palcoCaixa.addEventListener('pointerdown', hePalcoPressionou);
  heR.palcoCaixa.addEventListener('pointermove', hePalcoMoveu);
  heR.palcoCaixa.addEventListener('pointerup', hePalcoSoltou);
  heR.palcoCaixa.addEventListener('pointercancel', hePalcoSoltou);
  new ResizeObserver(() => { if (he?.palco) hxEscalar(he.palco); }).observe(heR.palcoCaixa);
  heR.lista = el('div', { className: 'he-lista' });
  heR.painel = el('div', { className: 'he-painel' });
  const adicionar = el('div', { className: 'he-adicionar' },
    el('button', { type: 'button', onclick: () => heAdicionar('imagem') }, '+ Imagem/vídeo'),
    el('button', { type: 'button', onclick: () => heAdicionar('hitbox') }, '+ Hitbox'),
    el('button', { type: 'button', onclick: () => heAdicionar('som') }, '+ Som'));
  heR.vars = el('details', { className: 'he-vars' });
  heR.vars.open = true;
  const lateral = el('aside', { className: 'he-lateral' }, adicionar, heR.lista, heR.vars, heR.painel);

  heR.tocar = el('button', { type: 'button', className: 'primario', onclick: () => heTocar(!he.tocando) }, '▶');
  heR.tempo = el('input', { type: 'range', min: 0, max: 20, step: 0.01, value: 0 });
  heR.tempo.addEventListener('input', () => { he.tocando = false; heR.tocar.textContent = '▶'; heIrPara(Number(heR.tempo.value)); });
  heR.relogio = el('span', { className: 'he-relogio' });
  heR.trilhas = el('div', { className: 'he-trilhas' });
  heR.cabeca = el('div', { className: 'he-cabeca' });
  const regua = el('div', { className: 'he-regua' });
  const marcarRegua = (e) => { he.tocando = false; heR.tocar.textContent = '▶'; heIrPara(e.altKey || !he.snap ? heTempoDoPonteiro(e, regua) : heArredondar(Math.round(heTempoDoPonteiro(e, regua) / he.passo) * he.passo)); };
  regua.addEventListener('pointerdown', (e) => { marcarRegua(e); regua.setPointerCapture(e.pointerId); regua.onpointermove = marcarRegua; });
  regua.addEventListener('pointerup', () => { regua.onpointermove = null; });
  const area = el('div', { className: 'he-area-tempo' }, el('div', { className: 'he-linha-tempo he-linha-regua' }, el('span', { className: 'he-rotulo' }, ''), regua), heR.trilhas);
  const cabecaBox = el('div', { className: 'he-cabeca-caixa' }, heR.cabeca);
  area.append(cabecaBox);
  heR.tempoNum = el('input', { type: 'number', step: 0.05, min: 0, className: 'he-tnum', title: 'Ir para o instante (s)' });
  heR.tempoNum.addEventListener('change', () => { he.tocando = false; heR.tocar.textContent = '▶'; heIrPara(Number(heR.tempoNum.value) || 0); });
  const opcao = (rotulo, titulo, inicial, aoMudar) => {
    const c = el('input', { type: 'checkbox', checked: inicial });
    c.addEventListener('change', () => aoMudar(c.checked));
    return el('label', { className: 'he-marca', title: titulo }, c, rotulo);
  };
  const passo = el('select', { title: 'Passo do ímã (segundos)' }, ...[0.05, 0.1, 0.25, 0.5, 1].map((p) => el('option', { value: p }, p + ' s')));
  passo.value = '0.1';
  passo.addEventListener('change', () => { he.passo = Number(passo.value); });
  const transporte = el('div', { className: 'he-transporte' },
    el('button', { type: 'button', onclick: () => { heTocar(false); heIrPara(0); }, title: 'Início (Home)' }, '⏮'),
    el('button', { type: 'button', onclick: (e) => heSaltarKey(-1, e.shiftKey), title: 'Keyframe anterior do objeto (,) · Shift: só da propriedade selecionada' }, '◀◆'),
    heR.tocar,
    el('button', { type: 'button', onclick: (e) => heSaltarKey(1, e.shiftKey), title: 'Próximo keyframe do objeto (.) · Shift: só da propriedade selecionada' }, '◆▶'),
    el('button', { type: 'button', onclick: () => { const it = heItemSel(); if (it && hxPropsDe(it).includes(he.prop)) heAnimar(it, he.prop); }, title: 'Cria keyframe da propriedade selecionada neste instante (K)' }, '+◆'),
    heR.tempoNum, heR.tempo, heR.relogio,
    opcao('Repetir', 'Volta ao início ao chegar no fim', false, (v) => { he.loop = v; }),
    opcao('Ímã', 'Gruda na grade, no cursor e em outros keyframes ao arrastar (Alt segura)', true, (v) => { he.snap = v; }), passo,
    opcao('Grade', 'Mostra grade e centro no palco', false, (v) => { he.grade = v; he.palco?.quadro.classList.toggle('he-com-grade', v); }),
    el('small', { className: 'dica' }, 'Espaço toca · ←/→ passo (Shift 1 s) · , e . pulam entre keyframes · K cria keyframe · Alt+setas move o objeto · Ctrl+Z desfaz'));

  heDlg.replaceChildren(topo, el('div', { className: 'he-corpo' }, heR.palcoCaixa, lateral), el('footer', { className: 'he-baixo' }, transporte, area));
  heDlg.addEventListener('cancel', (e) => { e.preventDefault(); heFechar(); });
  heDlg.addEventListener('keydown', (e) => {
    if (!he) return;
    const digitando = ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); heDesfazer(); return; }
    if (digitando) return;
    const parar = () => { he.tocando = false; heR.tocar.textContent = '▶'; };
    if (e.code === 'Space') { e.preventDefault(); heTocar(!he.tocando); }
    else if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); heDuplicar(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      const it = heItemSel();
      const ks = he.keySel && it ? Object.entries(it.kf).find(([, l]) => l.includes(he.keySel)) : null;
      if (ks) { heGuardar(); const [prop, l] = ks; l.splice(l.indexOf(he.keySel), 1); if (!l.length) delete it.kf[prop]; he.keySel = null; heRenderPainel(); heRenderTempo(); heAtualizar(true); }
      else heRemover();
    } else if (e.altKey && e.key.startsWith('Arrow')) {
      const it = heItemSel();
      if (!it) return;
      e.preventDefault();
      const n = e.shiftKey ? 10 : 1;
      heGuardar();
      if (e.key === 'ArrowLeft') heDefinir(it, 'x', heArredondar(hxValor(it, 'x', he.t) - n));
      if (e.key === 'ArrowRight') heDefinir(it, 'x', heArredondar(hxValor(it, 'x', he.t) + n));
      if (e.key === 'ArrowUp') heDefinir(it, 'y', heArredondar(hxValor(it, 'y', he.t) - n));
      if (e.key === 'ArrowDown') heDefinir(it, 'y', heArredondar(hxValor(it, 'y', he.t) + n));
      heAtualizar(true); heRenderTempo();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); parar();
      heIrPara(he.t + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : ctrl ? 0.01 : 0.05));
    } else if (e.key === 'Home') { e.preventDefault(); parar(); heIrPara(0); }
    else if (e.key === 'End') { e.preventDefault(); parar(); heIrPara(he.cena.duracao); }
    else if (e.key === ',' || e.key === '<') heSaltarKey(-1, e.shiftKey);
    else if (e.key === '.' || e.key === '>') heSaltarKey(1, e.shiftKey);
    else if (e.key.toLowerCase() === 'k') { const it = heItemSel(); if (it && hxPropsDe(it).includes(he.prop)) heAnimar(it, he.prop); }
  });
  heR.cabeca.parentElement.style.setProperty('--rotulo', '110px');
}
