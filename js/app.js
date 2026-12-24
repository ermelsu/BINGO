/* Tela do locutor: preparar, jogar, conferir e ganhadores. */
(function () {
  'use strict';

  const D = window.BingoDados;
  const M = window.BingoMotor;
  const F = window.BingoFrases || {};
  const V = window.BingoVoz || {};
  const $ = id => document.getElementById(id);
  const LETRAS = ['B', 'I', 'N', 'G', 'O'];
  const letraDe = n => LETRAS[Math.floor((n - 1) / 15)];
  const poucoMovimento = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  /* ---------- ajudantes ---------- */
  function el(tag, props, filhos) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'classe') e.className = v;
      else if (k === 'texto') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v);
    }
    (filhos || []).forEach(f => f != null && e.append(f));
    return e;
  }
  const trocar = (pai, filhos) => pai.replaceChildren(...filhos.filter(Boolean));
  function voz(metodo, ...args) {
    try { return V[metodo] ? V[metodo](...args) : undefined; } catch (e) { return undefined; }
  }

  let guardado = null;
  const E = () => (typeof D.estado === 'function' ? D.estado() : D.estado) || guardado;
  const aberta = () => {
    const r = D.rodadaAtual();
    return r && r.status !== 'encerrada' ? r : null;
  };
  const emAndamento = () => { const r = aberta(); return !!r && r.status === 'andamento'; };
  const encerradas = () => E().rodadas.filter(r => r.status === 'encerrada');
  const brindeDe = r => (r && E().brindes.find(b => b.id === r.brindeId)) || null;
  const nomeBrinde = r => { const b = brindeDe(r); return b ? b.nome : ''; };
  const proximoNumero = () => { const r = aberta(); return r ? r.numero : E().rodadas.reduce((m, x) => Math.max(m, x.numero), 0) + 1; };
  const nomePadrao = p => (M.PADROES[p] || M.PADROES.cheia).nome;
  const rotuloDe = ref => { try { return D.resolverRef(ref).rotulo; } catch (e) { return '?'; } };
  const numerados = () => !!E().config.numerados;
  const numeroDoPacote = nome => { const m = /^Pacote (\d+)$/.exec(nome || ''); return m ? m[1] : ''; };
  const falado = nome => (numeroDoPacote(nome) ? 'o pacote ' + numeroDoPacote(nome) : nome);
  const soPapel = () => !!E().config.papel;
  const ehPapel = ref => !!ref && ref.tipo === 'x';
  const nomeCartela = ref => {
    const r = rotuloDe(ref);
    return ehPapel(ref) ? (/^papel/i.test(r) ? r : 'Papel ' + r) : 'Cartela ' + r;
  };

  let relogioRecado = 0;
  function recado(texto, tipo) {
    const r = $('recado');
    const topo = [...document.querySelectorAll('dialog[open]')].pop();
    (topo || document.body).append(r);
    r.textContent = texto;
    r.className = 'recado' + (tipo === 'erro' ? ' recado--erro' : '');
    r.style.pointerEvents = 'none';
    r.hidden = false;
    clearTimeout(relogioRecado);
    relogioRecado = setTimeout(() => { r.hidden = true; document.body.append(r); }, 3800);
  }
  function aviso(id, texto, tipo) {
    const a = $(id);
    a.textContent = texto || '';
    a.hidden = !texto;
    a.classList.toggle('aviso--ok', tipo === 'ok');
    a.classList.toggle('aviso--erro', tipo === 'erro');
  }

  /* ---------- janelas ---------- */
  const temJanela = () => !!document.querySelector('dialog[open]');
  function abrirJanela(id) {
    const j = $(id);
    if (!j.open) j.showModal();
    j.scrollTop = 0;
  }
  function fecharJanela(id) { const j = $(id); if (j.open) j.close(); }
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-fechar]');
    if (b) b.closest('dialog').close();
  });
  document.querySelectorAll('dialog').forEach(j => j.addEventListener('close', () => {
    if (j.contains($('recado'))) document.body.append($('recado'));
  }));

  function confirmar(texto, sim, perigo) {
    return new Promise(ok => {
      const j = $('janela-confirmar');
      let resposta = false;
      $('confirmar-texto').textContent = texto;
      $('confirmar-sim').textContent = sim;
      $('confirmar-sim').className = 'btn ' + (perigo ? 'btn--perigo' : 'btn--principal');
      $('confirmar-sim').onclick = () => { resposta = true; j.close(); };
      j.addEventListener('close', () => ok(resposta), { once: true });
      abrirJanela('janela-confirmar');
      $('confirmar-nao').focus();
    });
  }

  /* ---------- telas ---------- */
  function ir(tela) {
    document.body.dataset.tela = tela;
    ['preparar', 'mesa', 'ganhadores'].forEach(t => { $('tela-' + t).hidden = t !== tela; });
    document.querySelectorAll('.aba').forEach(a => {
      if (a.dataset.ir === tela) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (tela !== 'mesa') pararAuto();
    $('recado').hidden = true;
    window.scrollTo(0, 0);
    pintar();
    telaAcesa();
  }

  /* ---------- pedras e cartelas ---------- */
  function pedra(n, tamanho) {
    const l = letraDe(n);
    return el('span', { classe: 'pedra pedra--' + l.toLowerCase() + (tamanho ? ' pedra--' + tamanho : '') }, [
      el('span', { classe: 'pedra__letra', texto: l }), el('span', { classe: 'pedra__num', texto: String(n) })
    ]);
  }
  function cartelaVisual(cartela, dono, sorteadas, resultado) {
    const saiu = new Set(sorteadas);
    const vitoria = new Set(resultado.ganhou ? resultado.celulas.map(c => c.join()) : []);
    const falta = new Set(resultado.ganhou ? [] : resultado.faltando);
    const casas = cartela.grade.flatMap((linha, l) => linha.map((n, c) => {
      const livre = n === 0;
      const marcada = livre || saiu.has(n);
      const classe = 'casa' + (livre ? ' livre' : '') + (marcada ? ' marcada' : '') +
        (vitoria.has(l + ',' + c) ? ' vitoria' : '') + (falta.has(n) && !livre ? ' falta' : '');
      return el('div', { classe }, [
        el('span', { classe: 'casa__num', texto: livre ? 'LIVRE' : String(n) }),
        el('i', { classe: 'feijao', 'aria-hidden': 'true' })
      ]);
    }));
    return el('div', { classe: 'cartela' }, [
      el('div', { classe: 'cartela__cabeca' }, [dono && el('span', { classe: 'cartela__nome', texto: dono }), el('span', { classe: 'cartela__rotulo', texto: cartela.rotulo })]),
      el('div', { classe: 'cartela__letras', 'aria-hidden': 'true' }, LETRAS.map(l => el('span', { classe: 'letra--' + l.toLowerCase(), texto: l }))),
      el('div', { classe: 'cartela__grade' }, casas)
    ]);
  }

  /* ---------- pintar: preparar ---------- */
  function item(nome, extra, acoes, classe) {
    return el('li', { classe: 'item' + (classe ? ' ' + classe : '') }, [
      el('span', { classe: 'item__nome', texto: nome }),
      extra ? el('span', { classe: 'item__extra', texto: extra }) : null,
      acoes && acoes.length ? el('div', { classe: 'item__acoes' }, acoes) : null
    ]);
  }
  const botao = (texto, aoClicar, rotulo, classe) =>
    el('button', { type: 'button', classe: 'btn ' + (classe || 'btn--leve'), texto, 'aria-label': rotulo || null, onclick: aoClicar });

  function pintarPreparar() {
    const e = E();
    $('total-gente').textContent = e.participantes.length;
    $('total-brindes').textContent = e.brindes.filter(b => b.rodada == null).length;
    $('aviso-guardar').hidden = !D.saude || D.saude().salvando;
    $('vazio-gente').hidden = e.participantes.length > 0;
    $('vazio-brindes').hidden = e.brindes.length > 0;

    const papel = soPapel();
    $('acoes-gente').hidden = $('campo-poruma').hidden = papel;
    $('conta-folhas').hidden = !papel;
    if (papel) $('vazio-gente').textContent = 'Escreva os nomes de quem vai jogar, para marcar quem ganhou.';
    trocar($('nomes'), e.participantes.map(p => el('option', { value: p.nome })));

    trocar($('lista-gente'), e.participantes.map(p => {
      if (papel) return item(p.nome, '', [botao('Remover', () => removerPessoa(p.id), 'Remover ' + p.nome)]);
      const extra = p.cartelas.length
        ? (p.cartelas.length === 1 ? nomeCartela(p.cartelas[0]) : p.cartelas.map(nomeCartela).join(', '))
        : 'Sem cartela';
      return item(p.nome, extra, [
        p.cartelas.length ? botao('Link', () => abrirLink(p.id), 'Link e QR code de ' + p.nome) : null,
        botao('Outra cartela', () => darOutra(p.id), 'Dar outra cartela para ' + p.nome),
        botao('Trocar', () => abrirTrocar(p.id), 'Trocar cartela de ' + p.nome),
        botao('Remover', () => removerPessoa(p.id), 'Remover ' + p.nome)
      ].filter(Boolean));
    }));

    const num = numerados();
    $('so-pacotes').hidden = !num;
    $('form-brindes').hidden = $('lista-brindes').hidden = num;
    if (num) {
      $('vazio-brindes').hidden = true;
      const campo = $('cfg-pacotes'), pacotes = e.brindes.filter(b => numeroDoPacote(b.nome));
      if (document.activeElement !== campo) campo.value = pacotes.length;
      trocar($('lista-pacotes'), pacotes.map(b => {
        const r = aberta(), saiu = (b.rodada != null || (r && r.brindeId === b.id)) && !(girando && r && r.brindeId === b.id);
        return el('li', { classe: 'pacote' + (saiu ? ' pacote--fora' : ''), texto: numeroDoPacote(b.nome), 'aria-label': 'Pacote ' + numeroDoPacote(b.nome) + (saiu ? ', já saiu' : '') });
      }));
    }
    trocar($('lista-brindes'), e.brindes.map(b => {
      const r = aberta();
      const daAgora = r && r.brindeId === b.id;
      const saiu = b.rodada != null || daAgora || b.ganhador;
      const extra = b.ganhador ? 'Saiu para ' + b.ganhador : daAgora ? (girando ? '' : 'Valendo agora') : saiu ? 'Já saiu' : '';
      return item(b.nome, extra, saiu && !girando ? [] : [botao('Remover', () => mostrarErro(D.removerBrinde(b.id)), 'Remover ' + b.nome)], saiu && !(daAgora && girando) ? 'item--fora' : '');
    }));

    const c = e.config;
    const por = (id, prop, v) => { const x = $(id); if (document.activeElement !== x) x[prop] = v; };
    por('cfg-titulo', 'value', e.titulo);
    por('cfg-padrao', 'value', c.padrao);
    por('cfg-intervalo', 'value', c.intervalo);
    por('cfg-folhas', 'value', c.folhas);
    por('cfg-porpessoa', 'value', c.porPessoa);
    if (papel) contarRodadas();
    por('cfg-voz', 'value', c.voz === false ? 'nao' : (c.vozNome || ''));
    $('cfg-som').checked = c.som !== false;
    $('cfg-frases').checked = !!c.frases;
    $('cfg-poruma').checked = !!c.mostrarPorUma;
    $('btn-ir-jogar').textContent = aberta() ? 'Voltar para a rodada' : e.rodadas.length ? 'Continuar o bingo' : 'Começar o bingo';
  }

  const c1 = () => E().config.porPessoa === 1;
  function contarRodadas() {
    const e = E(), n = D.rodadasPossiveis(), gente = e.participantes.length, brindes = e.brindes.length;
    if (n == null) return aviso('conta-rodadas', 'Coloque os nomes para saber quantas rodadas as folhas dão.');
    const conta = 'Com ' + plural(gente, 'pessoa', 'pessoas') + ', as folhas dão para ' + plural(n, 'rodada', 'rodadas') + '.';
    const falta = brindes - n;
    const lista = brindes > n && n && c1() ? ' Para sortear os ' + brindes + ' brindes, joguem ' + plural(falta, 'rodada', 'rodadas') + ' com folhas já usadas, marcando com feijão ou outra cor.'
      : brindes > n ? ' Há ' + brindes + ' brindes: ' + (brindes - n === 1 ? 'fica 1 sem rodada.' : 'ficam ' + (brindes - n) + ' sem rodada.')
      : brindes < n ? ' Há ' + plural(brindes, 'brinde', 'brindes') + ' na lista.' : ' É a conta certa para os brindes.';
    aviso('conta-rodadas', conta + lista, brindes <= n ? 'ok' : c1() && n ? '' : 'erro');
  }

  /* ---------- pintar: mesa ---------- */
  const casasPainel = {};
  function montarPainel() {
    trocar($('painel'), LETRAS.map((l, i) => el('div', { classe: 'painel__linha', 'data-letra': l }, [
      el('span', { classe: 'painel__letra', texto: l }),
      ...Array.from({ length: 15 }, (_, k) => {
        const n = i * 15 + k + 1;
        return (casasPainel[n] = el('span', { classe: 'painel__num', texto: String(n) }));
      })
    ])));
  }

  let pedraNoPalco = '';
  let girando = false;

  function listaDeGanhadores() {
    return encerradas().flatMap(r => (r.ganhadores.length ? r.ganhadores : [{ nome: 'Sem ganhador' }]).map(g =>
      item(g.nome, [nomeBrinde(r), (nomeBrinde(r) ? 'rodada ' : 'Rodada ') + r.numero].filter(Boolean).join(', '))));
  }

  function pintarMesa() {
    const e = E();
    const r = aberta();
    const joga = emAndamento();
    const saiu = joga ? D.sorteadas() : [];
    const ultima = saiu[saiu.length - 1] || 0;
    const restam = D.brindesRestantes().length;
    const feitas = encerradas();
    const fim = !r && feitas.length > 0 && e.brindes.every(b => b.rodada != null);

    document.body.dataset.mesa = joga ? 'andamento' : 'espera';
    $('espera').hidden = joga;
    const total = feitas.length + (r ? 1 : 0) + restam;
    $('rodada-nome').textContent = fim ? 'Fim do bingo' : 'Rodada ' + proximoNumero() + (soPapel() && total >= proximoNumero() ? ' de ' + total : '');
    const mostraBrinde = !!r && !!brindeDe(r) && !girando;
    $('linha-brinde').hidden = !mostraBrinde;
    $('rodada-brinde').textContent = mostraBrinde ? nomeBrinde(r) : '';
    $('rodada-padrao').textContent = fim ? '' : nomePadrao(r ? r.padrao : e.config.padrao);

    /* entre rodadas */
    const btn = $('btn-nova-rodada');
    $('btn-desistir-brinde').hidden = !r || joga || girando;
    $('btn-sem-brinde').hidden = !!r || fim || restam > 0;
    $('espera-lista').hidden = !fim;
    trocar($('espera-lista'), fim ? listaDeGanhadores() : []);
    if (r && !joga) {
      $('espera-texto').textContent = girando ? 'Sorteando o brinde…' : brindeDe(r) ? 'O brinde já saiu!' : 'Falta sortear o brinde';
      btn.textContent = brindeDe(r) ? 'Continuar a rodada' : 'Sortear o brinde da rodada';
    } else if (fim) {
      $('espera-texto').textContent = 'Todo brinde já tem dono! Feliz Natal!';
      btn.textContent = 'Colocar mais brindes';
    } else if (!restam) {
      $('espera-texto').textContent = e.brindes.length ? 'Faltam brindes' : 'Cadê os brindes?';
      btn.textContent = 'Colocar os brindes';
    } else {
      $('espera-texto').textContent = restam === 1 ? '1 brinde esperando dono' : restam + ' brindes esperando dono';
      btn.textContent = 'Sortear o brinde da rodada';
    }

    /* pedras */
    const chave = joga ? r.numero + ':' + saiu.length + ':' + ultima : '';
    if (chave !== pedraNoPalco) {
      pedraNoPalco = chave;
      trocar($('palco'), ultima ? [pedra(ultima, 'gigante')] : []);
    }
    const frase = ultima && e.config.frases && F.fraseDe ? F.fraseDe(ultima) : '';
    $('frase').textContent = joga && !ultima ? 'Cartela na mão, feijão na mesa!' : frase || '';
    trocar($('ultimas'), saiu.slice(0, -1).slice(-5).reverse().map(n => pedra(n, 'mini')));
    const conj = new Set(saiu);
    for (let n = 1; n <= 75; n++) {
      casasPainel[n].classList.toggle('saiu', conj.has(n));
      casasPainel[n].classList.toggle('ultima', n === ultima);
    }
    $('contagem').textContent = saiu.length + ' de 75';
    const pu = joga && e.config.mostrarPorUma ? D.porUma() : 0;
    $('por-uma').hidden = !pu;
    $('por-uma').textContent = pu ? (pu === 1 ? 'Tem 1 por uma!' : 'Tem ' + pu + ' por uma!') : '';

    $('btn-pedra').disabled = saiu.length >= 75;
    $('btn-pedra').textContent = saiu.length >= 75 ? 'Acabaram as pedras' : saiu.length ? 'Próxima pedra' : 'Primeira pedra';
    $('btn-repetir').disabled = $('btn-desfazer').disabled = !saiu.length;
    $('btn-auto').disabled = saiu.length >= 75;
  }

  function pintarGanhadores() {
    const l = listaDeGanhadores();
    trocar($('lista-ganhadores'), l);
    $('vazio-ganhadores').hidden = l.length > 0;
  }

  function pintarTopo() {
    const e = E();
    $('titulo').textContent = e.titulo || 'Bingo da Família';
    document.title = e.titulo || 'Bingo da Família';
    const ligada = e.config.voz !== false;
    $('btn-voz').setAttribute('aria-pressed', String(ligada));
    $('btn-voz').setAttribute('aria-label', ligada ? 'Voz ligada' : 'Voz desligada');
    const st = D.statusEspecial();
    const p = $('pontinho').classList;
    p.toggle('armado', st.estado === 'armada');
    p.toggle('valendo', st.estado === 'valendo' || (st.estado === 'problema' && emAndamento() && aberta().especial));
    p.toggle('pronta', st.estado === 'pronta');
  }

  function pintar() {
    pintarTopo();
    pintarPreparar();
    pintarMesa();
    pintarGanhadores();
  }

  /* ---------- preparar: ações ---------- */
  $('form-gente').addEventListener('submit', ev => {
    ev.preventDefault();
    const campo = $('campo-gente');
    if (!campo.value.trim()) { campo.focus(); return; }
    const novos = D.adicionarParticipantes(campo.value) || [];
    campo.value = '';
    campo.focus();
    if (novos.length) recado(novos.length === 1 ? novos[0].nome + ' entrou no bingo.' : novos.length + ' pessoas entraram no bingo.');
  });
  $('form-brindes').addEventListener('submit', ev => {
    ev.preventDefault();
    const campo = $('campo-brindes');
    if (!campo.value.trim()) { campo.focus(); return; }
    D.adicionarBrindes(campo.value);
    campo.value = '';
    campo.focus();
  });
  ['campo-gente', 'campo-brindes'].forEach(id => $(id).addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); ev.target.form.requestSubmit(); }
  }));

  function mostrarErro(r, onde) {
    if (r && r.ok === false) {
      const t = r.erro || 'Não deu certo. Tente de novo.';
      if (onde) aviso(onde, t, 'erro'); else recado(t, 'erro');
      return true;
    }
    return false;
  }
  const pessoa = id => E().participantes.find(p => p.id === id);
  function darOutra(id) {
    const r = D.darCartela(id);
    if (mostrarErro(r)) return;
    const p = pessoa(id);
    recado(p.nome + ' agora tem ' + plural(p.cartelas.length, 'cartela', 'cartelas') + '. Mande o link de novo.');
  }
  async function removerPessoa(id) {
    const p = pessoa(id);
    if (p && await confirmar('Tirar ' + p.nome + ' do bingo?', 'Tirar ' + p.nome, true)) D.removerParticipante(id);
  }

  /* trocar cartela */
  let trocando = { id: null, idx: 0 };
  function abrirTrocar(id) {
    trocando = { id, idx: 0 };
    aviso('trocar-aviso', '');
    $('trocar-numero').value = '';
    $('trocar-nome').value = pessoa(id).nome;
    pintarTrocar();
    abrirJanela('janela-trocar');
    $('trocar-numero').focus();
  }
  function pintarTrocar() {
    const p = pessoa(trocando.id);
    if (!p) return fecharJanela('janela-trocar');
    if (trocando.idx >= p.cartelas.length) trocando.idx = 0;
    $('trocar-titulo').textContent = p.cartelas.length > 1 ? 'Cartelas de ' + p.nome : 'Cartela de ' + p.nome;
    trocar($('trocar-lista'), p.cartelas.map((ref, i) => {
      const li = item(nomeCartela(ref), p.cartelas.length > 1 && i === trocando.idx ? 'Vai ser trocada' : '', p.cartelas.length > 1 ? [
        i === trocando.idx ? null : botao('Trocar esta', () => { trocando.idx = i; pintarTrocar(); }, 'Trocar ' + nomeCartela(ref)),
        botao('Tirar', () => { if (!mostrarErro(D.tirarCartela(p.id, i), 'trocar-aviso')) pintarTrocar(); }, 'Tirar ' + nomeCartela(ref))
      ].filter(Boolean) : []);
      return li;
    }));
  }
  function usarCartela(id, idx, ref) {
    const p = pessoa(id);
    return p.cartelas.length ? D.trocarCartela(id, idx, ref) : D.darCartela(id, ref);
  }
  $('trocar-nome').addEventListener('change', ev => {
    const nome = ev.target.value.trim();
    if (nome && pessoa(trocando.id)) { D.renomearParticipante(trocando.id, nome); pintarTrocar(); }
  });
  $('form-trocar').addEventListener('submit', ev => {
    ev.preventDefault();
    const n = Number($('trocar-numero').value);
    if (!Number.isInteger(n) || n < 1 || n > 999) { aviso('trocar-aviso', 'Escreva um número de 1 a 999.', 'erro'); $('trocar-numero').focus(); return; }
    if (mostrarErro(usarCartela(trocando.id, trocando.idx, { tipo: 'n', numero: n }), 'trocar-aviso')) return;
    fecharJanela('janela-trocar');
    recado(pessoa(trocando.id).nome + ' ficou com a cartela ' + rotuloDe({ tipo: 'n', numero: n }) + '.');
  });
  $('trocar-papel').addEventListener('click', () => {
    const { id, idx } = trocando;
    abrirPapel(null, ref => {
      const r = usarCartela(id, idx, ref);
      if (r && r.ok === false) return r;
      fecharJanela('janela-trocar');
      recado(pessoa(id).nome + ' ficou com a cartela de papel.');
      return r;
    });
  });

  /* cartela de papel */
  let aoSalvarPapel = null;
  const camposPapel = [];
  function montarPapel() {
    const cab = LETRAS.map(l => el('span', { classe: 'letra--' + l.toLowerCase(), 'aria-hidden': 'true', texto: l }));
    const casas = [];
    for (let l = 0; l < 5; l++) for (let c = 0; c < 5; c++) {
      if (l === 2 && c === 2) { casas.push(el('span', { classe: 'livre', texto: 'Livre' })); continue; }
      const i = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '2', 'aria-label': 'Linha ' + (l + 1) + ', coluna ' + LETRAS[c] });
      i.dataset.coluna = c;
      const k = camposPapel.length;
      const pular = d => { const alvo = camposPapel[k + d]; if (alvo) { alvo.focus(); alvo.select(); } else if (d > 0) $('papel-salvar').focus(); };
      i.addEventListener('input', () => {
        i.value = i.value.replace(/\D/g, '').slice(0, 2);
        i.removeAttribute('aria-invalid');
        const v = i.value;
        if (v.length === 2 || (v.length === 1 && Number(v) * 10 > c * 15 + 15)) pular(1);
      });
      i.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); pular(1); }
        else if (ev.key === 'Backspace' && !i.value && k) { ev.preventDefault(); pular(-1); }
      });
      i.addEventListener('paste', ev => {
        const ns = (ev.clipboardData.getData('text').match(/\d{1,2}/g) || []);
        if (ns.length < 2) return;
        ev.preventDefault();
        ns.forEach((n, j) => { if (camposPapel[k + j]) camposPapel[k + j].value = n; });
        (camposPapel[Math.min(k + ns.length, 23)]).focus();
      });
      camposPapel.push(i);
      casas.push(i);
    }
    trocar($('grade-papel'), [...cab, ...casas]);
  }
  function proximoPapel() {
    let maior = 0;
    const ver = ref => { const m = ehPapel(ref) && /(\d+)\s*$/.exec(ref.rotulo || ''); if (m) maior = Math.max(maior, Number(m[1])); };
    E().participantes.forEach(p => p.cartelas.forEach(ver));
    ver(E().especial.cartela);
    return 'Papel ' + (maior + 1);
  }
  const SEM_DONO = 'ninguem';
  function abrirPapel(donos, aoSalvar, numeros) {
    aoSalvarPapel = aoSalvar;
    camposPapel.forEach((i, k) => { i.value = numeros ? numeros[k] : ''; i.removeAttribute('aria-invalid'); });
    aviso('papel-aviso', '');
    $('papel-campo-dono').hidden = !donos;
    trocar($('papel-dono'), donos ? [
      donos.length ? el('option', { value: '', texto: 'Escolha a pessoa' }) : null,
      ...donos.map(p => el('option', { value: String(p.id), texto: p.nome })),
      el('option', { value: SEM_DONO, texto: 'Ninguém da lista' })
    ] : []);
    abrirJanela('janela-papel');
    camposPapel[0].focus();
  }
  $('papel-salvar').addEventListener('click', () => {
    const ns = camposPapel.map(i => (i.value === '' ? NaN : Number(i.value)));
    const vazios = camposPapel.filter(i => i.value === '');
    const vezes = {};
    ns.forEach(n => { if (n) vezes[n] = (vezes[n] || 0) + 1; });
    camposPapel.forEach((i, k) => {
      const c = Number(i.dataset.coluna), n = ns[k];
      if (!(n > c * 15 && n <= c * 15 + 15) || vezes[n] > 1) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
    });
    if (vazios.length) {
      aviso('papel-aviso', vazios.length === 1 ? 'Falta 1 número.' : 'Faltam ' + vazios.length + ' números.', 'erro');
      vazios[0].focus();
      return;
    }
    const v = M.validarNumeros(ns);
    if (!v.ok) {
      aviso('papel-aviso', v.erros.join(' '), 'erro');
      const ruim = camposPapel.find(i => i.getAttribute('aria-invalid'));
      if (ruim) { ruim.focus(); ruim.select(); }
      return;
    }
    const dono = $('papel-dono').value;
    if (!$('papel-campo-dono').hidden && !dono) {
      aviso('papel-aviso', 'Escolha de quem é a cartela.', 'erro');
      $('papel-dono').focus();
      return;
    }
    const r = aoSalvarPapel({ tipo: 'x', numeros: ns, rotulo: soPapel() ? 'escolhida' : proximoPapel() }, dono === SEM_DONO ? '' : dono);
    if (!mostrarErro(r, 'papel-aviso')) fecharJanela('janela-papel');
  });

  /* link e QR */
  let linkAtual = '';
  function abrirLink(id) {
    const p = pessoa(id);
    linkAtual = D.linkDaCartela(p.cartelas, p.nome);
    $('link-nome').textContent = 'Cartela de ' + p.nome;
    try { $('link-qr').innerHTML = window.BingoQR.svg(linkAtual); } catch (e) { $('link-qr').textContent = 'Não deu para fazer o QR code. Use o link.'; }
    const bingo = E().titulo || 'Bingo da Família';
    const texto = 'Oi, ' + p.nome + '! ' + (p.cartelas.length > 1 ? 'Suas cartelas estão aqui' : 'Sua cartela está aqui') + ' (' + bingo + '):\n' + linkAtual +
      '\nToque nos números que forem saindo para colocar o feijão. Boa sorte!';
    $('link-zap').href = 'https://wa.me/?text=' + encodeURIComponent(texto);
    const local = location.protocol === 'file:' ? 'Este link só vai funcionar nos celulares depois que o site for publicado.'
      : /^(localhost|127\.|\[::1\])/.test(location.hostname) ? 'Este endereço só abre neste computador. Nos celulares, use o site publicado.' : '';
    aviso('link-aviso', local, 'erro');
    abrirJanela('janela-link');
  }
  $('link-copiar').addEventListener('click', async () => {
    let foi = false;
    try { await navigator.clipboard.writeText(linkAtual); foi = true; } catch (e) {
      const t = el('textarea', { readonly: '' });
      t.value = linkAtual;
      t.style.cssText = 'position:fixed;opacity:0;font-size:16px';
      $('janela-link').append(t);
      t.select();
      try { foi = document.execCommand('copy'); } catch (e2) { foi = false; }
      t.remove();
    }
    recado(foi ? 'Link copiado.' : 'Não deu para copiar. Mande pelo WhatsApp.', foi ? '' : 'erro');
  });

  /* configurações */
  function montarConfig() {
    trocar($('cfg-padrao'), Object.keys(M.PADROES).map(k => el('option', { value: k, texto: M.PADROES[k].nome, title: M.PADROES[k].descricao || null })));
    montarVozes();
    if ('speechSynthesis' in window && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', montarVozes);
  }
  function montarVozes() {
    const lista = voz('vozes') || [];
    trocar($('cfg-voz'), [
      el('option', { value: '', texto: 'Voz do aparelho' }),
      ...lista.map(v => { const n = typeof v === 'string' ? v : v.name || v.nome; return el('option', { value: n, texto: n }); }),
      el('option', { value: 'nao', texto: 'Sem voz' })
    ]);
    const c = E().config;
    $('cfg-voz').value = c.voz === false ? 'nao' : (c.vozNome || '');
    if ($('cfg-voz').selectedIndex < 0) $('cfg-voz').value = '';
  }
  $('cfg-titulo').addEventListener('change', ev => D.setTitulo(ev.target.value.trim() || 'Bingo da Família'));
  $('cfg-padrao').addEventListener('change', ev => {
    D.setConfig({ padrao: ev.target.value });
    if (aberta()) recado('Vale a partir da próxima rodada.');
  });
  $('cfg-intervalo').addEventListener('change', ev => {
    const n = Math.min(30, Math.max(3, Math.round(Number(ev.target.value)) || 7));
    ev.target.value = n;
    D.setConfig({ intervalo: n });
  });
  $('cfg-folhas').addEventListener('input', ev => { if (ev.target.value !== '') D.setConfig({ folhas: Math.max(0, Math.round(Number(ev.target.value)) || 0) }); });
  $('cfg-porpessoa').addEventListener('input', ev => { if (Number(ev.target.value) >= 1) D.setConfig({ porPessoa: Math.round(Number(ev.target.value)) }); });
  $('cfg-pacotes').addEventListener('input', ev => { const n = Math.round(Number(ev.target.value)); if (n >= 1) D.definirPacotes(n); });
  $('cfg-voz').addEventListener('change', ev => {
    const v = ev.target.value;
    D.setConfig(v === 'nao' ? { voz: false } : { voz: true, vozNome: v });
    voz('calar');
    if (v !== 'nao') { voz('desbloquear'); voz('chamarPedra', 22); }
  });
  $('cfg-som').addEventListener('change', ev => D.setConfig({ som: ev.target.checked }));
  $('cfg-frases').addEventListener('change', ev => D.setConfig({ frases: ev.target.checked }));
  $('cfg-poruma').addEventListener('change', ev => D.setConfig({ mostrarPorUma: ev.target.checked }));

  /* cópia, restauração e limpeza */
  $('btn-exportar').addEventListener('click', () => {
    const dados = D.exportar();
    const texto = typeof dados === 'string' ? dados : JSON.stringify(dados);
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = el('a', { href: url, download: 'bingo-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    recado('Cópia salva nos downloads.');
  });
  $('btn-importar').addEventListener('click', () => $('arquivo').click());
  $('arquivo').addEventListener('change', async ev => {
    const arq = ev.target.files[0];
    ev.target.value = '';
    if (!arq) return;
    let r;
    try {
      const texto = await arq.text();
      JSON.parse(texto);
      if (!await confirmar('Abrir esta cópia no lugar do que está aqui agora?', 'Abrir a cópia')) return;
      r = D.importar(texto);
    } catch (e) { r = { ok: false }; }
    if (r === false || (r && r.ok === false)) recado((r && r.erro) || 'Este arquivo não é uma cópia do bingo.', 'erro');
    else { pararAuto(); pintar(); recado('Cópia aberta.'); }
  });
  $('btn-zerar-rodadas').addEventListener('click', async () => {
    if (!await confirmar('Recomeçar do zero as rodadas? As pessoas e os brindes continuam. Os ganhadores somem.', 'Recomeçar rodadas', true)) return;
    pararAuto();
    D.zerarRodadas();
    recado('Pronto. O bingo volta para a rodada 1.');
  });
  $('btn-zerar').addEventListener('click', async () => {
    if (!await confirmar('Apagar tudo? Somem as pessoas, os ganhadores e os brindes que você colocou. A lista de brindes volta para a do começo.', 'Apagar tudo', true)) return;
    pararAuto();
    D.zerarTudo();
    recado('Pronto. O bingo voltou para o começo.');
  });

  /* ---------- brinde da rodada ---------- */
  function novaRodada() {
    voz('desbloquear');
    const r = aberta();
    if (r && r.status === 'andamento') return;
    if (r && brindeDe(r)) { mostrarBrinde(r); return; }
    if (!r && !D.brindesRestantes().length) { ir('preparar'); $(numerados() ? 'cfg-pacotes' : 'campo-brindes').focus(); return; }
    const nomes = D.brindesRestantes().map(b => b.nome);
    girando = true;
    if (!r) D.novaRodada({ padrao: E().config.padrao });
    const b = D.sortearBrinde();
    if (!b) { girando = false; pintar(); recado((D.mensagemBrinde && D.mensagemBrinde()) || 'Não sobrou brinde para sortear.', 'erro'); return; }
    girarRoleta(b, nomes);
  }
  function brindeNaRoleta(r, nome) {
    const n = numeroDoPacote(nome);
    $('brinde-sobre').textContent = 'Rodada ' + r.numero + ' vale' + (n ? ' o pacote' : '');
    $('roleta').classList.toggle('roleta--numero', !!n);
    $('roleta-nome').textContent = n || nome;
  }
  function mostrarBrinde(r) {
    const j = $('janela-brinde');
    brindeNaRoleta(r, nomeBrinde(r));
    j.classList.remove('girando');
    j.classList.add('revelado');
    $('btn-comecar-pedras').disabled = false;
    $('btn-trocar-brinde').disabled = false;
    $('btn-trocar-brinde').hidden = !D.brindesRestantes().some(b => b.id !== r.brindeId);
    abrirJanela('janela-brinde');
    $('btn-comecar-pedras').focus();
  }
  async function girarRoleta(brinde, nomes) {
    const j = $('janela-brinde');
    const r = aberta();
    girando = true;
    brindeNaRoleta(r, nomes[0]);
    $('btn-comecar-pedras').disabled = $('btn-trocar-brinde').disabled = true;
    j.classList.remove('revelado');
    j.classList.add('girando');
    $('roleta-nome').textContent = '';
    pintar();
    abrirJanela('janela-brinde');
    try {
      const fila = embaralhar([...new Set(nomes)]);
      if (poucoMovimento()) {
        $('roleta-nome').textContent = '…';
        await espera(900);
      } else {
        voz('tocar', 'roleta');
        const total = 3000, inicio = performance.now();
        for (let i = 0; ; i++) {
          const t = (performance.now() - inicio) / total;
          if (t >= 1) break;
          $('roleta-nome').textContent = numeroDoPacote(fila[i % fila.length]) || fila[i % fila.length];
          await espera(55 + 330 * t * t * t);
        }
      }
    } finally {
      girando = false;
      pintar();
    }
    if (!aberta()) { fecharJanela('janela-brinde'); return; }
    mostrarBrinde(aberta());
    voz('tocar', 'brinde');
    voz('falar', 'Rodada ' + r.numero + '. Valendo: ' + falado(brinde.nome) + '!');
  }
  function embaralhar(a) {
    for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
    return a;
  }
  $('btn-nova-rodada').addEventListener('click', () => { if (!girando) novaRodada(); });
  $('btn-sem-brinde').addEventListener('click', () => {
    if (aberta()) return;
    voz('desbloquear');
    D.novaRodada({ padrao: E().config.padrao });
    D.comecarPedras();
  });
  $('btn-desistir-brinde').addEventListener('click', cancelarRodada);
  $('btn-trocar-brinde').addEventListener('click', () => {
    if (girando) return;
    const nomes = D.brindesRestantes().map(b => b.nome).concat(nomeBrinde(aberta()));
    girando = true;
    const b = D.trocarBrinde();
    if (!b) { girando = false; pintar(); return; }
    girarRoleta(b, nomes);
  });
  $('btn-comecar-pedras').addEventListener('click', () => {
    if (girando || !aberta()) return;
    voz('calar');
    D.comecarPedras();
    fecharJanela('janela-brinde');
    ir('mesa');
    ultimoClique = Date.now();
  });
  $('janela-brinde').addEventListener('cancel', ev => { if (girando) ev.preventDefault(); });

  /* ---------- pedras ---------- */
  let ultimoClique = 0;
  let vozDaPedra = null;
  function chamar(n) {
    voz('calar');
    voz('tocar', 'pedra');
    const p = voz('chamarPedra', n);
    vozDaPedra = p && typeof p.then === 'function' ? p : null;
  }
  function tirarPedra() {
    const p = D.sortearPedra();
    if (!p) { pararAuto(); recado('Todas as 75 pedras já saíram.'); return null; }
    ultimoClique = Date.now();
    if (!p.repetida) chamar(p.numero);
    return p;
  }
  function proximaPedra() {
    if (!emAndamento() || Date.now() - ultimoClique < 600) return;
    voz('desbloquear');
    if (tirarPedra() && auto) agendarAuto();
  }
  function repetir() {
    const s = D.sorteadas();
    if (emAndamento() && s.length) { voz('desbloquear'); chamar(s[s.length - 1]); }
  }
  function desfazer() {
    const s = emAndamento() ? D.sorteadas() : [];
    if (!s.length) return;
    pararAuto();
    voz('calar');
    const n = s[s.length - 1];
    D.desfazerPedra();
    recado('A pedra ' + letraDe(n) + ' ' + n + ' voltou para o globo.');
  }
  async function cancelarRodada() {
    const r = aberta();
    if (!r) return;
    pararAuto();
    if (!await confirmar('Cancelar a rodada ' + r.numero + '? O brinde volta para o sorteio.', 'Cancelar rodada', true)) return;
    voz('calar');
    D.cancelarRodada();
    recado('Rodada cancelada.');
  }
  $('btn-pedra').addEventListener('click', proximaPedra);
  $('btn-repetir').addEventListener('click', repetir);
  $('btn-desfazer').addEventListener('click', desfazer);
  $('btn-cancelar').addEventListener('click', cancelarRodada);

  /* automático */
  let auto = 0;
  let relogioAuto = 0;
  function falando() { return 'speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending); }
  async function esperarVoz() {
    const limite = Date.now() + 12000;
    if (vozDaPedra) await Promise.race([Promise.resolve(vozDaPedra).catch(() => {}), espera(12000)]);
    while (falando() && Date.now() < limite) await espera(150);
  }
  function agendarAuto() {
    clearTimeout(relogioAuto);
    const vez = auto;
    relogioAuto = setTimeout(async () => {
      await esperarVoz();
      if (!auto || auto !== vez) return;
      if (!emAndamento() || temJanela()) { pararAuto(); return; }
      if (Date.now() - ultimoClique < 600) { agendarAuto(); return; }
      if (tirarPedra() && D.sorteadas().length < 75) agendarAuto(); else pararAuto();
    }, Math.max(3, Number(E().config.intervalo) || 7) * 1000);
  }
  let vezes = 0;
  function alternarAuto() {
    if (auto) { pararAuto(); return; }
    if (!emAndamento()) return;
    auto = ++vezes;
    $('btn-auto').setAttribute('aria-pressed', 'true');
    $('btn-auto').textContent = 'Parar automático';
    voz('desbloquear');
    if (Date.now() - ultimoClique >= 600) tirarPedra();
    agendarAuto();
  }
  function pararAuto() {
    auto = 0;
    clearTimeout(relogioAuto);
    $('btn-auto').setAttribute('aria-pressed', 'false');
    $('btn-auto').textContent = 'Automático';
  }
  $('btn-auto').addEventListener('click', alternarAuto);

  /* ---------- conferir ---------- */
  let conferida = null; /* {nome, rotulo, cartela, resultado} */
  function abrirConferir() {
    if (!emAndamento()) return;
    pararAuto();
    voz('calar');
    abrirJanela('janela-conferir');
    mostrarLista();
  }
  function mostrarLista() {
    conferida = null;
    $('resultado').hidden = true;
    $('form-conferir').hidden = false;
    $('lista-conferir').hidden = false;
    $('conferir-extra').hidden = soPapel();
    $('campo-conferir').placeholder = soPapel() ? 'Quem gritou bingo?' : 'Nome ou número da cartela';
    $('campo-conferir').setAttribute('aria-label', $('campo-conferir').placeholder);
    $('campo-conferir').value = '';
    pintarListaConferir();
    if (!matchMedia('(pointer: coarse)').matches) $('campo-conferir').focus();
  }
  /* cartela de papel digitada sem dizer de quem é: só aparece quando procuram por ela */
  function papelAvulso(t) {
    const ref = E().especial.cartela;
    const cartela = ehPapel(ref) ? D.resolverRef(ref) : null;
    return cartela && semAcento(cartela.rotulo) === t ? { cartela, participante: null } : null;
  }
  function acharCartelas(texto) {
    const t = semAcento(texto);
    const todas = D.situacao();
    if (!t) return todas;
    const num = /^\d+$/.test(t) ? Number(t) : null;
    const achadas = todas.filter(s => (num != null ? Number(/^\d+$/.test(s.cartela.rotulo) ? s.cartela.rotulo : NaN) === num : semAcento(s.participante ? s.participante.nome : '').includes(t) || semAcento(s.cartela.rotulo).includes(t)));
    if (!achadas.length) {
      const b = D.buscarCartela(texto) || papelAvulso(t);
      if (b && b.cartela) achadas.push({ participante: b.participante || null, cartela: b.cartela, resultado: M.conferir(b.cartela, D.sorteadas(), aberta().padrao) });
    }
    return achadas;
  }
  const nomeRotulo = r => (/^\d+$/.test(r) ? 'Cartela ' + r : r);
  /* cartela de papel: escolhe a pessoa e digita os números lidos na folha */
  function listaPapel() {
    const texto = $('campo-conferir').value.trim(), t = semAcento(texto);
    const nomes = E().participantes.map(p => p.nome).filter(n => semAcento(n).includes(t));
    if (texto && !nomes.some(n => semAcento(n) === t)) nomes.push(texto);
    return nomes;
  }
  let lidos = [];
  function conferirPapel(nome) {
    lidos = [];
    conferida = { nome, rotulo: '', cartela: null, resultado: null };
    const campo = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '2', id: 'campo-lido', placeholder: 'Número', 'aria-label': 'Número lido na cartela' });
    const ler = () => { const n = Number(campo.value); campo.value = ''; if (n >= 1 && n <= 75 && !lidos.includes(n)) { lidos.push(n); if (!D.sorteadas().includes(n)) voz('tocar', 'erro'); } pintarLidos(); };
    campo.addEventListener('input', () => {
      campo.value = campo.value.replace(/\D/g, '').slice(0, 2);
      if (campo.value.length === 2 || Number(campo.value) > 7) ler();
    });
    const form = el('form', { classe: 'linha-form', onsubmit: ev => { ev.preventDefault(); if (campo.value) ler(); campo.focus(); } }, [campo, el('button', { classe: 'btn btn--leve', texto: 'Conferir número' })]);
    trocar($('resultado-cartela'), [form, el('div', { classe: 'lidos', id: 'lidos' })]);
    $('campo-dono').hidden = true;
    $('btn-declarar').hidden = $('btn-empate').hidden = $('btn-seguir').hidden = $('btn-outra').hidden = false;
    $('btn-seguir').textContent = 'Não fechou, continuar';
    $('btn-seguir').className = 'btn btn--leve';
    $('btn-outra').textContent = 'Outra pessoa';
    pintarLidos();
    abrirResultado();
    campo.focus();
  }
  /* os números lidos podem ser uma linha da cartela? (o app não sabe a posição deles na folha) */
  function formaLinha(ns, padrao) {
    const q = LETRAS.map((_, i) => ns.filter(n => Math.floor((n - 1) / 15) === i).length), so = ns.length;
    const pe = q.some((x, i) => x === so && x === (i === 2 ? 4 : 5));
    const deitada = so === 5 && q.every(x => x === 1);
    const centro = so === 4 && q[2] === 0 && [0, 1, 3, 4].every(i => q[i] === 1);
    const cantos = so === 4 && q[0] === 2 && q[4] === 2;
    return { quina: pe || deitada || centro, linha: deitada || centro, coluna: pe, diagonal: centro, cantos }[padrao] || false;
  }
  function pintarLidos() {
    const saiu = new Set(D.sorteadas()), r = aberta();
    const fora = lidos.filter(n => !saiu.has(n)), certos = lidos.length - fora.length;
    const cheia = r && r.padrao === 'cheia', linha = !cheia && r && !fora.length && formaLinha(lidos, r.padrao), fechou = (cheia && certos >= 24 && !fora.length) || linha;
    trocar($('lidos'), lidos.map(n => {
      const b = el('button', { type: 'button', classe: 'lido' + (saiu.has(n) ? '' : ' lido--fora'), 'aria-label': n + (saiu.has(n) ? ', já saiu' : ', não saiu') + '. Tocar para tirar', onclick: () => { lidos = lidos.filter(x => x !== n); pintarLidos(); $('campo-lido').focus(); } }, [pedra(n, 'mini')]);
      return b;
    }));
    $('resultado-texto').textContent = linha ? 'Bingo! Os números de ' + conferida.nome + ' saíram todos. Veja se estão alinhados na folha.' : fechou ? 'Bingo! ' + conferida.nome + ' fechou.'
      : fora.length ? (fora.length === 1 ? 'O ' + fora[0] + ' ainda não saiu.' : 'Ainda não saíram: ' + fora.join(', ') + '.')
      : lidos.length ? (cheia ? certos + ' de 24 certos' : plural(certos, 'número certo', 'números certos'))
      : conferida.nome + ' gritou bingo! ' + (cheia ? 'Confira os números da cartela.' : 'Digite só os números que fecharam.');
    $('resultado').classList.toggle('resultado--ok', fechou);
    $('resultado').classList.toggle('resultado--nao', fora.length > 0);
  }
  function pintarListaConferir() {
    if (soPapel()) {
      const nomes = listaPapel();
      trocar($('lista-conferir'), nomes.length ? nomes.map(n => {
        const li = item(n, '', [botao('Conferir', null, 'Conferir a cartela de ' + n)]);
        li.addEventListener('click', () => conferirPapel(n));
        return li;
      }) : [el('li', { classe: 'vazio', texto: 'Escreva o nome de quem gritou bingo.' })]);
      return;
    }
    const texto = $('campo-conferir').value;
    const lista = acharCartelas(texto);
    trocar($('lista-conferir'), lista.length ? lista.map(s => {
      const nome = s.participante ? s.participante.nome : nomeRotulo(s.cartela.rotulo);
      const f = s.resultado.faltam;
      const extra = (s.participante ? nomeRotulo(s.cartela.rotulo) + ', ' : 'Sem nome na lista, ') + (s.resultado.ganhou ? 'fechou' : f === 1 ? 'por uma' : 'faltam ' + f);
      const li = item(nome, extra, [botao('Conferir', null, 'Conferir ' + nome + ', ' + nomeRotulo(s.cartela.rotulo))], s.resultado.ganhou ? 'item--fechou' : '');
      li.addEventListener('click', () => mostrarResultado(s));
      return li;
    }) : [el('li', { classe: 'vazio', texto: texto.trim() ? 'Não achei essa cartela. Confira o nome ou o número.' : 'Digite o número da cartela para conferir.' })]);
  }
  $('campo-conferir').addEventListener('input', pintarListaConferir);
  $('form-conferir').addEventListener('submit', ev => {
    ev.preventDefault();
    if (soPapel()) { const n = $('campo-conferir').value.trim() && listaPapel(); if (n && n.length) conferirPapel(n[0]); return; }
    const l = $('campo-conferir').value.trim() ? acharCartelas($('campo-conferir').value) : [];
    if (l.length) mostrarResultado(l[0]);
  });
  function mostrarResultado(s) {
    const r = aberta();
    if (!r) return;
    const res = M.conferir(s.cartela, D.sorteadas(), r.padrao);
    const dono = s.participante ? s.participante.nome : '';
    conferida = { nome: dono, rotulo: s.cartela.rotulo, cartela: s.cartela, resultado: res };
    const quem = dono || nomeRotulo(s.cartela.rotulo);
    const lista = res.faltando.slice().sort((a, b) => a - b).map(n => letraDe(n) + ' ' + n);
    const quais = lista.length > 1 ? lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1] : lista[0];
    const frase = res.faltam === 1 ? 'Falta 1 pedra: ' + quais + '.' : 'Faltam ' + res.faltam + ' pedras' + (lista.length <= 6 ? ': ' + quais : ', marcadas de vermelho na cartela') + '.';
    $('resultado-texto').textContent = res.ganhou ? 'Bingo! ' + quem + ' fechou.'
      : 'Ainda não, ' + quem + '. ' + frase;
    $('resultado').classList.toggle('resultado--ok', res.ganhou);
    $('resultado').classList.toggle('resultado--nao', !res.ganhou);
    trocar($('resultado-cartela'), [cartelaVisual(s.cartela, dono, D.sorteadas(), res)]);
    $('campo-dono').hidden = !(res.ganhou && !dono);
    $('nome-ganhador').value = '';
    $('btn-declarar').hidden = $('btn-empate').hidden = !res.ganhou;
    $('btn-seguir').hidden = res.ganhou;
    $('btn-outra').hidden = false;
    abrirResultado();
    voz('tocar', res.ganhou ? 'brinde' : 'erro');
  }
  function abrirResultado() {
    $('form-conferir').hidden = $('lista-conferir').hidden = $('conferir-extra').hidden = true;
    $('resultado').hidden = false;
    $('janela-conferir').scrollTop = 0;
  }
  $('btn-conferir').addEventListener('click', abrirConferir);
  $('btn-outra').addEventListener('click', mostrarLista);
  $('btn-seguir').addEventListener('click', () => fecharJanela('janela-conferir'));
  $('btn-sem-conferir').addEventListener('click', () => {
    conferida = { nome: '', rotulo: '', cartela: null, resultado: null };
    $('resultado-texto').textContent = 'Quem ganhou esta rodada?';
    $('resultado').classList.remove('resultado--ok', 'resultado--nao');
    trocar($('resultado-cartela'), []);
    $('campo-dono').hidden = false;
    $('nome-ganhador').value = '';
    $('btn-declarar').hidden = $('btn-empate').hidden = false;
    $('btn-seguir').hidden = true;
    abrirResultado();
    $('nome-ganhador').focus();
  });
  function quemConferido() {
    if (!conferida) return null;
    const nome = conferida.nome || $('nome-ganhador').value.trim();
    if (!nome) { recado('Escreva o nome de quem ganhou.', 'erro'); $('nome-ganhador').focus(); return null; }
    return { nome, rotulo: conferida.rotulo };
  }
  $('nome-ganhador').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('btn-declarar').click(); } });
  $('btn-declarar').addEventListener('click', () => { const g = quemConferido(); if (g) vitoria(g); });

  /* ---------- empate ---------- */
  let empate = [];
  let desempatando = false;
  $('btn-empate').addEventListener('click', () => {
    const g = quemConferido();
    if (!g) return;
    const fecharam = D.situacao().filter(s => s.resultado.ganhou).map(s => ({ nome: s.participante ? s.participante.nome : nomeRotulo(s.cartela.rotulo), rotulo: s.cartela.rotulo }));
    empate = [{ ...g, dentro: true }];
    const vistos = new Set([g.nome]);
    fecharam.forEach(f => { if (!vistos.has(f.nome)) { vistos.add(f.nome); empate.push({ ...f, dentro: fecharam.length <= 3 }); } });
    $('campo-empate').value = '';
    prepararEmpate();
    fecharJanela('janela-conferir');
    abrirJanela('janela-empate');
  });
  function prepararEmpate() {
    $('btn-desempatar').textContent = 'Tirar as pedras';
    $('btn-desempatar').disabled = false;
    $('btn-desempatar').onclick = desempatar;
    $('form-empate').hidden = false;
    $('empate-ajuda').hidden = false;
    trocar($('lista-empate'), empate.map(p => {
      const c = el('input', { type: 'checkbox', onchange: ev => { p.dentro = ev.target.checked; } });
      c.checked = p.dentro;
      return el('li', { classe: 'item' }, [el('label', { classe: 'chave item__nome' }, [c, ' ' + p.nome]), p.rotulo ? el('span', { classe: 'item__extra', texto: nomeRotulo(p.rotulo) }) : null]);
    }));
  }
  $('form-empate').addEventListener('submit', ev => {
    ev.preventDefault();
    const nome = $('campo-empate').value.trim();
    if (!nome || desempatando) return;
    empate.push({ nome, rotulo: '', dentro: true });
    $('campo-empate').value = '';
    prepararEmpate();
  });
  async function desempatar() {
    const quem = empate.filter(p => p.dentro);
    if (quem.length < 2) { recado('Marque pelo menos duas pessoas.', 'erro'); return; }
    if (desempatando) return;
    desempatando = true;
    $('btn-desempatar').disabled = true;
    $('form-empate').hidden = true;
    $('empate-ajuda').hidden = true;
    voz('desbloquear');
    const pedras = M.desempatar(quem.length);
    const linhas = quem.map(p => {
      const lugar = el('div', { classe: 'item__acoes' });
      return { p, lugar, li: el('li', { classe: 'item' }, [el('span', { classe: 'item__nome', texto: p.nome }), lugar]) };
    });
    trocar($('lista-empate'), linhas.map(x => x.li));
    for (let i = 0; i < linhas.length; i++) {
      voz('tocar', 'desempate');
      if (!poucoMovimento()) for (let k = 0; k < 14; k++) {
        trocar(linhas[i].lugar, [pedra(1 + Math.floor(Math.random() * 75), 'media')]);
        await espera(45 + k * 9);
      }
      trocar(linhas[i].lugar, [pedra(pedras[i], 'media')]);
      await espera(350);
    }
    const k = pedras.indexOf(Math.max(...pedras));
    const g = linhas[k];
    g.li.classList.add('item--fechou');
    g.li.insertBefore(el('span', { classe: 'item__extra', texto: 'Pedra maior' }), g.lugar);
    desempatando = false;
    $('btn-desempatar').disabled = false;
    $('btn-desempatar').textContent = g.p.nome + ' leva o brinde';
    $('btn-desempatar').onclick = () => vitoria({ nome: g.p.nome, rotulo: g.p.rotulo });
    $('btn-desempatar').focus();
  }
  $('janela-empate').addEventListener('cancel', ev => { if (desempatando) ev.preventDefault(); });
  $('janela-empate').addEventListener('close', () => { if (desempatando) { desempatando = false; } });

  /* ---------- vitória ---------- */
  function vitoria(g) {
    const r = aberta();
    if (!r) return;
    const premio = nomeBrinde(r);
    pararAuto();
    D.encerrarRodada([g]);
    fecharJanela('janela-conferir');
    fecharJanela('janela-empate');
    $('vitoria-nome').textContent = g.nome;
    $('vitoria-brinde').textContent = premio ? 'Ganhou ' + falado(premio) : '';
    $('btn-proxima').textContent = D.brindesRestantes().length ? 'Próxima rodada' : 'Ver todos os ganhadores';
    const j = $('janela-vitoria');
    j.querySelectorAll('.confete').forEach(c => c.remove());
    j.append(el('div', { classe: 'confete', 'aria-hidden': 'true' }, Array.from({ length: 60 }, (_, i) => { const p = el('i'); p.style.setProperty('--i', i); return p; })));
    abrirJanela('janela-vitoria');
    $('btn-proxima').focus();
    voz('calar');
    voz('tocar', 'vitoria');
    setTimeout(() => { if (j.open) voz('falar', 'Bingo! Parabéns, ' + g.nome + '!' + (premio ? ' Ganhou ' + falado(premio) + '!' : '')); }, 900);
  }
  $('janela-vitoria').addEventListener('close', () => {
    $('janela-vitoria').querySelectorAll('.confete').forEach(c => c.remove());
    ir('mesa');
  });
  $('btn-proxima').addEventListener('click', () => { voz('calar'); fecharJanela('janela-vitoria'); });

  /* ---------- topo ---------- */
  document.querySelectorAll('.aba').forEach(a => a.addEventListener('click', () => ir(a.dataset.ir)));
  $('btn-ir-jogar').addEventListener('click', () => { voz('desbloquear'); ir('mesa'); });
  $('btn-voz').addEventListener('click', () => {
    const ligada = E().config.voz !== false;
    if (ligada) voz('calar');
    D.setConfig({ voz: !ligada });
    recado(ligada ? 'Voz desligada.' : 'Voz ligada.');
  });
  const raiz = document.documentElement;
  const pedirCheia = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
  if (!pedirCheia) $('btn-cheia').hidden = true;
  $('btn-cheia').addEventListener('click', () => {
    const ativa = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      const p = ativa ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : pedirCheia.call(raiz);
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* aparelho sem tela cheia */ }
  });
  document.addEventListener('fullscreenchange', () => {
    $('btn-cheia').setAttribute('aria-label', document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia');
    $('btn-cheia').setAttribute('aria-pressed', String(!!document.fullscreenElement));
  });

  /* tela sempre acesa durante o jogo */
  let trava = null;
  async function telaAcesa() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (document.body.dataset.tela !== 'mesa') { if (trava) { trava.release().catch(() => {}); trava = null; } return; }
    if (trava && !trava.released) return;
    try { trava = await navigator.wakeLock.request('screen'); } catch (e) { trava = null; }
  }
  document.addEventListener('visibilitychange', telaAcesa);
  document.addEventListener('pointerdown', () => voz('desbloquear'), { once: true });

  /* ---------- teclado ---------- */
  const digitando = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  document.addEventListener('keydown', ev => {
    if (ev.ctrlKey && ev.shiftKey && !ev.altKey && ev.code === 'KeyE') { ev.preventDefault(); abrirEspecial(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey || digitando(ev.target) || temJanela()) return;
    if (document.body.dataset.tela !== 'mesa' || !emAndamento()) return;
    const acao = { ' ': proximaPedra, c: abrirConferir, z: desfazer, a: alternarAuto, r: repetir }[ev.key.toLowerCase()];
    if (!acao) return;
    ev.preventDefault();
    if (!ev.repeat) acao();
  });
  /* o espaço não pode também "apertar" o botão que ficou com o foco */
  document.addEventListener('keyup', ev => {
    if (ev.key === ' ' && !digitando(ev.target) && !temJanela() && document.body.dataset.tela === 'mesa' && emAndamento()) ev.preventDefault();
  });

  /* ---------- ajustes avançados ---------- */
  (function () {
    const m = $('marca');
    m.style.touchAction = 'none';
    m.style.userSelect = m.style.webkitUserSelect = 'none';
    m.style.webkitTouchCallout = 'none';
    m.querySelector('img').draggable = false;
    let relogio = 0;
    const solta = () => clearTimeout(relogio);
    m.addEventListener('pointerdown', ev => {
      if (ev.button) return;
      solta();
      relogio = setTimeout(abrirEspecial, 2000);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => m.addEventListener(t, solta));
    m.addEventListener('contextmenu', ev => ev.preventDefault());
    m.addEventListener('dragstart', ev => ev.preventDefault());
  })();

  const NUMERO = 'numero';
  function abrirEspecial() {
    if ($('janela-especial').open || girando) return;
    pararAuto();
    abrirJanela('janela-especial');
    preencherEspecial();
  }
  function preencherEspecial() {
    const e = E(), s = e.especial;
    $('esp-ativa').checked = !!s.ativa;
    $('esp-rodada').value = s.rodada || '';
    $('esp-rodada').placeholder = String(proximoNumero());
    const valor = ref => JSON.stringify(ref);
    const opcoes = e.participantes.flatMap(p => p.cartelas.map(ref => ({ v: valor(ref), t: p.nome + ', ' + nomeCartela(ref).toLowerCase() })));
    const atual = s.cartela ? opcoes.find(o => mesmaRef(JSON.parse(o.v), s.cartela)) : null;
    const avulsa = !!s.cartela && !atual;
    if (avulsa && ehPapel(s.cartela)) opcoes.push({ v: valor(s.cartela), t: nomeCartela(s.cartela) });
    trocar($('esp-cartela'), [el('option', { value: '', texto: 'Escolha a cartela' }), ...opcoes.map(o => el('option', { value: o.v, texto: o.t })), el('option', { value: NUMERO, texto: 'Outro número…' })]);
    const porNumero = avulsa && !ehPapel(s.cartela);
    $('esp-campo-cartela').hidden = soPapel();
    if (soPapel()) $('esp-papel').textContent = ehPapel(s.cartela) ? 'Ver ou corrigir a cartela' : 'Digitar os números da cartela';
    $('esp-cartela').value = atual ? atual.v : porNumero ? NUMERO : avulsa ? valor(s.cartela) : '';
    $('esp-campo-numero').hidden = !porNumero;
    $('esp-numero').value = porNumero ? s.cartela.numero : '';
    const restantes = D.brindesRestantes().slice();
    const escolhido = s.brindeId && e.brindes.find(b => b.id === s.brindeId);
    if (escolhido && !restantes.some(b => b.id === escolhido.id)) restantes.push(escolhido);
    trocar($('esp-brinde'), [el('option', { value: '', texto: 'Aleatório' }), ...restantes.map(b => el('option', { value: String(b.id), texto: b.nome }))]);
    $('esp-brinde').value = escolhido ? String(escolhido.id) : '';
    mostrarStatus(D.statusEspecial());
  }
  function mesmaRef(a, b) {
    return a.tipo === b.tipo && (a.tipo === 'n' ? Number(a.numero) === Number(b.numero) : a.numeros.join() === b.numeros.join());
  }
  function mostrarStatus(st) {
    aviso('esp-status', st.texto, st.estado === 'problema' ? 'erro' : st.estado === 'desligada' ? '' : 'ok');
  }
  function refEscolhida() {
    const v = $('esp-cartela').value;
    if (!v) return null;
    if (v !== NUMERO) return JSON.parse(v);
    const n = Number($('esp-numero').value);
    return Number.isInteger(n) && n >= 1 && n <= 999 ? { tipo: 'n', numero: n } : null;
  }
  function gravarEspecial(mais) {
    const rodada = Number($('esp-rodada').value);
    const brinde = E().brindes.find(b => String(b.id) === $('esp-brinde').value);
    const st = D.configurarEspecial(Object.assign({
      ativa: $('esp-ativa').checked, rodada: rodada >= 1 ? Math.round(rodada) : null, cartela: refEscolhida(), brindeId: brinde ? brinde.id : null
    }, mais)) || D.statusEspecial();
    mostrarStatus(st);
    return st;
  }
  ['esp-ativa', 'esp-rodada', 'esp-brinde', 'esp-numero'].forEach(id => $(id).addEventListener('change', () => gravarEspecial()));
  $('esp-numero').addEventListener('input', () => gravarEspecial());
  $('esp-rodada').addEventListener('input', () => gravarEspecial());
  $('esp-cartela').addEventListener('change', () => {
    const outro = $('esp-cartela').value === NUMERO;
    $('esp-campo-numero').hidden = !outro;
    if (outro) $('esp-numero').focus();
    gravarEspecial();
  });
  $('esp-agora').addEventListener('click', () => {
    if (!refEscolhida()) { aviso('esp-status', 'Escolha a cartela primeiro.', 'erro'); return; }
    gravarEspecial({ ativa: true, rodada: proximoNumero() });
    preencherEspecial();
  });
  $('esp-papel').addEventListener('click', () => soPapel() ? abrirPapel(null, ref => {
    D.configurarEspecial({ cartela: ref });
    preencherEspecial();
    return { ok: true };
  }, E().especial.cartela && E().especial.cartela.numeros) : abrirPapel(E().participantes, (ref, donoId) => {
    if (donoId) {
      const r = usarCartela(E().participantes.find(p => String(p.id) === donoId).id, 0, ref);
      if (r && r.ok === false) return r;
    }
    D.configurarEspecial({ cartela: ref });
    preencherEspecial();
    return { ok: true };
  }));
  $('esp-testar').addEventListener('click', async () => {
    if (!refEscolhida()) { aviso('esp-status', 'Escolha a cartela primeiro.', 'erro'); return; }
    const b = $('esp-testar');
    b.disabled = true;
    aviso('esp-status', 'Testando…');
    await espera(60);
    try {
      const s = D.simularEspecial();
      if (!s || !s.vezes) aviso('esp-status', (s && (s.erro || s.motivo)) || 'Não deu para testar.', 'erro');
      else aviso('esp-status', s.vitorias + ' de ' + s.vezes + ', fechando entre a pedra ' + s.menor + ' e a ' + s.maior + '.', s.vitorias >= s.vezes * 0.96 ? 'ok' : 'erro');
    } catch (e) { aviso('esp-status', 'Não deu para testar.', 'erro'); }
    b.disabled = false;
  });
  $('janela-especial').addEventListener('close', pintar);

  /* ---------- começar ---------- */
  guardado = D.iniciar() || null;
  montarPainel();
  montarPapel();
  montarConfig();
  D.assinar(pintar);
  ir(E().rodadas.length ? 'mesa' : 'preparar');
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
