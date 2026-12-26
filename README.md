# Dez pela Europa

Planeador de viagem de grupo pela Europa, pensado para o verão de 2027. Permite editar o itinerário, comparar os meios de transporte, visualizar o percurso no mapa e recalcular o orçamento.

## Executar localmente

O projeto é uma aplicação estática em HTML, CSS e JavaScript (ES modules), sem dependências de instalação.

```bash
python3 -m http.server 8000 --directory dist
```

Abre http://localhost:8000 no navegador. A cartografia utiliza serviços externos; a alternativa OpenStreetMap está disponível se o mapa vetorial não carregar.

## Testes

Com Node.js instalado:

```bash
node tests/model.test.mjs
node tests/map.test.mjs
node tests/sortable.test.mjs
```

## Estrutura

- `dist/index.html`, `dist/style.css`: interface e temas.
- `dist/app.js`: aplicação e gestão de planos.
- `dist/catalog.js` e `dist/model.js`: catálogo, estimativas e cálculos.
- `dist/map.js`: cartografia e percurso.
- `dist/sortable.js`: reordenação animada.
- `dist/theme.js`: preferência de tema.
- `tests/`: testes de lógica, cartografia e reordenação.

As estimativas destinam-se ao planeamento; não representam preços de reservas em tempo real. Os planos e preferências são guardados no navegador; não há servidor de sincronização.
