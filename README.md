# Trailstock

An outdoor gear catalog for the Cross-Application REST API Integration assignment. The local inventory supports creating, viewing, updating and deleting products. The partner inventory is read-only. Search and stock filters apply to both sections.

| Student | ID | Repository | Application |
| --- | --- | --- | --- |
| Artem Yuhai | 72709 | [Trailstock](https://github.com/vistula-team-project-72709/trailstock-rest) | [Live application](https://trailstock-rest.ayuhai1.workers.dev/) · [Products API](https://trailstock-rest.ayuhai1.workers.dev/api/products) |
| Kyrylo Yun | 71608 | [StudyMarket](https://github.com/vistula-team-project-71608/study-market) | [Live application](https://study-market-ruby.vercel.app/) · [Products API](https://study-market-ruby.vercel.app/api/products) |

**Public application** — https://trailstock-rest.ayuhai1.workers.dev/

**Endpoint for the partner backend** — https://trailstock-rest.ayuhai1.workers.dev/api/products

**Supplier endpoints** — [StudyMarket products in Trailstock](https://trailstock-rest.ayuhai1.workers.dev/api/external) · [Trailstock products in StudyMarket](https://study-market-ruby.vercel.app/api/external-products)

## Architecture

```mermaid
flowchart TB
  A["Trailstock web UI"] --> B["Trailstock backend · 72709"]
  C["StudyMarket web UI"] --> D["StudyMarket backend · 71608"]
  B -->|Local CRUD| E[("Trailstock D1")]
  D -->|Local CRUD| F[("StudyMarket PostgreSQL")]
  B -->|GET /api/products| D
  D -->|GET /api/products| B
```

The browser calls its own backend. Each backend exposes only its own records at `GET /api/products`. Trailstock calls the partner URL from `GET /api/external` and never connects to the other database. Keeping the two routes separate prevents recursive API requests.

The two sections load independently. A missing partner URL returns 503. If the partner times out after 4.5 seconds, returns an HTTP error or sends invalid data, the external endpoint returns 502. Local operations remain available. Click the refresh button to retry.

## Run locally

Install Node.js 24 or newer. The local server uses the built-in HTTP and SQLite modules and needs no package installation.

```sh
git clone https://github.com/vistula-team-project-72709/trailstock-rest.git
cd trailstock-rest
node server.js
```

Open [the catalog](http://127.0.0.1:8080) or [the JSON API](http://127.0.0.1:8080/api/products). The first product request initializes five sample products. The local database is saved in `trailstock.sqlite`. Stop with Ctrl+C.

To connect to the partner, set `PARTNER_API_URL` to the complete HTTPS product-list endpoint before starting the server. From the repository folder in PowerShell, run the following commands.

```powershell
$env:PARTNER_API_URL = "https://study-market-ruby.vercel.app/api/products"
node server.js
```

For a two-way test, stop the single server and run `node demo.js`. Open [Trailstock](http://127.0.0.1:8080) and [the test supplier](http://127.0.0.1:8081). Each instance uses its own SQLite file. Add a product on one side and refresh the other, then repeat in reverse. Run `node --test tests.js` for automated CRUD, isolation, outage, recovery, validation and restart checks.

## REST API

| Method | Path | Success |
| --- | --- | --- |
| GET | `/api/products` | 200, local products |
| GET | `/api/products/{id}` | 200, one local product |
| POST | `/api/products` | 201, created product |
| PUT | `/api/products/{id}` | 200, replaced product |
| DELETE | `/api/products/{id}` | 204, empty body |
| GET | `/api/external` | 200, partner products |
| GET | `/api/store` | 200, store name |

### Partner contract

Both backends request `GET /api/products` without an editor key. The [shared format](https://github.com/vistula-team-project-71608/study-market/blob/main/docs/api-contract.md) requires an ID, a name and a numeric price. Prices are in PLN. Each ID belongs to its source. Empty catalogs return `[]`.

Trailstock requires a name (1–80 characters), category (1–36 characters), price (0–999999.99 with at most two decimal places) and integer stock (0–99999) for local writes. StudyMarket supplies a category, stock quantity, description and currency. Trailstock displays the description under the product name, uses “Study supplies” when the category is missing and shows “Unknown” when stock is absent.

```sh
curl https://trailstock-rest.ayuhai1.workers.dev/api/products
```

Example response for a catalog with one item

```json
[
  {"id":1,"name":"Ridgeline 32L Pack","category":"Backpacks","price":349,"stock":12}
]
```

### Local CRUD example

The browser generates a random editor key and stores it in local storage. Products are public. Only the creating browser can edit or remove its entries through the interface. Clearing browser storage loses that access. Seed products are read-only in the public interface. The server stores only a hash of the key. An optional server-side `ADMIN_KEY` permits maintenance. Keep it private.

The following PowerShell commands create a product, read it, change its stock and delete it.

```powershell
$api = "http://127.0.0.1:8080/api/products"
$headers = @{"X-Editor-Key" = [guid]::NewGuid().ToString()}
$item = @{name="Aspen Daypack"; category="Backpacks"; price=165; stock=11}
$created = Invoke-RestMethod $api -Method Post -Headers $headers -ContentType "application/json" -Body ($item | ConvertTo-Json)
$url = "$api/$($created.id)"
Invoke-RestMethod $url
$item.stock = 6
Invoke-RestMethod $url -Method Put -Headers $headers -ContentType "application/json" -Body ($item | ConvertTo-Json)
Invoke-RestMethod $url -Method Delete -Headers $headers
```

Example PUT response with the creator's key

```json
{"id":6,"name":"Aspen Daypack","category":"Backpacks","price":165,"stock":6,"editable":true}
```

Invalid input returns 400, an absent or invalid key returns 401, a different owner's key returns 403 and a missing product returns 404. Writes require JSON for POST and PUT. An unavailable partner returns a JSON error such as

```json
{"error":"Partner API could not be reached. Try refreshing."}
```

## Deployment

The Worker uses the same REST handler as the local server. Run `node build.js` to bundle the interface and backend. Cloudflare D1 is bound as `DB`. The table definition is in `drizzle/0000_products.sql`. For a separate deployment, create a separate D1 database, change its name and ID in `wrangler.jsonc`, apply the SQL schema and deploy with Wrangler. `wrangler.jsonc` sets the Worker's `PARTNER_API_URL` to `https://study-market-ruby.vercel.app/api/products`. Pushing changes to `main` triggers a Cloudflare build.

## Screenshots

### Trailstock on Cloudflare

Trailstock lists its five outdoor products under **Our products**. The **Partner products** table shows five study supplies fetched from StudyMarket by the Worker.

![Trailstock showing outdoor gear and StudyMarket supplies](screenshots/trailstock-live.jpg)

### StudyMarket on Vercel

StudyMarket shows the same two inventories from the other side. Its backend retrieves the outdoor gear from Trailstock.

![StudyMarket showing its own supplies and Trailstock gear](screenshots/studymarket-live.jpg)

### Local demo and editing

The following two screenshots use the test supplier from `demo.js`. The Aspen Daypack row shows the edit and delete controls available to its creator.

![Trailstock local inventory and external test supplier](screenshots/catalog.jpg)

### Search across both sources

![Backpacks from the local inventory and the test supplier](screenshots/search.jpg)
