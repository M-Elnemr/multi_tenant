import { Cormorant_Garamond, El_Messiri, Readex_Pro } from "next/font/google";

/** MONUMENT type: El Messiri (Arabic and Latin display, authoritative and warm), Readex Pro (text), Cormorant Garamond (small numerals and labels). Never preloaded. */
const messiri = El_Messiri({ display: "swap", preload: false, subsets: ["arabic", "latin"], weight: ["500", "600", "700"], variable: "--mn-f-mes" });
const readex = Readex_Pro({ display: "swap", preload: false, subsets: ["arabic", "latin"], weight: ["300", "400", "500", "600"], variable: "--mn-f-rdx" });
const corm = Cormorant_Garamond({ display: "swap", preload: false, subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"], variable: "--mn-f-cor" });
export const mnFonts = [messiri, readex, corm].map((f) => f.variable).join(" ");
