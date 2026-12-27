// Overlay único para o navegador do OBS (combates, músicas e minigames): lê, sem login, o que o administrador
// publica no Firestore. O combate aparece sempre que não há minigame em andamento; quando jogadores são
// convocados para um minigame, o placar dele (overlay-jogos.js) toma o lugar do combate.
import { firebaseConfig } from './firebase-config.js';
import { receberJogo } from './overlay-jogos.js?v=1';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const $ = (s) => document.querySelector(s);
const AFINIDADES = {
  Inveja: 'Envy', Lamento: 'Gloom', Gula: 'Gluttony', Luxúria: 'Lust',
  Orgulho: 'Pride', Preguiça: 'Sloth', Raiva: 'Wrath',
};
const TIPOS = {
  'Corpo-A-Corpo': 'AtqCorpo', 'À Distância': 'AtqDistancia',
  'Em Massa: Soma': 'AtqMassa', 'Em Massa: Individual': 'AtqMassa', 'Instantânea': 'AtqInstantanea',
};
const ICONES_PNG = ['Gloom2', 'Gloom3', 'Gluttony1', 'Gluttony2'];
const icone = (nome) => `icones/${nome}.${ICONES_PNG.includes(nome) ? 'png' : 'webp'}`;
const texto = (v, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');

function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(props)) {
    if (chave in no) no[chave] = valor;
    else no.setAttribute(chave, valor);
  }
  no.append(...filhos.filter((f) => f !== null && f !== undefined));
  return no;
}

const aviso = (mensagem) => { $('#aviso').textContent = mensagem; };

function iconeAtaque({ tipo }) {
  if (!TIPOS[tipo]) return null;
  return el('div', { className: 'icone-ataque simples' }, el('img', { className: 'simbolo', src: icone(TIPOS[tipo]), alt: '' }));
}

let temporizadorRodada = 0;
let inicio = true, rodadaVista = null, faseVista = null, combateVisto = null;

const NOMES_FASE = { preparacao: 'Preparação', acao: 'Ação' };
const faseDoOverlay = (d) => (d?.fase === 'acao' ? 'acao' : 'preparacao');

function mostrarRodada(n, fase) {
  const caixa = $('#rodada');
  caixa.replaceChildren(...[el('small', {}, fase === 'acao' ? 'Rodada ' + n : 'Nova rodada'), el('strong', {}, fase === 'acao' ? NOMES_FASE.acao : 'Rodada ' + n),
    fase === 'acao' ? null : el('small', {}, NOMES_FASE.preparacao)].filter(Boolean));
  caixa.hidden = false;
  caixa.classList.remove('entrando');
  void caixa.offsetWidth;
  caixa.classList.add('entrando');
  clearTimeout(temporizadorRodada);
  temporizadorRodada = setTimeout(() => { caixa.hidden = true; }, 3500);
}

/* A primeira leitura só registra o estado: abrir ou recarregar o overlay não repete o aviso de rodada. */
function reagir(d) {
  const rodada = d ? Number(d.rodada) || 1 : null;
  const fase = d ? faseDoOverlay(d) : null;
  if (!inicio && d && d.combate === combateVisto && rodadaVista !== null && (rodada > rodadaVista || (rodada === rodadaVista && fase === 'acao' && faseVista === 'preparacao'))) mostrarRodada(rodada, fase);
  rodadaVista = rodada;
  faseVista = fase;
  combateVisto = d ? d.combate : null;
  inicio = false;
}

/* ---------- Efeitos de status (efeitos.txt) e formatação do texto ---------- */

const efeitos = new Map();
const chaveEfeito = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const CAMPOS_EFEITO = ['icone', 'descricao', 'contador', 'potencia'];
const nomeDoCampo = (linha) => {
  const par = linha.match(/^([^:]+):/);
  return par && CAMPOS_EFEITO.includes(chaveEfeito(par[1])) ? chaveEfeito(par[1]) : '';
};

function lerEfeitos(conteudo) {
  const linhas = conteudo.split(/\r?\n/).map((l) => l.trim()).filter((l) => !l.startsWith('#'));
  const encontrados = [];
  let atual = null;
  let campo = '';
  linhas.forEach((linha, i) => {
    const titulo = linha.match(/^\[([^\[\]]+)\]$/);
    if (titulo) {
      const seguinte = nomeDoCampo(linhas.slice(i + 1).find(Boolean) || '');
      if (campo !== 'descricao' || seguinte === 'icone' || seguinte === 'descricao') {
        atual = { nome: titulo[1].trim(), icone: '' };
        encontrados.push(atual);
        campo = '';
        return;
      }
    }
    if (!atual) return;
    const nome = nomeDoCampo(linha);
    if (nome) {
      campo = nome;
      if (nome === 'icone') atual.icone = linha.slice(linha.indexOf(':') + 1).trim();
    }
  });
  return encontrados;
}

const MARCACAO = new RegExp([
  '\\[([^\\[\\]\\n]+)\\]',
  '\\*\\*([\\s\\S]+?)\\*\\*(?!\\*)',
  '__([\\s\\S]+?)__(?!_)',
  '(?<![\\p{L}\\p{N}*])\\*(?![\\s*])((?:[^*]|\\*\\*[^*]+\\*\\*)+?)(?<!\\s)\\*(?![\\p{L}\\p{N}*])',
  '\\{(\\d{1,2}):([^{}]*)\\}',
].join('|'), 'u');

function marcaEfeito(efeito) {
  const img = efeito.icone ? el('img', { src: efeito.icone, alt: '' }) : null;
  if (img) img.addEventListener('error', () => img.remove());
  return el('span', { className: 'efeito' }, img, el('strong', {}, efeito.nome));
}

/* **negrito**, *itálico*, __sublinhado__, {18:tamanho} e [Efeito] com ícone. */
function formatar(conteudo) {
  const nos = [];
  let resto = String(conteudo || '');
  while (resto) {
    const achado = resto.match(MARCACAO);
    if (!achado) break;
    const [tudo, nome, negrito, sublinhado, italico, tamanho, dentro] = achado;
    nos.push(resto.slice(0, achado.index));
    resto = resto.slice(achado.index + tudo.length);
    if (nome !== undefined) {
      const efeito = efeitos.get(chaveEfeito(nome));
      nos.push(efeito ? marcaEfeito(efeito) : tudo);
    } else if (negrito !== undefined) nos.push(el('b', {}, ...formatar(negrito)));
    else if (sublinhado !== undefined) nos.push(el('u', {}, ...formatar(sublinhado)));
    else if (italico !== undefined) nos.push(el('i', {}, ...formatar(italico)));
    else {
      const trecho = el('span', {}, ...formatar(dentro));
      trecho.style.fontSize = Math.min(40, Math.max(10, Number(tamanho))) / 16 + 'rem';
      nos.push(trecho);
    }
  }
  nos.push(resto);
  return nos.filter((n) => n !== '');
}

async function carregarEfeitos() {
  try {
    const resposta = await fetch('efeitos.txt', { cache: 'no-cache' });
    if (!resposta.ok) throw new Error('HTTP ' + resposta.status);
    for (const e of lerEfeitos(await resposta.text())) efeitos.set(chaveEfeito(e.nome), e);
  } catch (erro) {
    console.warn('Não foi possível ler efeitos.txt:', erro.message);
  }
}

/* Amostra dos ataques da mão: um por vez; só a moeda muda enquanto o ataque continua na tela. */
let amostraJson = '', cicloAmostra = 0;
function atualizarAmostras(entrada) {
  const lista = (Array.isArray(entrada) ? entrada : []).slice(0, 8).filter((a) => a && typeof a === 'object').map((a) => ({
    nome: texto(a.nome, 40), tipo: a.tipo, descricao: texto(a.descricao, 350),
    moedas: (Array.isArray(a.moedas) ? a.moedas : []).slice(0, 5).map((c) => texto(c, 200)),
  }));
  const json = JSON.stringify(lista);
  if (json === amostraJson) return; // mesma lista: não reinicia a rotação
  amostraJson = json;
  clearTimeout(cicloAmostra);
  const caixa = $('#amostra');
  if (!lista.length) { caixa.hidden = true; return; }
  const quadros = lista.reduce((n, a) => n + Math.max(1, a.moedas.length), 0);
  let indice = 0, moeda = 0, mostrado = -1, linha = null;
  const reiniciar = (no, classe) => { no.classList.remove(classe); void no.offsetWidth; no.classList.add(classe); };
  const passo = () => {
    const a = lista[indice];
    if (mostrado !== indice) {
      mostrado = indice;
      linha = a.moedas.length ? el('div', { className: 'moeda-atual' }, el('img', { alt: '' }), el('span', {})) : null;
      caixa.replaceChildren(...[
        el('div', { className: 'cab' }, iconeAtaque(a), el('strong', {}, a.nome)),
        a.descricao ? el('p', {}, ...formatar(a.descricao)) : null,
        linha,
      ].filter(Boolean));
      caixa.hidden = false;
      reiniciar(caixa, 'entrando');
    }
    if (linha) {
      linha.firstChild.src = icone('Moeda' + Math.min(moeda + 1, 10));
      linha.lastChild.replaceChildren(...formatar(a.moedas[moeda] || 'Moeda ' + (moeda + 1)));
      reiniciar(linha, 'troca');
    }
    if (a.moedas.length && moeda < a.moedas.length - 1) moeda += 1;
    else { moeda = 0; indice = (indice + 1) % lista.length; }
    if (quadros > 1) cicloAmostra = setTimeout(passo, 4500);
  };
  passo();
}

function desenhar(d) {
  reagir(d);
  const lista = Array.isArray(d?.membros) ? d.membros.slice(0, 20) : [];
  if (!d || !lista.length) {
    for (const id of ['iniciativa', 'mao', 'pecados']) $('#' + id).hidden = true;
    atualizarAmostras([]);
    return;
  }
  const etiquetas = { atual: 'Atual', proximo: 'Próximo', ultimo: 'Último' };
  $('#iniciativa').replaceChildren(
    el('h2', {}, el('span', {}, texto(d.combate, 40) || 'Combate'), el('span', {}, 'Rodada ' + (Number(d.rodada) || 1) + ' · ' + NOMES_FASE[faseDoOverlay(d)])),
    el('div', { className: 'linhas' }, ...lista.map((m) => {
      const marca = ['atual', 'proximo', 'ultimo'].includes(m.tag) ? m.tag : '';
      return el('div', { className: 'linha ' + marca },
        el('span', { className: 'ini' }, Number.isFinite(m.ini) ? String(m.ini) : '–'),
        el('span', { className: 'nome-caixa' },
          el('span', { className: 'nome' }, texto(m.nome, 30)),
          m.res && typeof m.res === 'object'
            ? el('span', { className: 'res' }, el('small', {}, texto(m.res.rot, 30)), el('b', {}, texto(m.res.val, 12))) : null),
        marca ? el('span', { className: 'tag' }, etiquetas[marca]) : null);
    })));
  $('#iniciativa').hidden = false;

  const cartas = Array.isArray(d.mao) ? d.mao.slice(0, 20) : [];
  $('#mao').hidden = !cartas.length;
  if (cartas.length) {
    $('#mao').replaceChildren(
      el('h2', {}, 'Mão de ' + texto(d.jogador, 30)),
      el('div', { className: 'cartas' }, ...cartas.map((c) => {
        const oculta = c.n === '?';
        const n = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(String(c.n)) ? String(c.n) : '';
        return el('div', { className: 'carta h' + (oculta ? '0 oculta' : '1') },
          el('small', {}, 'Carta'), el('strong', {}, oculta ? '???' : n),
          ...(Array.isArray(c.ataques) ? c.ataques.slice(0, 3) : []).map((a) =>
            el('div', { className: 'golpe' }, iconeAtaque(a || {}), el('span', {}, texto(a?.nome, 30)))));
      })));
  }

  atualizarAmostras(d.amostras);

  const rec = d.recursos && typeof d.recursos === 'object' ? d.recursos : null;
  $('#pecados').hidden = !rec;
  if (rec) {
    $('#pecados').replaceChildren(el('h2', {}, 'Recursos de Pecado'),
      ...Object.entries(AFINIDADES).map(([nome, arquivo]) => {
        const n = Math.max(0, Math.trunc(Number(rec[nome]) || 0));
        return el('div', { className: 'recurso' + (n ? '' : ' zero') },
          el('img', { src: icone('Sin' + arquivo), alt: '' }), el('span', {}, nome), el('b', {}, String(n)));
      }));
  }
}

let combateAtual = null;
let jogoAtivo = false;
/* Mostra o combate ou o minigame, nunca os dois ao mesmo tempo. */
function atualizarModo() {
  document.body.classList.toggle('modo-jogo', jogoAtivo);
  if (jogoAtivo) {
    for (const id of ['iniciativa', 'mao', 'pecados', 'amostra', 'rodada']) $('#' + id).hidden = true;
  } else desenhar(combateAtual);
}

async function iniciar() {
  const token = new URLSearchParams(location.search).get('k') || '';
  if (!token) return aviso('Link incompleto: falta o código (?k=...).');
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) return aviso('firebase-config.js não está preenchido.');
  const [appSdk, db] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js'), carregarEfeitos()]);
  const banco = db.getFirestore(appSdk.initializeApp(firebaseConfig));
  const falhou = (erro) => {
    console.error(erro);
    aviso('Não foi possível ler o overlay (' + erro.code + '). Confira se o firestore.rules foi publicado.');
  };
  db.onSnapshot(db.doc(banco, 'overlays', token), (doc) => {
    if (!doc.exists()) {
      combateAtual = null;
      atualizarModo();
      return aviso('Link inválido ou desativado. Gere outro no site.');
    }
    aviso('');
    try {
      combateAtual = doc.data().dados ? JSON.parse(doc.data().dados) : null;
    } catch (erro) {
      console.error(erro);
      combateAtual = null;
      aviso('Dados do overlay ilegíveis.');
    }
    if (!jogoAtivo) desenhar(combateAtual);
  }, falhou);
  // Minigames: documento de mesmo código (o site publica os dois com o mesmo link).
  db.onSnapshot(db.doc(banco, 'overlaysMusica', token), (doc) => {
    const ativo = receberJogo(doc.exists() ? doc.data().dados : '');
    if (ativo !== jogoAtivo) { jogoAtivo = ativo; atualizarModo(); }
  }, (erro) => console.warn('Minigames do overlay:', erro.code));
}

iniciar().catch((erro) => { console.error(erro); aviso('Falha ao conectar ao Firebase.'); });
