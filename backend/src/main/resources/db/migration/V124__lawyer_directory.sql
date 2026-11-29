-- Public lawyer directory (elmanassa.shop/mohami/{place}/{area}) and SEO.
-- listed_in_directory: the office appears in the public directory (it already publishes the same details on its own website); the owner can turn it off.
-- governorate: a fixed place key (EgyptPlaces) the owner picks; when empty the directory guesses it from office_city / office_address.
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS listed_in_directory BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS governorate VARCHAR(40) NOT NULL DEFAULT '';
-- Google review link for the review request (phase 2) and the JSON-LD sameAs; https only, checked in the service.
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS google_review_url VARCHAR(500) NOT NULL DEFAULT '';
