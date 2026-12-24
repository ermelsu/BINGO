/* Bingo: estado do jogo e tudo o que fica guardado no aparelho.
   Carregar este arquivo não lê nem grava nada; só iniciar() mexe no armazenamento.

   Bom saber:
   - O objeto estado é sempre o mesmo (BingoDados.estado); assinar(fn) avisa a cada mudança, já salva.
   - rodadaAtual() devolve a rodada aberta ('brinde' ou 'andamento') ou null quando não há rodada aberta.
   - sortearPedra() chamado de novo em menos de travaMs (duplo clique) devolve a mesma pedra com repetida:true.
   - sortearBrinde() devolve null quando não há brinde para a rodada; mensagemBrinde() explica o motivo. */
(function (raiz) {
  'use strict';

  var CHAVE = 'bingo-familia-v1';
  var CHAVE_COPIA = CHAVE + '-copia';
  var VERSAO = 1;
  var TOTAL = 75;
  var MAX_CARTELA = 999;

  var estado = null;
  var guarda = null;          // onde salvar (localStorage ou um substituto na memória)
  var salvando = false;       // false quando o aparelho não deixa guardar
  var recuperado = false;     // true quando foi preciso usar a cópia de segurança
  var ajustesUsados = null;
  var motorUsado = null;
  var ouvintes = [];
  var ouvindoAbas = false;
  var ultimoSorteio = 0;
  var cacheCartelas = {};

  /* ---------- utilidades ---------- */

  function motor() {
    if (motorUsado) return motorUsado;
    if (raiz.BingoMotor) return raiz.BingoMotor;
    if (typeof require === 'function') return require('./motor.js');
    throw new Error('motor.js não foi carregado');
  }

  function agora() { return Date.now(); }
  function copiar(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function inteiro(x) {
    if (x === null || x === undefined || x === '' || typeof x === 'boolean') return null;
    var n = Number(x);
    return isFinite(n) && Math.floor(n) === n ? n : null;
  }
  function limpar(x) { return String(x === null || x === undefined ? '' : x).replace(/\s+/g, ' ').trim(); }
  function simples(x) {
    var s = limpar(x).toLowerCase();
    return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
  }
  function tresDigitos(n) { return ('00' + n).slice(-3); }

  /* inteiro de 0 a n-1, sem viés */
  function aleatorio(n) {
    if (n <= 1) return 0;
    var c = raiz.crypto || (typeof globalThis !== 'undefined' && globalThis.crypto);
    if (!c || !c.getRandomValues) return Math.floor(Math.random() * n);
    var limite = Math.floor(4294967296 / n) * n;
    var v = new Uint32Array(1);
    do { c.getRandomValues(v); } while (v[0] >= limite);
    return v[0] % n;
  }

  function novoId(prefixo) {
    var s = prefixo;
    for (var i = 0; i < 10; i++) s += '0123456789abcdefghijklmnopqrstuvwxyz'.charAt(aleatorio(36));
    return s;
  }

  /* ---------- estado ---------- */

  function estadoNovo() {
    return {
      versao: VERSAO,
      titulo: 'Bingo da Família',
      config: { padrao: 'cheia', voz: true, locutor: 'mulher', vozNome: null, frases: true, som: true, intervalo: 7, mostrarPorUma: true, papel: false, folhas: 300, porPessoa: 1, numerados: false },
      participantes: [],
      brindes: [],
      rodadas: [],
      especial: { ativa: false, rodada: null, cartela: null, brindeId: null, pacote: null, min: null, max: null, concluida: false },
      versaoAjustes: 0
    };
  }

  function padraoValido(p) {
    return typeof p === 'string' && Object.prototype.hasOwnProperty.call(motor().PADROES, p);
  }

  function ordemValida(ordem, prefixo) {
    if (!Array.isArray(ordem) || ordem.length !== TOTAL) return false;
    var vistos = {};
    for (var i = 0; i < TOTAL; i++) {
      var n = ordem[i];
      if (inteiro(n) !== n || n < 1 || n > TOTAL || vistos[n]) return false;
      vistos[n] = true;
      if (prefixo && i < prefixo.length && prefixo[i] !== n) return false;
    }
    return true;
  }

  /* confere e completa um estado vindo de fora; devolve null se não der para confiar nele */
  function normalizar(bruto) {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
    if (!Array.isArray(bruto.participantes) || !Array.isArray(bruto.brindes) || !Array.isArray(bruto.rodadas)) return null;
    var e = estadoNovo();
    e.titulo = limpar(bruto.titulo) || e.titulo;
    e.versaoAjustes = inteiro(bruto.versaoAjustes) || 0;
    aplicarConfig(e.config, bruto.config);

    var ids = {};
    function idUnico(id, prefixo) {
      id = typeof id === 'string' && id && !ids[id] ? id : novoId(prefixo);
      ids[id] = true;
      return id;
    }

    e.participantes = bruto.participantes.filter(function (p) { return p && limpar(p.nome); }).map(function (p) {
      return {
        id: idUnico(p.id, 'p'),
        nome: limpar(p.nome),
        cartelas: (Array.isArray(p.cartelas) ? p.cartelas : []).map(function (r) { return lerRef(r).ref; }).filter(Boolean)
      };
    });
    e.brindes = bruto.brindes.filter(function (b) { return b && limpar(b.nome); }).map(function (b) {
      return { id: idUnico(b.id, 'b'), nome: limpar(b.nome), rodada: inteiro(b.rodada), ganhador: b.ganhador ? String(b.ganhador) : null };
    });

    for (var i = 0; i < bruto.rodadas.length; i++) {
      var r = bruto.rodadas[i];
      if (!r || ['brinde', 'andamento', 'encerrada'].indexOf(r.status) < 0) return null;
      var pos = inteiro(r.pos) || 0;
      var ordem = Array.isArray(r.ordem) ? r.ordem : [];
      if (r.status !== 'brinde' && !ordemValida(ordem)) return null;
      if (pos < 0 || pos > ordem.length) return null;
      e.rodadas.push({
        numero: inteiro(r.numero) || i + 1,
        brindeId: r.brindeId || null,
        padrao: padraoValido(r.padrao) ? r.padrao : e.config.padrao,
        ordem: ordem.slice(),
        pos: pos,
        visto: Math.min(ordem.length, Math.max(pos, inteiro(r.visto) || 0)),
        status: r.status,
        ganhadores: (Array.isArray(r.ganhadores) ? r.ganhadores : []).map(lerGanhador).filter(Boolean),
        especial: !!r.especial,
        pedraVitoria: inteiro(r.pedraVitoria)
      });
    }

    var esp = bruto.especial && typeof bruto.especial === 'object' ? bruto.especial : {};
    e.especial.ativa = !!esp.ativa;
    e.especial.rodada = inteiro(esp.rodada);
    e.especial.cartela = lerRef(esp.cartela, true).ref;
    e.especial.brindeId = esp.brindeId || null;
    e.especial.pacote = limpar(esp.pacote) || null;
    e.especial.min = inteiro(esp.min);
    e.especial.max = inteiro(esp.max);
    e.especial.concluida = !!esp.concluida;
    return e;
  }

  function aplicarConfig(config, parcial) {
    if (!parcial || typeof parcial !== 'object') return;
    if (padraoValido(parcial.padrao)) config.padrao = parcial.padrao;
    ['voz', 'frases', 'som', 'mostrarPorUma', 'papel', 'numerados'].forEach(function (k) {
      if (parcial[k] !== undefined && parcial[k] !== null) config[k] = !!parcial[k];
    });
    if (['mulher', 'homem', 'aparelho'].indexOf(parcial.locutor) >= 0) config.locutor = parcial.locutor;
    if (parcial.vozNome !== undefined) config.vozNome = parcial.vozNome ? String(parcial.vozNome) : null;
    var s = Number(parcial.intervalo);
    if (parcial.intervalo !== undefined && parcial.intervalo !== null && isFinite(s) && s > 0) {
      config.intervalo = Math.min(60, Math.max(2, s));
    }
    var folhas = inteiro(parcial.folhas), cada = inteiro(parcial.porPessoa);
    if (folhas !== null && folhas >= 0) config.folhas = Math.min(9999, folhas);
    if (cada !== null && cada >= 1) config.porPessoa = Math.min(20, cada);
  }

  function lerGanhador(g) {
    if (typeof g === 'string') g = { nome: g };
    if (!g || !(limpar(g.nome) || limpar(g.rotulo))) return null;
    return { nome: limpar(g.nome), rotulo: limpar(g.rotulo) };
  }

  /* troca o conteúdo mantendo o mesmo objeto, para quem já guardou a referência */
  function substituir(novo) {
    if (!estado) estado = {};
    Object.keys(estado).forEach(function (k) { delete estado[k]; });
    Object.keys(novo).forEach(function (k) { estado[k] = novo[k]; });
  }

  function garantir() { return estado || iniciar(); }

  /* ---------- guardar e carregar ---------- */

  function memoria() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }

  function localDoAparelho() {
    try { return raiz.localStorage || null; } catch (erro) { return null; }
  }

  function lerChave(chave) {
    var texto = null;
    try { texto = guarda.getItem(chave); } catch (erro) { return { texto: null, estado: null }; }
    if (!texto) return { texto: null, estado: null };
    try { return { texto: texto, estado: normalizar(JSON.parse(texto)) }; } catch (erro) { return { texto: texto, estado: null }; }
  }

  function salvar() {
    var texto = JSON.stringify(estado);
    try {
      guarda.setItem(CHAVE, texto);      // se cair aqui no meio, a cópia ainda tem a versão anterior
      guarda.setItem(CHAVE_COPIA, texto);
      salvando = true;
    } catch (erro) {
      salvando = false;                  // sem espaço ou bloqueado: o jogo segue na memória
    }
  }

  function avisar() {
    ouvintes.slice().forEach(function (fn) {
      try { fn(estado); } catch (erro) { if (raiz.console) raiz.console.error(erro); }
    });
  }

  function mudou() { salvar(); avisar(); }

  function iniciar(opcoes) {
    opcoes = opcoes || {};
    if (opcoes.motor) motorUsado = opcoes.motor;
    ajustesUsados = opcoes.ajustes !== undefined ? opcoes.ajustes : (raiz.BINGO_AJUSTES || null);
    guarda = opcoes.storage || localDoAparelho() || memoria();
    recuperado = false;
    ultimoSorteio = 0;

    var principal = lerChave(CHAVE);
    var carregado = principal.estado;
    if (!carregado) {
      var copia = lerChave(CHAVE_COPIA);
      if (copia.estado) { carregado = copia.estado; recuperado = true; }
      if (principal.texto) { try { guarda.setItem(CHAVE + '-ruim', principal.texto); } catch (erro) { /* só para análise */ } }
    }

    substituir(carregado || estadoNovo());
    var aplicou = aplicarAjustes();
    if (!carregado || recuperado || aplicou) salvar();
    else salvando = podeGravar();

    ouvirOutrasAbas();
    return estado;
  }

  function podeGravar() {
    try { guarda.setItem(CHAVE + '-teste', '1'); guarda.removeItem(CHAVE + '-teste'); return true; } catch (erro) { return false; }
  }

  /* duas abas abertas no mesmo aparelho mostram sempre o mesmo jogo */
  function ouvirOutrasAbas() {
    if (ouvindoAbas || !raiz.addEventListener || !raiz.document) return;
    ouvindoAbas = true;
    raiz.addEventListener('storage', function (ev) {
      if (ev.key !== CHAVE || !ev.newValue || !estado) return;
      var novo = null;
      try { novo = normalizar(JSON.parse(ev.newValue)); } catch (erro) { return; }
      if (novo) { substituir(novo); avisar(); }
    });
  }

  function assinar(fn) {
    ouvintes.push(fn);
    return function () { ouvintes = ouvintes.filter(function (f) { return f !== fn; }); };
  }

  /* ---------- ajustes.js ---------- */

  function aplicarAjustes() {
    var a = ajustesUsados;
    if (!a || typeof a !== 'object') return false;
    var versao = inteiro(a.versao) || 1;
    if (versao <= estado.versaoAjustes) return false;

    var titulo = limpar(a.titulo);       // um nome que a pessoa escolheu no app não é trocado
    if (titulo && (!estado.versaoAjustes || estado.titulo === estadoNovo().titulo)) estado.titulo = titulo;
    aplicarConfig(estado.config, a.config);
    if (estado.config.papel) {           // só cartela de papel: ninguém fica com cartela do app
      estado.participantes.forEach(function (p) { p.cartelas = []; });
      if (estado.especial.cartela && estado.especial.cartela.tipo === 'n') estado.especial.cartela = null;
    }

    var gente = (Array.isArray(a.participantes) ? a.participantes : []).map(function (p) {
      if (typeof p === 'string') return { nome: limpar(p), cartelas: null };
      if (!p) return { nome: '' };
      var refs = (Array.isArray(p.cartelas) ? p.cartelas : []).map(function (r) { return lerRef(r).ref; }).filter(Boolean);
      return { nome: limpar(p.nome), cartelas: refs.length ? refs : null };
    }).filter(function (p) { return p.nome; });
    var usados = {};
    // primeiro quem já tem cartela marcada, para ninguém ficar com o número de outro
    var pares = gente.map(function (g) {
      var p = estado.participantes.filter(function (x) { return !usados[x.id] && simples(x.nome) === simples(g.nome); })[0];
      if (!p) { p = { id: novoId('p'), nome: g.nome, cartelas: [] }; estado.participantes.push(p); }
      usados[p.id] = true;
      return { p: p, refs: g.cartelas };
    });
    pares.forEach(function (x) {
      if (!x.refs) return;
      x.p.cartelas = [];
      x.refs.forEach(function (ref) {
        ref = reconhecer(ref);
        var dono = donoDaRef(ref);
        if (dono) dono.cartelas = dono.cartelas.filter(function (r) { return !mesmaRef(r, ref); });
        x.p.cartelas.push(ref);
      });
    });
    estado.participantes.forEach(function (p) {
      if (!p.cartelas.length && !estado.config.papel) { var n = proximaLivre(false); if (n) p.cartelas.push({ tipo: 'n', numero: n }); }
    });

    if (inteiro(a.pacotes) > 0) {
      estado.config.numerados = true;
      if (!estado.brindes.some(ehPacote)) definirPacotes(a.pacotes, true);
    }

    var tem = {};
    estado.brindes.forEach(function (b) { var k = simples(b.nome); tem[k] = (tem[k] || 0) + 1; });
    nomesDeBrindes(Array.isArray(a.brindes) ? a.brindes : []).forEach(function (nome) {
      var k = simples(nome);
      if (tem[k]) { tem[k]--; return; }
      estado.brindes.push({ id: novoId('b'), nome: nome, rodada: null, ganhador: null });
    });

    if (a.especial && typeof a.especial === 'object') {
      var esp = copiar(a.especial);
      if (esp.ativa === undefined) esp.ativa = true;
      if (esp.participante && !esp.cartela) {
        var alvo = estado.participantes.filter(function (p) { return simples(p.nome) === simples(esp.participante); })[0];
        if (alvo && alvo.cartelas.length) esp.cartela = alvo.cartelas[0];
      }
      if (esp.brinde && !esp.brindeId) {
        var nomeBrinde = simples(esp.brinde);
        var iguais = estado.brindes.filter(function (b) { return simples(b.nome) === nomeBrinde; });
        var livre = iguais.filter(function (b) { return b.rodada === null; })[0] || iguais[0];
        if (livre) esp.brindeId = livre.id;
      }
      if (esp.pacote) { esp.pacote = 'Pacote ' + esp.pacote; esp.rodada = null; esp.brindeId = null; }
      else if (esp.pacote === undefined) esp.pacote = null;
      // se já aconteceu, uma lista nova com a mesma escolha não liga de novo
      var igual = mesmaRef(estado.especial.cartela, lerRef(esp.cartela).ref) &&
        (inteiro(esp.rodada) === null || inteiro(esp.rodada) === estado.especial.rodada);
      if (!(estado.especial.concluida && igual)) mudarEspecial(esp);
    }
    ajustarRodadaAberta(true);
    estado.versaoAjustes = versao;
    return true;
  }

  /* ---------- cartelas ---------- */

  /* aceita {tipo:'n',numero}, {tipo:'x',numeros,rotulo}, 12, '012' ou uma lista de 24 números */
  function lerRef(x, aceitarInvalida) {
    if (x === null || x === undefined || x === '') return { ref: null, erro: 'Escolha uma cartela.' };
    if (Array.isArray(x)) x = { tipo: 'x', numeros: x };
    if (typeof x !== 'object') x = { tipo: 'n', numero: x };
    if (x.tipo === 'x' || (x.tipo === undefined && Array.isArray(x.numeros))) {
      var numeros = (Array.isArray(x.numeros) ? x.numeros : []).map(Number);
      var v = validarPapel(numeros);
      var ref = { tipo: 'x', numeros: numeros, rotulo: limpar(x.rotulo) || 'Papel' };
      if ([0, 1, 3, 4].indexOf(x.coluna) >= 0) ref.coluna = x.coluna;   // só esta coluna foi conferida na folha
      if (!v.ok) return { ref: aceitarInvalida ? ref : null, erro: v.erros.join(' ') || 'Confira os números da cartela.' };
      return { ref: ref, erro: null };
    }
    var n = inteiro(x.numero);
    if (n === null || n < 1 || n > MAX_CARTELA) return { ref: null, erro: 'O número da cartela vai de 1 a ' + MAX_CARTELA + '.' };
    return { ref: { tipo: 'n', numero: n }, erro: null };
  }

  function validarPapel(numeros) {
    try {
      var v = motor().validarNumeros(numeros);
      return { ok: !!v.ok, erros: v.erros || [] };
    } catch (erro) {
      return { ok: false, erros: ['Confira os números da cartela.'] };
    }
  }

  function resolverRef(ref) {
    var lida = lerRef(ref);
    if (!lida.ref) return null;
    if (lida.ref.tipo === 'x') return motor().cartelaDeNumeros(lida.ref.numeros, lida.ref.rotulo);
    var n = lida.ref.numero;
    if (!cacheCartelas[n]) cacheCartelas[n] = motor().gerarCartela(n);
    return cacheCartelas[n];
  }

  function chaveRef(ref) { return !ref ? '' : ref.tipo === 'n' ? 'n' + ref.numero : 'x' + (ref.numeros || []).join('.'); }
  function mesmaRef(a, b) { return !!a && !!b && chaveRef(a) === chaveRef(b); }
  function rotuloRef(ref) { return ref.tipo === 'n' ? tresDigitos(ref.numero) : ref.rotulo; }

  /* cartela digitada que é igual a uma cadastrada, ou a uma das numeradas, vira a própria: assim ela tem dono e não disputa consigo mesma */
  function reconhecer(ref) {
    if (!ref || ref.tipo !== 'x' || ref.coluna !== undefined) return ref;
    var alvo = ref.numeros.join('.');
    var igual = null;
    function bate(r) {
      if (igual) return;
      var c = resolverRef(r);
      if (c && c.numeros.join('.') === alvo) igual = copiar(r);
    }
    estado.participantes.forEach(function (p) { p.cartelas.forEach(bate); });
    for (var n = 1; n <= MAX_CARTELA && !igual; n++) bate({ tipo: 'n', numero: n });
    return igual || ref;
  }

  function donoDaRef(ref) {
    return estado.participantes.filter(function (p) {
      return p.cartelas.some(function (r) { return mesmaRef(r, ref); });
    })[0] || null;
  }

  function proximaLivre(pularReservada) {
    var usadas = {};
    estado.participantes.forEach(function (p) { p.cartelas.forEach(function (r) { usadas[chaveRef(r)] = true; }); });
    if (pularReservada && estado.especial.ativa) usadas[chaveRef(estado.especial.cartela)] = true;
    for (var n = 1; n <= MAX_CARTELA; n++) if (!usadas['n' + n]) return n;
    return null;
  }

  function buscarCartela(texto) {
    garantir();
    var t = simples(texto).replace(/^(cartela\s*)?(n[.º°o]*\s*)?(?=\d)/, '');
    if (!t) return null;
    var numero = /^\d{1,3}$/.test(t) ? Number(t) : null;
    var porNumero = null, porRotulo = null, porNome = null, avulsa = estado.especial.cartela;
    estado.participantes.forEach(function (p) {
      p.cartelas.forEach(function (r) {
        if (numero !== null && r.tipo === 'n' && r.numero === numero) porNumero = porNumero || { p: p, r: r };
        if (r.tipo === 'x' && simples(r.rotulo) === t) porRotulo = porRotulo || { p: p, r: r };
      });
      if (simples(p.nome) === t && p.cartelas.length) porNome = porNome || { p: p, r: p.cartelas[0] };
    });
    var achou = porNumero || porRotulo || porNome;
    if (achou) return { cartela: resolverRef(achou.r), participante: achou.p, ref: achou.r };
    if (avulsa && avulsa.tipo === 'x' && simples(avulsa.rotulo) === t && resolverRef(avulsa)) {
      return { cartela: resolverRef(avulsa), participante: null, ref: avulsa };
    }
    if (numero !== null && numero >= 1) {
      var ref = { tipo: 'n', numero: numero };
      return { cartela: resolverRef(ref), participante: null, ref: ref };
    }
    return null;
  }

  /* ---------- configuração geral ---------- */

  function setTitulo(texto) {
    garantir();
    estado.titulo = limpar(texto) || 'Bingo da Família';
    mudou();
    return estado.titulo;
  }

  function setConfig(parcial) {
    garantir();
    aplicarConfig(estado.config, parcial);
    mudou();
    return estado.config;
  }

  /* ---------- participantes ---------- */

  function achar(lista, id) { return lista.filter(function (x) { return x.id === id; })[0] || null; }
  function falha(erro) { return { ok: false, erro: erro }; }

  function adicionarParticipantes(entrada) {
    garantir();
    var nomes = (Array.isArray(entrada) ? entrada : String(entrada || '').split(/[\n\r,;]+/)).map(limpar).filter(Boolean);
    var novos = nomes.map(function (nome) {
      var n = estado.config.papel ? null : proximaLivre(true);
      var p = { id: novoId('p'), nome: nome.slice(0, 40), cartelas: n ? [{ tipo: 'n', numero: n }] : [] };
      estado.participantes.push(p);
      return p;
    });
    if (novos.length) { ajustarRodadaAberta(!estado.config.papel); mudou(); }
    return novos;
  }

  /* a lista inteira de uma vez, como foi escrita: quem continua mantém o cadastro */
  function definirNomes(entrada) {
    garantir();
    var antigos = estado.participantes.slice();
    estado.participantes = (Array.isArray(entrada) ? entrada : String(entrada || '').split(/[\n\r,;]+/)).map(limpar).filter(Boolean).map(function (nome) {
      nome = nome.slice(0, 40);
      for (var i = 0; i < antigos.length; i++) if (antigos[i].nome === nome) return antigos.splice(i, 1)[0];
      return { id: novoId('p'), nome: nome, cartelas: [] };
    });
    mudou();
    return estado.participantes;
  }

  function removerParticipante(id) {
    garantir();
    if (!achar(estado.participantes, id)) return falha('Essa pessoa não está na lista.');
    estado.participantes = estado.participantes.filter(function (p) { return p.id !== id; });
    ajustarRodadaAberta(!estado.config.papel);
    mudou();
    return { ok: true, erro: null };
  }

  function renomearParticipante(id, nome) {
    garantir();
    var p = achar(estado.participantes, id);
    if (!p) return falha('Essa pessoa não está na lista.');
    if (!limpar(nome)) return falha('Escreva o nome.');
    p.nome = limpar(nome).slice(0, 40);
    mudou();
    return { ok: true, erro: null };
  }

  /* resolve a cartela pedida (ou a próxima livre) e garante que ninguém mais está com ela */
  function refParaDar(ref) {
    if (ref === undefined || ref === null || ref === '') {
      var n = proximaLivre(true);
      return n ? { ref: { tipo: 'n', numero: n }, erro: null } : { ref: null, erro: 'Não há mais cartelas livres.' };
    }
    var lida = lerRef(ref);
    if (!lida.ref) return lida;
    lida.ref = reconhecer(lida.ref);
    var dono = donoDaRef(lida.ref);
    if (dono) return { ref: null, erro: 'A cartela ' + rotuloRef(lida.ref) + ' já está com ' + dono.nome + '.' };
    if (lida.ref.tipo === 'x' && lida.ref.rotulo === 'Papel') lida.ref.rotulo = 'Papel ' + proximoPapel();
    return lida;
  }

  function proximoPapel() {
    var usados = {};
    estado.participantes.forEach(function (p) {
      p.cartelas.forEach(function (r) { if (r.tipo === 'x') usados[simples(r.rotulo)] = true; });
    });
    var n = 1;
    while (usados['papel ' + n]) n++;
    return n;
  }

  function darCartela(id, ref) {
    garantir();
    var p = achar(estado.participantes, id);
    if (!p) return falha('Essa pessoa não está na lista.');
    var nova = refParaDar(ref);
    if (!nova.ref) return falha(nova.erro);
    p.cartelas.push(nova.ref);
    ajustarRodadaAberta(true);
    mudou();
    return { ok: true, erro: null, ref: nova.ref };
  }

  function tirarCartela(id, idx) {
    garantir();
    var p = achar(estado.participantes, id);
    if (!p || !p.cartelas[idx]) return falha('Essa cartela não está na lista.');
    p.cartelas.splice(idx, 1);
    ajustarRodadaAberta(true);
    mudou();
    return { ok: true, erro: null };
  }

  function trocarCartela(id, idx, ref) {
    garantir();
    var p = achar(estado.participantes, id);
    if (!p || !p.cartelas[idx]) return falha('Essa cartela não está na lista.');
    var antiga = p.cartelas[idx];
    var pedida = ref === undefined || ref === null || ref === '' ? null : reconhecer(lerRef(ref).ref);
    if (pedida && p.cartelas.some(function (r) { return mesmaRef(r, pedida); })) return { ok: true, erro: null, ref: pedida };
    var nova = refParaDar(ref);
    if (!nova.ref) return falha(nova.erro);
    p.cartelas[idx] = nova.ref;
    // a escolha especial acompanha a pessoa, não o papel que ela devolveu
    if (mesmaRef(estado.especial.cartela, antiga)) estado.especial.cartela = copiar(nova.ref);
    ajustarRodadaAberta(true);
    mudou();
    return { ok: true, erro: null, ref: nova.ref };
  }

  /* ---------- brindes ---------- */

  function nomesDeBrindes(linhas) {
    var nomes = [];
    linhas.forEach(function (linha) {
      linha = limpar(linha && linha.nome ? linha.nome : linha);
      if (!linha) return;
      var m = /^(\d{1,2})\s*[xX×]\s*(?=\D)(.+)$/.exec(linha);
      var vezes = m && Number(m[1]) >= 1 ? Number(m[1]) : 1;
      var nome = (m && Number(m[1]) >= 1 ? m[2] : linha).trim().slice(0, 60);
      for (var i = 0; i < vezes; i++) nomes.push(nome);
    });
    return nomes;
  }

  function adicionarBrindes(entrada) {
    garantir();
    var novos = nomesDeBrindes(Array.isArray(entrada) ? entrada : String(entrada || '').split(/[\n\r]+/)).map(function (nome) {
      return { id: novoId('b'), nome: nome, rodada: null, ganhador: null };
    });
    novos.forEach(function (b) { estado.brindes.push(b); });
    if (novos.length) mudou();
    return novos;
  }

  /* pacotes numerados: ninguém vê o nome do brinde, só o número colado no pacote */
  function ehPacote(b) { return /^Pacote \d+$/.test(b.nome); }
  function definirPacotes(quantos, calado) {
    garantir();
    var n = Math.min(200, Math.max(0, inteiro(quantos) || 0)), r = rodadaAtual(), nova = [];
    var fica = estado.brindes.filter(function (b) { return b.rodada !== null || (r && r.brindeId === b.id); });
    for (var i = 1; i <= n; i++) {
      var nome = 'Pacote ' + i;
      var ja = estado.brindes.filter(function (b) { return b.nome === nome; })[0];
      nova.push(ja || { id: novoId('b'), nome: nome, rodada: null, ganhador: null });
    }
    estado.brindes = fica.filter(function (b) { return nova.indexOf(b) < 0; }).concat(nova);
    if (estado.especial.brindeId && !achar(estado.brindes, estado.especial.brindeId)) estado.especial.brindeId = null;
    if (!calado) mudou();
    return estado.brindes;
  }

  function removerBrinde(id) {
    garantir();
    var b = achar(estado.brindes, id);
    if (!b) return falha('Esse brinde não está na lista.');
    var r = rodadaAtual();
    if (b.rodada !== null && !(r && r.brindeId === id)) return falha('Esse brinde já saiu na rodada ' + b.rodada + '.');
    if (r && r.brindeId === id) {
      if (r.status === 'andamento') return falha('Esse brinde está valendo nesta rodada.');
      r.brindeId = null;
    }
    estado.brindes = estado.brindes.filter(function (x) { return x.id !== id; });
    mudou();
    return { ok: true, erro: null };
  }

  function pendentes() { return estado.brindes.filter(function (b) { return b.rodada === null; }); }

  /* número da rodada que vai sortear o próximo brinde */
  function numeroDoSorteio() {
    var r = rodadaAtual();
    return r && r.status === 'brinde' ? r.numero : proximoNumero();
  }

  /* a escolha pode esperar um pacote: vale na rodada em que ele sair, seja qual for */
  function pacoteEsperado() {
    var nome = estado.especial.pacote;
    return nome ? estado.brindes.filter(function (b) { return b.nome === nome; })[0] || null : null;
  }
  function vezDoPacote(r) {
    var b = pacoteEsperado();
    return !!(b && r && r.brindeId === b.id);
  }

  function guardado() {
    var esp = estado.especial;
    if (!esp.ativa || !esp.brindeId) return null;
    return pendentes().filter(function (b) { return b.id === esp.brindeId; })[0] || null;
  }

  /* brindes que podem sair no próximo sorteio */
  function candidatos() {
    var g = guardado();
    if (!g) return pendentes();
    if (numeroDoSorteio() === rodadaAlvo()) return [g];
    return pendentes().filter(function (b) { return b !== g; });
  }

  function brindesRestantes() {
    garantir();
    return candidatos().length ? pendentes() : [];
  }

  function mensagemBrinde() {
    garantir();
    if (candidatos().length) return '';
    if (!estado.brindes.length) return 'Ainda não há brindes na lista. Acrescente os brindes para sortear.';
    return 'Não há brinde livre para esta rodada. Acrescente mais brindes ou jogue sem brinde.';
  }

  function sortearBrinde() {
    garantir();
    var r = rodadaAtual();
    if (!r) return null;
    if (r.brindeId || r.status !== 'brinde') return achar(estado.brindes, r.brindeId);
    var lista = candidatos();
    if (!lista.length) return null;
    var b = lista[aleatorio(lista.length)];
    b.rodada = r.numero;
    r.brindeId = b.id;
    mudou();
    return b;
  }

  function trocarBrinde() {
    garantir();
    var r = rodadaAtual();
    if (!r) return null;
    var atual = achar(estado.brindes, r.brindeId);
    if (r.status !== 'brinde') return atual;
    if (!atual) { r.brindeId = null; return sortearBrinde(); }
    atual.rodada = null;
    r.brindeId = null;
    var lista = candidatos();
    if (lista.length > 1) lista = lista.filter(function (b) { return b !== atual; });
    var novo = lista.length ? lista[aleatorio(lista.length)] : atual;
    novo.rodada = r.numero;
    r.brindeId = novo.id;
    mudou();
    return novo;
  }

  /* ---------- rodadas ---------- */

  function ultimaRodada() { return estado.rodadas[estado.rodadas.length - 1] || null; }

  function rodadaAtual() {
    garantir();
    var r = ultimaRodada();
    return r && r.status !== 'encerrada' ? r : null;
  }

  function proximoNumero() { var r = ultimaRodada(); return r ? r.numero + 1 : 1; }

  function novaRodada(opcoes) {
    garantir();
    var padrao = opcoes && padraoValido(opcoes.padrao) ? opcoes.padrao : null;
    var r = rodadaAtual();
    if (r) {
      if (r.status === 'brinde' && padrao && r.padrao !== padrao) { r.padrao = padrao; mudou(); }
      return r;
    }
    r = {
      numero: proximoNumero(), brindeId: null, padrao: padrao || estado.config.padrao, ordem: [], pos: 0, visto: 0,
      status: 'brinde', ganhadores: [], especial: false, pedraVitoria: null
    };
    estado.rodadas.push(r);
    mudou();
    return r;
  }

  function comecarPedras() {
    garantir();
    var r = rodadaAtual();
    if (!r || r.status !== 'brinde') return r;
    r.pos = 0;
    r.visto = 0;
    r.status = 'andamento';
    var escolhida = estado.especial.cartela;
    r.especial = estado.especial.ativa && (estado.especial.pacote ? vezDoPacote(r) : r.numero === alvoEntre(r.numero)) && !!resolverRef(escolhida) &&
      (escolhida.coluna === undefined || r.padrao === 'quina');
    if (r.especial && !estado.especial.pacote) estado.especial.rodada = r.numero;
    montarOrdem(r);
    ultimoSorteio = 0;
    mudou();
    return r;
  }

  function pedraEm(r, posicao) {
    if (!r || posicao < 1 || posicao > r.ordem.length) return null;
    var n = r.ordem[posicao - 1];
    return { numero: n, letra: motor().letraDe(n), posicao: posicao };
  }

  function sortearPedra() {
    garantir();
    var r = rodadaAtual();
    if (!r || r.status !== 'andamento') return null;
    var t = agora();
    if (r.pos > 0 && ultimoSorteio && t - ultimoSorteio >= 0 && t - ultimoSorteio < api.travaMs) {
      var mesma = pedraEm(r, r.pos);
      mesma.repetida = true;
      return mesma;
    }
    if (r.pos >= r.ordem.length) return null;
    ultimoSorteio = t;
    r.pos++;
    r.visto = Math.max(r.visto || 0, r.pos);
    mudou();
    return pedraEm(r, r.pos);
  }

  /* devolve a pedra que foi desfeita; a próxima sorteada será ela mesma */
  function desfazerPedra() {
    garantir();
    var r = rodadaAtual();
    if (!r || r.status !== 'andamento' || r.pos < 1) return null;
    var p = pedraEm(r, r.pos);
    r.pos--;
    ultimoSorteio = 0;
    mudou();
    return p;
  }

  function sorteadas() {
    var r = rodadaAtual();
    return r ? r.ordem.slice(0, r.pos) : [];
  }

  function situacao() {
    var r = rodadaAtual();
    var padrao = r ? r.padrao : estado.config.padrao;
    var saiu = sorteadas();
    var lista = [];
    estado.participantes.forEach(function (p) {
      p.cartelas.forEach(function (ref) {
        var cartela = resolverRef(ref);
        if (cartela) lista.push({ participante: p, cartela: cartela, ref: ref, resultado: motor().conferir(cartela, saiu, padrao), ordem: lista.length });
      });
    });
    lista.sort(function (a, b) {
      var x = a.resultado, y = b.resultado;
      if (x.ganhou !== y.ganhou) return x.ganhou ? -1 : 1;
      if (x.ganhou && x.pedraVitoria !== y.pedraVitoria) return x.pedraVitoria - y.pedraVitoria;
      return x.faltam - y.faltam || a.ordem - b.ordem;
    });
    lista.forEach(function (x) { delete x.ordem; });
    return lista;
  }

  function porUma() {
    var r = rodadaAtual();
    if (!r || r.status !== 'andamento') return 0;
    return situacao().filter(function (x) { return !x.resultado.ganhou && x.resultado.faltam === 1; }).length;
  }

  function encerrarRodada(ganhadores) {
    garantir();
    var r = rodadaAtual();
    if (!r) return ultimaRodada();
    if (r.status !== 'andamento') return r;
    r.ganhadores = (Array.isArray(ganhadores) ? ganhadores : ganhadores ? [ganhadores] : []).map(lerGanhador).filter(Boolean);
    r.status = 'encerrada';
    var b = achar(estado.brindes, r.brindeId);
    if (b && r.ganhadores.length) {
      b.ganhador = r.ganhadores.map(function (g) { return g.nome || 'Cartela ' + g.rotulo; }).join(' e ');
    } else if (b) {
      b.rodada = null;       // ninguém levou: o brinde volta para a lista
      r.brindeId = null;
    }
    if (r.especial && (r.ganhadores.length || !estado.especial.pacote)) {   // sem ganhador, o pacote volta e a escolha continua esperando
      estado.especial.ativa = false;
      estado.especial.concluida = true;
    }
    mudou();
    return r;
  }

  /* a rodada foi encerrada por engano: volta exatamente para onde estava */
  function reabrirRodada() {
    garantir();
    var r = ultimaRodada();
    if (!r || r.status !== 'encerrada' || !r.ordem.length) return null;
    r.status = 'andamento';
    r.ganhadores = [];
    var b = achar(estado.brindes, r.brindeId);
    if (b) { b.rodada = r.numero; b.ganhador = null; }
    if (r.especial) { estado.especial.ativa = true; estado.especial.concluida = false; }
    mudou();
    return r;
  }

  function cancelarRodada() {
    garantir();
    var r = rodadaAtual();
    if (!r) return false;
    var b = achar(estado.brindes, r.brindeId);
    if (b) { b.rodada = null; b.ganhador = null; }
    estado.rodadas.pop();
    mudou();
    return true;
  }

  /* ---------- rodada especial ---------- */

  /* número da rodada escolhida; sem escolha, vale a próxima que começar */
  function alvoEntre(proxima) {
    var esp = estado.especial;
    if (esp.pacote) return null;
    return esp.rodada === null ? proxima : esp.rodada;
  }

  function rodadaAlvo() {
    var r = rodadaAtual();
    if (r && r.status === 'andamento' && r.especial) return r.numero;
    return alvoEntre(numeroDoSorteio());
  }

  function outrasCartelas(vencedora) {
    var lista = [];
    estado.participantes.forEach(function (p) {
      p.cartelas.forEach(function (ref) {
        var c = resolverRef(ref);
        if (c && c.numeros.join() !== vencedora.numeros.join()) lista.push({ cartela: c, participante: p });
      });
    });
    return lista;
  }

  /* em que pedra a escolhida fecha; se só uma coluna é conhecida, vale só ela */
  function numerosDaColuna(ref) {
    return ref.numeros.filter(function (n) { return Math.floor((n - 1) / 15) === ref.coluna; });
  }
  function vezDaEscolhida(cartela, ordem, padrao) {
    var ref = estado.especial.cartela;
    if (!ref || ref.coluna === undefined) return motor().conferir(cartela, ordem, padrao).pedraVitoria;
    var lugares = numerosDaColuna(ref).map(function (n) { return ordem.indexOf(n) + 1; });
    return lugares.indexOf(0) >= 0 ? null : Math.max.apply(null, lugares);
  }

  function ordemDoEspecial(pedido) {
    var ref = estado.especial.cartela;
    if (ref && ref.coluna !== undefined) pedido.coluna = ref.coluna;
    return estado.config.papel ? motor().ordemEspecialPapel(pedido) : motor().ordemEspecial(pedido);
  }

  /* monta (ou remonta) a ordem, sem nunca mexer no que já foi visto por todos */
  function montarOrdem(r) {
    var prefixo = r.ordem.slice(0, Math.max(r.pos, r.visto || 0));
    if (r.especial) {
      try {
        var esp = estado.especial;
        var vencedora = resolverRef(esp.cartela);
        var pedido = {
          vencedora: vencedora,
          outras: outrasCartelas(vencedora).map(function (x) { return x.cartela; }),
          padrao: r.padrao,
          prefixo: prefixo.slice()
        };
        if (esp.min !== null) pedido.min = esp.min;
        if (esp.max !== null) pedido.max = esp.max;
        var res = ordemDoEspecial(pedido);
        if (ordemValida(res.ordem, prefixo)) {
          r.ordem = res.ordem.slice();
          r.pedraVitoria = vezDaEscolhida(vencedora, r.ordem, r.padrao);
          return;
        }
      } catch (erro) { if (raiz.console) raiz.console.error(erro); }
      r.especial = false;
    }
    var jaSaiu = {};
    prefixo.forEach(function (n) { jaSaiu[n] = true; });
    r.ordem = prefixo.concat(motor().embaralhar().filter(function (n) { return !jaSaiu[n]; }));
    r.pedraVitoria = null;
  }

  /* chamado quando cartelas ou a configuração mudam com a rodada andando */
  function ajustarRodadaAberta(remontar) {
    var r = rodadaAtual();
    if (!r || r.status !== 'andamento') return;
    var esp = estado.especial;
    var deve = esp.ativa && !!resolverRef(esp.cartela) &&
      (esp.pacote ? vezDoPacote(r) : esp.rodada === r.numero || (esp.rodada === null && r.especial));
    if (deve && (remontar || !r.especial)) { r.especial = true; montarOrdem(r); }
    else if (!deve && r.especial) { r.especial = false; montarOrdem(r); }
  }

  /* aplica os campos sem salvar; diz se mudou algo que afeta a ordem */
  function mudarEspecial(parcial) {
    var esp = estado.especial;
    var antes = JSON.stringify([chaveRef(esp.cartela), esp.min, esp.max]);
    if (!parcial || typeof parcial !== 'object') return false;
    if (parcial.ativa !== undefined) { esp.ativa = !!parcial.ativa; esp.concluida = false; }
    if (parcial.rodada !== undefined) {
      var n = inteiro(parcial.rodada);
      esp.rodada = n !== null && n >= 1 ? n : null;
    }
    if (parcial.cartela !== undefined) esp.cartela = reconhecer(copiar(lerRef(parcial.cartela, true).ref));
    if (parcial.pacote !== undefined) esp.pacote = limpar(parcial.pacote) || null;
    if (parcial.brindeId !== undefined) esp.brindeId = parcial.brindeId || null;
    ['min', 'max'].forEach(function (k) {
      if (parcial[k] === undefined) return;
      var v = inteiro(parcial[k]);
      esp[k] = v === null ? null : Math.min(TOTAL, Math.max(1, v));
    });
    if (esp.min !== null && esp.max !== null && esp.min > esp.max) { var t = esp.min; esp.min = esp.max; esp.max = t; }
    return antes !== JSON.stringify([chaveRef(esp.cartela), esp.min, esp.max]);
  }

  function configurarEspecial(parcial) {
    garantir();
    ajustarRodadaAberta(mudarEspecial(parcial));
    mudou();
    return statusEspecial();
  }

  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  function statusEspecial() {
    garantir();
    var esp = estado.especial;
    var r = rodadaAtual();
    function resposta(nome, texto, garantida) { return { ativa: esp.ativa, estado: nome, texto: texto, garantida: !!garantida }; }
    function problema(texto) { return resposta('problema', texto, false); }

    if (!esp.ativa) {
      var feita = esp.concluida && estado.rodadas.filter(function (x) { return x.especial; }).pop();
      return resposta('desligada', feita ? 'Desligada. Já aconteceu na rodada ' + feita.numero + '.' : 'Desligada.', false);
    }
    if (!esp.cartela) return problema('Falta escolher a cartela.');
    var lida = lerRef(esp.cartela);
    if (!lida.ref) return problema('A cartela escolhida tem números inválidos. ' + lida.erro);

    var cartela = resolverRef(esp.cartela);
    var dono = donoDaRef(esp.cartela);
    var soColuna = esp.cartela.coluna !== undefined;
    var quem = soColuna ? 'coluna ' + 'BINGO'.charAt(esp.cartela.coluna) + ' (' + numerosDaColuna(esp.cartela).join(', ') + ')'
      : 'cartela ' + cartela.rotulo + (dono ? ', de ' + dono.nome : '');
    var Quem = 'C' + quem.slice(1);
    var papel = estado.config.papel;
    var semDono = dono || papel ? '' : ' Atenção: essa cartela não está com ninguém da lista.';
    var padrao = r ? r.padrao : estado.config.padrao;
    var seguro = padrao === 'cheia' || padrao === 'quina';
    if (papel && !seguro) semDono += ' Atenção: nesta forma de ganhar, alguém pode fechar antes. Use "' + motor().PADROES.quina.nome + '" ou "' + motor().PADROES.cheia.nome + '".';
    var brinde = achar(estado.brindes, esp.brindeId);
    if (soColuna && padrao !== 'quina') return problema('Só funciona quando ganha quem fechar "' + motor().PADROES.quina.nome + '". Mude em Mais opções.');

    if (r && r.status === 'andamento' && r.especial) return statusValendo(r, cartela, quem, semDono, brinde, resposta, problema);

    if (esp.pacote) {
      var esperado = pacoteEsperado();
      if (!esperado) return problema('Não há "' + esp.pacote + '" na lista. Escolha outro.');
      if (esperado.rodada !== null && !vezDoPacote(r)) return problema('O ' + esp.pacote + ' já saiu na rodada ' + esperado.rodada + '. Escolha outro.');
      if (r && r.status === 'andamento' && vezDoPacote(r)) return problema('Não deu para usar na rodada ' + r.numero + ', que já está andando.');
      return resposta('armada', (vezDoPacote(r) ? 'É agora: saiu o ' + esp.pacote + '.' : 'Ligada. Vale na rodada em que sair o ' + esp.pacote + '.') + ' ' + Quem + '.' + semDono, !papel || seguro);
    }

    if (r && r.status === 'andamento' && esp.rodada === r.numero) {
      return problema('Não deu para usar na rodada ' + r.numero + ', que já está andando. Escolha outra rodada.');
    }
    var proxima = numeroDoSorteio();
    var alvo = rodadaAlvo();
    if (alvo < proxima) return problema('A rodada ' + alvo + ' já passou. Escolha a rodada ' + proxima + ' ou outra mais adiante.');

    var naVez = r && r.status === 'brinde' && r.numero === alvo;
    if (esp.brindeId) {
      if (!brinde) return problema('O brinde escolhido não está mais na lista. Escolha outro.');
      if (brinde.rodada !== null && !(naVez && r.brindeId === brinde.id)) {
        return problema('O brinde escolhido (' + brinde.nome + ') já saiu na rodada ' + brinde.rodada + '. Escolha outro.');
      }
      if (naVez && r.brindeId && r.brindeId !== brinde.id) {
        return problema('O brinde desta rodada já foi sorteado e não é o escolhido (' + brinde.nome + '). Use o botão de sortear outro brinde.');
      }
    }

    var espera = alvo - proxima;
    var texto = 'Armada para a rodada ' + alvo +
      (naVez ? ', que é a de agora.' : espera === 0 ? ', a próxima.' : ', daqui a ' + plural(espera, 'rodada', 'rodadas') + '.');
    texto += ' ' + Quem + '.';
    if (brinde) texto += ' Brinde: ' + brinde.nome + '.';
    texto += semDono;

    var jaTem = r && r.status === 'brinde' && r.brindeId ? 1 : 0;   // a rodada aberta já pegou o dela
    var precisa = Math.max(0, espera + 1 - jaTem);
    var livres = pendentes().length;
    if (precisa > livres) {
      texto += ' Atenção: há ' + plural(livres, 'brinde', 'brindes') + ' para ' + plural(precisa, 'rodada', 'rodadas') + ' até lá.';
    }
    return resposta('armada', texto, !papel || seguro);
  }

  function statusValendo(r, cartela, quem, semDono, brinde, resposta, problema) {
    var vez = vezDaEscolhida(cartela, r.ordem, r.padrao);
    var primeira = null;
    outrasCartelas(cartela).forEach(function (x) {
      var p = motor().conferir(x.cartela, r.ordem, r.padrao).pedraVitoria;
      if (p && (!primeira || p < primeira.pedra)) primeira = { pedra: p, nome: x.participante.nome, rotulo: x.cartela.rotulo };
    });
    var garantida = !!vez && (!primeira || primeira.pedra > vez);
    var outra = primeira ? 'cartela ' + primeira.rotulo + ', de ' + primeira.nome : '';
    var extra = semDono;
    if (brinde && r.brindeId !== brinde.id) extra += ' O brinde desta rodada não é o escolhido (' + brinde.nome + ').';

    if (vez && r.pos >= vez) {
      var texto = 'Pronta! A ' + quem + ' completou na pedra ' + vez + '.';
      if (primeira && primeira.pedra <= r.pos) {
        texto += ' A ' + outra + ' também já completou, na pedra ' + primeira.pedra + '.';
      } else if (primeira) {
        texto += ' A próxima só completa na pedra ' + primeira.pedra + ' (faltam ' + (primeira.pedra - r.pos) + ').';
      }
      return resposta('pronta', texto + extra, garantida);
    }
    if (primeira && primeira.pedra <= r.pos) {
      return problema('Outra cartela já completou: a ' + outra + ', na pedra ' + primeira.pedra + '. A ' + quem + ' completa na pedra ' + vez + '.' + extra);
    }
    if (!garantida) {
      return problema('Não dá para garantir: a ' + outra + ' completa na pedra ' + (primeira && primeira.pedra) + ' e a ' + quem + ' na pedra ' + vez + '.' + extra);
    }
    var faltam = vez - r.pos;
    return resposta('valendo', 'Valendo agora. A ' + quem + ', completa na pedra ' + vez + ' (' +
      (faltam === 1 ? 'é a próxima' : 'faltam ' + faltam) + ').' + extra, true);
  }

  function simularEspecial() {
    garantir();
    var esp = estado.especial;
    var vencedora = resolverRef(esp.cartela);
    if (!vencedora) return { vezes: 0, vitorias: 0, menor: null, maior: null, erro: 'Falta escolher uma cartela válida.' };
    var r = rodadaAtual();
    var pedido = {
      vencedora: vencedora,
      outras: outrasCartelas(vencedora).map(function (x) { return x.cartela; }),
      padrao: r ? r.padrao : estado.config.padrao
    };
    if (esp.min !== null) pedido.min = esp.min;
    if (esp.max !== null) pedido.max = esp.max;
    return estado.config.papel ? simularPapel(pedido) : motor().simularEspecial(pedido);
  }

  /* as cartelas de papel dos outros não estão aqui: testa contra cartelas sorteadas, uma mesa diferente por vez */
  function simularPapel(pedido) {
    var mesa = Math.max(20, estado.participantes.length) * estado.config.porPessoa;
    var s = { vezes: 300, vitorias: 0, menor: null, maior: null };
    for (var i = 0; i < s.vezes; i++) {
      var res = ordemDoEspecial(pedido);
      var vez = vezDaEscolhida(pedido.vencedora, res.ordem, pedido.padrao);
      var antes = false;
      for (var k = 1; k < mesa && !antes; k++) {
        var c = resolverRef({ tipo: 'n', numero: 1 + aleatorio(MAX_CARTELA) });
        antes = motor().conferir(c, res.ordem.slice(0, vez), pedido.padrao).ganhou;
      }
      if (!antes) s.vitorias++;
      if (s.menor === null || vez < s.menor) s.menor = vez;
      if (s.maior === null || vez > s.maior) s.maior = vez;
    }
    return s;
  }

  /* quantas rodadas as folhas de papel aguentam */
  function rodadasPossiveis() {
    garantir();
    var c = estado.config, porRodada = estado.participantes.length * c.porPessoa;
    return porRodada ? Math.floor(c.folhas / porRodada) : null;
  }

  /* ---------- links ---------- */

  function codificar(texto) {
    // também os sinais que aplicativos de conversa costumam cortar do fim do link
    return encodeURIComponent(texto).replace(/[!'()*.~_-]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }
  function decodificar(texto) {
    try { return decodeURIComponent(texto.replace(/\+/g, ' ')); } catch (erro) { return texto; }
  }

  function linkDaCartela(refs, nome, base) {
    var validas = (Array.isArray(refs) ? refs : [refs]).map(function (r) { return lerRef(r).ref; }).filter(Boolean);
    var partes = [];
    var numeros = validas.filter(function (r) { return r.tipo === 'n'; }).map(function (r) { return r.numero; });
    if (numeros.length) partes.push('c=' + numeros.join(','));
    if (limpar(nome)) partes.push('n=' + codificar(limpar(nome)));
    validas.filter(function (r) { return r.tipo === 'x'; }).forEach(function (r) {
      partes.push('x=' + r.numeros.join('.'));
      partes.push('r=' + codificar(r.rotulo));
    });
    var pagina = 'cartela.html';
    base = base || (raiz.location && raiz.location.href);
    if (base) { try { pagina = new URL('cartela.html', String(base).split('#')[0].split('?')[0]).href; } catch (erro) { /* fica relativo */ } }
    return pagina + '#' + partes.join('&');
  }

  function lerLink(hash) {
    var resposta = { refs: [], nome: '' };
    var texto = String(hash === null || hash === undefined ? '' : hash);
    if (texto.indexOf('#') >= 0) texto = texto.slice(texto.indexOf('#') + 1);
    var vistas = {};
    function incluir(ref) {
      if (!ref || vistas[chaveRef(ref)]) return null;
      vistas[chaveRef(ref)] = true;
      resposta.refs.push(ref);
      return ref;
    }
    var papel = null, qtdPapel = 0;
    texto.replace(/&amp;/g, '&').split('&').forEach(function (parte) {
      var i = parte.indexOf('=');
      if (i < 0) return;
      var chave = parte.slice(0, i).trim().toLowerCase();
      var valor = decodificar(parte.slice(i + 1));
      if (chave === 'c') valor.split(/[^\d]+/).forEach(function (n) { if (n) incluir(lerRef(n).ref); });
      else if (chave === 'n') resposta.nome = limpar(valor).slice(0, 40);
      else if (chave === 'x') {
        qtdPapel++;
        papel = incluir(lerRef({ tipo: 'x', numeros: valor.split(/[^\d]+/).filter(Boolean).map(Number), rotulo: 'Papel ' + qtdPapel }).ref);
      } else if (chave === 'r' && papel) { papel.rotulo = limpar(valor) || papel.rotulo; papel = null; }
    });
    return resposta;
  }

  /* ---------- cópia e limpeza ---------- */

  function exportar() { return JSON.stringify(garantir(), null, 2); }

  function importar(json) {
    garantir();
    var novo = null;
    try { novo = normalizar(typeof json === 'string' ? JSON.parse(json) : copiar(json)); } catch (erro) { novo = null; }
    if (!novo) return falha('Esse arquivo não é uma cópia do bingo ou está estragado.');
    substituir(novo);
    ultimoSorteio = 0;
    mudou();
    return { ok: true, erro: null };
  }

  /* apaga as rodadas e devolve os brindes; quem joga, as cartelas e os ajustes ficam */
  function zerarRodadas() {
    garantir();
    estado.rodadas = [];
    if (estado.config.numerados) estado.brindes = estado.brindes.filter(ehPacote);
    estado.brindes.forEach(function (b) { b.rodada = null; b.ganhador = null; });
    if (estado.especial.concluida) { estado.especial.ativa = true; estado.especial.concluida = false; } // depois de um ensaio
    ultimoSorteio = 0;
    mudou();
    return estado;
  }

  function zerarTudo() {
    garantir();
    substituir(estadoNovo());
    aplicarAjustes();
    ultimoSorteio = 0;
    mudou();
    return estado;
  }

  var api = {
    travaMs: raiz.document ? 400 : 0,
    iniciar: iniciar, assinar: assinar, setTitulo: setTitulo, setConfig: setConfig,
    adicionarParticipantes: adicionarParticipantes, removerParticipante: removerParticipante,
    renomearParticipante: renomearParticipante, darCartela: darCartela, tirarCartela: tirarCartela, trocarCartela: trocarCartela,
    definirNomes: definirNomes, reabrirRodada: reabrirRodada, definirPacotes: definirPacotes, adicionarBrindes: adicionarBrindes, removerBrinde: removerBrinde, brindesRestantes: brindesRestantes, mensagemBrinde: mensagemBrinde,
    novaRodada: novaRodada, sortearBrinde: sortearBrinde, trocarBrinde: trocarBrinde, comecarPedras: comecarPedras,
    sortearPedra: sortearPedra, desfazerPedra: desfazerPedra, sorteadas: sorteadas, rodadaAtual: rodadaAtual,
    resolverRef: resolverRef, buscarCartela: buscarCartela, situacao: situacao, porUma: porUma,
    encerrarRodada: encerrarRodada, cancelarRodada: cancelarRodada,
    configurarEspecial: configurarEspecial, statusEspecial: statusEspecial, simularEspecial: simularEspecial, rodadasPossiveis: rodadasPossiveis,
    linkDaCartela: linkDaCartela, lerLink: lerLink, exportar: exportar, importar: importar,
    zerarRodadas: zerarRodadas, zerarTudo: zerarTudo,
    /* o aparelho está guardando? foi preciso usar a cópia de segurança? */
    saude: function () { return { salvando: salvando, recuperado: recuperado }; }
  };
  Object.defineProperty(api, 'estado', { enumerable: true, get: function () { return estado; } });

  raiz.BingoDados = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
