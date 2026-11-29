/** The IndexNow key file (https://{host}/indexnow.txt): proves to search engines that our pings for this host are ours. Empty when no key is set. */
export function GET() {
  const key = process.env.INDEXNOW_KEY ?? "";
  if (key.length < 8) return new Response("", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
