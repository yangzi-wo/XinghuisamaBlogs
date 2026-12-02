from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# 引入所有 API 路由
from cms_core.api import music, config, picbed, drafts, moments
from cms_core.api import gallery, friends, projects
from cms_core.api import sync, deploy, announcements, pixiv, analytics

app = FastAPI(title="样子の巴别塔 CMS Backend", version="1.0.0")

# 🌟 核心修复：添加跨域中间件，彻底解决 Failed to fetch 报错
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 允许所有来源请求
    allow_credentials=True,
    allow_methods=["*"],  # 允许所有请求方法 (GET, POST 等)
    allow_headers=["*"],  # 允许所有请求头
)

@app.get("/api/status")
def get_status():
    return {"status": "online", "message": "中枢神经已连接"}


@app.post("/api/window/{action}")
def control_window(action: str):
    """通过 HTTP 直连秒控 PyWebView 桌面窗口（绕过缓慢的 JS Bridge 与最大化全屏阻塞）"""
    try:
        import os
        import threading
        import webview

        if not webview.windows:
            return {"success": False, "message": "未找到活动窗口"}
        win = webview.windows[0]
        if action == "minimize":
            threading.Thread(target=win.minimize, daemon=True).start()
        elif action == "maximize":
            is_max = getattr(win, "_is_maximized", False)
            if is_max:
                win._is_maximized = False
                threading.Thread(target=win.restore, daemon=True).start()
            else:
                win._is_maximized = True
                threading.Thread(target=win.maximize, daemon=True).start()
        elif action == "close":
            def _fast_exit():
                try:
                    win.destroy()
                finally:
                    os._exit(0)
            threading.Thread(target=_fast_exit, daemon=True).start()
        return {"success": True}
    except Exception as exc:
        return {"success": False, "message": str(exc)}

# 注册所有路由
app.include_router(music.router, prefix="/api/music", tags=["Music"])
app.include_router(config.router, prefix="/api/config", tags=["Config"])
app.include_router(picbed.router, prefix="/api/picbed", tags=["PicBed"])
app.include_router(drafts.router, prefix="/api/drafts", tags=["Drafts"])
app.include_router(gallery.router, prefix="/api/gallery", tags=["Gallery"])
app.include_router(friends.router, prefix="/api/friends", tags=["Friends"])
app.include_router(projects.router, prefix="/api/projects", tags=["Projects"])
app.include_router(moments.router, prefix="/api/moments", tags=["Moments"])
app.include_router(sync.router, prefix="/api/sync", tags=["Sync"])
app.include_router(deploy.router, prefix="/api/deploy", tags=["Deploy"])
app.include_router(announcements.router, prefix="/api/announcements", tags=["Announcements"])
app.include_router(pixiv.router, prefix="/api/pixiv", tags=["Pixiv"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])

# Fall-through service: existing routes remain first and retain their behavior.
from cms_core.briefing_integration import BriefingIntegration
app.mount("/", BriefingIntegration())