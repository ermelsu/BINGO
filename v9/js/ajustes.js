/* Lista inicial do bingo. É aplicada no primeiro uso em cada aparelho.
   Para mandar uma lista nova depois de publicado, mude os valores e AUMENTE o número da versao:
   só entra o que for novo, e as rodadas já jogadas continuam lá.

   participantes: ['Maria', 'João']  ou  [{ nome: 'Maria', cartelas: [12] }]
   pacotes: quantos brindes numerados. Para brindes com nome, tire esta linha e use
   brindes: um por item; '3x Copo' vira três copos. */
window.BINGO_AJUSTES = {
  versao: 5,
  titulo: 'Bingo de Natal',
  config: { papel: true, mostrarPorUma: false, padrao: 'quina' },   // cartelas de papel; vale horizontal, vertical ou diagonal
  participantes: [],
  pacotes: 20,   // brindes numerados de 1 a 20, sem nome
  brindes: [],
  especial: {
    pacote: 7, min: 13, max: 16,
    cartela: { tipo: 'x', rotulo: '0652', numeros: [
      1, 17, 34, 49, 64,
      3, 18, 35, 50, 66,
      4, 19, 52, 68,
      10, 23, 43, 54, 71,
      15, 28, 45, 57, 74] }
  }
};
