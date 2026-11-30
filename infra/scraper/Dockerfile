FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw CRAWLEE_BROWSERS_PATH=/opt/pw
WORKDIR /srv

# gosom/google-maps-scraper release binary (MIT), checked against the published checksums
ARG GMAPS_VERSION=1.30.1
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && cd /tmp && curl -fsSL -o gms "https://github.com/gosom/google-maps-scraper/releases/download/v${GMAPS_VERSION}/google_maps_scraper-${GMAPS_VERSION}-linux-amd64" \
 && curl -fsSL -o sums "https://github.com/gosom/google-maps-scraper/releases/download/v${GMAPS_VERSION}/checksums.txt" \
 && grep "linux-amd64" sums | sed "s#google_maps_scraper-${GMAPS_VERSION}-linux-amd64#gms#" | sha256sum -c - \
 && install -m 0755 gms /usr/local/bin/google-maps-scraper && rm -f gms sums \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install -r requirements.txt

# the libraries headless Chromium needs (the same list the gosom image uses) plus fonts for Arabic text; installed with plain apt so a failure names its own command
RUN apt-get update && apt-get install -y --no-install-recommends libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libdbus-1-3 libxkbcommon0 libatspi2.0-0 libx11-6 \
    libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2 fonts-liberation fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
RUN python -m playwright install chromium

COPY app.py extract.py scrapy_run.py crawl_run.py ./
RUN useradd -r -u 10001 scraper && mkdir -p /data && chown scraper /data && chmod -R a+rX /opt/pw
USER scraper
VOLUME /data
EXPOSE 8092
# one worker: the single job queue lives in memory
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8092", "--workers", "1"]
