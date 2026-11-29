-- Lawyers phase 2 (no AI anywhere): WhatsApp messages to clients from the office's own linked number, a review request when a case closes,
-- office expenses, receipt numbers and a case-type choice on the booking form.

-- Each kind of client message has its own switch; all OFF until the lawyer turns them on (they use his number and cost 0.1 EGP each).
ALTER TABLE legal.profiles
    ADD COLUMN IF NOT EXISTS wa_booking_messages  BOOLEAN NOT NULL DEFAULT FALSE,   -- request received / confirmed / moved / refused / reminder
    ADD COLUMN IF NOT EXISTS wa_hearing_reminders BOOLEAN NOT NULL DEFAULT FALSE,   -- the day before a hearing or meeting, to the case's clients
    ADD COLUMN IF NOT EXISTS wa_review_requests   BOOLEAN NOT NULL DEFAULT FALSE,   -- when a case is closed: thanks + the Google review link
    ADD COLUMN IF NOT EXISTS review_requests_since TIMESTAMPTZ;                    -- only cases closed after the switch was turned on

ALTER TABLE legal.bookings
    ADD COLUMN IF NOT EXISTS case_type VARCHAR(40) NOT NULL DEFAULT '',             -- the practice area the visitor picked (intake, no AI)
    ADD COLUMN IF NOT EXISTS wa_reminder_sent_at TIMESTAMPTZ;
ALTER TABLE legal.case_steps ADD COLUMN IF NOT EXISTS wa_reminder_sent_at TIMESTAMPTZ;
ALTER TABLE legal.cases ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMPTZ;

-- Outbox of client messages: one row per (kind, ref) ever, so a message is never sent twice; a scheduler sends them (never in the lawyer's click).
CREATE TABLE IF NOT EXISTS legal.wa_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    kind VARCHAR(30) NOT NULL,
    ref_key VARCHAR(120) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','FAILED','NO_CREDIT','NO_OWN_NUMBER','SKIPPED')),
    attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    UNIQUE (tenant_id, kind, ref_key)
);
CREATE INDEX IF NOT EXISTS idx_legal_wa_messages_pending ON legal.wa_messages (created_at) WHERE status = 'PENDING';

-- Office expenses (rent, court fees, transport, salaries...), optionally charged to a case.
CREATE TABLE IF NOT EXISTS legal.expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES core.tenants(id),
    case_id UUID REFERENCES legal.cases(id) ON DELETE SET NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'OTHER' CHECK (category IN ('RENT','SALARIES','COURT_FEES','TRANSPORT','UTILITIES','OFFICE','MARKETING','OTHER')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    spent_on DATE NOT NULL DEFAULT CURRENT_DATE,
    note VARCHAR(300) NOT NULL DEFAULT '',
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_expenses_tenant_day ON legal.expenses (tenant_id, spent_on);

-- Receipt numbers: 1, 2, 3... per office, never reused (existing payments numbered by date).
ALTER TABLE legal.payments ADD COLUMN IF NOT EXISTS receipt_no INT;
UPDATE legal.payments p SET receipt_no = x.n FROM (SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY paid_on, created_at) AS n FROM legal.payments) x WHERE x.id = p.id AND p.receipt_no IS NULL;
CREATE TABLE IF NOT EXISTS legal.receipt_counters (tenant_id UUID PRIMARY KEY, seq INT NOT NULL);
INSERT INTO legal.receipt_counters (tenant_id, seq) SELECT tenant_id, max(receipt_no) FROM legal.payments GROUP BY tenant_id ON CONFLICT DO NOTHING;
