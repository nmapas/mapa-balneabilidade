(function () {
  "use strict";

  const LEAFLET_VERSION = "1.9.4";
  const LEAFLET_CSS_URLS = [
    `https://cdn.jsdelivr.net/npm/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`,
    `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`
  ];
  const LEAFLET_JS_URLS = [
    `https://cdn.jsdelivr.net/npm/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`,
    `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`
  ];

  const STATUS_INFO = {
    propria: { label: "Própria", icone: "✓", cls: "propria" },
    impropria: { label: "Imprópria", icone: "✕", cls: "impropria" },
    sem_dado: { label: "Sem dado", icone: "?", cls: "sem_dado" }
  };

  const estadoApp = {
    catalogo: null,
    estadoMeta: null,
    dados: null,
    filtro: "todas",
    busca: "",
    aba: "lista",
    gps: null,
    pontoDestaque: null,
    leafletPronto: false,
    leafletCarregando: null,
    mapa: null,
    camadaPontos: null,
    camadaRaios: null,
    marcadoresPorId: new Map(),
    pontoAberto: null
  };

  const el = {
    seletorEstado: document.getElementById("seletor-estado"),
    resumoBoletim: document.getElementById("resumo-boletim"),
    bannerValidade: document.getElementById("banner-validade"),
    abaLista: document.getElementById("aba-lista"),
    abaMapa: document.getElementById("aba-mapa"),
    painelLista: document.getElementById("painel-lista"),
    painelMapa: document.getElementById("painel-mapa"),
    mapaStatus: document.getElementById("mapa-status"),
    mapaContainer: document.getElementById("mapa-container"),
    legSem: document.getElementById("leg-sem"),
    btnGps: document.getElementById("btn-gps"),
    campoBusca: document.getElementById("campo-busca"),
    btnLimparBusca: document.getElementById("btn-limpar-busca"),
    pilulas: Array.from(document.querySelectorAll(".pilula")),
    pilulaSemDado: document.getElementById("pilula-sem-dado"),
    cntTodas: document.getElementById("cnt-todas"),
    cntImp: document.getElementById("cnt-imp"),
    cntProp: document.getElementById("cnt-prop"),
    cntSem: document.getElementById("cnt-sem"),
    avisoLink: document.getElementById("aviso-link"),
    listaConteudo: document.getElementById("lista-conteudo"),
    ficha: document.getElementById("ficha-ponto"),
    fichaSelo: document.getElementById("ficha-selo"),
    fichaTitulo: document.getElementById("ficha-titulo"),
    fichaLocal: document.getElementById("ficha-local"),
    fichaRef: document.getElementById("ficha-ref"),
    fichaAlertaRaio: document.getElementById("ficha-alerta-raio"),
    fichaMeta: document.getElementById("ficha-meta"),
    fichaPdf: document.getElementById("ficha-pdf"),
    fichaRota: document.getElementById("ficha-rota"),
    fichaCompartilhar: document.getElementById("ficha-compartilhar"),
    fichaFechar: document.getElementById("ficha-fechar"),
    sobreConteudo: document.getElementById("sobre-conteudo"),
    toast: document.getElementById("toast")
  };

  function normalizarTexto(txt) {
    return (txt || "")
      .toString()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function escaparHtml(txt) {
    const div = document.createElement("div");
    div.textContent = txt == null ? "" : String(txt);
    return div.innerHTML;
  }

  function formatarDataBr(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
    const [a, m, d] = iso.split("-");
    return `${d}/${m}/${a}`;
  }

  function formatarPeriodo(ini, fim) {
    if (!ini && !fim) return "";
    if (ini === fim) return formatarDataBr(ini);
    if (ini && fim && ini.slice(0, 7) === fim.slice(0, 7)) {
      return `${ini.slice(8, 10)} a ${formatarDataBr(fim)}`;
    }
    return `${formatarDataBr(ini)} a ${formatarDataBr(fim)}`;
  }

  function distanciaKm(lat1, lon1, lat2, lon2) {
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

  function formatarDistancia(km) {
    if (km < 1) return `${Math.round(km * 1000)} m`;
    return `${km.toFixed(1).replace(".", ",")} km`;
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

  function lerParametrosUrl() {
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return {
      uf: (q.get("uf") || h.get("uf") || "").toUpperCase(),
      ponto: (q.get("ponto") || h.get("ponto") || "").toUpperCase()
    };
  }

  function montarUrlCompartilhamento(ponto) {
    const base = window.location.origin + window.location.pathname;
    return `${base}#uf=${encodeURIComponent(ponto.uf)}&ponto=${encodeURIComponent(ponto.id)}`;
  }

  async function compartilharPonto(ponto) {
    const st = STATUS_INFO[ponto.status] || STATUS_INFO.sem_dado;
    const url = montarUrlCompartilhamento(ponto);
    const bol = estadoApp.dados.boletim;
    const texto = `${ponto.praia} (${ponto.municipio}/${ponto.uf}) - ${st.label}. Ref.: ${ponto.referencia}. Fonte: ${estadoApp.dados.orgao.sigla} ${bol.numero}.`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `Balneabilidade: ${ponto.praia}`, text: texto, url });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${texto} ${url}`);
      mostrarToast("Link copiado para compartilhar");
    } catch {
      mostrarToast("Copie o endereço da barra do navegador");
    }
  }

  function verificarValidade(boletim) {
    const hoje = new Date();
    const hojeUtc = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const limiteAlerta = Number(boletim.validade_dias_alerta || 10);

    let diasDesdeEmissao = 0;
    if (boletim.emissao) {
      const [ae, me, de] = boletim.emissao.split("-").map(Number);
      diasDesdeEmissao = Math.floor((hojeUtc - Date.UTC(ae, me - 1, de)) / 86400000);
    }

    let diasAposProximo = -1;
    if (boletim.proximo_boletim) {
      const [ap, mp, dp] = boletim.proximo_boletim.split("-").map(Number);
      diasAposProximo = Math.floor((hojeUtc - Date.UTC(ap, mp - 1, dp)) / 86400000);
    }

    if (diasDesdeEmissao > limiteAlerta) {
      el.bannerValidade.className = "banner-validade critico";
      el.bannerValidade.textContent = `Boletim desatualizado: emitido há ${diasDesdeEmissao} dias. Confirme a situação atual no PDF oficial do órgão ambiental.`;
      el.bannerValidade.hidden = false;
    } else if (diasAposProximo > 0) {
      el.bannerValidade.className = "banner-validade";
      el.bannerValidade.textContent = `Boletim vencido: a nova edição estava prevista para ${formatarDataBr(boletim.proximo_boletim)}. Confirme no PDF oficial antes do banho.`;
      el.bannerValidade.hidden = false;
    } else {
      el.bannerValidade.hidden = true;
    }
  }

  function preencherSeletorEstados() {
    el.seletorEstado.innerHTML = "";
    for (const st of estadoApp.catalogo.estados) {
      const opt = document.createElement("option");
      opt.value = st.uf;
      opt.textContent = `${st.nome} - ${st.orgao}`;
      if (estadoApp.estadoMeta && st.uf === estadoApp.estadoMeta.uf) opt.selected = true;
      el.seletorEstado.appendChild(opt);
    }
    for (const breve of estadoApp.catalogo.em_breve || []) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.disabled = true;
      opt.textContent = `${breve} (em breve)`;
      el.seletorEstado.appendChild(opt);
    }
  }

  function renderizarCabecalho() {
    const d = estadoApp.dados;
    const bol = d.boletim;
    const periodo = formatarPeriodo(bol.coleta_inicio, bol.coleta_fim);
    const prox = bol.proximo_boletim ? ` - Próximo previsto: ${formatarDataBr(bol.proximo_boletim)}` : "";
    const urlPdf = escaparHtml(bol.pdf_url || d.orgao.portal_url);
    el.resumoBoletim.innerHTML =
      `Relatório ${escaparHtml(bol.numero)} - Coleta ${escaparHtml(periodo)}${escaparHtml(prox)} - ` +
      `<a href="${urlPdf}" target="_blank" rel="noopener noreferrer">PDF oficial</a>`;

    verificarValidade(bol);

    el.cntTodas.textContent = d.resumo.total;
    el.cntImp.textContent = d.resumo.impropria;
    el.cntProp.textContent = d.resumo.propria;
    el.cntSem.textContent = d.resumo.sem_dado;
    const temSem = d.resumo.sem_dado > 0;
    el.pilulaSemDado.hidden = !temSem;
    el.legSem.hidden = !temSem;
  }

  function renderizarSobre() {
    const d = estadoApp.dados;
    const org = d.orgao;
    const bol = d.boletim;
    const notas = d.notas;
    el.sobreConteudo.innerHTML = `
      <h3>Fonte oficial</h3>
      <p>${escaparHtml(org.nome)} (${escaparHtml(org.sigla)}), ${escaparHtml(org.coordenadoria)}. Relatório ${escaparHtml(bol.numero)}, emitido em ${escaparHtml(formatarDataBr(bol.emissao))}.
      <a href="${escaparHtml(bol.pdf_url)}" target="_blank" rel="noopener noreferrer">Abrir PDF oficial</a> |
      <a href="${escaparHtml(org.portal_url)}" target="_blank" rel="noopener noreferrer">Portal de balneabilidade</a>.</p>
      <p>Denúncias de esgoto irregular ou resíduos: Ouvidoria ${escaparHtml(org.sigla)} pelo telefone ${escaparHtml(org.ouvidoria_telefone)} ou e-mail ${escaparHtml(org.ouvidoria_email)}.</p>

      <h3>Regra da faixa de 100 metros</h3>
      <p>${escaparHtml(notas.regra_restricao_oficial)}</p>

      <h3>Critério federal (Resolução CONAMA nº 274/2000)</h3>
      <p>As águas são classificadas como próprias (excelente, muito boa ou satisfatória) ou impróprias, conforme a presença de indicadores fecais nas cinco semanas anteriores e eventos como extravasamento de esgoto, óleo, resíduos ou floração de algas.</p>

      <div class="box-chuva">
        <strong>Atenção à chuva:</strong> ${escaparHtml(notas.aviso_chuva_geral)}
      </div>

      <h3>Posição dos pontos no mapa</h3>
      <p>${escaparHtml(notas.aviso_coordenadas)}</p>

      <h3>Aviso de responsabilidade</h3>
      <p>${escaparHtml(notas.aviso_responsabilidade)}</p>
    `;
  }

  function pontosFiltrados() {
    const termo = normalizarTexto(estadoApp.busca);
    let lista = estadoApp.dados.pontos.map((p) => {
      const dist = estadoApp.gps ? distanciaKm(estadoApp.gps.lat, estadoApp.gps.lon, p.lat, p.lon) : null;
      return { ...p, distKm: dist };
    });

    if (estadoApp.filtro !== "todas") {
      lista = lista.filter((p) => p.status === estadoApp.filtro);
    }

    if (termo) {
      lista = lista.filter((p) => {
        const alvo = normalizarTexto(`${p.praia} ${p.municipio} ${p.referencia} ${p.id}`);
        return alvo.includes(termo);
      });
    }

    if (estadoApp.gps) {
      lista.sort((a, b) => a.distKm - b.distKm);
    } else {
      lista.sort((a, b) => a.ordem - b.ordem);
    }
    return lista;
  }

  function criarHtmlCard(p) {
    const st = STATUS_INFO[p.status] || STATUS_INFO.sem_dado;
    const destacado = estadoApp.pontoDestaque === p.id ? " destacado" : "";
    const impCls = p.status === "impropria" ? " impropria" : "";
    const distHtml = p.distKm != null ? `<span class="card-dist">${formatarDistancia(p.distKm)}</span>` : "";
    const subLocal = estadoApp.gps ? `${escaparHtml(p.municipio)} - ${escaparHtml(p.referencia)}` : escaparHtml(p.referencia);
    const avisoRaio = p.status === "impropria"
      ? `<p class="card-aviso-raio">Restrição de 100 m para cada lado deste ponto</p>`
      : "";

    return `
      <article class="card${impCls}${destacado}" data-id="${escaparHtml(p.id)}">
        <div class="card-topo">
          <div>
            <h3 class="card-praia">${escaparHtml(p.praia)}</h3>
            <p class="card-ref">${subLocal}</p>
          </div>
          <span class="selo ${st.cls}"><span aria-hidden="true">${st.icone}</span> ${st.label}</span>
        </div>
        ${avisoRaio}
        ${distHtml}
        <div class="card-acoes">
          <button class="btn-card" data-acao="mapa" data-id="${escaparHtml(p.id)}" type="button">Ver no mapa</button>
          <button class="btn-card" data-acao="compartilhar" data-id="${escaparHtml(p.id)}" type="button">Compartilhar</button>
        </div>
      </article>
    `;
  }

  function renderizarLista() {
    const lista = pontosFiltrados();
    if (!lista.length) {
      el.listaConteudo.innerHTML = `<p class="estado-vazio">Nenhum ponto encontrado para o filtro atual.</p>`;
      return;
    }

    if (estadoApp.gps) {
      el.listaConteudo.innerHTML = `
        <section class="grupo-municipio">
          <h2 class="grupo-titulo">
            <span>Ordenado por proximidade</span>
            <span class="grupo-contagem">${lista.length} ponto${lista.length > 1 ? "s" : ""}</span>
          </h2>
          <div class="grade-cards">${lista.map(criarHtmlCard).join("")}</div>
        </section>
      `;
      return;
    }

    const grupos = new Map();
    for (const p of lista) {
      if (!grupos.has(p.municipio)) grupos.set(p.municipio, []);
      grupos.get(p.municipio).push(p);
    }

    let html = "";
    for (const [mun, pts] of grupos.entries()) {
      const imp = pts.filter((x) => x.status === "impropria").length;
      const resumo = imp > 0
        ? `${pts.length} ponto${pts.length > 1 ? "s" : ""} - ${imp} impróprio${imp > 1 ? "s" : ""}`
        : `${pts.length} ponto${pts.length > 1 ? "s" : ""}`;
      html += `
        <section class="grupo-municipio">
          <h2 class="grupo-titulo">
            <span>${escaparHtml(mun)}</span>
            <span class="grupo-contagem">${resumo}</span>
          </h2>
          <div class="grade-cards">${pts.map(criarHtmlCard).join("")}</div>
        </section>
      `;
    }
    el.listaConteudo.innerHTML = html;
  }

  function carregarCssComFallback(urls) {
    return new Promise((resolve, reject) => {
      let i = 0;
      const tentar = () => {
        if (i >= urls.length) {
          reject(new Error("Falha ao carregar estilo do mapa"));
          return;
        }
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = urls[i++];
        link.onload = () => resolve();
        link.onerror = () => {
          link.remove();
          tentar();
        };
        document.head.appendChild(link);
      };
      tentar();
    });
  }

  function carregarScriptComFallback(urls) {
    return new Promise((resolve, reject) => {
      let i = 0;
      const tentar = () => {
        if (i >= urls.length) {
          reject(new Error("Falha ao carregar script do mapa"));
          return;
        }
        const sc = document.createElement("script");
        sc.src = urls[i++];
        sc.async = true;
        sc.onload = () => resolve();
        sc.onerror = () => {
          sc.remove();
          tentar();
        };
        document.head.appendChild(sc);
      };
      tentar();
    });
  }

  function garantirLeaflet() {
    if (estadoApp.leafletPronto && window.L) return Promise.resolve();
    if (estadoApp.leafletCarregando) return estadoApp.leafletCarregando;

    el.mapaStatus.innerHTML = "<p>Carregando mapa leve...</p>";
    el.mapaStatus.hidden = false;

    estadoApp.leafletCarregando = Promise.all([
      carregarCssComFallback(LEAFLET_CSS_URLS),
      carregarScriptComFallback(LEAFLET_JS_URLS)
    ])
      .then(() => {
        estadoApp.leafletPronto = true;
        el.mapaStatus.hidden = true;
        inicializarMapa();
      })
      .catch(() => {
        estadoApp.leafletCarregando = null;
        el.mapaStatus.innerHTML =
          `<p>Não foi possível carregar o mapa agora (verifique sua conexão).</p>` +
          `<button class="btn-acao btn-primario" type="button" id="btn-voltar-lista">Voltar para a Lista</button>`;
        const btn = document.getElementById("btn-voltar-lista");
        if (btn) btn.addEventListener("click", () => trocarAba("lista"));
        throw new Error("Leaflet indisponivel");
      });

    return estadoApp.leafletCarregando;
  }

  function inicializarMapa() {
    const L = window.L;
    const meta = estadoApp.estadoMeta;
    const mapa = L.map(el.mapaContainer, {
      center: meta.centro,
      zoom: meta.zoom,
      zoomControl: true
    });

    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(mapa);

    let errosTile = 0;
    let avisoTileMostrado = false;
    osm.on("tileerror", () => {
      errosTile += 1;
      if (!avisoTileMostrado && errosTile >= 4) {
        avisoTileMostrado = true;
        mostrarToast("Falha ao carregar o mapa de fundo. Verifique sua conexão.");
      }
    });

    estadoApp.mapa = mapa;
    estadoApp.camadaRaios = L.layerGroup().addTo(mapa);
    estadoApp.camadaPontos = L.layerGroup().addTo(mapa);

    mapa.on("click", () => fecharFicha());
    atualizarCamadaMapa(true);
  }

  function atualizarCamadaMapa(ajustarVisao) {
    if (!estadoApp.mapa || !window.L) return;
    const L = window.L;
    estadoApp.camadaPontos.clearLayers();
    estadoApp.camadaRaios.clearLayers();
    estadoApp.marcadoresPorId.clear();

    const lista = pontosFiltrados();
    const bounds = [];

    for (const p of lista) {
      const st = STATUS_INFO[p.status] || STATUS_INFO.sem_dado;
      if (p.status === "impropria") {
        L.circle([p.lat, p.lon], {
          radius: p.raio_restricao_m || 100,
          color: "#991b1b",
          weight: 1.5,
          fillColor: "#dc2626",
          fillOpacity: 0.25,
          interactive: false
        }).addTo(estadoApp.camadaRaios);
      }

      const tam = p.status === "impropria" ? 30 : 26;
      const icon = L.divIcon({
        className: "",
        html: `<div class="marcador-balne ${st.cls}" title="${escaparHtml(p.praia)} - ${st.label}">${st.icone}</div>`,
        iconSize: [tam, tam],
        iconAnchor: [tam / 2, tam / 2]
      });

      const mk = L.marker([p.lat, p.lon], { icon, title: `${p.praia} (${st.label})` });
      mk.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        abrirFicha(p);
      });
      mk.addTo(estadoApp.camadaPontos);
      estadoApp.marcadoresPorId.set(p.id, mk);
      bounds.push([p.lat, p.lon]);
    }

    if (ajustarVisao && bounds.length) {
      if (bounds.length === 1) {
        estadoApp.mapa.setView(bounds[0], 15);
      } else {
        estadoApp.mapa.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
      }
    }
  }

  function abrirFicha(ponto) {
    estadoApp.pontoAberto = ponto;
    const st = STATUS_INFO[ponto.status] || STATUS_INFO.sem_dado;
    const bol = estadoApp.dados.boletim;

    el.fichaSelo.className = `selo ${st.cls}`;
    el.fichaSelo.innerHTML = `<span aria-hidden="true">${st.icone}</span> ${st.label}`;
    el.fichaTitulo.textContent = ponto.praia;
    el.fichaLocal.textContent = `${ponto.municipio} - ${ponto.uf} (${ponto.id})`;
    el.fichaRef.textContent = `Referência oficial: ${ponto.referencia}`;

    if (ponto.status === "impropria") {
      el.fichaAlertaRaio.textContent = "Atenção: a restrição de banho vale para os 100 metros à direita e à esquerda deste ponto (círculo vermelho no mapa).";
      el.fichaAlertaRaio.hidden = false;
    } else {
      el.fichaAlertaRaio.hidden = true;
    }

    const mapaConfianca = {
      alta: "alta",
      media: "média",
      "média": "média",
      baixa: "baixa",
      oficial: "oficial",
      verificada: "verificada"
    };
    const precisaoTxt = ponto.precisao_coord === "oficial" ? "Posição oficial" : "Posição aproximada";
    const confRaw = (ponto.confianca || "").toString().trim().toLowerCase();
    const confLabel = mapaConfianca[confRaw] || (ponto.confianca ? String(ponto.confianca).trim() : "");
    const posTxt = confLabel && ponto.precisao_coord !== "oficial"
      ? `${precisaoTxt} (confiança ${confLabel})`
      : precisaoTxt;
    el.fichaMeta.textContent =
      `Fonte: ${estadoApp.dados.orgao.sigla} ${bol.numero} - Coleta ${formatarPeriodo(bol.coleta_inicio, bol.coleta_fim)} - ${posTxt}.`;
    el.fichaPdf.href = bol.pdf_url || estadoApp.dados.orgao.portal_url;
    el.fichaRota.href = `https://www.google.com/maps/search/?api=1&query=${ponto.lat},${ponto.lon}`;
    el.ficha.hidden = false;
  }

  function fecharFicha() {
    estadoApp.pontoAberto = null;
    el.ficha.hidden = true;
  }

  async function trocarAba(aba) {
    estadoApp.aba = aba;
    const modoMapa = aba === "mapa";
    el.abaLista.classList.toggle("ativa", !modoMapa);
    el.abaLista.setAttribute("aria-selected", String(!modoMapa));
    el.abaMapa.classList.toggle("ativa", modoMapa);
    el.abaMapa.setAttribute("aria-selected", String(modoMapa));
    el.painelLista.hidden = modoMapa;
    el.painelMapa.hidden = !modoMapa;
    if (!modoMapa) {
      fecharFicha();
      return;
    }
    try {
      await garantirLeaflet();
      setTimeout(() => {
        if (estadoApp.mapa) {
          estadoApp.mapa.invalidateSize();
          atualizarCamadaMapa(false);
        }
      }, 60);
    } catch {
      // Erro ja exibido dentro de mapa-status
    }
  }

  async function focarPontoNoMapa(ponto) {
    if (estadoApp.filtro !== "todas" && estadoApp.filtro !== ponto.status) {
      aplicarFiltro("todas");
    }
    await trocarAba("mapa");
    if (estadoApp.mapa) {
      estadoApp.mapa.setView([ponto.lat, ponto.lon], 16);
      abrirFicha(ponto);
    }
  }

  function aplicarFiltro(filtro) {
    estadoApp.filtro = filtro;
    for (const btn of el.pilulas) {
      btn.classList.toggle("ativa", btn.dataset.filtro === filtro);
    }
    renderizarLista();
    if (estadoApp.mapa) atualizarCamadaMapa(false);
  }

  function alternarGps() {
    if (estadoApp.gps) {
      estadoApp.gps = null;
      el.btnGps.classList.remove("ativo");
      el.btnGps.setAttribute("aria-pressed", "false");
      el.btnGps.textContent = "Perto de mim";
      renderizarLista();
      return;
    }
    if (!navigator.geolocation) {
      mostrarToast("Seu navegador não oferece localização");
      return;
    }
    el.btnGps.textContent = "Localizando...";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        estadoApp.gps = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        el.btnGps.classList.add("ativo");
        el.btnGps.setAttribute("aria-pressed", "true");
        el.btnGps.textContent = "Por distância ✕";
        renderizarLista();
        if (estadoApp.mapa) {
          estadoApp.mapa.setView([estadoApp.gps.lat, estadoApp.gps.lon], 13);
        }
        mostrarToast("Pontos ordenados do mais próximo ao mais distante");
      },
      () => {
        el.btnGps.textContent = "Perto de mim";
        mostrarToast("Permissão de localização negada ou indisponível");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  }

  function destacarDeepLink(codigo) {
    if (!codigo) return;
    const ponto = estadoApp.dados.pontos.find((p) => p.id.toUpperCase() === codigo);
    if (!ponto) return;
    estadoApp.pontoDestaque = ponto.id;
    renderizarLista();
    const st = STATUS_INFO[ponto.status] || STATUS_INFO.sem_dado;
    el.avisoLink.innerHTML =
      `<span><strong>${escaparHtml(ponto.praia)}</strong> (${escaparHtml(ponto.municipio)}): ${st.icone} ${st.label}.</span>` +
      `<button class="btn-card" type="button" id="btn-link-mapa">Ver no mapa</button>`;
    el.avisoLink.hidden = false;
    const btn = document.getElementById("btn-link-mapa");
    if (btn) btn.addEventListener("click", () => focarPontoNoMapa(ponto));
    setTimeout(() => {
      const card = el.listaConteudo.querySelector(`[data-id="${ponto.id}"]`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  }

  async function carregarEstado(uf) {
    const meta = estadoApp.catalogo.estados.find((e) => e.uf === uf) || estadoApp.catalogo.estados[0];
    estadoApp.estadoMeta = meta;
    const resp = await fetch(meta.arquivo, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    estadoApp.dados = await resp.json();
    preencherSeletorEstados();
    renderizarCabecalho();
    renderizarSobre();
    renderizarLista();
    if (estadoApp.mapa) atualizarCamadaMapa(true);
  }

  function conectarEventos() {
    el.abaLista.addEventListener("click", () => trocarAba("lista"));
    el.abaMapa.addEventListener("click", () => trocarAba("mapa"));
    el.btnGps.addEventListener("click", alternarGps);
    el.fichaFechar.addEventListener("click", fecharFicha);
    el.fichaCompartilhar.addEventListener("click", () => {
      if (estadoApp.pontoAberto) compartilharPonto(estadoApp.pontoAberto);
    });

    el.campoBusca.addEventListener("input", () => {
      estadoApp.busca = el.campoBusca.value;
      el.btnLimparBusca.hidden = !estadoApp.busca;
      renderizarLista();
      if (estadoApp.mapa) atualizarCamadaMapa(false);
    });

    el.btnLimparBusca.addEventListener("click", () => {
      estadoApp.busca = "";
      el.campoBusca.value = "";
      el.btnLimparBusca.hidden = true;
      renderizarLista();
      if (estadoApp.mapa) atualizarCamadaMapa(false);
      el.campoBusca.focus();
    });

    for (const btn of el.pilulas) {
      btn.addEventListener("click", () => aplicarFiltro(btn.dataset.filtro));
    }

    el.seletorEstado.addEventListener("change", () => {
      if (el.seletorEstado.value) carregarEstado(el.seletorEstado.value);
    });

    el.listaConteudo.addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-acao]");
      if (!btn) return;
      const id = btn.dataset.id;
      const ponto = estadoApp.dados.pontos.find((p) => p.id === id);
      if (!ponto) return;
      if (btn.dataset.acao === "mapa") {
        focarPontoNoMapa(ponto);
      } else if (btn.dataset.acao === "compartilhar") {
        compartilharPonto(ponto);
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !el.ficha.hidden) fecharFicha();
    });
  }

  async function iniciar() {
    conectarEventos();
    try {
      const resp = await fetch("dados/estados.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      estadoApp.catalogo = await resp.json();
      const params = lerParametrosUrl();
      const ufInicial =
        estadoApp.catalogo.estados.some((e) => e.uf === params.uf)
          ? params.uf
          : estadoApp.catalogo.padrao;
      await carregarEstado(ufInicial);
      if (params.ponto) destacarDeepLink(params.ponto);
    } catch {
      el.resumoBoletim.textContent = "Não foi possível carregar os dados.";
      el.listaConteudo.innerHTML =
        `<p class="estado-vazio">Erro ao ler os arquivos de dados. Se você abriu o arquivo direto do computador, use um servidor local (veja o LEIA-ME.md).</p>`;
    }
  }

  iniciar();
})();
