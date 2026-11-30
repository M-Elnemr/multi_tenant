package com.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.platform.outreach.MessageTemplate;
import com.platform.shared.BusinessException;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MessageTemplateTest {
    @Test
    void placeholdersFallbacksAndOptOutLine() {
        Map<String, String> v = new HashMap<>(); v.put("name", "عيادة النور"); v.put("city", null);
        String t = MessageTemplate.render("أهلاً {name} في {city} ، جرّب منصتنا", v, 0);
        assertThat(t).startsWith("أهلاً عيادة النور في ، جرّب".replace(" ،", "،").replace("في ،", "في،")).contains(MessageTemplate.OPT_OUT);
        assertThat(MessageTemplate.render("{type} {name}", Map.of(), 0)).startsWith("نشاطك حضرتك");
        assertThat(MessageTemplate.render("اكتب إيقاف للتوقف", Map.of(), 0)).doesNotContain(MessageTemplate.OPT_OUT);   // already has one
    }

    @Test
    void wordingGroupsRotateSoNeighboursDiffer() {
        String tpl = "{أهلاً|مرحباً|السلام عليكم} {name}";
        String a = MessageTemplate.render(tpl, Map.of("name", "س"), 0), b = MessageTemplate.render(tpl, Map.of("name", "س"), 1), c = MessageTemplate.render(tpl, Map.of("name", "س"), 2), d = MessageTemplate.render(tpl, Map.of("name", "س"), 3);
        assertThat(a).isNotEqualTo(b); assertThat(b).isNotEqualTo(c); assertThat(a).isEqualTo(d);
    }

    @Test
    void validation() {
        assertThrows(BusinessException.class, () -> MessageTemplate.validate(" "));
        assertThrows(BusinessException.class, () -> MessageTemplate.validate("hi {nope}"));
        assertThrows(BusinessException.class, () -> MessageTemplate.validate("hi {only one|}"));
        assertThrows(BusinessException.class, () -> MessageTemplate.validate("x".repeat(901)));
        MessageTemplate.validate("hi {name} {a|b|c}");
    }
}
