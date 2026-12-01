import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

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

function getPaths() {
  const mgrRoot = process.cwd();
  const repoRoot = path.resolve(mgrRoot, "..");
  const siteRoot = path.join(repoRoot, "YZBlogs");
  return {
    mgrRoot,
    repoRoot,
    script: path.join(repoRoot, "scripts", "generate_daily_pixiv.py"),
    mgrCfg: path.join(mgrRoot, "data", "pixivConfig.json"),
    siteCfg: path.join(siteRoot, "data", "pixivConfig.json"),
    mgrData: path.join(mgrRoot, "data", "dailyPixiv.json"),
    siteData: path.join(siteRoot, "data", "dailyPixiv.json"),
  };
}

function writeBoth(p1: string, p2: string, data: any) {
  const text = JSON.stringify(data, null, 2) + "\n";
  fs.mkdirSync(path.dirname(p1), { recursive: true });
  fs.writeFileSync(p1, text, "utf-8");
  if (fs.existsSync(path.dirname(p2))) {
    fs.writeFileSync(p2, text, "utf-8");
  }
}

export async function GET() {
  try {
    const { mgrCfg, siteCfg, mgrData, siteData } = getPaths();
    const readFirst = (p1: string, p2: string, fallback: any) => {
      for (const p of [p1, p2]) {
        if (fs.existsSync(p)) {
          try {
            return JSON.parse(fs.readFileSync(p, "utf-8"));
          } catch {}
        }
      }
      return fallback;
    };
    const config = readFirst(mgrCfg, siteCfg, {
      enabled: true,
      totalLimit: 20,
      r18Count: 4,
      preferredTime: "00:00",
      intervalSeconds: 6,
      blockedArtists: [],
      blockedTags: ["R-18G", "グロ"],
      preferredTags: [],
    });
    const gallery = readFirst(mgrData, siteData, {
      updatedAt: "",
      rankingDate: "",
      count: 0,
      historyIds: [],
      items: [],
    });
    return NextResponse.json({ success: true, config, gallery });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: String(err?.message || err) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || "fetch-pid");

    if (action === "sync-remote") {
      const { repoRoot, mgrCfg, siteCfg, mgrData, siteData } = getPaths();
      const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
      // 只从 GitHub origin/main 拉取云端定时任务更新的最新 dailyPixiv.json，避免干扰本地其他未提交改动
      await execFileAsync("git", ["fetch", "origin", "main"], { cwd: repoRoot, env: gitEnv, timeout: 30000 });
      let pulled = false;
      for (const remotePath of ["my-blog-manager/data/dailyPixiv.json", "YZBlogs/data/dailyPixiv.json"]) {
        try {
          const { stdout } = await execFileAsync("git", ["show", `origin/main:${remotePath}`], {
            cwd: repoRoot,
            env: gitEnv,
            maxBuffer: 10 * 1024 * 1024,
            timeout: 15000,
          });
          const parsed = JSON.parse(stdout);
          if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
            writeBoth(mgrData, siteData, parsed);
            pulled = true;
            break;
          }
        } catch {}
      }
      if (!pulled) {
        return NextResponse.json({
          success: false,
          message: "云端仓库中未找到有效的 dailyPixiv.json 数据",
        });
      }
      const gallery = JSON.parse(fs.readFileSync(mgrData, "utf-8"));
      let config = null;
      if (fs.existsSync(mgrCfg)) {
        config = JSON.parse(fs.readFileSync(mgrCfg, "utf-8"));
      } else if (fs.existsSync(siteCfg)) {
        config = JSON.parse(fs.readFileSync(siteCfg, "utf-8"));
      }
      return NextResponse.json({
        success: true,
        config,
        gallery,
        message: `☁️ 已从云端同步最新一期美图（更新日期 ${gallery.updatedAt || "最新"} · 榜单 ${gallery.rankingDate || ""} · 共 ${gallery.count || gallery.items?.length || 0} 张）！`,
      });
    }

    if (action === "save") {
      const { mgrCfg, siteCfg, mgrData, siteData } = getPaths();
      const cfg = body?.config;
      const gallery = body?.gallery;
      if (cfg && typeof cfg === "object") {
        const rawTime = String(cfg.preferredTime || "00:00").trim();
        const cleanedCfg = {
          enabled: Boolean(cfg.enabled ?? true),
          totalLimit: Math.max(1, Math.min(30, Number(cfg.totalLimit || 20))),
          r18Count: Math.max(0, Math.min(30, Number(cfg.r18Count ?? 4))),
          preferredTime: /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : "00:00",
          intervalSeconds: Math.max(3, Math.min(30, Number(cfg.intervalSeconds || 6))),
          blockedArtists: (cfg.blockedArtists || []).map((x: any) => String(x).trim()).filter(Boolean),
          blockedTags: (cfg.blockedTags || []).map((x: any) => String(x).trim()).filter(Boolean),
          preferredTags: (cfg.preferredTags || []).map((x: any) => String(x).trim()).filter(Boolean),
        };
        writeBoth(mgrCfg, siteCfg, cleanedCfg);
      }
      if (gallery && typeof gallery === "object" && Array.isArray(gallery.items)) {
        gallery.items.forEach((it: any, idx: number) => {
          if (it && typeof it === "object") it.rank = idx + 1;
        });
        gallery.count = gallery.items.length;
        gallery.curated = true;
        if (!Array.isArray(gallery.historyIds) && fs.existsSync(mgrData)) {
          try {
            const existing = JSON.parse(fs.readFileSync(mgrData, "utf-8"));
            gallery.historyIds = existing.historyIds || [];
          } catch {
            gallery.historyIds = [];
          }
        }
        writeBoth(mgrData, siteData, gallery);
      }
      return NextResponse.json({
        success: true,
        message: "✅ 每日美图配置与列表已保存！点击右上角「同步网站」即可发布上线。",
      });
    }

    if (action === "refresh") {
      const { repoRoot, script, mgrData } = getPaths();
      const keepIds: string[] = Array.isArray(body?.keepIds)
        ? body.keepIds.map((x: any) => String(x).trim()).filter(Boolean)
        : [];
      const args = [script, "--force"];
      if (body?.keepIds !== undefined) {
        args.push(`--keep-ids=${keepIds.join(",")}`);
      }
      await execFileAsync("python", args, { cwd: repoRoot, timeout: 60000 });
      const gallery = JSON.parse(fs.readFileSync(mgrData, "utf-8"));
      const keptCnt = keepIds.length;
      const totalCnt = Number(gallery?.count || 0);
      const message =
        keptCnt > 0
          ? `🎉 已保留你勾选的 ${keptCnt} 张插画，并重新抓取补齐其余 ${Math.max(0, totalCnt - keptCnt)} 张新美图！`
          : `🎉 已按最新规则重新抓取 ${totalCnt} 张今日美图（旧图已自动进池去重）！`;
      return NextResponse.json({
        success: true,
        gallery,
        message,
      });
    }

    const raw = String(body?.pid || "").trim();
    const m = raw.match(/(\d{5,12})/);
    if (!m) {
      return NextResponse.json({
        success: false,
        message: "请输入有效的 Pixiv 作品数字 ID 或作品链接",
      });
    }
    const pid = m[1];

    const headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Referer: "https://www.pixiv.net/",
      Accept: "application/json",
    };

    const touchRes = await fetch(
      `https://www.pixiv.net/touch/ajax/illust/details?illust_id=${pid}`,
      { headers, cache: "no-store" }
    );
    const touchData: any = await touchRes.json();
    const details = touchData?.body?.illust_details || {};
    const regUrl = String(details.url || details.url_big || "").trim();
    const smallUrl = String(details.url_s || regUrl).trim();

    if (!regUrl) {
      return NextResponse.json({
        success: false,
        message: `未能获取到 PID ${pid} 的图片地址（该作品可能已被删除或设为私密）`,
      });
    }

    const authorInfo = details.author_details || {};
    const rawTags: any[] = Array.isArray(details.tags) ? details.tags : [];
    const tags: string[] = rawTags
      .map((t) => String(typeof t === "object" && t ? t.tag : t).trim())
      .filter(Boolean);

    const xRestrict = Number(details.x_restrict || 0);
    const isSensitive = Boolean(
      xRestrict > 0 || tags.some((t) => SENSITIVE_TAGS.has(t.toLowerCase()))
    );
    if (xRestrict > 0 && !tags.includes("R-18")) {
      tags.unshift("R-18");
    }

    const ts = Number(details.upload_timestamp || 0);
    const dateObj = ts > 0 ? new Date(ts * 1000) : new Date();
    const dateStr = dateObj.toISOString().slice(0, 10).replace(/-/g, ".");

    const item = {
      id: String(pid),
      rank: 1,
      title: String(details.title || "無題").trim(),
      artist: String(authorInfo.user_name || details.user_name || "Pixiv Artist").trim(),
      artistId: String(authorInfo.user_id || details.user_id || "").trim(),
      imageUrl: regUrl.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
      thumbUrl: smallUrl.replace("https://i.pximg.net/", "https://i.pixiv.re/"),
      artworkUrl: `https://www.pixiv.net/artworks/${pid}`,
      tags: tags.slice(0, 5),
      width: Number(details.width || 1200),
      height: Number(details.height || 900),
      date: dateStr,
      isSensitive,
    };

    return NextResponse.json({
      success: true,
      item,
      message: `✅ 已成功解析《${item.title}》`,
    });
  } catch (err: any) {
    return NextResponse.json({
      success: false,
      message: `解析 PID 失败: ${err?.message || err}`,
    });
  }
}
