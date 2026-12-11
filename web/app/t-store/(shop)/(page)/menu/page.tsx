import Link from "next/link";
import { backendJson, currentHost } from "@/lib/backend";
import { getT } from "@/lib/i18n-server";
import { money } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { resolveHost } from "@/lib/tenant";
import type { ShopProduct } from "@/components/shop/product-card";
import type { ShopCategory } from "@/components/shop/types";

type PageData = { data: ShopProduct[] };

/** The QR menu on the table: every section of the shop with its items, pictures and prices, light and fast on a phone. Opens with the table number. */
export default async function MenuPage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { t, locale } = await getT();
  const table = ((await searchParams).table ?? "").replace(/\D/g, "").slice(0, 4);
  const info = await resolveHost(await currentHost());
  const shop = info.kind === "TENANT" ? info.name : "";
  const cats = await backendJson<ShopCategory[]>(`/shop/categories?lang=${locale}`).catch(() => [] as ShopCategory[]);
  // the sections that hold products directly (a parent whose children hold them is skipped)
  const leaves = cats.filter((c) => c.productCount > 0 && !cats.some((x) => x.parentId === c.id && x.productCount > 0)).sort((a, b) => a.sortOrder - b.sortOrder).slice(0, 20);
  const sections = await Promise.all(leaves.map(async (c) => ({ c, items: (await backendJson<PageData>(`/shop/products?category=${encodeURIComponent(c.slug)}&pageSize=60&lang=${locale}`).catch(() => ({ data: [] }) as PageData)).data })));
  const all = sections.length === 0 ? (await backendJson<PageData>(`/shop/products?pageSize=60&lang=${locale}`).catch(() => ({ data: [] }) as PageData)).data : [];
  const shown = sections.filter((s) => s.items.length > 0);
  const price = (p: ShopProduct) => (p.minPriceMinor == null ? "" : money(p.offer?.salePriceMinor !== undefined && p.offer.salePriceMinor < p.minPriceMinor ? p.offer.salePriceMinor : p.minPriceMinor, p.currency, locale));
  const Row = ({ p }: { p: ShopProduct }) => {
    const src = mediaUrl({ url: p.imageUrl, mediaBase: p.imageMediaBase, mediaExt: p.imageMediaExt }, "thumb");
    return (
      <Link href={`/products/${p.slug}`} className="flex items-center gap-3 py-3">
        {src ? <img src={src} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-xl bg-[var(--s-line)]" />}
        <span className="min-w-0 flex-1"><span className="block font-semibold">{p.name}</span>{!p.inStock && <span className="text-xs text-[var(--s-mute)]">{t("shop.outOfStock")}</span>}</span>
        <span className="shrink-0 font-extrabold tnum">{price(p)}</span>
      </Link>
    );
  };
  return (
    <div className="mx-auto max-w-2xl py-2">
      <div className="mb-4 text-center">
        <h1 className="text-2xl font-extrabold">{t("menu.title", { shop })}</h1>
        {table && <p className="mt-2 inline-block rounded-full bg-[var(--brand)] px-4 py-1 text-sm font-bold text-white">{t("menu.table", { n: table })}</p>}
      </div>
      {shown.length > 1 && (
        <nav className="sticky top-0 z-10 -mx-4 mb-2 flex gap-2 overflow-x-auto bg-[var(--s-bg)] px-4 py-2">
          {shown.map((s) => <a key={s.c.id} href={`#m-${s.c.slug}`} className="s-chip shrink-0">{s.c.name}</a>)}
        </nav>
      )}
      {shown.map((s) => (
        <section key={s.c.id} id={`m-${s.c.slug}`} className="scroll-mt-16">
          <h2 className="mt-5 text-lg font-extrabold">{s.c.name}</h2>
          <div className="divide-y divide-[var(--s-line)]">{s.items.map((p) => <Row key={p.id} p={p} />)}</div>
        </section>
      ))}
      {all.length > 0 && <div className="divide-y divide-[var(--s-line)]">{all.map((p) => <Row key={p.id} p={p} />)}</div>}
      {shown.length === 0 && all.length === 0 && <p className="s-card p-10 text-center text-[var(--s-mute)]">{t("menu.empty")}</p>}
      <p className="mt-6 text-center text-xs text-[var(--s-mute)]">{t("menu.order")}</p>
    </div>
  );
}
