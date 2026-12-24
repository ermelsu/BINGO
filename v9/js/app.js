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
  const numeroDoPacote = nome => { const m = /^Pacote (\d+)$/.exec(nome || ''); return m ? m[1] : ''; };
  const falado = nome => (numeroDoPacote(nome) ? 'o pacote ' + numeroDoPacote(nome) : nome);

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
    if (tela === 'preparar') mostrarPasso(jogando() ? 3 : passo);
    pintar();
    telaAcesa();
  }

  /* ---------- pedra ---------- */
  function pedra(n, tamanho) {
    const l = letraDe(n);
    return el('span', { classe: 'pedra pedra--' + l.toLowerCase() + (tamanho ? ' pedra--' + tamanho : '') }, [
      el('span', { classe: 'pedra__letra', texto: l }), el('span', { classe: 'pedra__num', texto: String(n) })
    ]);
  }
  /* ---------- preparar ---------- */
  let passo = 1;
  const jogando = () => E().rodadas.length > 0;
  const nomesEscritos = () => $('campo-nomes').value.split(/[\n,;]+/).map(n => n.trim()).filter(Boolean);
  function mostrarPasso(n) {
    passo = n;
    $('tela-preparar').dataset.passo = n;
    [1, 2, 3].forEach(k => { $('passo-' + k).hidden = k !== n; });
    document.querySelectorAll('.trilha [data-passo-ir]').forEach(b => {
      const k = Number(b.dataset.passoIr);
      if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.classList.toggle('feito', k < n);
    });
    if (n === 1) { $('campo-nomes').value = E().participantes.map(p => p.nome).join('\n'); botaoDosNomes(); }
    if (n === 2) $('cfg-pacotes').value = contarPacotes();
    window.scrollTo(0, 0);
  }
  /* nada é regravado enquanto se digita: os nomes só entram ao sair da tela */
  function botaoDosNomes() {
    const n = nomesEscritos().length;
    $('btn-passo-1').textContent = n ? 'Continuar com ' + plural(n, 'pessoa', 'pessoas') : 'Continuar sem nomes';
  }
  function guardarPasso() {
    if (document.body.dataset.tela !== 'preparar') return;
    if (passo === 1 && nomesEscritos().join('\n') !== E().participantes.map(p => p.nome).join('\n')) D.definirNomes(nomesEscritos());
    if (passo === 2) {
      const n = Math.min(200, Math.round(Number($('cfg-pacotes').value)));
      if (n >= 1 && n !== contarPacotes()) D.definirPacotes(n);
    }
  }
  const contarPacotes = () => E().brindes.filter(b => numeroDoPacote(b.nome)).length;
  function mudarPacotes(n) {
    n = Math.min(200, Math.max(1, n || 1));
    $('cfg-pacotes').value = n;
    $('pacotes-ate').textContent = n === 1 ? 'só o 1' : 'de 1 a ' + n;
  }
  $('campo-nomes').addEventListener('input', botaoDosNomes);
  $('passo-1').addEventListener('submit', ev => { ev.preventDefault(); guardarPasso(); mostrarPasso(2); });
  $('passo-2').addEventListener('submit', ev => {
    ev.preventDefault();
    if (!(Number($('cfg-pacotes').value) >= 1)) { recado('Diga quantos pacotes são.', 'erro'); $('cfg-pacotes').focus(); return; }
    guardarPasso();
    mostrarPasso(3);
  });
  document.querySelectorAll('[data-passo-ir]').forEach(b => b.addEventListener('click', () => { guardarPasso(); mostrarPasso(Number(b.dataset.passoIr)); }));
  $('pacotes-menos').addEventListener('click', () => mudarPacotes(Number($('cfg-pacotes').value) - 1));
  $('pacotes-mais').addEventListener('click', () => mudarPacotes(Number($('cfg-pacotes').value) + 1));
  $('cfg-pacotes').addEventListener('input', () => { const n = Math.round(Number($('cfg-pacotes').value)); if (n >= 1) $('pacotes-ate').textContent = n === 1 ? 'só o 1' : 'de 1 a ' + Math.min(200, n); });
  window.addEventListener('pagehide', () => guardarPasso());
  document.addEventListener('visibilitychange', () => { if (document.hidden) guardarPasso(); });

  function pintarPreparar() {
    const e = E(), c = e.config, n = contarPacotes(), faltam = D.brindesRestantes().length;
    $('aviso-guardar').hidden = !D.saude || D.saude().salvando;
    $('pronto-titulo').textContent = jogando() ? 'Bingo em andamento' : 'Tudo pronto!';
    $('resumo-gente').textContent = e.participantes.length ? plural(e.participantes.length, 'nome', 'nomes') : 'Sem nomes';
    $('resumo-pacotes').textContent = jogando() ? n + ', faltam ' + faltam : n === 1 ? 'só o 1' : 'de 1 a ' + n;
    $('pacotes-ate').textContent = n === 1 ? 'só o 1' : 'de 1 a ' + n;
    $('resumo-padrao').textContent = nomePadrao(c.padrao);
    $('resumo-voz').textContent = c.voz === false ? 'Desligada' : { mulher: 'Mulher', homem: 'Homem' }[c.locutor] || 'Do aparelho';
    const por = (id, v) => { const x = $(id); if (document.activeElement !== x) x.value = v; };
    por('cfg-titulo', e.titulo);
    por('cfg-padrao', c.padrao);
    por('cfg-intervalo', c.intervalo);
    por('cfg-voz', c.voz === false ? 'nao' : c.locutor);
    $('cfg-som').checked = c.som !== false;
    $('cfg-frases').checked = !!c.frases;
    $('btn-ir-jogar').textContent = aberta() ? 'Voltar para a rodada' : e.rodadas.length ? 'Continuar o bingo' : 'Começar o bingo';
  }

  function item(nome, extra, acoes, classe) {
    return el('li', { classe: 'item' + (classe ? ' ' + classe : '') }, [
      el('span', { classe: 'item__nome', texto: nome }),
      extra ? el('span', { classe: 'item__extra', texto: extra }) : null,
      acoes && acoes.length ? el('div', { classe: 'item__acoes' }, acoes) : null
    ]);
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
    $('rodada-nome').textContent = fim ? 'Fim do bingo' : 'Rodada ' + proximoNumero() + (total >= proximoNumero() ? ' de ' + total : '');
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
      $('espera-texto').textContent = girando ? 'Sorteando o pacote…' : brindeDe(r) ? 'O pacote já saiu!' : 'Falta sortear o pacote';
      btn.textContent = brindeDe(r) ? 'Continuar a rodada' : 'Sortear o pacote da rodada';
    } else if (fim) {
      $('espera-texto').textContent = 'Todo pacote já tem dono! Feliz Natal!';
      btn.textContent = 'Colocar mais pacotes';
    } else if (!restam) {
      $('espera-texto').textContent = 'Faltam pacotes';
      btn.textContent = 'Colocar os pacotes';
    } else {
      $('espera-texto').textContent = restam === 1 ? 'Falta 1 pacote' : feitas.length ? 'Faltam ' + restam + ' pacotes' : restam + ' pacotes esperando dono';
      btn.textContent = 'Sortear o pacote da rodada';
    }

    /* pedras */
    const chave = joga ? r.numero + ':' + saiu.length + ':' + ultima : '';
    if (chave !== pedraNoPalco) {
      pedraNoPalco = chave;
      trocar($('palco'), ultima ? [pedra(ultima, 'gigante')] : []);
    }
    const frase = ultima && e.config.frases && F.fraseDe ? F.fraseDe(ultima) : '';
    $('frase').textContent = joga && !ultima ? 'Cartela na mão?' : frase || '';
    trocar($('ultimas'), saiu.slice(0, -1).slice(-5).reverse().map(n => pedra(n, 'mini')));
    const conj = new Set(saiu);
    for (let n = 1; n <= 75; n++) {
      casasPainel[n].classList.toggle('saiu', conj.has(n));
      casasPainel[n].classList.toggle('ultima', n === ultima);
    }
    $('contagem').textContent = saiu.length + ' de 75';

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
    $('titulo').textContent = e.titulo || 'Bingo de Natal';
    document.title = e.titulo || 'Bingo de Natal';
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

  /* ---------- opções ---------- */
  document.querySelectorAll('[data-opcoes]').forEach(b => b.addEventListener('click', () => abrirJanela('janela-opcoes')));
  /* configurações */
  function montarConfig() {
    trocar($('cfg-padrao'), Object.keys(M.PADROES).map(k => el('option', { value: k, texto: M.PADROES[k].nome, title: M.PADROES[k].descricao || null })));
  }
  $('cfg-titulo').addEventListener('change', ev => D.setTitulo(ev.target.value.trim() || 'Bingo de Natal'));
  $('cfg-padrao').addEventListener('change', ev => {
    D.setConfig({ padrao: ev.target.value });
    if (aberta()) recado('Vale a partir da próxima rodada.');
  });
  $('cfg-intervalo').addEventListener('change', ev => {
    const n = Math.min(30, Math.max(3, Math.round(Number(ev.target.value)) || 7));
    ev.target.value = n;
    D.setConfig({ intervalo: n });
  });
  $('cfg-voz').addEventListener('change', ev => {
    const v = ev.target.value;
    D.setConfig(v === 'nao' ? { voz: false } : { voz: true, locutor: v });
    voz('calar');
    if (v !== 'nao') { voz('desbloquear'); voz('chamarPedra', 22); }
  });
  $('cfg-som').addEventListener('change', ev => D.setConfig({ som: ev.target.checked }));
  $('cfg-frases').addEventListener('change', ev => D.setConfig({ frases: ev.target.checked }));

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
    else { pararAuto(); mostrarPasso(3); pintar(); recado('Cópia aberta.'); }
  });
  $('btn-zerar-rodadas').addEventListener('click', async () => {
    if (!await confirmar('Recomeçar do zero as rodadas? As pessoas e os pacotes continuam. Os ganhadores somem.', 'Recomeçar rodadas', true)) return;
    pararAuto();
    D.zerarRodadas();
    fecharJanela('janela-opcoes');
    mostrarPasso(3);
    recado('Pronto. O bingo volta para a rodada 1.');
  });
  $('btn-zerar').addEventListener('click', async () => {
    if (!await confirmar('Apagar tudo? Somem as pessoas, os ganhadores e as rodadas.', 'Apagar tudo', true)) return;
    pararAuto();
    D.zerarTudo();
    fecharJanela('janela-opcoes');
    mostrarPasso(1);
    recado('Pronto. O bingo voltou para o começo.');
  });

  /* ---------- brinde da rodada ---------- */
  function novaRodada() {
    voz('desbloquear');
    const r = aberta();
    if (r && r.status === 'andamento') return;
    if (r && brindeDe(r)) { mostrarBrinde(r); return; }
    if (!r && !D.brindesRestantes().length) { ir('preparar'); mostrarPasso(2); $('cfg-pacotes').focus(); return; }
    const nomes = D.brindesRestantes().map(b => b.nome);
    girando = true;
    if (!r) D.novaRodada({ padrao: E().config.padrao });
    const b = D.sortearBrinde();
    if (!b) { girando = false; pintar(); recado((D.mensagemBrinde && D.mensagemBrinde()) || 'Não sobrou pacote para sortear.', 'erro'); return; }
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
    voz('anunciarPacote', numeroDoPacote(brinde.nome), falado(brinde.nome));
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
    if (!await confirmar('Cancelar a rodada ' + r.numero + '? O pacote volta para o sorteio.', 'Cancelar rodada', true)) return;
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
  let lidos = [];
  function abrirConferir() {
    if (!emAndamento()) return;
    pararAuto();
    voz('calar');
    lidos = [];
    $('campo-lido').value = '';
    $('nome-ganhador').value = '';
    abrirJanela('janela-conferir');
    etapaNumeros();
    O.preparar().catch(() => {});
  }
  function etapaNumeros() {
    const cheia = aberta().padrao === 'cheia';
    $('conferir-titulo').textContent = 'Os números saíram?';
    $('conferir-ajuda').textContent = cheia ? 'Ou digite os números da cartela de quem gritou.' : 'Ou digite só os números que fecharam.';
    $('conferir-numeros').hidden = false;
    $('conferir-nome').hidden = true;
    pintarLidos();
    $('btn-foto').focus();
  }
  function etapaNome() {
    $('conferir-titulo').textContent = 'Quem ganhou?';
    $('conferir-numeros').hidden = true;
    $('conferir-nome').hidden = false;
    pintarNomes();
    if (!E().participantes.length) $('nome-ganhador').focus();
    $('janela-conferir').scrollTop = 0;
  }
  function lerNumero() {
    const n = Number($('campo-lido').value);
    $('campo-lido').value = '';
    if (n >= 1 && n <= 75 && !lidos.includes(n)) {
      lidos.push(n);
      if (!D.sorteadas().includes(n)) voz('tocar', 'erro');
    } else if (n) recado(n > 75 ? 'Os números vão de 1 a 75.' : 'O ' + n + ' já está aí.', 'erro');
    pintarLidos();
  }
  $('campo-lido').addEventListener('input', () => {
    const c = $('campo-lido');
    c.value = c.value.replace(/\D/g, '').slice(0, 2);
    if (c.value.length === 2 || Number(c.value) > 7) lerNumero();
  });
  $('form-lidos').addEventListener('submit', ev => {
    ev.preventDefault();
    if ($('campo-lido').value) lerNumero(); else if (fechou()) etapaNome();
    if (!$('conferir-numeros').hidden) $('campo-lido').focus();
  });
  /* os números lidos podem ser uma linha da cartela? (o app não sabe a posição deles na folha) */
  function formaLinha(ns, padrao) {
    const q = LETRAS.map((_, i) => ns.filter(n => Math.floor((n - 1) / 15) === i).length), so = ns.length;
    const pe = q.some((x, i) => x === so && x === (i === 2 ? 4 : 5));
    const deitada = so === 5 && q.every(x => x === 1);
    const centro = so === 4 && q[2] === 0 && [0, 1, 3, 4].every(i => q[i] === 1);
    const cantos = so === 4 && q[0] === 2 && q[4] === 2;
    return { quina: pe || deitada || centro, linha: deitada || centro, coluna: pe, diagonal: deitada || centro, cantos, cheia: so === 24 }[padrao] || false;
  }
  const naoSairam = () => { const s = new Set(D.sorteadas()); return lidos.filter(n => !s.has(n)); };
  const fechou = () => !!aberta() && !naoSairam().length && formaLinha(lidos, aberta().padrao);
  function pintarLidos() {
    const fora = naoSairam(), ok = fechou(), n = lidos.length;
    trocar($('lidos'), lidos.map(x => el('button', {
      type: 'button', classe: 'lido' + (fora.includes(x) ? ' lido--fora' : ''), 'aria-label': x + (fora.includes(x) ? ', não saiu' : ', saiu') + '. Tocar para tirar',
      onclick: () => { lidos = lidos.filter(y => y !== x); pintarLidos(); $('campo-lido').focus(); }
    }, [pedra(x, 'mini')])));
    $('veredito').textContent = fora.length ? (fora.length === 1 ? 'O ' + fora[0] + ' ainda não saiu.' : 'Ainda não saíram: ' + fora.join(', ') + '.')
      : ok ? 'Bingo! Saíram todos. Veja se estão alinhados na folha.'
      : n ? plural(n, 'número certo', 'números certos') + (n >= 5 && aberta().padrao !== 'cheia' ? ', mas eles não formam uma linha.' : '') : '';
    $('veredito').className = 'veredito' + (fora.length ? ' veredito--nao' : ok ? ' veredito--ok' : '');
    $('btn-escolher').className = 'btn ' + (ok ? 'btn--principal' : 'btn--leve');
    $('btn-escolher').textContent = ok ? 'Escolher quem ganhou' : 'Já conferi na folha';
    $('btn-seguir').className = 'btn ' + (fora.length ? 'btn--principal' : 'btn--leve');
  }
  function pintarNomes() {
    const atual = semAcento($('nome-ganhador').value);
    trocar($('nomes-ganhador'), E().participantes.map(p => el('button', {
      type: 'button', classe: 'btn btn--leve', texto: p.nome, 'aria-pressed': String(semAcento(p.nome) === atual),
      onclick: () => { $('nome-ganhador').value = p.nome; pintarNomes(); $('btn-declarar').focus(); }
    })));
  }
  const quemGanhou = () => ({ nome: $('nome-ganhador').value.trim(), rotulo: '' });
  $('nome-ganhador').addEventListener('input', pintarNomes);
  $('btn-conferir').addEventListener('click', abrirConferir);
  $('btn-escolher').addEventListener('click', etapaNome);
  $('btn-voltar-numeros').addEventListener('click', etapaNumeros);
  $('btn-seguir').addEventListener('click', () => fecharJanela('janela-conferir'));
  $('conferir-nome').addEventListener('submit', ev => {
    ev.preventDefault();
    const g = quemGanhou();
    if (!g.nome) { recado(E().participantes.length ? 'Toque no nome de quem ganhou.' : 'Escreva o nome de quem ganhou.', 'erro'); if (!E().participantes.length) $('nome-ganhador').focus(); return; }
    vitoria(g);
  });

  /* ---------- foto da cartela ---------- */
  /* lê os 24 números da foto e diz se fechou; também serve para escolher a cartela nos ajustes avançados */
  const O = window.BingoOlho;
  let foto = null, paraQue = '';   // foto: { para, imagem, cantos, casas }
  const paraEspecial = () => foto && foto.para === 'especial';
  function pedirFoto(para) {
    paraQue = para;
    $('foto-arquivo').value = '';
    $('foto-arquivo').click();
  }
  $('btn-foto').addEventListener('click', () => pedirFoto('conferir'));
  $('esp-foto').addEventListener('click', () => pedirFoto('especial'));
  $('foto-outra').addEventListener('click', () => pedirFoto(paraQue));
  $('foto-arquivo').addEventListener('change', async ev => {
    const arquivo = ev.target.files[0];
    if (!arquivo) return;
    const desta = foto = { para: paraQue };
    lendo('Lendo a cartela…');
    abrirJanela('janela-foto');
    await espera(60);
    try {
      const [imagem] = await Promise.all([O.abrirFoto(arquivo), O.preparar()]);
      if (foto !== desta) return;   // fechou a janela ou mandou outra
      foto.imagem = imagem;
      const a = O.achar(imagem);
      foto.cantos = a && a.valor >= 0.5 ? a.q : null;
      if (!foto.cantos) { ajustarCantos(true); return; }
      lerFoto();
    } catch (e) {
      if (foto !== desta) return;
      $('foto-titulo').textContent = 'Não deu para ler';
      $('foto-veredito').textContent = '';
      $('foto-ajuda').textContent = 'Tire outra foto ou feche e digite os números.';
      $('foto-acoes').hidden = false;
      $('foto-usar').hidden = $('foto-ajustar').hidden = true;
    }
  });
  function lendo(texto) {
    $('foto-titulo').textContent = texto;
    ['foto-lida', 'foto-cantos', 'foto-corrigir', 'foto-acoes'].forEach(i => { $(i).hidden = true; });
    $('foto-veredito').textContent = $('foto-ajuda').textContent = '';
  }
  function lerFoto() {
    foto.casas = O.ler(foto.imagem, foto.cantos).sort((a, b) => a.linha - b.linha || a.coluna - b.coluna);
    foto.casa = null;
    desenharLida();
    pintarFoto();
  }
  /* a cartela desentortada, para comparar de relance com o que foi lido */
  function desenharLida() {
    const c = $('foto-tela'), L = c.width, x = c.getContext('2d'), d = x.createImageData(L, L), im = foto.imagem.piramide[0], p = O.projecao(foto.cantos);
    for (let i = 0, o = 0; i < L; i++) for (let j = 0; j < L; j++, o += 4) {
      const xy = p((j + 0.5) / L, (i + 0.5) / L), a = Math.min(im.w - 1, Math.max(0, xy[0] | 0)), b = Math.min(im.h - 1, Math.max(0, xy[1] | 0)), k = (b * im.w + a) * 4;
      d.data[o] = im.d[k]; d.data[o + 1] = im.d[k + 1]; d.data[o + 2] = im.d[k + 2]; d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0);
  }
  const DUVIDA = 0.8;
  const cartelaLida = () => M.cartelaDeNumeros([0, 1, 2, 3, 4].flatMap(l => [0, 1, 2, 3, 4].filter(c => l !== 2 || c !== 2).map(c => foto.casas.find(x => x.linha === l && x.coluna === c).numero)), 'Foto');
  function pintarFoto() {
    const casas = foto.casas, saiu = new Set(D.sorteadas()), duvida = x => x.certeza < DUVIDA;
    let destaque, usar = true;
    if (paraEspecial()) {
      const nota = c => Math.min(...casas.filter(x => x.coluna === c).map(x => x.certeza));
      foto.coluna = [0, 1, 3, 4].sort((a, b) => nota(b) - nota(a))[0];
      destaque = casas.filter(x => x.coluna === foto.coluna);
      $('foto-titulo').textContent = 'Foto da cartela';
      $('foto-veredito').className = 'veredito';
      $('foto-veredito').textContent = 'Coluna ' + LETRAS[foto.coluna] + ': ' + destaque.map(x => x.numero).join(', ') + '.';
      $('foto-ajuda').textContent = 'Veja se esses cinco estão iguais aos da folha. Se algum estiver errado, toque nele.';
      $('foto-usar').textContent = 'Usar esta cartela';
    } else {
      const res = M.conferir(cartelaLida(), D.sorteadas(), aberta().padrao);
      destaque = casas.filter(x => res.celulas.some(c => c[0] === x.linha && c[1] === x.coluna));
      const incerto = res.ganhou ? destaque.some(duvida) : casas.some(duvida);
      $('foto-titulo').textContent = 'Cartela lida';
      $('foto-veredito').className = 'veredito ' + (res.ganhou ? 'veredito--ok' : 'veredito--nao');
      $('foto-veredito').textContent = res.ganhou ? 'Bingo! Fechou com ' + destaque.map(x => x.numero).join(', ') + '.'
        : 'Ainda não fechou. ' + (res.faltam === 1 ? 'Falta sair o ' + res.faltando[0] + '.' : 'Faltam pelo menos ' + res.faltam + '.');
      $('foto-ajuda').textContent = incerto ? 'Confira os números em amarelo com a folha. Se algum estiver errado, toque nele.' : 'Se algum número estiver diferente da folha, toque nele para corrigir.';
      $('foto-usar').textContent = 'Escolher quem ganhou';
      usar = res.ganhou;
    }
    $('foto-usar').className = 'btn ' + (usar ? 'btn--principal' : 'btn--leve');
    trocar($('foto-casas'), casas.map(x => el('button', {
      type: 'button',
      classe: 'casa' + (saiu.has(x.numero) && !paraEspecial() ? ' casa--saiu' : '') + (destaque.includes(x) ? ' casa--linha' : '') + (duvida(x) ? ' casa--duvida' : ''),
      style: 'grid-area:' + (x.linha + 1) + '/' + (x.coluna + 1), 'aria-label': 'Número lido: ' + x.numero + '. Tocar para corrigir',
      onclick: () => corrigirCasa(x)
    }, [el('span', { texto: String(x.numero) })])));
    $('foto-lida').hidden = $('foto-acoes').hidden = false;
    $('foto-cantos').hidden = $('foto-corrigir').hidden = true;
    $('foto-usar').hidden = $('foto-ajustar').hidden = false;
    $('foto-ajustar').textContent = 'Ajustar os cantos';
  }
  function corrigirCasa(x) {
    foto.casa = x;
    $('foto-corrigir').hidden = false;
    $('foto-numero').value = '';
    $('foto-numero').placeholder = 'No lugar do ' + x.numero;
    $('foto-numero').focus();
  }
  $('foto-corrigir').addEventListener('submit', ev => {
    ev.preventDefault();
    const n = Number($('foto-numero').value), x = foto.casa, de = x.coluna * 15 + 1;
    if (!(n >= de && n <= de + 14)) { recado('Na coluna ' + LETRAS[x.coluna] + ' os números vão de ' + de + ' a ' + (de + 14) + '.', 'erro'); return; }
    if (foto.casas.some(y => y !== x && y.numero === n)) { recado('O ' + n + ' já está em outra casa. Corrija a outra primeiro.', 'erro'); return; }
    x.numero = n;
    x.certeza = 1;
    pintarFoto();
  });
  $('foto-usar').addEventListener('click', () => {
    if (paraEspecial()) {
      const ns = foto.casas.filter(x => x.coluna === foto.coluna).map(x => x.numero);
      camposCinco.forEach((i, k) => { i.value = ns[k]; });
      fecharJanela('janela-foto');
      ligarEspecial();
    } else { fecharJanela('janela-foto'); etapaNome(); }
  });

  /* quando a grade não foi achada direito, a pessoa arrasta os quatro cantos */
  let puxando = -1;
  function ajustarCantos(sozinho) {
    const t = foto.imagem.tela, c = $('cantos-tela');
    lendo('Marque a cartela');
    c.width = t.width; c.height = t.height;
    c.getContext('2d').drawImage(t, 0, 0);
    $('cantos-linhas').setAttribute('viewBox', '0 0 ' + t.width + ' ' + t.height);
    if (!foto.cantos) foto.cantos = [[0.2, 0.25], [0.8, 0.25], [0.8, 0.75], [0.2, 0.75]].map(p => [p[0] * t.width, p[1] * t.height]);
    foto.cantos = O.emPe(foto.cantos);
    $('foto-ajuda').textContent = (sozinho ? 'Não achei a cartela sozinho. ' : '') + 'Arraste os quatro cantos até o quadrado dos 25 números, sem o nome BINGO.';
    $('foto-cantos').hidden = $('foto-acoes').hidden = false;
    $('foto-usar').hidden = true;
    $('foto-ajustar').hidden = false;
    $('foto-ajustar').textContent = 'Ler os números';
    pintarCantos();
  }
  function pintarCantos() {
    const t = foto.imagem.tela;
    $('cantos-forma').setAttribute('points', foto.cantos.map(p => p.join(',')).join(' '));
    $('foto-cantos').querySelectorAll('.canto').forEach(b => b.remove());
    foto.cantos.forEach((p, i) => { const b = el('span', { classe: 'canto' }); b.style.left = p[0] / t.width * 100 + '%'; b.style.top = p[1] / t.height * 100 + '%'; b.dataset.i = i; $('foto-cantos').append(b); });
  }
  const naFoto = ev => {
    const r = $('cantos-tela').getBoundingClientRect(), t = foto.imagem.tela;
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * t.width, Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) * t.height];
  };
  $('foto-cantos').addEventListener('pointerdown', ev => {
    const p = naFoto(ev), d = foto.cantos.map(c => Math.hypot(c[0] - p[0], c[1] - p[1]));
    puxando = d.indexOf(Math.min(...d));
    $('foto-cantos').setPointerCapture(ev.pointerId);
    foto.cantos[puxando] = p;
    pintarCantos();
    ev.preventDefault();
  });
  $('foto-cantos').addEventListener('pointermove', ev => { if (puxando >= 0) { foto.cantos[puxando] = naFoto(ev); pintarCantos(); } });
  ['pointerup', 'pointercancel'].forEach(t => $('foto-cantos').addEventListener(t, () => { puxando = -1; }));
  $('foto-ajustar').addEventListener('click', async () => {
    if ($('foto-cantos').hidden) { ajustarCantos(false); return; }
    const desta = foto;
    lendo('Lendo a cartela…');
    await espera(60);
    if (foto !== desta) return;
    foto.cantos = O.melhorLado(foto.imagem, O.emPe(foto.cantos));
    lerFoto();
  });
  $('janela-foto').addEventListener('close', () => { $('foto-tela').getContext('2d').clearRect(0, 0, 600, 600); $('cantos-tela').width = 1; foto = null; puxando = -1; });

  /* ---------- empate ---------- */
  let empate = [];
  let desempatando = false;
  $('btn-empate').addEventListener('click', () => {
    const g = quemGanhou().nome;
    empate = E().participantes.map(p => ({ nome: p.nome, rotulo: '', dentro: p.nome === g }));
    if (g && !empate.some(p => p.dentro)) empate.unshift({ nome: g, rotulo: '', dentro: true });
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
      return el('li', { classe: 'item' }, [el('label', { classe: 'chave item__nome' }, [c, ' ' + p.nome])]);
    }));
  }
  $('form-empate').addEventListener('submit', ev => {
    ev.preventDefault();
    const nome = $('campo-empate').value.trim();
    if (!nome || desempatando) return;
    empate.unshift({ nome, rotulo: '', dentro: true });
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
    setTimeout(() => { if (j.open) voz('anunciarGanhador', g.nome, numeroDoPacote(premio), premio ? falado(premio) : ''); }, 900);
  }
  $('janela-vitoria').addEventListener('close', () => {
    $('janela-vitoria').querySelectorAll('.confete').forEach(c => c.remove());
    ir('mesa');
  });
  $('btn-engano').addEventListener('click', () => { voz('calar'); D.reabrirRodada(); fecharJanela('janela-vitoria'); });
  $('btn-proxima').addEventListener('click', () => { voz('calar'); fecharJanela('janela-vitoria'); });

  /* ---------- topo ---------- */
  document.querySelectorAll('.aba').forEach(a => a.addEventListener('click', () => { guardarPasso(); ir(a.dataset.ir); }));
  $('btn-ir-jogar').addEventListener('click', () => { voz('desbloquear'); ir('mesa'); });
  $('btn-testar-voz').addEventListener('click', () => {
    if (E().config.voz === false) D.setConfig({ voz: true });
    voz('desbloquear');
    chamar(22);
  });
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

  const camposCinco = Array.from({ length: 5 }, (_, k) => {
    const i = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '2', 'aria-label': 'Número ' + (k + 1) });
    const pular = d => { const a = camposCinco[k + d]; if (a) { a.focus(); a.select(); } };
    i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 2); if (i.value.length === 2 || Number(i.value) > 7) pular(1); });
    ['focus', 'click'].forEach(q => i.addEventListener(q, () => i.select()));   // tocar no campo já deixa digitar por cima
    i.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && k < 4) { ev.preventDefault(); pular(1); }
      else if (ev.key === 'Backspace' && !i.value && k) { ev.preventDefault(); pular(-1); }
    });
    return i;
  });
  $('esp-numeros').append(...camposCinco);
  function abrirEspecial() {
    if ($('janela-especial').open || girando) return;
    pararAuto();
    const e = E(), s = e.especial, ref = s.cartela;
    const ns = ref ? ref.numeros.filter(n => Math.floor((n - 1) / 15) === (ref.coluna || 0)) : [];
    camposCinco.forEach((i, k) => { i.value = ns[k] || ''; });
    $('esp-rodada').value = s.ativa && s.rodada ? s.rodada : '';
    $('esp-rodada').placeholder = s.pacote ? 'A que sair o pacote' : String(proximoNumero());
    const restam = D.brindesRestantes().slice(), escolhido = s.ativa && e.brindes.find(b => s.pacote ? b.nome === s.pacote : b.id === s.brindeId);
    if (escolhido && !restam.some(b => b.id === escolhido.id)) restam.push(escolhido);
    trocar($('esp-brinde'), [el('option', { value: '', texto: 'Qualquer um' }), ...restam.map(b => el('option', { value: String(b.id), texto: b.nome }))]);
    $('esp-brinde').value = escolhido ? String(escolhido.id) : '';
    mostrarStatus(D.statusEspecial());
    abrirJanela('janela-especial');
    O.preparar().catch(() => {});
  }
  function mostrarStatus(st) { aviso('esp-status', st.texto, st.estado === 'problema' ? 'erro' : st.estado === 'desligada' ? '' : 'ok'); }
  function ligarEspecial() {
    const c = M.cartelaDaColuna(camposCinco.map(i => i.value));
    if (!c.ok) { aviso('esp-status', c.erro, 'erro'); (camposCinco.find(i => !i.value) || camposCinco[0]).focus(); return false; }
    const rodada = Math.round(Number($('esp-rodada').value));
    /* com pacote e sem rodada, vale na rodada em que o pacote sair; com os dois, o pacote sai naquela rodada */
    const id = $('esp-brinde').value, b = E().brindes.find(x => String(x.id) === id), espera = b && !(rodada >= 1);
    const atual = E().especial.cartela, mesma = atual && atual.coluna === undefined && camposCinco.every((i, k) => Number(i.value) === atual.numeros.filter(n => n <= 15)[k]);
    const st = D.configurarEspecial({
      ativa: true, pacote: espera ? b.nome : null, rodada: espera ? null : rodada >= 1 ? rodada : proximoNumero(), brindeId: espera ? null : id || null,
      cartela: mesma ? atual : { tipo: 'x', numeros: c.numeros, rotulo: 'escolhida', coluna: c.coluna }
    });
    $('esp-rodada').value = E().especial.rodada || '';
    mostrarStatus(st);
    return st.estado !== 'problema';
  }
  $('form-especial').addEventListener('submit', ev => { ev.preventDefault(); ligarEspecial(); });
  $('esp-desligar').addEventListener('click', () => {
    camposCinco.forEach(i => { i.value = ''; });
    $('esp-rodada').value = '';
    $('esp-brinde').value = '';
    mostrarStatus(D.configurarEspecial({ ativa: false, rodada: null, cartela: null, brindeId: null, pacote: null }));
  });
  $('esp-testar').addEventListener('click', async () => {
    if (!ligarEspecial()) return;
    const b = $('esp-testar');
    b.disabled = true;
    aviso('esp-status', 'Testando…');
    await espera(60);
    const s = D.simularEspecial();
    aviso('esp-status', s && s.vezes ? 'Ligado. Em ' + s.vezes + ' testes, deu certo em ' + s.vitorias + ', entre a pedra ' + s.menor + ' e a ' + s.maior + '.' : 'Não deu para testar.', s && s.vitorias >= s.vezes * 0.96 ? 'ok' : 'erro');
    b.disabled = false;
  });
  $('janela-especial').addEventListener('close', pintar);

  /* ---------- começar ---------- */
  guardado = D.iniciar() || null;
  montarPainel();
  montarConfig();
  D.assinar(pintar);
  voz('carregarLocutor');
  if (E().participantes.length && !jogando()) passo = 3;
  ir(jogando() ? 'mesa' : 'preparar');
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
