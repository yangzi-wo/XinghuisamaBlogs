import { Env, getUtc8DateString, isValidSameOrigin, jsonResponse, sha256Base64Url, extractGeo } from "../../_shared/auth";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ ok: false }, 200);
  }

  if (!isValidSameOrigin(request)) {
    return jsonResponse({ ok: false, error: "Forbidden" }, 403);
  }

  let body: { path?: string } = {};
  try {
    body = (await request.json()) as { path?: string };
  } catch {
    // ignore malformed body
  }

  const rawPath = String(body.path || "/").trim();
  const isSafePath =
    rawPath.startsWith("/") &&
    !rawPath.startsWith("//") &&
    !rawPath.includes("\\") &&
    !/[\r\n\t\0]/.test(rawPath);
  const cleanPath = isSafePath ? rawPath.split("?")[0].split("#")[0].slice(0, 120) : "/";
  const normalizedPath = (cleanPath === "/" ? "/" : cleanPath.replace(/\/+$/, "")) || "/";

  const today = getUtc8DateString();
  const geo = extractGeo(request);
  const country = geo.country || "Unknown";

  const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Base64Url(`visit:${today}:${clientIp}`);

  // 聚合写入 PV 与当日独立访客 UV（含国家/省/市归属地）
  await Promise.all([
    env.DB.prepare(
      `INSERT INTO traffic_daily (date, path, country, pv)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(date, path, country) DO UPDATE SET pv = pv + 1`
    )
      .bind(today, normalizedPath, country)
      .run(),
    env.DB.prepare(
      `INSERT OR IGNORE INTO traffic_visitors (date, ip_hash, country, region, city)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(today, ipHash, country, geo.region, geo.city)
      .run(),
  ]);

  return jsonResponse({ ok: true });
};
