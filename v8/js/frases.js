/* Bordões do bingo e texto para a voz: window.BingoFrases (e module.exports em Node). */
(function (raiz) {
  'use strict';

  // Só entram números com bordão conhecido ou lembrança que todo mundo pega na hora.
  var FRASES = {
    1: 'o primeiro da fila',
    2: 'um patinho na lagoa',
    3: 'os três Reis Magos',
    4: 'feijão no prato',
    5: 'os dedos da mão',
    6: 'meia dúzia',
    7: 'conta de mentiroso',
    8: 'comer biscoito',
    9: 'pingo no pé',
    10: 'a camisa do Rei Pelé',
    11: 'um atrás do outro',
    12: 'uma dúzia',
    13: 'o número da sorte do Zagallo',
    15: 'baile de debutante',
    18: 'já é maior de idade',
    22: 'dois patinhos na lagoa',
    24: 'véspera de Natal',
    25: 'é Natal!',
    30: 'fechou o mês',
    31: 'virada do ano',
    33: 'idade de Cristo',
    40: 'a vida começa aos quarenta',
    44: 'sapato bico largo',
    45: 'fim do primeiro tempo',
    50: 'meio século',
    51: 'uma boa ideia',
    58: 'Brasil campeão na Suécia',
    60: 'chegou a melhor idade',
    62: 'Brasil bicampeão no Chile',
    66: 'um par de meias',
    70: 'Brasil tri no México',
    75: 'o último da fila'
  };

  var UNIDADES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
    'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  var DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta'];
  // "Ó" com acento para a voz dizer o nome da letra, e não o artigo "o".
  var LETRAS = ['B', 'I', 'N', 'G', 'Ó'];

  function valido(n) { return n >= 1 && n <= 75 && Math.floor(n) === n; }

  function porExtenso(n) {
    if (n < 20) return UNIDADES[n];
    return DEZENAS[Math.floor(n / 10)] + (n % 10 ? ' e ' + UNIDADES[n % 10] : '');
  }

  function fraseDe(n) {
    n = Number(n);
    return Object.prototype.hasOwnProperty.call(FRASES, n) ? FRASES[n] : null;
  }

  function falaDe(n, comFrase) {
    n = Number(n);
    if (!valido(n)) return '';
    var texto = LETRAS[Math.floor((n - 1) / 15)] + ', ' + porExtenso(n);
    if (n >= 10) texto += '… ' + UNIDADES[Math.floor(n / 10)] + ', ' + UNIDADES[n % 10];
    else texto += '. Número ' + UNIDADES[n];
    var frase = comFrase ? fraseDe(n) : null;
    if (frase) texto += '. ' + frase.charAt(0).toUpperCase() + frase.slice(1).replace(/!$/, '') + '!';
    return texto;
  }

  var BingoFrases = { fraseDe: fraseDe, falaDe: falaDe };

  raiz.BingoFrases = BingoFrases;
  if (typeof module !== 'undefined' && module.exports) module.exports = BingoFrases;
})(typeof window !== 'undefined' ? window : globalThis);
