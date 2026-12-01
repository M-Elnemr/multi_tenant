-- Owners and staff reset a forgotten password with a code sent on WhatsApp: a fourth purpose (RESETSTAFF fits the 10-character column)
ALTER TABLE core.phone_otps DROP CONSTRAINT phone_otps_purpose_check;
ALTER TABLE core.phone_otps ADD CONSTRAINT phone_otps_purpose_check CHECK (purpose IN ('REGISTER', 'RESET', 'ONBOARD', 'RESETSTAFF'));
