/* Folhas com as cartelas para imprimir. */
(function () {
  'use strict';

  const D = window.BingoDados;
  const M = window.BingoMotor;
  const $ = id => document.getElementById(id);
  const LETRAS = ['B', 'I', 'N', 'G', 'O'];
  const estado = D.iniciar() || D.estado;
  const titulo = estado.titulo || 'Bingo da Família';

  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  const nomeCartela = r => (/^\d+$/.test(r) ? 'Cartela ' + r : r);

  function montar(c, dono) {
    const caixa = el('div', 'cartela');
    const cab = el('div', 'cartela__cabeca');
    cab.append(el('span', 'cartela__titulo', titulo));
    if (dono) cab.append(el('span', 'cartela__nome', dono));
    cab.append(el('span', 'cartela__rotulo', nomeCartela(c.rotulo)));
    const letras = el('div', 'cartela__letras');
    LETRAS.forEach(l => letras.append(el('span', 'letra--' + l.toLowerCase(), l)));
    const grade = el('div', 'cartela__grade');
    c.grade.forEach(linha => linha.forEach(n => {
      const casa = el('div', 'casa' + (n === 0 ? ' livre' : ''));
      casa.append(el('span', 'casa__num', n === 0 ? 'LIVRE' : String(n)));
      grade.append(casa);
    }));
    caixa.append(cab, letras, grade);
    return caixa;
  }

  const limitar = (v, padrao) => Math.min(999, Math.max(1, Math.round(Number(v)) || padrao));
  function escolhidas() {
    if ($('imp-quais').value === 'gente') {
      return estado.participantes.flatMap(p => p.cartelas.map(ref => ({ c: D.resolverRef(ref), dono: p.nome })));
    }
    let de = limitar($('imp-de').value, 1), ate = limitar($('imp-ate').value, de);
    if (ate < de) [de, ate] = [ate, de];
    return Array.from({ length: Math.min(ate - de + 1, 200) }, (_, i) => ({ c: M.gerarCartela(de + i), dono: '' }));
  }
  function pintar() {
    const gente = $('imp-quais').value === 'gente';
    $('campo-de').hidden = $('campo-ate').hidden = gente;
    const porFolha = Number($('imp-folha').value);
    const lista = escolhidas();
    const folhas = [];
    for (let i = 0; i < lista.length; i += porFolha) {
      const f = el('section', 'folha');
      lista.slice(i, i + porFolha).forEach(x => f.append(montar(x.c, x.dono)));
      folhas.push(f);
    }
    $('folhas').dataset.porFolha = porFolha;
    $('folhas').replaceChildren(...folhas);
    $('imp-vazio').hidden = lista.length > 0;
    $('imp-vazio').textContent = 'Ninguém foi cadastrado ainda. Volte e escreva os nomes, ou escolha imprimir por número.';
    $('btn-imprimir').disabled = !lista.length;
  }

  if (!estado.participantes.some(p => p.cartelas.length)) $('imp-quais').value = 'faixa';
  ['imp-quais', 'imp-de', 'imp-ate', 'imp-folha'].forEach(id => $(id).addEventListener('change', pintar));
  ['imp-de', 'imp-ate'].forEach(id => $(id).addEventListener('input', pintar));
  $('btn-imprimir').addEventListener('click', () => window.print());
  document.title = 'Cartelas do ' + titulo;
  pintar();
})();
