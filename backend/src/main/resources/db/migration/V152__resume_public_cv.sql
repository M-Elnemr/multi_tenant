-- The owner can choose ONE of their CVs for visitors to download from their public website. Nothing is public unless it is chosen here.
ALTER TABLE resume.profiles ADD COLUMN IF NOT EXISTS public_cv_id UUID REFERENCES resume.cvs(id) ON DELETE SET NULL;
ALTER TABLE resume.languages ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
