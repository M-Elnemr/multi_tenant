-- ELMANASSA RESUME: a professional identity product (personal site, CVs, ATS check, cover letters) for individual employees.
-- Its accounts are their own (resume.accounts), not shops/clinics/offices: nothing here touches core.users, tenants, billing or the points wallet.
CREATE SCHEMA IF NOT EXISTS resume;

CREATE TABLE resume.accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(200) NOT NULL,
    password_hash   VARCHAR(200) NOT NULL,
    full_name       VARCHAR(150) NOT NULL,
    lang            VARCHAR(2) NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar', 'en')),
    account_type    VARCHAR(10) NOT NULL DEFAULT 'EMPLOYEE',
    email_verified_at TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_resume_accounts_email ON resume.accounts (lower(email));

CREATE TABLE resume.sessions (
    token_hash  CHAR(64) PRIMARY KEY,
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_resume_sessions_account ON resume.sessions (account_id);

CREATE TABLE resume.reset_tokens (
    token_hash  CHAR(64) PRIMARY KEY,
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    purpose     VARCHAR(6) NOT NULL DEFAULT 'RESET' CHECK (purpose IN ('RESET', 'VERIFY')),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ
);

-- one profile per account: the public website's settings (texts live per language in profile_texts)
CREATE TABLE resume.profiles (
    account_id      UUID PRIMARY KEY REFERENCES resume.accounts(id) ON DELETE CASCADE,
    username        VARCHAR(30) NOT NULL,
    primary_lang    VARCHAR(2) NOT NULL DEFAULT 'ar' CHECK (primary_lang IN ('ar', 'en')),
    langs           VARCHAR(5) NOT NULL DEFAULT 'ar',           -- enabled content languages: ar, en or ar,en
    field           VARCHAR(20) NOT NULL DEFAULT 'general',     -- profession family: picks the website's accent and wording
    accent          VARCHAR(7),                                  -- optional #rrggbb override
    published       BOOLEAN NOT NULL DEFAULT FALSE,
    visibility      VARCHAR(8) NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
    published_at    TIMESTAMPTZ,
    contact_email   VARCHAR(200) NOT NULL DEFAULT '',
    phone           VARCHAR(40) NOT NULL DEFAULT '',
    whatsapp        VARCHAR(40) NOT NULL DEFAULT '',
    show_email      BOOLEAN NOT NULL DEFAULT FALSE,
    show_phone      BOOLEAN NOT NULL DEFAULT FALSE,
    show_whatsapp   BOOLEAN NOT NULL DEFAULT FALSE,
    website         VARCHAR(300) NOT NULL DEFAULT '',
    links           JSONB NOT NULL DEFAULT '[]',                 -- [{kind,url}] linkedin, github, behance, dribbble, x, other...
    avatar_file_id  UUID,
    cover_file_id   UUID,
    og_file_id      UUID,
    section_order   JSONB NOT NULL DEFAULT '[]',
    hidden_sections JSONB NOT NULL DEFAULT '[]',
    onboarded       BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_resume_profiles_username ON resume.profiles (lower(username));
CREATE INDEX idx_resume_profiles_pub ON resume.profiles (published, visibility);

CREATE TABLE resume.username_history (
    old_username VARCHAR(30) PRIMARY KEY,
    account_id   UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- texts of the person, one row per content language
CREATE TABLE resume.profile_texts (
    account_id       UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang             VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    full_name        VARCHAR(150) NOT NULL DEFAULT '',
    headline         VARCHAR(160) NOT NULL DEFAULT '',
    intro            VARCHAR(400) NOT NULL DEFAULT '',
    summary          VARCHAR(4000) NOT NULL DEFAULT '',
    objectives       VARCHAR(1500) NOT NULL DEFAULT '',
    preferred_titles TEXT[] NOT NULL DEFAULT '{}',
    specialties      TEXT[] NOT NULL DEFAULT '{}',
    location         VARCHAR(150) NOT NULL DEFAULT '',
    seo_title        VARCHAR(70) NOT NULL DEFAULT '',
    seo_description  VARCHAR(170) NOT NULL DEFAULT '',
    PRIMARY KEY (account_id, lang)
);

CREATE TABLE resume.experiences (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id       UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang             VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    company          VARCHAR(150) NOT NULL,
    position         VARCHAR(150) NOT NULL,
    employment_type  VARCHAR(20) NOT NULL DEFAULT '',
    location         VARCHAR(150) NOT NULL DEFAULT '',
    start_date       DATE,
    end_date         DATE,
    is_current       BOOLEAN NOT NULL DEFAULT FALSE,
    description      VARCHAR(3000) NOT NULL DEFAULT '',
    responsibilities TEXT[] NOT NULL DEFAULT '{}',
    achievements     TEXT[] NOT NULL DEFAULT '{}',
    technologies     TEXT[] NOT NULL DEFAULT '{}',
    results          VARCHAR(1000) NOT NULL DEFAULT '',
    sort             INT NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_exp ON resume.experiences (account_id, lang, sort);

CREATE TABLE resume.educations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang        VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    institution VARCHAR(200) NOT NULL,
    degree      VARCHAR(150) NOT NULL DEFAULT '',
    field_of_study VARCHAR(150) NOT NULL DEFAULT '',
    grade       VARCHAR(40) NOT NULL DEFAULT '',
    start_date  DATE,
    end_date    DATE,
    description VARCHAR(2000) NOT NULL DEFAULT '',
    achievements TEXT[] NOT NULL DEFAULT '{}',
    sort        INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_edu ON resume.educations (account_id, lang, sort);

CREATE TABLE resume.skills (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang        VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    name        VARCHAR(80) NOT NULL,
    category    VARCHAR(60) NOT NULL DEFAULT '',
    level       INT NOT NULL DEFAULT 3 CHECK (level BETWEEN 1 AND 5),
    years       INT CHECK (years IS NULL OR years BETWEEN 0 AND 60),
    is_primary  BOOLEAN NOT NULL DEFAULT FALSE,
    sort        INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_skills ON resume.skills (account_id, lang, sort);

CREATE TABLE resume.certificates (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang          VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    name          VARCHAR(200) NOT NULL,
    issuer        VARCHAR(150) NOT NULL DEFAULT '',
    issue_date    DATE,
    expiry_date   DATE,
    credential_id VARCHAR(120) NOT NULL DEFAULT '',
    credential_url VARCHAR(500) NOT NULL DEFAULT '',
    file_id       UUID,
    sort          INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_certs ON resume.certificates (account_id, lang, sort);

CREATE TABLE resume.projects (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang         VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    name         VARCHAR(160) NOT NULL,
    description  VARCHAR(4000) NOT NULL DEFAULT '',
    role         VARCHAR(150) NOT NULL DEFAULT '',
    technologies TEXT[] NOT NULL DEFAULT '{}',
    start_date   DATE,
    end_date     DATE,
    client       VARCHAR(150) NOT NULL DEFAULT '',
    demo_url     VARCHAR(500) NOT NULL DEFAULT '',
    repo_url     VARCHAR(500) NOT NULL DEFAULT '',
    achievements TEXT[] NOT NULL DEFAULT '{}',
    featured     BOOLEAN NOT NULL DEFAULT FALSE,
    sort         INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_projects ON resume.projects (account_id, lang, sort);

CREATE TABLE resume.languages (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang        VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    name        VARCHAR(60) NOT NULL,
    level       VARCHAR(20) NOT NULL DEFAULT 'professional',
    sort        INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_resume_langs ON resume.languages (account_id, lang, sort);

-- awards, publications, volunteering, conferences, memberships, references, testimonials
CREATE TABLE resume.extras (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    lang        VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    kind        VARCHAR(16) NOT NULL CHECK (kind IN ('award', 'publication', 'volunteering', 'conference', 'membership', 'reference', 'testimonial')),
    title       VARCHAR(200) NOT NULL,
    organization VARCHAR(150) NOT NULL DEFAULT '',
    event_date  DATE,
    description VARCHAR(2000) NOT NULL DEFAULT '',
    url         VARCHAR(500) NOT NULL DEFAULT '',
    sort        INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_extras ON resume.extras (account_id, lang, kind, sort);

-- every uploaded file; PUBLIC ones (portfolio pictures) are served only while the website is published, PRIVATE ones only to their owner
CREATE TABLE resume.files (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    kind          VARCHAR(16) NOT NULL CHECK (kind IN ('AVATAR', 'COVER', 'PROJECT_IMAGE', 'OG', 'CERTIFICATE', 'DOCUMENT')),
    visibility    VARCHAR(7) NOT NULL CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
    storage_key   VARCHAR(300) NOT NULL,
    content_type  VARCHAR(80) NOT NULL,
    size_bytes    BIGINT NOT NULL,
    original_name VARCHAR(200) NOT NULL DEFAULT '',
    title         VARCHAR(200) NOT NULL DEFAULT '',
    width         INT,
    height        INT,
    group_id      UUID NOT NULL DEFAULT gen_random_uuid(),     -- versions of one document share a group
    version       INT NOT NULL DEFAULT 1,
    superseded    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_files_account ON resume.files (account_id, kind, created_at DESC);

CREATE TABLE resume.project_images (
    project_id UUID NOT NULL REFERENCES resume.projects(id) ON DELETE CASCADE,
    file_id    UUID NOT NULL REFERENCES resume.files(id) ON DELETE CASCADE,
    caption    VARCHAR(200) NOT NULL DEFAULT '',
    sort       INT NOT NULL DEFAULT 0,
    PRIMARY KEY (project_id, file_id)
);

CREATE TABLE resume.cvs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    name        VARCHAR(120) NOT NULL,
    lang        VARCHAR(2) NOT NULL CHECK (lang IN ('ar', 'en')),
    template    VARCHAR(12) NOT NULL DEFAULT 'modern' CHECK (template IN ('executive', 'modern', 'ats', 'technical', 'creative')),
    accent      VARCHAR(7),
    sections    JSONB NOT NULL DEFAULT '[]',     -- [{key, visible}] in print order
    overrides   JSONB NOT NULL DEFAULT '{}',     -- content edits for this CV only; the master profile is never changed by them
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_cvs ON resume.cvs (account_id, updated_at DESC);

CREATE TABLE resume.job_descriptions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    title       VARCHAR(160) NOT NULL DEFAULT '',
    company     VARCHAR(160) NOT NULL DEFAULT '',
    body        VARCHAR(20000) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_jobs ON resume.job_descriptions (account_id, created_at DESC);

CREATE TABLE resume.ats_reports (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    cv_id       UUID NOT NULL REFERENCES resume.cvs(id) ON DELETE CASCADE,
    job_id      UUID REFERENCES resume.job_descriptions(id) ON DELETE SET NULL,
    score       INT NOT NULL,
    report      JSONB NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_ats ON resume.ats_reports (cv_id, created_at DESC);

CREATE TABLE resume.cover_letters (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id     UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    cv_id          UUID REFERENCES resume.cvs(id) ON DELETE SET NULL,
    name           VARCHAR(160) NOT NULL DEFAULT '',
    company        VARCHAR(160) NOT NULL DEFAULT '',
    job_title      VARCHAR(160) NOT NULL DEFAULT '',
    job_description VARCHAR(20000) NOT NULL DEFAULT '',
    hiring_manager VARCHAR(120) NOT NULL DEFAULT '',
    company_info   VARCHAR(2000) NOT NULL DEFAULT '',
    why            VARCHAR(2000) NOT NULL DEFAULT '',
    highlights     VARCHAR(2000) NOT NULL DEFAULT '',
    tone           VARCHAR(14) NOT NULL DEFAULT 'professional',
    lang           VARCHAR(2) NOT NULL DEFAULT 'en' CHECK (lang IN ('ar', 'en')),
    instructions   VARCHAR(1500) NOT NULL DEFAULT '',
    body           VARCHAR(8000) NOT NULL DEFAULT '',
    source         VARCHAR(8) NOT NULL DEFAULT 'MANUAL',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resume_letters ON resume.cover_letters (account_id, updated_at DESC);

-- real visits only: one counter per profile per day, bumped by the public page's own beacon (no counts are invented)
CREATE TABLE resume.profile_views (
    account_id UUID NOT NULL REFERENCES resume.accounts(id) ON DELETE CASCADE,
    day        DATE NOT NULL,
    views      INT NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, day)
);
