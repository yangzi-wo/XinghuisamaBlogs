import json
from pathlib import Path
from typing import Any
from fastapi import APIRouter, Request

router = APIRouter()

CURRENT_DIR = Path(__file__).resolve().parent
MANAGER_ROOT = CURRENT_DIR.parent.parent
SITE_ROOT = MANAGER_ROOT.parent / "YZBlogs"

MANAGER_DATA_FILE = MANAGER_ROOT / "data" / "announcements.json"
SITE_DATA_FILE = SITE_ROOT / "data" / "announcements.json"


def _read_announcements() -> list[dict[str, Any]]:
    for target in (MANAGER_DATA_FILE, SITE_DATA_FILE):
        if target.is_file():
            try:
                data = json.loads(target.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    return data
            except Exception:
                pass
    return []


def _write_announcements(items: list[dict[str, Any]]) -> None:
    payload = json.dumps(items, ensure_ascii=False, indent=2) + "\n"
    MANAGER_DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    MANAGER_DATA_FILE.write_text(payload, encoding="utf-8")
    if SITE_ROOT.is_dir():
        SITE_DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
        SITE_DATA_FILE.write_text(payload, encoding="utf-8")


@router.get("/list")
def list_announcements():
    """读取当前维护公告列表"""
    return {"success": True, "data": _read_announcements()}


@router.post("/save")
async def save_announcements(request: Request):
    """保存维护公告列表并同步写入本地管理器与前端目录"""
    try:
        body = await request.json()
        raw_list = body.get("announcements")
        if not isinstance(raw_list, list):
            return {"success": False, "message": "公告数据格式不正确"}

        cleaned: list[dict[str, Any]] = []
        for idx, item in enumerate(raw_list):
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()
            content = str(item.get("content") or "").strip()
            if not title and not content:
                continue
            cleaned.append({
                "id": str(item.get("id") or f"ann_{idx + 1}"),
                "title": title or "未命名公告",
                "content": content,
                "tag": str(item.get("tag") or "维护").strip() or "维护",
                "pinned": bool(item.get("pinned", False)),
                "createdAt": str(item.get("createdAt") or "").strip(),
            })

        _write_announcements(cleaned)
        return {"success": True, "data": cleaned, "message": "✅ 网站公告已保存！点击右上角同步网站即可发布上线。"}
    except Exception as exc:
        return {"success": False, "message": f"保存公告失败: {exc}"}
