-- Lawyers can ask the person booking online to prove they own the number: a code sent from the office's OWN WhatsApp (purpose BOOKING)
ALTER TABLE legal.profiles ADD COLUMN IF NOT EXISTS require_booking_otp BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE core.phone_otps DROP CONSTRAINT phone_otps_purpose_check;
ALTER TABLE core.phone_otps ADD CONSTRAINT phone_otps_purpose_check CHECK (purpose IN ('REGISTER', 'RESET', 'ONBOARD', 'RESETSTAFF', 'BOOKING'));
