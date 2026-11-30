"""Turns pages and tool output into the row shape the backend imports. Pure functions, no network: this is the part that is tested with fixtures.

Row shape (all optional except name):
  {externalRef, name, category, phones[], address, city, governorate, website, facebook, instagram, email, lat, lng, rating}
"""
import html as htmllib
import json
import re
from typing import Iterable, Optional
from urllib.parse import urljoin, urlparse

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

# Egyptian mobiles (010/011/012/015), with or without +20 / 0020, and Egyptian landlines (0 + area code + 7-8 digits).
_PHONE_RE = re.compile(r"(?<![\d.])(?:\+?20|0020)?[\s\-.]?\(?0?(1[0125])\)?[\s\-.]?(\d{4})[\s\-.]?(\d{4})(?![\d])")
_LANDLINE_RE = re.compile(r"(?<![\d.])(?:\+?20|0020)?[\s\-.]?0?(2|3|4[0-9]?|5[0-9]|6[2-9]|8[2-8]|9[2-5])[\s\-.]?(\d{7,8})(?![\d])")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")

_BUSINESS_TYPES = {
    "localbusiness", "organization", "legalservice", "attorney", "notary", "physician", "dentist", "medicalbusiness", "medicalclinic", "hospital", "pharmacy",
    "store", "beautysalon", "hairsalon", "healthclub", "automotivebusiness", "professionalservice", "homeandconstructionbusiness", "medicalorganization",
}


def latin(s: Optional[str]) -> str:
    return (s or "").translate(_ARABIC_DIGITS)


def normalize_phone(raw: str) -> Optional[str]:
    """E.164 for an Egyptian mobile, else None. (Landlines are found separately; the backend never messages them.)"""
    d = re.sub(r"\D", "", latin(raw))
    if d.startswith("0020"):
        d = d[4:]
    elif d.startswith("20") and len(d) == 12:
        d = d[2:]
    if d.startswith("0"):
        d = d[1:]
    if re.fullmatch(r"1[0125]\d{8}", d):
        return "+20" + d
    return None


_CANDIDATE_RE = re.compile(r"(?<![\d])\+?[\d][\d\s\-.()]{8,22}[\d](?![\d])")
_INSIDE_RE = re.compile(r"(?:0020|20)?0?(1[0125]\d{8})")


def find_phones(text: str) -> list:
    """Every Egyptian mobile number in free text, in order, without duplicates. Any usual grouping works (0101 234 5678, +20 112 345 6789, 010-1234-5678)."""
    t = latin(text)
    out = []

    def add(p):
        if p and p not in out:
            out.append(p)

    for m in _CANDIDATE_RE.finditer(t):
        raw = m.group(0)
        digits = re.sub(r"\D", "", raw)
        n = normalize_phone(digits)
        if n:
            add(n)
        elif len(digits) > 12 and re.search(r"[\s\-.]", raw):   # two numbers written next to each other: take each one
            for x in _INSIDE_RE.finditer(digits):
                add("+20" + x.group(1))
    return out


def find_landlines(text: str) -> list:
    t = latin(text)
    out = []
    for m in _LANDLINE_RE.finditer(t):
        p = "0" + m.group(1) + m.group(2)
        if p not in out and not _PHONE_RE.fullmatch(m.group(0).strip()):
            out.append(p)
    return out


def find_emails(text: str) -> list:
    out = []
    for e in _EMAIL_RE.findall(text or ""):
        e = e.lower().rstrip(".")
        if e not in out and not e.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp")):
            out.append(e)
    return out


def social_links(hrefs: Iterable[str]) -> dict:
    """First Facebook / Instagram profile link among the page's links (share dialogs and tracking links skipped)."""
    out = {"facebook": None, "instagram": None}
    for h in hrefs:
        if not h:
            continue
        u = urlparse(h)
        host = (u.netloc or "").lower().removeprefix("www.")
        path = u.path.strip("/")
        if host.endswith("facebook.com") and out["facebook"] is None and path and not re.match(r"^(sharer|share|dialog|tr|plugins|login|policies)", path):
            out["facebook"] = f"https://www.facebook.com/{path}"
        if host.endswith("instagram.com") and out["instagram"] is None and path and not re.match(r"^(p|reel|explore|accounts)/", path):
            out["instagram"] = f"https://www.instagram.com/{path}"
    return out


def _clean(s) -> Optional[str]:
    if s is None:
        return None
    t = re.sub(r"\s+", " ", htmllib.unescape(str(s))).strip()
    return t or None


def rows_from_jsonld(blocks: Iterable[str], page_url: str) -> list:
    """schema.org entities (LocalBusiness and its many subtypes) from <script type=application/ld+json> blocks."""
    rows = []

    def visit(node):
        if isinstance(node, list):
            for n in node:
                visit(n)
            return
        if not isinstance(node, dict):
            return
        if "@graph" in node:
            visit(node["@graph"])
        types = node.get("@type")
        types = [types] if isinstance(types, str) else (types or [])
        if any(str(t).lower() in _BUSINESS_TYPES for t in types) and node.get("name"):
            phones = []
            for key in ("telephone", "phone"):
                for p in str(node.get(key) or "").replace("\n", ",").split(","):
                    n = normalize_phone(p)
                    if n and n not in phones:
                        phones.append(n)
            addr = node.get("address")
            street = city = None
            if isinstance(addr, dict):
                street = _clean(addr.get("streetAddress"))
                city = _clean(addr.get("addressLocality") or addr.get("addressRegion"))
            elif isinstance(addr, str):
                street = _clean(addr)
            geo = node.get("geo") if isinstance(node.get("geo"), dict) else {}
            rating = node.get("aggregateRating") if isinstance(node.get("aggregateRating"), dict) else {}
            same = node.get("sameAs") or []
            same = [same] if isinstance(same, str) else same
            soc = social_links(same)
            rows.append({
                "externalRef": urljoin(page_url, str(node.get("url") or node.get("@id") or "")) + "#" + (_clean(node.get("name")) or ""),
                "name": _clean(node.get("name")), "category": _clean(types[0]) if types else None, "phones": phones,
                "address": street, "city": city, "website": node.get("url") if str(node.get("url") or "").startswith("http") else None,
                "facebook": soc["facebook"], "instagram": soc["instagram"], "email": _clean(node.get("email")),
                "lat": _num(geo.get("latitude")), "lng": _num(geo.get("longitude")), "rating": _num(rating.get("ratingValue")),
            })

    for b in blocks:
        try:
            visit(json.loads(b))
        except (ValueError, TypeError):
            continue
    return rows


def _num(v) -> Optional[float]:
    try:
        return float(v) if v is not None and str(v).strip() != "" else None
    except ValueError:
        return None


def contact_row_from_page(url: str, title: str, text: str, hrefs: Iterable[str]) -> Optional[dict]:
    """One business per page (a profile or an About page): its name is the page title, its phones are every mobile on the page."""
    hrefs = list(hrefs)
    phones = []
    for h in hrefs:
        if h and h.lower().startswith("tel:"):
            n = normalize_phone(h[4:])
            if n and n not in phones:
                phones.append(n)
    for p in find_phones(text):
        if p not in phones:
            phones.append(p)
    emails = [e for e in find_emails(text) if not e.startswith(("noreply", "no-reply", "support@wix", "example@"))]
    for h in hrefs:
        if h and h.lower().startswith("mailto:"):
            e = h[7:].split("?")[0].strip().lower()
            if e and e not in emails:
                emails.insert(0, e)
    name = _clean(re.split(r"\s[\|\-–—·•]\s", title or "")[0]) if title else None
    if not name or not (phones or emails):
        return None
    soc = social_links(hrefs)
    return {"externalRef": url, "name": name, "category": None, "phones": phones, "address": None, "city": None, "website": url, "facebook": soc["facebook"],
            "instagram": soc["instagram"], "email": emails[0] if emails else None, "lat": None, "lng": None, "rating": None}


def merge_rows(rows: Iterable[dict]) -> list:
    """The same business seen twice in one run (same mobile): one row, with the fuller fields."""
    out, by_phone = [], {}
    for r in rows:
        key = next((p for p in r.get("phones", []) if p in by_phone), None)
        if key is None:
            out.append(r)
            for p in r.get("phones", []):
                by_phone[p] = r
            continue
        base = by_phone[key]
        for k, v in r.items():
            if k == "phones":
                for p in v:
                    if p not in base["phones"]:
                        base["phones"].append(p)
                        by_phone[p] = base
            elif not base.get(k) and v:
                base[k] = v
    return out


def from_gmaps(rec: dict) -> Optional[dict]:
    """One line of gosom/google-maps-scraper (-json, or a CSV row as a dict) -> row. Both `web_site` and `website` spellings are accepted."""
    name = _clean(rec.get("title") or rec.get("name"))
    if not name:
        return None
    phones = []
    for p in str(rec.get("phone") or "").split(","):
        n = normalize_phone(p)
        if n and n not in phones:
            phones.append(n)
    complete = rec.get("complete_address")
    if isinstance(complete, str):
        try:
            complete = json.loads(complete)
        except ValueError:
            complete = None
    complete = complete if isinstance(complete, dict) else {}
    emails = rec.get("emails")
    if isinstance(emails, str):
        emails = [e for e in re.split(r"[,;\s]+", emails) if "@" in e]
    return {
        "externalRef": "gmaps:" + str(rec.get("place_id") or rec.get("cid") or rec.get("data_id") or rec.get("link") or name),
        "name": name, "category": _clean(rec.get("category")), "phones": phones, "address": _clean(rec.get("address")),
        "city": _clean(complete.get("city")), "governorate": _clean(complete.get("state")),
        "website": _clean(rec.get("web_site") or rec.get("website")), "facebook": None, "instagram": None,
        "email": emails[0] if emails else None, "lat": _num(rec.get("latitude") or rec.get("lat")), "lng": _num(rec.get("longitude") or rec.get("lng")),
        "rating": _num(rec.get("review_rating") or rec.get("rating")),
    }
