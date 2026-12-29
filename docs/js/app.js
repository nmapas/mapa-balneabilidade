(function () {
  "use strict";

  const STORAGE_UF = "balneabilidade_ultima_uf";

  const BUSCA_REPOUSO = "Buscar praia";
  const BUSCA_ABERTA = "Buscar praia, rua ou cidade";
  const IDX_LOCAL = -2; // app.sugIndex: -2 = "Usar minha localização", -1 = nenhum item, 0 em diante = praias

  const PALAVRAS_IGNORADAS = new Set(["praia", "de", "da", "do"]);

  const SVG_MIRA = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  const SVG_CHECK = `<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><path d="M2.5 7.2l3 3.1 6-6.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const SVG_CROSS = `<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

  // Triangulo com exclamacao: alerta de orgao competente para evitar o mar
  const SVG_EVITE = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 2.6L22.4 21H1.6z" fill="#4b1248" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/><path d="M12 9v5.6" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="18" r="1.5" fill="#ffffff"/></svg>`;

  const STATUS_META = {
    evite_mar: { label: "Evite o mar", curto: "Evite o mar", cls: "evite_mar", mkCls: "mk-evite", miniCls: "mini-evite", svg: SVG_EVITE, z: 1500 },
    propria: { label: "Própria para banho", curto: "Própria", cls: "propria", mkCls: "mk-prop", miniCls: "mini-prop", svg: SVG_CHECK, z: 100 },
    impropria: { label: "Imprópria para banho", curto: "Imprópria", cls: "impropria", mkCls: "mk-imp", miniCls: "mini-imp", svg: SVG_CROSS, z: 1000 },
    sem_dado: { label: "Sem dado recente", curto: "Sem dado", cls: "sem_dado", mkCls: "mk-sem", miniCls: "mini-sem", svg: "?", z: 500 }
  };

  const app = {
    catalogo: null,
    estados: new Map(), // uf -> { meta, dados, vencido, diasAtraso }
    pontos: [],
    alertas: [], // avisos de orgaos (dados/alertas.json), separados dos boletins
    ufAtual: "PB",
    filtro: "todas",
    busca: "",
    gps: null,
    gpsPedido: 0, // horario da busca de posicao em andamento
    mkUsuario: null,
    mapa: null,
    camadaPontos: null,
    camadaRaios: null,
    pontoAberto: null,
    pontoPerto: null, // praia mostrada na resposta do "Perto de mim"
    sugestoesAtuais: [],
    sugIndex: -1
  };

  const el = {
    mapaContainer: document.getElementById("mapa-container"),
    mapaErro: document.getElementById("mapa-erro"),
    painel: document.getElementById("painel-flutuante"),
    linhaTopo: document.getElementById("linha-topo"),
    campoBusca: document.getElementById("campo-busca"),
    btnLimparBusca: document.getElementById("btn-limpar-busca"),
    btnSobre: document.getElementById("btn-sobre"),
    listaSugestoes: document.getElementById("lista-sugestoes"),
    barraFiltros: document.getElementById("barra-filtros"),
    pilulas: Array.from(document.querySelectorAll(".pilula")),
    pilulaEvite: document.getElementById("pilula-evite"),
    pilulaSemDado: document.getElementById("pilula-sem-dado"),
    ficha: document.getElementById("ficha-ponto"),
    fichaTitulo: document.getElementById("ficha-titulo"),
    fichaSub: document.getElementById("ficha-sub"),
    fichaAlerta: document.getElementById("ficha-alerta"),
    fichaAlertaTitulo: document.getElementById("ficha-alerta-titulo"),
    fichaAlertaTexto: document.getElementById("ficha-alerta-texto"),
    fichaAlertaFonte: document.getElementById("ficha-alerta-fonte"),
    fichaVencido: document.getElementById("ficha-vencido"),
    fichaStatus: document.getElementById("ficha-status"),
    fichaRestricao: document.getElementById("ficha-restricao"),
    fichaFonte: document.getElementById("ficha-fonte"),
    fichaDetalhesTexto: document.getElementById("ficha-detalhes-texto"),
    fichaRota: document.getElementById("ficha-rota"),
    fichaCompartilhar: document.getElementById("ficha-compartilhar"),
    fichaFechar: document.getElementById("ficha-fechar"),
    perto: document.getElementById("perto-resposta"),
    pertoVoz: document.getElementById("perto-voz"),
    pertoRotulo: document.getElementById("perto-rotulo"),
    pertoNome: document.getElementById("perto-nome"),
    pertoSituacao: document.getElementById("perto-situacao"),
    pertoVer: document.getElementById("perto-ver"),
    pertoFechar: document.getElementById("perto-fechar"),
    acoesMapa: document.getElementById("acoes-mapa"),
    btnGps: document.getElementById("btn-gps"),
    btnZoomIn: document.getElementById("btn-zoom-in"),
    btnZoomOut: document.getElementById("btn-zoom-out"),
    faixaEstado: document.getElementById("faixa-estado"),
    faixaTitulo: document.getElementById("faixa-titulo"),
    faixaAlerta: document.getElementById("faixa-alerta"),
    faixaSub: document.getElementById("faixa-sub"),
    backdrop: document.getElementById("backdrop"),
    folhaEstados: document.getElementById("folha-estados"),
    listaEstadosModal: document.getElementById("lista-estados-modal"),
    estadosEmBreve: document.getElementById("estados-em-breve"),
    folhaSobre: document.getElementById("folha-sobre"),
    sobreConteudo: document.getElementById("sobre-conteudo"),
    toast: document.getElementById("toast")
  };

  function normalizar(txt) {
    return (txt || "")
      .toString()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function escapar(txt) {
    const d = document.createElement("div");
    d.textContent = txt == null ? "" : String(txt);
    return d.innerHTML;
  }

  function localTexto(ponto) {
    return [ponto.referencia, ponto.municipio].filter(Boolean).join(", ");
  }

  function dataBr(iso, curto) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
    const [a, m, d] = iso.split("-");
    return curto ? `${d}/${m}` : `${d}/${m}/${a}`;
  }

  function periodoTexto(ini, fim) {
    if (!ini && !fim) return "";
    if (ini === fim) return dataBr(ini, true);
    if (ini && fim && ini.slice(0, 7) === fim.slice(0, 7)) {
      return `${ini.slice(8, 10)} a ${dataBr(fim, true)}`;
    }
    return `${dataBr(ini, true)} a ${dataBr(fim, true)}`;
  }

  // Data da coleta com o ano, para resultado antigo nao parecer recente
  function coletaComAno(bol) {
    const ini = bol.coleta_inicio;
    const fim = bol.coleta_fim;
    if (ini && fim && ini !== fim) {
      return ini.slice(0, 7) === fim.slice(0, 7)
        ? `${ini.slice(8, 10)} a ${dataBr(fim)}`
        : `${dataBr(ini)} a ${dataBr(fim)}`;
    }
    return dataBr(ini || fim);
  }

  function distKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function avaliarValidade(boletim) {
    const hoje = new Date();
    const hojeUtc = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const limite = Number(boletim.validade_dias_alerta || 10);
    let diasEmissao = 0;
    if (boletim.emissao) {
      const [a, m, d] = boletim.emissao.split("-").map(Number);
      diasEmissao = Math.floor((hojeUtc - Date.UTC(a, m - 1, d)) / 86400000);
    }
    let diasProx = -1;
    if (boletim.proximo_boletim) {
      const [a, m, d] = boletim.proximo_boletim.split("-").map(Number);
      diasProx = Math.floor((hojeUtc - Date.UTC(a, m - 1, d)) / 86400000);
    }
    return {
      vencido: diasProx > 0 || diasEmissao > limite,
      diasEmissao
    };
  }

  // "Último resultado: própria, coleta de 21 a 22/12/2026" (boletim vencido)
  function textoUltimoResultado(ponto, bol, observacao) {
    const st = STATUS_META[ponto.status] || STATUS_META.sem_dado;
    const coleta = coletaComAno(bol);
    return `Último resultado: ${st.curto.toLowerCase()}${observacao || ""}${coleta ? `, coleta de ${coleta}` : ""}`;
  }

  let toastTimer = null;
  function mostrarToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2400);
  }

  function esconderToast() {
    clearTimeout(toastTimer);
    el.toast.hidden = true;
  }

  // Resposta do "Perto de mim": so sai quando a pessoa fecha ou pede a posicao de novo
  function mostrarPerto({ rotulo = "", nome = "", situacao = "", ponto = null }) {
    esconderToast();
    if (!ehDesktop()) fecharFicha(false); // no celular a ficha cobriria a resposta
    app.pontoPerto = ponto;
    el.pertoRotulo.textContent = rotulo;
    el.pertoNome.textContent = nome;
    el.pertoSituacao.textContent = situacao;
    el.pertoVer.hidden = !ponto;
    el.perto.hidden = false;
    el.pertoVoz.textContent = [rotulo, nome, situacao].filter(Boolean).join(". ");
  }

  function fecharPerto() {
    app.pontoPerto = null;
    el.perto.hidden = true;
    el.pertoVoz.textContent = "";
  }

  function ehDesktop() {
    return window.innerWidth >= 900;
  }

  // Parte da tela coberta pelo topo, pelo painel e pelo rodape: os enquadramentos usam so a area livre
  function margensDoMapa() {
    const perto = el.perto.getBoundingClientRect(); // altura 0 quando escondida
    if (ehDesktop()) {
      return { esq: el.painel.getBoundingClientRect().right, topo: perto.height ? perto.bottom : 0, baixo: 0 };
    }
    const topo = el.barraFiltros.hidden ? el.linhaTopo : el.barraFiltros;
    const rodape = el.ficha.hidden ? el.faixaEstado : el.ficha;
    return { esq: 0, topo: topo.getBoundingClientRect().bottom, baixo: perto.height ? window.innerHeight - perto.top : rodape.offsetHeight };
  }

  function centralizarPonto(ponto, zoom) {
    const m = margensDoMapa();
    const px = app.mapa.project([ponto.lat, ponto.lon], zoom);
    const centro = app.mapa.unproject([px.x - m.esq / 2, px.y + (m.baixo - m.topo) / 2], zoom);
    app.mapa.setView(centro, zoom, { animate: true });
  }

  function enquadrarPontos(coords, opcoes) {
    const m = margensDoMapa();
    const tam = app.mapa.getSize();
    // Folga em volta dos marcadores, menor quando a area livre e pequena
    const fx = Math.max(0, Math.min(36, (tam.x - m.esq) / 6));
    const fy = Math.max(0, Math.min(36, (tam.y - m.topo - m.baixo) / 6));
    app.mapa.fitBounds(coords, {
      paddingTopLeft: [m.esq + fx, m.topo + fy],
      paddingBottomRight: [fx, m.baixo + fy],
      ...opcoes
    });
  }

  function coordsDoEstado(est) {
    return est.dados.pontos.map((p) => [p.lat, p.lon]);
  }

  function lerParamsUrl() {
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return {
      uf: (q.get("uf") || h.get("uf") || "").toUpperCase(),
      ponto: (q.get("ponto") || h.get("ponto") || "").toUpperCase()
    };
  }

  function salvarUfLocal(uf) {
    try { localStorage.setItem(STORAGE_UF, uf); } catch {}
  }

  function lerUfLocal() {
    try { return (localStorage.getItem(STORAGE_UF) || "").toUpperCase(); } catch { return ""; }
  }

  function pontoPorId(id) {
    const alvo = (id || "").toUpperCase();
    return app.pontos.find((p) => p.id.toUpperCase() === alvo) || null;
  }

  function obterEstadoDoPonto(ponto) {
    return app.estados.get(ponto.uf);
  }

  // Alerta ativo que recomenda evitar o mar neste ponto. Nao expira sozinho: so sai com situacao "encerrado".
  function alertaDoPonto(ponto) {
    return app.alertas.find((a) => a.situacao === "ativo" && a.nivel === "evite_mar" && a.pontos.includes(ponto.id)) || null;
  }

  // Situacao mostrada no mapa. O resultado oficial do boletim continua em ponto.status.
  function situacaoDoPonto(ponto) {
    return alertaDoPonto(ponto) ? "evite_mar" : ponto.status;
  }

  function metaDoPonto(ponto) {
    return STATUS_META[situacaoDoPonto(ponto)] || STATUS_META.sem_dado;
  }

  function totalEvite(uf) {
    return app.pontos.filter((p) => p.uf === uf && alertaDoPonto(p)).length;
  }

  function textoEvite(uf) {
    const n = totalEvite(uf);
    return n ? `${n} ${n === 1 ? "ponto" : "pontos"} com alerta: evite o mar` : "";
  }

  function pontosVisiveis() {
    if (app.filtro === "todas") return app.pontos;
    // "Improprias" segue o boletim; um ponto com alerta nunca entra em "Proprias"
    if (app.filtro === "impropria") return app.pontos.filter((p) => p.status === "impropria");
    return app.pontos.filter((p) => situacaoDoPonto(p) === app.filtro);
  }

  function criarIconeMarcador(ponto, zoom, vencidoBoletim) {
    const situacao = situacaoDoPonto(ponto);
    const st = metaDoPonto(ponto);
    const vencido = vencidoBoletim && situacao !== "evite_mar"; // o alerta vale mesmo com boletim vencido
    const pequeno = zoom <= 12;
    let tam = 26;
    let mostrarSvg = true;

    if (situacao === "evite_mar") {
      tam = pequeno ? 24 : 34;
    } else if (pequeno) {
      if (ponto.status === "impropria") {
        tam = 20;
        mostrarSvg = true;
      } else if (ponto.status === "sem_dado") {
        tam = 14;
        mostrarSvg = false;
      } else {
        tam = 12;
        mostrarSvg = false;
      }
    } else {
      tam = ponto.status === "impropria" ? 30 : 26;
    }

    const corIcone = vencido ? "currentColor" : "#ffffff";
    const svgHtml = mostrarSvg
      ? (st.svg === "?" ? `<span style="font-size:13px;line-height:1">?</span>` : st.svg)
      : "";
    const vencCls = vencido ? " mk-vencido" : "";
    const boxSize = Math.max(tam + 8, 24);
    const aria = escapar(`${ponto.praia}, ${localTexto(ponto)}, ${st.curto.toLowerCase()}${situacao === "evite_mar" && ponto.status === "impropria" ? ", imprópria no boletim" : ""}`);

    return window.L.divIcon({
      className: "mk-wrap",
      html: `<div class="mk-forma ${st.mkCls}${vencCls}" style="width:${tam}px;height:${tam}px;color:${corIcone}" role="button" aria-label="${aria}">${svgHtml}</div>`,
      iconSize: [boxSize, boxSize],
      iconAnchor: [boxSize / 2, boxSize / 2]
    });
  }

  function atualizarMarcadores() {
    if (!app.mapa || !window.L) return;
    const L = window.L;
    const zoom = app.mapa.getZoom();
    app.camadaPontos.clearLayers();
    app.camadaRaios.clearLayers();

    const lista = pontosVisiveis();

    for (const p of lista) {
      const est = obterEstadoDoPonto(p);
      const vencido = est ? est.vencido : false;
      const st = metaDoPonto(p);

      // Circulo de restricao somente a partir do zoom 15 e somente quando o estado/ponto define raio oficial
      const raio = p.raio_restricao_m || (est && est.dados.boletim.raio_restricao_m) || null;
      if (p.status === "impropria" && raio && zoom >= 15) {
        L.circle([p.lat, p.lon], {
          radius: Number(raio),
          color: "#C2260C",
          weight: 2,
          dashArray: "6 5",
          fillColor: "#C2260C",
          fillOpacity: 0.12,
          interactive: false
        }).addTo(app.camadaRaios);
      }

      const mk = L.marker([p.lat, p.lon], {
        icon: criarIconeMarcador(p, zoom, vencido),
        zIndexOffset: st.z,
        keyboard: true,
        alt: `${p.praia}, ${localTexto(p)}, ${st.curto.toLowerCase()}`
      });

      mk.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        tratarToqueNoPonto(p);
      });
      mk.addTo(app.camadaPontos);
    }
  }

  function tratarToqueNoPonto(ponto) {
    fecharSugestoes();
    if (!app.mapa) {
      abrirFicha(ponto, true);
      return;
    }
    const zoom = app.mapa.getZoom();
    // Em zoom baixo, se houver outros pontos visiveis num raio de 22px, aproxima para evitar erro de toque
    if (zoom < 13) {
      const ptPx = app.mapa.latLngToContainerPoint([ponto.lat, ponto.lon]);
      const vizinhos = pontosVisiveis().filter((o) => {
        if (o.id === ponto.id) return false;
        const oPx = app.mapa.latLngToContainerPoint([o.lat, o.lon]);
        return ptPx.distanceTo(oPx) <= 22;
      });
      if (vizinhos.length > 0 && ponto.status !== "impropria" && !alertaDoPonto(ponto)) {
        centralizarPonto(ponto, Math.min(zoom + 3, 14));
        return;
      }
    }
    focarEAbrirPonto(ponto, true);
  }

  function focarEAbrirPonto(ponto, pushHistory) {
    fecharSugestoes();
    abrirFicha(ponto, pushHistory);
    if (!app.mapa) return;

    const zAlvo = Math.max(app.mapa.getZoom(), 16);
    centralizarPonto(ponto, zAlvo);
  }

  function abrirFicha(ponto, pushHistory) {
    app.pontoAberto = ponto;
    const est = obterEstadoDoPonto(ponto);
    const d = est.dados;
    const bol = d.boletim;
    const st = STATUS_META[ponto.status] || STATUS_META.sem_dado; // resultado do boletim
    const alerta = alertaDoPonto(ponto);

    el.fichaTitulo.textContent = ponto.praia;
    el.fichaSub.textContent = `${localTexto(ponto)} (${ponto.uf})`;

    el.fichaAlerta.hidden = !alerta;
    if (alerta) {
      el.fichaAlertaTitulo.textContent = alerta.titulo;
      el.fichaAlertaTexto.textContent = alerta.texto;
      el.fichaAlertaFonte.innerHTML =
        `${alerta.fontes.length > 1 ? "Fontes" : "Fonte"}: ` +
        alerta.fontes.map((f) => `<a href="${escapar(f.url)}" target="_blank" rel="noopener noreferrer">${escapar(f.rotulo)}</a>`).join(" e ") + ". " +
        `Última conferência: ${escapar(dataBr(alerta.ultima_conferencia))}.`;
      // Com alerta, o boletim fica em segundo plano
      if (est.vencido) {
        el.fichaStatus.className = `ficha-status ${ponto.status === "impropria" ? "vencida" : "secundaria"}`;
        el.fichaStatus.textContent = `Boletim vencido. ${textoUltimoResultado(ponto, bol, " (só análise microbiológica)")}`;
      } else if (ponto.status === "impropria") {
        // Duas restricoes no mesmo ponto: a do boletim tambem aparece com destaque
        el.fichaStatus.className = "ficha-status impropria";
        el.fichaStatus.innerHTML = `<span class="mini-forma ${st.miniCls}" aria-hidden="true">${st.svg}</span> ${escapar(`Boletim ${bol.numero}: ${st.label.toLowerCase()}`)}`;
      } else {
        el.fichaStatus.className = "ficha-status secundaria";
        el.fichaStatus.textContent = `Boletim ${bol.numero}: ${st.curto.toLowerCase()} (só análise microbiológica)`;
      }
    } else if (est.vencido) {
      el.fichaStatus.className = "ficha-status vencida";
      el.fichaStatus.textContent = textoUltimoResultado(ponto, bol);
    } else {
      el.fichaStatus.className = `ficha-status ${st.cls}`;
      const innerIco = st.svg === "?" ? "?" : st.svg;
      el.fichaStatus.innerHTML = `<span class="mini-forma ${st.miniCls}" aria-hidden="true">${innerIco}</span> ${escapar(st.label)}`;
    }

    el.fichaVencido.hidden = !est.vencido || Boolean(alerta);

    const fraseRest = ponto.status === "impropria" ? bol.frase_restricao : null;
    if (fraseRest) {
      el.fichaRestricao.textContent = fraseRest;
      el.fichaRestricao.hidden = false;
    } else {
      el.fichaRestricao.hidden = true;
    }

    const periodo = periodoTexto(bol.coleta_inicio, bol.coleta_fim);
    const linkFonte = escapar(bol.pdf_url || d.orgao.portal_url);
    const rotuloLink = (bol.pdf_url || "").toLowerCase().endsWith(".pdf") ? "ver PDF" : "ver fonte";
    el.fichaFonte.innerHTML =
      `${escapar(d.orgao.sigla)} ${escapar(bol.numero)}, coleta ${escapar(periodo)}, ` +
      `<a href="${linkFonte}" target="_blank" rel="noopener noreferrer">${rotuloLink}</a>`;

    const precTxt = ponto.precisao_coord === "oficial"
      ? "Coordenada oficial do órgão ambiental."
      : "Posição aproximada georreferenciada sobre mapa aberto.";
    el.fichaDetalhesTexto.textContent = `Ponto ${ponto.id}. ${ponto.nota_posicao || precTxt}`;

    el.fichaRota.href = `https://www.google.com/maps/search/?api=1&query=${ponto.lat},${ponto.lon}`;
    el.ficha.hidden = false;
    el.painel.classList.add("ficha-aberta");

    if (!ehDesktop()) {
      el.barraFiltros.hidden = true;
      el.faixaEstado.hidden = true;
      el.acoesMapa.hidden = true;
    }

    if (pushHistory) {
      const novoHash = `#uf=${encodeURIComponent(ponto.uf)}&ponto=${encodeURIComponent(ponto.id)}`;
      if (window.location.hash !== novoHash) {
        try { history.pushState({ pontoId: ponto.id }, "", novoHash); } catch {}
      }
    }
  }

  function fecharFicha(porPopState) {
    if (!app.pontoAberto) return;
    app.pontoAberto = null;
    el.ficha.hidden = true;
    el.painel.classList.remove("ficha-aberta");
    el.barraFiltros.hidden = false;
    el.faixaEstado.hidden = false;
    el.acoesMapa.hidden = false;
    if (!porPopState && window.location.hash.includes("ponto=")) {
      try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch {}
    }
  }

  async function compartilharPonto(ponto) {
    const st = STATUS_META[ponto.status] || STATUS_META.sem_dado;
    const alerta = alertaDoPonto(ponto);
    const est = obterEstadoDoPonto(ponto);
    const url = `${window.location.origin}${window.location.pathname}#uf=${encodeURIComponent(ponto.uf)}&ponto=${encodeURIComponent(ponto.id)}`;
    const obs = alerta ? " (só análise microbiológica)" : "";
    let resultado = alerta ? `Boletim: ${st.curto.toLowerCase()}${obs}.` : `${st.label}.`;
    if (est.vencido) resultado = `Boletim vencido. ${textoUltimoResultado(ponto, est.dados.boletim, obs)}.`;
    if (alerta) resultado = `${alerta.titulo} ${alerta.texto} Fonte do alerta: ${alerta.fontes[0].rotulo}. ${resultado}`;
    const texto = `${ponto.praia} (${ponto.municipio}/${ponto.uf}) - ${resultado} ${ponto.referencia ? `Ref.: ${ponto.referencia}. ` : ""}Fonte: ${est.dados.orgao.sigla} ${est.dados.boletim.numero}.`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `Balneabilidade: ${ponto.praia}`, text: texto, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${texto} ${url}`);
      mostrarToast("Link copiado para compartilhar");
    } catch {
      mostrarToast("Copie o endereço da barra do navegador");
    }
  }

  function atualizarFaixaEstado(uf) {
    const est = app.estados.get(uf);
    if (!est) return;
    app.ufAtual = uf;
    const d = est.dados;
    const bol = d.boletim;
    el.faixaEstado.classList.toggle("vencido", est.vencido);
    el.faixaTitulo.textContent = `${d.estado}, ${d.resumo.impropria} de ${d.resumo.total} impróprias`;
    el.faixaAlerta.textContent = textoEvite(uf);
    el.faixaAlerta.hidden = !el.faixaAlerta.textContent;
    if (est.vencido) {
      el.faixaSub.textContent = `Boletim vencido (${d.orgao.sigla} ${bol.numero}), confirme na fonte oficial`;
    } else {
      el.faixaSub.textContent = `${d.orgao.sigla} ${bol.numero}, coleta ${periodoTexto(bol.coleta_inicio, bol.coleta_fim)}`;
    }
  }

  function detectarEstadoDoCentro() {
    if (!app.mapa || !app.pontos.length) return;
    const c = app.mapa.getCenter();
    let melhorUf = app.ufAtual;
    let menorD = Infinity;
    for (const p of app.pontos) {
      const d = distKm(c.lat, c.lng, p.lat, p.lon);
      if (d < menorD) {
        menorD = d;
        melhorUf = p.uf;
      }
    }
    if (melhorUf !== app.ufAtual) {
      atualizarFaixaEstado(melhorUf);
    }
  }

  // Aceita o ponto com o trecho exato (como a pessoa digitou) ou com todas as palavras, em qualquer ordem.
  // Devolve null quando so ha palavras ignoradas e nenhum trecho exato: vale a lista inicial.
  function buscarPontos(termo) {
    const palavras = termo.split(/[^a-z0-9]+/).filter(Boolean);
    const uteis = palavras.filter((w) => !PALAVRAS_IGNORADAS.has(w));
    const achados = [];
    for (const p of app.pontos) {
      const texto = normalizar(`${p.praia} ${p.referencia} ${p.municipio} ${p.uf} ${p.id}`);
      if (texto.includes(termo)) {
        achados.push({ p, ordem: 0 });
      } else if (uteis.length && uteis.every((w) => texto.includes(w))) {
        const inicios = texto.split(/[^a-z0-9]+/);
        achados.push({ p, ordem: uteis.every((w) => inicios.some((i) => i.startsWith(w))) ? 1 : 2 });
      }
    }
    if (!achados.length && palavras.length && !uteis.length) return null;
    return achados.sort((a, b) => a.ordem - b.ordem).slice(0, 6).map((x) => x.p);
  }

  function calcularSugestoes() {
    const termo = normalizar(app.busca);
    let lista = termo ? buscarPontos(termo) : null;
    if (!lista) {
      if (app.gps) {
        lista = app.pontos
          .map((p) => ({ p, d: distKm(app.gps.lat, app.gps.lon, p.lat, p.lon) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .map((x) => x.p);
      } else {
        const doEstado = app.pontos.filter((p) => p.uf === app.ufAtual);
        const impsEstado = doEstado.filter((p) => p.status === "impropria");
        const demaisEstado = doEstado.filter((p) => p.status !== "impropria");
        lista = [...impsEstado, ...demaisEstado].slice(0, 6);
      }
    }
    app.sugestoesAtuais = lista;
    app.sugIndex = -1;
    renderizarSugestoes();
  }

  function renderizarSugestoes() {
    const linhaLocal = temLinhaLocal()
      ? `<li id="sug-local" class="sug-item sug-local" role="option" aria-selected="${app.sugIndex === IDX_LOCAL}">${SVG_MIRA} Usar minha localização</li>`
      : "";
    const praias = app.sugestoesAtuais
      .map((p, idx) => {
        const st = metaDoPonto(p);
        const inner = st.svg === "?" ? "?" : st.svg;
        const sel = idx === app.sugIndex ? ' aria-selected="true"' : ' aria-selected="false"';
        return `<li id="sug-${idx}" class="sug-item" role="option" data-idx="${idx}"${sel}>
          <span class="mini-forma ${st.miniCls}" aria-hidden="true">${inner}</span>
          <span class="sug-textos">
            <span class="sug-titulo">${escapar(p.praia)}</span>
            <span class="sug-meta">${alertaDoPonto(p) ? "<strong>Evite o mar</strong>, " : ""}${escapar(localTexto(p))}/${escapar(p.uf)}</span>
          </span>
        </li>`;
      })
      .join("");
    el.listaSugestoes.innerHTML = linhaLocal + praias || `<li class="sug-vazio">Nenhuma praia encontrada</li>`;
    el.listaSugestoes.hidden = false;
    el.campoBusca.setAttribute("aria-expanded", "true");

    const sel = el.listaSugestoes.querySelector('[aria-selected="true"]');
    if (sel) {
      el.campoBusca.setAttribute("aria-activedescendant", sel.id);
      sel.scrollIntoView({ block: "nearest" });
    } else {
      el.campoBusca.removeAttribute("aria-activedescendant");
    }
  }

  function temLinhaLocal() {
    return !normalizar(app.busca);
  }

  function moverSelecao(passo) {
    const extra = temLinhaLocal() ? 1 : 0;
    const total = app.sugestoesAtuais.length + extra;
    if (!total) return;
    const atual = app.sugIndex === IDX_LOCAL ? 0 : app.sugIndex < 0 ? -1 : app.sugIndex + extra;
    const novo = Math.max(0, Math.min(atual + passo, total - 1));
    app.sugIndex = extra && novo === 0 ? IDX_LOCAL : novo - extra;
    renderizarSugestoes();
  }

  function definirBusca(texto) {
    app.busca = texto;
    if (el.campoBusca.value !== texto) el.campoBusca.value = texto;
    el.btnLimparBusca.setAttribute("aria-label", texto ? "Limpar busca" : "Fechar busca");
  }

  function abrirBusca() {
    el.linhaTopo.classList.add("aberta");
    el.painel.classList.add("busca-aberta");
    el.campoBusca.placeholder = BUSCA_ABERTA;
    el.btnLimparBusca.hidden = false;
    definirBusca(el.campoBusca.value);
    calcularSugestoes();
  }

  // Volta a busca ao repouso. Tira o foco do campo para um novo toque reabrir a lista.
  function fecharSugestoes() {
    el.listaSugestoes.hidden = true;
    el.campoBusca.setAttribute("aria-expanded", "false");
    el.campoBusca.removeAttribute("aria-activedescendant");
    app.sugIndex = -1;
    definirBusca("");
    el.campoBusca.blur();
    el.campoBusca.placeholder = BUSCA_REPOUSO;
    el.btnLimparBusca.hidden = true;
    el.linhaTopo.classList.remove("aberta");
    el.painel.classList.remove("busca-aberta");
  }

  function usarMinhaLocalizacao() {
    fecharSugestoes();
    ativarPertoDeMim();
  }

  function aplicarFiltro(filtro) {
    app.filtro = filtro;
    for (const btn of el.pilulas) {
      const ativa = btn.dataset.filtro === filtro;
      btn.classList.toggle("ativa", ativa);
      btn.setAttribute("aria-pressed", String(ativa));
    }
    atualizarMarcadores();
  }

  // Cada toque pede uma posicao nova. Enquanto uma busca esta em andamento, novos toques nao abrem outra
  // (o limite de 15 s evita que um pedido de permissao ignorado trave o botao).
  function ativarPertoDeMim() {
    if (!navigator.geolocation) {
      mostrarToast("Seu navegador não oferece localização");
      return;
    }
    mostrarToast("Buscando sua posição...");
    const agora = Date.now();
    if (app.gpsPedido && agora - app.gpsPedido < 15000) return;
    app.gpsPedido = agora;
    fecharPerto();

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (app.gpsPedido !== agora) return;
        app.gpsPedido = 0;
        app.gps = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (app.mapa && window.L) mostrarUsuario();
        responderMaisProxima(app.gps.lat, app.gps.lon);
      },
      () => {
        if (app.gpsPedido !== agora) return;
        app.gpsPedido = 0;
        const tinhaPosicao = Boolean(app.gps);
        // A posicao antiga sai do mapa e da busca para nao passar por atual
        app.gps = null;
        if (app.mkUsuario) app.mkUsuario.remove();
        app.mkUsuario = null;
        mostrarPerto({
          situacao: tinhaPosicao
            ? "Não foi possível atualizar sua posição"
            : "Permissão de localização negada ou indisponível"
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 }
    );
  }

  function mostrarUsuario() {
    if (app.mkUsuario) app.mkUsuario.remove();
    app.mkUsuario = window.L.marker([app.gps.lat, app.gps.lon], {
      icon: window.L.divIcon({
        className: "",
        html: `<div class="mk-usuario" aria-label="Sua localização"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      }),
      zIndexOffset: 2000,
      interactive: false
    }).addTo(app.mapa);
  }

  function responderMaisProxima(lat, lon) {
    if (!app.pontos.length) return;
    // Ponto com alerta para evitar o mar nunca e sugerido como praia mais perto
    const semAlerta = app.pontos.filter((p) => !alertaDoPonto(p));
    if (!semAlerta.length) {
      mostrarPerto({ situacao: "Nenhum ponto sem alerta no mapa" });
      return;
    }
    const top3 = semAlerta
      .map((p) => ({ p, d: distKm(lat, lon, p.lat, p.lon) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    const { p, d } = top3[0];
    const st = STATUS_META[p.status] || STATUS_META.sem_dado;
    const situacao = obterEstadoDoPonto(p).vencido
      ? `Boletim vencido. Último resultado: ${st.curto.toLowerCase()}`
      : st.label;
    mostrarPerto({
      rotulo: `${semAlerta.length < app.pontos.length ? "Mais próxima sem alerta" : "Mais próxima"}, a ${d.toFixed(1).replace(".", ",")} km`,
      nome: p.praia,
      situacao,
      ponto: p
    });
    // Depois da resposta, para o enquadramento descontar a area que ela ocupa
    if (app.mapa) enquadrarPontos([[lat, lon], ...top3.map((x) => [x.p.lat, x.p.lon])], { maxZoom: 15 });
  }

  function abrirModal(qual) {
    fecharSugestoes();
    el.backdrop.hidden = false;
    el.folhaEstados.hidden = qual !== "estados";
    el.folhaSobre.hidden = qual !== "sobre";
    el.faixaEstado.setAttribute("aria-expanded", String(qual === "estados"));
  }

  function fecharModais() {
    el.backdrop.hidden = true;
    el.folhaEstados.hidden = true;
    el.folhaSobre.hidden = true;
    el.faixaEstado.setAttribute("aria-expanded", "false");
  }

  function renderizarModalEstados() {
    const cards = [];
    for (const [uf, est] of app.estados.entries()) {
      const d = est.dados;
      const bol = d.boletim;
      const ativoCls = uf === app.ufAtual ? " ativo" : "";
      const vencCls = est.vencido ? " vencido" : "";
      const evite = textoEvite(uf);
      const statusVal = est.vencido ? "Boletim vencido" : "Em dia";
      const linkFonte = escapar(bol.pdf_url || d.orgao.portal_url);
      cards.push(`
        <div class="estado-card${ativoCls}${vencCls}" data-escolher-uf="${escapar(uf)}" role="button" tabindex="0">
          <div class="estado-card-topo">
            <strong>${escapar(d.estado)} (${escapar(d.orgao.sigla)})</strong>
            <span>${d.resumo.impropria} de ${d.resumo.total} impróprias</span>
          </div>
          ${evite ? `<span class="texto-evite">${evite}</span>` : ""}
          <span class="estado-card-meta">${escapar(bol.numero)}, coleta ${escapar(periodoTexto(bol.coleta_inicio, bol.coleta_fim))} - ${statusVal}</span>
          <a class="estado-card-link" href="${linkFonte}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Abrir fonte oficial</a>
        </div>
      `);
    }
    el.listaEstadosModal.innerHTML = cards.join("");
    const breve = app.catalogo.em_breve || [];
    el.estadosEmBreve.textContent = breve.length ? `Em breve: ${breve.join(", ")}.` : "";
  }

  function renderizarSobre() {
    const blocosEstados = [];
    for (const [, est] of app.estados.entries()) {
      const d = est.dados;
      const bol = d.boletim;
      const link = escapar(bol.pdf_url || d.orgao.portal_url);
      blocosEstados.push(`
        <h3>${escapar(d.estado)} - ${escapar(d.orgao.sigla)}</h3>
        <p>${escapar(d.orgao.nome)} (${escapar(d.orgao.coordenadoria)}). Boletim ${escapar(bol.numero)}, coleta ${escapar(periodoTexto(bol.coleta_inicio, bol.coleta_fim))}.
        <a href="${link}" target="_blank" rel="noopener noreferrer">Abrir boletim oficial</a>.</p>
        <p>${escapar(d.notas.regra_restricao_oficial)}</p>
        <p>${escapar(d.notas.aviso_coordenadas)}</p>
      `);
    }

    el.sobreConteudo.innerHTML = `
      <h3>Como ler os símbolos</h3>
      <div class="legenda-sobre">
        <div class="legenda-sobre-item"><span class="mini-forma mini-evite" aria-hidden="true">${SVG_EVITE}</span> Triângulo escuro: órgão público recomenda evitar o mar</div>
        <div class="legenda-sobre-item"><span class="mini-forma mini-prop" aria-hidden="true">${SVG_CHECK}</span> Círculo azul: ponto próprio para banho</div>
        <div class="legenda-sobre-item"><span class="mini-forma mini-imp" aria-hidden="true">${SVG_CROSS}</span> Losango vermelho: ponto impróprio para banho</div>
        <div class="legenda-sobre-item"><span class="mini-forma mini-sem" aria-hidden="true">?</span> Quadrado cinza: sem dado recente</div>
      </div>
      <p>Quando o boletim de um estado passa da data prevista de atualização, ou completa mais de 10 dias da publicação, os marcadores daquele estado aparecem vazados (fundo branco com contorno colorido) como alerta visual.</p>

      <h3>Alertas de óleo</h3>
      <p>O boletim avalia a qualidade microbiológica da água e não investiga resíduos de óleo. Por isso, um ponto pode ter resultado próprio no boletim e, ao mesmo tempo, recomendação de órgão público para evitar o mar. O alerta só sai do mapa com novo comunicado do órgão.</p>

      <h3>Critério federal (Resolução CONAMA nº 274/2000)</h3>
      <p>As águas para recreação de contato primário são classificadas como próprias ou impróprias conforme a concentração de bactérias indicadoras nas cinco semanas anteriores e eventos como esgoto, óleo, resíduos ou floração de algas.</p>

      <div class="box-chuva">
        <strong>Atenção após chuvas fortes:</strong> evite o banho de mar nas 24 horas seguintes a chuvas intensas e perto de galerias pluviais ou desembocaduras de rios. É uma orientação geral de saúde ambiental, que não consta nos boletins da SUDEMA e do IMA-AL.
      </div>

      ${blocosEstados.join("")}

      <h3>Aviso de responsabilidade</h3>
      <p>Iniciativa independente e gratuita de utilidade pública, sem vínculo com os órgãos ambientais. Reproduz informações oficiais com link para a fonte e não substitui a sinalização nas praias nem orientações de guarda-vidas.</p>
    `;
  }

  function voarParaEstado(uf) {
    const est = app.estados.get(uf);
    if (!est) return;
    fecharModais();
    fecharFicha(false);
    salvarUfLocal(uf);
    atualizarFaixaEstado(uf);
    if (app.mapa) {
      enquadrarPontos(coordsDoEstado(est), { animate: true });
    }
  }

  function inicializarMapa(ufInicial) {
    if (!window.L) {
      el.mapaErro.hidden = false;
      return;
    }
    const L = window.L;
    const estIni = app.estados.get(ufInicial) || app.estados.values().next().value;
    const mapa = L.map(el.mapaContainer, {
      center: estIni.meta.centro,
      zoom: estIni.meta.zoom,
      zoomControl: false,
      attributionControl: true
    });

    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(mapa);

    tiles.on("tileerror", () => {
      // Silencioso em falhas pontuais de bloco
    });

    app.mapa = mapa;
    app.camadaRaios = L.layerGroup().addTo(mapa);
    app.camadaPontos = L.layerGroup().addTo(mapa);

    mapa.on("click", () => {
      fecharSugestoes();
      fecharFicha(false);
    });
    mapa.on("zoomend", atualizarMarcadores);
    mapa.on("moveend", detectarEstadoDoCentro);

    enquadrarPontos(coordsDoEstado(estIni), { animate: false });
    atualizarMarcadores();
  }

  // Altura do que esta no rodape do celular (faixa ou ficha): o credito do mapa fica sempre acima
  function medirRodape() {
    const alvo = el.ficha.hidden ? el.faixaEstado : el.ficha;
    document.documentElement.style.setProperty("--rodape", `${alvo.offsetHeight}px`);
  }

  function conectarEventos() {
    if (window.visualViewport) {
      const medirAltura = () =>
        document.documentElement.style.setProperty("--altura-visivel", `${Math.round(window.visualViewport.height)}px`);
      window.visualViewport.addEventListener("resize", medirAltura);
      medirAltura();
    }

    if (window.ResizeObserver) {
      const obs = new ResizeObserver(medirRodape);
      obs.observe(el.faixaEstado);
      obs.observe(el.ficha);
    }

    el.campoBusca.addEventListener("focus", abrirBusca);
    el.campoBusca.addEventListener("input", () => {
      definirBusca(el.campoBusca.value);
      calcularSugestoes();
    });
    el.campoBusca.parentElement.addEventListener("click", (ev) => {
      if (!ev.target.closest("button")) el.campoBusca.focus();
    });

    el.campoBusca.addEventListener("keydown", (ev) => {
      if (el.listaSugestoes.hidden) return;
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        moverSelecao(1);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        moverSelecao(-1);
      } else if (ev.key === "Enter" && app.sugIndex === IDX_LOCAL) {
        ev.preventDefault();
        usarMinhaLocalizacao();
      } else if (ev.key === "Enter" && app.sugestoesAtuais.length) {
        ev.preventDefault();
        const escolhido = app.sugestoesAtuais[app.sugIndex >= 0 ? app.sugIndex : 0];
        if (escolhido) focarEAbrirPonto(escolhido, true);
      } else if (ev.key === "Escape") {
        fecharSugestoes();
      }
    });

    el.btnLimparBusca.addEventListener("click", () => {
      if (!app.busca) {
        fecharSugestoes();
        return;
      }
      definirBusca("");
      calcularSugestoes();
      el.campoBusca.focus();
    });
    // Saida pelo teclado: Tab para fora da busca tambem recolhe
    document.addEventListener("keyup", (ev) => {
      if (ev.key !== "Tab" || !el.linhaTopo.classList.contains("aberta")) return;
      if (!el.linhaTopo.contains(document.activeElement)) fecharSugestoes();
    });

    el.listaSugestoes.addEventListener("click", (ev) => {
      const li = ev.target.closest(".sug-item");
      if (!li) return;
      if (li.classList.contains("sug-local")) {
        usarMinhaLocalizacao();
        return;
      }
      const p = app.sugestoesAtuais[Number(li.dataset.idx)];
      if (p) focarEAbrirPonto(p, true);
    });

    for (const btn of el.pilulas) {
      btn.addEventListener("click", () => aplicarFiltro(btn.dataset.filtro));
    }

    el.btnGps.addEventListener("click", ativarPertoDeMim);
    el.pertoVer.addEventListener("click", () => {
      if (!app.pontoPerto) return;
      focarEAbrirPonto(app.pontoPerto, true);
      el.fichaFechar.focus(); // no celular o botao some com a ficha aberta
    });
    el.pertoFechar.addEventListener("click", () => {
      fecharPerto();
      el.btnGps.focus();
    });
    el.btnZoomIn.addEventListener("click", () => { if (app.mapa) app.mapa.zoomIn(); });
    el.btnZoomOut.addEventListener("click", () => { if (app.mapa) app.mapa.zoomOut(); });
    el.fichaFechar.addEventListener("click", () => fecharFicha(false));
    el.fichaCompartilhar.addEventListener("click", () => {
      if (app.pontoAberto) compartilharPonto(app.pontoAberto);
    });

    el.faixaEstado.addEventListener("click", () => {
      renderizarModalEstados();
      abrirModal("estados");
    });

    el.btnSobre.addEventListener("click", () => abrirModal("sobre"));
    el.backdrop.addEventListener("click", fecharModais);
    for (const b of document.querySelectorAll("[data-fechar-modal]")) {
      b.addEventListener("click", fecharModais);
    }

    el.listaEstadosModal.addEventListener("click", (ev) => {
      const card = ev.target.closest("[data-escolher-uf]");
      if (card) voarParaEstado(card.dataset.escolherUf);
    });
    el.listaEstadosModal.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        const card = ev.target.closest("[data-escolher-uf]");
        if (card) {
          ev.preventDefault();
          voarParaEstado(card.dataset.escolherUf);
        }
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        fecharSugestoes();
        fecharModais();
        fecharFicha(false);
      }
    });

    window.addEventListener("popstate", () => {
      const params = lerParamsUrl();
      if (params.ponto) {
        const p = pontoPorId(params.ponto);
        if (p) focarEAbrirPonto(p, false);
      } else {
        fecharFicha(true);
      }
    });
  }

  async function iniciar() {
    conectarEventos();
    try {
      const resp = await fetch("dados/estados.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      app.catalogo = await resp.json();

      const ativos = app.catalogo.estados.filter((e) => e.ativo);
      const carregados = await Promise.all(
        ativos.map(async (meta) => {
          const r = await fetch(meta.arquivo, { cache: "no-store" });
          if (!r.ok) throw new Error(`Erro ao ler ${meta.arquivo}`);
          const dados = await r.json();
          const val = avaliarValidade(dados.boletim);
          return { meta, dados, vencido: val.vencido, diasEmissao: val.diasEmissao };
        })
      );

      // Sem o arquivo de alertas o mapa poderia mostrar como propria uma praia com alerta: nesse caso, nao abre
      const respAlertas = await fetch("dados/alertas.json", { cache: "no-store" });
      if (!respAlertas.ok) throw new Error("Erro ao ler alertas");
      app.alertas = (await respAlertas.json()).alertas;

      let temSemDado = false;
      for (const item of carregados) {
        app.estados.set(item.meta.uf, item);
        for (const pt of item.dados.pontos) {
          app.pontos.push(pt);
          if (pt.status === "sem_dado") temSemDado = true;
        }
      }
      el.pilulaSemDado.hidden = !temSemDado;
      el.pilulaEvite.hidden = !app.pontos.some(alertaDoPonto);

      const params = lerParamsUrl();
      const pontoLink = params.ponto ? pontoPorId(params.ponto) : null;
      const ufSalva = lerUfLocal();
      const ufInicial =
        (pontoLink && pontoLink.uf) ||
        (app.estados.has(params.uf) && params.uf) ||
        (app.estados.has(ufSalva) && ufSalva) ||
        app.catalogo.padrao;

      atualizarFaixaEstado(ufInicial);
      renderizarSobre();
      inicializarMapa(ufInicial);

      if (pontoLink) {
        focarEAbrirPonto(pontoLink, false);
      }
    } catch {
      el.faixaTitulo.textContent = "Erro ao carregar dados";
      el.faixaSub.textContent = "Verifique sua conexão e tente novamente";
    }
  }

  iniciar();
})();
