package com.platform.resume;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.FileImageOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/** Renders the five templates from clearly fictional sample people with the real renderer, for the /employee landing page: run with -Dlanding.assets=<output dir>. */
@EnabledIfSystemProperty(named = "landing.assets", matches = ".+")
class LandingAssetsGenerator {
    record P(String tpl, String enName, String arName, String enHead, String arHead, String enCompany, String arCompany, String[] skills, String enRole, String arRole) {}

    static final List<P> PEOPLE = List.of(
            new P("executive", "Nadine Farouk", "نادين فاروق", "Marketing Director", "مديرة تسويق", "Horizon Retail Group", "مجموعة الأفق للتجزئة", new String[] {"Brand strategy", "P&L ownership", "Team leadership", "Media planning", "Analytics", "Negotiation"}, "Marketing Director", "مديرة التسويق"),
            new P("modern", "Karim Nabil", "كريم نبيل", "Product Manager", "مدير منتج", "Delta Payments", "دلتا للمدفوعات", new String[] {"Roadmapping", "User research", "SQL", "Agile", "Stakeholder management", "A/B testing"}, "Senior Product Manager", "مدير منتج أول"),
            new P("ats", "Omar Hassan", "عمر حسن", "Project Manager", "مدير مشاريع", "Nile Engineering", "النيل للهندسة", new String[] {"Risk management", "Budgeting", "MS Project", "Scheduling", "Procurement", "PMP"}, "Project Manager", "مدير مشاريع"),
            new P("technical", "Mariam Adel", "مريم عادل", "Senior Software Engineer", "مهندسة برمجيات أولى", "Cairo Cloud Labs", "معامل القاهرة السحابية", new String[] {"Java", "Kotlin", "PostgreSQL", "Kubernetes", "Kafka", "Spring Boot"}, "Senior Software Engineer", "مهندسة برمجيات أولى"),
            new P("creative", "Yara Saad", "يارا سعد", "Brand & UX Designer", "مصممة هوية وتجربة مستخدم", "Studio Sahara", "ستوديو الصحراء", new String[] {"Figma", "Brand identity", "Prototyping", "Illustration", "Motion", "Design systems"}, "Lead Designer", "مصممة رئيسية"));

    static CvModel build(P p, String lang) {
        boolean ar = lang.equals("ar");
        List<CvModel.Exp> exp = List.of(
                new CvModel.Exp(ar ? p.arRole() : p.enRole(), ar ? p.arCompany() : p.enCompany(), ar ? "القاهرة، مصر" : "Cairo, Egypt", ar ? "دوام كامل" : "Full-time", LocalDate.of(2021, 3, 1), null, true,
                        ar ? "أقود فريقًا من ستة أشخاص وأتولى الخطة السنوية والميزانية والتنفيذ." : "Lead a team of six and own the annual plan, budget and delivery.",
                        ar ? List.of("رفع معدل التحويل بنسبة 24% خلال عام واحد.", "خفض تكلفة اكتساب العميل بنسبة 18%.", "أطلقت ثلاثة منتجات جديدة في السوق المحلي.") : List.of("Raised conversion by 24% within a year.", "Cut customer acquisition cost by 18%.", "Launched three new products in the local market."),
                        List.of(p.skills()[0], p.skills()[1], p.skills()[2])),
                new CvModel.Exp(ar ? "أخصائي أول" : "Senior Specialist", ar ? "شركة المستقبل" : "Future Co.", ar ? "الإسكندرية، مصر" : "Alexandria, Egypt", ar ? "دوام كامل" : "Full-time", LocalDate.of(2017, 9, 1), LocalDate.of(2021, 2, 1), false,
                        ar ? "بناء العمليات وتدريب الفريق وتحسين مؤشرات الأداء." : "Built processes, trained the team and improved performance indicators.",
                        ar ? List.of("حسّنت زمن التسليم بنسبة 30%.", "درّبت 12 موظفًا جديدًا.") : List.of("Improved delivery time by 30%.", "Trained 12 new hires."), List.of(p.skills()[3], p.skills()[4])));
        List<CvModel.Skill> skills = new java.util.ArrayList<>();
        for (int i = 0; i < p.skills().length; i++) skills.add(new CvModel.Skill(p.skills()[i], ar ? "المهارات الأساسية" : "Core skills", 5 - (i % 3), i < 2));
        return new CvModel(lang, p.tpl(), null, ar ? p.arName() : p.enName(), ar ? p.arHead() : p.enHead(), "name@example.com", "+20 100 000 0000", ar ? "القاهرة، مصر" : "Cairo, Egypt",
                List.of(new CvModel.Link("linkedin", "https://linkedin.com/in/sample")),
                ar ? "محترف بخبرة تتجاوز ثماني سنوات في بناء الفرق وتحقيق نتائج قابلة للقياس. أركز على التنفيذ الواضح والتعاون بين الأقسام." : "Professional with more than eight years of experience building teams and delivering measurable results. Focused on clear execution and cross-team collaboration.",
                exp,
                List.of(new CvModel.Edu(ar ? "جامعة القاهرة" : "Cairo University", ar ? "بكالوريوس" : "B.Sc.", ar ? "إدارة الأعمال" : "Business Administration", "", LocalDate.of(2012, 9, 1), LocalDate.of(2016, 6, 1), "", List.of())),
                skills,
                List.of(new CvModel.Proj(ar ? "مشروع الإطلاق الإقليمي" : "Regional Launch", ar ? "قائد المشروع" : "Project lead", "", ar ? "إطلاق منتج في ثلاث دول خلال ستة أشهر مع فريق موزع." : "Launched a product in three countries within six months with a distributed team.",
                        ar ? List.of("إيرادات 1.2 مليون في الربع الأول") : List.of("1.2M revenue in the first quarter"), List.of(p.skills()[0], p.skills()[1]), LocalDate.of(2022, 1, 1), LocalDate.of(2022, 7, 1), "", "")),
                List.of(new CvModel.Cert(ar ? "شهادة مهنية معتمدة" : "Professional Certification", ar ? "جهة اعتماد" : "Certifying body", LocalDate.of(2020, 5, 1), "")),
                List.of(new CvModel.Lng(ar ? "العربية" : "Arabic", "native"), new CvModel.Lng(ar ? "الإنجليزية" : "English", "fluent")), Map.of(),
                List.of("summary", "experience", "education", "skills", "projects", "certificates", "languages"), null);
    }

    @Test
    void render() throws Exception {
        Path dir = Path.of(System.getProperty("landing.assets"));
        Files.createDirectories(dir);
        for (P p : PEOPLE) for (String lang : new String[] {"en", "ar"}) {
            CvPdf.Result r = CvPdf.render(build(p, lang));
            BufferedImage png = ImageIO.read(new ByteArrayInputStream(PdfTools.png(r.pdf(), 1, 120)));
            ImageWriter w = ImageIO.getImageWritersByFormatName("jpg").next();
            ImageWriteParam prm = w.getDefaultWriteParam();
            prm.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            prm.setCompressionQuality(0.86f);
            Path out = dir.resolve("cv-" + p.tpl() + "-" + lang + ".jpg");
            try (var os = new FileImageOutputStream(out.toFile())) { w.setOutput(os); w.write(null, new IIOImage(png, null, null), prm); }
            w.dispose();
        }
    }
}
