import { Amiri, Instrument_Serif } from "next/font/google";
import "./resume.css";
import "./portfolio.css";
import "./landing.css";

// Editorial display faces for the Resume product: a serif for Latin headlines and a naskh serif for Arabic ones (body text keeps the platform's Cairo / Inter Tight).
const serif = Instrument_Serif({ subsets: ["latin"], variable: "--rs-serif", display: "swap", weight: "400", style: ["normal", "italic"] });
const naskh = Amiri({ subsets: ["arabic", "latin"], variable: "--rs-naskh", display: "swap", weight: ["400", "700"] });

/** Elmanassa Resume: landing, sign-in, dashboard and public portfolio websites. Everything is scoped under .rs so nothing leaks into other products. */
export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return <div className={`rs ${serif.variable} ${naskh.variable}`}>{children}</div>;
}
