package com.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.platform.outreach.OutreachGuards;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class OutreachGuardsTest {
    @Test
    void aLawyersNumberNeverMentionsOtherTypesUnlessTheyAreTicked() {
        assertThat(OutreachGuards.isolationProblem("التسجيل مجاني للمحامين وبياخد دقايق", List.of("LAWYER"))).isNull();
        assertThat(OutreachGuards.isolationProblem("بنخدم المحامين والعيادات كمان", List.of("LAWYER"))).isNotNull();
        assertThat(OutreachGuards.isolationProblem("ممكن تفتح متجر إلكتروني", List.of("LAWYER"))).isNotNull();
        assertThat(OutreachGuards.isolationProblem("بنخدم المحامين والعيادات كمان", List.of("LAWYER", "CLINIC"))).isNull();   // the admin ticked both
        assertThat(OutreachGuards.isolationProblem("عندنا موقع للمحاميين", List.of("CLINIC"))).isNotNull();
    }

    @Test
    void everyNumberMustBeInThePriceList() {
        Set<String> allowed = OutreachGuards.numbers("استضافة الموقع 250.00 جنيه في الشهر، مجاني لمدة 30 يوم");
        assertThat(allowed).contains("250", "30");
        assertThat(OutreachGuards.priceProblem("الاشتراك ٢٥٠ جنيه في الشهر وأول 30 يوم مجاناً", allowed)).isNull();   // Arabic digits are the same number
        assertThat(OutreachGuards.priceProblem("الاشتراك 300 جنيه", allowed)).isNotNull();
        assertThat(OutreachGuards.priceProblem("خصم 20% للمشتركين", allowed)).isNotNull();
        assertThat(OutreachGuards.priceProblem("اكتب 2 للأسعار أو 3 للتسجيل", allowed)).isNull();   // menu numbers
        assertThat(OutreachGuards.priceProblem("بـ 5 جنيه بس", allowed)).isNotNull();   // a single digit next to a currency is a price
        assertThat(OutreachGuards.priceProblem("كلمنا على 01012345678 أو https://x.shop/register?type=1234567", allowed)).isNull();   // phones and links are not prices
        assertThat(OutreachGuards.numbers("0.10 جنيه")).contains("0.1");
    }

    @Test
    void onlyTheRegistrationLinksOfTheChannelsTypes() {
        Set<String> links = Set.of("https://elmustashar.net/register");
        assertThat(OutreachGuards.linkProblem("سجّل من https://elmustashar.net/register", links)).isNull();
        assertThat(OutreachGuards.linkProblem("سجّل من https://elmanassa.shop/register?type=CLINIC", links)).isNotNull();
        assertThat(OutreachGuards.linkProblem("https://elmustashar.net/register و https://evil.com", links)).isNotNull();
        assertThat(OutreachGuards.check("", List.of("LAWYER"), Set.of(), links)).isEqualTo("empty");
    }
}
