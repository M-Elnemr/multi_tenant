-- LAWYER PRICING: 250 EGP / month for the first lawyer (the owner) + 100 EGP / month for every lawyer added to the team; 14% VAT is added on top.
-- Yearly: 2,500 + 1,000 per added lawyer. A lawyer added in the middle of a paid period pays only the days left (price x days left / days in the plan period).
-- The old "office" plans (flat 500) are retired: their subscriptions move to the single plan, and the extra lawyers are charged per seat.

ALTER TABLE billing.subscription_plans ADD COLUMN IF NOT EXISTS seat_price_minor BIGINT NOT NULL DEFAULT 0;
UPDATE billing.subscription_plans SET seat_price_minor = 10000  WHERE code = 'LAWYER_PRO';
UPDATE billing.subscription_plans SET seat_price_minor = 100000 WHERE code = 'LAWYER_PRO_YEARLY';
UPDATE billing.subscription_plans SET name = 'Lawyer team', price_minor = 25000  WHERE code = 'LAWYER_PRO';
UPDATE billing.subscription_plans SET name = 'Lawyer team (yearly)', price_minor = 250000 WHERE code = 'LAWYER_PRO_YEARLY';

-- the number of lawyers is no longer capped by the plan: every added lawyer is a paid seat
UPDATE billing.subscription_plan_features SET limit_value = NULL
WHERE feature_key = 'max_lawyers' AND plan_id IN (SELECT id FROM billing.subscription_plans WHERE code IN ('LAWYER_PRO','LAWYER_PRO_YEARLY'));

-- offices on the retired office plans keep their running period and move to the team plan
UPDATE billing.tenant_subscriptions SET plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO')
WHERE plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_FIRM');
UPDATE billing.tenant_subscriptions SET plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO_YEARLY')
WHERE plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_FIRM_YEARLY');
UPDATE billing.tenant_subscriptions SET pending_plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO')
WHERE pending_plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_FIRM');
UPDATE billing.tenant_subscriptions SET pending_plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_PRO_YEARLY')
WHERE pending_plan_id = (SELECT id FROM billing.subscription_plans WHERE code = 'LAWYER_FIRM_YEARLY');
UPDATE billing.subscription_plans SET is_active = FALSE WHERE code IN ('LAWYER_FIRM','LAWYER_FIRM_YEARLY');

-- a request waiting on a retired office plan carries the old flat price: close it so the owner asks again at the new price
UPDATE billing.pay_requests SET status = 'REJECTED', handled_at = now(), admin_note = 'The lawyer pricing changed (250 + 100 per added lawyer): please send a new request'
WHERE status IN ('NEW','CONTACTED') AND plan_code IN ('LAWYER_FIRM','LAWYER_FIRM_YEARLY');

-- payment requests: besides a plan payment there is the charge for a lawyer added in the middle of a paid period
ALTER TABLE billing.pay_requests ADD COLUMN IF NOT EXISTS kind VARCHAR(10) NOT NULL DEFAULT 'PLAN';
ALTER TABLE billing.pay_requests ADD COLUMN IF NOT EXISTS seats INT NOT NULL DEFAULT 0;
ALTER TABLE billing.pay_requests ADD COLUMN IF NOT EXISTS prorate_days INT NOT NULL DEFAULT 0;
DROP INDEX IF EXISTS billing.uq_pay_request_open;
CREATE UNIQUE INDEX uq_pay_request_open ON billing.pay_requests (tenant_id) WHERE status IN ('NEW','CONTACTED') AND kind = 'PLAN';
