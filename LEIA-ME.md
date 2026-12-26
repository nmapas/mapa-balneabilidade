# Mapa de Balneabilidade das Praias

Iniciativa independente, leve e gratuita de utilidade pública para facilitar a consulta dos boletins semanais de balneabilidade no celular. Não possui vínculo com órgãos ambientais, empresas ou clientes.

A versão 1 reúne 135 pontos de dois estados em uma única tela de mapa:

| Estado | Órgão | Pontos | De onde vêm os dados |
|---|---|---|---|
| Paraíba | SUDEMA | 62 | Relatório semanal em PDF (imagem), com conferência visual |
| Alagoas | IMA-AL | 73 | Consulta pública do portal Nossa Praia |

A tela tem busca por praia, rua ou cidade (nos dois estados), filtros por situação, botão "Perto de mim" e, na faixa de baixo, a troca de estado.

## Estrutura de pastas

- `docs/`: site publicado no GitHub Pages (`index.html`, estilos, script, a fonte Figtree em `docs/fonts/` e os arquivos de dados em `docs/dados/`: `estados.json`, `pb_sudema.json`, `al_ima.json` e `alertas.json`).
- `base_geo/`: posição dos pontos.
  - Paraíba: `pb_sudema_pontos.geojson` e versões novas `pb_sudema_pontos_vXX.geojson`, planilha de conferência (`validacao_coordenadas.csv`) e gabarito dos ícones no PDF (`pb_sudema_gabarito_pdf.json`). O script usa a versão `_vXX` mais recente (ou a indicada em `--geojson`).
  - Alagoas: `al_ima_pontos.geojson` (posição informada pelo próprio IMA-AL) e `al_ima_cadastro.json` (código AL-01 a AL-73 e município de cada ponto).
- `boletins/pb_sudema/`: cópias locais dos PDFs oficiais (ignoradas pelo Git para não pesar no repositório) e pasta `historico/` com cópias das versões anteriores de `pb_sudema.json`.
- `scripts/`: programas de atualização dos dados (Python) e os atalhos `atualizar_semana.bat` (Paraíba) e `publicar_site.bat`.

## Como testar no seu computador

O navegador bloqueia a leitura de arquivos `.json` quando você abre `index.html` com duplo clique direto. Para testar localmente, abra o PowerShell ou prompt dentro da pasta do projeto e rode:

```powershell
cd docs
python -m http.server 8080
```

Depois abra `http://localhost:8080` no navegador do computador (para simular tela de celular, pressione `F12` e ative o ícone de telefone).

## Como atualizar toda semana

### Paraíba (SUDEMA)

1. Baixe manualmente o PDF mais recente na página oficial da SUDEMA (`https://sudema.pb.gov.br/qualidade-do-ambiente/qualidade-dos-mares`).
   - Atenção de segurança: nunca use robôs que interpretem o texto HTML da página da SUDEMA; baixe apenas o arquivo PDF.
2. Dê duplo clique em `scripts\atualizar_semana.bat`.
3. Arraste o PDF para a janela e informe número do relatório, datas e o link oficial do PDF.
4. O script lê os 62 pontos no PDF-imagem, verifica ícones novos ou deslocados e abre um relatório visual (`revisao_boletim_*.html`) no navegador com recortes dos pontos impróprios, alterados ou com alerta.
5. Só depois de conferir os recortes, digite `S` para gravar o novo `docs\dados\pb_sudema.json` (a versão anterior fica salva automaticamente em `boletins\pb_sudema\historico\`).

### Alagoas (IMA-AL)

```powershell
python scripts\atualizar_al_ima.py
```

O script consulta o portal Nossa Praia e grava os dados. Se o IMA-AL criar um ponto novo, ele para e mostra o que incluir em `base_geo\al_ima_cadastro.json`. O portal não informa a data do próximo boletim, por isso o site avisa que o dado está vencido depois de 10 dias da publicação.

### Alertas (óleo)

Os alertas ficam em `docs\dados\alertas.json`, separados dos boletins. O resultado oficial do boletim não muda: o alerta aparece acima dele na ficha.

- Alerta que continua valendo: confira as fontes e atualize `ultima_conferencia`.
- Alerta suspenso pelo órgão: mude `situacao` para `encerrado` e atualize `ultima_conferencia`. O alerta de óleo nunca termina sozinho, só com comunicado do órgão.

### Colocar no ar

Dê duplo clique em `scripts\publicar_site.bat`, confira a lista de arquivos e digite `S`.

## Como conferir ou ajustar coordenadas

### Paraíba, no QGIS

1. Abra `base_geo\pb_sudema_pontos_v02.geojson` (versão em uso no site) no QGIS (sistema de referência `EPSG:4326`).
2. Compare cada ponto com imagem de satélite e com `base_geo\validacao_coordenadas_v02.csv` (a coluna `confianca` destaca onde vale olhar primeiro).
3. Se mover algum ponto no QGIS, salve como versão nova (`pb_sudema_pontos_v03.geojson`, `_v04` etc.) mantendo o campo `id` (`PB-01` a `PB-62`) intacto. Na próxima atualização via `atualizar_semana.bat` (ou rodando `extrair_gabarito_e_ler_sudema.py --ler ... --aplicar`), o script detecta automaticamente a versão `_vXX` mais recente (ou use `--geojson`) e puxa as coordenadas X/Y e o campo `confianca`.

## Como adicionar outro estado

1. Crie `docs/dados/<uf>_<orgao>.json` no mesmo formato dos estados atuais (campos `schema_versao`, `uf`, `estado`, `orgao`, `boletim`, `notas`, `resumo`, `pontos`).
2. Registre o estado em `docs/dados/estados.json`, dentro de `estados`, com `"ativo": true`, e retire-o da lista `em_breve`.
3. O estado passa a aparecer no mapa, na busca e na faixa de baixo.

Só a SUDEMA define a restrição de 100 m. Em Alagoas, `raio_restricao_m` e `frase_restricao` ficam vazios (`null`) e o mapa não desenha o círculo.

## Publicação no GitHub Pages

O site é publicado a partir da branch `main`, pasta `/docs`. Cada envio para o GitHub atualiza a página em alguns minutos. O `.gitignore` evita subir PDFs, relatórios temporários e configurações locais.

## Fontes e normas

- SUDEMA-PB (Superintendência de Administração do Meio Ambiente): relatórios semanais em PDF e regra de restrição de 100 m à direita e à esquerda de cada ponto impróprio.
- IMA-AL (Instituto do Meio Ambiente de Alagoas): portal Nossa Praia.
- Resolução CONAMA nº 274/2000: critérios federais de balneabilidade (própria e imprópria).
- IBGE: limites municipais usados para identificar o município dos pontos de Alagoas.
- OpenStreetMap: mapa de fundo e referências para a posição aproximada dos pontos da Paraíba.
- Leaflet 1.9.4 (biblioteca do mapa) e fonte Figtree (licença SIL Open Font).
