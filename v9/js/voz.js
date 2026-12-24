/* Voz do locutor e sons. As falas já vêm gravadas (pasta voz); a voz do próprio aparelho é só a reserva.
   Nada aqui lança erro: sem voz ou sem som no aparelho, o jogo continua calado. */
(function (raiz) {
  'use strict';

  var fala = null;
  try { fala = raiz.speechSynthesis || null; } catch (erro) { fala = null; }
  var Frase = raiz.SpeechSynthesisUtterance;

  var listaVozes = [];
  var vez = 0;               // cada fala nova invalida a anterior
  var falaAtual = null;      // guardar a referência evita que o Chrome perca o aviso de fim
  var terminarAtual = null;
  var mudo = false;          // o aparelho tem o recurso, mas nunca começou a falar
  var falaLiberada = false;

  function config() {
    var d = raiz.BingoDados;
    var e = d && d.estado;
    if (typeof e === 'function') e = e();
    return (e && e.config) || {};
  }

  /* ---------- vozes ---------- */

  function idioma(v) { return String(v.lang || '').replace('_', '-').toLowerCase(); }

  function carregarVozes() {
    if (!fala) return;
    try {
      var todas = fala.getVoices() || [];
      if (todas.length) mudo = false;
      listaVozes = Array.prototype.filter.call(todas, function (v) { return idioma(v).indexOf('pt') === 0; });
      listaVozes.sort(function (a, b) { return nota(b) - nota(a); });
    } catch (erro) { listaVozes = []; }
  }

  function nota(v) {
    var pontos = idioma(v) === 'pt-br' ? 100 : 0;
    var nome = String(v.name || '').toLowerCase();
    if (/natural|premium|enhanced|aprimorad/.test(nome)) pontos += 30;
    if (/google|luciana|francisca|maria|let[ií]cia|camila/.test(nome)) pontos += 20;
    if (/eloquence|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/.test(nome)) pontos -= 20;
    return pontos;
  }

  function vozes() {
    if (!listaVozes.length) carregarVozes();
    var brasileiras = listaVozes.filter(function (v) { return idioma(v) === 'pt-br'; });
    return (brasileiras.length ? brasileiras : listaVozes).slice();
  }

  function escolherVoz(soDoAparelho) {
    var lista = vozes();
    var semRede = raiz.navigator && raiz.navigator.onLine === false;
    if (soDoAparelho || semRede) lista = lista.filter(function (v) { return v.localService !== false; });
    var nome = config().vozNome;
    return lista.filter(function (v) { return nome && v.name === nome; })[0] || lista[0] || null;
  }

  if (fala) {
    carregarVozes();
    try {
      if (fala.addEventListener) fala.addEventListener('voiceschanged', carregarVozes);
      else fala.onvoiceschanged = carregarVozes;
    } catch (erro) { /* segue com o que tiver */ }
  }

  /* ---------- fala ---------- */

  function calar() {
    vez++;
    if (tocando) { try { tocando.stop(); } catch (erro) { /* já tinha acabado */ } tocando = null; }
    if (terminarAtual) terminarAtual();
    if (!fala) return;
    try { fala.cancel(); } catch (erro) { /* nada a calar */ }
  }

  /* devolve uma promessa que termina quando a fala acaba (e nunca falha) */
  function falar(texto, opcoes) {
    opcoes = opcoes || {};
    texto = String(texto === null || texto === undefined ? '' : texto).trim();
    calar();                                   // sem isto o Chrome às vezes trava a fila
    if (!fala || !Frase || !texto || mudo || (config().voz === false && !opcoes.forcar)) return Promise.resolve();
    var minha = vez;

    return new Promise(function (resolver) {
      var relogio = 0, acabou = false;
      function terminar() {
        if (acabou) return;
        acabou = true;
        clearTimeout(relogio);
        if (terminarAtual === terminar) terminarAtual = null;
        resolver();
      }
      terminarAtual = terminar;

      function tentar(numero) {
        if (minha !== vez || acabou) return;
        var comecou = false, passou = false;
        function denovo() {
          if (passou || acabou || minha !== vez) return;
          passou = true;
          clearTimeout(relogio);
          try { fala.cancel(); } catch (erro) { /* tenta assim mesmo */ }
          if (numero === 1) setTimeout(function () { tentar(2); }, 80);
          else { if (!comecou && !vozes().length) mudo = true; terminar(); }
        }
        try {
          var f = new Frase(texto);
          var v = escolherVoz(numero > 1);     // na segunda tentativa, só voz que não depende de internet
          if (v) f.voice = v;
          f.lang = v ? v.lang : 'pt-BR';
          f.rate = opcoes.velocidade || 0.95;
          f.pitch = 1;
          f.volume = 1;
          f.onstart = function () {
            if (passou || minha !== vez) return;
            comecou = true;
            falaLiberada = true;
            clearTimeout(relogio);
            relogio = setTimeout(terminar, 4000 + texto.length * 130);
          };
          f.onend = function () { if (!passou && minha === vez) terminar(); };
          f.onerror = function (ev) {
            var motivo = ev && ev.error;
            if (motivo === 'interrupted' || motivo === 'canceled' || motivo === 'not-allowed') { if (!passou && minha === vez) terminar(); }
            else denovo();
          };
          falaAtual = f;
          if (fala.paused) fala.resume();
          fala.speak(f);
          relogio = setTimeout(function () { if (!comecou) denovo(); }, 2000);
        } catch (erro) { terminar(); }
      }
      // a pausa curta separa a fala do cancelamento e deixa a pedra cair antes
      setTimeout(function () { tentar(1); }, opcoes.atraso || 60);
    });
  }

  /* ---------- falas gravadas ---------- */

  var LOCUTORES = ['mulher', 'homem'];
  var pasta = '';
  try { pasta = document.currentScript.src.replace(/js\/[^/]*$/, 'voz/'); } catch (erro) { pasta = ''; }
  var pedidos = {};
  var tocando = null;

  function locutor() {
    var quem = config().locutor || LOCUTORES[0];
    return LOCUTORES.indexOf(quem) >= 0 ? quem : null;
  }

  /* cada locutor é um arquivo só, com todas as falas; enquanto ele não chega, vale a voz do aparelho */
  function carregarLocutor() {
    var quem = locutor();
    if (!quem || !pasta || pedidos[quem] || config().voz === false) return;
    pedidos[quem] = true;
    var s = document.createElement('script');
    s.src = pasta + quem + '.js';
    s.async = true;
    s.onload = function () {
      try { navigator.serviceWorker.ready.then(function (r) { if (r.active) r.active.postMessage({ guardar: s.src }); }, function () {}); } catch (erro) { /* sem cópia no aparelho */ }
    };
    s.onerror = function () { s.remove(); setTimeout(function () { pedidos[quem] = false; carregarLocutor(); }, 5000); };
    document.head.appendChild(s);
  }

  function trechos(nomes) {
    var falas = (raiz.BINGO_VOZES || {})[locutor()];
    if (!falas || !nomes.every(function (n) { return falas[n]; })) return null;
    return nomes.map(function (n) { return falas[n]; });
  }

  function abrirTrecho(texto) {
    var cru = atob(texto), bytes = new Uint8Array(cru.length);
    for (var i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i);
    return new Promise(function (ok, falha) { ctx.decodeAudioData(bytes.buffer, ok, falha); });
  }

  /* toca as falas em sequência; se não der, a voz do aparelho diz o texto */
  function dizer(nomes, texto, atraso) {
    if (config().voz === false) { calar(); return Promise.resolve(); }
    var lista = locutor() ? trechos(nomes) : null;
    if (!lista || !audio()) { carregarLocutor(); return falar(texto, { atraso: atraso }); }
    calar();
    var minha = vez;
    return new Promise(function (resolver) {
      var acabou = false;
      function terminar() { if (acabou) return; acabou = true; if (terminarAtual === terminar) terminarAtual = null; resolver(); }
      terminarAtual = terminar;
      Promise.all([Promise.all(lista.map(abrirTrecho)), new Promise(function (ok) { setTimeout(ok, atraso); })]).then(function (prontos) {
        var sons = prontos[0], k = 0;
        (function proximo() {
          if (minha !== vez || acabou) return;
          if (k >= sons.length) { tocando = null; terminar(); return; }
          var f = ctx.createBufferSource(), passou = false, som = sons[k++];
          var seguir = function () { if (!passou) { passou = true; proximo(); } };
          f.buffer = som;
          f.connect(ctx.destination);
          f.onended = seguir;
          setTimeout(seguir, som.duration * 1000 + 800);
          tocando = f;
          f.start();
        })();
      }).catch(function () { if (minha === vez) falar(texto).then(terminar); else terminar(); });
    });
  }

  function chamarPedra(n) {
    var c = config(), frases = raiz.BingoFrases, comFrase = c.frases !== false;
    var texto = frases ? frases.falaDe(n, comFrase) : String(n);
    var nomes = ['p' + n];
    if (comFrase && frases && frases.fraseDe(n)) nomes.push('b' + n);
    return dizer(nomes, texto, c.som === false ? 60 : 300);
  }

  /* pacote sem número gravado (passou de 40) ou brinde com nome: vale a fala sem número */
  function anunciarPacote(n, nome) {
    return dizer([trechos(['v' + n]) ? 'v' + n : 'v'], 'Valendo ' + nome + '!', 900);
  }
  function anunciarGanhador(nome, n, premio) {
    return dizer(premio ? ['g', trechos(['k' + n]) ? 'k' + n : 'k'] : ['g'], 'Bingo! Parabéns, ' + nome + '!' + (premio ? ' Ganhou ' + premio + '!' : ''), 60);
  }

  /* ---------- sons ---------- */

  var ctx = null, saida = null, ruidoPronto = null;

  function audio() {
    // no iPhone, faz a voz sair mesmo com a chave do silencioso ligada
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (erro) { /* aparelho antigo */ }
    if (ctx) {
      if (ctx.state !== 'running' && ctx.state !== 'closed') { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
      return ctx;
    }
    var Classe = raiz.AudioContext || raiz.webkitAudioContext;
    if (!Classe) return null;
    ctx = new Classe();
    var freio = ctx.createDynamicsCompressor();
    saida = ctx.createGain();
    saida.gain.value = 0.55;
    saida.connect(freio);
    freio.connect(ctx.destination);
    if (ctx.state !== 'running') { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); }
    return ctx;
  }

  /* uma nota com ataque rápido e final suave */
  function nota1(freq, inicio, dura, volume, forma, freqFinal, filtro) {
    var o = ctx.createOscillator(), g = ctx.createGain(), fim = g;
    o.type = forma || 'sine';
    o.frequency.setValueAtTime(freq, inicio);
    if (freqFinal) o.frequency.exponentialRampToValueAtTime(freqFinal, inicio + dura * 0.6);
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(volume, inicio + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + dura);
    o.connect(g);
    if (filtro) {
      fim = ctx.createBiquadFilter();
      fim.type = 'lowpass';
      fim.frequency.value = filtro;
      g.connect(fim);
    }
    fim.connect(saida);
    o.start(inicio);
    o.stop(inicio + dura + 0.03);
  }

  function chiado(inicio, dura, volume, tipo, freq, cresce) {
    if (!ruidoPronto) {
      ruidoPronto = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = ruidoPronto.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = ruidoPronto;
    s.loop = true;
    f.type = tipo;
    f.frequency.value = freq;
    if (cresce) {
      g.gain.setValueAtTime(0.0001, inicio);
      g.gain.exponentialRampToValueAtTime(volume, inicio + dura);
    } else {
      g.gain.setValueAtTime(volume, inicio);
      g.gain.exponentialRampToValueAtTime(0.0001, inicio + dura);
    }
    s.connect(f); f.connect(g); g.connect(saida);
    s.start(inicio, Math.random() * 0.5);
    s.stop(inicio + dura + 0.02);
  }

  function madeira(t, forca) {
    nota1(620, t, 0.09, 0.5 * forca, 'sine', 260);
    nota1(1450, t, 0.04, 0.18 * forca, 'triangle', 900);
    chiado(t, 0.025, 0.22 * forca, 'bandpass', 2400);
  }

  function sino(freq, t, dura, volume) {
    nota1(freq, t, dura, volume, 'sine');
    nota1(freq * 2.01, t, dura * 0.6, volume * 0.35, 'sine');
    nota1(freq * 3.9, t, dura * 0.25, volume * 0.14, 'sine');
  }

  function metal(freq, t, dura, volume) {
    nota1(freq, t, dura, volume, 'sawtooth', null, 2200);
    nota1(freq * 1.004, t, dura, volume * 0.7, 'sawtooth', null, 1700);
    nota1(freq / 2, t, dura, volume * 0.5, 'triangle');
  }

  var SONS = {
    /* a pedra cai na mesa, quica e para */
    pedra: function (t) {
      madeira(t, 1.9); madeira(t + 0.13, 1.05); madeira(t + 0.21, 0.6); madeira(t + 0.26, 0.34);
      return 0.35;
    },
    /* catraca que vai perdendo força, no mesmo passo da troca de nomes na tela */
    roleta: function (t, op) {
      var total = op.duracao || 3, x = 0;
      while (x < total) {
        var p = x / total;
        nota1(950 - 330 * p, t + x, 0.045, 0.36 + 0.3 * p, 'triangle', 520);
        chiado(t + x, 0.018, 0.22 + 0.15 * p, 'bandpass', 3200);
        x += (0.055 + 0.33 * p * p * p) * (total / 3);
      }
      return total;
    },
    brinde: function (t) {
      [659.25, 783.99, 987.77, 1318.5].forEach(function (f, i) { sino(f, t + i * 0.09, 0.7, 0.26); });
      [659.25, 830.61, 987.77].forEach(function (f) { sino(f, t + 0.42, 1.5, 0.2); });
      return 1.9;
    },
    vitoria: function (t) {
      var melodia = [[392, 0, 0.16], [392, 0.17, 0.16], [392, 0.34, 0.16], [523.25, 0.51, 0.42], [392, 0.95, 0.2], [523.25, 1.17, 1.5]];
      melodia.forEach(function (n) { metal(n[0], t + n[1], n[2] + 0.08, 0.2); });
      [[329.63, 0.51, 0.42], [329.63, 1.17, 1.5], [659.25, 1.17, 1.5], [783.99, 1.17, 1.5]].forEach(function (n) {
        metal(n[0], t + n[1], n[2] + 0.08, 0.11);
      });
      [0, 0.51, 1.17].forEach(function (x) { nota1(130, t + x, 0.3, 0.5, 'sine', 55); });
      chiado(t + 1.17, 1.5, 0.16, 'highpass', 5200);
      [1046.5, 1318.5, 1568, 2093, 1568, 2093].forEach(function (f, i) { sino(f, t + 1.4 + i * 0.12, 0.6, 0.09); });
      return 2.9;
    },
    erro: function (t) {
      nota1(330, t, 0.2, 0.5, 'triangle');
      nota1(247, t + 0.2, 0.38, 0.5, 'triangle');
      return 0.6;
    },
    /* rufar de tambor e batida final */
    desempate: function (t) {
      for (var x = 0; x < 1.25; x += 0.052) {
        var f = 0.12 + 0.3 * (x / 1.25);
        chiado(t + x, 0.06, f, 'bandpass', 900);
        nota1(180, t + x, 0.06, f * 0.7, 'sine', 120);
      }
      nota1(150, t + 1.32, 0.5, 0.7, 'sine', 48);
      chiado(t + 1.32, 0.9, 0.24, 'highpass', 4200);
      return 2.2;
    }
  };

  /* devolve quantos segundos o som dura (0 se não tocou) */
  function tocar(nome, opcoes) {
    try {
      if (!SONS[nome] || config().som === false || !audio()) return 0;
      // enquanto o navegador não libera o som, não acumula nada para tocar depois
      if (ctx.state === 'suspended' && !audioLiberado) return 0;
      return SONS[nome](ctx.currentTime + 0.02, opcoes || {});
    } catch (erro) { return 0; }
  }

  /* ---------- primeiro toque ---------- */

  var audioLiberado = false;

  /* chamar dentro de um clique ou toque: iPhone e Chrome só liberam som assim */
  function desbloquear() {
    carregarLocutor();
    try {
      if (audio() && !audioLiberado) {
        var s = ctx.createBufferSource();
        s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination);
        s.start(0);
        audioLiberado = true;
      }
    } catch (erro) { /* aparelho sem som */ }
    try {
      if (fala && Frase && !falaLiberada) {
        falaLiberada = true;
        carregarVozes();
        var f = new Frase(' ');
        f.volume = 0;
        f.lang = 'pt-BR';
        fala.speak(f);
      }
    } catch (erro) { /* aparelho sem voz */ }
  }

  raiz.BingoVoz = {
    chamarPedra: chamarPedra, anunciarPacote: anunciarPacote, anunciarGanhador: anunciarGanhador, calar: calar,
    carregarLocutor: carregarLocutor,
    tocar: tocar, desbloquear: desbloquear
  };
})(window);
