-- A shared library of ready posts and reels (one copy for all offices of a type, made once by the platform), posted on each office's own
-- Facebook page / Instagram: one post a day and one reel a week, each office at its own point in the list and its own time, with its own
-- name, phone and website in the caption. Starts with the lawyer test set (7 posts + 1 reel).

CREATE TABLE IF NOT EXISTS marketing.library_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_type VARCHAR(10) NOT NULL,
    kind VARCHAR(5) NOT NULL CHECK (kind IN ('POST','REEL')),
    seq INT NOT NULL,
    caption TEXT NOT NULL,
    image_path VARCHAR(300),          -- served by the platform site (web/public), made absolute with the root domain
    video_path VARCHAR(300),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_type, kind, seq)
);

-- Which library item an office got on which day (one post and one reel at most per day; never twice for the same day).
CREATE TABLE IF NOT EXISTS marketing.library_log (
    tenant_id UUID NOT NULL REFERENCES core.tenants(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    kind VARCHAR(5) NOT NULL,
    item_id UUID NOT NULL REFERENCES marketing.library_items(id),
    post_id UUID,
    PRIMARY KEY (tenant_id, day, kind)
);

ALTER TABLE marketing.posts DROP CONSTRAINT IF EXISTS posts_kind_check;
ALTER TABLE marketing.posts ADD CONSTRAINT posts_kind_check CHECK (kind IN ('PRODUCT', 'SHOP', 'LIBRARY'));
ALTER TABLE marketing.posts ADD COLUMN IF NOT EXISTS video_url TEXT;     -- a reel: Facebook video / Instagram REELS
ALTER TABLE marketing.posts ADD COLUMN IF NOT EXISTS library_item_id UUID REFERENCES marketing.library_items(id) ON DELETE SET NULL;

ALTER TABLE legal.profiles
    ADD COLUMN IF NOT EXISTS post_library BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS post_library_since DATE;

INSERT INTO marketing.library_items (tenant_type, kind, seq, caption, image_path) VALUES
('LAWYER','POST',1,E'قبل ما توقّع أي عقد ✍️\n\n• اقرأ كل البنود، خصوصًا الشرط الجزائي ومدة العقد وطريقة إنهائه.\n• لا تترك أي مساحة فارغة يمكن أن تُملأ بعد توقيعك.\n• تأكد من بيانات الطرف الآخر وصفته في التوقيع.\n• احتفظ بنسخة موقّعة من كل الأطراف.\n\nمراجعة العقد قبل التوقيع أرخص بكثير من نزاع بعده.','/library/lawyer/post-01.png'),
('LAWYER','POST',2,E'المواعيد القانونية لا تنتظر ⏳\n\nالطعن على الأحكام والإنذارات والتظلمات لكلٍّ منها ميعاد محدد في القانون، وفوات الميعاد قد يُسقط حقك حتى لو كان موقفك قويًا.\n\nلا تؤجل: استشر محاميًا فور صدور الحكم أو استلام أي إنذار، واحتفظ بتاريخ استلامك له.','/library/lawyer/post-02.png'),
('LAWYER','POST',3,E'ناوي تشتري شقة أو أرض؟ 🏠\n\n• اطلب سند ملكية البائع وراجع تسلسل الملكية حتى المالك الأصلي.\n• اسأل عن أي نزاعات أو قضايا على العقار.\n• تأكد من سداد المستحقات (الكهرباء والمياه والصيانة).\n• فكّر في تسجيل العقد أو رفع دعوى صحة توقيع لحماية حقك.\n\nخطوة مراجعة قانونية قبل الدفع تحمي تحويشة العمر.','/library/lawyer/post-03.png'),
('LAWYER','POST',4,E'حقوقك عند ترك العمل 👷\n\n• احتفظ بنسخة من عقد العمل وما يثبت التأمينات والراتب.\n• لا توقّع على استقالة أو مخالصة تحت أي ضغط.\n• إذا تم فصلك، تقدّم بشكوى لمكتب العمل المختص سريعًا ولا تتأخر.\n\nمعرفة حقوقك من البداية تفرق كثيرًا في النهاية.','/library/lawyer/post-04.png'),
('LAWYER','POST',5,E'الورقة اللي معاك هي دليلك 📂\n\nالإيصالات والعقود والرسائل والتحويلات البنكية قد تكون الدليل الأهم في أي نزاع.\n\n• احتفظ بالأصول في مكان آمن.\n• صوّر نسخة واحفظها إلكترونيًا.\n• رتّبها بالتاريخ حتى يسهل الرجوع إليها.\n\nمحاميك يقدر يساعدك أكثر كلما كانت أوراقك منظمة.','/library/lawyer/post-05.png'),
('LAWYER','POST',6,E'نزاع أسري؟ 👪\n\nقبل رفع دعوى أمام محكمة الأسرة، يمر النزاع أولًا على مكتب تسوية المنازعات الأسرية، وقد يكون فرصة لحل ودي يوفّر الوقت ويحمي الأطفال.\n\nالاستشارة المبكرة تساعدك على معرفة حقوقك وواجباتك قبل أي خطوة.','/library/lawyer/post-06.png'),
('LAWYER','POST',7,E'الشيك ليس ورقة عادية 🧾\n\n• لا توقّع شيكًا على بياض أو كضمان دون كتابة ما يثبت ذلك.\n• تأكد من وجود الرصيد في موعد الصرف.\n• إذا وصلك إنذار أو بلاغ متعلق بشيك، استشر محاميًا فورًا.\n\nالتعامل الصحيح مع الشيكات يجنّبك مشكلات كبيرة.','/library/lawyer/post-07.png')
ON CONFLICT (tenant_type, kind, seq) DO NOTHING;

INSERT INTO marketing.library_items (tenant_type, kind, seq, caption, image_path, video_path) VALUES
('LAWYER','REEL',1,E'٣ نصائح قبل توقيع أي عقد ✍️\n\n١. اقرأ كل البنود.\n٢. لا تترك أي مساحة فارغة.\n٣. احتفظ بنسخة موقّعة.\n\nمراجعة العقد مع محامٍ قبل التوقيع توفر عليك الكثير.','/library/lawyer/post-01.png','/library/lawyer/reel-01.mp4')
ON CONFLICT (tenant_type, kind, seq) DO NOTHING;
