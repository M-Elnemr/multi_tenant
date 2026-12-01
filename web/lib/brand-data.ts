/** The two brands of the platform. Client-safe data only (no server imports): the server picks which one applies (lib/brand.ts) and hands the id to the page. */
export type BrandId = "elmanassa" | "elmustashar";

export type Brand = {
  id: BrandId;
  nameAr: string;
  nameEn: string;
  /** The mark shown in headers, footers, login cards and error pages. */
  logo: string;
  icon192: string;
  icon512: string;
  maskable: string;
  apple: string;
  favicon: string;
  og: string;
  themeColor: string;
  /** Where a "powered by" link goes. */
  url: string;
};

export const BRANDS: Record<BrandId, Brand> = {
  elmanassa: {
    id: "elmanassa", nameAr: "Elmanassa | المنصة", nameEn: "Elmanassa", logo: "/brand/logo.png", icon192: "/brand/icon-192.png", icon512: "/brand/icon-512.png",
    maskable: "/brand/icon-maskable-512.png", apple: "/brand/apple-icon.png", favicon: "/favicon.ico", og: "/brand/og.png", themeColor: "#1f6a99", url: "https://elmanassa.shop",
  },
  elmustashar: {
    id: "elmustashar", nameAr: "المستشار", nameEn: "Elmustashar", logo: "/brand/mustashar/mark-192.png", icon192: "/brand/mustashar/icon-192.png", icon512: "/brand/mustashar/icon-512.png",
    maskable: "/brand/mustashar/icon-maskable-512.png", apple: "/brand/mustashar/apple-icon.png", favicon: "/brand/mustashar/favicon.ico", og: "/brand/mustashar/og.png", themeColor: "#020c16", url: "https://elmustashar.net",
  },
};

export const brandOf = (id: BrandId | null | undefined): Brand => BRANDS[id === "elmustashar" ? "elmustashar" : "elmanassa"];
