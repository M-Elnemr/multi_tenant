import { IBM_Plex_Sans_Arabic, Inter, Noto_Naskh_Arabic, Playfair_Display } from "next/font/google";

/** ATELIER type: Noto Naskh Arabic (Arabic display, calm and bookish) + Playfair Display (Latin display), IBM Plex Sans Arabic (Arabic text) + Inter (Latin text). Never preloaded. */
const naskh = Noto_Naskh_Arabic({ display: "swap", preload: false, subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--at-f-naskh" });
const playfair = Playfair_Display({ display: "swap", preload: false, subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"], variable: "--at-f-play" });
const plexAr = IBM_Plex_Sans_Arabic({ display: "swap", preload: false, subsets: ["arabic"], weight: ["300", "400", "500", "600"], variable: "--at-f-plexar" });
const inter = Inter({ display: "swap", preload: false, subsets: ["latin"], variable: "--at-f-inter" });
export const atFonts = [naskh, playfair, plexAr, inter].map((f) => f.variable).join(" ");
