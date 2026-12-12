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

  /* Nome da conta: vem do Google/GitHub a cada entrada e é regravado no perfil (usuarios/{uid}). */
  let nomeFresco = null; // nome informado pelo provedor no login que acabou de acontecer
  let acessoAtual = null; // { uid, email, ehAdmin } depois que o acesso foi liberado
  const nomeDoProvedor = (u) => (u.providerData || []).find((p) => p?.displayName)?.displayName || '';
  const aplicarNome = (usuario, nome) => {
    nomeConta = nome || usuario.email.split('@')[0];
    $('#usuario').textContent = `${nome || usuario.email} · ${acessoAtual.email} · ${acessoAtual.ehAdmin ? 'Administrador' : 'Jogador'}`;
    db.setDoc(db.doc(banco, 'usuarios', usuario.uid), { email: acessoAtual.email, nome: nome.slice(0, 100) })
      .catch((erro) => console.warn('Perfil não salvo:', erro.code));
    if (nome && usuario.displayName !== nome) authSdk.updateProfile(usuario, { displayName: nome }).catch(() => {});
  };

  const entrar = async (provedor) => {
    try {
      const resultado = await authSdk.signInWithPopup(auth, provedor);
      const perfil = authSdk.getAdditionalUserInfo(resultado)?.profile;
      const nome = String(perfil?.name || perfil?.login || '').trim();
      if (nome) {
        nomeFresco = { uid: resultado.user.uid, nome };
        if (acessoAtual && auth.currentUser?.uid === resultado.user.uid) aplicarNome(resultado.user, nome);
      }
    } catch (erro) {
      console.error(erro);
      aviso(MENSAGENS[erro.code] || 'Não foi possível entrar (' + erro.code + ').');
    }
  };
  $('#btnGoogle').addEventListener('click', () => entrar(new authSdk.GoogleAuthProvider()));
  $('#btnGithub').addEventListener('click', () => entrar(new authSdk.GithubAuthProvider()));
  const sair = async () => {
    App.sairNuvem(); // envia o que estiver pendente antes de encerrar a sessão
    acessoAtual = null;
    nomeFresco = null;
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
      trancar('Entre para acessar seus personagens.', ['portaoEntrar']);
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
      // Perfil usado pelo administrador para saber de quem é cada ficha. O nome do provedor (Google ou
      // GitHub) tem prioridade, para acompanhar mudanças feitas na conta de origem.
      acessoAtual = { uid: usuario.uid, email, ehAdmin };
      aplicarNome(usuario, (nomeFresco?.uid === usuario.uid ? nomeFresco.nome : '') || nomeDoProvedor(usuario) || usuario.displayName || '');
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
          (window.avisar || alert)('A imagem não foi salva na nuvem. Confira se as regras novas (firestore.rules) foram publicadas.');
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

  /* Combates: o administrador cria e apaga; os demais só veem aqueles em que participam. */
  function acompanharCombates(meuUid, ehAdmin, vivo) {
    const raiz = db.collection(banco, 'combates');
    const referencia = (id) => db.doc(banco, 'combates', id);
    const membro = (id, m) => db.doc(banco, 'combates', id, 'membros', m);
    // Cópia completa das fichas de jogadores: só o administrador e o próprio dono leem.
    const detalhe = (id, m) => db.doc(banco, 'combates', id, 'detalhes', m);
    const combates = new Map(); // id -> { id, nome, criadoEm, membros, parar }

    const falhou = (erro) => {
      console.error(erro);
      if (vivo()) {
        App.avisoCombates(`Erro no combate (${erro.code}). Confira se o firestore.rules atualizado foi publicado.`);
      }
    };
    const entregar = () => App.definirCombates([...combates.values()]
      .sort((a, b) => a.criadoEm - b.criadoEm)
      .map(({ parar, membros, detalhes, ...resto }) => ({
        ...resto,
        membros: membros.map((m) => ({ ...m, detalhe: detalhes.get(m.id) })),
      })));

    App.entrarCombates({
      meuUid,
      ehAdmin,
      criar(nome) {
        db.setDoc(db.doc(raiz), { nome: nome.slice(0, 80), criadoEm: Date.now(), participantes: [], rodada: 1, turno: 0, autoRolar: false }).catch(falhou);
      },
      apagar(id, membros) {
        const lote = db.writeBatch(banco);
        membros.forEach((m) => {
          lote.delete(membro(id, m));
          lote.delete(detalhe(id, m));
        });
        lote.delete(referencia(id));
        lote.commit().catch(falhou);
      },
      adicionar(id, { id: idMembro, ...dados }, participantes, completo) {
        const lote = db.writeBatch(banco);
        lote.set(membro(id, idMembro), dados);
        if (completo) lote.set(detalhe(id, idMembro), { uid: dados.uid, publico: completo });
        lote.update(referencia(id), { participantes });
        lote.commit().catch(falhou);
      },
      remover(id, idMembro, participantes) {
        const lote = db.writeBatch(banco);
        lote.delete(membro(id, idMembro));
        lote.delete(detalhe(id, idMembro));
        lote.update(referencia(id), { participantes });
        lote.commit().catch(falhou);
      },
      atualizarDetalhe(id, idMembro, uid, publico) {
        db.setDoc(detalhe(id, idMembro), { uid, publico }).catch(falhou);
      },
      atualizarCombate(id, campos) {
        db.updateDoc(referencia(id), campos).catch(falhou);
      },
      atualizar(id, idMembro, campos) {
        db.updateDoc(membro(id, idMembro), campos).catch(falhou);
      },
      overlay: !ehAdmin ? null : {
        apagar: (codigo) => db.deleteDoc(db.doc(banco, 'overlays', codigo)).catch(falhou),
        criar() {
          const bytes = crypto.getRandomValues(new Uint8Array(24));
          const codigo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          return db.setDoc(db.doc(banco, 'overlays', codigo), { dono: meuUid, combate: '', dados: '', atualizadoEm: Date.now() }).catch(falhou);
        },
        atualizar(codigo, campos) {
          db.updateDoc(db.doc(banco, 'overlays', codigo), { ...campos, atualizadoEm: Date.now() }).catch(falhou);
        },
      },
      async lerImagem(uid, id) {
        const documento = await db.getDoc(db.doc(banco, 'usuarios', uid, 'imagens', id));
        return documento.exists() ? documento.data().dados : '';
      },
      async listarFichas(uid) {
        const foto = await db.getDocs(db.collection(banco, 'usuarios', uid, 'fichas'));
        return foto.docs.map((d) => {
          try {
            return App.normalizar({ ...JSON.parse(d.data().dados), id: d.id });
          } catch {
            return null;
          }
        }).filter(Boolean);
      },
    });

    const consulta = ehAdmin ? raiz : db.query(raiz, db.where('participantes', 'array-contains', meuUid));
    const parar = db.onSnapshot(consulta, (foto) => {
      const presentes = new Set(foto.docs.map((d) => d.id));
      for (const [id, c] of combates) {
        if (!presentes.has(id)) { c.parar(); combates.delete(id); }
      }
      for (const d of foto.docs) {
        const dd = d.data();
        const info = {
          nome: dd.nome, criadoEm: dd.criadoEm,
          rodada: Number.isInteger(dd.rodada) ? dd.rodada : 1,
          turno: Number.isInteger(dd.turno) ? dd.turno : 0,
          autoRolar: dd.autoRolar === true,
        };
        if (combates.has(d.id)) {
          Object.assign(combates.get(d.id), info);
          continue;
        }
        const combate = { id: d.id, ...info, membros: [], detalhes: new Map(), parar: () => {} };
        combates.set(d.id, combate);
        const pararMembros = db.onSnapshot(db.collection(banco, 'combates', d.id, 'membros'), (lista) => {
          combate.membros = lista.docs.map((m) => ({ ...m.data(), id: m.id }));
          entregar();
        }, (erro) => {
          // Ao ser retirado do combate, o acesso é negado antes de a lista atualizar.
          if (erro.code !== 'permission-denied') falhou(erro);
          combates.delete(d.id);
          entregar();
        });
        const pararDetalhes = !ehAdmin ? () => {} : db.onSnapshot(db.collection(banco, 'combates', d.id, 'detalhes'), (lista) => {
          combate.detalhes = new Map(lista.docs.map((x) => [x.id, x.data().publico]));
          entregar();
        }, falhou);
        combate.parar = () => { pararMembros(); pararDetalhes(); };
      }
      entregar();
    }, falhou);

    const pararOverlay = !ehAdmin ? () => {} : db.onSnapshot(
      db.query(db.collection(banco, 'overlays'), db.where('dono', '==', meuUid)), (foto) => {
        const d = foto.docs[0];
        App.definirOverlay(d ? { token: d.id, combate: d.data().combate || '' } : null);
      }, falhou);

    return () => { parar(); pararOverlay(); combates.forEach((c) => c.parar()); combates.clear(); };
  }

  /* Cena (tokens), fatos curiosos e escolha dos tokens pelo administrador. */
  let nomeConta = '';

  function acompanharCena(meuUid, ehAdmin, vivo) {
    const falhou = (erro) => {
      console.error(erro);
      if (vivo()) App.avisoCena(`Erro na Cena (${erro.code}). Publique o firestore.rules atualizado.`);
    };
    App.entrarCena({
      meuUid,
      meuNome: nomeConta,
      ehAdmin,
      publicarToken(id, dados) {
        db.setDoc(db.doc(banco, 'tokens', meuUid + '_' + id), { uid: meuUid, dados, atualizadoEm: Date.now() }).catch(falhou);
      },
      publicarTokenDe(uid, id, dados) {
        db.setDoc(db.doc(banco, 'tokens', uid + '_' + id), { uid, dados, atualizadoEm: Date.now() }).catch(falhou);
      },
      apagarTokenDe(uid, id) {
        db.deleteDoc(db.doc(banco, 'tokens', uid + '_' + id)).catch(falhou);
      },
      apagarToken(id) {
        db.deleteDoc(db.doc(banco, 'tokens', meuUid + '_' + id)).catch(falhou);
      },
      publicarCuriosidades(dados) {
        db.setDoc(db.doc(banco, 'curiosidades', meuUid), { dados, atualizadoEm: Date.now() }).catch(falhou);
      },
      publicarCena: !ehAdmin ? null : (itens) => {
        db.setDoc(db.doc(banco, 'cena', 'atual'), { itens, atualizadoEm: Date.now() }).catch(falhou);
      },
      async lerImagem(uid, id) {
        const documento = await db.getDoc(db.doc(banco, 'usuarios', uid, 'imagens', id));
        return documento.exists() ? documento.data().dados : '';
      },
    });
    const paradas = [
      db.onSnapshot(db.doc(banco, 'cena', 'atual'), (d) => App.definirCena(d.exists() ? d.data().itens : ''), falhou),
      db.onSnapshot(db.collection(banco, 'tokens'), (foto) => App.definirTokens(
        foto.docs.map((d) => ({ id: d.id, uid: d.data().uid, dados: d.data().dados }))), falhou),
      db.onSnapshot(db.collection(banco, 'curiosidades'), (foto) => App.definirCuriosidades(
        foto.docs.map((d) => ({ uid: d.id, dados: d.data().dados }))), falhou),
    ];
    return () => paradas.forEach((parar) => parar());
  }

  /* Index de criaturas. O administrador lê e grava a página completa ("indice") e a cópia pública
     ("indicePublico", só com o que está liberado); os jogadores leem apenas a pública. */
  function acompanharIndice(ehAdmin, vivo) {
    const falhou = (erro) => {
      console.error(erro);
      if (vivo()) App.avisoIndice?.(`Erro no Index (${erro.code}). Publique o firestore.rules atualizado.`);
    };
    App.entrarIndice({
      ehAdmin,
      salvarPagina(id, completo, publico) {
        db.setDoc(db.doc(banco, 'indice', id), { dados: completo, atualizadoEm: Date.now() }).catch(falhou);
        db.setDoc(db.doc(banco, 'indicePublico', id), { dados: publico, atualizadoEm: Date.now() }).catch(falhou);
      },
      excluirPagina(id) {
        db.deleteDoc(db.doc(banco, 'indice', id)).catch(falhou);
        db.deleteDoc(db.doc(banco, 'indicePublico', id)).catch(falhou);
      },
      async lerImagem(id) {
        const documento = await db.getDoc(db.doc(banco, 'indiceImagens', id));
        return documento.exists() ? documento.data().dados : '';
      },
      enviarImagem(id, dados) {
        db.setDoc(db.doc(banco, 'indiceImagens', id), { dados }).catch(falhou);
      },
      excluirImagem(id) {
        db.deleteDoc(db.doc(banco, 'indiceImagens', id)).catch((erro) => console.error(erro));
      },
    });
    const parar = db.onSnapshot(db.collection(banco, ehAdmin ? 'indice' : 'indicePublico'),
      (foto) => App.definirIndice(foto.docs.map((d) => ({ id: d.id, dados: d.data().dados }))), falhou);
    return () => parar();
  }

  /* Minigames: bloqueio da aba, convocações do administrador e resultados. */
  function acompanharMinigames(meuUid, ehAdmin, vivo) {
    const falhou = (erro) => {
      console.error(erro);
      if (vivo()) App.avisoMinigames?.(`Erro nos minigames (${erro.code}). Publique o firestore.rules atualizado.`);
    };
    App.entrarMinigames({
      meuUid,
      ehAdmin,
      bloquear(bloqueado) {
        db.setDoc(db.doc(banco, 'minigames', 'config'), { bloqueado: !!bloqueado, atualizadoEm: Date.now() }).catch(falhou);
      },
      forcar(uids, jogo, musica) {
        const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        for (const uid of uids) {
          db.deleteDoc(db.doc(banco, 'minigamesAoVivo', uid)).catch(() => {});
          db.setDoc(db.doc(banco, 'minigamesForcados', uid), { jogo, musica, nonce, status: 'pendente', atualizadoEm: Date.now() }).catch(falhou);
        }
      },
      cancelar(uid) {
        db.deleteDoc(db.doc(banco, 'minigamesForcados', uid)).catch(falhou);
        db.deleteDoc(db.doc(banco, 'minigamesAoVivo', uid)).catch(() => {});
      },
      concluir(resultado, pontos) {
        db.updateDoc(db.doc(banco, 'minigamesForcados', meuUid), { status: 'concluido', resultado, pontos, atualizadoEm: Date.now() }).catch(falhou);
      },
      // Placar ao vivo (jogador convocado) e overlay da música (administrador).
      publicarAoVivo(dados) {
        db.setDoc(db.doc(banco, 'minigamesAoVivo', meuUid), { ...dados, atualizadoEm: Date.now() }).catch((erro) => console.warn('Placar não publicado:', erro.code));
      },
      limparAoVivo(uid) {
        db.deleteDoc(db.doc(banco, 'minigamesAoVivo', uid)).catch(() => {});
      },
      overlayMusica: !ehAdmin ? null : {
        apagar: (codigo) => db.deleteDoc(db.doc(banco, 'overlaysMusica', codigo)).catch(falhou),
        criar() {
          const bytes = crypto.getRandomValues(new Uint8Array(24));
          const codigo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          return db.setDoc(db.doc(banco, 'overlaysMusica', codigo), { dono: meuUid, dados: '', atualizadoEm: Date.now() }).catch(falhou);
        },
        publicar(codigo, dados) {
          return db.setDoc(db.doc(banco, 'overlaysMusica', codigo), { dono: meuUid, dados, atualizadoEm: Date.now() }).catch(falhou);
        },
      },
    });
    const paradas = [
      db.onSnapshot(db.doc(banco, 'minigames', 'config'), (d) => App.definirMinigames(d.exists() ? d.data() : {}), falhou),
      ehAdmin
        ? db.onSnapshot(db.collection(banco, 'minigamesForcados'),
          (foto) => App.definirForcados(foto.docs.map((d) => ({ uid: d.id, ...d.data() }))), falhou)
        : db.onSnapshot(db.doc(banco, 'minigamesForcados', meuUid),
          (d) => App.definirForcado(d.exists() ? d.data() : null), falhou),
    ];
    if (ehAdmin) {
      paradas.push(
        db.onSnapshot(db.collection(banco, 'minigamesAoVivo'),
          (foto) => App.definirAoVivo?.(foto.docs.map((d) => ({ uid: d.id, ...d.data() }))), falhou),
        db.onSnapshot(db.query(db.collection(banco, 'overlaysMusica'), db.where('dono', '==', meuUid)),
          (foto) => App.definirOverlayMusica?.(foto.docs[0] ? { token: foto.docs[0].id } : null), falhou));
    }
    return () => paradas.forEach((parar) => parar());
  }

  /* Estúdio musical: fichas liberadas pelo administrador, música ao vivo e overlay do OBS. */
  function acompanharEstudio(meuUid, ehAdmin, vivo) {
    const falhou = (erro) => {
      console.error(erro);
      if (vivo()) App.avisoEstudio?.(`Erro no Estúdio (${erro.code}). Publique o firestore.rules atualizado.`);
    };
    App.entrarEstudio?.({
      meuUid,
      ehAdmin,
      publicar(dados) {
        db.setDoc(db.doc(banco, 'estudioAoVivo', meuUid), { ...dados, atualizadoEm: Date.now() }).catch((erro) => console.warn('Estúdio não publicado:', erro.code));
      },
      limpar() { db.deleteDoc(db.doc(banco, 'estudioAoVivo', meuUid)).catch(() => {}); },
      liberar: !ehAdmin ? null : (uid, fichaId, liberada) =>
        db.setDoc(db.doc(banco, 'estudioLiberados', uid), { fichas: { [fichaId]: !!liberada }, atualizadoEm: Date.now() }, { merge: true }).catch(falhou),
      listarFichas: !ehAdmin ? null : async (uid) => {
        const foto = await db.getDocs(db.collection(banco, 'usuarios', uid, 'fichas'));
        return foto.docs.map((d) => {
          try {
            const f = JSON.parse(d.data().dados);
            return f.tipo === 'criatura' ? null : { id: d.id, nome: String(f.nome || '') };
          } catch { return null; }
        }).filter(Boolean);
      },
      overlay: !ehAdmin ? null : {
        apagar: (codigo) => db.deleteDoc(db.doc(banco, 'overlaysEstudio', codigo)).catch(falhou),
        criar() {
          const bytes = crypto.getRandomValues(new Uint8Array(24));
          const codigo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          return db.setDoc(db.doc(banco, 'overlaysEstudio', codigo), { dono: meuUid, dados: '', atualizadoEm: Date.now() }).catch(falhou);
        },
        publicar(codigo, dados) {
          return db.setDoc(db.doc(banco, 'overlaysEstudio', codigo), { dono: meuUid, dados, atualizadoEm: Date.now() }).catch(falhou);
        },
      },
    });
    const paradas = [
      db.onSnapshot(db.doc(banco, 'estudioLiberados', meuUid),
        (d) => App.definirEstudioLiberadas?.(d.exists() ? d.data().fichas || {} : {}), falhou),
    ];
    if (ehAdmin) {
      paradas.push(
        db.onSnapshot(db.collection(banco, 'estudioLiberados'),
          (foto) => App.definirEstudioTodas?.(Object.fromEntries(foto.docs.map((d) => [d.id, d.data().fichas || {}]))), falhou),
        db.onSnapshot(db.collection(banco, 'estudioAoVivo'),
          (foto) => App.definirEstudioAoVivo?.(foto.docs.map((d) => ({ uid: d.id, ...d.data() }))), falhou),
        db.onSnapshot(db.query(db.collection(banco, 'overlaysEstudio'), db.where('dono', '==', meuUid)),
          (foto) => App.definirOverlayEstudio?.(foto.docs[0] ? { token: foto.docs[0].id } : null), falhou));
    }
    return () => paradas.forEach((parar) => parar());
  }

  /* Liga a coleção de fichas do usuário ao site. Retorna a função que desliga. */
  function sincronizar(uid, ehAdmin) {
    let ligado = false;
    let ativo = true;
    let gestor = null;
    let pararCombates = null;
    let pararCena = null;
    let pararIndice = null;
    let pararMinigames = null;
    let pararEstudio = null;
    const vivo = () => ativo;

    const falhou = (erro) => {
      console.error(erro);
      if (!ativo) return;
      App.carregando(false);
      aviso('Erro na nuvem (' + erro.code + '). Exporte o personagem para não perder alterações.');
    };

    const adaptador = adaptadorDe(uid, vivo, falhou);
    const { enviados } = adaptador;

    function primeiraCarga(documentos) {
      let fichas = documentos.map(adaptador.ler).filter(Boolean);
      let copiar = false;
      if (!fichas.length) {
        const locais = App.fichasLocais();
        copiar = locais.length > 0 &&
          confirm(`Copiar ${locais.length} personagem(ns) deste navegador para a sua conta?`);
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
      App.status('Conectado. Personagens sincronizados.');
      if (copiar) adaptador.enviar(fichas);
      gestor?.iniciar();
      pararCombates = acompanharCombates(uid, ehAdmin, vivo);
      pararCena = acompanharCena(uid, ehAdmin, vivo);
      pararIndice = acompanharIndice(ehAdmin, vivo);
      pararMinigames = acompanharMinigames(uid, ehAdmin, vivo);
      pararEstudio = acompanharEstudio(uid, ehAdmin, vivo);
    }

    aviso('Carregando Personagens da nuvem…');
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

    return () => { ativo = false; desligar(); gestor?.parar(); pararCombates?.(); pararCena?.(); pararIndice?.(); pararMinigames?.(); pararEstudio?.(); };
  }
}
