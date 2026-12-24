# Mapa de Balneabilidade das Praias

Iniciativa independente, leve e gratuita de utilidade pública para facilitar a consulta dos boletins semanais de balneabilidade no celular. Não possui vínculo com órgãos ambientais, empresas ou clientes.

## Estrutura de pastas

- `docs/`: site pronto para publicar no GitHub Pages (`index.html`, estilos, script e arquivos JSON leves).
- `base_geo/`: cadastro mestre geográfico (`pb_sudema_pontos.geojson` e versões novas `pb_sudema_pontos_vXX.geojson` para abrir e ajustar no QGIS), planilha de conferência (`validacao_coordenadas.csv`) e gabarito de posição dos ícones no PDF (`pb_sudema_gabarito_pdf.json`). O script detecta automaticamente a versão `_vXX` mais recente (com fallback para `pb_sudema_pontos.geojson` ou seleção manual via `--geojson`).
- `boletins/pb_sudema/`: cópias locais dos PDFs oficiais (ignoradas pelo Git para não pesar no repositório) e pasta `historico/` com cópias das versões anteriores de `pb_sudema.json`.
- `scripts/`: scripts Python de leitura do PDF-imagem, geocodificação e o atalho `atualizar_semana.bat`.

## Como testar no seu computador

O navegador bloqueia a leitura de arquivos `.json` quando você abre `index.html` com duplo clique direto. Para testar localmente, abra o PowerShell ou prompt dentro da pasta do projeto e rode:

```powershell
cd docs
python -m http.server 8080
```

Depois abra `http://localhost:8080` no navegador do computador (para simular tela de celular, pressione `F12` e ative o ícone de telefone).

## Como atualizar toda semana (fluxo assistido)

1. Baixe manualmente o PDF mais recente na página oficial da SUDEMA (`https://sudema.pb.gov.br/qualidade-do-ambiente/qualidade-dos-mares`).
   - Atenção de segurança: nunca use robôs que interpretem o texto HTML da página da SUDEMA; baixe apenas o arquivo PDF.
2. Dê duplo clique em `scripts\atualizar_semana.bat`.
3. Arraste o PDF para a janela e informe número do relatório, datas e o link oficial do PDF.
4. O script lê os 62 pontos no PDF-imagem, verifica ícones novos ou deslocados e abre um relatório visual (`revisao_boletim_*.html`) no navegador com recortes dos pontos impróprios, alterados ou com alerta.
5. Só depois de conferir os recortes, digite `S` para gravar o novo `docs\dados\pb_sudema.json` (a versão anterior fica salva automaticamente em `boletins\pb_sudema\historico\`).
6. Para publicar uma atualização no repositório, envie as alterações pela sua branch e abra um pull request para `main`. Depois do merge, o GitHub Pages atualiza o site se estiver configurado para `main` e `/docs` (veja abaixo).

## Como conferir ou ajustar coordenadas no QGIS

1. Abra `base_geo\pb_sudema_pontos_v02.geojson` (versão em uso no site) no QGIS (sistema de referência `EPSG:4326`).
2. Compare cada ponto com imagem de satélite e com `base_geo\validacao_coordenadas_v02.csv` (a coluna `confianca` destaca onde vale olhar primeiro).
3. Se mover algum ponto no QGIS, salve como versão nova (`pb_sudema_pontos_v03.geojson`, `_v04` etc.) mantendo o campo `id` (`PB-01` a `PB-62`) intacto. Na próxima atualização via `atualizar_semana.bat` (ou rodando `extrair_gabarito_e_ler_sudema.py --ler ... --aplicar`), o script detecta automaticamente a versão `_vXX` mais recente (ou use `--geojson`) e puxa as coordenadas X/Y e o campo `confianca`.

## Como adicionar estados vizinhos (PE, RN, AL)

A estrutura já é multiestado:

1. Crie `docs/dados/<uf>_<orgao>.json` seguindo o mesmo formato de `docs/dados/pb_sudema.json` (campos `schema_versao`, `uf`, `estado`, `orgao`, `boletim`, `notas`, `resumo`, `pontos`).
2. Registre o novo estado em `docs/dados/estados.json` dentro de `estados` (e retire da lista `em_breve`).
3. O seletor do topo da página passa a mostrar automaticamente o novo estado.

## Como publicar no GitHub Pages

O site estático fica em `docs/`. Depois de incorporar as alterações à branch `main`:

1. No GitHub, acesse **Settings** > **Pages** > **Build and deployment** e selecione **Deploy from a branch**.
2. Escolha a branch `main` e a pasta `/docs`, depois clique em **Save**.
3. Para que o site seja público, o repositório precisa ser público ou o plano da conta precisa permitir GitHub Pages público em repositórios privados. Não altere a visibilidade do repositório sem autorização.
4. Após a publicação, o GitHub informa o endereço do site, normalmente `https://<organização>.github.io/<repositório>/`.

## Fontes e normas

- SUDEMA-PB (Superintendência de Administração do Meio Ambiente): relatórios semanais em PDF e regra de restrição de 100 m à direita e à esquerda de cada ponto impróprio.
- Resolução CONAMA nº 274/2000: critérios federais de balneabilidade (própria e imprópria).
- OpenStreetMap (dados abertos de vias e linha de costa para geocodificação aproximada dos pontos).
- Leaflet 1.9.4 e OpenStreetMap (carregados sob demanda apenas quando o usuário abre a aba Mapa).
