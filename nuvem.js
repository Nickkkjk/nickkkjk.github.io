// Login e sincronização das fichas com o Firebase.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const App = window.App;
const $ = (s) => document.querySelector(s);

const MENSAGENS = {
  'auth/popup-closed-by-user': 'Login cancelado.',
  'auth/cancelled-popup-request': 'Login cancelado.',
  'auth/popup-blocked': 'O navegador bloqueou a janela de login. Libere pop-ups e tente de novo.',
  'auth/unauthorized-domain': 'Domínio não autorizado. Adicione-o em Authentication > Configurações > Domínios autorizados.',
  'auth/operation-not-allowed': 'Este tipo de login não está ativado no Console do Firebase.',
  'auth/account-exists-with-different-credential': 'Este e-mail já entrou por outro método. Use o mesmo botão da primeira vez.',
};

if (firebaseConfig.apiKey && firebaseConfig.projectId) {
  iniciar().catch((erro) => {
    console.error(erro);
    App.status('Não foi possível conectar ao Firebase. Salvando só neste navegador.');
  });
}

async function iniciar() {
  const [appSdk, authSdk, db] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  // O cache persistente guarda alterações feitas sem internet e as envia depois.
  const banco = db.initializeFirestore(app, {
    localCache: db.persistentLocalCache({ tabManager: db.persistentMultipleTabManager() }),
  });

  let cancelar = null;

  const entrar = async (provedor) => {
    try {
      await authSdk.signInWithPopup(auth, provedor);
    } catch (erro) {
      console.error(erro);
      App.status(MENSAGENS[erro.code] || 'Não foi possível entrar (' + erro.code + ').');
    }
  };
  $('#btnGoogle').addEventListener('click', () => entrar(new authSdk.GoogleAuthProvider()));
  $('#btnGithub').addEventListener('click', () => entrar(new authSdk.GithubAuthProvider()));
  $('#btnSair').addEventListener('click', async () => {
    App.sairNuvem(); // envia o que estiver pendente antes de encerrar a sessão
    await authSdk.signOut(auth);
    App.status('Você saiu. Mostrando as fichas deste navegador.');
  });

  authSdk.onAuthStateChanged(auth, (usuario) => {
    cancelar?.();
    cancelar = null;
    App.sairNuvem();
    $('#btnGoogle').hidden = $('#btnGithub').hidden = !!usuario;
    $('#btnSair').hidden = !usuario;
    $('#usuario').textContent = usuario ? (usuario.displayName || usuario.email || 'Conectado') : '';
    if (usuario) cancelar = sincronizar(usuario.uid);
  });
  $('#conta').hidden = false;

  /* Liga a coleção de fichas do usuário ao site. Retorna a função que desliga. */
  function sincronizar(uid) {
    const colecao = db.collection(banco, 'usuarios', uid, 'fichas');
    const enviados = new Map(); // id -> último conteúdo conhecido na nuvem
    let ligado = false;
    let ativo = true;

    const falhou = (erro) => {
      console.error(erro);
      if (ativo) App.status('Erro na nuvem (' + erro.code + '). Exporte a ficha para não perder alterações.');
    };

    const adaptador = {
      enviar(fichas) {
        for (const f of fichas) {
          const dados = JSON.stringify(f);
          if (enviados.get(f.id) === dados) continue;
          enviados.set(f.id, dados);
          App.status('Salvando na nuvem…');
          db.setDoc(db.doc(colecao, f.id), { dados, atualizadoEm: Date.now() })
            .then(() => { if (ativo) App.status('Salvo na nuvem às ' + new Date().toLocaleTimeString('pt-BR')); })
            .catch((erro) => { enviados.delete(f.id); falhou(erro); });
        }
      },
      excluir(id) {
        enviados.delete(id);
        db.deleteDoc(db.doc(colecao, id)).catch(falhou);
      },
    };

    const ler = (documento) => {
      try {
        const ficha = App.normalizar({ ...JSON.parse(documento.data().dados), id: documento.id });
        enviados.set(ficha.id, JSON.stringify(ficha));
        return ficha;
      } catch (erro) {
        console.error('Ficha ilegível na nuvem:', documento.id, erro);
        return null;
      }
    };

    function primeiraCarga(documentos) {
      let fichas = documentos.map(ler).filter(Boolean);
      let copiar = false;
      if (!fichas.length) {
        const locais = App.fichasLocais();
        copiar = locais.length > 0 &&
          confirm(`Copiar ${locais.length} ficha(s) deste navegador para a sua conta?`);
        if (copiar) {
          fichas = locais;
        } else {
          // Ficha em branco: só é enviada se for alterada.
          const nova = App.normalizar();
          enviados.set(nova.id, JSON.stringify(nova));
          fichas = [nova];
        }
      }
      App.entrarNuvem(adaptador, fichas);
      App.status('Conectado. Fichas sincronizadas.');
      if (copiar) adaptador.enviar(fichas);
    }

    App.status('Carregando fichas da nuvem…');
    const desligar = db.onSnapshot(colecao, { includeMetadataChanges: true }, (foto) => {
      if (!ligado) {
        // Um cache vazio não significa conta vazia: espera a resposta do servidor.
        if (foto.empty && foto.metadata.fromCache) return;
        ligado = true;
        primeiraCarga(foto.docs);
        return;
      }
      const alteradas = [];
      const removidas = [];
      for (const mudanca of foto.docChanges()) {
        const { doc } = mudanca;
        if (doc.metadata.hasPendingWrites) continue; // alteração feita aqui mesmo
        if (mudanca.type === 'removed') {
          enviados.delete(doc.id);
          removidas.push(doc.id);
        } else if (enviados.get(doc.id) !== doc.data().dados) {
          const ficha = ler(doc);
          if (ficha) alteradas.push(ficha);
        }
      }
      if (alteradas.length || removidas.length) App.aplicarRemoto(alteradas, removidas);
    }, falhou);

    return () => { ativo = false; desligar(); };
  }
}
