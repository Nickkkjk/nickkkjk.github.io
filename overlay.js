// Overlay para o navegador do OBS: lê, sem login, o painel que o administrador publica no Firestore.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const $ = (s) => document.querySelector(s);
const AFINIDADES = {
  Inveja: 'Envy', Lamento: 'Gloom', Gula: 'Gluttony', Luxúria: 'Lust',
  Orgulho: 'Pride', Preguiça: 'Sloth', Raiva: 'Wrath',
};
const TIPOS = {
  Cortante: 'Slash', Contundente: 'Blunt', Perfurante: 'Pierce',
  'Contra-Ataque': 'Counter', Guarda: 'Guard', Esquiva: 'Evade',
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

function iconeAtaque({ afinidade, poder, tipo }) {
  if (!AFINIDADES[afinidade] || !['1', '2', '3'].includes(String(poder)) || !TIPOS[tipo]) return null;
  return el('div', { className: 'icone-ataque' },
    el('img', { className: 'moldura-atq', src: icone(AFINIDADES[afinidade] + poder), alt: '' }),
    el('img', { className: 'simbolo', src: icone(TIPOS[tipo]), alt: '' }));
}

let temporizadorEvento = 0, temporizadorRodada = 0;
let inicio = true, eventoVisto = null, rodadaVista = null, combateVisto = null;

function mostrarEvento(e) {
  const dados = Array.isArray(e.dados) ? e.dados.slice(0, 60).map(Number).filter(Number.isFinite) : [];
  const esc = Number.isInteger(e.esc) ? e.esc : -1;
  const moeda = e.moeda === 'cara' || e.moeda === 'coroa' ? e.moeda : '';
  $('#evento').replaceChildren(...[
    el('small', {}, texto(e.quem, 40)),
    el('h2', {}, e.golpe && typeof e.golpe === 'object' ? iconeAtaque(e.golpe) : null, el('span', {}, texto(e.titulo, 60))),
    moeda ? el('img', { className: 'moeda', src: icone(moeda === 'cara' ? 'MoedaCara' : 'MoedaCoroa'), alt: '' }) : null,
    dados.length ? el('div', { className: 'dados' }, ...dados.map((n, i) => el('span', { className: i === esc ? 'escolhido' : '' }, String(n)))) : null,
    el('strong', {}, texto(e.resumo, 120))].filter(Boolean));
  const caixa = $('#evento');
  caixa.hidden = false;
  caixa.classList.remove('entrando');
  void caixa.offsetWidth; // reinicia a animação
  caixa.classList.add('entrando');
  clearTimeout(temporizadorEvento);
  temporizadorEvento = setTimeout(() => { caixa.hidden = true; }, 7000);
}

function mostrarRodada(n) {
  const caixa = $('#rodada');
  caixa.replaceChildren(el('small', {}, 'Nova rodada'), el('strong', {}, 'Rodada ' + n));
  caixa.hidden = false;
  caixa.classList.remove('entrando');
  void caixa.offsetWidth;
  caixa.classList.add('entrando');
  clearTimeout(temporizadorRodada);
  temporizadorRodada = setTimeout(() => { caixa.hidden = true; }, 3500);
}

/* A primeira leitura só registra o estado: abrir ou recarregar o overlay não repete avisos antigos. */
function reagir(d) {
  const e = d?.evento && typeof d.evento === 'object' ? d.evento : null;
  const rodada = d ? Number(d.rodada) || 1 : null;
  if (!inicio) {
    if (e && e.id !== eventoVisto) mostrarEvento(e);
    if (d && d.combate === combateVisto && rodadaVista !== null && rodada > rodadaVista) mostrarRodada(rodada);
  }
  if (e) eventoVisto = e.id;
  rodadaVista = rodada;
  combateVisto = d ? d.combate : null;
  inicio = false;
}

/* Amostra dos ataques da mão: um por vez, com as moedas aparecendo uma a uma. */
let amostraJson = '', cicloAmostra = 0;
function atualizarAmostras(entrada) {
  const lista = (Array.isArray(entrada) ? entrada : []).slice(0, 8).filter((a) => a && typeof a === 'object').map((a) => ({
    nome: texto(a.nome, 40), afinidade: a.afinidade, poder: a.poder, tipo: a.tipo, descricao: texto(a.descricao, 350),
    moedas: (Array.isArray(a.moedas) ? a.moedas : []).slice(0, 5).map((c) => texto(c, 200)),
  }));
  const json = JSON.stringify(lista);
  if (json === amostraJson) return; // mesma lista: não reinicia a rotação
  amostraJson = json;
  clearTimeout(cicloAmostra);
  const caixa = $('#amostra');
  if (!lista.length) { caixa.hidden = true; return; }
  const quadros = lista.reduce((n, a) => n + Math.max(1, a.moedas.length), 0);
  let indice = 0, moeda = 0;
  const passo = () => {
    const a = lista[indice];
    caixa.replaceChildren(...[
      el('div', { className: 'cab' }, iconeAtaque(a), el('strong', {}, a.nome)),
      a.descricao ? el('p', {}, a.descricao) : null,
      a.moedas.length ? el('div', { className: 'moeda-atual' },
        el('img', { src: icone('Moeda' + Math.min(moeda + 1, 10)), alt: '' }),
        el('span', {}, a.moedas[moeda] || 'Moeda ' + (moeda + 1))) : null,
    ].filter(Boolean));
    caixa.hidden = false;
    caixa.classList.remove('entrando');
    void caixa.offsetWidth;
    caixa.classList.add('entrando');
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
    el('h2', {}, el('span', {}, texto(d.combate, 40) || 'Combate'), el('span', {}, 'Rodada ' + (Number(d.rodada) || 1))),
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
        const n = ['1', '2', '3'].includes(String(c.n)) ? String(c.n) : '';
        return el('div', { className: 'carta h' + (oculta ? '0 oculta' : n) },
          el('small', {}, 'Habilidade'), el('strong', {}, oculta ? '???' : n),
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

async function iniciar() {
  const token = new URLSearchParams(location.search).get('k') || '';
  if (!token) return aviso('Link incompleto: falta o código (?k=...).');
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) return aviso('firebase-config.js não está preenchido.');
  const [appSdk, db] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
  const banco = db.getFirestore(appSdk.initializeApp(firebaseConfig));
  db.onSnapshot(db.doc(banco, 'overlays', token), (doc) => {
    if (!doc.exists()) {
      desenhar(null);
      return aviso('Link inválido ou desativado. Gere outro no site.');
    }
    aviso('');
    try {
      desenhar(doc.data().dados ? JSON.parse(doc.data().dados) : null);
    } catch (erro) {
      console.error(erro);
      aviso('Dados do overlay ilegíveis.');
    }
  }, (erro) => {
    console.error(erro);
    aviso('Não foi possível ler o overlay (' + erro.code + '). Confira se o firestore.rules foi publicado.');
  });
}

iniciar().catch((erro) => { console.error(erro); aviso('Falha ao conectar ao Firebase.'); });
