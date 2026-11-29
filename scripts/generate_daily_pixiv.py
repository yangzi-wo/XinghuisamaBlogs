#!/usr/bin/env python3
"""
每日自动从 Pixiv 插画日榜 + R-18 精选抓取 Top 20 美图，
自动标记 R-18 / 敏感内容（isSensitive: true）以便前端显示防剧透模糊提醒，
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
R18_API_URL = "https://api.lolicon.app/setu/v2?r18=1&num=4&size=regular&size=small&size=original&proxy=i.pixiv.re"

SENSITIVE_TAGS = {
    "r-18", "r-18g", "r18", "nsfw", "水着", "下着", "巨乳",
    "魅惑の谷間", "おっぱい", "尻神様", "極上の乳", "裸足裏",
}


def beijing_today_dot() -> str:
    tz = dt.timezone(dt.timedelta(hours=8))
    return dt.datetime.now(tz).strftime("%Y.%m.%d")


def to_proxy_urls(raw_url: str) -> tuple[str, str]:
    """将 i.pximg.net 缩略图 URL 转为 i.pixiv.re 的高清 master 图与缩略图。"""
    proxied = raw_url.replace("https://i.pximg.net/", "https://i.pixiv.re/")
    master = re.sub(r"/c/\d+x\d+(?:_\d+)?/", "/", proxied)
    return master, proxied


def fetch_r18_supplements(seen_ids: set[int], max_count: int = 4) -> list[dict]:
    """从公共 Pixiv 接口获取 R-18 插画补充进每日 20 张轮换列表（全部标记 isSensitive=True）。"""
    items: list[dict] = []
    try:
        req = urllib.request.Request(
            R18_API_URL,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0"},
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        for entry in payload.get("data") or []:
            pid = entry.get("pid")
            urls = entry.get("urls") or {}
            img_url = urls.get("regular") or urls.get("original") or urls.get("small") or ""
            thumb_url = urls.get("small") or img_url
            if not pid or not img_url or int(pid) in seen_ids:
                continue
            seen_ids.add(int(pid))
            tags = [str(t).strip() for t in (entry.get("tags") or []) if str(t).strip()]
            if "R-18" not in tags:
                tags.insert(0, "R-18")
            items.append({
                "id": str(pid),
                "rank": 0,
                "title": str(entry.get("title") or "無題").strip(),
                "artist": str(entry.get("author") or "Pixiv Artist").strip(),
                "artistId": str(entry.get("uid") or ""),
                "imageUrl": img_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
                "thumbUrl": thumb_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
                "artworkUrl": f"https://www.pixiv.net/artworks/{pid}",
                "tags": tags[:5],
                "width": int(entry.get("width") or 1200),
                "height": int(entry.get("height") or 900),
                "date": beijing_today_dot(),
                "isSensitive": True,
            })
            if len(items) >= max_count:
                break
    except Exception as exc:
        print(f"[info] R-18 补充接口跳过 ({exc})，全部从日榜补齐 20 张", file=sys.stderr)
    return items


def fetch_daily_pixiv(limit: int = 20) -> dict:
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

    seen_ids: set[int] = set()
    r18_items = fetch_r18_supplements(seen_ids, max_count=4)
    daily_target = max(1, limit - len(r18_items))

    items: list[dict] = []
    for entry in payload.get("contents") or []:
        if not isinstance(entry, dict):
            continue
        illust_id = entry.get("illust_id")
        raw_url = str(entry.get("url") or "").strip()
        if not illust_id or not raw_url or int(illust_id) in seen_ids:
            continue

        tags = [str(t).strip() for t in (entry.get("tags") or []) if str(t).strip()]
        ct = entry.get("illust_content_type") if isinstance(entry.get("illust_content_type"), dict) else {}
        is_sensitive = bool(
            ct.get("sexual", 0)
            or ct.get("grotesque", False)
            or any(t.lower() in SENSITIVE_TAGS for t in tags)
        )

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
            "isSensitive": is_sensitive,
        })
        if len(items) >= daily_target:
            break

    # 将 R-18 条目合并入总列表并重新编号展示位次
    combined = items + r18_items
    for idx, it in enumerate(combined, start=1):
        if not it.get("rank"):
            it["rank"] = idx

    if not combined:
        raise RuntimeError("未从 Pixiv 日榜获取到有效插画条目")

    return {
        "updatedAt": beijing_today_dot(),
        "rankingDate": ranking_date,
        "count": len(combined),
        "items": combined[:limit],
    }


def main() -> int:
    try:
        doc = fetch_daily_pixiv(limit=20)
    except Exception as exc:
        print(f"[warn] Pixiv 每日榜单抓取失败，保留现有数据: {exc}", file=sys.stderr)
        return 0

    text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    sens_cnt = sum(1 for x in doc["items"] if x.get("isSensitive"))
    for path in (YZ_OUT, MGR_OUT):
        if path.parent.is_dir():
            path.write_text(text, encoding="utf-8")
            print(f"[ok] 已写入 {path} ({doc['count']} 张插画，含 {sens_cnt} 张防剧透/R18 保护，榜单日期 {doc['rankingDate']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
