import { parseTxtResults } from "@/lib/results";
import { APP_VERSION } from "@/lib/info";

export const revalidate = 86400;

// Do not let a slow FISO response block the serverless function.
const FISO_TIMEOUT_MS = 8000;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) {
    return Response.json({ available: false, classes: [], total: 0 }, { status: 400 });
  }

  try {
    const res = await fetch(`https://www.fiso.it/txt-risultati-gara/${id}`, {
      headers: { "User-Agent": `OriCal/${APP_VERSION} (+https://github.com/riccardoastolfi/OriCal)` },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(FISO_TIMEOUT_MS),
    });
    const buf = await res.arrayBuffer();
    const text = new TextDecoder("windows-1252").decode(buf);
    if (!res.ok || /<!DOCTYPE|<html/i.test(text)) {
      return Response.json({ available: false, classes: [], total: 0 });
    }
    const parsed = parseTxtResults(text);
    return Response.json(parsed, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return Response.json(
      { available: false, classes: [], total: 0, error: timedOut ? "timeout" : "fetch_failed" },
      { status: 502 },
    );
  }
}
