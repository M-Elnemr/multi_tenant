package com.platform.resume;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Representative CV data for the PDF tests: English, Arabic, mixed, long and sparse. */
final class CvSamples {
    private CvSamples() {}

    static final List<String> ALL = List.of("summary", "experience", "education", "skills", "projects", "certificates", "languages", "awards");

    static CvModel english(String template, int jobs, boolean full) {
        List<CvModel.Exp> exp = new java.util.ArrayList<>();
        for (int i = 0; i < jobs; i++) {
            exp.add(new CvModel.Exp(i == 0 ? "Senior Android Engineer" : "Software Engineer " + (i + 1), "Company " + (char) ('A' + i) + " Ltd", "Cairo, Egypt", "Full-time",
                    LocalDate.of(2024 - i * 2, 1, 1), i == 0 ? null : LocalDate.of(2025 - i * 2, 12, 1), i == 0,
                    "Led a team of five engineers building the flagship mobile banking app used by more than 2 million customers across the region.",
                    List.of("Cut cold-start time by 38% by moving initialisation off the main thread and adopting baseline profiles.",
                            "Designed the offline-first sync layer (Room + WorkManager) that removed 90% of support tickets about lost transactions.",
                            "Mentored four junior engineers; two were promoted within 18 months.", "Introduced contract tests between the app and 14 backend services."),
                    List.of("Kotlin", "Jetpack Compose", "Coroutines", "Hilt", "GraphQL")));
        }
        return new CvModel("en", template, null, "Mahmoud Elnemr", "Senior Android Engineer · Fintech", "mahmoud@example.com", "+20 100 123 4567", "Cairo, Egypt",
                List.of(new CvModel.Link("linkedin", "https://www.linkedin.com/in/mahmoud-elnemr"), new CvModel.Link("github", "https://github.com/mahmoud")),
                "Mobile engineer with 9 years of experience shipping consumer apps at scale. Strong in Kotlin, Compose and offline-first architectures; comfortable owning a feature from design through release and on-call.",
                exp,
                List.of(new CvModel.Edu("Cairo University", "B.Sc.", "Computer Engineering", "3.7 / 4.0", LocalDate.of(2012, 9, 1), LocalDate.of(2017, 6, 1), "", List.of("Graduation project: indoor navigation for the blind (A+)"))),
                List.of(new CvModel.Skill("Kotlin", "Languages", 5, true), new CvModel.Skill("Java", "Languages", 4, false), new CvModel.Skill("Dart", "Languages", 3, false),
                        new CvModel.Skill("Jetpack Compose", "Frameworks", 5, true), new CvModel.Skill("Flutter", "Frameworks", 3, false), new CvModel.Skill("Spring Boot", "Frameworks", 3, false),
                        new CvModel.Skill("Room", "Libraries", 4, false), new CvModel.Skill("Retrofit", "Libraries", 4, false), new CvModel.Skill("CI/CD", "Practices", 4, false), new CvModel.Skill("Mentoring", "Practices", 4, false)),
                full ? List.of(new CvModel.Proj("PayLink", "Tech lead", "Acme Bank", "A peer-to-peer payments app with QR payments and split bills; 4.8 stars on the Play Store.",
                        List.of("1.2M downloads in the first year", "Zero critical incidents since launch"), List.of("Kotlin", "Compose", "gRPC"), LocalDate.of(2022, 3, 1), LocalDate.of(2023, 2, 1), "https://paylink.example.com", "https://github.com/mahmoud/paylink"),
                        new CvModel.Proj("OpenLedger", "Author", "", "Open-source double-entry ledger library for Kotlin Multiplatform.", List.of("1.4k GitHub stars"), List.of("Kotlin Multiplatform"), LocalDate.of(2021, 1, 1), null, "", "https://github.com/mahmoud/openledger")) : List.of(),
                List.of(new CvModel.Cert("Associate Android Developer", "Google", LocalDate.of(2020, 5, 1), "https://example.com/c/1"), new CvModel.Cert("AWS Cloud Practitioner", "Amazon Web Services", LocalDate.of(2022, 8, 1), "")),
                List.of(new CvModel.Lng("English", "fluent"), new CvModel.Lng("Arabic", "native")),
                Map.of("awards", List.of(new CvModel.Extra("Engineer of the Year", "Acme Bank", LocalDate.of(2023, 12, 1), "Chosen from 300 engineers.", ""))),
                ALL, null);
    }

    static CvModel arabic(String template, int jobs) {
        List<CvModel.Exp> exp = new java.util.ArrayList<>();
        for (int i = 0; i < jobs; i++) {
            exp.add(new CvModel.Exp(i == 0 ? "مهندس برمجيات أول" : "مهندس برمجيات " + (i + 1), "شركة النيل للتقنية (Nile Tech)", "القاهرة، مصر", "دوام كامل",
                    LocalDate.of(2024 - i * 2, 3, 1), i == 0 ? null : LocalDate.of(2025 - i * 2, 12, 1), i == 0,
                    "قيادة فريق من خمسة مهندسين لبناء تطبيق الخدمات المصرفية الرئيسي الذي يستخدمه أكثر من مليوني عميل.",
                    List.of("خفض زمن تشغيل التطبيق بنسبة 38% عبر تحسين التهيئة.", "تصميم طبقة المزامنة دون اتصال (Room + WorkManager) وتقليل بلاغات الدعم بنسبة 90%.", "تدريب أربعة مهندسين مبتدئين وترقية اثنين منهم."),
                    List.of("Kotlin", "Compose", "Spring Boot")));
        }
        return new CvModel("ar", template, null, "محمود النمر", "مهندس برمجيات أول · التقنية المالية", "mahmoud@example.com", "+20 100 123 4567", "القاهرة، مصر",
                List.of(new CvModel.Link("linkedin", "https://www.linkedin.com/in/mahmoud-elnemr")),
                "مهندس برمجيات بخبرة تسع سنوات في بناء تطبيقات واسعة الانتشار. متمكن من Kotlin وتصميم التطبيقات التي تعمل دون اتصال، وأتولى المزايا من التصميم حتى الإطلاق.",
                exp,
                List.of(new CvModel.Edu("جامعة القاهرة", "بكالوريوس", "هندسة الحاسبات", "جيد جدًا", LocalDate.of(2012, 9, 1), LocalDate.of(2017, 6, 1), "مشروع التخرج: نظام توجيه داخلي للمكفوفين.", List.of())),
                List.of(new CvModel.Skill("Kotlin", "اللغات", 5, true), new CvModel.Skill("جافا", "اللغات", 4, false), new CvModel.Skill("إدارة الفرق", "مهارات", 4, false), new CvModel.Skill("Spring Boot", "الأطر", 3, false)),
                List.of(new CvModel.Proj("باي لينك", "قائد تقني", "بنك المثال", "تطبيق مدفوعات بين الأفراد مع الدفع عبر رمز QR وتقسيم الفواتير.", List.of("1.2 مليون تحميل في السنة الأولى"), List.of("Kotlin", "Compose"), LocalDate.of(2022, 3, 1), LocalDate.of(2023, 2, 1), "https://paylink.example.com", "")),
                List.of(new CvModel.Cert("مطور أندرويد معتمد", "Google", LocalDate.of(2020, 5, 1), "")),
                List.of(new CvModel.Lng("العربية", "native"), new CvModel.Lng("English", "fluent")),
                Map.of(),
                ALL.subList(0, 7), null);
    }
}
