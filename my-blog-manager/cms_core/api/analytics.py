import json
import os
import urllib.error
import urllib.request
from typing import Any, Optional, Union

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
MANAGER_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, "..", ".."))
TOKEN_FILE = os.path.join(MANAGER_ROOT, "data", "admin_token.json")


class BanPayload(BaseModel):
    userId: int
    banned: bool
    reason: Optional[str] = ""


class NotifyPayload(BaseModel):
    userId: Union[int, str]
    message: str
    linkPath: Optional[str] = "/"


class RenamePayload(BaseModel):
    userId: int
    username: str


def _load_admin_config() -> tuple[str, str]:
    if not os.path.exists(TOKEN_FILE):
        raise HTTPException(
            status_code=500,
            detail="未找到 data/admin_token.json 配置文件，无法连接云端管理接口",
        )
    try:
        with open(TOKEN_FILE, "r", encoding="utf-8") as f:
            cfg = json.load(f)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"读取 admin_token.json 失败: {exc}")

    api_base = str(cfg.get("api_base") or "https://yangzi-babel-tower.pages.dev").rstrip("/")
    admin_token = str(cfg.get("admin_token") or "").strip()
    if not admin_token:
        raise HTTPException(status_code=500, detail="admin_token.json 中缺少 admin_token")
    return api_base, admin_token


def _forward_admin_request(
    method: str,
    path: str,
    payload: Optional[dict[str, Any]] = None,
) -> Any:
    api_base, admin_token = _load_admin_config()
    url = f"{api_base}{path}"
    data_bytes: Optional[bytes] = None
    headers = {
        "Authorization": f"Bearer {admin_token}",
        "User-Agent": "YangziBlogManager/1.0",
        "Accept": "application/json",
    }
    if payload is not None:
        data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {"ok": True}
    except urllib.error.HTTPError as err:
        raw_err = err.read().decode("utf-8", errors="replace")
        detail = raw_err
        try:
            parsed = json.loads(raw_err)
            detail = parsed.get("error") or parsed.get("detail") or raw_err
        except Exception:
            pass
        raise HTTPException(status_code=err.code, detail=f"云端接口返回 {err.code}: {detail}")
    except urllib.error.URLError as err:
        raise HTTPException(status_code=502, detail=f"连接云端管理接口失败: {err.reason}")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"请求云端接口异常: {exc}")


@router.get("/overview")
async def get_analytics_overview():
    """获取网站流量统计与已登录用户列表。"""
    return _forward_admin_request("GET", "/api/admin/overview")


@router.post("/ban")
async def toggle_user_ban(body: BanPayload):
    """封禁或解封指定用户，并立即清理其云端会话。"""
    return _forward_admin_request(
        "POST",
        "/api/admin/ban",
        {
            "userId": body.userId,
            "banned": body.banned,
            "reason": (body.reason or "").strip(),
        },
    )


@router.post("/notify")
async def send_user_notice(body: NotifyPayload):
    """向指定用户或全体用户发送站长系统通知。"""
    msg = body.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="通知内容不能为空")
    return _forward_admin_request(
        "POST",
        "/api/admin/notify",
        {
            "userId": body.userId,
            "message": msg,
            "linkPath": (body.linkPath or "/").strip() or "/",
        },
    )


@router.post("/rename")
async def rename_user(body: RenamePayload):
    """修改指定用户的显示昵称。"""
    next_name = body.username.strip()
    if not next_name:
        raise HTTPException(status_code=400, detail="新昵称不能为空")
    return _forward_admin_request(
        "POST",
        "/api/admin/rename",
        {
            "userId": body.userId,
            "username": next_name,
        },
    )
