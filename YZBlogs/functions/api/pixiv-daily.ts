import pixivConfig from "../../data/pixivConfig.json";
import dailyPixiv from "../../data/dailyPixiv.json";

const RANKING_URL_P1 = "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=1";
const RANKING_URL_P2 = "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=2";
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

function isBlocked(
  artist: string,
  artistId: string,
  tags: string[],
  blockedArtists: Set<string>,
  blockedTags: string[]
) {
  if (blockedArtists.has(artist.toLowerCase()) || (artistId && blockedArtists.has(artistId.toLowerCase()))) {
    return true;
  }
  for (const t of tags) {
    const tl = t.toLowerCase();
    if (blockedTags.some((bt) => tl.includes(bt))) return true;
  }
  return false;
}

export const onRequestGet = async () => {
  try {
    const limit = Math.max(1, Math.min(30, Number(pixivConfig?.totalLimit || 20)));
    const r18Count = Math.max(0, Math.min(limit, Number(pixivConfig?.r18Count ?? 4)));
    const blockedArtists = new Set(
      (pixivConfig?.blockedArtists || []).map((x: string) => String(x).trim().toLowerCase()).filter(Boolean)
    );
    const blockedTags = (pixivConfig?.blockedTags || [])
      .map((x: string) => String(x).trim().toLowerCase())
      .filter(Boolean);
    const preferredTags = (pixivConfig?.preferredTags || [])
      .map((x: string) => String(x).trim().toLowerCase())
      .filter(Boolean);

    const r18FetchNum = Math.min(20, r18Count + 6);
    const r18Url = `https://api.lolicon.app/setu/v2?r18=1&num=${r18FetchNum}&size=regular&size=small&size=original&proxy=i.pixiv.re`;

    const pixivHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Referer: "https://www.pixiv.net/",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7",
    };

    const [rankRes, rankP2Res, r18Res] = await Promise.allSettled([
      fetch(RANKING_URL_P1, { headers: pixivHeaders }),
      fetch(RANKING_URL_P2, { headers: pixivHeaders }),
      r18Count > 0
        ? fetch(r18Url, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
            },
          })
        : Promise.resolve(null),
    ]);

    if (rankRes.status !== "fulfilled" || !rankRes.value.ok) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const payload: any = await rankRes.value.json();
    const p2Payload: any =
      rankP2Res.status === "fulfilled" && rankP2Res.value.ok ? await rankP2Res.value.json().catch(() => null) : null;
    const allContents = [...(payload?.contents || []), ...(p2Payload?.contents || [])];
    const rawDate = String(payload?.date || "");
    const rankingDate =
      rawDate.length === 8 && /^\d{8}$/.test(rawDate)
        ? `${rawDate.slice(0, 4)}.${rawDate.slice(4, 6)}.${rawDate.slice(6, 8)}`
        : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, ".");

    const seen = new Set<string>(
      [
        ...(Array.isArray((dailyPixiv as any)?.historyIds) ? (dailyPixiv as any).historyIds : []),
        ...(Array.isArray((dailyPixiv as any)?.items) ? (dailyPixiv as any).items.map((x: any) => String(x?.id || "")) : []),
      ].filter(Boolean)
    );
    const r18Items: any[] = [];
    if (r18Count > 0 && r18Res.status === "fulfilled" && r18Res.value && r18Res.value.ok) {
      try {
        const r18Data: any = await r18Res.value.json();
        for (const entry of r18Data?.data || []) {
          const id = String(entry?.pid || "");
          const urls = entry?.urls || {};
          const img = String(urls.regular || urls.original || urls.small || "").trim();
          const thumb = String(urls.small || img).trim();
          if (!id || !img || seen.has(id)) continue;
          const artist = String(entry?.author || "Pixiv Artist").trim();
          const artistId = String(entry?.uid || "").trim();
          const tags: string[] = Array.isArray(entry?.tags)
            ? entry.tags.map((t: any) => String(t).trim()).filter(Boolean)
            : [];
          if (isBlocked(artist, artistId, tags, blockedArtists, blockedTags)) continue;

          seen.add(id);
          if (!tags.includes("R-18")) tags.unshift("R-18");
          r18Items.push({
            id,
            rank: 0,
            title: String(entry?.title || "無題").trim(),
            artist,
            artistId,
            imageUrl: img.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            thumbUrl: thumb.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            artworkUrl: `https://www.pixiv.net/artworks/${id}`,
            tags: tags.slice(0, 5),
            width: Number(entry?.width || 1200),
            height: Number(entry?.height || 900),
            date: rankingDate,
            isSensitive: true,
          });
          if (r18Items.length >= r18Count) break;
        }
      } catch {
        // ignore R18 supplement error
      }
    }

    const dailyTarget = Math.max(0, limit - r18Items.length);
    const preferredPool: any[] = [];
    const normalPool: any[] = [];

    for (const entry of allContents) {
      const id = String(entry?.illust_id || "");
      const rawUrl = String(entry?.url || "").trim();
      if (!id || !rawUrl || seen.has(id)) continue;
      const artist = String(entry?.user_name || "Pixiv Artist").trim();
      const artistId = String(entry?.user_id || "").trim();
      const tags: string[] = Array.isArray(entry?.tags)
        ? entry.tags.map((t: any) => String(t).trim()).filter(Boolean)
        : [];
      if (isBlocked(artist, artistId, tags, blockedArtists, blockedTags)) continue;

      const ct = entry?.illust_content_type || {};
      const isSensitive = Boolean(
        ct?.sexual || ct?.grotesque || tags.some((t) => SENSITIVE_TAGS.has(t.toLowerCase()))
      );

      seen.add(id);
      const { imageUrl, thumbUrl } = toProxyUrls(rawUrl);
      const itemObj = {
        id,
        rank: Number(entry?.rank || preferredPool.length + normalPool.length + 1),
        title: String(entry?.title || "無題").trim(),
        artist,
        artistId,
        imageUrl,
        thumbUrl,
        artworkUrl: `https://www.pixiv.net/artworks/${id}`,
        tags: tags.slice(0, 5),
        width: Number(entry?.width || 1200),
        height: Number(entry?.height || 900),
        date: String(entry?.date || rankingDate),
        isSensitive,
      };
      if (preferredTags.length > 0 && tags.some((t) => preferredTags.some((pt) => t.toLowerCase().includes(pt)))) {
        preferredPool.push(itemObj);
      } else {
        normalPool.push(itemObj);
      }
    }

    const selectedDaily = [...preferredPool, ...normalPool].slice(0, dailyTarget);
    const combined = [...selectedDaily, ...r18Items].slice(0, limit).map((it, idx) => ({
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
          "Cache-Control": "public, max-age=1800, s-maxage=1800",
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
