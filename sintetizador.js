/* Sintetizador do Estúdio (Web Audio). Usado pela aba "Estúdio" da ficha e pelo overlay do OBS.
   Formato da música (JSON simples):
   { bpm, compassos, trilhas: [{ id, nome, inst, onda, harm[8], env{a,d,s,r}, filtro{f,q}, desafino, oitava, vol, pan, mudo, solo,
                                 notas: [[passo, nota MIDI (ou peça da bateria), duração em passos]] }] }
   Cada compasso tem 16 passos (semicolcheias). */
(() => {
  const PASSOS_COMPASSO = 16;
  const MAX_TRILHAS = 8;
  const MAX_COMPASSOS = 8;
  const NOTA_MIN = 36; // C2
  const NOTA_MAX = 83; // B5
  const MAX_NOTAS = 500;

  const ONDAS = [['sine', 'Seno'], ['square', 'Quadrada'], ['sawtooth', 'Serra'], ['triangle', 'Triangular'], ['custom', 'Personalizada']];
  const PECAS_BATERIA = ['Bumbo', 'Caixa', 'Chimbal fechado', 'Chimbal aberto', 'Palma', 'Tom'];

  // Predefinições de instrumentos: cada trilha começa com elas e pode sobrescrever qualquer parâmetro.
  const INSTRUMENTOS = {
    lead: { nome: 'Lead', onda: 'sawtooth', env: { a: 0.01, d: 0.12, s: 0.7, r: 0.15 }, filtro: { f: 5500, q: 1 }, desafino: 6, oitava: 0, vol: 0.55 },
    baixo: { nome: 'Baixo', onda: 'square', env: { a: 0.005, d: 0.15, s: 0.6, r: 0.08 }, filtro: { f: 900, q: 2 }, desafino: 0, oitava: -1, vol: 0.7 },
    pad: { nome: 'Pad', onda: 'triangle', env: { a: 0.35, d: 0.3, s: 0.8, r: 0.8 }, filtro: { f: 2800, q: 0.7 }, desafino: 12, oitava: 0, vol: 0.45 },
    pluck: { nome: 'Pluck', onda: 'sawtooth', env: { a: 0.003, d: 0.22, s: 0, r: 0.1 }, filtro: { f: 4200, q: 3 }, desafino: 4, oitava: 0, vol: 0.55 },
    sino: { nome: 'Sino', onda: 'custom', harm: [1, 0, 0.45, 0, 0.3, 0, 0.18, 0.12], env: { a: 0.002, d: 0.9, s: 0, r: 1.2 }, filtro: { f: 9000, q: 0.5 }, desafino: 0, oitava: 1, vol: 0.5 },
    orgao: { nome: 'Órgão', onda: 'custom', harm: [1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1, 0.05], env: { a: 0.01, d: 0.05, s: 0.9, r: 0.08 }, filtro: { f: 6000, q: 0.5 }, desafino: 0, oitava: 0, vol: 0.4 },
    arpejo: { nome: 'Arpejo', onda: 'square', env: { a: 0.002, d: 0.09, s: 0.2, r: 0.05 }, filtro: { f: 7000, q: 1 }, desafino: 0, oitava: 1, vol: 0.4 },
    bateria: { nome: 'Bateria', onda: 'sine', env: { a: 0, d: 0, s: 0, r: 0 }, filtro: { f: 20000, q: 0.5 }, desafino: 0, oitava: 0, vol: 0.9, bateria: true },
  };
  const CORES = ['#e3b261', '#d85a5a', '#4fb0c6', '#8bd36b', '#b07be0', '#f08a4b', '#e66fa6', '#9aa7b2'];
  const NOTAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nomeNota = (v) => NOTAS[v % 12] + (Math.floor(v / 12) - 1);
  const HARM_PADRAO = [1, 0.5, 0.33, 0.25, 0.2, 0.15, 0.1, 0.05];

  const num = (v, padrao, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
  };
  const novoId = () => Math.random().toString(36).slice(2, 10);

  /* Preenche e limita uma música vinda de fora (armazenada na ficha ou lida do Firestore). */
  function normalizarMusica(m) {
    const compassos = Math.trunc(num(m?.compassos, 2, 1, MAX_COMPASSOS));
    const total = compassos * PASSOS_COMPASSO;
    const trilhas = (Array.isArray(m?.trilhas) ? m.trilhas : []).slice(0, MAX_TRILHAS).map((t) => {
      const inst = INSTRUMENTOS[t?.inst] ? t.inst : 'lead';
      const base = INSTRUMENTOS[inst];
      const bateria = !!base.bateria;
      return {
        id: typeof t?.id === 'string' && t.id ? t.id.slice(0, 20) : novoId(),
        nome: typeof t?.nome === 'string' && t.nome.trim() ? t.nome.slice(0, 24) : base.nome,
        inst,
        onda: ONDAS.some(([k]) => k === t?.onda) ? t.onda : base.onda,
        harm: Array.from({ length: 8 }, (_, i) => num(t?.harm?.[i], (base.harm || HARM_PADRAO)[i], 0, 1)),
        env: {
          a: num(t?.env?.a, base.env.a, 0, 2),
          d: num(t?.env?.d, base.env.d, 0, 2),
          s: num(t?.env?.s, base.env.s, 0, 1),
          r: num(t?.env?.r, base.env.r, 0, 3),
        },
        filtro: { f: num(t?.filtro?.f, base.filtro.f, 100, 20000), q: num(t?.filtro?.q, base.filtro.q, 0.1, 18) },
        desafino: num(t?.desafino, base.desafino, 0, 50),
        oitava: Math.trunc(num(t?.oitava, base.oitava, -2, 2)),
        vol: num(t?.vol, base.vol, 0, 1),
        pan: num(t?.pan, 0, -1, 1),
        mudo: t?.mudo === true,
        solo: t?.solo === true,
        notas: (Array.isArray(t?.notas) ? t.notas : []).slice(0, MAX_NOTAS).map((n) => [
          Math.trunc(num(n?.[0], -1, -1, total - 1)),
          Math.trunc(num(n?.[1], -1, -1, 127)),
          Math.trunc(num(n?.[2], 1, 1, total)),
        ]).filter((n) => n[0] >= 0 && (bateria ? n[1] >= 0 && n[1] < PECAS_BATERIA.length : n[1] >= NOTA_MIN && n[1] <= NOTA_MAX)),
      };
    });
    return { bpm: Math.trunc(num(m?.bpm, 110, 40, 240)), compassos, trilhas };
  }

  function novaTrilha(inst = 'lead') {
    return normalizarMusica({ trilhas: [{ inst }] }).trilhas[0];
  }

  function musicaInicial() {
    const m = normalizarMusica({ bpm: 110, compassos: 2, trilhas: [] });
    const bumbo = novaTrilha('bateria');
    for (let p = 0; p < 32; p += 4) bumbo.notas.push([p, 0, 1]);
    for (let p = 4; p < 32; p += 8) bumbo.notas.push([p, 1, 1]);
    for (let p = 2; p < 32; p += 4) bumbo.notas.push([p, 2, 1]);
    const baixo = novaTrilha('baixo');
    for (const [p, n] of [[0, 45], [6, 45], [8, 48], [14, 43], [16, 45], [22, 45], [24, 40], [28, 43]]) baixo.notas.push([p, n, 3]);
    m.trilhas.push(bumbo, baixo);
    return m;
  }

  const frequencia = (nota) => 440 * 2 ** ((nota - 69) / 12);

  /* ---------- Motor ---------- */

  function criar(opcoes = {}) {
    let ctx = null;
    let mestre = null;
    let analisador = null;
    let ruido = null;
    let musica = normalizarMusica(null);
    let porPasso = [];
    let tocando = false;
    let loop = true;
    let proximoPasso = 0;
    let proximoTempo = 0;
    let fila = [];
    let temporizador = null;
    let volume = 1;
    const ondas = new Map();
    const ouvintes = { parar: [] };

    function garantirCtx() {
      if (ctx) return ctx;
      const Classe = window.AudioContext || window.webkitAudioContext;
      if (!Classe) return null;
      ctx = new Classe();
      mestre = ctx.createGain();
      mestre.gain.value = volume;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 6;
      analisador = ctx.createAnalyser();
      analisador.fftSize = 512;
      analisador.smoothingTimeConstant = 0.78;
      mestre.connect(compressor);
      compressor.connect(analisador);
      analisador.connect(ctx.destination);
      const n = ctx.sampleRate * 1.5;
      ruido = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = ruido.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      return ctx;
    }

    function ondaPersonalizada(harm) {
      const chave = harm.map((h) => h.toFixed(2)).join(',');
      if (!ondas.has(chave)) {
        const imag = new Float32Array(harm.length + 1);
        harm.forEach((h, i) => { imag[i + 1] = h; });
        ondas.set(chave, ctx.createPeriodicWave(new Float32Array(imag.length), imag));
      }
      return ondas.get(chave);
    }

    function reindexar() {
      porPasso = Array.from({ length: musica.compassos * PASSOS_COMPASSO }, () => []);
      musica.trilhas.forEach((t, i) => t.notas.forEach((n) => porPasso[n[0]]?.push([i, n])));
    }

    const duracaoPasso = () => 60 / musica.bpm / 4;
    const audivel = (t) => (musica.trilhas.some((x) => x.solo) ? t.solo : !t.mudo);

    function saida(trilha, quando) {
      const ganho = ctx.createGain();
      ganho.gain.value = trilha.vol;
      let fim = ganho;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = trilha.pan;
        ganho.connect(pan);
        fim = pan;
      }
      fim.connect(mestre);
      void quando;
      return ganho;
    }

    function ruidoFiltrado(destino, quando, dur, tipo, freq, q, nivel) {
      const fonte = ctx.createBufferSource();
      fonte.buffer = ruido;
      const f = ctx.createBiquadFilter();
      f.type = tipo;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(nivel, quando);
      g.gain.exponentialRampToValueAtTime(0.001, quando + dur);
      fonte.connect(f); f.connect(g); g.connect(destino);
      fonte.start(quando, Math.random() * 0.5);
      fonte.stop(quando + dur + 0.02);
    }

    function varrer(destino, quando, de, para, dur, nivel, tipo = 'sine') {
      const o = ctx.createOscillator();
      o.type = tipo;
      o.frequency.setValueAtTime(de, quando);
      o.frequency.exponentialRampToValueAtTime(para, quando + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(nivel, quando);
      g.gain.exponentialRampToValueAtTime(0.001, quando + dur);
      o.connect(g); g.connect(destino);
      o.start(quando);
      o.stop(quando + dur + 0.02);
    }

    function tocarBateria(trilha, peca, quando) {
      const s = saida(trilha, quando);
      if (peca === 0) { varrer(s, quando, 160, 42, 0.34, 1); ruidoFiltrado(s, quando, 0.03, 'highpass', 2500, 0.7, 0.25); }
      else if (peca === 1) { varrer(s, quando, 220, 140, 0.12, 0.5, 'triangle'); ruidoFiltrado(s, quando, 0.2, 'bandpass', 1900, 0.8, 0.9); }
      else if (peca === 2) ruidoFiltrado(s, quando, 0.06, 'highpass', 7500, 0.7, 0.55);
      else if (peca === 3) ruidoFiltrado(s, quando, 0.38, 'highpass', 7000, 0.7, 0.5);
      else if (peca === 4) { for (const d of [0, 0.011, 0.022]) ruidoFiltrado(s, quando + d, 0.04, 'bandpass', 1500, 1.2, 0.8); ruidoFiltrado(s, quando + 0.03, 0.18, 'bandpass', 1400, 1, 0.6); }
      else varrer(s, quando, 240, 95, 0.3, 0.9);
      setTimeout(() => { try { s.disconnect(); } catch { /* já desligado */ } }, 1500);
    }

    function tocarNota(trilha, nota, quando, passos) {
      if (INSTRUMENTOS[trilha.inst].bateria) { tocarBateria(trilha, nota, quando); return; }
      const dur = Math.max(0.04, passos * duracaoPasso());
      const { a, d, s: sus, r } = trilha.env;
      const f = frequencia(nota + trilha.oitava * 12);
      const saidaGanho = saida(trilha, quando);
      const env = ctx.createGain();
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = Math.min(trilha.filtro.f, ctx.sampleRate / 2 - 100);
      filtro.Q.value = trilha.filtro.q;
      filtro.connect(env);
      env.connect(saidaGanho);
      const atq = Math.max(0.002, a);
      env.gain.setValueAtTime(0.0001, quando);
      env.gain.linearRampToValueAtTime(1, quando + atq);
      const dec = Math.max(0.005, d);
      const soltar = quando + Math.max(dur, atq);
      const nivel = Math.max(0.0001, Math.min(1, sus));
      if (soltar >= quando + atq + dec) {
        env.gain.linearRampToValueAtTime(nivel, quando + atq + dec);
      } else {
        env.gain.linearRampToValueAtTime(Math.max(0.0001, 1 - (1 - nivel) * ((soltar - quando - atq) / dec)), soltar);
      }
      env.gain.setTargetAtTime(0.0001, soltar, Math.max(0.01, r) / 4);
      const fim = soltar + Math.max(0.05, r) + 0.2;
      const vozes = trilha.desafino > 0 ? [-trilha.desafino, trilha.desafino] : [0];
      for (const cents of vozes) {
        const o = ctx.createOscillator();
        if (trilha.onda === 'custom') o.setPeriodicWave(ondaPersonalizada(trilha.harm)); else o.type = trilha.onda;
        o.frequency.value = f;
        o.detune.value = cents;
        const g = ctx.createGain();
        g.gain.value = vozes.length > 1 ? 0.55 : 1;
        o.connect(g); g.connect(filtro);
        o.start(quando);
        o.stop(fim);
      }
      setTimeout(() => { try { saidaGanho.disconnect(); } catch { /* já desligado */ } }, (fim - ctx.currentTime) * 1000 + 300);
    }

    function agendar() {
      const limite = ctx.currentTime + 0.14;
      while (tocando && proximoTempo < limite) {
        fila.push({ t: proximoTempo, passo: proximoPasso });
        for (const [i, n] of porPasso[proximoPasso] || []) {
          const trilha = musica.trilhas[i];
          if (trilha && audivel(trilha)) tocarNota(trilha, n[1], Math.max(proximoTempo, ctx.currentTime), n[2]);
        }
        proximoTempo += duracaoPasso();
        proximoPasso += 1;
        if (proximoPasso >= porPasso.length) {
          if (loop) proximoPasso = 0;
          else { tocando = false; setTimeout(() => { fila = []; ouvintes.parar.forEach((f) => f()); }, Math.max(0, (proximoTempo - ctx.currentTime) * 1000 + 300)); }
        }
      }
      if (fila.length > 64) fila = fila.slice(-32);
    }

    const api = {
      get ctx() { return ctx; },
      get analisador() { return analisador; },
      get tocando() { return tocando; },
      get musica() { return musica; },
      get loop() { return loop; },
      disponivel: () => !!(window.AudioContext || window.webkitAudioContext),
      /* Precisa ser chamado dentro de um gesto do usuário na primeira vez. */
      async ativar() {
        if (!garantirCtx()) return false;
        if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* ignora */ } }
        return ctx.state === 'running';
      },
      suspenso: () => !!ctx && ctx.state !== 'running',
      carregar(m) { musica = normalizarMusica(m); reindexar(); if (proximoPasso >= porPasso.length) proximoPasso = 0; },
      definirLoop(v) { loop = !!v; },
      definirVolume(v) { volume = num(v, 1, 0, 1); if (mestre) mestre.gain.setTargetAtTime(volume, ctx.currentTime, 0.03); },
      tocar(desde = 0) {
        if (!garantirCtx()) return;
        clearInterval(temporizador);
        tocando = true;
        proximoPasso = Math.max(0, Math.min(porPasso.length - 1, Math.trunc(desde)));
        proximoTempo = ctx.currentTime + 0.06;
        fila = [];
        agendar();
        temporizador = setInterval(() => { if (tocando) agendar(); }, 25);
      },
      pausar() { tocando = false; clearInterval(temporizador); },
      parar() { tocando = false; clearInterval(temporizador); proximoPasso = 0; fila = []; },
      passo() {
        if (!ctx || !fila.length) return tocando ? proximoPasso : -1;
        let atual = -1;
        for (const q of fila) if (q.t <= ctx.currentTime) atual = q.passo; else break;
        return atual;
      },
      /* Posição fracionária em passos (para animações suaves); -1 se parado. */
      posicao() {
        if (!ctx || !tocando) return -1;
        let q = null;
        for (const x of fila) if (x.t <= ctx.currentTime) q = x; else break;
        return q ? q.passo + Math.min(0.999, (ctx.currentTime - q.t) / duracaoPasso()) : -1;
      },
      aoParar(f) { ouvintes.parar.push(f); },
      /* Toca uma nota solta (teste ao clicar no piano roll). */
      previa(trilha, nota) {
        if (!garantirCtx() || ctx.state !== 'running') return;
        const t = normalizarMusica({ trilhas: [trilha] }).trilhas[0];
        tocarNota(t, nota, ctx.currentTime + 0.005, 3);
      },
      espectro() {
        if (!analisador) return null;
        const d = new Uint8Array(analisador.frequencyBinCount);
        analisador.getByteFrequencyData(d);
        return d;
      },
    };
    void opcoes;
    return api;
  }

  window.Sinte = {
    PASSOS_COMPASSO, MAX_TRILHAS, MAX_COMPASSOS, NOTA_MIN, NOTA_MAX, ONDAS, PECAS_BATERIA, INSTRUMENTOS,
    CORES, nomeNota, normalizarMusica, novaTrilha, musicaInicial, criar, frequencia,
  };
})();
