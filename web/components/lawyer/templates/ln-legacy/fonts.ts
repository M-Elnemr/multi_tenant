import { Amiri, Cormorant_Garamond, IBM_Plex_Sans_Arabic, Inter } from "next/font/google";

/** LEGACY type: Cormorant Garamond (Latin display) + Amiri (Arabic display, also covers Latin), Inter (Latin text) + IBM Plex Sans Arabic (Arabic text). Never preloaded. */
const corm = Cormorant_Garamond({ display: "swap", preload: false, subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"], variable: "--lc-f-corm" });
const amiri = Amiri({ display: "swap", preload: false, subsets: ["arabic", "latin"], weight: ["400", "700"], variable: "--lc-f-amiri" });
const inter = Inter({ display: "swap", preload: false, subsets: ["latin"], variable: "--lc-f-inter" });
const plexAr = IBM_Plex_Sans_Arabic({ display: "swap", preload: false, subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--lc-f-plexar" });
export const lcFonts = [corm, amiri, inter, plexAr].map((f) => f.variable).join(" ");
