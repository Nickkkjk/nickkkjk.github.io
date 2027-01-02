/* Atualização automática: quando uma nova versão do site é publicada, as páginas abertas se recarregam sozinhas.
   A "versão" é o conjunto dos arquivos com "?v=NN" no HTML da página (script.js?v=116 etc.). De tempos em
   tempos baixamos o HTML de novo, sem cache, e comparamos com o que esta página carregou. */
(() => {
  const INTERVALO = 60000;
  const ASSINATURA_CHAVE = 'limbus.atualizacao';
  const marcadosEm = (raiz) => [...raiz.querySelectorAll('script[src*="?v="], link[href*="?v="]')]
    .map((n) => n.getAttribute('src') || n.getAttribute('href')).filter((u) => !/^https?:/i.test(u)).sort().join('|');
  const marcados = () => marcadosEm(document);
  /* Só depois de carregar tudo: quando este script roda, os scripts seguintes ainda não foram lidos. */
  let minha = null;
  const guardar = () => { minha = marcados(); };
  if (document.readyState === 'complete') guardar(); else window.addEventListener('load', guardar);

  /* Número exibido no menu: o ?v= do script.js (o site principal). */
  const numero = (document.querySelector('script[src*="script.js?v="]')?.getAttribute('src') || '').match(/\?v=(\d+)/)?.[1];
  window.VERSAO_SITE = numero ? `v${numero}` : '';
  const rotulo = document.getElementById('versaoSite');
  if (rotulo) rotulo.textContent = numero ? `Versão do site: ${window.VERSAO_SITE}` : '';

  const assinaturaDe = (html) => marcadosEm(new DOMParser().parseFromString(html, 'text/html'));

  let aviso = null;
  let aguardando = false;
  const avisar = (texto) => {
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.setAttribute('role', 'status');
      aviso.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;padding:8px 16px;background:#140a07;color:#f0dca8;border:1px solid #a87945;font:600 14px sans-serif;box-shadow:0 4px 18px #000a;max-width:90vw;text-align:center';
      document.body.append(aviso);
    }
    aviso.textContent = texto;
  };
  /* Não recarrega com uma janela aberta (formulário, minigame, menu): espera ela fechar. */
  const ocupado = () => !!document.querySelector('dialog[open]');

  function aplicar(nova) {
    if (aguardando) return;
    let tentada = null;
    try { tentada = sessionStorage.getItem(ASSINATURA_CHAVE); } catch { /* sem armazenamento */ }
    if (tentada === nova) return; // já recarreguei para esta versão e ainda não veio: a hospedagem está atrasada
    aguardando = true;
    const tentar = () => {
      if (ocupado()) { avisar('Nova versão do site disponível. A página recarrega quando você fechar a janela aberta.'); setTimeout(tentar, 2000); return; }
      avisar('Nova versão do site! Recarregando…');
      try { sessionStorage.setItem(ASSINATURA_CHAVE, nova); } catch { /* ignora */ }
      setTimeout(() => location.reload(), 1500);
    };
    tentar();
  }

  async function verificar() {
    if (aguardando || !navigator.onLine || minha === null) return;
    try {
      const resposta = await fetch(`${location.pathname}?_=${Date.now()}`, { cache: 'no-store' });
      if (!resposta.ok) return;
      const nova = assinaturaDe(await resposta.text());
      if (nova && nova !== minha) aplicar(nova);
    } catch { /* sem rede: tenta na próxima */ }
  }

  setInterval(verificar, INTERVALO);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificar(); });
  window.addEventListener('online', verificar);
  setTimeout(verificar, 5000);
})();
