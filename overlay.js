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

function desenhar(d) {
  const lista = Array.isArray(d?.membros) ? d.membros.slice(0, 20) : [];
  if (!d || !lista.length) {
    for (const id of ['iniciativa', 'mao', 'pecados']) $('#' + id).hidden = true;
    return;
  }
  const etiquetas = { atual: 'Atual', proximo: 'Próximo', ultimo: 'Último' };
  $('#iniciativa').replaceChildren(
    el('h2', {}, el('span', {}, texto(d.combate, 40) || 'Combate'), el('span', {}, 'Rodada ' + (Number(d.rodada) || 1))),
    el('div', { className: 'linhas' }, ...lista.map((m) => {
      const marca = ['atual', 'proximo', 'ultimo'].includes(m.tag) ? m.tag : '';
      return el('div', { className: 'linha ' + marca },
        el('span', { className: 'ini' }, Number.isFinite(m.ini) ? String(m.ini) : '–'),
        el('span', { className: 'nome' }, texto(m.nome, 30)),
        marca ? el('span', { className: 'tag' }, etiquetas[marca]) : null);
    })));
  $('#iniciativa').hidden = false;

  const cartas = Array.isArray(d.mao) ? d.mao.slice(0, 20) : [];
  $('#mao').hidden = !cartas.length;
  if (cartas.length) {
    $('#mao').replaceChildren(
      el('h2', {}, 'Mão de ' + texto(d.jogador, 30)),
      el('div', { className: 'cartas' }, ...cartas.map((c) => {
        const n = ['1', '2', '3'].includes(String(c.n)) ? String(c.n) : '';
        return el('div', { className: 'carta h' + n },
          el('small', {}, 'Habilidade'), el('strong', {}, n),
          ...(Array.isArray(c.ataques) ? c.ataques.slice(0, 3) : []).map((a) =>
            el('div', { className: 'golpe' }, iconeAtaque(a || {}), el('span', {}, texto(a?.nome, 30)))));
      })));
  }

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
