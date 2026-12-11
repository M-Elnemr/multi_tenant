package com.platform.resume;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Everything one CV prints, already merged from the master profile and this CV's own edits. Renderers and the ATS checks read only this. */
public record CvModel(String lang, String template, String accent, String name, String headline, String email, String phone, String location,
                      List<Link> links, String summary, List<Exp> experience, List<Edu> education, List<Skill> skills, List<Proj> projects,
                      List<Cert> certificates, List<Lng> languages, Map<String, List<Extra>> extras, List<String> order, byte[] photo) {
    public record Link(String kind, String url) {}
    public record Exp(String position, String company, String location, String type, LocalDate start, LocalDate end, boolean current, String description,
                      List<String> bullets, List<String> tech) {}
    public record Edu(String institution, String degree, String field, String grade, LocalDate start, LocalDate end, String description, List<String> bullets) {}
    public record Skill(String name, String category, int level, boolean primary) {}
    public record Proj(String name, String role, String client, String description, List<String> bullets, List<String> tech, LocalDate start, LocalDate end, String demo, String repo) {}
    public record Cert(String name, String issuer, LocalDate date, String url) {}
    public record Lng(String name, String level) {}
    public record Extra(String title, String organization, LocalDate date, String description, String url) {}

    public boolean rtl() { return "ar".equals(lang); }
}
