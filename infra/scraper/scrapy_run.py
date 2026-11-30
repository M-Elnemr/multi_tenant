"""Scrapy runner for public directory pages (static HTML). Started as its own process by app.py (one Twisted reactor per process).

  python scrapy_run.py <out.jsonl> <max_pages> <url> [<url> ...]

Polite by construction: robots.txt is obeyed, one request at a time, 2.5 s delay with auto-throttle, an honest user agent, same-site links only.
Per page it takes schema.org entities (JSON-LD) when there are any, otherwise every `tel:` link with its nearest heading as the business name.
"""
import json
import re
import sys
from urllib.parse import urljoin, urlparse

import scrapy
from scrapy.crawler import CrawlerProcess

import extract

NEXT_HINT = re.compile(r"(page=\d+|/page/\d+|[?&]p=\d+|/\d+/?$)", re.I)
NEXT_TEXT = ("التالي", "التالى", "next", "›", "»", "المزيد")


class DirectorySpider(scrapy.Spider):
    name = "directory"

    def __init__(self, out, max_pages, urls, **kw):
        super().__init__(**kw)
        self.out = open(out, "a", encoding="utf-8")
        self.max_pages = max_pages
        self.start_urls = urls
        self.hosts = {urlparse(u).netloc for u in urls}
        self.pages = 0

    def parse(self, response):
        self.pages += 1
        rows = extract.rows_from_jsonld(response.css('script[type="application/ld+json"]::text').getall(), response.url)
        if not rows:
            rows = self.rows_from_tel_links(response)
        if not rows:
            one = extract.contact_row_from_page(response.url, response.css("title::text").get() or "", " ".join(response.css("body *::text").getall()), response.css("a::attr(href)").getall())
            rows = [one] if one else []
        for r in extract.merge_rows(rows):
            self.out.write(json.dumps(r, ensure_ascii=False) + "\n")
        self.out.flush()
        if self.pages >= self.max_pages:
            return
        for a in response.css("a"):
            href, text = a.attrib.get("href"), " ".join(a.css("*::text").getall()).strip().lower()
            if not href or href.startswith(("mailto:", "tel:", "javascript:", "#")):
                continue
            url = urljoin(response.url, href)
            if urlparse(url).netloc not in self.hosts:
                continue
            if a.attrib.get("rel") == "next" or text in NEXT_TEXT or NEXT_HINT.search(urlparse(url).path + "?" + urlparse(url).query):
                yield response.follow(url, self.parse)

    def rows_from_tel_links(self, response):
        rows = []
        for a in response.css('a[href^="tel:"]'):
            phone = extract.normalize_phone(a.attrib["href"][4:])
            if not phone:
                continue
            card = a
            for _ in range(4):   # climb to the card that holds this number and a heading
                card = card.xpath("..")
                heading = card.css("h1::text, h2::text, h3::text, h4::text, h5::text, .title::text, .name::text").get()
                if heading and heading.strip():
                    break
            else:
                continue
            text = " ".join(card.css("*::text").getall())
            soc = extract.social_links(card.css("a::attr(href)").getall())
            rows.append({"externalRef": response.url + "#" + phone, "name": re.sub(r"\s+", " ", heading).strip(), "category": None, "phones": [phone] + [p for p in extract.find_phones(text) if p != phone],
                         "address": None, "city": None, "website": None, "facebook": soc["facebook"], "instagram": soc["instagram"], "email": (extract.find_emails(text) or [None])[0],
                         "lat": None, "lng": None, "rating": None})
        return rows


if __name__ == "__main__":
    out, max_pages, urls = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
    process = CrawlerProcess(settings={
        "ROBOTSTXT_OBEY": True, "CONCURRENT_REQUESTS": 1, "DOWNLOAD_DELAY": 2.5, "AUTOTHROTTLE_ENABLED": True, "AUTOTHROTTLE_START_DELAY": 2.5,
        "USER_AGENT": "Mozilla/5.0 (compatible; elmanassa-directory-reader/1.0)", "LOG_LEVEL": "WARNING", "DOWNLOAD_TIMEOUT": 25, "RETRY_TIMES": 1,
        "CLOSESPIDER_PAGECOUNT": max_pages, "TELNETCONSOLE_ENABLED": False, "DEPTH_LIMIT": max_pages,
    })
    process.crawl(DirectorySpider, out=out, max_pages=max_pages, urls=urls)
    process.start()
