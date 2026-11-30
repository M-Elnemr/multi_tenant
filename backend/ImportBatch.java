package com.platform.outreach;

import java.util.List;

/** What a scraper posts: which tool, a run id (a retry of the same run changes nothing), a type hint and the rows. */
public record ImportBatch(String tool, String sourceKind, String runId, String typeHint, String tosNote, List<ImportRow> rows) {}
