# -*- coding: utf-8 -*-
"""Gera base_geo/al_ima_pontos.geojson e docs/dados/al_ima.json a partir da API publica do IMA-AL (Nossa Praia)."""
import argparse
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BASE_GEO = RAIZ / "base_geo"
DOCS_DADOS = RAIZ / "docs" / "dados"
API_BASE = "https://nossapraia.ima.al.gov.br/api/beaches"

# Cadastro fixo: identificador da API -> codigo AL-XX e municipio (limites municipais do IBGE).
# Mantem o codigo e os links compartilhados iguais quando a API ganha ou perde pontos.
CADASTRO_PATH = BASE_GEO / "al_ima_cadastro.json"


def limpar_texto(s: str) -> str:
    s = (s or "").replace("\u2014", " - ").replace("\u2013", " - ").replace("\u00b7", " - ")
    return re.sub(r"\s+", " ", s).strip()


def chave(s: str) -> str:
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def separar_nome_al(raw_name: str, municipio: str) -> tuple[str, str]:
    """Separa 'Praia X/Referencia' ou 'Laguna X - Municipio - Referencia' em (praia, referencia)."""
    txt = re.sub(r",\s*(±)", r"/\1", limpar_texto(raw_name), count=1) if "/" not in raw_name else limpar_texto(raw_name)
    partes = [p.strip(" ,") for p in re.split(r"\s*/\s*|\s+-\s+", txt) if p.strip(" ,")]
    ref = ", ".join(p for p in partes[1:] if chave(p) != chave(municipio))
    return partes[0], ref[:1].upper() + ref[1:]


def carregar_cadastro(ativos: list[dict]) -> dict:
    cad = json.loads(CADASTRO_PATH.read_text(encoding="utf-8"))
    novos = [b for b in ativos if b["id"] not in cad]
    if novos:
        nomes = "; ".join(f"{b['id']} ({b.get('name', '')}, {b['lat']}, {b['lng']})" for b in novos)
        raise RuntimeError(f"Ponto novo na API de Alagoas. Inclua codigo e municipio em base_geo/{CADASTRO_PATH.name}: {nomes}")
    return cad


def baixar_api(dias: int = 45) -> list[dict]:
    desde = (datetime.now() - timedelta(days=dias)).strftime("%Y-%m-%d")
    filtro = {
        "include": {
            "relation": "waterAnalyses",
            "scope": {
                "where": {"collectedAt": {"gte": desde}},
                "order": "collectedAt DESC",
            },
        }
    }
    url = f"{API_BASE}?filter={urllib.parse.quote(json.dumps(filtro, separators=(',', ':')))}"
    req = urllib.request.Request(url, headers={"User-Agent": "python-urllib"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def gerar(beaches: list[dict]):
    ativos = [b for b in beaches if not b.get("deletedAt")]
    cadastro = carregar_cadastro(ativos)
    pontos = []
    datas_coleta = []
    datas_publicacao = []

    for b in ativos:
        lat = float(b["lat"])
        lon = float(b["lng"])
        analyses = b.get("waterAnalyses") or []
        analyses_ord = sorted(analyses, key=lambda x: x.get("collectedAt", ""), reverse=True)
        ult = analyses_ord[0] if analyses_ord else None

        if ult and ult.get("suitableToSwimming") is True:
            status = "propria"
        elif ult and ult.get("suitableToSwimming") is False:
            status = "impropria"
        else:
            status = "sem_dado"

        data_iso = (ult.get("collectedAt", "")[:10]) if ult else ""
        if data_iso:
            datas_coleta.append(data_iso)
            datas_publicacao.append((ult.get("createdAt") or data_iso)[:10])

        municipio = cadastro[b["id"]]["municipio"]
        praia, ref = separar_nome_al(b.get("name", ""), municipio)
        pontos.append(
            {
                "id": cadastro[b["id"]]["id"],
                "praia": praia,
                "municipio": municipio,
                "referencia": ref,
                "status": status,
                "data_coleta": data_iso,
                "lat": round(lat, 6),
                "lon": round(lon, 6),
            }
        )

    # Ordena de Norte para Sul (lat decrescente)
    pontos.sort(key=lambda x: (-x["lat"], x["municipio"], x["praia"]))

    data_recente = max(datas_coleta) if datas_coleta else datetime.now().strftime("%Y-%m-%d")
    data_antiga = min(datas_coleta) if datas_coleta else data_recente
    publicacao = max(datas_publicacao) if datas_publicacao else data_recente

    pontos_out = []
    features = []
    for idx, p in enumerate(pontos, start=1):
        pid = p["id"]
        pontos_out.append(
            {
                "id": pid,
                "ordem": idx,
                "uf": "AL",
                "municipio": p["municipio"],
                "praia": p["praia"],
                "referencia": p["referencia"],
                "status": p["status"],
                "categoria_conama": None,
                "raio_restricao_m": None,
                "lat": p["lat"],
                "lon": p["lon"],
                "precisao_coord": "oficial",
                "confianca": "alta",
                "data_coleta": p["data_coleta"],
            }
        )
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
                "properties": {
                    "id": pid,
                    "uf": "AL",
                    "orgao": "IMA-AL",
                    "municipio": p["municipio"],
                    "praia": p["praia"],
                    "referencia": p["referencia"],
                    "status": p["status"],
                    "data_coleta": p["data_coleta"],
                    "precisao": "oficial",
                    "confianca": "alta",
                },
            }
        )

    n_prop = sum(1 for p in pontos_out if p["status"] == "propria")
    n_imp = sum(1 for p in pontos_out if p["status"] == "impropria")
    n_sem = sum(1 for p in pontos_out if p["status"] == "sem_dado")

    payload = {
        "schema_versao": "1.1",
        "uf": "AL",
        "estado": "Alagoas",
        "orgao": {
            "sigla": "IMA-AL",
            "nome": "Instituto do Meio Ambiente de Alagoas",
            "coordenadoria": "Programa Nossa Praia",
            "portal_url": "https://nossapraia.ima.al.gov.br/",
            "fonte_secundaria_url": "https://www2.ima.al.gov.br/laboratorio/relatorios-de-balneabilidade/balneabilidade-de-praias/",
        },
        "boletim": {
            "numero": f"Nossa Praia ({data_recente[8:10]}/{data_recente[5:7]}/{data_recente[:4]})",
            "coleta_inicio": data_antiga,
            "coleta_fim": data_recente,
            "emissao": publicacao,
            "proximo_boletim": None,
            "validade_dias_alerta": 10,
            "pdf_url": "https://nossapraia.ima.al.gov.br/",
            "raio_restricao_m": None,
            "frase_restricao": None,
            "total_pontos_declarado": len(pontos_out),
        },
        "notas": {
            "regra_restricao_oficial": "O IMA-AL classifica cada ponto monitorado como próprio ou impróprio conforme a Resolução CONAMA nº 274/2000, sem definir raio métrico fixo na API pública.",
            "aviso_chuva_geral": "Orientação geral de saúde ambiental (não consta como campo da API do IMA-AL): após chuvas fortes, evite o banho de mar por 24 horas devido ao carreamento de poluentes pelas águas pluviais.",
            "aviso_coordenadas": "Coordenadas geográficas obtidas diretamente da API pública oficial do Programa Nossa Praia (IMA-AL).",
            "aviso_responsabilidade": "Ferramenta independente de utilidade pública, sem vínculo com o órgão ambiental. Não substitui a sinalização oficial nas praias nem as orientações dos guarda-vidas.",
        },
        "resumo": {
            "total": len(pontos_out),
            "propria": n_prop,
            "impropria": n_imp,
            "sem_dado": n_sem,
            "municipios": len({p["municipio"] for p in pontos_out}),
        },
        "atualizado_em": datetime.now().strftime("%Y-%m-%d"),
        "pontos": pontos_out,
    }

    BASE_GEO.mkdir(parents=True, exist_ok=True)
    DOCS_DADOS.mkdir(parents=True, exist_ok=True)

    geo_path = BASE_GEO / "al_ima_pontos.geojson"
    geo_path.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "name": "al_ima_pontos",
                "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}},
                "features": features,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    json_path = DOCS_DADOS / "al_ima.json"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"AL gerado: {len(pontos_out)} pontos ({n_prop} propria, {n_imp} impropria, {n_sem} sem_dado) | coleta mais recente: {data_recente}")
    print(f"  GeoJSON: {geo_path} ({geo_path.stat().st_size} bytes)")
    print(f"  JSON:    {json_path} ({json_path.stat().st_size} bytes)")


def main():
    p = argparse.ArgumentParser(description="Atualiza dados de balneabilidade de Alagoas via API oficial IMA-AL.")
    p.add_argument("--arquivo", help="Opcional: ler JSON local ja baixado em vez de consultar a API")
    args = p.parse_args()
    if args.arquivo:
        beaches = json.loads(Path(args.arquivo).read_text(encoding="utf-8"))
    else:
        beaches = baixar_api()
    gerar(beaches)


if __name__ == "__main__":
    main()
