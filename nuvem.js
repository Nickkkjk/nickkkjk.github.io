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

const aviso = (mensagem) => {
  $('#portaoMsg').textContent = mensagem;
  App.status(mensagem);
};

/* Mostra a tela de login, escondendo o site. "botoes" lista o que fica visível. */
function trancar(mensagem, botoes = []) {
  $('#modal').close();
  document.body.classList.add('trancado');
  for (const id of ['portaoEntrar', 'btnVerificar', 'btnConfirmei', 'btnOutra']) {
    $('#' + id).hidden = !botoes.includes(id);
  }
  aviso(mensagem);
  App.carregando(mensagem.startsWith('Verificando'));
}

if (firebaseConfig.apiKey && firebaseConfig.projectId) {
  iniciar().catch((erro) => {
    console.error(erro);
    trancar('Não foi possível conectar ao Firebase. Verifique a internet e recarregue a página.');
  });
} else {
  trancar('Login não configurado: preencha o arquivo firebase-config.js.');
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
      aviso(MENSAGENS[erro.code] || 'Não foi possível entrar (' + erro.code + ').');
    }
  };
  $('#btnGoogle').addEventListener('click', () => entrar(new authSdk.GoogleAuthProvider()));
  $('#btnGithub').addEventListener('click', () => entrar(new authSdk.GithubAuthProvider()));
  const sair = async () => {
    App.sairNuvem(); // envia o que estiver pendente antes de encerrar a sessão
    await authSdk.signOut(auth);
  };
  $('#btnSair').addEventListener('click', sair);
  $('#btnOutra').addEventListener('click', sair);

  $('#btnVerificar').addEventListener('click', async () => {
    try {
      await authSdk.sendEmailVerification(auth.currentUser);
      aviso('E-mail enviado. Clique no link recebido (veja também o spam) e depois em "Já confirmei".');
    } catch (erro) {
      console.error(erro);
      aviso('Não foi possível enviar agora. Espere alguns minutos e tente de novo.');
    }
  });
  $('#btnConfirmei').addEventListener('click', () => conferir(auth.currentUser));

  let tentativa = 0; // descarta respostas de uma conta que já saiu

  /* Só libera o site para e-mail confirmado e presente na coleção "permitidos". */
  async function conferir(usuario) {
    const esta = ++tentativa;
    cancelar?.();
    cancelar = null;
    App.sairNuvem();
    if (!usuario) {
      trancar('Entre para acessar suas fichas.', ['portaoEntrar']);
      return;
    }
    trancar('Verificando acesso…', ['btnOutra']);
    const email = usuario.email?.toLowerCase();
    if (!email) {
      trancar('Sua conta não informou um e-mail.', ['btnOutra']);
      return;
    }
    try {
      if (!usuario.emailVerified) await usuario.reload();
      if (esta !== tentativa) return;
      if (!usuario.emailVerified) {
        trancar(`Confirme que o e-mail ${email} é seu.`, ['btnVerificar', 'btnConfirmei', 'btnOutra']);
        return;
      }
      // Atualiza o token se a confirmação aconteceu depois do login.
      const token = await usuario.getIdTokenResult();
      if (!token.claims.email_verified) await usuario.getIdToken(true);
      const permissao = await db.getDoc(db.doc(banco, 'permitidos', email));
      if (esta !== tentativa) return;
      if (!permissao.exists()) {
        trancar(`O e-mail ${email} não está autorizado. Fale com o responsável pelo site.`, ['btnOutra']);
        return;
      }
      // Aceita o campo como boolean ou como texto "true", engano comum no Console.
      const ehAdmin = [true, 'true'].includes(permissao.data()?.admin);
      $('#usuario').textContent = `${usuario.displayName || email} · ${email} · ${ehAdmin ? 'Administrador' : 'Jogador'}`;
      // Perfil usado pelo administrador para saber de quem é cada ficha.
      db.setDoc(db.doc(banco, 'usuarios', usuario.uid), { email, nome: (usuario.displayName || '').slice(0, 100) })
        .catch((erro) => console.warn('Perfil não salvo:', erro.code));
      cancelar = sincronizar(usuario.uid, ehAdmin);
    } catch (erro) {
      console.error(erro);
      if (esta === tentativa) {
        trancar('Não foi possível verificar o acesso (' + erro.code + '). Recarregue a página.', ['btnOutra']);
      }
    }
  }

  authSdk.onAuthStateChanged(auth, conferir);

  /* Operações de nuvem sobre as fichas e imagens de um usuário. */
  function adaptadorDe(uid, vivo, falhou) {
    const colecao = db.collection(banco, 'usuarios', uid, 'fichas');
    const fotos = db.collection(banco, 'usuarios', uid, 'imagens');
    const enviados = new Map(); // id -> último conteúdo conhecido na nuvem

    return {
      colecao,
      enviados,
      async lerImagem(id) {
        const documento = await db.getDoc(db.doc(fotos, id));
        return documento.exists() ? documento.data().dados : '';
      },
      enviarImagem(id, dados) {
        db.setDoc(db.doc(fotos, id), { dados }).catch((erro) => {
          console.error(erro);
          alert('A imagem não foi salva na nuvem. Confira se as regras novas (firestore.rules) foram publicadas.');
        });
      },
      excluirImagem(id) {
        db.deleteDoc(db.doc(fotos, id)).catch((erro) => console.error(erro));
      },
      enviar(fichas) {
        for (const f of fichas) {
          const dados = JSON.stringify(f);
          if (enviados.get(f.id) === dados) continue;
          enviados.set(f.id, dados);
          App.status('Salvando na nuvem…');
          db.setDoc(db.doc(colecao, f.id), { dados, atualizadoEm: Date.now() })
            .then(() => { if (vivo()) App.status('Salvo na nuvem às ' + new Date().toLocaleTimeString('pt-BR')); })
            .catch((erro) => { enviados.delete(f.id); falhou(erro); });
        }
      },
      excluir(id) {
        enviados.delete(id);
        db.deleteDoc(db.doc(colecao, id)).catch(falhou);
      },
      ler(documento) {
        try {
          const ficha = App.normalizar({ ...JSON.parse(documento.data().dados), id: documento.id });
          enviados.set(ficha.id, JSON.stringify(ficha));
          return ficha;
        } catch (erro) {
          console.error('Ficha ilegível na nuvem:', documento.id, erro);
          return null;
        }
      },
    };
  }

  /* Administrador: lista as contas e abre as fichas de uma por vez. */
  function acessoDeAdmin(meuUid, vivo, falhou) {
    let pararPerfis = null;
    let pararConta = null;
    const recusado = (erro) => {
      console.error(erro);
      if (vivo()) {
        App.avisoAlheias(`Não foi possível ler os dados dos jogadores (${erro.code}). ` +
          'Publique o firestore.rules atualizado e recarregue a página.');
      }
    };
    const fecharConta = () => { pararConta?.(); pararConta = null; };

    return {
      meuUid,
      fecharConta,
      iniciar() {
        pararPerfis = db.onSnapshot(db.collection(banco, 'usuarios'), (foto) => {
          App.definirDonos(new Map(foto.docs.map((d) => [d.id, d.data()])));
        }, recusado);
        // Quem tem fichas, mas não entrou desde que o perfil passou a existir, também entra na lista.
        db.getDocs(db.collectionGroup(banco, 'fichas'))
          .then((foto) => {
            if (vivo()) App.contasSemPerfil([...new Set(foto.docs.map((d) => d.ref.parent.parent.id))]);
          })
          .catch(recusado);
      },
      verConta(uid) {
        fecharConta();
        const adaptador = adaptadorDe(uid, vivo, falhou);
        let respondeu = false;
        pararConta = db.onSnapshot(adaptador.colecao, { includeMetadataChanges: true }, (foto) => {
          if (!respondeu && foto.empty && foto.metadata.fromCache) return;
          const alteradas = [];
          const removidas = [];
          for (const mudanca of foto.docChanges()) {
            const { doc } = mudanca;
            if (mudanca.type === 'removed') {
              adaptador.enviados.delete(doc.id);
              removidas.push({ uid, id: doc.id });
              continue;
            }
            if (doc.metadata.hasPendingWrites && adaptador.enviados.has(doc.id)) continue; // feita aqui
            if (adaptador.enviados.get(doc.id) === doc.data().dados) continue;
            const ficha = adaptador.ler(doc);
            if (ficha) alteradas.push({ uid, ficha, adaptador });
          }
          if (!respondeu || alteradas.length || removidas.length) App.aplicarAlheias(alteradas, removidas);
          respondeu = true;
        }, recusado);
      },
      parar() { fecharConta(); pararPerfis?.(); },
    };
  }

  /* Liga a coleção de fichas do usuário ao site. Retorna a função que desliga. */
  function sincronizar(uid, ehAdmin) {
    let ligado = false;
    let ativo = true;
    let gestor = null;
    const vivo = () => ativo;

    const falhou = (erro) => {
      console.error(erro);
      if (!ativo) return;
      App.carregando(false);
      aviso('Erro na nuvem (' + erro.code + '). Exporte a ficha para não perder alterações.');
    };

    const adaptador = adaptadorDe(uid, vivo, falhou);
    const { enviados } = adaptador;

    function primeiraCarga(documentos) {
      let fichas = documentos.map(adaptador.ler).filter(Boolean);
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
      if (ehAdmin) gestor = acessoDeAdmin(uid, vivo, falhou);
      App.entrarNuvem(adaptador, fichas, gestor);
      document.body.classList.remove('trancado');
      App.carregando(false);
      App.status('Conectado. Fichas sincronizadas.');
      if (copiar) adaptador.enviar(fichas);
      gestor?.iniciar();
    }

    aviso('Carregando fichas da nuvem…');
    const desligar = db.onSnapshot(adaptador.colecao, { includeMetadataChanges: true }, (foto) => {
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
          const ficha = adaptador.ler(doc);
          if (ficha) alteradas.push(ficha);
        }
      }
      if (alteradas.length || removidas.length) App.aplicarRemoto(alteradas, removidas);
    }, falhou);

    return () => { ativo = false; desligar(); gestor?.parar(); };
  }
}
