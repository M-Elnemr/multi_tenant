import { iconResponse } from "../site-icon.png/route";

/** /favicon.ico is what Google asks for first: it answers with this site's own icon (see site-icon). */
export async function GET() { return iconResponse(); }
