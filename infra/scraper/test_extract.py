import json

import extract


def test_phone_normalisation_and_arabic_digits():
    assert extract.normalize_phone("010 1234 5678") == "+201012345678"
    assert extract.normalize_phone("+20 111-222-3333") == "+201112223333"
    assert extract.normalize_phone("٠١٢٢٣٣٤٤٥٥٦") == "+201223344556"
    assert extract.normalize_phone("0552345678") is None          # a landline is not a message number
    assert extract.normalize_phone("123") is None


def test_find_phones_in_free_text():
    text = "للحجز اتصل 01012345678 أو واتساب +20 112 345 6789 / ٠١٢٣٤٥٦٧٨٩٠ ورقم 0552345678"
    assert extract.find_phones(text) == ["+201012345678", "+201123456789", "+201234567890"]
    assert "0552345678" in extract.find_landlines(text)


def test_jsonld_local_business_and_graph():
    block = json.dumps({"@context": "https://schema.org", "@graph": [
        {"@type": "WebSite", "name": "Dir"},
        {"@type": ["LocalBusiness", "Dentist"], "name": "عيادة الابتسامة", "telephone": "0101 234 5678, 02 2345 6789",
         "address": {"streetAddress": "شارع الجلاء", "addressLocality": "الزقازيق"}, "url": "https://smile.example.com",
         "sameAs": ["https://www.facebook.com/smileclinic", "https://www.instagram.com/p/xyz"], "aggregateRating": {"ratingValue": "4.6"},
         "geo": {"latitude": 30.58, "longitude": 31.5}}]})
    rows = extract.rows_from_jsonld(["not json", block], "https://dir.example.com/list")
    assert len(rows) == 1
    r = rows[0]
    assert r["name"] == "عيادة الابتسامة" and r["phones"] == ["+201012345678"] and r["city"] == "الزقازيق"
    assert r["facebook"] == "https://www.facebook.com/smileclinic" and r["instagram"] is None   # an Instagram post link is not a profile
    assert r["rating"] == 4.6 and r["lat"] == 30.58


def test_contact_row_from_a_profile_page():
    row = extract.contact_row_from_page("https://x.example/about", "مكتب النور للمحاماة | الزقازيق", "تواصل معنا 01155556666 أو info@nour-law.com",
                                        ["tel:+201155556666", "https://www.facebook.com/nourlaw", "https://www.facebook.com/sharer/sharer.php?u=1", "mailto:office@nour-law.com?subject=x"])
    assert row["name"] == "مكتب النور للمحاماة" and row["phones"] == ["+201155556666"]
    assert row["facebook"] == "https://www.facebook.com/nourlaw" and row["email"] == "office@nour-law.com"
    assert extract.contact_row_from_page("https://x.example/", "Home", "no contact here", []) is None


def test_merge_rows_joins_the_same_mobile_and_fills_gaps():
    a = {"externalRef": "1", "name": "A", "phones": ["+201012345678"], "address": None, "website": None}
    b = {"externalRef": "2", "name": "A clinic", "phones": ["+201012345678", "+201112345678"], "address": "Street 1", "website": "https://a.example"}
    c = {"externalRef": "3", "name": "Other", "phones": ["+201212345678"]}
    out = extract.merge_rows([a, b, c])
    assert len(out) == 2
    assert out[0]["name"] == "A" and out[0]["address"] == "Street 1" and out[0]["phones"] == ["+201012345678", "+201112345678"]


def test_from_gmaps_jsonl_and_csv_spellings():
    rec = {"title": "Dr Ahmed Law Office", "category": "Lawyer", "address": "12 Gala St, Zagazig", "phone": "010 1234 5678", "web_site": "https://ahmedlaw.example",
           "review_rating": 4.8, "latitude": 30.5, "longitude": 31.5, "place_id": "ChIJabc", "emails": "info@ahmedlaw.example",
           "complete_address": {"city": "Zagazig", "state": "Sharqia"}}
    r = extract.from_gmaps(rec)
    assert r["externalRef"] == "gmaps:ChIJabc" and r["phones"] == ["+201012345678"] and r["website"] == "https://ahmedlaw.example"
    assert r["city"] == "Zagazig" and r["governorate"] == "Sharqia" and r["email"] == "info@ahmedlaw.example" and r["rating"] == 4.8
    csv_like = {"title": "X", "phone": "02 2345 6789", "website": "https://x.example", "complete_address": json.dumps({"city": "Cairo"})}
    r2 = extract.from_gmaps(csv_like)
    assert r2["phones"] == [] and r2["website"] == "https://x.example" and r2["city"] == "Cairo"
    assert extract.from_gmaps({"title": ""}) is None
