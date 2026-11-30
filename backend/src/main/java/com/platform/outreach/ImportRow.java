package com.platform.outreach;

import java.util.List;

/** One business as a scraper or file import saw it. Only name is required; everything else is cleaned on the server. */
public record ImportRow(String externalRef, String name, String category, List<String> phones, String address, String city, String governorate,
                        String website, String facebook, String instagram, String email, Double lat, Double lng, Double rating, String type) {}
