-- MONUMENT: the Scales-of-Justice cinematic lawyer website design (id ln-monument). Only widens the allowed template ids; no data changes.
DO $$
DECLARE c RECORD;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint WHERE contype = 'c' AND conrelid = 'legal.profiles'::regclass AND pg_get_constraintdef(oid) LIKE '%template%'
    LOOP EXECUTE format('ALTER TABLE legal.profiles DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;
ALTER TABLE legal.profiles ADD CONSTRAINT profiles_template_check CHECK (template IN (
    'classic', 'modern', 'heritage', 'chambers', 'justice', 'marble', 'gavel', 'minimal', 'emerald', 'nocturne',
    'ln-global', 'ln-boutique', 'ln-advisory', 'ln-digital', 'ln-heritage', 'ln-legacy', 'ln-noir', 'ln-atelier', 'ln-imperium', 'ln-monument'));
