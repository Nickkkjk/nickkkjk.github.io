'use strict';
/* Tela inicial: fato curioso (a Cena foi removida).
   Roda depois de script.js (usa as funções e variáveis dele) e antes de nuvem.js. */

/* ---------- Fato curioso ---------- */

const DICAS_INICIO = [
  'Perícias rolam d20: com mais de um dado de treinamento, vale o maior resultado.',
  'Clique em um item, E.G.O. ou ataque para expandir o cartão. "Editar" abre as opções, inclusive Excluir.',
  'Escreva [Nome do Efeito] em qualquer descrição para mostrar o ícone e a explicação do efeito.',
  'Formatação de texto: **negrito**, *itálico*, __sublinhado__ e {20:texto maior}.',
  'O botão "Rolar crítico" multiplica os dados e os bônus do ataque pelo Multiplicador dele.',
  'A Sanidade vai de −45 a 45: quanto maior, mais chances de a moeda girar cara.',
  'A Humanitas pode passar do limite, mas o perigo sobe a cada múltiplo dele.',
  'Na aba Combate dá para acompanhar iniciativa, vida e sanidade de todos os participantes.',
  'Em Anotações > Curiosidades você escreve fatos do personagem, e um deles pode aparecer aqui.',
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
  },

  avisoCena() {},
  definirCena() {},
  definirTokens() {},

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
