#!/usr/bin/env python3
"""
每日自动从 Pixiv 插画日榜 (p=1, p=2) + R-18 精选抓取美图：
1. 读取 data/pixivConfig.json 中的 preferredTime（每日自动轮换时间）、数量、R-18 配比、黑白名单与偏好标签；
2. 维护跨日历史去重池 historyIds（记录过往已展示过的 PID，自动跳过霸榜旧图，确保每天的图片绝不重复）；
3. 自动标记 R-18 / 敏感内容（isSensitive: true）并转换 i.pixiv.re 镜像写入 YZBlogs 与 my-blog-manager。
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
YZ_OUT = ROOT / "YZBlogs" / "data" / "dailyPixiv.json"
MGR_OUT = ROOT / "my-blog-manager" / "data" / "dailyPixiv.json"
YZ_CFG = ROOT / "YZBlogs" / "data" / "pixivConfig.json"
MGR_CFG = ROOT / "my-blog-manager" / "data" / "pixivConfig.json"

RANKING_URLS = [
    "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=1",
    "https://www.pixiv.net/ranking.php?mode=daily&content=illust&format=json&p=2",
]

SENSITIVE_TAGS = {
    "r-18", "r-18g", "r18", "nsfw", "水着", "下着", "巨乳",
    "魅惑の谷間", "おっぱい", "尻神様", "極上の乳", "裸足裏",
}

MAX_HISTORY_IDS = 500


def beijing_now() -> dt.datetime:
    tz = dt.timezone(dt.timedelta(hours=8))
    return dt.datetime.now(tz)


def beijing_today_dot() -> str:
    return beijing_now().strftime("%Y.%m.%d")


def load_pixiv_config() -> dict:
    for p in (MGR_CFG, YZ_CFG):
        if p.is_file():
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
    return {
        "enabled": True,
        "totalLimit": 20,
        "r18Count": 4,
        "preferredTime": "00:00",
        "intervalSeconds": 6,
        "blockedArtists": [],
        "blockedTags": ["R-18G", "グロ"],
        "preferredTags": [],
    }


def load_existing_doc() -> dict:
    for p in (MGR_OUT, YZ_OUT):
        if p.is_file():
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
    return {}


def load_past_history_ids(today_dot: str) -> list[str]:
    """
    读取过往日期已展示过的作品 PID 列表（跨日去重池）。
    若已有文档是昨天或更早的，把当时的 items 也并入历史去重池；
    若已有文档就是今天（例如今天手动点“重新抓取”），则保留昨天之前积累的 historyIds。
    """
    doc = load_existing_doc()
    raw_history = [str(x).strip() for x in (doc.get("historyIds") or []) if str(x).strip()]
    prev_updated = str(doc.get("updatedAt") or "").strip()
    prev_items = [str(it.get("id") or "").strip() for it in (doc.get("items") or []) if isinstance(it, dict) and it.get("id")]

    combined: list[str] = []
    seen: set[str] = set()

    if prev_updated and prev_updated != today_dot:
        for pid in prev_items + raw_history:
            if pid and pid not in seen:
                seen.add(pid)
                combined.append(pid)
    else:
        today_set = set(prev_items)
        for pid in raw_history:
            if pid and pid not in seen and pid not in today_set:
                seen.add(pid)
                combined.append(pid)

    return combined[:MAX_HISTORY_IDS]


def to_proxy_urls(raw_url: str) -> tuple[str, str]:
    """将 i.pximg.net 缩略图 URL 转为 i.pixiv.re 的高清 master 图与缩略图。"""
    proxied = raw_url.replace("https://i.pximg.net/", "https://i.pixiv.re/")
    master = re.sub(r"/c/\d+x\d+(?:_\d+)?/", "/", proxied)
    return master, proxied


def is_blocked_item(artist: str, artist_id: str, tags: list[str], blocked_artists: set[str], blocked_tags: set[str]) -> bool:
    if artist.lower() in blocked_artists or (artist_id and artist_id.lower() in blocked_artists):
        return True
    for t in tags:
        tl = t.lower()
        if any(bt in tl for bt in blocked_tags):
            return True
    return False


def is_image_alive(url: str) -> bool:
    """快速检测 i.pixiv.re 图片是否仍然有效（过滤已被画师从 Pixiv 删除的 404 旧图）。"""
    try:
        req = urllib.request.Request(
            url,
            method="HEAD",
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            return 200 <= resp.status < 400
    except Exception:
        return False


def fetch_r18_supplements(
    seen_ids: set[int],
    max_count: int,
    blocked_artists: set[str],
    blocked_tags: set[str],
    preferred_tags: list[str],
) -> list[dict]:
    """从公共 Pixiv 接口获取 R-18 插画补充进每日轮换列表（并发校验非 404，且排除历史已展示 PID）。"""
    if max_count <= 0:
        return []
    items: list[dict] = []
    try:
        fetch_num = min(20, max_count + 8)
        url = f"https://api.lolicon.app/setu/v2?r18=1&num={fetch_num}&size=regular&size=small&size=original&proxy=i.pixiv.re"
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))

        candidates: list[dict] = []
        for entry in payload.get("data") or []:
            pid = entry.get("pid")
            urls = entry.get("urls") or {}
            img_url = (urls.get("regular") or urls.get("original") or urls.get("small") or "").replace(
                "https://i.pximg.net/", "https://i.pixiv.re/"
            )
            thumb_url = (urls.get("small") or img_url).replace(
                "https://i.pximg.net/", "https://i.pixiv.re/"
            )
            if not pid or not img_url or int(pid) in seen_ids:
                continue
            artist = str(entry.get("author") or "Pixiv Artist").strip()
            artist_id = str(entry.get("uid") or "").strip()
            tags = [str(t).strip() for t in (entry.get("tags") or []) if str(t).strip()]
            if is_blocked_item(artist, artist_id, tags, blocked_artists, blocked_tags):
                continue
            seen_ids.add(int(pid))
            candidates.append({
                "pid": pid,
                "entry": entry,
                "artist": artist,
                "artist_id": artist_id,
                "tags": tags,
                "img_url": img_url,
                "thumb_url": thumb_url,
            })

        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
            alive_flags = list(pool.map(lambda c: is_image_alive(c["img_url"]), candidates))

        for cand, alive in zip(candidates, alive_flags):
            if not alive:
                print(f"[skip] R-18 作品 PID {cand['pid']} 已失效 (404)，自动跳过", file=sys.stderr)
                continue
            tags = cand["tags"]
            if "R-18" not in tags:
                tags.insert(0, "R-18")
            entry = cand["entry"]
            items.append({
                "id": str(cand["pid"]),
                "rank": 0,
                "title": str(entry.get("title") or "無題").strip(),
                "artist": cand["artist"],
                "artistId": cand["artist_id"],
                "imageUrl": cand["img_url"],
                "thumbUrl": cand["thumb_url"],
                "artworkUrl": f"https://www.pixiv.net/artworks/{cand['pid']}",
                "tags": tags[:5],
                "width": int(entry.get("width") or 1200),
                "height": int(entry.get("height") or 900),
                "date": beijing_today_dot(),
                "isSensitive": True,
            })
            if len(items) >= max_count:
                break
    except Exception as exc:
        print(f"[info] R-18 补充接口跳过 ({exc})，全部从日榜补齐", file=sys.stderr)
    return items


def fetch_daily_pixiv(cfg: dict | None = None, keep_ids: set[str] | None = None) -> dict:
    config = cfg or load_pixiv_config()
    today_dot = beijing_today_dot()
    limit = max(1, min(30, int(config.get("totalLimit") or 20)))
    r18_count = max(0, min(limit, int(config.get("r18Count") if config.get("r18Count") is not None else 4)))
    blocked_artists = {str(x).strip().lower() for x in (config.get("blockedArtists") or []) if str(x).strip()}
    blocked_tags = {str(x).strip().lower() for x in (config.get("blockedTags") or []) if str(x).strip()}
    preferred_tags = [str(x).strip().lower() for x in (config.get("preferredTags") or []) if str(x).strip()]

    existing_doc = load_existing_doc()
    existing_items = [it for it in (existing_doc.get("items") or []) if isinstance(it, dict) and it.get("id")]

    kept_items: list[dict] = []
    kept_seen: set[str] = set()
    discarded_ids: list[str] = []
    if keep_ids is not None:
        for it in existing_items:
            pid_str = str(it.get("id")).strip()
            if pid_str in keep_ids:
                if pid_str not in kept_seen:
                    kept_seen.add(pid_str)
                    kept_items.append(dict(it))
            elif pid_str:
                discarded_ids.append(pid_str)

    past_history_ids = load_past_history_ids(today_dot)
    for dpid in discarded_ids:
        if dpid not in past_history_ids:
            past_history_ids.insert(0, dpid)

    seen_ids: set[int] = {int(x) for x in past_history_ids if x.isdigit()}
    for it in kept_items:
        pid_str = str(it.get("id") or "")
        if pid_str.isdigit():
            seen_ids.add(int(pid_str))

    all_contents: list[dict] = []
    ranking_date = today_dot
    for page_idx, rank_url in enumerate(RANKING_URLS):
        try:
            req = urllib.request.Request(
                rank_url,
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
            with urllib.request.urlopen(req, timeout=18) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            if page_idx == 0:
                raw_date = str(payload.get("date") or "")
                if len(raw_date) == 8 and raw_date.isdigit():
                    ranking_date = f"{raw_date[:4]}.{raw_date[4:6]}.{raw_date[6:8]}"
            all_contents.extend(payload.get("contents") or [])
        except Exception as exc:
            if page_idx == 0:
                raise
            print(f"[info] 日榜第 {page_idx + 1} 页跳过: {exc}", file=sys.stderr)

    needed_total = max(0, limit - len(kept_items))
    kept_r18_cnt = sum(1 for it in kept_items if it.get("isSensitive"))
    needed_r18 = min(needed_total, max(0, r18_count - kept_r18_cnt))

    r18_items = fetch_r18_supplements(seen_ids, needed_r18, blocked_artists, blocked_tags, preferred_tags) if needed_r18 > 0 else []
    daily_target = max(0, needed_total - len(r18_items))

    preferred_pool: list[dict] = []
    normal_pool: list[dict] = []

    for entry in all_contents:
        if not isinstance(entry, dict):
            continue
        illust_id = entry.get("illust_id")
        raw_url = str(entry.get("url") or "").strip()
        if not illust_id or not raw_url or int(illust_id) in seen_ids:
            continue

        artist = str(entry.get("user_name") or "Pixiv Artist").strip()
        artist_id = str(entry.get("user_id") or "").strip()
        tags = [str(t).strip() for t in (entry.get("tags") or []) if str(t).strip()]
        if is_blocked_item(artist, artist_id, tags, blocked_artists, blocked_tags):
            continue

        ct = entry.get("illust_content_type") if isinstance(entry.get("illust_content_type"), dict) else {}
        is_sensitive = bool(
            ct.get("sexual", 0)
            or ct.get("grotesque", False)
            or any(t.lower() in SENSITIVE_TAGS for t in tags)
        )
        if r18_count == 0 and any(t.lower() in {"r-18", "r18", "r-18g"} for t in tags):
            continue

        seen_ids.add(int(illust_id))
        image_url, thumb_url = to_proxy_urls(raw_url)
        item_obj = {
            "id": str(illust_id),
            "rank": int(entry.get("rank") or len(preferred_pool) + len(normal_pool) + 1),
            "title": str(entry.get("title") or "無題").strip(),
            "artist": artist,
            "artistId": artist_id,
            "imageUrl": image_url,
            "thumbUrl": thumb_url,
            "artworkUrl": f"https://www.pixiv.net/artworks/{illust_id}",
            "tags": tags[:5],
            "width": int(entry.get("width") or 1200),
            "height": int(entry.get("height") or 900),
            "date": str(entry.get("date") or ranking_date),
            "isSensitive": is_sensitive,
        }
        if preferred_tags and any(any(pt in t.lower() for pt in preferred_tags) for t in tags):
            preferred_pool.append(item_obj)
        else:
            normal_pool.append(item_obj)

    selected_daily = (preferred_pool + normal_pool)[:daily_target]
    raw_combined = kept_items + selected_daily + r18_items
    combined: list[dict] = []
    seen_combined: set[str] = set()
    for it in raw_combined:
        pid_str = str(it.get("id") or "").strip()
        if not pid_str or pid_str in seen_combined:
            continue
        seen_combined.add(pid_str)
        combined.append(it)
        if len(combined) >= limit:
            break
    for idx, it in enumerate(combined, start=1):
        it["rank"] = idx

    if not combined:
        raise RuntimeError("未从 Pixiv 日榜获取到符合过滤与去重规则的插画条目")

    today_ids = [str(it["id"]) for it in combined]
    updated_history: list[str] = []
    seen_hist: set[str] = set()
    for pid in today_ids + past_history_ids:
        if pid and pid not in seen_hist:
            seen_hist.add(pid)
            updated_history.append(pid)

    return {
        "updatedAt": today_dot,
        "rankingDate": ranking_date,
        "count": len(combined),
        **({"curated": True} if kept_items else {}),
        "historyIds": updated_history[:MAX_HISTORY_IDS],
        "items": combined,
    }


def should_run_on_schedule(config: dict, now: dt.datetime) -> tuple[bool, str]:
    event_name = os.environ.get("GITHUB_EVENT_NAME", "")
    force = "--force" in sys.argv[1:] or event_name not in ("schedule", "push")
    if force:
        return True, "手动或强制模式，立即执行 Pixiv 每日美图抓取"
    if not config.get("enabled", True):
        return False, "每日美图轮换已关闭，跳过本次调度"
    preferred = str(config.get("preferredTime") or "00:00").strip()
    try:
        parts = preferred.split(":", 1)
        pref_hour = int(parts[0])
        pref_min = int(parts[1]) if len(parts) > 1 else 0
    except ValueError:
        pref_hour, pref_min = 0, 0

    today_dot = now.strftime("%Y.%m.%d")
    existing = load_existing_doc()
    if existing.get("updatedAt") == today_dot and existing.get("items"):
        return False, f"今日 ({today_dot}) Pixiv 美图已更新，跳过重复定时调度"
    if (now.hour, now.minute) < (pref_hour, pref_min):
        return False, f"当前北京时间 {now.strftime('%H:%M')} 未到设定轮换时间 {preferred}，跳过"
    return True, f"已到设定轮换时间 {preferred}，开始抓取今日不重复 Pixiv 美图"


def parse_keep_ids() -> set[str] | None:
    for arg in sys.argv[1:]:
        if arg.startswith("--keep-ids="):
            raw = arg.split("=", 1)[1].strip()
            return {x.strip() for x in raw.split(",") if x.strip()}
    return None


def main() -> int:
    config = load_pixiv_config()
    now = beijing_now()
    can_run, reason = should_run_on_schedule(config, now)
    print(reason)
    if not can_run:
        return 0

    keep_ids = parse_keep_ids()
    try:
        doc = fetch_daily_pixiv(config, keep_ids=keep_ids)
    except Exception as exc:
        print(f"[warn] Pixiv 每日榜单抓取失败，保留现有数据: {exc}", file=sys.stderr)
        return 0

    text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    sens_cnt = sum(1 for x in doc["items"] if x.get("isSensitive"))
    for path in (YZ_OUT, MGR_OUT):
        if path.parent.is_dir():
            path.write_text(text, encoding="utf-8")
            print(
                f"[ok] 已写入 {path} ({doc['count']} 张插画，含 {sens_cnt} 张防剧透保护，"
                f"历史去重池 {len(doc.get('historyIds', []))} 张，榜单日期 {doc['rankingDate']})"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
