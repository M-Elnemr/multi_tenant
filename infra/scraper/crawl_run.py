"""Crawlee + Playwright runner for pages that need a real browser (JavaScript sites, a public Facebook page's About tab). Own process, one page at a time.

  python crawl_run.py <out.jsonl> <max_pages> <url> [<url> ...]

No login, no cookies: only what a visitor who is not signed in can see. One browser page at a time, 8-20 s random pause between pages, images and media blocked
(they cost memory and add nothing). Same-site links to the next listing page are followed up to max_pages.
"""
import asyncio
import json
import os
import random
import re
import sys
from urllib.parse import urljoin, urlparse

from crawlee import ConcurrencySettings
from crawlee.crawlers import PlaywrightCrawler, PlaywrightCrawlingContext

import extract

NEXT_TEXT = ("التالي", "التالى", "next", "›", "»", "المزيد")


async def main(out_path: str, max_pages: int, urls: list) -> None:
    out = open(out_path, "a", encoding="utf-8")
    hosts = {urlparse(u).netloc for u in urls}
    crawler = PlaywrightCrawler(max_requests_per_crawl=max_pages, concurrency_settings=ConcurrencySettings(max_concurrency=1, desired_concurrency=1), headless=True, browser_type="chromium",
                                browser_launch_options={"args": ["--disable-dev-shm-usage", "--no-sandbox", "--disable-gpu"], **({"executable_path": os.environ["CRAWL_CHROMIUM"]} if os.environ.get("CRAWL_CHROMIUM") else {})},
                                request_handler_timeout=__import__("datetime").timedelta(seconds=60))

    @crawler.router.default_handler
    async def handle(ctx: PlaywrightCrawlingContext) -> None:
        page = ctx.page
        await page.route("**/*", lambda route: route.abort() if route.request.resource_type in ("image", "media", "font") else route.continue_())
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(random.uniform(1.0, 2.5))
        title = await page.title()
        text = await page.inner_text("body")
        hrefs = await page.eval_on_selector_all("a[href]", "els => els.map(e => e.href)")
        blocks = await page.eval_on_selector_all('script[type="application/ld+json"]', "els => els.map(e => e.textContent)")
        rows = extract.rows_from_jsonld(blocks, ctx.request.url)
        if not rows:
            one = extract.contact_row_from_page(ctx.request.url, title, text, hrefs)
            rows = [one] if one else []
        for r in extract.merge_rows(rows):
            out.write(json.dumps(r, ensure_ascii=False) + "\n")
        out.flush()
        links = []
        for h in hrefs:
            if urlparse(h).netloc in hosts and re.search(r"(page=\d+|/page/\d+|[?&]p=\d+)", h):
                links.append(h)
        if links:
            await ctx.add_requests(links[:3])
        await asyncio.sleep(random.uniform(float(os.environ.get("CRAWL_PAUSE_MIN", "8")), float(os.environ.get("CRAWL_PAUSE_MAX", "20"))))   # politeness pause before the next page

    await crawler.run(urls)
    out.close()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], int(sys.argv[2]), sys.argv[3:]))
