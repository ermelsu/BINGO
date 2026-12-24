/* Lista inicial do bingo. É aplicada no primeiro uso em cada aparelho.
   Para mandar uma lista nova depois de publicado, mude os valores e AUMENTE o número da versao:
   só entra o que for novo, e as rodadas já jogadas continuam lá.

   participantes: ['Maria', 'João']  ou  [{ nome: 'Maria', cartelas: [12] }]
   brindes: um por item; '3x Copo' vira três copos. */
window.BINGO_AJUSTES = {
  versao: 2,
  titulo: 'Bingo da Família',
  config: { papel: true, mostrarPorUma: false },   // só cartelas de papel, folhas de bloco
  participantes: [],
  brindes: ['Chinela', 'Conjunto de copos'],
  especial: null
};
