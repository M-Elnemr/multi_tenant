import { Alexandria, Fraunces, IBM_Plex_Sans_Arabic, Inter } from "next/font/google";

/** NOIR type: Alexandria (Arabic display, geometric and confident) + Fraunces (Latin display, soft editorial serif), IBM Plex Sans Arabic (Arabic text) + Inter (Latin text). Never preloaded. */
const alex = Alexandria({ display: "swap", preload: false, subsets: ["arabic"], weight: ["300", "400", "500", "600", "700"], variable: "--nx-f-alex" });
const fraunces = Fraunces({ display: "swap", preload: false, subsets: ["latin"], weight: ["300", "400", "500", "600"], style: ["normal", "italic"], variable: "--nx-f-fraunces" });
const plexAr = IBM_Plex_Sans_Arabic({ display: "swap", preload: false, subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--nx-f-plexar" });
const inter = Inter({ display: "swap", preload: false, subsets: ["latin"], variable: "--nx-f-inter" });
export const nxFonts = [alex, fraunces, plexAr, inter].map((f) => f.variable).join(" ");
