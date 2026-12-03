import { currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";
import { LogoMark } from "./brand";

/** Centered card on a soft gradient, used by login/register style screens. Shows the tenant's own logo on tenant sites. */
export async function AuthCard({ title, subtitle, children, wide }: { title: string; subtitle?: string; children: React.ReactNode; wide?: boolean }) {
  const info = await resolveHost(await currentHost());
  const law = info.kind === "PLATFORM" && !!info.lawyerSite;
  const logo = info.kind === "TENANT" ? (info.branding as { logo_file_id?: string }).logo_file_id : undefined;
  return (
    <div className={`mx-auto px-4 py-10 ${wide ? "max-w-xl" : "max-w-md"}`}>
      <div className="mb-6 animate-fade-up text-center">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/bff/files/${logo}/content?variant=thumb`} alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl object-cover shadow-soft" />
        ) : info.kind === "TENANT" ? (
          <span className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-brand-gradient text-2xl font-extrabold text-white shadow-soft">{info.name.trim().charAt(0).toUpperCase()}</span>
        ) : (
          <LogoMark className="mx-auto mb-3 h-16 w-16 animate-float" />
        )}
        <h1 className={law ? "lw-serif text-3xl font-bold tracking-tight text-[#14213d]" : "text-2xl font-bold tracking-tight text-ink"}>{title}</h1>
        {law ? <span className="mx-auto mt-2 block h-0.5 w-16 rounded-full bg-[#b08d57]" aria-hidden /> : null}
        {subtitle && <p className={`mt-1.5 text-sm ${law ? "text-[#14213d]/70" : "text-slate-500"}`}>{subtitle}</p>}
      </div>
      <div className={`animate-fade-up bg-white p-6 [animation-delay:80ms] sm:p-8 ${law ? "rounded-[10px] border border-[#b08d57]/40 border-t-4 border-t-[#b08d57] shadow-[0_24px_60px_-28px_rgba(20,33,61,.55)]" : "rounded-3xl border border-slate-200/80 shadow-lift"}`}>{children}</div>
    </div>
  );
}
