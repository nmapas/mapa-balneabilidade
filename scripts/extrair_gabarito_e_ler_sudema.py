# -*- coding: utf-8 -*-
"""Calibra o gabarito visual dos 62 pontos da SUDEMA-PB e le novos boletins em PDF-imagem.

Uso:
  python extrair_gabarito_e_ler_sudema.py --calibrar caminho/para/51B.pdf
  python extrair_gabarito_e_ler_sudema.py --ler caminho/para/boletim.pdf --numero 52/2026 --coleta-inicio 2026-12-28 --coleta-fim 2026-12-29 --emissao 2026-12-30 --proximo 2027-01-06 --pdf-url https://... [--aplicar]
"""

import argparse
import base64
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import deque
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
BASE_GEO = RAIZ / "base_geo"
DOCS_DADOS = RAIZ / "docs" / "dados"
HISTORICO_DIR = RAIZ / "boletins" / "pb_sudema" / "historico"
GABARITO_PATH = BASE_GEO / "pb_sudema_gabarito_pdf.json"
GEOJSON_PATH = BASE_GEO / "pb_sudema_pontos.geojson"
GEOJSON_VERSAO_RE = re.compile(r"^pb_sudema_pontos_v(\d+)\.geojson$", re.IGNORECASE)
TOTAL_PONTOS_ESPERADO = 62
PRODUCAO_JSON_PATH = DOCS_DADOS / "pb_sudema.json"

# Catalogo oficial dos 62 pontos do Relatorio 51/2026 da SUDEMA-PB (ordem Norte para Sul)
CATALOGO_PB = [
    {"id": "PB-01", "pagina": 2, "municipio": "Mataraca", "praia": "Barra do Guajú", "referencia": "Divisa RN/PB", "status_ref": "propria"},
    {"id": "PB-02", "pagina": 3, "municipio": "Mataraca", "praia": "Pavuna", "referencia": "Lagoa da Pavuna", "status_ref": "propria"},
    {"id": "PB-03", "pagina": 4, "municipio": "Mataraca", "praia": "Baleia", "referencia": "Rua Valfredo Medeiro", "status_ref": "propria"},
    {"id": "PB-04", "pagina": 4, "municipio": "Mataraca", "praia": "Barra de Camaratuba", "referencia": "Foz do Rio Camaratuba", "status_ref": "propria"},
    {"id": "PB-05", "pagina": 5, "municipio": "Baía da Traição", "praia": "Tambá", "referencia": "PB-008", "status_ref": "propria"},
    {"id": "PB-06", "pagina": 5, "municipio": "Baía da Traição", "praia": "Praia do Forte", "referencia": "Rua Matias Freire", "status_ref": "propria"},
    {"id": "PB-07", "pagina": 6, "municipio": "Baía da Traição", "praia": "Baía da Traição", "referencia": "Final da Rua Osvaldo Trigueiro", "status_ref": "propria"},
    {"id": "PB-08", "pagina": 6, "municipio": "Baía da Traição", "praia": "Trincheiras", "referencia": "Próximo a Barreira de Corais da Praia de Baía da Traição", "status_ref": "propria"},
    {"id": "PB-09", "pagina": 6, "municipio": "Baía da Traição", "praia": "Acajutibiró", "referencia": "Rua da Prainha", "status_ref": "propria"},
    {"id": "PB-10", "pagina": 7, "municipio": "Rio Tinto", "praia": "Barra de Mamanguape", "referencia": "Rua Pôr do Sol", "status_ref": "propria"},
    {"id": "PB-11", "pagina": 7, "municipio": "Rio Tinto", "praia": "Praia de Campina", "referencia": "PB 008", "status_ref": "propria"},
    {"id": "PB-12", "pagina": 8, "municipio": "Rio Tinto", "praia": "Praia de Oiteiro", "referencia": "PB 008", "status_ref": "propria"},
    {"id": "PB-13", "pagina": 9, "municipio": "Lucena", "praia": "Bonsucesso", "referencia": "Rua Mariano de Souza Falcão", "status_ref": "propria"},
    {"id": "PB-14", "pagina": 9, "municipio": "Lucena", "praia": "Lucena", "referencia": "Rua Otávio M. Falcão", "status_ref": "propria"},
    {"id": "PB-15", "pagina": 10, "municipio": "Lucena", "praia": "Ponta de Lucena", "referencia": "Rua Eugênio de Souza Falcão", "status_ref": "propria"},
    {"id": "PB-16", "pagina": 11, "municipio": "Lucena", "praia": "Gameleira", "referencia": "Rua Porfírio Guedes Lucena", "status_ref": "propria"},
    {"id": "PB-17", "pagina": 11, "municipio": "Lucena", "praia": "Fagundes", "referencia": "Rua Gilberto da São Patrício", "status_ref": "propria"},
    {"id": "PB-18", "pagina": 12, "municipio": "Lucena", "praia": "Costinha", "referencia": "Rua Santo Antônio", "status_ref": "propria"},
    {"id": "PB-19", "pagina": 13, "municipio": "Cabedelo", "praia": "Miramar", "referencia": "Rua da Onda", "status_ref": "propria"},
    {"id": "PB-20", "pagina": 13, "municipio": "Cabedelo", "praia": "Ponta de Mato", "referencia": "Avenida Oceano Atlântico", "status_ref": "propria"},
    {"id": "PB-21", "pagina": 13, "municipio": "Cabedelo", "praia": "Formosa", "referencia": "Rua Joarez Távora", "status_ref": "propria"},
    {"id": "PB-22", "pagina": 14, "municipio": "Cabedelo", "praia": "Areia Dourada", "referencia": "Rua Zilda Pessoa Barredo", "status_ref": "propria"},
    {"id": "PB-23", "pagina": 14, "municipio": "Cabedelo", "praia": "Camboinha", "referencia": "Rua Maria Fernandes Viana", "status_ref": "propria"},
    {"id": "PB-24", "pagina": 15, "municipio": "Cabedelo", "praia": "Poço", "referencia": "Rua Santa Cavalcante", "status_ref": "propria"},
    {"id": "PB-25", "pagina": 15, "municipio": "Cabedelo", "praia": "Ponta de Campina", "referencia": "Rua Henrique Siqueira", "status_ref": "propria"},
    {"id": "PB-26", "pagina": 16, "municipio": "Cabedelo", "praia": "Intermares", "referencia": "Avenida Mar Vermelho", "status_ref": "propria"},
    {"id": "PB-27", "pagina": 17, "municipio": "João Pessoa", "praia": "Bessa I", "referencia": "Avenida Arthur Monteiro de Paiva", "status_ref": "propria"},
    {"id": "PB-28", "pagina": 17, "municipio": "João Pessoa", "praia": "Bessa", "referencia": "Rua Severino Nicolau de Melo", "status_ref": "propria"},
    {"id": "PB-29", "pagina": 18, "municipio": "João Pessoa", "praia": "Bessa II", "referencia": "Rua Antônio Batista de Araújo", "status_ref": "propria"},
    {"id": "PB-30", "pagina": 19, "municipio": "João Pessoa", "praia": "Manaíra", "referencia": "Avenida João Maurício", "status_ref": "propria"},
    {"id": "PB-31", "pagina": 19, "municipio": "João Pessoa", "praia": "Manaíra", "referencia": "Avenida Manoel Moraes", "status_ref": "propria"},
    {"id": "PB-32", "pagina": 19, "municipio": "João Pessoa", "praia": "Manaíra", "referencia": "Rua Geraldo Costa", "status_ref": "propria"},
    {"id": "PB-33", "pagina": 19, "municipio": "João Pessoa", "praia": "Manaíra / Tambaú", "referencia": "Avenida Senador Ruy Carneiro", "status_ref": "propria"},
    {"id": "PB-34", "pagina": 19, "municipio": "João Pessoa", "praia": "Tambaú", "referencia": "Rua José Augusto Trindade", "status_ref": "propria"},
    {"id": "PB-35", "pagina": 20, "municipio": "João Pessoa", "praia": "Cabo Branco", "referencia": "Avenida Monsenhor Odilon Coutinho", "status_ref": "propria"},
    {"id": "PB-36", "pagina": 20, "municipio": "João Pessoa", "praia": "Cabo Branco", "referencia": "Avenida Cabo Branco (Trecho Norte)", "status_ref": "propria"},
    {"id": "PB-37", "pagina": 20, "municipio": "João Pessoa", "praia": "Cabo Branco", "referencia": "Rua Áurea", "status_ref": "propria"},
    {"id": "PB-38", "pagina": 20, "municipio": "João Pessoa", "praia": "Cabo Branco", "referencia": "Avenida Cabo Branco (Trecho Sul)", "status_ref": "propria"},
    {"id": "PB-39", "pagina": 21, "municipio": "João Pessoa", "praia": "Seixas", "referencia": "Rua dos Pescadores", "status_ref": "propria"},
    {"id": "PB-40", "pagina": 21, "municipio": "João Pessoa", "praia": "Seixas", "referencia": "Rua das Jangadas", "status_ref": "propria"},
    {"id": "PB-41", "pagina": 22, "municipio": "João Pessoa", "praia": "Penha", "referencia": "Rua Ver. Mario Torres de Andrade", "status_ref": "propria"},
    {"id": "PB-42", "pagina": 22, "municipio": "João Pessoa", "praia": "Penha", "referencia": "Avenida Praia dos Pescadores", "status_ref": "impropria"},
    {"id": "PB-43", "pagina": 23, "municipio": "João Pessoa", "praia": "Jacarapé", "referencia": "Rua Manoel Candido Soares", "status_ref": "propria"},
    {"id": "PB-44", "pagina": 23, "municipio": "João Pessoa", "praia": "Arraial", "referencia": "Rua Geovane de Souza Cavalcanti", "status_ref": "propria"},
    {"id": "PB-45", "pagina": 23, "municipio": "João Pessoa", "praia": "Praia do Sol", "referencia": "Rua Francisca Edite Fernandes Moreira", "status_ref": "impropria"},
    {"id": "PB-46", "pagina": 24, "municipio": "João Pessoa", "praia": "Barra do Gramame", "referencia": "Rua Gutemberg de Souza", "status_ref": "propria"},
    {"id": "PB-47", "pagina": 25, "municipio": "Conde", "praia": "Praia do Amor", "referencia": "Acesso à Praia do Amor", "status_ref": "propria"},
    {"id": "PB-48", "pagina": 25, "municipio": "Conde", "praia": "Jacumã", "referencia": "Rua Dez de Janeiro Balneário", "status_ref": "propria"},
    {"id": "PB-49", "pagina": 26, "municipio": "Conde", "praia": "Carapibús", "referencia": "Avenida Beira Mar", "status_ref": "propria"},
    {"id": "PB-50", "pagina": 26, "municipio": "Conde", "praia": "Tabatinga", "referencia": "Avenida Tabatinga I", "status_ref": "propria"},
    {"id": "PB-51", "pagina": 27, "municipio": "Conde", "praia": "Coqueirinho", "referencia": "Estrada para Coqueirinho", "status_ref": "propria"},
    {"id": "PB-52", "pagina": 28, "municipio": "Conde", "praia": "Tambaba", "referencia": "Pedra do Coqueiro de Tambaba", "status_ref": "propria"},
    {"id": "PB-53", "pagina": 29, "municipio": "Conde", "praia": "Barra do Graú", "referencia": "Avenida Rio Paraíba", "status_ref": "propria"},
    {"id": "PB-54", "pagina": 30, "municipio": "Pitimbu", "praia": "Praia Bela", "referencia": "Avenida Oceano Atlântico", "status_ref": "propria"},
    {"id": "PB-55", "pagina": 31, "municipio": "Pitimbu", "praia": "Barra do Abiaí", "referencia": "Rio Abiaí", "status_ref": "propria"},
    {"id": "PB-56", "pagina": 32, "municipio": "Pitimbu", "praia": "Pitimbu", "referencia": "Rua da Paz", "status_ref": "propria"},
    {"id": "PB-57", "pagina": 32, "municipio": "Pitimbu", "praia": "Maceió", "referencia": "Avenida Beira Mar", "status_ref": "propria"},
    {"id": "PB-58", "pagina": 32, "municipio": "Pitimbu", "praia": "Guarita", "referencia": "Avenida Beira Mar", "status_ref": "propria"},
    {"id": "PB-59", "pagina": 33, "municipio": "Pitimbu", "praia": "Praia Azul / Santa Rita", "referencia": "Avenida Antônio Tavares", "status_ref": "propria"},
    {"id": "PB-60", "pagina": 33, "municipio": "Pitimbu", "praia": "Coqueiros", "referencia": "Rua da Praia", "status_ref": "propria"},
    {"id": "PB-61", "pagina": 34, "municipio": "Pitimbu", "praia": "Ponta dos Coqueiros", "referencia": "Rua Almirante Tamandaré", "status_ref": "propria"},
    {"id": "PB-62", "pagina": 34, "municipio": "Pitimbu", "praia": "Acaú / Pontinha", "referencia": "Rua Projetada 5", "status_ref": "propria"},
]


def renderizar_pdf(pdf_path: Path, out_dir: Path, p_ini: int = 2, p_fim: int = 34, dpi: int = 100) -> dict[int, Path]:
    prefix = out_dir / "pg"
    cmd = ["pdftoppm", "-png", "-r", str(dpi), "-f", str(p_ini), "-l", str(p_fim), str(pdf_path), str(prefix)]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Erro no pdftoppm: {res.stderr.strip()}")
    paginas = {}
    for fp in sorted(out_dir.glob("pg-*.png")):
        m = re.search(r"pg-(\d+)\.png$", fp.name)
        if m:
            paginas[int(m.group(1))] = fp
    return paginas


def mascaras_cores(arr: np.ndarray, aplicar_mascara_layout: bool = True):
    H, W, _ = arr.shape
    a = arr.astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    valid = np.ones((H, W), dtype=bool)
    if aplicar_mascara_layout:
        # Exclui legenda (canto inferior esquerdo), rodape e margem superior minima
        valid[int(0.785 * H) :, : int(0.305 * W)] = False
        valid[int(0.935 * H) :, :] = False
        valid[: int(0.02 * H), :] = False
    green = valid & (g > 130) & (g - r > 55) & (g - b > 65)
    red = valid & (r > 170) & (r - g > 110) & (r - b > 110)
    return green, red


def encontrar_componentes(mask: np.ndarray, min_area: int, W: int, H: int) -> list[dict]:
    """Encontra componentes conexos 4-vizinhos em grade reduzida para velocidade."""
    ys, xs = np.where(mask)
    if ys.size == 0:
        return []
    visited = np.zeros_like(mask, dtype=bool)
    comps = []
    min_w = 0.015 * W
    max_w = 0.060 * W
    min_h = 0.010 * H
    max_h = 0.045 * H
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if visited[sy, sx]:
            continue
        q = deque([(sy, sx)])
        visited[sy, sx] = True
        area = 0
        minx = maxx = sx
        miny = maxy = sy
        while q:
            cy, cx = q.popleft()
            area += 1
            if cx < minx:
                minx = cx
            elif cx > maxx:
                maxx = cx
            if cy < miny:
                miny = cy
            elif cy > maxy:
                maxy = cy
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
        if area < min_area:
            continue
        bw = maxx - minx + 1
        bh = maxy - miny + 1
        aspect = bw / max(bh, 1)
        fill = area / max(bw * bh, 1)
        if min_w <= bw <= max_w and min_h <= bh <= max_h and 0.65 <= aspect <= 1.50 and 0.30 <= fill <= 1.00:
            comps.append(
                {
                    "cx": (minx + maxx) / 2.0,
                    "cy": (miny + maxy) / 2.0,
                    "x_norm": round(((minx + maxx) / 2.0) / W, 5),
                    "y_norm": round(((miny + maxy) / 2.0) / H, 5),
                    "w_norm": round(bw / W, 5),
                    "h_norm": round(bh / H, 5),
                    "area": area,
                }
            )
    return comps


def dilatar_mascara(mask: np.ndarray, tamanho: int = 5) -> np.ndarray:
    """Une partes internas de um mesmo icone cortadas pela faixa branca diagonal."""
    im = Image.fromarray((mask.astype(np.uint8)) * 255, mode="L")
    return np.array(im.filter(ImageFilter.MaxFilter(tamanho))) > 0


def detectar_icones_pagina(img_path: Path) -> tuple[list[dict], int, int]:
    arr = np.array(Image.open(img_path).convert("RGB"))
    H, W, _ = arr.shape
    min_area = max(180, int(0.00035 * W * H))
    min_raw = max(90, int(0.00018 * W * H))
    green, red = mascaras_cores(arr, aplicar_mascara_layout=True)
    achados = []
    for raw_mask, status in ((green, "propria"), (red, "impropria")):
        dil = dilatar_mascara(raw_mask, 5)
        for c in encontrar_componentes(dil, min_area, W, H):
            x0 = max(0, int((c["x_norm"] - c["w_norm"] / 2) * W))
            x1 = min(W, int((c["x_norm"] + c["w_norm"] / 2) * W))
            y0 = max(0, int((c["y_norm"] - c["h_norm"] / 2) * H))
            y1 = min(H, int((c["y_norm"] + c["h_norm"] / 2) * H))
            raw_px = int(raw_mask[y0:y1, x0:x1].sum())
            if raw_px >= min_raw:
                c["status"] = status
                c["raw_px"] = raw_px
                achados.append(c)
    achados.sort(key=lambda d: (d["y_norm"], d["x_norm"]))
    return achados, W, H


def crop_base64(img: Image.Image, x_norm: float, y_norm: float, rx_norm: float = 0.085, ry_norm: float = 0.060) -> str:
    W, H = img.size
    x0 = max(0, int((x_norm - rx_norm) * W))
    y0 = max(0, int((y_norm - ry_norm) * H))
    x1 = min(W, int((x_norm + rx_norm * 2.2) * W))
    y1 = min(H, int((y_norm + ry_norm) * H))
    recorte = img.crop((x0, y0, x1, y1))
    buf = io.BytesIO()
    recorte.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def cmd_calibrar(pdf_path: Path, dpi: int = 100):
    print(f"Calibrando gabarito com: {pdf_path}")
    esperado_por_pg: dict[int, list[dict]] = {}
    for p in CATALOGO_PB:
        esperado_por_pg.setdefault(p["pagina"], []).append(p)

    gabarito_pontos = []
    divergencias = []

    with tempfile.TemporaryDirectory(prefix="sudema_cal_") as td:
        paginas = renderizar_pdf(pdf_path, Path(td), p_ini=2, p_fim=34, dpi=dpi)
        print(f"Paginas renderizadas: {len(paginas)} (2 a 34)")
        for pg in sorted(esperado_por_pg.keys()):
            if pg not in paginas:
                divergencias.append(f"Pagina {pg} ausente no PDF.")
                continue
            achados, W, H = detectar_icones_pagina(paginas[pg])
            esp = esperado_por_pg[pg]
            if len(achados) != len(esp):
                divergencias.append(
                    f"Pagina {pg}: esperado {len(esp)} icones, detectado {len(achados)} -> {[(a['status'], a['x_norm'], a['y_norm']) for a in achados]}"
                )
                print(f"  [ALERTA] p.{pg:02d}: esperado={len(esp)} detectado={len(achados)}")
                continue
            for item, ic in zip(esp, achados):
                if item["status_ref"] != ic["status"]:
                    divergencias.append(
                        f"Pagina {pg} ({item['id']} {item['praia']}): status esperado={item['status_ref']}, detectado={ic['status']}"
                    )
                gabarito_pontos.append(
                    {
                        "id": item["id"],
                        "pagina": pg,
                        "municipio": item["municipio"],
                        "praia": item["praia"],
                        "referencia": item["referencia"],
                        "x_norm": ic["x_norm"],
                        "y_norm": ic["y_norm"],
                        "w_norm": ic["w_norm"],
                        "h_norm": ic["h_norm"],
                        "status_calibracao": ic["status"],
                    }
                )
            resumo_pg = ", ".join(f"{it['id']}:{ic['status'][0].upper()}" for it, ic in zip(esp, achados))
            print(f"  [OK] p.{pg:02d}: {resumo_pg}")

    BASE_GEO.mkdir(parents=True, exist_ok=True)
    if divergencias:
        print("\nDIVERGENCIAS NA CALIBRACAO:")
        for d in divergencias:
            print(" -", d)
        sys.exit(2)

    gabarito = {
        "orgao": "SUDEMA-PB",
        "boletim_referencia": "51/2026",
        "pdf_referencia": pdf_path.name,
        "gerado_em": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "dpi_calibracao": dpi,
        "total_pontos": len(gabarito_pontos),
        "pontos": gabarito_pontos,
    }
    GABARITO_PATH.write_text(json.dumps(gabarito, ensure_ascii=False, indent=2), encoding="utf-8")
    n_imp = sum(1 for p in gabarito_pontos if p["status_calibracao"] == "impropria")
    print(f"\nGabarito salvo em: {GABARITO_PATH}")
    print(f"Total: {len(gabarito_pontos)} pontos ({len(gabarito_pontos) - n_imp} propria, {n_imp} impropria).")


def classificar_janela(arr: np.ndarray, x_norm: float, y_norm: float, rx_norm: float = 0.045, ry_norm: float = 0.032):
    H, W, _ = arr.shape
    x0 = max(0, int((x_norm - rx_norm) * W))
    y0 = max(0, int((y_norm - ry_norm) * H))
    x1 = min(W, int((x_norm + rx_norm) * W))
    y1 = min(H, int((y_norm + ry_norm) * H))
    sub = arr[y0:y1, x0:x1]
    green, red = mascaras_cores(sub, aplicar_mascara_layout=False)
    g_px = int(green.sum())
    r_px = int(red.sum())
    min_px = max(90, int(0.00018 * W * H))
    if g_px >= min_px and g_px > 3 * r_px:
        return "propria", g_px, r_px, False
    if r_px >= min_px and r_px > 3 * g_px:
        return "impropria", g_px, r_px, False
    return "sem_dado", g_px, r_px, True


def gerar_html_revisao(
    out_path: Path,
    numero: str,
    coleta_inicio: str,
    coleta_fim: str,
    emissao: str,
    proximo: str,
    pdf_name: str,
    resultados: list[dict],
    extras: list[dict],
):
    n_prop = sum(1 for r in resultados if r["status"] == "propria")
    n_imp = sum(1 for r in resultados if r["status"] == "impropria")
    n_sem = sum(1 for r in resultados if r["status"] == "sem_dado")
    n_mud = sum(1 for r in resultados if r["mudou"])
    n_ale = sum(1 for r in resultados if r["alerta"])

    cards_destaque = []
    for r in resultados:
        if r["status"] != "propria" or r["mudou"] or r["alerta"]:
            badge_cls = {"propria": "ok", "impropria": "bad", "sem_dado": "warn"}[r["status"]]
            badge_txt = {"propria": "Própria", "impropria": "Imprópria", "sem_dado": "Sem dado"}[r["status"]]
            motivo = []
            if r["status"] == "impropria":
                motivo.append("Imprópria")
            if r["mudou"]:
                motivo.append(f"Mudou de {r['status_anterior']}")
            if r["alerta"]:
                motivo.append("Alerta de leitura")
            img_tag = f'<img src="data:image/png;base64,{r["crop_b64"]}" alt="{html.escape(r["id"])}">' if r.get("crop_b64") else ""
            cards_destaque.append(
                f"""<div class="card">
                  <div class="card-head">
                    <strong>{html.escape(r['id'])} - {html.escape(r['praia'])}</strong>
                    <span class="badge {badge_cls}">{badge_txt}</span>
                  </div>
                  <div class="meta">{html.escape(r['municipio'])} | {html.escape(r['referencia'])} | p.{r['pagina']}</div>
                  <div class="meta">Motivo: {html.escape(', '.join(motivo))} (verde={r['g_px']} px, vermelho={r['r_px']} px)</div>
                  {img_tag}
                </div>"""
            )

    linhas_tabela = []
    for r in resultados:
        badge_cls = {"propria": "ok", "impropria": "bad", "sem_dado": "warn"}[r["status"]]
        badge_txt = {"propria": "Própria", "impropria": "Imprópria", "sem_dado": "Sem dado"}[r["status"]]
        mud_txt = "Sim" if r["mudou"] else "Não"
        ale_txt = "Verificar" if r["alerta"] else "OK"
        linhas_tabela.append(
            f"<tr><td>{html.escape(r['id'])}</td><td>{r['pagina']}</td><td>{html.escape(r['municipio'])}</td>"
            f"<td>{html.escape(r['praia'])}</td><td>{html.escape(r['referencia'])}</td>"
            f"<td><span class='badge {badge_cls}'>{badge_txt}</span></td>"
            f"<td>{r['g_px']}</td><td>{r['r_px']}</td><td>{mud_txt}</td><td>{ale_txt}</td></tr>"
        )

    extras_html = ""
    if extras:
        itens = "".join(
            f"<li>Página {e['pagina']}: ícone {e['status']} em x={e['x_norm']}, y={e['y_norm']}</li>"
            for e in extras
        )
        extras_html = f"<section class='alerta-box'><h2>Ícones extras ou deslocados detectados</h2><ul>{itens}</ul></section>"

    doc = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Conferência visual - Boletim {html.escape(numero)}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #1b242c; background: #f7f9fb; }}
  h1, h2 {{ margin: 0 0 8px; }}
  .resumo {{ display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 20px; }}
  .kpi {{ background: #fff; border: 1px solid #d5dde5; border-radius: 8px; padding: 10px 14px; font-size: 14px; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; margin-bottom: 24px; }}
  .card {{ background: #fff; border: 1px solid #d5dde5; border-radius: 8px; padding: 12px; }}
  .card-head {{ display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }}
  .card img {{ width: 100%; border-radius: 4px; border: 1px solid #e1e6ec; margin-top: 8px; }}
  .meta {{ font-size: 12px; color: #4d5d6b; margin-top: 2px; }}
  .badge {{ display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }}
  .badge.ok {{ background: #e3f5e8; color: #125d2c; }}
  .badge.bad {{ background: #fce6e6; color: #9c1414; }}
  .badge.warn {{ background: #fff4db; color: #805200; }}
  .alerta-box {{ background: #fff4db; border: 1px solid #e6c675; border-radius: 8px; padding: 12px; margin-bottom: 20px; }}
  table {{ width: 100%; border-collapse: collapse; background: #fff; font-size: 13px; }}
  th, td {{ border-bottom: 1px solid #e5ebf0; padding: 6px 8px; text-align: left; }}
  th {{ background: #eef3f7; }}
</style>
</head>
<body>
  <h1>Conferência visual - Relatório {html.escape(numero)}</h1>
  <p class="meta">Arquivo: {html.escape(pdf_name)} | Coleta: {html.escape(coleta_inicio)} a {html.escape(coleta_fim)} | Emissão: {html.escape(emissao)} | Próximo previsto: {html.escape(proximo)}</p>
  <div class="resumo">
    <div class="kpi"><strong>Total:</strong> {len(resultados)}</div>
    <div class="kpi"><strong>Próprias:</strong> {n_prop}</div>
    <div class="kpi"><strong>Impróprias:</strong> {n_imp}</div>
    <div class="kpi"><strong>Sem dado:</strong> {n_sem}</div>
    <div class="kpi"><strong>Alterações vs anterior:</strong> {n_mud}</div>
    <div class="kpi"><strong>Alertas:</strong> {n_ale}</div>
    <div class="kpi"><strong>Ícones extras:</strong> {len(extras)}</div>
  </div>
  {extras_html}
  <h2>Pontos em destaque (impróprios, alterados ou com alerta)</h2>
  <div class="grid">{''.join(cards_destaque) if cards_destaque else '<p>Nenhum ponto em destaque.</p>'}</div>
  <h2>Todos os 62 pontos</h2>
  <table>
    <thead><tr><th>ID</th><th>Pág.</th><th>Município</th><th>Praia</th><th>Referência</th><th>Status</th><th>Verde px</th><th>Vermelho px</th><th>Mudou?</th><th>Leitura</th></tr></thead>
    <tbody>{''.join(linhas_tabela)}</tbody>
  </table>
</body>
</html>"""
    out_path.write_text(doc, encoding="utf-8")


def carregar_status_anterior() -> tuple[str | None, dict[str, str]]:
    if not PRODUCAO_JSON_PATH.exists():
        return None, {}
    dados = json.loads(PRODUCAO_JSON_PATH.read_text(encoding="utf-8"))
    num = dados.get("boletim", {}).get("numero")
    mapa = {p["id"]: p["status"] for p in dados.get("pontos", [])}
    return num, mapa


def resolver_geojson_base(geojson_override: str | Path | None = None) -> Path:
    """Resolve a base GeoJSON: usa --geojson, senao o maior _vXX em base_geo, senao o legado."""
    if geojson_override:
        caminho = Path(geojson_override)
        if not caminho.exists():
            raise FileNotFoundError(f"Base geografica nao encontrada: {caminho}")
        return caminho

    candidatos = []
    if BASE_GEO.exists():
        for fp in BASE_GEO.iterdir():
            if not fp.is_file():
                continue
            m = GEOJSON_VERSAO_RE.match(fp.name)
            if m:
                candidatos.append((int(m.group(1)), fp.stat().st_mtime, fp.name, fp))
    if candidatos:
        candidatos.sort(key=lambda item: (item[0], item[1], item[2]))
        return candidatos[-1][3]
    return GEOJSON_PATH


def _validar_data_iso(nome: str, valor: str, erros: list[str]) -> datetime | None:
    txt = (valor or "").strip()
    if not txt:
        erros.append(f"Data obrigatoria vazia: {nome}.")
        return None
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", txt):
        erros.append(f"Data fora do formato AAAA-MM-DD ({nome}): {txt!r}.")
        return None
    try:
        return datetime.strptime(txt, "%Y-%m-%d")
    except ValueError:
        erros.append(f"Data invalida ({nome}): {txt!r}.")
        return None


def validar_para_aplicar(
    numero: str,
    coleta_inicio: str,
    coleta_fim: str,
    emissao: str,
    proximo: str,
    resultados: list[dict],
) -> list[str]:
    erros: list[str] = []
    if not (numero or "").strip():
        erros.append("Numero do relatorio vazio (--numero).")

    ids_unicos = {r["id"] for r in resultados}
    if len(resultados) < TOTAL_PONTOS_ESPERADO or len(ids_unicos) < TOTAL_PONTOS_ESPERADO:
        erros.append(
            f"Quantidade insuficiente de pontos: {len(resultados)} registros ({len(ids_unicos)} IDs unicos); esperado {TOTAL_PONTOS_ESPERADO}."
        )

    alertas = [r["id"] for r in resultados if r.get("alerta")]
    if alertas:
        erros.append(f"Existem {len(alertas)} alerta(s) de leitura: {', '.join(alertas)}.")

    dt_ini = _validar_data_iso("--coleta-inicio", coleta_inicio, erros)
    dt_fim = _validar_data_iso("--coleta-fim", coleta_fim, erros)
    _validar_data_iso("--emissao", emissao, erros)
    _validar_data_iso("--proximo", proximo, erros)
    if dt_ini and dt_fim and dt_fim < dt_ini:
        erros.append(f"Periodo de coleta invertido: --coleta-fim ({coleta_fim}) anterior a --coleta-inicio ({coleta_inicio}).")
    return erros


def aplicar_atualizacao(
    numero: str,
    coleta_inicio: str,
    coleta_fim: str,
    emissao: str,
    proximo: str,
    pdf_url: str,
    resultados: list[dict],
    geojson_path: str | Path | None = None,
):
    erros = validar_para_aplicar(numero, coleta_inicio, coleta_fim, emissao, proximo, resultados)
    if erros:
        print("ERRO: gravacao de docs/dados/pb_sudema.json recusada:", file=sys.stderr)
        for err in erros:
            print(f" - {err}", file=sys.stderr)
        sys.exit(2)

    base_geojson = resolver_geojson_base(geojson_path)
    if not base_geojson.exists():
        raise FileNotFoundError(f"Base geografica nao encontrada: {base_geojson}")
    print(f"Base geografica utilizada: {base_geojson}")

    geojson = json.loads(base_geojson.read_text(encoding="utf-8"))
    coords_por_id = {}
    for feat in geojson["features"]:
        props = feat.get("properties") or {}
        pid = props["id"]
        coords = feat["geometry"]["coordinates"]
        if not isinstance(coords, (list, tuple)) or len(coords) < 2:
            raise ValueError(f"Geometria invalida para {pid} em {base_geojson}")
        lon, lat = coords[:2]
        precisao_val = str(props.get("precisao") or "aproximada").strip() or "aproximada"
        confianca_raw = props.get("confianca")
        confianca_val = (
            str(confianca_raw).strip()
            if confianca_raw is not None and str(confianca_raw).strip()
            else None
        )
        coords_por_id[pid] = {
            "lat": round(float(lat), 6),
            "lon": round(float(lon), 6),
            "metodo_coord": props.get("metodo", "osm"),
            "precisao_coord": precisao_val,
            "confianca": confianca_val,
        }

    pontos_out = []
    for idx, r in enumerate(resultados, start=1):
        c = coords_por_id.get(r["id"])
        if not c:
            raise ValueError(f"Coordenada ausente para {r['id']} em {base_geojson}")
        pontos_out.append(
            {
                "id": r["id"],
                "ordem": idx,
                "pagina_pdf": r["pagina"],
                "uf": "PB",
                "municipio": r["municipio"],
                "praia": r["praia"],
                "referencia": r["referencia"],
                "status": r["status"],
                "categoria_conama": None,
                "raio_restricao_m": 100,
                "lat": c["lat"],
                "lon": c["lon"],
                "precisao_coord": c["precisao_coord"],
                "confianca": c["confianca"],
            }
        )

    num_ant, _ = carregar_status_anterior()
    if PRODUCAO_JSON_PATH.exists():
        HISTORICO_DIR.mkdir(parents=True, exist_ok=True)
        tag = re.sub(r"[^0-9A-Za-z_-]", "_", num_ant or "anterior")
        backup_path = HISTORICO_DIR / f"pb_sudema_{tag}.json"
        if not backup_path.exists():
            shutil.copy2(PRODUCAO_JSON_PATH, backup_path)
            print(f"Backup preservado em: {backup_path}")

    n_prop = sum(1 for p in pontos_out if p["status"] == "propria")
    n_imp = sum(1 for p in pontos_out if p["status"] == "impropria")
    n_sem = sum(1 for p in pontos_out if p["status"] == "sem_dado")

    payload = {
        "schema_versao": "1.1",
        "uf": "PB",
        "estado": "Paraíba",
        "orgao": {
            "sigla": "SUDEMA",
            "nome": "Superintendência de Administração do Meio Ambiente",
            "coordenadoria": "Coordenadoria de Medições Ambientais (CMA)",
            "portal_url": "https://sudema.pb.gov.br/qualidade-do-ambiente/qualidade-dos-mares",
            "ouvidoria_telefone": "(83) 3690-1986 / (83) 98814-7699",
            "ouvidoria_email": "ouvidoria@sudema.pb.gov.br",
        },
        "boletim": {
            "numero": numero,
            "coleta_inicio": coleta_inicio,
            "coleta_fim": coleta_fim,
            "emissao": emissao,
            "proximo_boletim": proximo,
            "validade_dias_alerta": 10,
            "pdf_url": pdf_url,
            "total_pontos_declarado": 62,
            "raio_restricao_m": 100,
            "frase_restricao": "Evite o mar até 100 m à direita e à esquerda deste ponto (regra oficial da SUDEMA).",
        },
        "notas": {
            "regra_restricao_oficial": "Conforme a SUDEMA, os trechos impróprios restringem-se exclusivamente aos 100 metros à direita e à esquerda do ponto de coleta. O restante da praia é considerado apto para banho até nova avaliação.",
            "aviso_chuva_geral": "Orientação geral de saúde ambiental (não consta no texto da SUDEMA): após chuvas fortes, evite o banho de mar por 24 horas devido ao carreamento de poluentes pelas águas pluviais.",
            "aviso_coordenadas": "A SUDEMA divulga os pontos em mapas-imagem, sem tabela pública de coordenadas. As posições deste mapa foram georreferenciadas com base em vias e feições abertas do OpenStreetMap e nos mapas oficiais, devendo ser lidas como posição aproximada.",
            "aviso_responsabilidade": "Ferramenta independente de utilidade pública, sem vínculo com o órgão ambiental. Não substitui a sinalização oficial nas praias nem as orientações dos guarda-vidas.",
        },
        "resumo": {
            "total": len(pontos_out),
            "propria": n_prop,
            "impropria": n_imp,
            "sem_dado": n_sem,
            "municipios": len({p["municipio"] for p in pontos_out}),
        },
        "base_geo": base_geojson.name,
        "atualizado_em": datetime.now().strftime("%Y-%m-%d"),
        "pontos": pontos_out,
    }

    DOCS_DADOS.mkdir(parents=True, exist_ok=True)
    PRODUCAO_JSON_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Atualizado: {PRODUCAO_JSON_PATH} ({PRODUCAO_JSON_PATH.stat().st_size} bytes)")


def cmd_ler(args):
    if not GABARITO_PATH.exists():
        raise FileNotFoundError(f"Gabarito nao encontrado: {GABARITO_PATH}. Execute --calibrar primeiro.")
    gabarito = json.loads(GABARITO_PATH.read_text(encoding="utf-8"))
    pontos_gab = gabarito["pontos"]
    por_pagina: dict[int, list[dict]] = {}
    for pt in pontos_gab:
        por_pagina.setdefault(pt["pagina"], []).append(pt)

    num_ant, status_ant = carregar_status_anterior()
    resultados = []
    extras = []

    with tempfile.TemporaryDirectory(prefix="sudema_ler_") as td:
        paginas = renderizar_pdf(Path(args.ler), Path(td), p_ini=2, p_fim=34, dpi=args.dpi)
        print(f"Lendo {args.ler} ({len(paginas)} paginas de mapa)...")
        for pg in sorted(por_pagina.keys()):
            if pg not in paginas:
                for pt in por_pagina[pg]:
                    resultados.append(
                        {
                            "id": pt["id"],
                            "pagina": pg,
                            "municipio": pt["municipio"],
                            "praia": pt["praia"],
                            "referencia": pt["referencia"],
                            "status": "sem_dado",
                            "status_anterior": status_ant.get(pt["id"], ""),
                            "mudou": False,
                            "alerta": True,
                            "g_px": 0,
                            "r_px": 0,
                            "crop_b64": "",
                        }
                    )
                continue
            img = Image.open(paginas[pg]).convert("RGB")
            arr = np.array(img)
            # Checa cada ponto esperado no gabarito
            esperados_pg = por_pagina[pg]
            for pt in esperados_pg:
                st, g_px, r_px, alerta = classificar_janela(arr, pt["x_norm"], pt["y_norm"])
                st_old = status_ant.get(pt["id"], "")
                mudou = bool(st_old and st_old != st)
                crop = ""
                if st != "propria" or mudou or alerta:
                    crop = crop_base64(img, pt["x_norm"], pt["y_norm"])
                resultados.append(
                    {
                        "id": pt["id"],
                        "pagina": pg,
                        "municipio": pt["municipio"],
                        "praia": pt["praia"],
                        "referencia": pt["referencia"],
                        "status": st,
                        "status_anterior": st_old,
                        "mudou": mudou,
                        "alerta": alerta,
                        "g_px": g_px,
                        "r_px": r_px,
                        "crop_b64": crop,
                    }
                )
            # Varredura completa para achar icones extras ou deslocados
            achados_pg, _, _ = detectar_icones_pagina(paginas[pg])
            for ic in achados_pg:
                casou = any(abs(ic["x_norm"] - pt["x_norm"]) <= 0.045 and abs(ic["y_norm"] - pt["y_norm"]) <= 0.035 for pt in esperados_pg)
                if not casou:
                    extras.append({"pagina": pg, **ic})

    n_prop = sum(1 for r in resultados if r["status"] == "propria")
    n_imp = sum(1 for r in resultados if r["status"] == "impropria")
    n_sem = sum(1 for r in resultados if r["status"] == "sem_dado")
    n_ale = sum(1 for r in resultados if r["alerta"])

    print(f"Resultado: {len(resultados)} pontos | {n_prop} propria | {n_imp} impropria | {n_sem} sem_dado | {n_ale} alertas | {len(extras)} extras")
    for r in resultados:
        if r["status"] != "propria" or r["alerta"]:
            print(f"  -> {r['id']} (p.{r['pagina']:02d}) {r['municipio']} - {r['praia']} ({r['referencia']}): {r['status']} [G={r['g_px']}, R={r['r_px']}]")
    for e in extras:
        print(f"  [EXTRA] p.{e['pagina']:02d}: {e['status']} em ({e['x_norm']}, {e['y_norm']})")

    tag_num = re.sub(r"[^0-9A-Za-z_-]", "_", args.numero)
    out_html = Path(args.relatorio) if args.relatorio else (RAIZ / f"revisao_boletim_{tag_num}.html")
    gerar_html_revisao(
        out_html,
        args.numero,
        args.coleta_inicio,
        args.coleta_fim,
        args.emissao,
        args.proximo,
        Path(args.ler).name,
        resultados,
        extras,
    )
    print(f"Relatorio visual salvo em: {out_html}")

    if args.aplicar:
        if extras:
            print(f"AVISO: {len(extras)} icone(s) extra(s) ou deslocado(s) detectado(s) fora do gabarito. Confira no HTML de revisao.")
        aplicar_atualizacao(
            args.numero,
            args.coleta_inicio,
            args.coleta_fim,
            args.emissao,
            args.proximo,
            args.pdf_url,
            resultados,
            geojson_path=args.geojson or None,
        )


def main():
    p = argparse.ArgumentParser(description="Calibra gabarito e le boletins semanais em PDF-imagem da SUDEMA-PB.")
    p.add_argument("--calibrar", help="Caminho do PDF de referencia para calibrar o gabarito (ex.: b51.pdf)")
    p.add_argument("--ler", help="Caminho do PDF semanal para ler os 62 pontos")
    p.add_argument("--numero", default="51/2026", help="Numero do relatorio (ex.: 52/2026)")
    p.add_argument("--coleta-inicio", default="", help="Data inicial da coleta (YYYY-MM-DD)")
    p.add_argument("--coleta-fim", default="", help="Data final da coleta (YYYY-MM-DD)")
    p.add_argument("--emissao", default="", help="Data de emissao do relatorio (YYYY-MM-DD)")
    p.add_argument("--proximo", default="", help="Data prevista do proximo relatorio (YYYY-MM-DD)")
    p.add_argument("--pdf-url", default="https://sudema.pb.gov.br/qualidade-do-ambiente/qualidade-dos-mares", help="URL oficial do PDF")
    p.add_argument("--dpi", type=int, default=100, help="Resolucao de renderizacao (padrao: 100)")
    p.add_argument("--relatorio", default="", help="Caminho de saida do HTML de conferencia visual")
    p.add_argument("--geojson", default="", help="Caminho opcional da base GeoJSON (padrao: maior pb_sudema_pontos_vXX.geojson em base_geo/, ou pb_sudema_pontos.geojson)")
    p.add_argument("--aplicar", action="store_true", help="Grava o novo docs/dados/pb_sudema.json apos validacao e backup")
    args = p.parse_args()

    if args.calibrar:
        cmd_calibrar(Path(args.calibrar), dpi=args.dpi)
    elif args.ler:
        cmd_ler(args)
    else:
        p.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
