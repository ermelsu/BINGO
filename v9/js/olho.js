/* Lê a cartela numa foto: window.BingoOlho. Tudo acontece no aparelho; a foto não é enviada a lugar nenhum.
   1) acha a grade pelas linhas impressas; 2) desentorta; 3) reconhece cada número, mesmo riscado de caneta. */
(function (raiz) {
  'use strict';

  var LADO = 48;           // tamanho de cada casa para a rede
  var rede = null, pedido = null;
  var pasta = '';
  try { pasta = document.currentScript.src.replace(/olho\.js.*$/, ''); } catch (erro) { pasta = ''; }

  /* ---------- rede ---------- */

  function bytes(t) { var c = atob(t), b = new Uint8Array(c.length); for (var i = 0; i < c.length; i++) b[i] = c.charCodeAt(i); return b.buffer; }
  function abrirRede(camadas) {
    return camadas.map(function (c) {
      var q = new Int8Array(bytes(c.w)), e = new Float32Array(bytes(c.e)), w = new Float32Array(q.length), passo = q.length / e.length;
      for (var i = 0; i < q.length; i++) w[i] = q[i] * e[Math.floor(i / passo)];
      return { tipo: c.t, saem: c.s[0], entram: c.s[1], w: w, b: new Float32Array(bytes(c.b)) };
    });
  }
  function preparar() {
    if (rede) return Promise.resolve();
    if (!pedido) {
      pedido = new Promise(function (ok, falha) {
        if (raiz.BINGO_REDE) { ok(); return; }
        var s = document.createElement('script');
        s.src = pasta + 'olho-rede.js';
        s.onload = ok;
        s.onerror = function () { pedido = null; s.remove(); falha(new Error('sem a leitura de fotos')); };
        document.head.appendChild(s);
      }).then(function () { rede = abrirRede(raiz.BINGO_REDE); });
    }
    return pedido;
  }

  /* convolução 3x3 + corte dos negativos + redução pela metade */
  function filtro(x, lado, c) {
    var E = c.entram, S = c.saem, w = c.w, L2 = lado + 2, meio = lado >> 1, sai = new Float32Array(S * meio * meio);
    var pad = new Float32Array(E * L2 * L2), soma = new Float32Array(lado * lado);
    for (var e = 0; e < E; e++) for (var y = 0; y < lado; y++) pad.set(x.subarray((e * lado + y) * lado, (e * lado + y + 1) * lado), (e * L2 + y + 1) * L2 + 1);
    for (var s = 0; s < S; s++) {
      soma.fill(c.b[s]);
      for (e = 0; e < E; e++) {
        var k = (s * E + e) * 9, a = w[k], b = w[k + 1], d = w[k + 2], f = w[k + 3], g = w[k + 4], h = w[k + 5], i = w[k + 6], j = w[k + 7], l = w[k + 8];
        for (y = 0; y < lado; y++) {
          var p = (e * L2 + y) * L2, q = p + L2, r = q + L2, o = y * lado;
          for (var t = 0; t < lado; t++, p++, q++, r++, o++) {
            soma[o] += a * pad[p] + b * pad[p + 1] + d * pad[p + 2] + f * pad[q] + g * pad[q + 1] + h * pad[q + 2] + i * pad[r] + j * pad[r + 1] + l * pad[r + 2];
          }
        }
      }
      for (y = 0; y < meio; y++) for (t = 0; t < meio; t++) {
        o = 2 * y * lado + 2 * t;
        sai[(s * meio + y) * meio + t] = Math.max(0, soma[o], soma[o + 1], soma[o + lado], soma[o + lado + 1]);
      }
    }
    return sai;
  }
  function densa(x, c, corta) {
    var sai = new Float32Array(c.saem);
    for (var s = 0; s < c.saem; s++) {
      var v = c.b[s], k = s * c.entram;
      for (var e = 0; e < c.entram; e++) v += c.w[k + e] * x[e];
      sai[s] = corta && v < 0 ? 0 : v;
    }
    return sai;
  }
  /* casa: vermelho, verde e azul, um plano depois do outro. Devolve a chance de cada um dos 15 números da coluna */
  function reconhecer(casa, coluna) {
    var n = casa.length, m = 0, v = 0, i, x = new Float32Array(n), lado = LADO;
    for (i = 0; i < n; i++) m += casa[i];
    m /= n;
    for (i = 0; i < n; i++) v += (casa[i] - m) * (casa[i] - m);
    v = Math.sqrt(v / (n - 1)) + 4;
    for (i = 0; i < n; i++) x[i] = (casa[i] - m) / v;
    for (i = 0; i < 4; i++) { x = filtro(x, lado, rede[i]); lado >>= 1; }
    x = densa(densa(x, rede[4], true), rede[5], false);
    var maior = -Infinity, total = 0, saida = new Float32Array(15), k;
    for (k = 0; k < 75; k++) maior = Math.max(maior, x[k]);
    for (k = 0; k < 75; k++) total += Math.exp(x[k] - maior);
    var dentro = 0;
    for (k = 0; k < 15; k++) { saida[k] = Math.exp(x[coluna * 15 + k] - maior) / total; dentro += saida[k]; }
    saida.dentro = dentro;   // quanto a casa parece mesmo desta coluna: ajuda a achar o lado certo da foto
    return saida;
  }

  /* ---------- geometria ---------- */

  /* leva o quadrado 0..1 para os quatro cantos da foto */
  function projecao(q) {
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    var det = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    var a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    return function (u, v) { var w = g * u + h * v + 1; return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w]; };
  }
  function recorte(q, u0, v0, u1, v1) { var p = projecao(q); return [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)]; }
  function girar(q, k) { return q.slice(k).concat(q.slice(0, k)); }
  function distancia(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  /* níveis da foto, cada um com metade do anterior, para reduzir sem perder os traços */
  function niveis(im) {
    var lista = [im];
    while (Math.min(im.w, im.h) > 160) {
      var w = im.w >> 1, h = im.h >> 1, d = new Uint8ClampedArray(w * h * 4), s = im.d, W = im.w * 4;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var i = (2 * y * im.w + 2 * x) * 4, o = (y * w + x) * 4;
        for (var c = 0; c < 3; c++) d[o + c] = (s[i + c] + s[i + 4 + c] + s[i + W + c] + s[i + W + 4 + c] + 2) >> 2;
        d[o + 3] = 255;
      }
      im = { w: w, h: h, d: d };
      lista.push(im);
    }
    return lista;
  }
  function casaDe(piramide, q, linha, coluna, dx, dy) {
    var casa = distancia(q[0], q[1]) / 5, k = 0;
    while (k < piramide.length - 1 && casa / (2 << k) >= LADO * 0.95) k++;
    var im = piramide[k], f = 1 / (1 << k), p = projecao(q), n = LADO * LADO, sai = new Float32Array(n * 3);
    for (var y = 0; y < LADO; y++) for (var x = 0; x < LADO; x++) {
      var xy = p((coluna + (dx || 0) + (x + 0.5) / LADO) / 5, (linha + (dy || 0) + (y + 0.5) / LADO) / 5);
      var a = Math.min(im.w - 1.001, Math.max(0, xy[0] * f - 0.5)), b = Math.min(im.h - 1.001, Math.max(0, xy[1] * f - 0.5));
      var xi = Math.floor(a), yi = Math.floor(b), fx = a - xi, fy = b - yi, i = (yi * im.w + xi) * 4, W = im.w * 4;
      for (var c = 0; c < 3; c++) {
        sai[c * n + y * LADO + x] = (im.d[i + c] * (1 - fx) + im.d[i + 4 + c] * fx) * (1 - fy) + (im.d[i + W + c] * (1 - fx) + im.d[i + W + 4 + c] * fx) * fy;
      }
    }
    return sai;
  }

  /* ---------- achar a grade ---------- */

  /* tinta, linhas e sombras fortes: o que é mais escuro que a vizinhança */
  function escurosDe(im, vizinhos, corte) {
    var w = im.w, h = im.h, n = w * h, cinza = new Float32Array(n), soma = new Float64Array((w + 1) * (h + 1)), x, y, i;
    for (i = 0; i < n; i++) cinza[i] = Math.min(im.d[i * 4], im.d[i * 4 + 1], im.d[i * 4 + 2]) * 0.5 + im.d[i * 4 + 1] * 0.5;
    for (y = 0; y < h; y++) { var linha = 0; for (x = 0; x < w; x++) { linha += cinza[y * w + x]; soma[(y + 1) * (w + 1) + x + 1] = soma[y * (w + 1) + x + 1] + linha; } }
    var r = Math.max(4, Math.round(Math.min(w, h) / vizinhos)), escuro = new Uint8Array(n);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      var m = (soma[y1 * (w + 1) + x1] - soma[y0 * (w + 1) + x1] - soma[y1 * (w + 1) + x0] + soma[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      if (cinza[y * w + x] < m * corte - 2) escuro[y * w + x] = 1;
    }
    return escuro;
  }

  /* as casas da cartela: ilhas claras cercadas de linha por todos os lados */
  function ilhas(im, vizinhos, corte) {
    var w = im.w, h = im.h, n = w * h, e = escurosDe(im, vizinhos, corte), g = new Uint8Array(n), fila = new Int32Array(n), lista = [], menor = Math.min(w, h), i, x, y;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x; g[i] = e[i] | e[i - 1] | e[i + 1] | e[i - w] | e[i + w]; }   // fecha falhas da linha
    for (var s = 0; s < n; s++) {
      if (g[s]) continue;
      var a = 0, b = 0, sx = 0, sy = 0, mx = 0, my = 0, nx = w, ny = h;
      g[s] = 1; fila[b++] = s;
      while (a < b) {
        i = fila[a++]; x = i % w; y = (i - x) / w; sx += x; sy += y;
        if (x > mx) mx = x; if (x < nx) nx = x; if (y > my) my = y; if (y < ny) ny = y;
        if (x > 0 && !g[i - 1]) { g[i - 1] = 1; fila[b++] = i - 1; }
        if (x < w - 1 && !g[i + 1]) { g[i + 1] = 1; fila[b++] = i + 1; }
        if (y > 0 && !g[i - w]) { g[i - w] = 1; fila[b++] = i - w; }
        if (y < h - 1 && !g[i + w]) { g[i + w] = 1; fila[b++] = i + w; }
      }
      var L = mx - nx + 1, A = my - ny + 1;
      if (Math.min(L, A) < menor * 0.018 || Math.max(L, A) > menor * 0.3 || L > A * 3 || A > L * 3 || b < L * A * 0.3) continue;
      if (nx < 1 || ny < 1 || mx > w - 2 || my > h - 2) continue;
      // o meio da ilha pela caixa e pelo peso: o número impresso desloca um pouco o peso
      lista.push({ x: ((nx + mx) / 2 + sx / b) / 2 + 0.5, y: ((ny + my) / 2 + sy / b) / 2 + 0.5, area: L * A });
    }
    return lista;
  }

  /* encaixa as ilhas numa malha de linhas e colunas, a partir de uma delas */
  function malha(lista, semente) {
    var perto = function (x, y, raio, area) {
      var m = null, d0 = raio * raio;
      lista.forEach(function (c) { var d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y); if (d < d0 && c.area > area * 0.5 && c.area < area * 2) { d0 = d; m = c; } });
      return m;
    };
    var viz = lista.filter(function (c) { return c !== semente && c.area > semente.area * 0.55 && c.area < semente.area * 1.8; })
      .map(function (c) { return { dx: c.x - semente.x, dy: c.y - semente.y, d: Math.hypot(c.x - semente.x, c.y - semente.y) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 6);
    if (viz.length < 2) return null;
    var u = viz[0], v = viz.filter(function (z) { return Math.abs(z.dx * u.dx + z.dy * u.dy) < 0.45 * z.d * u.d && z.d < u.d * 2; })[0];
    if (!v) return null;
    if (u.dx * v.dy - u.dy * v.dx < 0) v = { dx: -v.dx, dy: -v.dy };
    var postos = {}, fila = [{ c: semente, a: 0, b: 0, u: [u.dx, u.dy], v: [v.dx, v.dy] }], usados = [semente];
    postos['0,0'] = fila[0];
    for (var k = 0; k < fila.length && fila.length < 80; k++) {
      var p = fila[k];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var chave = (p.a + d[0]) + ',' + (p.b + d[1]);
        if (postos[chave]) return;
        var px = d[0] * p.u[0] + d[1] * p.v[0], py = d[0] * p.u[1] + d[1] * p.v[1], c = perto(p.c.x + px, p.c.y + py, Math.hypot(px, py) * 0.3, p.c.area);
        if (!c || usados.indexOf(c) >= 0) return;
        var s = d[0] + d[1], real = [(c.x - p.c.x) * s, (c.y - p.c.y) * s], mistura = function (velho) { return [velho[0] * 0.5 + real[0] * 0.5, velho[1] * 0.5 + real[1] * 0.5]; };
        var novo = { c: c, a: p.a + d[0], b: p.b + d[1], u: d[0] ? mistura(p.u) : p.u, v: d[1] ? mistura(p.v) : p.v };
        postos[chave] = novo; usados.push(c); fila.push(novo);
      });
    }
    return fila;
  }

  /* a projeção que melhor leva a malha para a foto (mínimos quadrados) */
  function ajustar(pontos) {
    var A = [], i, j, k;
    for (i = 0; i < 8; i++) A.push(new Float64Array(9));
    var mx = 0, my = 0, esc = 0;
    pontos.forEach(function (p) { mx += p.c.x / pontos.length; my += p.c.y / pontos.length; });
    pontos.forEach(function (p) { esc += Math.hypot(p.c.x - mx, p.c.y - my) / pontos.length; });
    pontos.forEach(function (p) {
      var X = (p.c.x - mx) / esc, Y = (p.c.y - my) / esc;
      [[p.a, p.b, 1, 0, 0, 0, -p.a * X, -p.b * X, X], [0, 0, 0, p.a, p.b, 1, -p.a * Y, -p.b * Y, Y]].forEach(function (l) { for (i = 0; i < 8; i++) for (j = 0; j < 9; j++) A[i][j] += l[i] * l[j]; });
    });
    for (i = 0; i < 8; i++) {
      var m = i;
      for (j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
      if (Math.abs(A[m][i]) < 1e-9) return null;
      var troca = A[i]; A[i] = A[m]; A[m] = troca;
      for (j = 0; j < 8; j++) { if (j === i) continue; var f = A[j][i] / A[i][i]; for (k = i; k < 9; k++) A[j][k] -= f * A[i][k]; }
    }
    var H = A.map(function (l, z) { return l[8] / l[z]; });
    return function (a, b) { var w = H[6] * a + H[7] * b + 1; return [(H[0] * a + H[1] * b + H[2]) / w * esc + mx, (H[3] * a + H[4] * b + H[5]) / w * esc + my]; };
  }

  function pelasCasas(piramide) {
    var achadas = [];
    [[1500, 40, 0.93], [1500, 18, 0.9], [800, 30, 0.94], [1500, 70, 0.95]].forEach(function (jeito) {
      if (achadas.some(function (z) { return z.casas >= 20; })) return;
      var k = 0;
      while (k < piramide.length - 1 && Math.max(piramide[k].w, piramide[k].h) > jeito[0] * 1.4) k++;
      var f = 1 << k, livres = ilhas(piramide[k], jeito[1], jeito[2]);
      if (livres.length > 900) livres = livres.sort(function (a, b) { return b.area - a.area; }).slice(0, 900);
      for (var vez = 0; vez < 60 && livres.length > 8; vez++) {
        var melhor = null, passo = Math.max(1, Math.floor(livres.length / 60));
        for (var s = vez % passo; s < livres.length; s += passo) { var m = malha(livres, livres[s]); if (m && (!melhor || m.length > melhor.length)) melhor = m; if (melhor && melhor.length >= 24) break; }
        if (!melhor || melhor.length < 9) break;
        var usadas = melhor.map(function (p) { return p.c; }), h = ajustar(melhor);
        livres = livres.filter(function (c) { return usadas.indexOf(c) < 0; });
        if (!h) continue;
        for (var limpa = 0; limpa < 2; limpa++) {   // tira a casa que ficou fora do lugar
          var bons = melhor.filter(function (p) { var z = h(p.a, p.b), lado = distancia(h(p.a - 0.5, p.b), h(p.a + 0.5, p.b)); return Math.hypot(z[0] - p.c.x, z[1] - p.c.y) < lado * 0.16; });
          if (bons.length < 8 || bons.length === melhor.length) break;
          melhor = bons; h = ajustar(melhor) || h;
        }
        var as = melhor.map(function (p) { return p.a; }), bs = melhor.map(function (p) { return p.b; }), janelas = [];
        for (var a = Math.min.apply(null, as) - 1; a <= Math.max.apply(null, as) - 3; a++) for (var b = Math.min.apply(null, bs) - 1; b <= Math.max.apply(null, bs) - 3; b++) {
          var dentro = melhor.filter(function (p) { return p.a >= a && p.a < a + 5 && p.b >= b && p.b < b + 5; }).length;
          if (dentro >= 9) janelas.push({ casas: dentro, q: [h(a - 0.5, b - 0.5), h(a + 4.5, b - 0.5), h(a + 4.5, b + 4.5), h(a - 0.5, b + 4.5)].map(function (p) { return [p[0] * f, p[1] * f]; }) });
        }
        achadas = achadas.concat(janelas.sort(function (x, y) { return y.casas - x.casas; }).slice(0, 5));
      }
    });
    return achadas.sort(function (x, y) { return y.casas - x.casas; }).slice(0, 14).map(function (z) { return z.q; });
  }

  /* manchas escuras ligadas entre si: a grade impressa é uma das maiores (reserva, para folha com linha falhada) */
  function manchas(im) {
    var w = im.w, h = im.h, n = w * h, x, y, i, escuro = escurosDe(im, 45, 0.93);
    var visto = new Uint8Array(n), fila = new Int32Array(n), achadas = [];
    for (var s = 0; s < n; s++) {
      if (!escuro[s] || visto[s]) continue;
      var a = 0, b = 0, mx = 0, my = 0, nx = w, ny = h, q = [[0, 1e9], [0, -1e9], [0, -1e9], [0, 1e9]];
      visto[s] = 1; fila[b++] = s;
      while (a < b) {
        i = fila[a++]; x = i % w; y = (i - x) / w;
        if (x > mx) mx = x; if (x < nx) nx = x; if (y > my) my = y; if (y < ny) ny = y;
        if (x + y < q[0][1]) q[0] = [i, x + y];
        if (x - y > q[1][1]) q[1] = [i, x - y];
        if (x + y > q[2][1]) q[2] = [i, x + y];
        if (x - y < q[3][1]) q[3] = [i, x - y];
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var X = x + dx, Y = y + dy, j = Y * w + X;
          if (X >= 0 && Y >= 0 && X < w && Y < h && escuro[j] && !visto[j]) { visto[j] = 1; fila[b++] = j; }
        }
      }
      var L = mx - nx, A = my - ny;
      if (Math.max(L, A) < Math.min(w, h) * 0.28 || Math.min(L, A) < Math.min(w, h) * 0.2) continue;
      var c = q.map(function (z) { return [z[0] % w + 0.5, Math.floor(z[0] / w) + 0.5]; });
      achadas.push({ q: c, area: area(c), pontos: b });
    }
    return achadas.filter(function (m) { return m.area > n * 0.04; }).sort(function (a, b) { return b.area - a.area; }).slice(0, 5);
  }
  function area(q) { var s = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }

  /* posições das linhas impressas dentro de um recorte, de 0 a 1 */
  function linhasDe(im, q, deitadas) {
    var N = 240, p = projecao(q), forca = new Float32Array(N), m = new Float32Array(N * N), i, j;
    for (i = 0; i < N; i++) for (j = 0; j < N; j++) {
      var a = (i + 0.5) / N, b = (j + 0.5) / N, xy = deitadas ? p(b, a) : p(a, b);
      var x = Math.min(im.w - 1, Math.max(0, Math.round(xy[0]))), y = Math.min(im.h - 1, Math.max(0, Math.round(xy[1]))), k = (y * im.w + x) * 4;
      m[i * N + j] = Math.min(im.d[k], im.d[k + 1], im.d[k + 2]);
    }
    for (i = 0; i < N; i++) {
      var conta = 0;
      for (j = 0; j < N; j++) {
        var cima = Math.max(m[Math.max(0, i - 7) * N + j], m[Math.max(0, i - 5) * N + j]), baixo = Math.max(m[Math.min(N - 1, i + 7) * N + j], m[Math.min(N - 1, i + 5) * N + j]);
        var aqui = Math.min(m[i * N + j], m[Math.max(0, i - 1) * N + j], m[Math.min(N - 1, i + 1) * N + j]);
        if (aqui < Math.min(cima, baixo) * 0.88 - 3) conta++;
      }
      forca[i] = conta / N;
    }
    var picos = [0];
    for (i = 6; i < N - 6; i++) {
      if (forca[i] < 0.5) continue;
      var melhor = true;
      for (j = -6; j <= 6; j++) if (forca[i + j] > forca[i] || (forca[i + j] === forca[i] && j < 0)) melhor = false;
      if (melhor) picos.push((i + 0.5) / N);
    }
    picos.push(1);
    return picos;
  }
  /* trechos com cinco casas do mesmo tamanho */
  function trechos(l) {
    var sai = [];
    for (var a = 0; a < l.length; a++) for (var b = a + 5; b < l.length; b++) {
      var t = (l[b] - l[a]) / 5, k, ruim = 0;
      if (t < 0.1) continue;
      for (k = 1; k < 5; k++) { var perto = 1; for (var c = a; c <= b; c++) perto = Math.min(perto, Math.abs(l[c] - l[a] - k * t)); ruim += perto / t; }
      if (ruim < 0.35) sai.push([l[a], l[b], ruim]);
    }
    return sai.sort(function (x, y) { return x[2] - y[2]; }).slice(0, 4);
  }

  /* o quanto uma posição da grade parece uma cartela de verdade */
  var PROVA = [[0, 0], [0, 4], [1, 1], [1, 3], [3, 0], [3, 2], [4, 1], [4, 4]];
  function valor(piramide, q, casas) {
    var s = 0;
    casas.forEach(function (c) {
      var r = reconhecer(casaDe(piramide, q, c[0], c[1]), c[1]), m = 0;
      for (var k = 0; k < 15; k++) m = Math.max(m, r[k]);
      s += m;
    });
    return s / casas.length;
  }

  function pelasLinhas(piramide) {
    var k = 0;
    while (k < piramide.length - 1 && Math.max(piramide[k].w, piramide[k].h) > 1100) k++;
    var im = piramide[k], f = 1 << k, tentativas = [];
    manchas(im).forEach(function (m) {
      var col = trechos(linhasDe(im, m.q, false)), lin = trechos(linhasDe(im, m.q, true)), cortes = [];
      col.forEach(function (c) { lin.forEach(function (l) { cortes.push([c[0], l[0], c[1], l[1]]); }); });
      // sem linhas nítidas: a mancha inteira, ou com um cabeçalho em cada lado
      if (!cortes.length) { cortes.push([0, 0, 1, 1]); [1 / 6, 0.12, 0.22].forEach(function (t) { cortes.push([0, t, 1, 1], [0, 0, 1, 1 - t], [t, 0, 1, 1], [0, 0, 1 - t, 1]); }); }
      cortes.slice(0, 13).forEach(function (c) { tentativas.push(recorte(m.q, c[0], c[1], c[2], c[3]).map(function (p) { return [p[0] * f, p[1] * f]; })); });
    });
    return tentativas;
  }

  function acharGrade(piramide) {
    var melhor = null;
    var tentar = function (q) {
      if (melhor && melhor.valor > 0.93) return;
      for (var g = 0; g < 4; g++) {
        var r = girar(q, g), v = valor(piramide, r, PROVA.slice(0, 4));
        if (v > 0.3) v = valor(piramide, r, PROVA);
        if (!melhor || v > melhor.valor) melhor = { q: r, valor: v };
        if (melhor.valor > 0.93) return;
      }
    };
    pelasCasas(piramide).forEach(tentar);
    if (!melhor || melhor.valor < 0.6) pelasLinhas(piramide).forEach(tentar);
    return melhor;
  }

  /* cantos na ordem certa: alto esquerdo, alto direito, baixo direito, baixo esquerdo */
  function emPe(q) {
    var x = 0, y = 0;
    q.forEach(function (p) { x += p[0] / 4; y += p[1] / 4; });
    var o = q.slice().sort(function (a, b) { return Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x); }), m = 0;
    o.forEach(function (p, i) { if (p[0] + p[1] < o[m][0] + o[m][1]) m = i; });
    return girar(o, m);
  }
  function melhorLado(foto, q) {
    var melhor = null;
    for (var g = 0; g < 4; g++) { var v = valor(foto.piramide, girar(q, g), PROVA); if (!melhor || v > melhor.v) melhor = { v: v, q: girar(q, g) }; }
    return melhor.q;
  }

  /* ---------- ler ---------- */

  var DESVIOS = [[0, 0], [0.05, 0.02], [-0.05, -0.02], [0.02, -0.05], [-0.02, 0.05]];
  function lerCasas(piramide, q) {
    var casas = [];
    for (var c = 0; c < 5; c++) {
      var coluna = [];
      for (var l = 0; l < 5; l++) {
        if (l === 2 && c === 2) continue;
        var s = new Float32Array(15);
        DESVIOS.forEach(function (d) { var r = reconhecer(casaDe(piramide, q, l, c, d[0], d[1]), c); for (var k = 0; k < 15; k++) s[k] += r[k] / DESVIOS.length; });
        coluna.push({ linha: l, coluna: c, chances: s });
      }
      // na mesma coluna não há número repetido: quem tem mais certeza escolhe primeiro
      var livres = coluna.slice(), usados = {};
      while (livres.length) {
        var m = null;
        livres.forEach(function (x) { for (var k = 0; k < 15; k++) if (!usados[k] && (!m || x.chances[k] > m.v)) m = { x: x, k: k, v: x.chances[k] }; });
        usados[m.k] = true;
        m.x.numero = c * 15 + m.k + 1;
        m.x.certeza = m.v;
        livres.splice(livres.indexOf(m.x), 1);
      }
      coluna.forEach(function (x) { delete x.chances; casas.push(x); });
    }
    return casas;
  }

  /* foto (arquivo) -> imagem de até 2000 pontos, já em pé */
  function abrirFoto(arquivo) {
    return new Promise(function (ok, falha) {
      var url = URL.createObjectURL(arquivo), i = new Image();
      i.onload = function () {
        var f = Math.min(1, 2000 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(i.naturalWidth * f); c.height = Math.round(i.naturalHeight * f);
        var x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high';
        x.drawImage(i, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        try { ok({ tela: c, piramide: niveis({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }) }); } catch (erro) { falha(erro); }
      };
      i.onerror = function () { URL.revokeObjectURL(url); falha(new Error('foto não abriu')); };
      i.src = url;
    });
  }

  raiz.BingoOlho = {
    preparar: preparar,
    abrirFoto: abrirFoto,
    achar: function (foto) { return acharGrade(foto.piramide); },
    ler: function (foto, q) { return lerCasas(foto.piramide, q); },
    projecao: projecao,
    emPe: emPe,
    melhorLado: melhorLado,
    _reconhecer: reconhecer,
    _candidatas: pelasCasas
  };
})(window);
