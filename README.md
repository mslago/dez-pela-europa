# Dez pela Europa

Planeador de viagem de grupo pela Europa para o verão de 2027. Permite editar o itinerário, comparar meios de transporte, pesquisar e comparar alojamentos (**Hostel**, **Airbnb / Apartamento** e **Hotel**) nas datas exatas de cada paragem, visualizar o percurso no mapa e sincronizar o plano em tempo real num servidor privado.

## Executar em servidor privado (recomendado)

Com **Node.js 20+** instalado (sem dependências externas):

```bash
node server.mjs
```

Abre `http://localhost:8000` (ou expõe a porta via Cloudflare Tunnel / Tailscale / reverse proxy para o grupo).

O servidor privado ativa automaticamente:
- **Sincronização em tempo real (SSE)** do plano ativo, versões guardadas e favoritos/votos de alojamentos entre todos os amigos (`data/group-store.json`).
- **Pesquisa de alojamentos por datas (`/api/stays/search`)** com cache em disco de 24h (`data/cache/`):
  - **Sem chave API:** pesquisa propriedades reais em cada cidade via **OpenStreetMap Overpass** com estimativas calibradas para agosto de 2027 + botões diretos preenchidos com datas e viajantes para **Airbnb (grupo inteiro e divisão inteligente 5+5)**, **Booking.com**, **Hostelworld** e **Google Hotels**.
  - **Com `SERPAPI_KEY` (opcional):** copia `.env.example` para `.env` e define `SERPAPI_KEY=...` para obter preços em EUR, fotos e avaliações em tempo real via *Google Hotels & Google Vacation Rentals*.

## Modo estático (ex.: GitHub Pages)

A pasta `dist/` continua a funcionar de forma autónoma como site estático (guardando dados no navegador e mantendo o comparador Hostel/Airbnb/Hotel e todos os links diretos por datas):

```bash
python3 -m http.server 8000 --directory dist
```

## Testes

```bash
npm test
```

Ou individualmente:

```bash
node tests/model.test.mjs
node tests/map.test.mjs
node tests/sortable.test.mjs
node tests/server.test.mjs
```
