import Navbar from "../../components/Navbar";
import PageTransition from "../../components/PageTransition";
import ArcadeBoard from "./ArcadeBoard";
import { siteConfig } from "@/siteConfig";

export const metadata = {
  title: "星轨游戏厅 | " + siteConfig.title,
  description: "二次元美图拼图、2048、星轨扫雷与霓虹贪吃蛇轻量街机游戏厅",
};

export default function ArcadePage() {
  return (
    <div className="relative min-h-screen pb-20">
      <Navbar />
      <PageTransition>
        <div className="mt-28">
          <ArcadeBoard />
        </div>
      </PageTransition>
    </div>
  );
}
