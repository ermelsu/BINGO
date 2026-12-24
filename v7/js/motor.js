/* Motor do bingo: cartelas, conferência, sorteio e ordem das pedras.
   Script clássico: window.BingoMotor (e module.exports em Node). Sem dependências. */
(function (raiz) {
  'use strict';

  var TOTAL = 75;
  var LETRAS = ['B', 'I', 'N', 'G', 'O'];

  var PADROES = {
    cheia: { nome: 'Cartela cheia', descricao: 'Ganha quem marcar todos os números da cartela.' },
    linha: { nome: 'Linha', descricao: 'Ganha quem completar uma linha deitada, qualquer uma.' },
    coluna: { nome: 'Coluna', descricao: 'Ganha quem completar uma coluna em pé, qualquer uma.' },
    diagonal: { nome: 'Diagonal', descricao: 'Ganha quem completar uma das duas diagonais.' },
    cantos: { nome: 'Quatro cantos', descricao: 'Ganha quem marcar os quatro cantos da cartela.' },
    quina: { nome: 'Horizontal, vertical ou diagonal', descricao: 'Ganha quem completar uma linha, uma coluna ou uma diagonal.' }
  };

  // Em qual pedra a ordem especial costuma completar, por padrão de vitória.
  var FAIXAS = {
    cheia: [42, 52], linha: [12, 20], coluna: [12, 20],
    diagonal: [12, 20], cantos: [12, 22], quina: [10, 18]
  };

  function letraDe(n) {
    n = Number(n);
    return n >= 1 && n <= TOTAL ? LETRAS[Math.floor((n - 1) / 15)] : '';
  }

  function padraoValido(p) {
    return Object.prototype.hasOwnProperty.call(PADROES, p) ? p : 'cheia';
  }

  /* ---------- Acaso justo ---------- */

  var cripto = raiz.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
  var reserva = new Uint32Array(512);
  var usados = reserva.length;

  function acaso32() {
    if (usados >= reserva.length) {
      if (cripto && cripto.getRandomValues) cripto.getRandomValues(reserva);
      else for (var i = 0; i < reserva.length; i++) reserva[i] = Math.floor(Math.random() * 4294967296);
      usados = 0;
    }
    return reserva[usados++];
  }

  // Inteiro de 0 a n-1, sem viés (rejeita a sobra do módulo).
  function acaso(n) {
    if (n <= 1) return 0;
    var limite = 4294967296 - (4294967296 % n), x;
    do { x = acaso32(); } while (x >= limite);
    return x % n;
  }

  function embaralharLista(lista) {
    for (var i = lista.length - 1; i > 0; i--) {
      var j = acaso(i + 1), t = lista[i];
      lista[i] = lista[j];
      lista[j] = t;
    }
    return lista;
  }

  function todas() {
    var r = [];
    for (var n = 1; n <= TOTAL; n++) r.push(n);
    return r;
  }

  function embaralhar() { return embaralharLista(todas()); }

  function desempatar(qtd) {
    qtd = Math.max(0, Math.min(TOTAL, Math.floor(Number(qtd) || 0)));
    return embaralhar().slice(0, qtd);
  }

  /* ---------- Cartelas ---------- */

  // Gerador semeado (mulberry32), só com inteiros de 32 bits: igual em todo aparelho.
  // NUNCA mudar: as cartelas impressas dependem dele.
  function gerador(semente) {
    var a = semente | 0;
    function prox() {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }
    return function (n) {
      var limite = 4294967296 - (4294967296 % n), x;
      do { x = prox(); } while (x >= limite);
      return x % n;
    };
  }

  function montar(id, rotulo, numeros) {
    var grade = [], k = 0;
    for (var l = 0; l < 5; l++) {
      grade.push([]);
      for (var c = 0; c < 5; c++) grade[l].push(l === 2 && c === 2 ? 0 : numeros[k++]);
    }
    return { id: id, rotulo: rotulo, grade: grade, numeros: numeros };
  }

  function gerarCartela(numero) {
    var n = Number(numero);
    if (!(n >= 1 && n <= 999) || Math.floor(n) !== n) {
      throw new RangeError('Número de cartela inválido: use de 1 a 999.');
    }
    var sorteio = gerador(Math.imul(n, 0x9E3779B1) ^ 0x42494E47);
    var colunas = [];
    for (var c = 0; c < 5; c++) {
      var faixa = [];
      for (var i = 1; i <= 15; i++) faixa.push(c * 15 + i);
      for (var a = 0; a < 5; a++) {
        var b = a + sorteio(15 - a), t = faixa[a];
        faixa[a] = faixa[b];
        faixa[b] = t;
      }
      colunas.push(faixa);
    }
    var numeros = [];
    for (var l = 0; l < 5; l++) {
      for (var c2 = 0; c2 < 5; c2++) if (l !== 2 || c2 !== 2) numeros.push(colunas[c2][l]);
    }
    return montar('n' + n, ('00' + n).slice(-3), numeros);
  }

  function cartelaDeNumeros(numeros24, rotulo) {
    var numeros = Array.prototype.map.call(numeros24 || [], Number);
    if (numeros.length !== 24) throw new RangeError('A cartela precisa ter 24 números.');
    return montar('x' + numeros.join('.'), rotulo ? String(rotulo) : 'Papel', numeros);
  }

  function validarNumeros(numeros24) {
    var lista = Array.prototype.slice.call(numeros24 || []), erros = [], vistos = {}, avisados = {};
    if (lista.length !== 24) {
      erros.push('A cartela precisa ter 24 números (o centro é livre); aqui tem ' + lista.length + '.');
    }
    lista.slice(0, 24).forEach(function (valor, i) {
      var casa = i < 12 ? i : i + 1; // pula o centro
      var l = Math.floor(casa / 5), c = casa % 5;
      var vazio = valor === null || valor === undefined || String(valor).trim() === '';
      var n = Number(valor), min = c * 15 + 1, max = c * 15 + 15;
      var lugar = 'Linha ' + (l + 1) + ', coluna ' + LETRAS[c] + ': ';
      if (vazio) erros.push(lugar + 'falta o número.');
      else if (Math.floor(n) !== n) erros.push(lugar + '"' + valor + '" não é um número.');
      else if (n < min || n > max) erros.push(lugar + n + ' não pode, só de ' + min + ' a ' + max + '.');
      else if (vistos[n]) {
        if (!avisados[n]) erros.push('O número ' + n + ' está repetido.');
        avisados[n] = true;
      }
      if (!vazio) vistos[n] = true;
    });
    return { ok: erros.length === 0, erros: erros };
  }

  /* ---------- Padrões e conferência ---------- */

  var FORMAS = (function () {
    var linha = [], coluna = [], diagonal = [[], []], cheia = [[]];
    for (var i = 0; i < 5; i++) {
      linha.push([]);
      coluna.push([]);
      for (var j = 0; j < 5; j++) {
        linha[i].push([i, j]);
        coluna[i].push([j, i]);
        cheia[0].push([i, j]);
      }
      diagonal[0].push([i, i]);
      diagonal[1].push([i, 4 - i]);
    }
    return {
      cheia: cheia, linha: linha, coluna: coluna, diagonal: diagonal,
      cantos: [[[0, 0], [0, 4], [4, 0], [4, 4]]],
      quina: linha.concat(coluna, diagonal)
    };
  })();

  // Para cada jeito de ganhar, os números necessários (sem o centro livre).
  function jeitos(cartela, padrao) {
    return FORMAS[padrao].map(function (casas) {
      var r = [];
      for (var i = 0; i < casas.length; i++) {
        var n = cartela.grade[casas[i][0]][casas[i][1]];
        if (n) r.push(n);
      }
      return r;
    });
  }

  // posicoes[n] = em que pedra saiu (1..75); 0 = não saiu.
  function posicoesDe(ordem) {
    var p = new Array(TOTAL + 1);
    for (var i = 0; i <= TOTAL; i++) p[i] = 0;
    for (var j = 0; j < ordem.length; j++) {
      var n = Number(ordem[j]);
      if (n >= 1 && n <= TOTAL && !p[n]) p[n] = j + 1;
    }
    return p;
  }

  function conferir(cartela, sorteadas, padrao) {
    padrao = padraoValido(padrao);
    var pos = posicoesDe(sorteadas || []), melhor = null;
    jeitos(cartela, padrao).forEach(function (numeros, i) {
      var faltando = [], ultima = 0;
      numeros.forEach(function (n) {
        if (!pos[n]) faltando.push(n);
        else if (pos[n] > ultima) ultima = pos[n];
      });
      if (!melhor || faltando.length < melhor.faltando.length ||
          (!faltando.length && !melhor.faltando.length && ultima < melhor.ultima)) {
        melhor = { faltando: faltando, ultima: ultima, forma: i };
      }
    });
    var ganhou = melhor.faltando.length === 0;
    return {
      ganhou: ganhou,
      faltam: melhor.faltando.length,
      celulas: FORMAS[padrao][melhor.forma].map(function (c) { return [c[0], c[1]]; }),
      faltando: melhor.faltando,
      pedraVitoria: ganhou ? melhor.ultima : null
    };
  }

  /* ---------- Ordem especial ---------- */

  // Em que pedra a cartela completa (Infinity se não completa nas posições dadas).
  function completaEm(formas, pos) {
    var melhor = Infinity;
    for (var i = 0; i < formas.length; i++) {
      var ultima = 0, f = formas[i];
      for (var j = 0; j < f.length; j++) {
        var p = pos[f[j]];
        if (!p) { ultima = Infinity; break; }
        if (p > ultima) ultima = p;
      }
      if (ultima < melhor) melhor = ultima;
    }
    return melhor;
  }

  // Conjunto pequeno de pedras que toca em todas as listas (guloso, com empates ao acaso).
  // A 1ª pedra devolvida é a que toca mais listas.
  function pedrasQueSeguram(listas) {
    var r = [], abertas = listas;
    while (abertas.length) {
      var conta = {}, melhor = 0, empate = [];
      abertas.forEach(function (l) {
        l.forEach(function (n) {
          var q = conta[n] = (conta[n] || 0) + 1;
          if (q > melhor) { melhor = q; empate = [n]; } else if (q === melhor) empate.push(n);
        });
      });
      var escolhida = empate[acaso(empate.length)];
      r.push(escolhida);
      abertas = abertas.filter(function (l) { return l.indexOf(escolhida) < 0; });
    }
    return r;
  }

  function melhorQueSegura(listas, vezes) {
    var melhor = null;
    for (var i = 0; i < vezes; i++) {
      var h = pedrasQueSeguram(listas);
      if (!melhor || h.length < melhor.length) melhor = h;
      if (melhor.length <= 1) break;
    }
    return melhor || [];
  }

  // Números de cada lista que ainda não saíram.
  function pendentes(listas, pos) {
    return listas.map(function (l) { return l.filter(function (n) { return !pos[n]; }); });
  }

  function juntar(listasDeListas) { return Array.prototype.concat.apply([], listasDeListas); }

  // Completa a ordem com o final mais longo possível.
  function comFinalLongo(comeco, formasOutras) {
    var pos = posicoesDe(comeco);
    var restam = todas().filter(function (n) { return !pos[n]; });
    var listas = juntar(formasOutras.filter(function (f) { return completaEm(f, pos) === Infinity; })
      .map(function (f) { return pendentes(f, pos); }));
    var fim = melhorQueSegura(listas, 10);
    var meio = embaralharLista(restam.filter(function (n) { return fim.indexOf(n) < 0; }));
    return comeco.concat(meio, fim.slice().reverse());
  }

  // Nota de naturalidade de um trecho (menor = melhor).
  function nota(ordem, k, v, minhas, formas, formasOutras, cheia) {
    var i, pontos = 0, seguidas = 0, vazias = 0, maxS = 0, maxV = 0;
    for (i = 0; i < v; i++) {
      if (minhas[ordem[i]]) { seguidas++; vazias = 0; } else { vazias++; seguidas = 0; }
      if (i >= k) {
        if (seguidas > maxS) maxS = seguidas;
        if (vazias > maxV) maxV = vazias;
      }
    }
    pontos += Math.max(0, maxS - (cheia ? 4 : 3)) * 3 + Math.max(0, maxV - 6) * 2;
    if (seguidas > 2) pontos += (seguidas - 2) * 2;

    // Há quanto tempo está "por uma" quando completa.
    var pos = posicoesDe(ordem.slice(0, v)), espera = 0;
    formas.forEach(function (f) {
      var a = 0, b = 0, falta = 0;
      f.forEach(function (n) {
        var p = pos[n];
        if (!p) falta++;
        else if (p > a) { b = a; a = p; } else if (p > b) b = p;
      });
      if (falta === 0) espera = Math.max(espera, v - b);
      else if (falta === 1) espera = Math.max(espera, v - a);
    });
    pontos += Math.max(0, espera - 6);

    // Emoção: outras cartelas também devem estar perto.
    var perto = Infinity;
    formasOutras.forEach(function (fs) {
      fs.forEach(function (f) {
        var q = 0;
        for (var j = 0; j < f.length; j++) if (!pos[f[j]]) q++;
        if (q < perto) perto = q;
      });
    });
    if (perto !== Infinity) pontos += Math.max(0, perto - (cheia ? 4 : 2));
    return pontos;
  }

  // Põe `meta` (última delas na pedra v) e recheio ao acaso entre as pedras k+1 e v.
  function montarTrecho(prefixo, meta, recheio, v, ultima) {
    var k = prefixo.length, m = embaralharLista(meta.slice());
    if (ultima) m.push(m.splice(m.indexOf(ultima), 1)[0]);
    var final = m.pop();
    // Recheio: só as primeiras v-k-meta pedras de um embaralhamento parcial.
    var livres = recheio.slice(), q = v - k - meta.length;
    for (var i = 0; i < q; i++) {
      var j = i + acaso(livres.length - i), t = livres[i];
      livres[i] = livres[j];
      livres[j] = t;
    }
    return prefixo.concat(embaralharLista(m.concat(livres.slice(0, q))), [final]);
  }

  function entre(a, b) { return a + acaso(b - a + 1); }

  function limparPrefixo(prefixo) {
    var vistos = {};
    return Array.prototype.map.call(prefixo || [], Number).filter(function (n) {
      if (!(n >= 1 && n <= TOTAL) || Math.floor(n) !== n || vistos[n]) return false;
      return (vistos[n] = true);
    });
  }

  function limite(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    var n = Math.round(Number(valor));
    return n === n ? Math.max(1, Math.min(TOTAL, n)) : null;
  }

  function listarRotulos(cartelas) {
    var nomes = cartelas.slice(0, 3).map(function (c) { return c.rotulo; }).join(', ');
    return (cartelas.length > 1 ? 'as cartelas ' : 'a cartela ') + nomes + (cartelas.length > 3 ? ' e outras' : '');
  }

  function maiuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  function ordemEspecial(op) {
    op = op || {};
    var padrao = padraoValido(op.padrao), cheia = padrao === 'cheia';
    var prefixo = limparPrefixo(op.prefixo), k = prefixo.length;
    var outras = (op.outras || []).filter(Boolean);
    if (!op.vencedora || !op.vencedora.grade) {
      var pos0 = posicoesDe(prefixo);
      return {
        ordem: prefixo.concat(embaralhar().filter(function (n) { return !pos0[n]; })),
        pedraVitoria: null, garantida: false, motivo: 'Escolha a cartela especial.'
      };
    }

    var formas = jeitos(op.vencedora, padrao);
    var formasOutras = outras.map(function (c) { return jeitos(c, padrao); });
    var pos = posicoesDe(prefixo);

    // Resultado final, sempre conferido pelo que a ordem realmente faz.
    function fechar(ordem, motivo) {
      var p = posicoesDe(ordem), v = completaEm(formas, p);
      var antes = [], junto = [];
      formasOutras.forEach(function (f, i) {
        var t = completaEm(f, p);
        if (t < v) antes.push(outras[i]); else if (t === v) junto.push(outras[i]);
      });
      var r = { ordem: ordem, pedraVitoria: v, garantida: !antes.length && !junto.length };
      if (!r.garantida) {
        r.motivo = motivo || (antes.length
          ? maiuscula(listarRotulos(antes)) + (antes.length > 1 ? ' completam' : ' completa') + ' antes.'
          : maiuscula(listarRotulos(junto)) + (junto.length > 1 ? ' completam' : ' completa') + ' na mesma pedra.');
      }
      return r;
    }

    // Já completou no que saiu: só falta ordenar o final.
    if (completaEm(formas, pos) !== Infinity) return fechar(comFinalLongo(prefixo, formasOutras));

    var minhas = {};
    op.vencedora.numeros.forEach(function (n) { minhas[n] = true; });
    var restam = todas().filter(function (n) { return !pos[n]; });

    // Faixa desejada.
    var pedidoMin = limite(op.min), pedidoMax = limite(op.max), pedida = pedidoMin !== null || pedidoMax !== null;
    var min = pedidoMin !== null ? pedidoMin : FAIXAS[padrao][0];
    var max = pedidoMax !== null ? pedidoMax : FAIXAS[padrao][1];
    if (min > max) {
      if (pedidoMin !== null && pedidoMax !== null) { var troca = min; min = max; max = troca; }
      else if (pedidoMin !== null) max = Math.min(TOTAL, min + 6);
      else min = Math.max(1, max - 6);
    }

    var jaCompletas = outras.filter(function (c, i) { return completaEm(formasOutras[i], pos) !== Infinity; });
    var pendOutras = juntar(formasOutras.map(function (f) { return pendentes(f, pos); }));

    // Um alvo por forma do padrão: o que falta, conflitos e a faixa de pedras possível.
    var alvos = pendentes(formas, pos).map(function (meta) {
      var folga = Math.ceil(meta.length * (pedida ? 0.2 : 0.5));
      var de = Math.min(TOTAL, Math.max(min, k + meta.length + folga));
      return {
        meta: meta, de: de, ate: Math.min(TOTAL, de > max ? de + 3 : max),
        conflitos: pendOutras.filter(function (l) {
          return l.every(function (n) { return meta.indexOf(n) >= 0; });
        })
      };
    });

    function preferidos(lista) {
      var menor = Math.min.apply(null, lista.map(function (a) { return a.de; }));
      return lista.filter(function (a) { return a.de <= Math.max(menor, max); });
    }

    function foraDaMeta(alvo) {
      return restam.filter(function (n) { return alvo.meta.indexOf(n) < 0; });
    }

    var possiveis = alvos.filter(function (a) { return !a.conflitos.length; });

    if (!possiveis.length) {
      // Sem solução exata: devolve a ordem mais próxima possível.
      var menosRuim = Math.min.apply(null, alvos.map(function (a) { return a.conflitos.length; }));
      var alvoR = preferidos(alvos.filter(function (a) { return a.conflitos.length === menosRuim; }))[0];
      var comuns = alvoR.conflitos.filter(function (l) { return l.length; });
      var ultima = comuns.length ? pedrasQueSeguram(comuns)[0] : null;
      var bloqueio = melhorQueSegura(pendOutras.map(function (l) {
        return l.filter(function (n) { return alvoR.meta.indexOf(n) < 0; });
      }).filter(function (l) { return l.length; }), 10);
      var livresR = foraDaMeta(alvoR).filter(function (n) { return bloqueio.indexOf(n) < 0; });
      var vR = Math.min(entre(alvoR.de, alvoR.ate), k + alvoR.meta.length + livresR.length);
      return fechar(
        comFinalLongo(montarTrecho(prefixo, alvoR.meta, livresR, vR, ultima), formasOutras),
        jaCompletas.length
          ? maiuscula(listarRotulos(jaCompletas)) + ' já ' + (jaCompletas.length > 1 ? 'completaram' : 'completou') + ' nesta rodada.'
          : null
      );
    }

    var melhor = null;
    function avaliar(trecho, v, exigirV) {
      var p = posicoesDe(trecho), t = completaEm(formas, p);
      if (t > v || (exigirV && t !== v)) return;
      for (var i = 0; i < formasOutras.length; i++) if (completaEm(formasOutras[i], p) <= t) return;
      var pontos = nota(trecho, k, t, minhas, formas, formasOutras, cheia);
      if (!melhor || pontos < melhor.pontos) melhor = { pontos: pontos, trecho: trecho };
    }

    // Plano A: sorteia livremente e fica com o trecho válido de melhor nota.
    var bons = preferidos(possiveis);
    for (var rodada = 0; rodada < 4 && !melhor; rodada++) {
      var alvo = bons[acaso(bons.length)], v = entre(alvo.de, alvo.ate), recheio = foraDaMeta(alvo);
      for (var tent = 0; tent < 40 && !(melhor && melhor.pontos === 0); tent++) {
        avaliar(montarTrecho(prefixo, alvo.meta, recheio, v), v, true);
      }
    }

    // Plano B: construção direta, sempre encontra solução.
    if (!melhor) {
      embaralharLista(possiveis).sort(function (a, b) { return a.de - b.de; }).slice(0, 4).forEach(function (alvoB) {
        var segurar = melhorQueSegura(pendOutras.map(function (l) {
          return l.filter(function (n) { return alvoB.meta.indexOf(n) < 0; });
        }), 10);
        var livres = foraDaMeta(alvoB).filter(function (n) { return segurar.indexOf(n) < 0; });
        var vB = Math.min(entre(alvoB.de, alvoB.ate), k + alvoB.meta.length + livres.length);
        for (var t = 0; t < 15; t++) avaliar(montarTrecho(prefixo, alvoB.meta, livres, vB), vB, false);
      });
    }

    return fechar(comFinalLongo(melhor.trecho, formasOutras));
  }

  function simularEspecial(op) {
    op = op || {};
    var vezes = Math.max(1, Math.floor(Number(op.vezes) || 300));
    var r = { vezes: vezes, vitorias: 0, menor: null, maior: null };
    var outras = (op.outras || []).filter(Boolean);
    for (var i = 0; i < vezes; i++) {
      var s = ordemEspecial(op);
      if (!op.vencedora) continue;
      // Joga de novo pela conferência normal, sem confiar no resultado da montagem.
      var v = conferir(op.vencedora, s.ordem, op.padrao).pedraVitoria;
      var sozinha = outras.every(function (c) { return conferir(c, s.ordem, op.padrao).pedraVitoria > v; });
      if (sozinha) r.vitorias++;
      if (r.menor === null || v < r.menor) r.menor = v;
      if (r.maior === null || v > r.maior) r.maior = v;
    }
    return r;
  }

  /* Para quando as outras cartelas são de papel e o app não sabe os números delas (padrão quina).
     A cartela especial fecha uma coluna; até lá uma letra inteira não sai, então nenhuma linha
     deitada ou diagonal fecha, e nas outras letras saem pedras de menos para fechar coluna. */
  /* De cartela de papel basta uma coluna: B, I, G ou O. O resto da grade é preenchido só para completar. */
  function cartelaDaColuna(numeros) {
    var ns = (numeros || []).map(Number), c = Math.floor((ns[0] - 1) / 15), vistos = {}, fora = [], repetido = null;
    if (ns.length !== 5 || ns.some(function (n) { return !(n >= 1 && n <= TOTAL) || Math.floor(n) !== n; })) return { ok: false, erro: 'São 5 números, de 1 a 75.' };
    ns.forEach(function (n) { if (vistos[n]) repetido = n; vistos[n] = true; if (Math.floor((n - 1) / 15) !== c) fora.push(n); });
    if (repetido) return { ok: false, erro: 'O ' + repetido + ' está repetido.' };
    if (fora.length) return { ok: false, erro: 'Os 5 precisam ser da mesma coluna. ' + ns[0] + ' é da letra ' + LETRAS[c] + ', mas ' + listar(fora) + ' não.' };
    if (c === 2) return { ok: false, erro: 'Use outra coluna. A do meio (N) não serve.' };
    var lista = [];
    for (var l = 0; l < 5; l++) for (var k = 0; k < 5; k++) if (!(l === 2 && k === 2)) lista.push(k === c ? ns[l] : k * 15 + l + 1);
    return { ok: true, numeros: lista, coluna: c, letra: LETRAS[c] };
  }
  function listar(ns) { return ns.length > 1 ? ns.slice(0, -1).join(', ') + ' e ' + ns[ns.length - 1] : String(ns[0]); }

  /* ligada tarde, com pedra demais na mesa: fecha a coluna o quanto antes, sem garantia */
  function colunaLogo(prefixo, pos, grade, x) {
    var falta = grade.map(function (l) { return l[x]; }).filter(function (n) { return !pos[n]; });
    var resto = embaralharLista(todas().filter(function (n) { return !pos[n] && falta.indexOf(n) < 0; }));
    var ultima = embaralharLista(falta).pop();
    var trecho = ultima ? embaralharLista(falta.concat(resto.splice(0, 2))).concat([ultima]) : [];
    return { ordem: prefixo.concat(trecho, resto), pedraVitoria: prefixo.length + trecho.length, garantida: false, motivo: 'Já saíram pedras demais para garantir.' };
  }

  function ordemEspecialPapel(op) {
    op = op || {};
    if (!op.vencedora || !op.vencedora.grade || padraoValido(op.padrao) !== 'quina') return ordemEspecial(op);
    var prefixo = limparPrefixo(op.prefixo), k = prefixo.length;
    var pos = posicoesDe(prefixo), grade = op.vencedora.grade;
    var letra = function (n) { return Math.floor((n - 1) / 15); };
    var sairam = [0, 0, 0, 0, 0];
    prefixo.forEach(function (n) { sairam[letra(n)]++; });
    var teto = [4, 4, 3, 4, 4];
    var laterais = [0, 1, 3, 4], pares = [], soUma = op.coluna === 0 || op.coluna > 0;
    laterais.forEach(function (x) {
      if (soUma && x !== op.coluna) return;
      var falta = grade.map(function (l) { return l[x]; }).filter(function (n) { return !pos[n]; });
      if (!falta.length || sairam[x] - (5 - falta.length) > 1) return;
      laterais.forEach(function (y) {
        if (y === x || sairam[y]) return;
        var cabe = [0, 1, 2, 3, 4].every(function (c) { return c === x || c === y || sairam[c] <= teto[c]; });
        if (cabe) pares.push({ x: x, y: y, falta: falta });
      });
    });
    if (!pares.length && soUma) return colunaLogo(prefixo, pos, grade, op.coluna);
    if (!pares.length) return ordemEspecial(op);   // já saiu pedra demais: fica no jeito comum

    var par = pares[acaso(pares.length)], ela = embaralharLista(par.falta.slice()), seguras = [];
    [0, 1, 2, 3, 4].forEach(function (c) {
      if (c === par.x || c === par.y) return;
      var livres = todas().filter(function (n) { return letra(n) === c && !pos[n]; });
      seguras = seguras.concat(embaralharLista(livres).slice(0, teto[c] - sairam[c]));
    });
    embaralharLista(seguras);
    var min = limite(op.min) || 11, max = Math.max(min, limite(op.max) || 14);
    var vez = Math.max(entre(min, max), k + ela.length + Math.min(2, seguras.length));
    var antes = Math.max(0, Math.min(seguras.length, vez - k - ela.length));
    var ultima = ela.pop();
    var ordem = prefixo.concat(embaralharLista(ela.concat(seguras.slice(0, antes))), [ultima], seguras.slice(antes));
    var ja = posicoesDe(ordem);
    var resto = embaralharLista(todas().filter(function (n) { return !ja[n]; }));
    // depois dela, a letra que faltava ainda espera duas pedras
    var outrasLetras = resto.filter(function (n) { return letra(n) !== par.y; }).slice(0, 2);
    ordem = ordem.concat(outrasLetras, resto.filter(function (n) { return outrasLetras.indexOf(n) < 0; }));
    return { ordem: ordem, pedraVitoria: conferir(op.vencedora, ordem, 'quina').pedraVitoria, garantida: true };
  }

  var BingoMotor = {
    LETRAS: LETRAS,
    PADROES: PADROES,
    letraDe: letraDe,
    gerarCartela: gerarCartela,
    cartelaDeNumeros: cartelaDeNumeros,
    validarNumeros: validarNumeros,
    conferir: conferir,
    embaralhar: embaralhar,
    ordemEspecial: ordemEspecial,
    ordemEspecialPapel: ordemEspecialPapel,
    cartelaDaColuna: cartelaDaColuna,
    simularEspecial: simularEspecial,
    desempatar: desempatar
  };

  raiz.BingoMotor = BingoMotor;
  if (typeof module !== 'undefined' && module.exports) module.exports = BingoMotor;
})(typeof window !== 'undefined' ? window : globalThis);
