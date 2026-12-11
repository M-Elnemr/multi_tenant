package com.platform.resume;

/** Lets tests outside this package use the sample CV data. */
public final class CvSamplesHook {
    private CvSamplesHook() {}

    public static CvModel english() { return CvSamples.english("ats", 1, false); }
}
