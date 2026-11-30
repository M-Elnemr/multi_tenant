# scraper

A sidecar that runs the free scraping tools **on the server** for the admin's "Scrape jobs" screen. The backend starts a job, polls it and imports the finished rows itself;
this service never talks to the platform. No published port.

| tool | use | notes |
|---|---|---|
| `gmaps` | [gosom/google-maps-scraper](https://github.com/gosom/google-maps-scraper) v1.30.1 (MIT) | a search like «محامي في الزقازيق»; phones, address, rating, website |
| `scrapy` | public directory pages you give it | static HTML, robots.txt obeyed, one request at a time, 2.5 s delay |
| `crawlee` | Crawlee + Playwright (Chromium) | JavaScript pages and a public Facebook page's About tab, no login, 8-20 s pause per page |

Safety for a small server: one job at a time (at most 3 waiting), a result cap (500, pages 100), a hard timeout per tool, browser jobs refused while free memory is under 450 MB
(Scrapy 150 MB), a running job is stopped when memory drops under 120 MB, and the container has a memory limit and `oom_score_adj` so the kernel stops it before the database.

Google Maps and Facebook forbid scraping in their terms: keep the volume low. The result is only a list of prospects; nothing is ever sent automatically.

## API (all but `/health` need `X-Scraper-Secret`)
`GET /health` · `POST /jobs {tool, query | urls[], max, lang, email}` · `GET /jobs/{id}` · `GET /jobs/{id}/rows?offset&limit` · `POST /jobs/{id}/cancel`

## Tests
`pip install -r requirements-test.txt && playwright install chromium && pytest` (the Crawlee test is skipped when crawlee is not installed; extract/app/scrapy tests are offline fixtures).
Not covered by tests: a live Google Maps run (check it on the server after the first deploy).
