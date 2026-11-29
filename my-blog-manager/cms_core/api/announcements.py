import json
from pathlib import Path
from fastapi import APIRouter, Request

router = APIRouter()

MANAGER_ROOT = Path(__file__).resolve().parents[2]
SITE_ROOT = MANAGER_ROOT.parent / "YZBlogs"
MANAGER_FILE = MANAGER_ROOT / "data" / "announcements.json"
SITE_FILE = SITE_ROOT / "data" / "announcements.json"

ALLOWED_TAGS = {"维护", "更新", "通知"}


def _read_doc() -> dict:
    if MANAGER_FILE.is_file():
        try:
            data = json.loads(MANAGER_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("announcements"), list):
                return data
        except Exception:
            pass
    return {"version": 1, "announcements": []}


def _normalize_items(items: list) -> list[dict]:
    normalized: list[dict] = []
    for raw in items:
        if not isinstance(raw, dict):
            continue
        item_id = str(raw.get("id") or "").strip()
        title = str(raw.get("title") or "").strip()
        content = str(raw.get("content") or "").strip()
        tag = str(raw.get("tag") or "通知").strip()
        if tag not in ALLOWED_TAGS:
            tag = "通知"
        created_at = str(raw.get("createdAt") or "").strip()
        if not item_id or not title or not content:
            continue
        normalized.append({
            "id": item_id,
            "title": title[:80],
            "content": content[:2000],
            "tag": tag,
            "pinned": bool(raw.get("pinned", False)),
            "createdAt": created_at,
        })
    return normalized


@router.get("")
@router.get("/")
def list_announcements():
    doc = _read_doc()
    return {"success": True, "announcements": doc.get("announcements", [])}


@router.put("")
@router.put("/")
async def save_announcements(request: Request):
    try:
        payload = await request.json()
        raw_list = payload.get("announcements", [])
        if not isinstance(raw_list, list):
            return {"success": False, "message": "公告列表格式不正确"}

        items = _normalize_items(raw_list)
        doc = {"version": 1, "announcements": items}
        serialized = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"

        MANAGER_FILE.parent.mkdir(parents=True, exist_ok=True)
        MANAGER_FILE.write_text(serialized, encoding="utf-8")

        if SITE_ROOT.is_dir():
            SITE_FILE.parent.mkdir(parents=True, exist_ok=True)
            SITE_FILE.write_text(serialized, encoding="utf-8")

        return {
            "success": True,
            "announcements": items,
            "message": f"✨ 已保存 {len(items)} 条维护公告并同步至网站数据目录！",
        }
    except Exception as exc:
        return {"success": False, "message": f"保存公告失败: {exc}"}
