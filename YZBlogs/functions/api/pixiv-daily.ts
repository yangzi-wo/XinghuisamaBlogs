const RANKING_URL = "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=1";
const R18_API_URL =
  "https://api.lolicon.app/setu/v2?r18=1&num=4&size=regular&size=small&size=original&proxy=i.pixiv.re";
const SENSITIVE_TAGS = new Set([
  "r-18",
  "r-18g",
  "r18",
  "nsfw",
  "水着",
  "下着",
  "巨乳",
  "魅惑の谷間",
  "おっぱい",
  "尻神様",
  "極上の乳",
  "裸足裏",
]);

function toProxyUrls(rawUrl: string) {
  const proxied = rawUrl.replace("https://i.pximg.net/", "https://i.pixiv.re/");
  const master = proxied.replace(/\/c\/\d+x\d+(?:_\d+)?\//, "/");
  return { imageUrl: master, thumbUrl: proxied };
}

export const onRequestGet = async () => {
  try {
    const [rankRes, r18Res] = await Promise.allSettled([
      fetch(RANKING_URL, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Referer: "https://www.pixiv.net/",
          Accept: "application/json, text/plain, */*",
          "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7",
        },
      }),
      fetch(R18_API_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
        },
      }),
    ]);

    if (rankRes.status !== "fulfilled" || !rankRes.value.ok) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const payload: any = await rankRes.value.json();
    const rawDate = String(payload?.date || "");
    const rankingDate =
      rawDate.length === 8 && /^\d{8}$/.test(rawDate)
        ? `${rawDate.slice(0, 4)}.${rawDate.slice(4, 6)}.${rawDate.slice(6, 8)}`
        : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, ".");

    const seen = new Set<string>();
    const r18Items: any[] = [];
    if (r18Res.status === "fulfilled" && r18Res.value.ok) {
      try {
        const r18Data: any = await r18Res.value.json();
        for (const entry of r18Data?.data || []) {
          const id = String(entry?.pid || "");
          const urls = entry?.urls || {};
          const img = String(urls.regular || urls.original || urls.small || "").trim();
          const thumb = String(urls.small || img).trim();
          if (!id || !img || seen.has(id)) continue;
          seen.add(id);
          const tags: string[] = Array.isArray(entry?.tags)
            ? entry.tags.map((t: any) => String(t).trim()).filter(Boolean)
            : [];
          if (!tags.includes("R-18")) tags.unshift("R-18");
          r18Items.push({
            id,
            rank: 0,
            title: String(entry?.title || "無題").trim(),
            artist: String(entry?.author || "Pixiv Artist").trim(),
            artistId: String(entry?.uid || ""),
            imageUrl: img.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            thumbUrl: thumb.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            artworkUrl: `https://www.pixiv.net/artworks/${id}`,
            tags: tags.slice(0, 5),
            width: Number(entry?.width || 1200),
            height: Number(entry?.height || 900),
            date: rankingDate,
            isSensitive: true,
          });
          if (r18Items.length >= 4) break;
        }
      } catch {
        // ignore R18 supplement error
      }
    }

    const limit = 20;
    const dailyTarget = Math.max(1, limit - r18Items.length);
    const items: any[] = [];

    for (const entry of payload?.contents || []) {
      const id = String(entry?.illust_id || "");
      const rawUrl = String(entry?.url || "").trim();
      if (!id || !rawUrl || seen.has(id)) continue;
      const tags: string[] = Array.isArray(entry?.tags)
        ? entry.tags.map((t: any) => String(t).trim()).filter(Boolean)
        : [];
      const ct = entry?.illust_content_type || {};
      const isSensitive = Boolean(
        ct?.sexual || ct?.grotesque || tags.some((t) => SENSITIVE_TAGS.has(t.toLowerCase()))
      );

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
        isSensitive,
      });
      if (items.length >= dailyTarget) break;
    }

    const combined = [...items, ...r18Items].slice(0, limit).map((it, idx) => ({
      ...it,
      rank: it.rank || idx + 1,
    }));

    if (combined.length === 0) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        rankingDate,
        count: combined.length,
        items: combined,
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
