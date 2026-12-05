import { Libre_Caslon_Text, Readex_Pro, Reem_Kufi } from "next/font/google";

/** IMPERIUM type: Reem Kufi (Arabic inscription-style display, geometric and monumental) + Libre Caslon Text (Latin display, classical), Readex Pro (Arabic and Latin text). Never preloaded. */
const reem = Reem_Kufi({ display: "swap", preload: false, subsets: ["arabic", "latin"], weight: ["400", "500", "600"], variable: "--im-f-reem" });
const caslon = Libre_Caslon_Text({ display: "swap", preload: false, subsets: ["latin"], weight: ["400", "700"], variable: "--im-f-cas" });
const readex = Readex_Pro({ display: "swap", preload: false, subsets: ["arabic", "latin"], weight: ["300", "400", "500", "600"], variable: "--im-f-readex" });
export const imFonts = [reem, caslon, readex].map((f) => f.variable).join(" ");
