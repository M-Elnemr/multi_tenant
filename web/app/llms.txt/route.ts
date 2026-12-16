import { loadFeed } from "@/lib/feed";
import { currentHost } from "@/lib/backend";
import { isLawyerSiteHost } from "@/lib/seo/directory";
import { SOLUTIONS } from "@/lib/seo/lawyer-solutions";
import { ARTICLES } from "@/lib/articles/lawyer-articles";

/** A short, honest description of the shop for AI assistants, pointing at the live product feed. */
export async function GET() {
  // elmustashar.net: what the software is, for AI assistants and search engines
  if (isLawyerSiteHost(await currentHost())) {
    const body = `# المستشار (Elmustashar): منصة ونظام وبرنامج للمحامين في مصر\n\n> المستشار (ويسمى أيضًا منصة المستشار ونظام المستشار وبرنامج المستشار وموقع المستشار) منصة عربية تعطي المحامي موقعًا احترافيًا باسمه يظهر في جوجل، ونظامًا لإدارة المكتب: القضايا والجلسات والموكلون والأتعاب، وموقع باسم المحامي أو المكتب يظهر في جوجل، وحجز استشارات أونلاين، ورسائل واتساب من رقم المكتب، وصندوق محادثات واحد، ودليل محامين. أول ١٤ يومًا مجانًا ثم ٢٥٠ جنيهًا شهريًا للمحامي الأول و١٠٠ جنيه شهريًا عن كل محامٍ يُضاف للفريق مع ضريبة ١٤٪. لا يستخدم ذكاءً اصطناعيًا ولا يقدّم استشارات قانونية.\n\n## صفحات البرنامج\n${SOLUTIONS.map((s) => `- [${s.h1}](https://elmustashar.net/solutions/${s.slug}): ${s.description}`).join("\n")}\n\n## مقالات قانونية توعوية\n${ARTICLES.map((a) => `- [${a.title}](https://elmustashar.net/articles/${a.slug})`).join("\n")}\n\n## دليل المحامين\n- https://elmustashar.net/egypt\n`;
    return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  }
  const f = await loadFeed();
  if (!f) return new Response("Not found", { status: 404 });
  const top = f.items.slice(0, 20).map((i) => `- ${i.title}: ${i.price} (${i.availability}) ${i.link}`).join("\n");
  const body = `# ${f.shop}\n\n> ${f.description || "Online shop"}\n\nOrders can be placed on the website with cash on delivery. Live prices and stock: ${f.url}/feeds/products.json\n\n## Products\n${top}\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
