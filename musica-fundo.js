/* Música de fundo do site.
   - Todos os jogadores ouvem a lista configurada pelo administrador (aba "Música" da administração).
   - Cada pessoa pode pausar, pular e ajustar o próprio volume (fica salvo só neste navegador).
   - A lista fica no Firestore (documento musicaFundo/config); os arquivos ficam na pasta musicas-fundo/
     do site, ou em qualquer link https direto para um áudio. */
(() => {
  const PASTA = 'musicas-fundo/';
  const MAX_FAIXAS = 60;
  const CHAVE_LOCAL = 'limbus.musicaFundo';
  const PADRAO = { ativa: true, modo: 'ordem', volume: 0.35, faixas: [] };

  let acesso = null; // { ehAdmin, salvar(textoJson) }
  let cfg = { ...PADRAO };
  let fila = []; // índices das faixas na ordem de reprodução
  let pos = 0;
  let gesto = false;
  let pausaJogo = false; // minigame aberto
  let testando = false; // administrador ouvindo uma prévia
  let falhas = 0;
  let parou = false; // todas as faixas falharam
  let inicioCombinado = null; // carimbo a partir do qual a playlist toca; null = nada a sincronizar
  let passosSync = 0;
  let agoraAplicado; // carimbo do último "tocar agora" do administrador já aplicado aqui
  let local = { mutado: false, volume: 1 };
  try { Object.assign(local, JSON.parse(localStorage.getItem(CHAVE_LOCAL) || '{}')); } catch { /* sem armazenamento */ }
  const gravarLocal = () => { try { localStorage.setItem(CHAVE_LOCAL, JSON.stringify(local)); } catch { /* ignora */ } };

  const audio = new Audio();
  audio.preload = 'none';
  let rampa = 0;

  /* ---------- Dados ---------- */
  const limitar = (n, a, b) => Math.min(b, Math.max(a, n));
  const idNovo = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function urlDaFaixa(texto) {
    const t = String(texto || '').trim();
    if (/^https:\/\//i.test(t)) { try { return new URL(t).href; } catch { return ''; } }
    if (!t || t.startsWith('/') || t.includes('..') || /^[a-z][a-z0-9+.-]*:/i.test(t) || t.includes('\\')) return '';
    return PASTA + t.split('/').map(encodeURIComponent).join('/');
  }
  const nomeDoArquivo = (t) => {
    const ultimo = String(t).split(/[/?#]/).filter(Boolean).pop() || String(t);
    let n = ultimo;
    try { n = decodeURIComponent(ultimo); } catch { /* mantém */ }
    return n.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'Faixa';
  };
  function normalizar(bruto) {
    let d = bruto;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } }
    d = d && typeof d === 'object' ? d : {};
    const faixas = (Array.isArray(d.faixas) ? d.faixas : []).slice(0, MAX_FAIXAS).map((f) => ({
      id: typeof f?.id === 'string' && f.id ? f.id.slice(0, 20) : idNovo(),
      nome: String(f?.nome ?? '').slice(0, 80),
      url: String(f?.url ?? '').slice(0, 500),
    })).filter((f) => f.url);
    return {
      ativa: d.ativa !== false,
      modo: d.modo === 'aleatorio' ? 'aleatorio' : 'ordem',
      volume: Number.isFinite(Number(d.volume)) ? limitar(Number(d.volume), 0, 1) : PADRAO.volume,
      agora: typeof d.agora?.id === 'string' && d.agora.id ? { id: d.agora.id.slice(0, 20), n: Number(d.agora.n) || 0 } : null,
      faixas,
    };
  }

  /* ---------- Reprodução ---------- */
  const faixaAtual = () => cfg.faixas[fila[pos]] || null;
  const volumeAlvo = () => limitar(cfg.volume * limitar(Number(local.volume) || 0, 0, 1), 0, 1);
  const deveTocar = () => cfg.ativa && cfg.faixas.length > 0 && !local.mutado && !pausaJogo && !testando && !parou && gesto;

  /* A ordem aleatória é sorteada com uma semente combinada (o carimbo do "tocar agora"), então todos
     os jogadores ficam com a mesma fila e ouvem a mesma faixa ao mesmo tempo. */
  function sorteador(semente) {
    let a = Math.floor(semente) | 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function montarFila(idAtual) {
    const n = cfg.faixas.length;
    fila = Array.from({ length: n }, (_, i) => i);
    if (cfg.modo === 'aleatorio') {
      const r = sorteador(cfg.agora?.n || 1);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [fila[i], fila[j]] = [fila[j], fila[i]]; }
    }
    const achou = idAtual ? fila.findIndex((i) => cfg.faixas[i].id === idAtual) : -1;
    pos = Math.max(0, achou);
  }

  /* "Tocar agora" do administrador: todos pulam para a faixa escolhida. */
  function saltarSe(a) {
    if (!a || !cfg.faixas.some((f) => f.id === a.id)) return false;
    if (agoraAplicado !== undefined && a.n === agoraAplicado) return false;
    agoraAplicado = a.n;
    inicioCombinado = a.n;
    passosSync = 0;
    montarFila(a.id);
    parou = false; falhas = 0;
    audio.pause();
    carregar(true);
    return true;
  }

  function ir(passo) {
    if (!cfg.faixas.length) return;
    pos = (pos + passo + fila.length) % fila.length;
    carregar(true);
  }

  function carregar(tocar) {
    const f = faixaAtual();
    if (!f) { audio.pause(); audio.removeAttribute('src'); audio.load(); desenhar(); return; }
    const url = urlDaFaixa(f.url);
    if (!url) { falhou(); return; }
    audio.src = url;
    audio.volume = 0;
    if (tocar && deveTocar()) iniciar();
    desenhar();
  }

  function iniciar() {
    if (!audio.src) return;
    const p = audio.play();
    if (p) p.then(() => { subir(); desenhar(); }).catch((e) => { if (e?.name === 'NotAllowedError') gesto = false; desenhar(); });
  }

  function subir() { mudarVolume(volumeAlvo(), 700); }
  function mudarVolume(alvo, ms, aoFim) {
    clearInterval(rampa);
    const ini = audio.volume;
    const t0 = performance.now();
    if (!ms) { audio.volume = alvo; aoFim?.(); return; }
    rampa = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = limitar(ini + (alvo - ini) * k, 0, 1);
      if (k >= 1) { clearInterval(rampa); aoFim?.(); }
    }, 40);
  }

  function falhou() {
    falhas++;
    if (falhas >= cfg.faixas.length) { parou = true; audio.pause(); desenhar(); return; }
    ir(1);
  }

  /* Liga ou desliga conforme as condições (config, gesto do usuário, minigame aberto...). */
  function ajustar() {
    if (deveTocar()) {
      if (!audio.src) carregar(true);
      else if (audio.paused) iniciar();
      else mudarVolume(volumeAlvo(), 300);
    } else if (!audio.paused) {
      mudarVolume(0, 400, () => { if (!deveTocar()) audio.pause(); });
    }
    desenhar();
  }

  /* Quem entra depois (ou só pode tocar depois do primeiro clique) pula para o ponto em que a música combinada já está. */
  audio.addEventListener('loadedmetadata', () => {
    if (inicioCombinado === null) return;
    let falta = (Date.now() - inicioCombinado) / 1000;
    if (falta < 1.5) { inicioCombinado = null; return; }
    const dur = audio.duration;
    if (!Number.isFinite(dur) || dur <= 0) { inicioCombinado = null; return; }
    if (falta < dur - 1) { audio.currentTime = falta; inicioCombinado = null; return; }
    // Essa faixa já acabou: avança na fila descontando a duração (no máximo algumas voltas).
    if (++passosSync > Math.max(6, fila.length * 3)) { inicioCombinado = null; return; }
    inicioCombinado += dur * 1000;
    pos = (pos + 1) % fila.length;
    carregar(true);
  });
  audio.addEventListener('ended', () => { falhas = 0; inicioCombinado = null; ir(1); });
  audio.addEventListener('playing', () => { falhas = 0; desenhar(); });
  audio.addEventListener('error', () => { if (audio.src) falhou(); });

  const primeiroGesto = () => {
    if (gesto) return;
    gesto = true;
    ajustar();
  };
  document.addEventListener('pointerdown', primeiroGesto, { capture: true });
  document.addEventListener('keydown', primeiroGesto, { capture: true });

  /* Pausa enquanto um minigame (que tem música própria) estiver aberto. */
  function vigiarJanelas() {
    const janelas = ['minigame', 'editorMapa'].map((id) => document.getElementById(id)).filter(Boolean);
    const checar = () => {
      const aberto = janelas.some((j) => j.open);
      if (aberto !== pausaJogo) { pausaJogo = aberto; ajustar(); }
    };
    const obs = new MutationObserver(checar);
    for (const j of janelas) obs.observe(j, { attributes: true, attributeFilter: ['open'] });
  }

  /* ---------- Controle pequeno (todos) ---------- */
  let caixa;
  let nomeEl;
  let botaoTocar;
  let volumeEl;
  let painelAberto = false;
  const $ = (s) => document.querySelector(s);

  function montarControle() {
    const botaoNota = el('button', { type: 'button', className: 'mf-nota', title: 'Música de fundo', ariaLabel: 'Música de fundo', onclick: () => { painelAberto = !painelAberto; desenhar(); } }, '♪');
    nomeEl = el('span', { className: 'mf-nome' });
    botaoTocar = el('button', { type: 'button', title: 'Tocar ou pausar', ariaLabel: 'Tocar ou pausar a música', onclick: () => {
      local.mutado = !local.mutado; gravarLocal(); if (!local.mutado) parou = false; gesto = true; ajustar();
    } });
    const proxima = el('button', { type: 'button', title: 'Próxima faixa', ariaLabel: 'Próxima faixa', onclick: () => { gesto = true; local.mutado = false; gravarLocal(); parou = false; falhas = 0; ir(1); } }, '⏭');
    volumeEl = el('input', { type: 'range', min: 0, max: 100, step: 1, ariaLabel: 'Volume da música', oninput: () => {
      local.volume = Number(volumeEl.value) / 100; gravarLocal(); if (!audio.paused) mudarVolume(volumeAlvo(), 0);
    } });
    const painel = el('div', { className: 'mf-painel' }, nomeEl, el('div', { className: 'mf-botoes' }, botaoTocar, proxima, volumeEl));
    caixa = el('div', { id: 'musicaFundo', className: 'musica-fundo', hidden: true }, botaoNota, painel);
    document.body.append(caixa);
  }

  function desenhar() {
    if (caixa) {
      const existe = cfg.ativa && cfg.faixas.length > 0 && !!acesso;
      caixa.hidden = !existe;
      caixa.classList.toggle('aberta', painelAberto || (existe && !gesto && !local.mutado));
      const tocando = !audio.paused && deveTocar();
      caixa.classList.toggle('tocando', tocando);
      const f = faixaAtual();
      nomeEl.textContent = parou ? 'Não foi possível tocar as faixas.' : pausaJogo ? 'Em pausa durante o minigame' : !gesto && !local.mutado ? 'Clique em qualquer lugar para começar' : f ? (f.nome || nomeDoArquivo(f.url)) : '';
      botaoTocar.textContent = local.mutado ? '▶' : '❚❚';
      botaoTocar.title = local.mutado ? 'Ligar a música' : 'Pausar a música';
      volumeEl.value = String(Math.round(limitar(Number(local.volume) || 0, 0, 1) * 100));
    }
  }

  /* ---------- Recebe a configuração ---------- */
  let ultimoTexto = null;
  function definir(texto) {
    if (texto === ultimoTexto) return;
    ultimoTexto = texto;
    const anterior = faixaAtual();
    cfg = normalizar(texto);
    parou = false; falhas = 0;
    const mesma = anterior && cfg.faixas.find((f) => f.id === anterior.id && f.url === anterior.url);
    if (saltarSe(cfg.agora)) { /* já trocou de faixa */ } else if (mesma && cfg.ativa) {
      montarFila(mesma.id);
      audio.volume = audio.paused ? 0 : volumeAlvo();
    } else {
      montarFila(null);
      audio.pause(); audio.removeAttribute('src');
      if (cfg.faixas.length) carregar(false);
    }
    if (cfg.agora && agoraAplicado === undefined) agoraAplicado = cfg.agora.n;
    ajustar();
    administracao.aoReceber?.();
  }

  /* Lista os áudios da pasta: pela API do GitHub (sites do GitHub Pages) ou, se não der, por musicas-fundo/lista.txt. */
  const EXT_AUDIO = /\.(mp3|ogg|oga|wav|m4a|aac|opus|flac|webm)$/i;
  async function listarPasta() {
    const achados = new Set();
    let erro = '';
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    const repo = window.MUSICA_REPO_GITHUB || (m ? `${m[1]}/${location.pathname.split('/')[1] || m[0]}` : '');
    if (repo) {
      try {
        const r = await fetch(`https://api.github.com/repos/${repo}/contents/${PASTA.replace(/\/$/, '')}`, { headers: { Accept: 'application/vnd.github+json' } });
        if (r.ok) { for (const f of await r.json()) { if (f.type === 'file' && EXT_AUDIO.test(f.name)) achados.add(f.name); } }
        else if (r.status === 403) erro = 'O GitHub limitou as consultas por agora; tente de novo em alguns minutos.';
      } catch { /* cai para lista.txt */ }
    }
    try {
      const r = await fetch(`${PASTA}lista.txt?_=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) for (const linha of (await r.text()).split('\n')) { const t = linha.trim(); if (t && !t.startsWith('#') && EXT_AUDIO.test(t)) achados.add(t); }
    } catch { /* sem lista.txt */ }
    if (!achados.size && !erro) erro = `Nenhum áudio encontrado em "${PASTA}". Coloque os arquivos lá e publique o site (se a lista não aparecer sozinha, crie ${PASTA}lista.txt com um nome de arquivo por linha).`;
    return { arquivos: [...achados].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })), erro };
  }

  /* ---------- Painel do administrador ---------- */
  const administracao = { aoReceber: null };
  let prev; // áudio de teste

  function montarAdmin() {
    const raiz = $('#musicaAdmin');
    if (!raiz) return;
    let est = normalizar(cfg);
    let pendente = 0;
    let ultimoEnviado = null;
    const status = el('p', { className: 'dica', role: 'status' });
    const lista = el('div', { className: 'mf-lista' });

    const salvarAgora = () => {
      pendente = 0;
      const texto = JSON.stringify(est);
      ultimoEnviado = texto;
      ultimoTexto = texto; // o eco do Firestore não redesenha nada
      const idAntes = faixaAtual()?.id ?? null;
      cfg = normalizar(est);
      acesso?.salvar(texto);
      status.textContent = 'Salvo. Os jogadores recebem a mudança na hora.';
      if (!saltarSe(cfg.agora)) {
        montarFila(idAntes);
        if (!cfg.faixas.length) { audio.pause(); audio.removeAttribute('src'); }
        else if (!audio.src || !faixaAtual() || (idAntes && faixaAtual().id !== idAntes)) { audio.pause(); carregar(false); }
      }
      ajustar();
      desenharBiblioteca?.();
    };
    const agendar = () => { status.textContent = 'Salvando…'; clearTimeout(pendente); pendente = setTimeout(salvarAgora, 700); };

    const parar = () => { if (prev) { prev.pause(); prev.removeAttribute('src'); prev = null; } if (testando) { testando = false; ajustar(); } lista.querySelectorAll('.testando').forEach((b) => { b.classList.remove('testando'); b.textContent = '▶'; }); };
    function testar(url, botao) {
      const estavaTestando = botao.classList.contains('testando');
      parar();
      if (estavaTestando) return;
      const u = urlDaFaixa(url);
      if (!u) { status.textContent = 'Endereço inválido: escreva o nome do arquivo (ex.: tema.mp3) ou um link https://…'; return; }
      prev = new Audio(u); prev.volume = Math.max(0.2, est.volume);
      testando = true; ajustar();
      botao.classList.add('testando'); botao.textContent = '■';
      prev.addEventListener('error', () => { status.textContent = `Não consegui abrir "${url}". Confira o nome (a pasta é ${PASTA}) ou o link.`; parar(); });
      prev.addEventListener('ended', parar);
      prev.play().then(() => { status.textContent = 'Tocando o teste…'; }).catch(() => { status.textContent = 'O navegador não deixou tocar o teste.'; parar(); });
    }

    function desenharLista() {
      parar();
      lista.replaceChildren(...(est.faixas.length ? est.faixas.map((f, i) => {
        const nome = el('input', { type: 'text', value: f.nome, placeholder: nomeDoArquivo(f.url), maxLength: 80, ariaLabel: 'Nome da faixa', oninput: () => { f.nome = nome.value; agendar(); } });
        const url = el('input', { type: 'text', value: f.url, maxLength: 500, ariaLabel: 'Arquivo ou link da faixa', oninput: () => { f.url = url.value.trim(); agendar(); } });
        const btn = (t, titulo, fn, cls = '') => el('button', { type: 'button', className: cls, title: titulo, ariaLabel: titulo, onclick: fn }, t);
        const mover = (d) => { const j = i + d; if (j < 0 || j >= est.faixas.length) return; [est.faixas[i], est.faixas[j]] = [est.faixas[j], est.faixas[i]]; desenharLista(); agendar(); };
        const teste = btn('▶', 'Testar esta faixa (só você ouve)', () => testar(f.url, teste));
        const agora = btn('Tocar agora', 'Fazer todos os jogadores ouvirem esta faixa agora', () => {
          est.agora = { id: f.id, n: Date.now() };
          clearTimeout(pendente); salvarAgora(); desenharLista();
        }, 'mf-agora');
        const tocandoEssa = faixaAtual()?.id === f.id && est.ativa;
        return el('div', { className: 'mf-faixa' + (tocandoEssa ? ' atual' : '') }, el('span', { className: 'mf-num' }, tocandoEssa ? '♪' : String(i + 1)), nome, url,
          el('span', { className: 'mf-acoes' }, teste, agora, btn('▲', 'Subir', () => mover(-1)), btn('▼', 'Descer', () => mover(1)),
            btn('✕', 'Remover', async () => {
              if (typeof confirmar === 'function' && !(await confirmar(`Remover "${f.nome || nomeDoArquivo(f.url)}" da lista?`, 'Remover'))) return;
              est.faixas.splice(i, 1); if (est.agora?.id === f.id) est.agora = null; redesenhar(); agendar();
            }, 'perigo')));
      }) : [el('p', { className: 'dica' }, 'Nenhuma faixa ainda. Adicione abaixo.')]));
    }

    const ativa = el('input', { type: 'checkbox', checked: est.ativa, onchange: () => { est.ativa = ativa.checked; agendar(); } });
    const modo = el('select', { ariaLabel: 'Ordem de reprodução', onchange: () => { est.modo = modo.value; agendar(); } },
      el('option', { value: 'ordem' }, 'Na ordem da lista'), el('option', { value: 'aleatorio' }, 'Aleatória'));
    const vol = el('input', { type: 'range', min: 0, max: 100, step: 1, ariaLabel: 'Volume geral', oninput: () => { est.volume = Number(vol.value) / 100; volTxt.textContent = vol.value + '%'; agendar(); } });
    const volTxt = el('span', {});

    const novoNome = el('input', { type: 'text', placeholder: 'Nome (opcional)', maxLength: 80, ariaLabel: 'Nome da nova faixa' });
    const novoUrl = el('input', { type: 'text', placeholder: 'Arquivo (ex.: tema.mp3) ou link https://…', maxLength: 500, ariaLabel: 'Arquivo ou link da nova faixa' });
    const adicionar = (url, nome) => {
      const u = String(url).trim();
      if (!u) return false;
      if (!urlDaFaixa(u)) { status.textContent = `"${u.slice(0, 60)}" não é válido: use o nome do arquivo (sem "..") ou um link https://…`; return false; }
      if (est.faixas.length >= MAX_FAIXAS) { status.textContent = `Limite de ${MAX_FAIXAS} faixas.`; return false; }
      est.faixas.push({ id: idNovo(), nome: String(nome || '').trim().slice(0, 80), url: u.slice(0, 500) });
      return true;
    };
    const botaoAdd = el('button', { type: 'button', className: 'primario', onclick: () => {
      if (adicionar(novoUrl.value, novoNome.value)) { novoUrl.value = ''; novoNome.value = ''; redesenhar(); agendar(); novoUrl.focus(); }
    } }, 'Adicionar');
    novoUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') botaoAdd.click(); });
    const varias = el('textarea', { rows: 4, placeholder: 'tema1.mp3\ntema2.mp3 | Nome da faixa\nhttps://site.com/musica.mp3 | Outra faixa', ariaLabel: 'Várias faixas de uma vez' });
    const botaoVarias = el('button', { type: 'button', onclick: () => {
      let n = 0;
      for (const linha of varias.value.split('\n')) {
        const [u, ...resto] = linha.split('|');
        if (u.trim() && adicionar(u, resto.join('|'))) n++;
      }
      if (n) { varias.value = ''; redesenhar(); agendar(); status.textContent = `${n} faixa(s) adicionada(s).`; }
    } }, 'Adicionar todas');

    /* Arquivos que já estão na pasta do site: dá para montar a playlist só clicando. */
    const biblioteca = el('div', { className: 'mf-biblioteca' });
    const marcadas = new Set();
    let arquivos = null; // null = carregando
    let erroPasta = '';
    const jaNaLista = (nome) => est.faixas.some((f) => f.url === nome);
    function desenharBiblioteca() {
      if (arquivos === null) { biblioteca.replaceChildren(el('p', { className: 'dica' }, 'Procurando arquivos na pasta…')); return; }
      const faltam = arquivos.filter((a) => !jaNaLista(a));
      biblioteca.replaceChildren(
        el('div', { className: 'mf-barra-bib' },
          el('button', { type: 'button', onclick: carregarPasta }, '↻ Atualizar'),
          el('button', { type: 'button', disabled: !faltam.length, onclick: () => {
            let n = 0; for (const a of faltam) if (adicionar(a, '')) n++;
            if (n) { redesenhar(); agendar(); status.textContent = `${n} faixa(s) adicionada(s) à playlist.`; }
          } }, faltam.length ? `Adicionar todas que faltam (${faltam.length})` : 'Todas já estão na playlist'),
          el('button', { type: 'button', onclick: () => { marcadas.clear(); if (marcadas.size === 0 && arquivos) arquivos.forEach((a) => marcadas.add(a)); desenharBiblioteca(); } }, 'Selecionar todas'),
          el('button', { type: 'button', disabled: !marcadas.size, onclick: () => { marcadas.clear(); desenharBiblioteca(); } }, 'Limpar seleção'),
          el('button', { type: 'button', className: 'primario', disabled: !marcadas.size, title: 'A playlist passa a ter só as faixas marcadas e todos ouvem agora', onclick: () => {
            const escolhidas = arquivos.filter((a) => marcadas.has(a));
            est.faixas = escolhidas.map((a) => est.faixas.find((f) => f.url === a) || { id: idNovo(), nome: '', url: a });
            est.agora = { id: est.faixas[0].id, n: Date.now() };
            clearTimeout(pendente); salvarAgora(); marcadas.clear(); redesenhar();
            status.textContent = `Tocando para todos: ${escolhidas.length} faixa(s) selecionada(s).`;
          } }, `Tocar selecionadas para todos${marcadas.size ? ` (${marcadas.size})` : ''}`)),
        arquivos.length ? el('div', { className: 'mf-arquivos' }, ...arquivos.map((a) => {
          const na = jaNaLista(a);
          const teste = el('button', { type: 'button', title: 'Testar (só você ouve)', ariaLabel: 'Testar ' + a, onclick: () => testar(a, teste) }, '▶');
          const caixa = el('input', { type: 'checkbox', checked: marcadas.has(a), ariaLabel: 'Selecionar ' + a, onchange: () => { if (caixa.checked) marcadas.add(a); else marcadas.delete(a); desenharBiblioteca(); } });
          return el('div', { className: 'mf-arquivo' + (na ? ' na-lista' : '') }, el('label', { className: 'mf-arq-nome' }, caixa, ' ' + a), teste,
            el('button', { type: 'button', disabled: na, onclick: () => { if (adicionar(a, '')) { redesenhar(); agendar(); } } }, na ? '✓ Na playlist' : '+ Adicionar'));
        })) : el('p', { className: 'dica' }, erroPasta || `Nenhum áudio encontrado na pasta "${PASTA}".`));
    }
    async function carregarPasta() {
      arquivos = null; desenharBiblioteca();
      const r = await listarPasta();
      arquivos = r.arquivos; erroPasta = r.erro; desenharBiblioteca();
    }
    const redesenhar = () => { desenharLista(); desenharBiblioteca(); };

    raiz.replaceChildren(
      el('div', { className: 'mf-config' },
        el('label', { className: 'mf-linha' }, ativa, ' Tocar música de fundo para todos'),
        el('label', { className: 'mf-linha' }, 'Ordem: ', modo),
        el('label', { className: 'mf-linha' }, 'Volume geral: ', vol, volTxt)),
      el('h3', {}, 'Playlist'),
      el('p', { className: 'dica' }, 'Toca de cima para baixo e recomeça. "Tocar agora" faz todos os jogadores pularem para aquela faixa.'),
      lista,
      el('div', { className: 'mf-acoes-lista' }, el('button', { type: 'button', className: 'perigo', onclick: async () => {
        if (!est.faixas.length) return;
        if (typeof confirmar === 'function' && !(await confirmar('Remover todas as faixas da playlist?', 'Esvaziar'))) return;
        est.faixas = []; est.agora = null; redesenhar(); agendar();
      } }, 'Esvaziar playlist')),
      el('h3', {}, `Arquivos na pasta ${PASTA}`), biblioteca,
      el('details', {}, el('summary', {}, 'Adicionar por nome ou link'), el('div', { className: 'mf-novo' }, novoNome, novoUrl, botaoAdd)),
      el('details', {}, el('summary', {}, 'Adicionar várias de uma vez'), el('p', { className: 'dica' }, 'Uma por linha: arquivo ou link, e depois " | " e o nome (opcional).'), varias, botaoVarias),
      el('p', { className: 'dica' }, `Como adicionar arquivos: coloque os áudios (.mp3, .ogg, .wav ou .m4a) na pasta "${PASTA}" do site, publique e escreva aqui só o nome do arquivo (ex.: tema.mp3). Links https:// diretos para um arquivo de áudio também funcionam. Cada jogador pode pausar ou ajustar o próprio volume pelo ♪ no canto da tela.`),
      status);

    function sincronizar() {
      if (pendente) return; // há edição minha ainda não enviada
      est = normalizar(cfg);
      desenharBiblioteca();
      ativa.checked = est.ativa; modo.value = est.modo; vol.value = String(Math.round(est.volume * 100)); volTxt.textContent = Math.round(est.volume * 100) + '%';
      desenharLista();
    }
    administracao.aoReceber = sincronizar;
    sincronizar();
    carregarPasta();
  }

  /* ---------- Ligação com o resto do site ---------- */
  montarControle();
  vigiarJanelas();
  window.MusicaFundo = {
    entrar(a) {
      acesso = a;
      $('#painelMusica').hidden = !a.ehAdmin;
      if (a.ehAdmin) montarAdmin();
      desenhar();
    },
    definir,
    sair() {
      acesso = null; ultimoTexto = null;
      cfg = { ...PADRAO };
      audio.pause(); audio.removeAttribute('src');
      administracao.aoReceber = null;
      const p = $('#painelMusica'); if (p) p.hidden = true;
      desenhar();
    },
  };
})();
