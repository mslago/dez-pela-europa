# Dez pela Europa

Planeador de viagem de grupo pela Europa para o verão de 2027. Permite editar o itinerário, comparar meios de transporte, pesquisar e comparar alojamentos (**Hostel**, **Airbnb / Apartamento** e **Hotel**) nas datas exatas de cada paragem, visualizar o percurso no mapa e publicar e comparar propostas independentes num servidor privado.

## Executar em servidor privado (recomendado)

Com **Node.js 20+** instalado (sem dependências externas):

```bash
cp .env.example .env
# Define GROUP_PASSWORD=uma_senha_do_grupo no .env para bloquear bots!
node server.mjs
```

Abre `http://localhost:8000` (ou expõe a porta via Cloudflare Tunnel / Tailscale / reverse proxy para o grupo).

O servidor privado ativa automaticamente:
- **Proteção anti-bot (`GROUP_PASSWORD`):** bloqueia todas as APIs (`/api/group`, `/api/shortlist`, `/api/stays/search`, `/api/events`) com cookie de sessão assinado (HMAC `HttpOnly`, válido por 60 dias), limite de tentativas de login por IP (`429`), limite de pesquisas externas por IP e cabeçalhos `X-Robots-Tag: noindex` + `/robots.txt`.
- **Itinerários pessoais:** cada navegador conserva o seu próprio rascunho. Editar um itinerário ou abrir um link partilhado nunca atualiza o plano dos outros amigos.
- **Propostas do grupo (SSE):** «Guardar proposta» publica uma cópia com nome, autor e notas. Os amigos podem abrir uma cópia, votar ou selecionar até quatro propostas para comparar. Propostas e favoritos são sincronizados em `data/group-store.json`.
- **Proteção de propostas:** apenas o navegador que publicou uma proposta pode eliminá-la, através de uma credencial aleatória guardada localmente (o servidor guarda apenas um hash). Alterar o nome não concede permissões. Propostas anteriores a esta atualização não têm proprietário verificável e não podem ser apagadas pela interface. Guardar 60 propostas atinge o limite sem apagar propostas existentes.
- **Preços de alojamento:** os preços selecionados guardam as datas e o número de hóspedes. Se esses dados mudarem, o orçamento regressa à estimativa até o preço ser atualizado. Preços encontrados externamente não garantem disponibilidade para o grupo.
- **Pesquisa de alojamentos por datas (`/api/stays/search`)** com cache em disco de 24h (`data/cache/`):
  - **Sem chave API:** pesquisa propriedades reais em cada cidade via **OpenStreetMap Overpass** com estimativas calibradas para agosto de 2027 + botões diretos preenchidos com datas e viajantes para **Airbnb (grupo inteiro e divisão inteligente 5+5)**, **Booking.com**, **Hostelworld** e **Google Hotels**.
  - **Com `SERPAPI_KEY` (opcional):** copia `.env.example` para `.env` e define `SERPAPI_KEY=...` para obter preços em EUR, fotos e avaliações em tempo real via *Google Hotels & Google Vacation Rentals*.

## Modo estático (ex.: GitHub Pages)

Sem o servidor privado, as propostas ficam no navegador; podes partilhar um roteiro através do link ou JSON, mas os votos e as propostas não se sincronizam.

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
