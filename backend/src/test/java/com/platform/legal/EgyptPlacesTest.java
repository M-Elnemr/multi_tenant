package com.platform.legal;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The directory reads an office's free-text city/address; the most specific place must win and spelling variants must not matter. */
class EgyptPlacesTest {
    private static String key(String... t) { return EgyptPlaces.match(t).map(EgyptPlaces.Place::key).orElse(null); }

    @Test
    void districtBeatsItsGovernorate() {
        assertThat(key("القاهرة الجديدة")).isEqualTo("new-cairo");
        assertThat(key("التجمع الخامس، القاهرة")).isEqualTo("new-cairo");
        assertThat(key("شبرا الخيمة")).isEqualTo("shubra-el-kheima");
        assertThat(key("شارع ٩، المعادي")).isEqualTo("maadi");
        assertThat(EgyptPlaces.governorateOf(EgyptPlaces.get("maadi").orElseThrow())).isEqualTo("cairo");
    }

    @Test
    void spellingVariantsAndEnglish() {
        assertThat(key("الاسكندريه")).isEqualTo("alexandria");
        assertThat(key("Mansoura, Dakahlia")).isEqualTo("mansoura");
        assertThat(key("6 اكتوبر")).isEqualTo("6th-of-october");
        assertThat(key("Giza")).isEqualTo("giza");
        assertThat(key("القاهره")).isEqualTo("cairo");
    }

    @Test
    void nothingMatchesUnknownOrPartialWords() {
        assertThat(key("")).isNull();
        assertThat(key((String) null)).isNull();
        assertThat(key("Dubai Marina")).isNull();
        // «Suez» must not match inside another word
        assertThat(key("suezcanalbank")).isNull();
    }

    @Test
    void ownerPickWinsOverText() {
        assertThat(LegalProfileService.placeOf("tanta", "القاهرة", "").map(EgyptPlaces.Place::key)).contains("tanta");
        assertThat(LegalProfileService.placeOf("not-a-place", "طنطا", "").map(EgyptPlaces.Place::key)).contains("tanta");
    }
}
