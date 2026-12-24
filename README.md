# Mapa de Balneabilidade das Praias

Iniciativa independente e gratuita para consultar boletins semanais de balneabilidade pelo celular. O site está em `docs/` e usa os dados oficiais da SUDEMA-PB, com lista de praias, filtros e mapa interativo.

## Testar localmente

Na raiz do repositório, inicie um servidor estático:

```powershell
cd docs
python -m http.server 8080
```

Abra `http://localhost:8080`. Também é possível executar `abrir_teste_local.bat` no Windows.

## Estrutura

- `docs/`: site pronto para hospedagem estática e os dados JSON consumidos pelo navegador.
- `base_geo/`: cadastro geográfico e arquivos de conferência das coordenadas.
- `scripts/`: ferramentas locais para revisar e atualizar os dados.
- `boletins/pb_sudema/historico/`: cópias versionadas dos dados publicados.

Consulte [LEIA-ME.md](LEIA-ME.md) para o fluxo de atualização, fontes, metodologia e instruções de publicação.

## GitHub Pages

Depois que as alterações forem incorporadas a `main`, configure em **Settings > Pages** a publicação por branch, selecionando `main` e a pasta `/docs`. A disponibilidade de Pages para um repositório privado depende do plano da conta; não altere a visibilidade do repositório sem autorização.