#!/usr/bin/env python3
"""
每日自动从 Pixiv 插画日榜抓取 Top 10 全年龄精选美图，
并将防盗链图床域名转换为 i.pixiv.re 镜像写入 YZBlogs 与 my-blog-manager。
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
YZ_OUT = ROOT / "YZBlogs" / "data" / "dailyPixiv.json"
MGR_OUT = ROOT / "my-blog-manager" / "data" / "dailyPixiv.json"

RANKING_URL = "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=1"
BLOCKED_TAGS = {"r-18", "r-18g", "r18", "nsfw"}


def beijing_today_dot() -> str:
    tz = dt.timezone(dt.timedelta(hours=8))
    return dt.datetime.now(tz).strftime("%Y.%m.%d")


def to_proxy_urls(raw_url: str) -> tuple[str, str]:
    """将 i.pximg.net 缩略图 URL 转为 i.pixiv.re 的高清 master 图与缩略图。"""
    proxied = raw_url.replace("https://i.pximg.net/", "https://i.pixiv.re/")
    master = re.sub(r"/c/\d+x\d+(?:_\d+)?/", "/", proxied)
    return master, proxied


def fetch_daily_pixiv(limit: int = 10) -> dict:
    req = urllib.request.Request(
        RANKING_URL,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Referer": "https://www.pixiv.net/",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    raw_date = str(payload.get("date") or "")
    ranking_date = (
        f"{raw_date[:4]}.{raw_date[4:6]}.{raw_date[6:8]}"
        if len(raw_date) == 8 and raw_date.isdigit()
        else beijing_today_dot()
    )

    items: list[dict] = []
    seen_ids: set[int] = set()

    for entry in payload.get("contents") or []:
        if not isinstance(entry, dict):
            continue
        illust_id = entry.get("illust_id")
        raw_url = str(entry.get("url") or "").strip()
        if not illust_id or not raw_url or int(illust_id) in seen_ids:
            continue

        tags = [str(t).strip() for t in (entry.get("tags") or []) if str(t).strip()]
        if any(t.lower() in BLOCKED_TAGS for t in tags):
            continue
        if entry.get("illust_content_type", {}).get("sexual", 0):
            continue

        seen_ids.add(int(illust_id))
        image_url, thumb_url = to_proxy_urls(raw_url)
        items.append({
            "id": str(illust_id),
            "rank": int(entry.get("rank") or len(items) + 1),
            "title": str(entry.get("title") or "無題").strip(),
            "artist": str(entry.get("user_name") or "Pixiv Artist").strip(),
            "artistId": str(entry.get("user_id") or ""),
            "imageUrl": image_url,
            "thumbUrl": thumb_url,
            "artworkUrl": f"https://www.pixiv.net/artworks/{illust_id}",
            "tags": tags[:5],
            "width": int(entry.get("width") or 1200),
            "height": int(entry.get("height") or 900),
            "date": str(entry.get("date") or ranking_date),
        })
        if len(items) >= limit:
            break

    if not items:
        raise RuntimeError("未从 Pixiv 日榜获取到有效插画条目")

    return {
        "updatedAt": beijing_today_dot(),
        "rankingDate": ranking_date,
        "count": len(items),
        "items": items,
    }


def main() -> int:
    try:
        doc = fetch_daily_pixiv(limit=10)
    except Exception as exc:
        print(f"[warn] Pixiv 每日榜单抓取失败，保留现有数据: {exc}", file=sys.stderr)
        return 0

    text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    for path in (YZ_OUT, MGR_OUT):
        if path.parent.is_dir():
            path.write_text(text, encoding="utf-8")
            print(f"[ok] 已写入 {path} ({doc['count']} 张插画，榜单日期 {doc['rankingDate']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
