-- What the outreach assistant may say, per business type. A channel's prompt is built ONLY from the documents and prices of its own types.

CREATE TABLE outreach.knowledge_docs (
    id         BIGSERIAL PRIMARY KEY,
    type       VARCHAR(12) NOT NULL,                -- STORE, CLINIC, LAWYER, SERVICE
    title      VARCHAR(120) NOT NULL,
    body       TEXT NOT NULL,
    sort       INT NOT NULL DEFAULT 0,
    active     BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_docs_type_idx ON outreach.knowledge_docs (type, active, sort);

-- The ONLY source of prices the assistant may quote. Every number in a reply has to appear in the active rows of the channel's types.
CREATE TABLE outreach.price_facts (
    id         BIGSERIAL PRIMARY KEY,
    type       VARCHAR(12) NOT NULL,
    label_ar   VARCHAR(160) NOT NULL,               -- «كل 10 ردود ذكاء اصطناعي»
    amount     NUMERIC(10,2),                       -- null = free / no number
    unit_ar    VARCHAR(60),                         -- «جنيه»
    note_ar    VARCHAR(300),
    sort       INT NOT NULL DEFAULT 0,
    active     BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX price_facts_type_idx ON outreach.price_facts (type, active, sort);

CREATE TABLE outreach.tags (
    id    BIGSERIAL PRIMARY KEY,
    name  VARCHAR(40) NOT NULL UNIQUE,
    color VARCHAR(10) NOT NULL DEFAULT 'slate'          -- blue, green, amber, red, slate, violet
);
CREATE TABLE outreach.conversation_tags (
    conversation_id BIGINT NOT NULL REFERENCES outreach.conversations(id) ON DELETE CASCADE,
    tag_id          BIGINT NOT NULL REFERENCES outreach.tags(id) ON DELETE CASCADE,
    PRIMARY KEY (conversation_id, tag_id)
);

ALTER TABLE outreach.conversations ADD COLUMN needs_human BOOLEAN NOT NULL DEFAULT FALSE;

-- One automatic answer per comment (public reply + a private message), whatever the webhook does twice.
CREATE TABLE outreach.comment_events (
    id            BIGSERIAL PRIMARY KEY,
    channel_id    BIGINT NOT NULL REFERENCES outreach.channels(id) ON DELETE CASCADE,
    comment_id    VARCHAR(80) NOT NULL,
    post_id       VARCHAR(80),
    author_id     VARCHAR(80),
    author_name   VARCHAR(120),
    text          VARCHAR(1000),
    public_reply  VARCHAR(1000),
    private_reply VARCHAR(1000),
    mode          VARCHAR(8) NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (channel_id, comment_id)
);

INSERT INTO outreach.tags (name, color) VALUES ('مهتم', 'green'), ('سأل عن السعر', 'blue'), ('يحتاج رد بشري', 'red'), ('سجّل', 'violet'), ('مش مهتم', 'slate');

INSERT INTO outreach.knowledge_docs (type, title, body, sort) VALUES
('LAWYER', 'ما هي المستشار', 'المستشار منصة للمحامين على elmustashar.net: موقع شخصي للمكتب على عنوان باسم المحامي (اسم-المحامي.elmustashar.net)، ظهور في دليل المحامين بحسب المدينة والتخصص، وصفحة تعريف يبحث عنها العملاء في جوجل.', 1),
('LAWYER', 'ما يقدمه للمحامي', 'حجز المواعيد أونلاين من الموقع، إدارة القضايا والجلسات مع تذكير بموعد كل جلسة، قاعدة بيانات العملاء، بوابة للعميل يتابع منها قضيته، متابعة مالية للأتعاب والمصروفات، ورسائل واتساب للعملاء مجانية للمحامي (حجز جديد، تأكيد، رفض، تذكير بالموعد وتذكير بالجلسة). لا يوجد ذكاء اصطناعي في خدمة المحامي.', 2),
('LAWYER', 'كيف يبدأ', 'التسجيل مجاني من الرابط ويأخذ دقائق: يكتب اسمه وتخصصاته ومدينته ويحصل على موقعه فوراً. الشهر الأول مجاني ثم اشتراك استضافة الموقع.', 3),
('CLINIC', 'ما هي المنصة', 'منصة للعيادات والأطباء: موقع احترافي للعيادة على رابط خاص، حجز مواعيد أونلاين، وظهور في دليل الأطباء بحسب المدينة والتخصص.', 1),
('CLINIC', 'ما تقدمه للعيادة', 'ملفات المرضى والزيارات، جدول مواعيد للأطباء، تذكير المرضى بمواعيدهم، وموقع بتصميم من عدة قوالب جاهزة تناسب العيادة.', 2),
('CLINIC', 'كيف تبدأ', 'التسجيل مجاني من الرابط ويأخذ دقائق. الشهر الأول مجاني ثم اشتراك استضافة الموقع.', 3),
('STORE', 'ما هي المنصة', 'منصة لإنشاء متجر إلكتروني خلال دقائق على رابط خاص بالمتجر مع تصميمات جاهزة، وإدارة المنتجات والمخزون والطلبات والعملاء من الموبايل.', 1),
('STORE', 'البائع الذكي', 'مساعد بالذكاء الاصطناعي يرد على عملاء المتجر على واتساب وفيسبوك وإنستجرام وفي موقع المتجر، يعرف منتجاتك وأسعارك ويجهز الطلب. الإنشاء والمتجر مجانيان، والمتجر يدفع فقط حسب الاستخدام من رصيد نقاط.', 2),
('STORE', 'كيف يبدأ', 'التسجيل مجاني من الرابط ويأخذ دقائق، ويحصل المتجر الجديد على رصيد نقاط مجاني للتجربة.', 3),
('SERVICE', 'ما هي المنصة', 'منصة لأصحاب الخدمات (صالونات، مدربين، ورش، سنترات...): صفحة احترافية للنشاط على رابط خاص، حجز مواعيد أونلاين وإدارة العملاء من الموبايل.', 1),
('SERVICE', 'كيف يبدأ', 'التسجيل مجاني من الرابط ويأخذ دقائق، وتُستخدم نفس نظام النقاط المجاني للتجربة المتاح للمتاجر.', 2);

INSERT INTO outreach.price_facts (type, label_ar, amount, unit_ar, note_ar, sort) VALUES
('STORE', 'إنشاء المتجر والتسجيل', NULL, NULL, 'مجاني', 1),
('STORE', 'رصيد ترحيبي مجاني للمتجر الجديد', 100, 'جنيه', 'يُضاف مرة واحدة عند التسجيل', 2),
('STORE', 'كل 10 ردود من البائع الذكي', 1, 'جنيه', 'من رصيد النقاط', 3),
('STORE', 'كل رسالة يرسلها المتجر لعملائه (تأكيدات، عروض)', 0.1, 'جنيه', 'من رصيد النقاط', 4),
('STORE', 'رد على تعليق بالذكاء الاصطناعي', 0.1, 'جنيه', 'الرد بالختم الثابت مجاني', 5),
('SERVICE', 'إنشاء النشاط والتسجيل', NULL, NULL, 'مجاني', 1),
('SERVICE', 'رصيد ترحيبي مجاني', 100, 'جنيه', 'يُضاف مرة واحدة عند التسجيل', 2),
('SERVICE', 'كل رسالة يرسلها النشاط لعملائه', 0.1, 'جنيه', 'من رصيد النقاط', 3),
('CLINIC', 'التسجيل وأول شهر', NULL, NULL, 'مجاني لمدة 30 يوم', 1),
('CLINIC', 'استضافة الموقع بعد الشهر المجاني', 250, 'جنيه', 'في الشهر', 2),
('LAWYER', 'التسجيل وأول شهر', NULL, NULL, 'مجاني لمدة 30 يوم', 1),
('LAWYER', 'استضافة الموقع بعد الشهر المجاني', 250, 'جنيه', 'في الشهر', 2),
('LAWYER', 'رسائل واتساب للعملاء', NULL, NULL, 'مجانية للمحامي', 3);
