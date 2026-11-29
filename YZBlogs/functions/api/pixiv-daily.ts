const RANKING_URL = "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=1";
const BLOCKED_TAGS = new Set(["r-18", "r-18g", "r18", "nsfw"]);

function toProxyUrls(rawUrl: string) {
  const proxied = rawUrl.replace("https://i.pximg.net/", "https://i.pixiv.re/");
  const master = proxied.replace(/\/c\/\d+x\d+(?:_\d+)?\//, "/");
  return { imageUrl: master, thumbUrl: proxied };
}

export const onRequestGet = async () => {
  try {
    const res = await fetch(RANKING_URL, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: "https://www.pixiv.net/",
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7",
      },
    });
    if (!res.ok) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const payload: any = await res.json();
    const rawDate = String(payload?.date || "");
    const rankingDate =
      rawDate.length === 8 && /^\d{8}$/.test(rawDate)
        ? `${rawDate.slice(0, 4)}.${rawDate.slice(4, 6)}.${rawDate.slice(6, 8)}`
        : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, ".");

    const items: any[] = [];
    const seen = new Set<string>();
    for (const entry of payload?.contents || []) {
      const id = String(entry?.illust_id || "");
      const rawUrl = String(entry?.url || "").trim();
      if (!id || !rawUrl || seen.has(id)) continue;
      const tags: string[] = Array.isArray(entry?.tags)
        ? entry.tags.map((t: any) => String(t).trim()).filter(Boolean)
        : [];
      if (tags.some((t) => BLOCKED_TAGS.has(t.toLowerCase()))) continue;
      if (entry?.illust_content_type?.sexual) continue;

      seen.add(id);
      const { imageUrl, thumbUrl } = toProxyUrls(rawUrl);
      items.push({
        id,
        rank: Number(entry?.rank || items.length + 1),
        title: String(entry?.title || "無題").trim(),
        artist: String(entry?.user_name || "Pixiv Artist").trim(),
        artistId: String(entry?.user_id || ""),
        imageUrl,
        thumbUrl,
        artworkUrl: `https://www.pixiv.net/artworks/${id}`,
        tags: tags.slice(0, 5),
        width: Number(entry?.width || 1200),
        height: Number(entry?.height || 900),
        date: String(entry?.date || rankingDate),
      });
      if (items.length >= 10) break;
    }

    if (items.length === 0) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        rankingDate,
        count: items.length,
        items,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=3600, s-maxage=3600",
        },
      }
    );
  } catch {
    return new Response(JSON.stringify({ ok: false }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
};
