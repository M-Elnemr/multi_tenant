-- ELMANASSA RESUME (/employee): no free plan. A new account has a 14-day trial, then 100 EGP per month.
-- When the trial / paid period ends the account is read-only (nothing is deleted) and the public website is hidden until it is renewed.
ALTER TABLE resume.accounts ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;
ALTER TABLE resume.accounts ADD COLUMN IF NOT EXISTS paid_until TIMESTAMPTZ;
-- accounts that exist today get the same 14 days, counted from this release
UPDATE resume.accounts SET trial_ends_at = now() + interval '14 days' WHERE trial_ends_at IS NULL;

-- manual payment (online payment is not live yet): the person asks, customer service collects, the platform team marks it paid
CREATE TABLE IF NOT EXISTS resume.pay_requests (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    months       INT NOT NULL CHECK (months IN (1, 3, 6, 12)),
    amount_minor BIGINT NOT NULL,
    currency     VARCHAR(3) NOT NULL DEFAULT 'EGP',
    phone        VARCHAR(30) NOT NULL,
    status       VARCHAR(10) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','PAID','REJECTED')),
    admin_note   TEXT,
    handled_by   UUID,
    handled_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_resume_pay_open ON resume.pay_requests (account_id) WHERE status IN ('NEW','CONTACTED');
CREATE INDEX IF NOT EXISTS idx_resume_pay_status ON resume.pay_requests (status, created_at DESC);
