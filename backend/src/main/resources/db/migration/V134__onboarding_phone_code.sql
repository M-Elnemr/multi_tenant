-- A business owner confirms the WhatsApp number at sign-up with a four-digit code: a third purpose besides the shop customers' REGISTER and RESET.
ALTER TABLE core.phone_otps DROP CONSTRAINT phone_otps_purpose_check;
ALTER TABLE core.phone_otps ADD CONSTRAINT phone_otps_purpose_check CHECK (purpose IN ('REGISTER', 'RESET', 'ONBOARD'));
