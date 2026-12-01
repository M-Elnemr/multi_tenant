import { currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";
import { getBrandId } from "@/lib/brand";
import { brandOf } from "@/lib/brand-data";

/** "Add to home screen" identity per address: a shop installs as itself (its name, logo and colour); only the platform site is Elmanassa. */
export async function GET() {
  const info = await resolveHost(await currentHost());
  let manifest: Record<string, unknown>;
  if (info.kind === "TENANT") {
    const logo = (info.branding as { logo_file_id?: string }).logo_file_id;
    const color = /^#[0-9a-fA-F]{6}$/.test(info.branding.primary_color ?? "") ? info.branding.primary_color! : "#1f6a99";
    manifest = {
      name: info.name, short_name: info.name.slice(0, 12), start_url: "/", display: "standalone", background_color: "#faf8f5", theme_color: color,
      icons: logo
        ? [{ src: `/api/bff/files/${logo}/content?variant=medium`, sizes: "512x512", type: "image/png", purpose: "any" }]
        : [{ src: "/api/monogram", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    };
  } else {
    const b = brandOf(await getBrandId());   // Elmustashar on the lawyers' domain (it installs as «المستشار», with its own icons), Elmanassa elsewhere
    manifest = {
      name: b.id === "elmustashar" ? "المستشار | Elmustashar" : "Elmanassa | المنصة", short_name: b.id === "elmustashar" ? "المستشار" : "Elmanassa", start_url: "/", display: "standalone",
      background_color: b.id === "elmustashar" ? "#020c16" : "#ffffff", theme_color: b.themeColor,
      icons: [
        { src: b.icon192, sizes: "192x192", type: "image/png" },
        { src: b.icon512, sizes: "512x512", type: "image/png" },
        { src: b.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    };
  }
  return new Response(JSON.stringify(manifest), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=600" } });
}
