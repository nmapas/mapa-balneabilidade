# -*- coding: utf-8 -*-
"""Georreferencia e valida os 62 pontos da SUDEMA-PB usando OSM (Overpass + Nominatim) e escala/ancoras do PDF 51/2026."""
import csv
import json
import math
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
# Pasta com os recortes do OSM (coastline.json etc.). Ajustavel pela variavel de ambiente BALNE_OSM_DIR.
OSM_DIR = Path(os.environ.get("BALNE_OSM_DIR") or RAIZ / "tmp" / "osm_pb")
GAB_PATH = RAIZ / "base_geo" / "pb_sudema_gabarito_pdf.json"
OUT_GEOJSON = RAIZ / "base_geo" / "pb_sudema_pontos.geojson"
OUT_CSV = RAIZ / "base_geo" / "validacao_coordenadas.csv"

# Dimensoes reais estimadas da pagina A4 na escala 0-480m = 0.230*W (Norte para cima)
# Validaremos abaixo contra pares de ancoras OSM reais!
PAGE_W_M_DEFAULT = 2087.0
PAGE_H_M_DEFAULT = 2951.0

# Ancoras primarias verificadas no OSM (vias/fozes exatas e sem ambiguidade, dentro do municipio correto)
# Formato: id -> (lat, lon, fonte_metodo, confianca)
ANCHORS_VERIFICADAS = {
    "PB-01": (-6.48806, -34.96845, "osm_foz_rio_guaju", "alta"),
    "PB-02": (-6.54800, -34.96600, "referencia_lagoa_da_pavuna_snap_costa", "media"),
    "PB-04": (-6.60276, -34.96519, "osm_foz_rio_camaratuba", "alta"),
    "PB-06": (-6.68038, -34.94664, "osm_rua_matias_freire", "alta"),
    "PB-07": (-6.68772, -34.93390, "osm_rua_osvaldo_trigueiro", "alta"),
    "PB-10": (-6.77001, -34.93267, "osm_foz_rio_mamanguape", "media"),
    "PB-13": (-6.88647, -34.88533, "osm_rua_mariano_souza_falcao", "alta"),
    "PB-14": (-6.89511, -34.87395, "osm_rua_otavio_monteiro_falcao", "alta"),
    "PB-15": (-6.91880, -34.86308, "osm_rua_eugenio_souza_falcao", "alta"),
    "PB-16": (-6.92516, -34.86475, "osm_rua_porfilnio_guedes", "alta"),
    "PB-17": (-6.93915, -34.86592, "osm_rua_gilberto_s_patricio", "alta"),
    "PB-21": (-6.97840, -34.82769, "osm_rua_juarez_tavora", "media"),
    "PB-22": (-6.99877, -34.82603, "osm_rua_zilda_pessoa_barreto", "alta"),
    "PB-24": (-7.02461, -34.82947, "osm_rua_santa_cavalcante", "alta"),
    "PB-25": (-7.03267, -34.83084, "osm_rua_henrique_siqueira", "alta"),
    "PB-26": (-7.04578, -34.84082, "osm_av_mar_vermelho", "alta"),
    "PB-27": (-7.06197, -34.84091, "osm_av_arthur_monteiro_paiva", "alta"),
    "PB-28": (-7.07496, -34.82950, "osm_rua_severino_nicolau_mello", "alta"),
    "PB-29": (-7.09424, -34.83464, "cep_ibge_rua_antonio_batista_araujo_snap_costa", "media"),
    "PB-31": (-7.10530, -34.82815, "osm_av_manoel_morais", "alta"),
    "PB-32": (-7.10738, -34.82599, "osm_av_geraldo_costa", "alta"),
    "PB-33": (-7.10950, -34.82336, "osm_av_sen_ruy_carneiro", "alta"),
    "PB-34": (-7.11887, -34.82267, "osm_rua_jose_augusto_trindade", "alta"),
    "PB-35": (-7.12453, -34.82275, "osm_av_mons_odilon_coutinho", "alta"),
    "PB-37": (-7.14079, -34.81493, "osm_rua_aurea", "alta"),
    "PB-39": (-7.15573, -34.79307, "osm_rua_dos_pescadores_seixas", "alta"),
    "PB-40": (-7.15429, -34.79326, "osm_rua_das_jangadas_seixas", "media"),
    "PB-42": (-7.17100, -34.79600, "osm_vila_dos_pescadores_penha_snap_costa", "media"),
    "PB-43": (-7.19937, -34.79780, "osm_rua_manoel_candido_soares", "alta"),
    "PB-45": (-7.21428, -34.80382, "osm_rua_francisca_edite_moreira", "alta"),
    "PB-46": (-7.23225, -34.80480, "osm_rua_gutemberg_de_souza", "alta"),
    "PB-48": (-7.28578, -34.80013, "osm_rua_10_de_janeiro", "alta"),
    "PB-51": (-7.32824, -34.79627, "osm_rua_coqueirinho", "alta"),
    "PB-52": (-7.36480, -34.79786, "osm_acesso_a_tambaba", "alta"),
    "PB-53": (-7.39118, -34.80309, "osm_av_rio_paraiba", "media"),
    "PB-54": (-7.40680, -34.80694, "osm_localidade_praia_bela", "media"),
    "PB-55": (-7.43735, -34.80965, "osm_foz_rio_abiai", "alta"),
    "PB-56": (-7.47098, -34.80382, "osm_rua_da_paz_pitimbu", "alta"),
    "PB-59": (-7.50900, -34.80934, "osm_rua_antonio_tavares", "alta"),
    "PB-61": (-7.53647, -34.82217, "osm_rua_almirante_tamandare", "alta"),
}

# Consultas Nominatim especificas para pontos isolados ou verificacao cruzada
NOMINATIM_QUERIES = {
    "PB-02": "Lagoa da Pavuna, Mataraca, Paraíba, Brasil",
    "PB-12": "Praia de Oiteiro, Rio Tinto, Paraíba, Brasil",
    "PB-18": "Costinha, Lucena, Paraíba, Brasil",
    "PB-29": "Rua Antônio Batista de Araújo, Bessa, João Pessoa, PB",
    "PB-41": "Rua Vereador Mário Torres de Andrade, Penha, João Pessoa, PB",
    "PB-42": "Avenida Praia dos Pescadores, Penha, João Pessoa, PB",
    "PB-44": "Rua Geovane de Souza Cavalcanti, Arraial, João Pessoa, PB",
    "PB-47": "Praia do Amor, Conde, Paraíba, Brasil",
    "PB-49": "Praia de Carapibus, Conde, Paraíba, Brasil",
    "PB-50": "Praia de Tabatinga, Conde, Paraíba, Brasil",
    "PB-60": "Praia dos Coqueiros, Pitimbu, Paraíba, Brasil",
    "PB-62": "Acaú, Pitimbu, Paraíba, Brasil",
}


def dist_m(lat1, lon1, lat2, lon2):
    return math.hypot((lat2 - lat1) * 111320.0, (lon2 - lon1) * 111320.0 * math.cos(math.radians((lat1 + lat2) / 2.0)))


def densificar_costa(coast_els, passo_m=15.0):
    pts = []
    for el in coast_els:
        g = el.get("geometry", [])
        for i in range(len(g)):
            a = g[i]
            pts.append((a["lat"], a["lon"]))
            if i + 1 < len(g):
                b = g[i + 1]
                d = dist_m(a["lat"], a["lon"], b["lat"], b["lon"])
                if d > passo_m:
                    n = int(d // passo_m)
                    for k in range(1, n + 1):
                        t = k / (n + 1)
                        pts.append((a["lat"] + t * (b["lat"] - a["lat"]), a["lon"] + t * (b["lon"] - a["lon"])))
    return pts


def consultar_nominatim(q: str):
    cache_path = OSM_DIR / "nominatim_cache.json"
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    if q in cache:
        return cache[q]
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": q, "format": "json", "limit": 1, "countrycodes": "br"}
    )
    req = urllib.request.Request(url, headers={"User-Agent": "MapaBalneabilidadePB/1.0 (utilidade publica)"})
    try:
        data = json.loads(urllib.request.urlopen(req, timeout=20).read().decode("utf-8"))
        val = {"lat": float(data[0]["lat"]), "lon": float(data[0]["lon"]), "display": data[0].get("display_name", "")} if data else None
    except Exception as e:
        print(f"  [WARN] Nominatim falhou para '{q}': {e}")
        val = None
    cache[q] = val
    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
    time.sleep(1.1)
    return val


def main():
    coast_els = json.loads((OSM_DIR / "coastline.json").read_text(encoding="utf-8"))["elements"]
    coast_pts = densificar_costa(coast_els, 15.0)
    gab = json.loads(GAB_PATH.read_text(encoding="utf-8"))["pontos"]
    gab_by_id = {p["id"]: p for p in gab}
    gab_by_pg = {}
    for p in gab:
        gab_by_pg.setdefault(p["pagina"], []).append(p)

    buckets = {}
    for clat, clon in coast_pts:
        buckets.setdefault(int(math.floor(clat * 100)), []).append((clat, clon))

    def snap_costa(lat, lon):
        b = int(math.floor(lat * 100))
        best = (1e9, lat, lon)
        for bk in (b - 3, b - 2, b - 1, b, b + 1, b + 2, b + 3):
            for clat, clon in buckets.get(bk, ()):
                d = dist_m(lat, lon, clat, clon)
                if d < best[0]:
                    best = (d, clat, clon)
        return best

    # 1) Verifica escala empirica em paginas com >= 2 ancoras de alta confianca
    print("=== VERIFICACAO DE ESCALA EMPIRICA (ancoras OSM na mesma pagina) ===")
    ws, hs = [], []
    for pg, pts in sorted(gab_by_pg.items()):
        anc = [p for p in pts if p["id"] in ANCHORS_VERIFICADAS and ANCHORS_VERIFICADAS[p["id"]][3] == "alta"]
        if len(anc) >= 2:
            for i in range(len(anc)):
                for j in range(i + 1, len(anc)):
                    a, b = anc[i], anc[j]
                    la1, lo1 = ANCHORS_VERIFICADAS[a["id"]][:2]
                    la2, lo2 = ANCHORS_VERIFICADAS[b["id"]][:2]
                    dx = b["x_norm"] - a["x_norm"]
                    dy = b["y_norm"] - a["y_norm"]
                    dm_x = (lo2 - lo1) * 111320.0 * math.cos(math.radians((la1 + la2) / 2.0))
                    dm_y = (la1 - la2) * 111320.0
                    d_geo = math.hypot(dm_x, dm_y)
                    d_norm = math.hypot(dx, dy * 1.4142)
                    if d_geo > 250 and d_norm > 0.08:
                        w_est = d_geo / d_norm
                        if 1500 < w_est < 3000:
                            ws.append(w_est)
                            hs.append(w_est * 1.4142)
                            print(f"  p.{pg:02d} {a['id']}-{b['id']}: d_geo={d_geo:6.0f}m, W_est={w_est:6.0f}m (padrao bar={PAGE_W_M_DEFAULT:.0f}m)")
    w_m = sorted(ws)[len(ws) // 2] if ws else PAGE_W_M_DEFAULT
    h_m = w_m * 1.4142
    print(f"  -> Escala mediana adotada: W={w_m:.0f}m, H={h_m:.0f}m (escala grafica={PAGE_W_M_DEFAULT:.0f}m x {PAGE_H_M_DEFAULT:.0f}m)")

    # 2) Resolve PB-39 / PB-40 (Seixas p.21): checa se OSM trocou norte/sul
    print("\n=== CHECAGEM P.21 SEIXAS (PB-39 vs PB-40) ===")
    p39_g, p40_g = gab_by_id["PB-39"], gab_by_id["PB-40"]
    print(f"  PDF p.21: PB-39 ({p39_g['x_norm']:.3f},{p39_g['y_norm']:.3f}) | PB-40 ({p40_g['x_norm']:.3f},{p40_g['y_norm']:.3f})")
    print(f"  OSM: PB-39 {ANCHORS_VERIFICADAS['PB-39'][:2]} | PB-40 {ANCHORS_VERIFICADAS['PB-40'][:2]}")
    # PB-40 esta ao sul no PDF (y maior), entao projetaremos PB-40 via ancora PB-39 se houver inversao
    anc_ajustadas = dict(ANCHORS_VERIFICADAS)
    if anc_ajustadas["PB-40"][0] > anc_ajustadas["PB-39"][0]:
        print("  -> Detectada inversao em PB-40 (Rua das Jangadas vai mais ao norte que o ponto de coleta); recalculando pela escala da pagina 21.")
        del anc_ajustadas["PB-40"]

    # 3) Consulta Nominatim para pontos sem ancora ou para confirmacao
    print("\n=== CONSULTAS NOMINATIM (pontos isolados / confirmacao) ===")
    nom_res = {}
    for pid, q in NOMINATIM_QUERIES.items():
        if pid in anc_ajustadas:
            continue
        res = consultar_nominatim(q)
        if res:
            d, clat, clon = snap_costa(res["lat"], res["lon"])
            print(f"  {pid}: '{q}' -> ({res['lat']:.5f},{res['lon']:.5f}) costa=({clat:.5f},{clon:.5f}) d={d:.0f}m")
            nom_res[pid] = (clat, clon, d, res["lat"], res["lon"])
        else:
            print(f"  {pid}: '{q}' -> sem resultado")

    # 4) Calcula coordenada final para os 62 pontos
    # Estrategia por prioridade:
    #  a) Ancora primaria OSM verificada (snap costa)
    #  b) Projecao por escala grafica + ancora OSM de alta confianca na mesma pagina (snap costa)
    #     (se houver 2+ ancoras na mesma pagina, media ponderada pelo inverso da distancia!)
    #  c) Nominatim verificado dentro do municipio (snap costa, se dist < 1500m)
    #  d) Fallback controlado por referencia vizinha (marcar confianca baixa)
    mun_lat = {
        "Mataraca": (-6.64, -6.47),
        "Baía da Traição": (-6.76, -6.62),
        "Rio Tinto": (-6.86, -6.73),
        "Lucena": (-6.98, -6.83),
        "Cabedelo": (-7.08, -6.96),
        "João Pessoa": (-7.25, -7.06),
        "Conde": (-7.37, -7.23),
        "Pitimbu": (-7.56, -7.35),
    }

    resultados = []
    for p in gab:
        pid = p["id"]
        pg = p["pagina"]
        lat_min, lat_max = mun_lat[p["municipio"]]

        if pid in anc_ajustadas:
            raw_lat, raw_lon, metodo, conf = anc_ajustadas[pid]
            d, lat, lon = snap_costa(raw_lat, raw_lon)
        else:
            # Tenta projecao a partir de ancoras da mesma pagina
            ancs_pg = [x for x in gab_by_pg[pg] if x["id"] in anc_ajustadas and x["id"] != pid]
            # Prefere 'alta' se houver
            ancs_alta = [x for x in ancs_pg if anc_ajustadas[x["id"]][3] == "alta"]
            usar = ancs_alta if ancs_alta else ancs_pg
            # Caso especial: PB-44 tem duas ancoras (PB-43 e PB-45), interpolacao linear exata!
            if usar:
                preds = []
                for a in usar:
                    ala, alo, _, _ = anc_ajustadas[a["id"]]
                    ala, alo = snap_costa(ala, alo)[1], snap_costa(ala, alo)[2]
                    dx_n = p["x_norm"] - a["x_norm"]
                    dy_n = p["y_norm"] - a["y_norm"]
                    # Usa PAGE_W_M_DEFAULT / PAGE_H_M_DEFAULT (barra 480m conferida em todas as paginas)
                    # Exceto se a pagina tiver 2+ ancoras onde usamos escala empirica
                    sc_w = w_m if len(usar) >= 2 else PAGE_W_M_DEFAULT
                    sc_h = sc_w * 1.4142
                    d_lon_m = dx_n * sc_w
                    d_lat_m = -dy_n * sc_h
                    plat = ala + d_lat_m / 111320.0
                    plon = alo + d_lon_m / (111320.0 * math.cos(math.radians(ala)))
                    peso = 1.0 / max(math.hypot(dx_n, dy_n), 0.01)
                    preds.append((peso, plat, plon, a["id"]))
                tot_w = sum(t[0] for t in preds)
                raw_lat = sum(t[0] * t[1] for t in preds) / tot_w
                raw_lon = sum(t[0] * t[2] for t in preds) / tot_w
                d, lat, lon = snap_costa(raw_lat, raw_lon)
                anc_ids = "+".join(t[3] for t in preds)
                # Verifica se Nominatim concorda (se existir)
                if pid in nom_res:
                    d_nom = dist_m(lat, lon, nom_res[pid][0], nom_res[pid][1])
                    if d_nom < 400 and lat_min <= nom_res[pid][0] <= lat_max:
                        metodo = f"escala_pdf({anc_ids})+conf_nominatim({d_nom:.0f}m)"
                        conf = "alta"
                    else:
                        metodo = f"escala_pdf({anc_ids})"
                        conf = "media"
                else:
                    metodo = f"escala_pdf({anc_ids})"
                    conf = "media"
            elif pid in nom_res and lat_min <= nom_res[pid][0] <= lat_max and nom_res[pid][2] < 2500:
                lat, lon, d = nom_res[pid][0], nom_res[pid][1], nom_res[pid][2]
                metodo = "nominatim_snap_costa"
                conf = "media" if d < 600 else "baixa"
            else:
                raise RuntimeError(f"Sem referencia espacial para {pid} ({p['municipio']} - {p['praia']})")

        resultados.append(
            {
                "id": pid,
                "pagina": pg,
                "municipio": p["municipio"],
                "praia": p["praia"],
                "referencia": p["referencia"],
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "dist_costa_m": round(d, 1),
                "metodo": metodo,
                "confianca": conf,
            }
        )

    # 5) Validacao espacial
    print("\n=== VALIDACAO DOS 62 PONTOS ===")
    coords_vistas = {}
    inversoes = []
    for i, r in enumerate(resultados):
        if not (-7.57 <= r["lat"] <= -6.48 and -35.05 <= r["lon"] <= -34.78):
            print(f"  [FORA_BBOX] {r['id']}: ({r['lat']}, {r['lon']})")
        chave = (r["lat"], r["lon"])
        if chave in coords_vistas:
            print(f"  [DUPLICADA] {r['id']} == {coords_vistas[chave]} em {chave}")
        coords_vistas[chave] = r["id"]
        if i > 0 and r["lat"] > resultados[i - 1]["lat"] + 0.002:
            inversoes.append((resultados[i - 1]["id"], resultados[i - 1]["lat"], r["id"], r["lat"]))
    print(f"  Total: {len(resultados)} | Unicos: {len(coords_vistas)} | Inversoes N->S (>220m): {len(inversoes)}")
    for inv in inversoes:
        print(f"    [INV] {inv[0]} ({inv[1]}) -> {inv[2]} ({inv[3]})")

    cont_conf = {"alta": 0, "media": 0, "baixa": 0}
    for r in resultados:
        cont_conf[r["confianca"]] += 1
        print(f"  {r['id']} p.{r['pagina']:02d} ({r['lat']:.5f},{r['lon']:.5f}) d={r['dist_costa_m']:5.1f}m [{r['confianca']:5}] {r['metodo']:38} | {r['praia']}")
    print(f"\nConfianca: alta={cont_conf['alta']}, media={cont_conf['media']}, baixa={cont_conf['baixa']}")

    # 6) Grava GeoJSON e CSV
    features = []
    for r in resultados:
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
                "properties": {
                    "id": r["id"],
                    "uf": "PB",
                    "orgao": "SUDEMA",
                    "pagina_pdf": r["pagina"],
                    "municipio": r["municipio"],
                    "praia": r["praia"],
                    "referencia": r["referencia"],
                    "dist_costa_m": r["dist_costa_m"],
                    "metodo": r["metodo"],
                    "confianca": r["confianca"],
                    "precisao": "aproximada",
                },
            }
        )
    geojson = {
        "type": "FeatureCollection",
        "name": "pb_sudema_pontos",
        "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}},
        "features": features,
    }
    OUT_GEOJSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_GEOJSON.write_text(json.dumps(geojson, ensure_ascii=False, indent=2), encoding="utf-8")

    with OUT_CSV.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(
            f,
            fieldnames=["id", "pagina", "municipio", "praia", "referencia", "lat", "lon", "dist_costa_m", "metodo", "confianca"],
            delimiter=";",
        )
        w.writeheader()
        w.writerows(resultados)

    print(f"\nGeoJSON salvo em: {OUT_GEOJSON}")
    print(f"CSV salvo em: {OUT_CSV}")


if __name__ == "__main__":
    main()
