/* Cartela no celular de quem joga: tocar põe ou tira o feijão. */
(function () {
  'use strict';

  const D = window.BingoDados;
  const $ = id => document.getElementById(id);
  const LETRAS = ['B', 'I', 'N', 'G', 'O'];
  let cartelas = [];
  let nome = '';

  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  const chave = c => 'bingo-feijoes:' + c.id;
  function ler(c) {
    try { const v = JSON.parse(localStorage.getItem(chave(c))); return new Set(Array.isArray(v) ? v.filter(n => c.numeros.includes(n)) : []); } catch (e) { return new Set(); }
  }
  function guardar(c) {
    try { localStorage.setItem(chave(c), JSON.stringify([...c.feijoes])); } catch (e) { /* sem espaço: segue só na tela */ }
  }
  const vibrar = t => { try { if (navigator.vibrate) navigator.vibrate(t); } catch (e) { /* aparelho sem vibração */ } };
  const nomeCartela = r => (/^\d+$/.test(r) ? 'Cartela ' + r : r);

  function montar(c, sozinha) {
    const caixa = el('div', 'cartela');
    const cab = el('div', 'cartela__cabeca');
    cab.append(el('span', 'cartela__rotulo', nomeCartela(c.rotulo)));
    const letras = el('div', 'cartela__letras');
    letras.setAttribute('aria-hidden', 'true');
    LETRAS.forEach(l => letras.append(el('span', 'letra--' + l.toLowerCase(), l)));
    const grade = el('div', 'cartela__grade');
    c.grade.forEach(linha => linha.forEach((n, col) => {
      const livre = n === 0;
      const b = el(livre ? 'div' : 'button', 'casa' + (livre ? ' livre marcada' : ''));
      const feijao = el('i', 'feijao');
      feijao.setAttribute('aria-hidden', 'true');
      b.append(el('span', 'casa__num', livre ? 'LIVRE' : String(n)), feijao);
      if (!livre) {
        const pintar = () => {
          const tem = c.feijoes.has(n);
          b.classList.toggle('marcada', tem);
          b.setAttribute('aria-pressed', String(tem));
        };
        b.type = 'button';
        b.setAttribute('aria-label', LETRAS[col] + ' ' + n);
        b.addEventListener('click', () => {
          if (c.feijoes.has(n)) c.feijoes.delete(n); else c.feijoes.add(n);
          guardar(c);
          pintar();
          vibrar(18);
          telaAcesa();
        });
        c.pintar.push(pintar);
        pintar();
      }
      grade.append(b);
    }));
    caixa.append(cab, letras, grade);
    if (!sozinha) caixa.setAttribute('aria-label', nomeCartela(c.rotulo));
    return caixa;
  }

  function carregar() {
    document.querySelectorAll('dialog[open]').forEach(j => j.close());
    let lido = null;
    try { lido = D.lerLink(location.hash); } catch (e) { lido = null; }
    const refs = (lido && lido.refs) || [];
    nome = (lido && lido.nome) || '';
    cartelas = [];
    refs.forEach(ref => {
      try {
        const c = D.resolverRef(ref);
        if (c && !cartelas.some(x => x.id === c.id)) cartelas.push({ id: c.id, rotulo: c.rotulo, grade: c.grade, numeros: c.numeros, feijoes: null, pintar: [] });
      } catch (e) { /* número que não existe */ }
    });
    cartelas.forEach(c => { c.feijoes = ler(c); });
    const tem = cartelas.length > 0;
    $('pedir').hidden = tem;
    $('acoes').hidden = !tem;
    $('cartelas').hidden = !tem;
    $('nome').textContent = nome || (tem ? (cartelas.length > 1 ? 'Minhas cartelas' : 'Minha cartela') : 'Bingo!');
    document.title = nome ? 'Cartela de ' + nome : 'Minha cartela';
    $('cartelas').replaceChildren(...cartelas.map(c => montar(c, cartelas.length === 1)));
    $('cartelas').dataset.quantas = cartelas.length;
    window.scrollTo(0, 0);
  }

  $('form-numero').addEventListener('submit', ev => {
    ev.preventDefault();
    const n = Number($('campo-numero').value);
    const ok = Number.isInteger(n) && n >= 1 && n <= 999;
    $('pedir-aviso').hidden = ok;
    $('pedir-aviso').textContent = ok ? '' : 'Escreva um número de 1 a 999.';
    if (ok) location.hash = 'c=' + n; else $('campo-numero').focus();
  });
  $('form-numero').noValidate = true;

  $('btn-bingo').addEventListener('click', () => {
    const faltam = Math.min(...cartelas.map(c => c.numeros.length - c.feijoes.size));
    $('grito-nome').textContent = nome || cartelas.map(c => nomeCartela(c.rotulo)).join(' e ');
    $('grito-ajuda').textContent = faltam === 0 ? 'Cartela cheia! Mostre para quem está chamando as pedras.'
      : faltam === 1 ? 'Para a cartela cheia ainda falta 1 casa. Dê mais uma olhadinha.'
        : 'Para a cartela cheia ainda faltam ' + faltam + ' casas. Dê mais uma olhadinha.';
    $('janela-grito').classList.toggle('cheia', faltam === 0);
    $('janela-grito').showModal();
    vibrar(faltam === 0 ? [120, 60, 120, 60, 240] : 60);
  });

  $('btn-limpar').addEventListener('click', () => $('janela-limpar').showModal());
  $('limpar-sim').addEventListener('click', () => {
    cartelas.forEach(c => { c.feijoes.clear(); guardar(c); c.pintar.forEach(f => f()); });
    $('janela-limpar').close();
  });
  document.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  let trava = null;
  async function telaAcesa() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || (trava && !trava.released)) return;
    try { trava = await navigator.wakeLock.request('screen'); } catch (e) { trava = null; }
  }
  document.addEventListener('visibilitychange', () => { if (cartelas.length) telaAcesa(); });

  window.addEventListener('hashchange', carregar);
  carregar();
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
