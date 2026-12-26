'use strict';
/* Tela inicial: fato curioso (a Cena foi removida).
   Roda depois de script.js (usa as funções e variáveis dele) e antes de nuvem.js. */

/* ---------- Fato curioso ---------- */

const DICAS_INICIO = [
  'Perícias somam o treinamento (+3 por ponto) e o bônus. O atributo ao lado do nome é só indicativo.',
  'Clique em um item, ataque ou habilidade para expandir o cartão. "Editar" abre as opções, inclusive Excluir.',
  'Itens com função Arma ou Modificação Corporal têm o campo Grau.',
  'Marque "equipar" em um item do inventário para ele aparecer na aba Equipamentos.',
  'Escreva [Nome do Efeito] em qualquer descrição para mostrar o ícone e a explicação do efeito.',
  'Formatação de texto: **negrito**, *itálico*, __sublinhado__ e {20:texto maior}.',
  'O botão "Rolar crítico" multiplica os dados e os bônus do ataque pelo Multiplicador dele.',
  'Ataques podem ser Corpo-A-Corpo, À Distância, Em Massa (Soma ou Individual) ou Instantânea.',
  'A Humanitas pode passar do limite, mas o perigo sobe a cada múltiplo dele.',
  'Cada rodada de combate tem duas partes: Preparação e depois Ação.',
  'Na aba Combate dá para acompanhar iniciativa, vida e sanidade de todos os participantes.',
  'No Mapa, clique em um distrito para ler e deixar anotações em post-its.',
  'Em Treinar Minigames há o Singing Machine (ritmo) e o Hex Nail (desvie dos ataques). No Singing Machine dá para trocar as teclas.',
  'Em Anotações > Curiosidades você escreve fatos do personagem, e um deles pode aparecer aqui.',
  'Fotos podem ser PNG, JPG, WEBP, GIF ou WEBM, com transparência quando o formato permitir.',
];

let acessoCena = null; // preenchido por nuvem.js
const curiosidadesRemotas = new Map(); // uid -> [{ t, f }]
let curiosidadeAtual = null;
let sorteioRemoto = true; // refaz o sorteio uma vez quando chegam os fatos dos outros jogadores

function reunirCuriosidades() {
  const todas = [...DICAS_INICIO, ...DICAS].map((t) => ({ t, f: '' }));
  for (const f of estado?.fichas || []) {
    for (const c of f.curiosidades || []) todas.push({ t: c.nome, f: f.nome || 'Personagem sem nome' });
  }
  for (const [uid, itens] of curiosidadesRemotas) {
    if (uid !== acessoCena?.meuUid) todas.push(...itens);
  }
  return todas;
}

function sortearCuriosidade() {
  const todas = reunirCuriosidades();
  const outras = todas.filter((c) => !curiosidadeAtual || c.t !== curiosidadeAtual.t);
  const lista = outras.length ? outras : todas;
  curiosidadeAtual = lista[Math.floor(Math.random() * lista.length)];
  $('#curiosidade').replaceChildren(
    el('p', { className: 'fato' }, ...formatar(curiosidadeAtual.t)),
    el('footer', {},
      el('span', {}, curiosidadeAtual.f ? '— ' + curiosidadeAtual.f : 'Dica'),
      el('button', { type: 'button', onclick: sortearCuriosidade }, 'Outra')));
}

/* ---------- Dados do início ---------- */

let curiosidadesEnviadas = null;

/* Chamado a cada gravação: mantém na nuvem os fatos curiosos deste jogador. */
function publicarInicio() {
  if (!acessoCena || !estado) return;
  const fatos = JSON.stringify(estado.fichas.flatMap((f) => (f.curiosidades || [])
    .map((c) => ({ t: c.nome, f: f.nome || 'Personagem sem nome' }))).slice(0, 100));
  if (fatos !== curiosidadesEnviadas) {
    curiosidadesEnviadas = fatos;
    acessoCena.publicarCuriosidades(fatos);
  }
}


/* ---------- Mapa: anotações (post-its) por distrito ----------
   As anotações ficam na coleção "indiceNotas" (paginaId "mapa-A" … "mapa-Y"): todos leem, cada um edita as suas,
   o administrador apaga qualquer uma. */

const DISTRITOS = {"Y":{"d":"M1122 236L1120 226L1095 203L999 172L937 133L925 133L913 126L828 103L819 103L806 96L793 96L755 87L686 89L661 94L532 101L424 139L411 146L301 252L301 258L310 262L432 240L527 325L535 326L656 280L788 240L906 266L986 213L1098 251L1106 251L1120 245Z","x":662,"y":180},"O":{"d":"M657 282L659 292L740 395L751 396L830 377L880 381L890 334L896 324L895 311L903 269L897 265L786 241Z","x":792,"y":315},"P":{"d":"M906 266L904 279L899 282L895 297L893 328L887 334L878 377L879 386L943 400L1042 392L1071 401L1090 400L1101 280L1101 252L995 215L985 214Z","x":992,"y":305},"X":{"d":"M523 320L434 242L296 265L237 374L220 497L221 509L229 510L324 477L434 547L448 549L456 520L461 443L480 345L485 341L523 330Z","x":367,"y":370},"N":{"d":"M738 392L662 293L652 284L532 328L482 342L462 441L457 518L461 521L617 525L652 438L736 401Z","x":575,"y":400},"G":{"d":"M942 399L926 392L826 378L743 398L653 436L631 488L631 496L755 578L777 588L780 587L788 570L874 521L927 525Z","x":795,"y":470},"H":{"d":"M944 400L930 526L982 526L1003 529L1066 566L1073 574L1089 608L1100 608L1225 536L1222 522L1172 436L1097 405L1046 390L949 396Z","x":1068,"y":480},"Q":{"d":"M1104 252L1092 402L1176 440L1227 533L1269 585L1270 630L1377 621L1450 559L1451 550L1404 369L1400 362L1372 347L1370 340L1258 276L1246 276L1229 268L1139 244L1124 243Z","x":1278,"y":420},"B":{"d":"M934 529L873 522L787 570L779 590L761 689L794 769L804 769L836 691L920 635L935 540Z","x":843,"y":610},"C":{"d":"M938 529L921 630L922 641L960 655L984 695L989 698L1093 697L1111 663L1111 654L1070 569L1000 528Z","x":1012,"y":610},"F":{"d":"M630 500L624 507L617 527L600 672L618 750L647 806L654 807L772 723L773 715L764 687L764 678L772 644L771 630L777 592L642 503Z","x":685,"y":650},"M":{"d":"M614 529L469 522L455 526L424 645L432 759L437 768L504 819L512 820L616 748L599 667L615 542Z","x":522,"y":670},"W":{"d":"M321 478L219 513L211 563L204 565L194 637L255 798L267 807L276 808L321 848L335 853L431 764L423 644L445 565L445 554L330 480Z","x":325,"y":650},"A":{"d":"M962 657L925 642L912 640L840 687L804 770L803 784L883 813L891 812L984 701L984 695Z","x":890,"y":720},"I":{"d":"M1229 537L1218 540L1145 582L1132 585L1128 592L1094 612L1095 621L1112 657L1093 694L1094 703L1113 728L1110 773L1150 829L1188 838L1203 836L1271 794L1268 583Z","x":1190,"y":680},"D":{"d":"M1093 700L985 700L894 809L892 819L904 836L926 914L996 914L1090 838L1108 774L1112 736L1110 722Z","x":1003,"y":790},"R":{"d":"M1454 560L1446 561L1372 623L1274 632L1269 639L1273 795L1254 863L1241 925L1357 994L1480 980L1485 984L1493 981L1505 924L1501 912L1522 825L1523 657L1477 588Z","x":1387,"y":790},"E":{"d":"M653 809L655 819L700 883L794 941L822 939L913 919L924 914L900 828L885 814L802 785L797 780L777 726L769 725Z","x":790,"y":850},"L":{"d":"M612 753L511 823L543 946L626 1003L678 1053L696 1057L700 1055L758 927L758 920L696 878L649 810L621 755Z","x":633,"y":900},"V":{"d":"M430 767L334 855L368 979L485 1108L532 1127L542 1128L547 1125L626 1013L627 1005L541 942L508 822L440 769Z","x":470,"y":950},"J":{"d":"M1267 804L1259 803L1196 840L1152 830L1119 784L1113 780L1106 781L1093 832L1084 842L993 916L956 918L956 952L963 1025L1062 1049L1072 1049L1151 1015L1219 980L1239 927L1268 812Z","x":1097,"y":930},"K":{"d":"M952 917L919 917L801 944L769 925L759 925L703 1047L703 1059L828 1089L927 1083L960 1028Z","x":838,"y":1010},"S":{"d":"M1151 1016L1145 1161L1295 1162L1410 1136L1484 1005L1484 984L1476 981L1359 996L1249 930L1240 929L1236 932L1221 977L1217 981Z","x":1290,"y":1055},"T":{"d":"M1148 1020L1138 1020L1070 1050L969 1027L960 1028L926 1084L916 1231L1031 1227L1083 1221L1142 1163Z","x":1033,"y":1120},"U":{"d":"M545 1127L546 1136L629 1238L812 1261L911 1235L917 1230L928 1085L924 1082L832 1087L787 1076L773 1077L681 1055L637 1012L629 1011L621 1018Z","x":742,"y":1150}};
const CORES_NOTA = ['#ffe97a', '#ffb3c7', '#a9e5ff', '#bff5a6', '#e3c6ff'];
const notasMapa = new Map(); // id -> { id, letra, autor, nome, texto, cor, criadoEm }
let distritoAberto = null;
let notaEditando = null;
let corNova = CORES_NOTA[0];

const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const numeroDistrito = (letra) => letra.charCodeAt(0) - 64;
const notasDoDistrito = (letra) => [...notasMapa.values()].filter((n) => n.letra === letra).sort((a, b) => a.criadoEm - b.criadoEm);

function renderMapa() {
  const svg = $('#mapaSvg');
  if (!svg) return;
  svg.replaceChildren();
  for (const [letra, d] of Object.entries(DISTRITOS)) {
    const total = notasDoDistrito(letra).length;
    const g = svgEl('g', { class: 'distrito' + (total ? ' com-notas' : ''), tabindex: '0', role: 'button',
      'aria-label': `Distrito ${numeroDistrito(letra)} (${letra}): ${total} anotações` });
    const t = svgEl('title'); t.textContent = `Distrito ${numeroDistrito(letra)} — ${letra}`;
    g.append(t, svgEl('path', { d: d.d }));
    if (total) {
      g.append(svgEl('rect', { x: d.x + 28, y: d.y - 32, width: 44, height: 40, rx: 3, class: 'pin' }));
      const n = svgEl('text', { x: d.x + 50, y: d.y - 4, 'text-anchor': 'middle', class: 'pin-n' });
      n.textContent = String(total);
      g.append(n);
    }
    g.addEventListener('click', () => abrirDistrito(letra));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirDistrito(letra); } });
    svg.append(g);
  }
}

function dialogoDistrito() {
  let dlg = $('#dlgDistrito');
  if (dlg) return dlg;
  const campo = el('textarea', { id: 'distritoTexto', rows: 4, maxLength: 500, placeholder: 'Escreva uma anotação…', 'aria-label': 'Anotação' });
  const cores = el('div', { className: 'cores-nota', id: 'distritoCores' }, ...CORES_NOTA.map((c) => el('button', {
    type: 'button', className: 'cor-nota', style: `background:${c}`, 'aria-label': 'Cor ' + c, 'data-cor': c,
    onclick: () => { corNova = c; marcarCor(); },
  })));
  dlg = el('dialog', { id: 'dlgDistrito', className: 'dlg-distrito' },
    el('div', { className: 'cabecalho' }, el('h2', { id: 'distritoTitulo' }),
      el('button', { type: 'button', onclick: () => dlg.close() }, 'Fechar')),
    el('div', { id: 'distritoNotas', className: 'notas-mapa' }),
    el('form', { className: 'nota-form', onsubmit: salvarNotaDistrito },
      campo, cores,
      el('div', { className: 'botoes' },
        el('button', { type: 'button', id: 'distritoCancelar', hidden: true, onclick: () => { notaEditando = null; campo.value = ''; atualizarFormNota(); } }, 'Cancelar edição'),
        el('button', { type: 'submit', className: 'primario', id: 'distritoSalvar' }, 'Colar anotação'))));
  dlg.addEventListener('close', () => { distritoAberto = null; notaEditando = null; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  return dlg;
}

function marcarCor() {
  document.querySelectorAll('#distritoCores .cor-nota').forEach((b) => b.classList.toggle('ativa', b.dataset.cor === corNova));
}
function atualizarFormNota() {
  $('#distritoSalvar').textContent = notaEditando ? 'Salvar alteração' : 'Colar anotação';
  $('#distritoCancelar').hidden = !notaEditando;
  marcarCor();
}

function renderNotasDistrito() {
  if (!distritoAberto) return;
  const lista = notasDoDistrito(distritoAberto);
  const minha = acessoCena?.meuUid;
  $('#distritoNotas').replaceChildren(...(lista.length ? lista.map((n, i) => el('article', {
    className: 'post-it', style: `--cor:${n.cor}; --giro:${[-1.5, 1, -.5, 1.8, -1][i % 5]}deg`,
  },
    el('p', {}, n.texto),
    el('footer', {},
      el('span', {}, '— ' + (n.nome || 'Jogador')),
      n.autor === minha ? el('button', { type: 'button', onclick: () => {
        notaEditando = n.id; corNova = n.cor; $('#distritoTexto').value = n.texto; atualizarFormNota(); $('#distritoTexto').focus();
      } }, 'Editar') : '',
      (n.autor === minha || acessoCena?.ehAdmin) ? el('button', { type: 'button', onclick: () => {
        confirmar('Apagar esta anotação?', 'Apagar').then((ok) => {
          if (!ok) return;
          if (notaEditando === n.id) { notaEditando = null; $('#distritoTexto').value = ''; atualizarFormNota(); }
          acessoCena?.apagarNotaMapa(n.id);
          notasMapa.delete(n.id); renderMapa(); renderNotasDistrito();
        });
      } }, 'Apagar') : ''))) : [el('p', { className: 'dica' }, 'Nenhuma anotação neste distrito ainda.')]));
}

function abrirDistrito(letra) {
  const dlg = dialogoDistrito();
  distritoAberto = letra;
  notaEditando = null;
  $('#distritoTexto').value = '';
  $('#distritoTitulo').textContent = `Distrito ${numeroDistrito(letra)} — ${letra}`;
  atualizarFormNota();
  renderNotasDistrito();
  if (!dlg.open) dlg.showModal();
}

function salvarNotaDistrito(e) {
  e.preventDefault();
  const campo = $('#distritoTexto');
  const t = campo.value.trim().slice(0, 500);
  if (!t) return;
  if (!acessoCena) { avisar('Entre na sua conta para deixar anotações.'); return; }
  const antiga = notaEditando ? notasMapa.get(notaEditando) : null;
  const nota = antiga
    ? { ...antiga, texto: t, cor: corNova }
    : { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), letra: distritoAberto, autor: acessoCena.meuUid,
        nome: (acessoCena.meuNome || 'Jogador').slice(0, 100), texto: t, cor: corNova, criadoEm: Date.now() };
  notasMapa.set(nota.id, nota);
  acessoCena.salvarNotaMapa({ id: nota.id, paginaId: 'mapa-' + nota.letra, autor: nota.autor, nome: nota.nome, texto: nota.texto, cor: nota.cor, criadoEm: nota.criadoEm });
  notaEditando = null; campo.value = '';
  atualizarFormNota(); renderMapa(); renderNotasDistrito();
}

/* ---------- Ligação com script.js e nuvem.js ---------- */

function renderInicio() {}

Object.assign(window.App, {
  entrarCena(acesso) {
    acessoCena = acesso;
    publicarInicio();
    sortearCuriosidade();
  },

  sairCena() {
    acessoCena = null;
    curiosidadesRemotas.clear();
    curiosidadesEnviadas = null;
    sorteioRemoto = true;
    notasMapa.clear();
    renderMapa();
  },

  avisoCena() {},
  definirCena() {},
  definirTokens() {},

  definirNotasMapa(lista) {
    notasMapa.clear();
    for (const n of lista) {
      const letra = String(n.paginaId || '').replace('mapa-', '');
      if (!DISTRITOS[letra] || typeof n.texto !== 'string') continue;
      notasMapa.set(n.id, { id: n.id, letra, autor: n.autor, nome: texto(n.nome).slice(0, 100), texto: n.texto.slice(0, 500),
        cor: CORES_NOTA.includes(n.cor) ? n.cor : CORES_NOTA[0], criadoEm: Number(n.criadoEm) || 0 });
    }
    renderMapa();
    renderNotasDistrito();
  },

  definirCuriosidades(lista) {
    curiosidadesRemotas.clear();
    for (const { uid, dados } of lista) {
      try {
        curiosidadesRemotas.set(uid, JSON.parse(dados).slice(0, 100)
          .map((c) => ({ t: texto(c.t).slice(0, 600), f: texto(c.f).slice(0, 100) })).filter((c) => c.t));
      } catch { /* ignora */ }
    }
    if (sorteioRemoto && curiosidadesRemotas.size) {
      sorteioRemoto = false;
      sortearCuriosidade();
    }
  },
});

sortearCuriosidade();
renderMapa();
