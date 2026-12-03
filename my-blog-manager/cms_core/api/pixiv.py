import asyncio
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any
from fastapi import APIRouter, Request

router = APIRouter()

CURRENT_DIR = Path(__file__).resolve().parent
MANAGER_ROOT = CURRENT_DIR.parent.parent
REPO_ROOT = MANAGER_ROOT.parent
SITE_ROOT = REPO_ROOT / "YZBlogs"

MGR_CFG_FILE = MANAGER_ROOT / "data" / "pixivConfig.json"
SITE_CFG_FILE = SITE_ROOT / "data" / "pixivConfig.json"

MGR_DATA_FILE = MANAGER_ROOT / "data" / "dailyPixiv.json"
SITE_DATA_FILE = SITE_ROOT / "data" / "dailyPixiv.json"

SENSITIVE_TAGS = {
    "r-18", "r-18g", "r18", "nsfw", "水着", "下着", "巨乳",
    "魅惑の谷間", "おっぱい", "尻神様", "極上の乳", "裸足裏",
}


def _read_json(mgr_path: Path, site_path: Path, default: Any) -> Any:
    for p in (mgr_path, site_path):
        if p.is_file():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                pass
    return default


def _write_json(mgr_path: Path, site_path: Path, data: Any) -> None:
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    mgr_path.parent.mkdir(parents=True, exist_ok=True)
    mgr_path.write_text(text, encoding="utf-8")
    if SITE_ROOT.is_dir():
        site_path.parent.mkdir(parents=True, exist_ok=True)
        site_path.write_text(text, encoding="utf-8")


@router.get("/state")
def get_pixiv_state():
    """读取当前 Pixiv 过滤配置与当期轮换插画列表"""
    cfg = _read_json(
        MGR_CFG_FILE,
        SITE_CFG_FILE,
        {
            "enabled": True,
            "totalLimit": 20,
            "r18Count": 4,
            "preferredTime": "00:00",
            "intervalSeconds": 6,
            "blockedArtists": [],
            "blockedTags": ["R-18G", "グロ"],
            "preferredTags": ["東方Project", "VOCALOID", "初音ミク", "白髪"],
        },
    )
    gallery = _read_json(
        MGR_DATA_FILE,
        SITE_DATA_FILE,
        {"updatedAt": "", "rankingDate": "", "count": 0, "historyIds": [], "items": []},
    )
    return {"success": True, "config": cfg, "gallery": gallery}


@router.post("/save")
async def save_pixiv_state(request: Request):
    """保存 Pixiv 过滤规则与当期手动整理后的插画列表"""
    try:
        body = await request.json()
        cfg = body.get("config")
        gallery = body.get("gallery")

        if isinstance(cfg, dict):
            raw_time = str(cfg.get("preferredTime") or "00:00").strip()
            if not re.match(r"^\d{2}:\d{2}$", raw_time):
                raw_time = "00:00"
            cleaned_cfg = {
                "enabled": bool(cfg.get("enabled", True)),
                "totalLimit": max(1, min(30, int(cfg.get("totalLimit") or 20))),
                "r18Count": max(0, min(30, int(cfg.get("r18Count") if cfg.get("r18Count") is not None else 4))),
                "preferredTime": raw_time,
                "intervalSeconds": max(3, min(30, int(cfg.get("intervalSeconds") or 6))),
                "blockedArtists": [str(x).strip() for x in (cfg.get("blockedArtists") or []) if str(x).strip()],
                "blockedTags": [str(x).strip() for x in (cfg.get("blockedTags") or []) if str(x).strip()],
                "preferredTags": [str(x).strip() for x in (cfg.get("preferredTags") or []) if str(x).strip()],
            }
            _write_json(MGR_CFG_FILE, SITE_CFG_FILE, cleaned_cfg)

        if isinstance(gallery, dict) and isinstance(gallery.get("items"), list):
            seen_pids: set[str] = set()
            items: list[dict[str, Any]] = []
            for it in gallery["items"]:
                if not isinstance(it, dict):
                    continue
                pid_str = str(it.get("id") or "").strip()
                if not pid_str or pid_str in seen_pids:
                    continue
                seen_pids.add(pid_str)
                it["rank"] = len(items) + 1
                items.append(it)
            gallery["items"] = items
            gallery["count"] = len(items)
            gallery["curated"] = True
            if "historyIds" not in gallery:
                existing = _read_json(MGR_DATA_FILE, SITE_DATA_FILE, {})
                gallery["historyIds"] = existing.get("historyIds") or []
            _write_json(MGR_DATA_FILE, SITE_DATA_FILE, gallery)

        return {
            "success": True,
            "message": "✅ 每日美图配置与列表已保存！点击右上角「同步网站」即可发布上线。",
        }
    except Exception as exc:
        return {"success": False, "message": f"保存失败: {exc}"}


@router.post("/fetch-pid")
async def fetch_by_pid(request: Request):
    """根据用户输入的 Pixiv 作品 ID (PID) 或链接解析作品信息并返回免防盗链条目（兼容普通作品与 R-18 作品）"""
    try:
        body = await request.json()
        raw = str(body.get("pid") or "").strip()
        m = re.search(r"(\d{5,12})", raw)
        if not m:
            return {"success": False, "message": "请输入有效的 Pixiv 作品数字 ID 或作品链接"}
        pid = m.group(1)

        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Referer": "https://www.pixiv.net/",
            "Accept": "application/json",
        }

        # 优先使用移动端 touch/ajax/illust/details 接口：无需登录 Cookie 即可完整返回普通及 R-18 作品的图片 URL
        touch_req = urllib.request.Request(
            f"https://www.pixiv.net/touch/ajax/illust/details?illust_id={pid}",
            headers=headers,
        )
        with urllib.request.urlopen(touch_req, timeout=15) as resp:
            touch_payload = json.loads(resp.read().decode("utf-8"))

        details = (touch_payload.get("body") or {}).get("illust_details") or {}
        reg_url = str(details.get("url") or details.get("url_big") or "").strip()
        small_url = str(details.get("url_s") or reg_url).strip()

        if reg_url:
            author_info = details.get("author_details") if isinstance(details.get("author_details"), dict) else {}
            raw_tags = details.get("tags") or []
            tags = [
                str(t.get("tag") if isinstance(t, dict) else t).strip()
                for t in raw_tags
                if str(t.get("tag") if isinstance(t, dict) else t).strip()
            ]
            x_restrict = int(details.get("x_restrict") or 0)
            is_sensitive = bool(
                x_restrict > 0 or any(t.lower() in SENSITIVE_TAGS for t in tags)
            )
            if x_restrict > 0 and "R-18" not in tags:
                tags.insert(0, "R-18")

            ts = details.get("upload_timestamp")
            date_str = (
                time.strftime("%Y.%m.%d", time.localtime(int(ts)))
                if str(ts or "").isdigit()
                else time.strftime("%Y.%m.%d")
            )

            item = {
                "id": str(pid),
                "rank": 1,
                "title": str(details.get("title") or "無題").strip(),
                "artist": str(author_info.get("user_name") or details.get("user_name") or "Pixiv Artist").strip(),
                "artistId": str(author_info.get("user_id") or details.get("user_id") or "").strip(),
                "imageUrl": reg_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
                "thumbUrl": small_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
                "artworkUrl": f"https://www.pixiv.net/artworks/{pid}",
                "tags": tags[:5],
                "width": int(details.get("width") or 1200),
                "height": int(details.get("height") or 900),
                "date": date_str,
                "isSensitive": is_sensitive,
            }
            return {"success": True, "item": item, "message": f"✅ 已成功解析《{item['title']}》"}

        # 兜底：桌面端 ajax/illust/{pid} 接口
        req = urllib.request.Request(
            f"https://www.pixiv.net/ajax/illust/{pid}",
            headers=headers,
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))

        info = payload.get("body") or {}
        urls = info.get("urls") or {}
        reg_url = str(urls.get("regular") or urls.get("original") or "").strip()
        small_url = str(urls.get("small") or urls.get("thumb") or reg_url).strip()
        if not reg_url:
            return {"success": False, "message": f"未能获取到 PID {pid} 的图片地址（该作品可能已被删除或设为私密）"}

        raw_tags = (info.get("tags") or {}).get("tags") or []
        tags = [str(t.get("tag") or "").strip() for t in raw_tags if isinstance(t, dict) and t.get("tag")]
        x_restrict = int(info.get("xRestrict") or 0)
        is_sensitive = bool(
            x_restrict > 0 or any(t.lower() in SENSITIVE_TAGS for t in tags)
        )
        if x_restrict > 0 and "R-18" not in tags:
            tags.insert(0, "R-18")

        item = {
            "id": str(pid),
            "rank": 1,
            "title": str(info.get("illustTitle") or "無題").strip(),
            "artist": str(info.get("userName") or "Pixiv Artist").strip(),
            "artistId": str(info.get("userId") or "").strip(),
            "imageUrl": reg_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            "thumbUrl": small_url.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
            "artworkUrl": f"https://www.pixiv.net/artworks/{pid}",
            "tags": tags[:5],
            "width": int(info.get("width") or 1200),
            "height": int(info.get("height") or 900),
            "date": str(info.get("createDate") or "")[:10].replace("-", "."),
            "isSensitive": is_sensitive,
        }
        return {"success": True, "item": item, "message": f"✅ 已成功解析《{item['title']}》"}
    except Exception as exc:
        return {"success": False, "message": f"解析 PID 失败: {exc}"}


@router.post("/sync-remote")
def sync_remote_pixiv():
    """从 GitHub origin/main 拉取云端定时任务自动更新的最新 dailyPixiv.json 到本地管理器"""
    try:
        git_env = {**__import__("os").environ, "GIT_TERMINAL_PROMPT": "0"}
        subprocess.run(
            ["git", "fetch", "origin", "main"],
            cwd=str(REPO_ROOT),
            env=git_env,
            capture_output=True,
            text=True,
            timeout=30,
            check=True,
        )
        pulled_gallery = None
        for remote_path in ("my-blog-manager/data/dailyPixiv.json", "YZBlogs/data/dailyPixiv.json"):
            res = subprocess.run(
                ["git", "show", f"origin/main:{remote_path}"],
                cwd=str(REPO_ROOT),
                env=git_env,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=15,
            )
            if res.returncode == 0 and res.stdout.strip():
                data = json.loads(res.stdout)
                if isinstance(data, dict) and isinstance(data.get("items"), list) and data["items"]:
                    pulled_gallery = data
                    break
        if not pulled_gallery:
            return {"success": False, "message": "云端仓库中未找到有效的 dailyPixiv.json 数据"}
        _write_json(MGR_DATA_FILE, SITE_DATA_FILE, pulled_gallery)
        return {
            "success": True,
            "gallery": pulled_gallery,
            "message": f"☁️ 已从云端同步最新一期美图（更新日期 {pulled_gallery.get('updatedAt', '')} · 共 {pulled_gallery.get('count', len(pulled_gallery['items']))} 张）！",
        }
    except Exception as exc:
        return {"success": False, "message": f"拉取云端最新美图失败: {exc}"}


@router.post("/refresh")
async def refresh_daily_pixiv(request: Request):
    """按当前保存的规则立即重新运行 scripts/generate_daily_pixiv.py 刷新当期列表（支持保留指定 keepIds）"""
    script = REPO_ROOT / "scripts" / "generate_daily_pixiv.py"
    if not script.is_file():
        return {"success": False, "message": "未找到 scripts/generate_daily_pixiv.py"}
    try:
        keep_ids: list[str] | None = None
        try:
            body = await request.json()
            if isinstance(body, dict) and isinstance(body.get("keepIds"), list):
                keep_ids = [str(x).strip() for x in body["keepIds"] if str(x).strip()]
        except Exception:
            pass

        cmd = [sys.executable, str(script), "--force"]
        if keep_ids is not None:
            cmd.append(f"--keep-ids={','.join(keep_ids)}")

        res = await asyncio.to_thread(
            subprocess.run,
            cmd,
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
        )
        if res.returncode != 0:
            return {"success": False, "message": f"抓取脚本返回错误: {(res.stderr or res.stdout)[:120]}"}
        gallery = _read_json(
            MGR_DATA_FILE,
            SITE_DATA_FILE,
            {"updatedAt": "", "rankingDate": "", "count": 0, "historyIds": [], "items": []},
        )
        kept_cnt = len(keep_ids) if keep_ids else 0
        total_cnt = gallery.get("count", 0)
        msg = (
            f"🎉 已保留你勾选的 {kept_cnt} 张插画，并重新抓取补齐其余 {max(0, total_cnt - kept_cnt)} 张新美图！"
            if kept_cnt > 0
            else f"🎉 已按最新规则重新抓取 {total_cnt} 张今日美图（旧图已自动进池去重）！"
        )
        return {
            "success": True,
            "gallery": gallery,
            "message": msg,
        }
    except Exception as exc:
        return {"success": False, "message": f"重新抓取失败: {exc}"}
