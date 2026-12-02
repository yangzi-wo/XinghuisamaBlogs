"use client";

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform, PanInfo } from 'framer-motion';
import { siteConfig } from '../siteConfig';
import AuthWidget, { openAuthModal } from './AuthWidget';
import AnnouncementInbox from './AnnouncementInbox';
import LanguageToggle from './LanguageToggle';
import { useLanguage } from './LanguageProvider';
import { Lock } from 'lucide-react';
import { isPublicPath, useSessionStatus } from './useSessionStatus';

export default function Navbar() {
  const [showNav, setShowNav] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  // --- 🌟 物理引擎：菜单转动逻辑 ---
  const wheelRef = useRef<HTMLDivElement>(null);
  const wheelCenterRef = useRef<{ x: number; y: number } | null>(null);
  const rawRotation = useMotionValue(0);
  const smoothRotation = useSpring(rawRotation, { stiffness: 200, damping: 25 });
  const inverseRotation = useTransform(smoothRotation, (r) => -r);

  const handlePanStart = () => {
    if (!wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    wheelCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  };

  const handlePan = (_event: unknown, info: PanInfo) => {
    const center = wheelCenterRef.current;
    if (!center) return;
    const currX = info.point.x;
    const currY = info.point.y;
    const prevX = currX - info.delta.x;
    const prevY = currY - info.delta.y;
    const prevAngle = Math.atan2(prevY - center.y, prevX - center.x);
    const currAngle = Math.atan2(currY - center.y, currX - center.x);
    let deltaAngle = (currAngle - prevAngle) * (180 / Math.PI);
    if (deltaAngle > 180) deltaAngle -= 360;
    if (deltaAngle < -180) deltaAngle += 360;
    rawRotation.set(rawRotation.get() + deltaAngle);
  };

  // --- 🌟 物理引擎：手机端按钮拖拽逻辑 ---
  const dragY = useMotionValue(0);
  const [constraints, setConstraints] = useState({ top: 0, bottom: 0 });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const vh = window.innerHeight;
      setConstraints({
        top: -(vh / 2) + 80,
        bottom: (vh / 2) - 80
      });
    }
  }, []);

  useEffect(() => {
    if (isMobileMenuOpen) rawRotation.jump(0);
  }, [isMobileMenuOpen, rawRotation]);

  // 控制 PC 端导航栏
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY > lastScrollY && currentScrollY > 80) {
        setShowNav(false);
      } else {
        setShowNav(true);
      }
      setLastScrollY(currentScrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  const { lang, t } = useLanguage();

  const navLinks = [
    { name: t('首页', 'Home'), href: '/' },
    { name: t('项目', 'Projects'), href: '/projects' },
    { name: t('游戏厅', 'Arcade'), href: '/arcade' },
    { name: t('归档', 'Archive'), href: '/timeline' },
    { name: t('照片墙', 'Gallery'), href: '/photowall' },
    { name: t('音乐', 'Music'), href: '/music' },
    { name: t('说说', 'Moments'), href: '/moments' },
    { name: t('杂谈', 'Chatter'), href: '/chatter' },
    { name: t('友链', 'Friends'), href: '/friends' },
    { name: t('关于', 'About'), href: '/about' },
  ];

  const mobileNavLinks = navLinks;

  // 🔒 未登录时，除首页/友链/关于以外的栏目可见但点不开，点击弹出登录框
  const { loaded: sessionLoaded, authenticated } = useSessionStatus();
  const isLinkLocked = (href: string) => !isPublicPath(href) && !(sessionLoaded && authenticated);
  const handleLockedClick = (e: React.MouseEvent, href: string, afterLock?: () => void) => {
    if (!isLinkLocked(href)) return;
    e.preventDefault();
    afterLock?.();
    openAuthModal();
  };

  return (
    <>
      {/* PC端导航栏 */}
      <header className={`hidden md:block w-full fixed top-0 left-0 right-0 z-50 transition-all duration-500 border-b ${showNav ? 'translate-y-0' : '-translate-y-full'} bg-white/40 dark:bg-slate-900/50 backdrop-blur-xl border-white/20 dark:border-white/5 shadow-sm`}>
        <div className="w-[95%] max-w-7xl mx-auto h-16 flex items-center justify-between gap-6 px-4 sm:px-6 box-border">
          <Link href="/" className="shrink-0 whitespace-nowrap text-lg lg:text-xl font-black text-slate-800 dark:text-white tracking-tighter hover:text-indigo-600 dark:hover:text-indigo-400 transition-all duration-300">
            {siteConfig.navTitle || siteConfig.authorName}
            <span className="text-indigo-500 mx-1">{siteConfig.navSuffix || 'の'}</span>
            {siteConfig.navAfter || '宝藏之地'}
          </Link>
          <nav className="flex items-center gap-3.5 lg:gap-5 text-[13px] lg:text-sm font-bold whitespace-nowrap">
            {/* PC端依然使用全量的 navLinks */}
            {navLinks.map((link) => {
              const isActive = pathname === link.href || pathname === `${link.href}/`;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={isLinkLocked(link.href) ? false : undefined}
                  onClick={(e) => handleLockedClick(e, link.href)}
                  title={isLinkLocked(link.href) ? t('登录后可访问', 'Sign in required') : undefined}
                  className={`relative py-1 transition-colors inline-flex items-center gap-1 ${isActive ? 'text-indigo-600 dark:text-indigo-400' : isLinkLocked(link.href) ? 'text-slate-500/80 dark:text-slate-400/80 hover:text-indigo-500 cursor-pointer' : 'text-slate-700 dark:text-slate-200 hover:text-indigo-600'}`}
                >
                  {link.name}
                  {isLinkLocked(link.href) && <Lock size={11} className="opacity-70" />}
                  {isActive && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-indigo-500 rounded-full animate-pulse"></span>}
                </Link>
              );
            })}
            <div className="flex items-center gap-2 shrink-0 ml-1">
              <AnnouncementInbox />
              <AuthWidget />
              <LanguageToggle />
            </div>
          </nav>
        </div>
      </header>

      {/* 📱 手机端：左上角中英切换 + 右上角登录/签到与公告收件箱入口 + 可拖拽吸附的触发球 */}
      <div className="md:hidden">
        <div className="fixed top-4 left-4 z-[60]">
          <LanguageToggle />
        </div>
        <div className="fixed top-4 right-4 z-[60] flex items-center gap-2">
          <AnnouncementInbox />
          <AuthWidget />
        </div>
        <motion.button
          drag="y"
          dragConstraints={constraints}
          dragElastic={0.1}
          dragMomentum={false}
          style={{ y: dragY }}
          onClick={() => {
            if (Math.abs(dragY.getVelocity()) < 10) {
              setIsMobileMenuOpen(true);
            }
          }}
          className={`fixed top-1/2 right-0 -translate-y-1/2 w-12 h-28 bg-indigo-500/80 backdrop-blur-xl rounded-l-full shadow-[-5px_0_20px_rgba(99,102,241,0.4)] z-[60] flex items-center justify-center transition-all duration-500 border-y border-l border-white/30 touch-none ${isMobileMenuOpen ? 'translate-x-full opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`}
        >
          <div className="flex flex-col gap-1.5 items-center justify-center mr-2">
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
            <div className="w-1.5 h-1.5 bg-white/90 rounded-full"></div>
          </div>
        </motion.button>

        {/* 2. 居中展开的巨型全圆转轴 */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsMobileMenuOpen(false)}
                className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[65]"
              />

              <motion.div
                initial={{ scale: 0.5, opacity: 0, rotate: -90 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.5, opacity: 0, rotate: 90 }}
                transition={{ type: 'spring', damping: 20, stiffness: 150 }}
                className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[320px] h-[320px] z-[70] pointer-events-none will-change-transform transform-gpu"
              >
                {/* 静止毛玻璃底盘：避免旋转时每帧重算大半径 backdrop-blur 造成手机端掉帧 */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border border-white/30 dark:border-slate-500/50 bg-white/40 dark:bg-slate-800/50 backdrop-blur-xl shadow-[0_0_50px_rgba(0,0,0,0.3)]"
                />
                <motion.div
                  ref={wheelRef}
                  style={{ rotate: smoothRotation }}
                  onPanStart={handlePanStart}
                  onPan={handlePan}
                  className="w-full h-full rounded-full pointer-events-auto relative cursor-grab active:cursor-grabbing touch-none will-change-transform"
                >
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-700 border-4 border-slate-300 dark:border-slate-500 flex items-center justify-center shadow-inner z-10">
                    <button onClick={() => setIsMobileMenuOpen(false)} className="w-12 h-12 rounded-full bg-indigo-500 flex items-center justify-center text-white font-black shadow-lg hover:bg-red-500 hover:rotate-90 transition-all duration-300 active:scale-95">
                      ✕
                    </button>
                  </div>

                  {/* 🌟 手机端轮盘渲染：使用过滤后的 mobileNavLinks */}
                  {mobileNavLinks.map((link, index) => {
                    const isActive = pathname === link.href || pathname === `${link.href}/`;
                    // 🌟 角度计算也会基于过滤后的长度，保证图标自动均匀排布！
                    const angle = index * (360 / mobileNavLinks.length);

                    return (
                      <div
                        key={link.href}
                        className="absolute top-1/2 left-1/2 w-12 h-12 -ml-6 -mt-6 flex items-center justify-center"
                        style={{
                          transform: `rotate(${angle}deg) translateY(-118px) rotate(${-angle}deg)`
                        }}
                      >
                        <motion.div style={{ rotate: inverseRotation }} className="w-full h-full will-change-transform">
                          <Link
                            href={link.href}
                            prefetch={isLinkLocked(link.href) ? false : undefined}
                            onClick={(e) => {
                              setIsMobileMenuOpen(false);
                              handleLockedClick(e, link.href);
                            }}
                            className={`relative flex items-center justify-center w-full h-full rounded-full transition-colors duration-300 ${isLinkLocked(link.href) ? 'opacity-70' : ''} ${
                              isActive 
                                ? 'bg-indigo-500 text-white shadow-[0_0_15px_rgba(99,102,241,0.8)] scale-110' 
                                : 'bg-white/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 shadow-md hover:scale-110 border border-white/50 dark:border-slate-600'
                            }`}
                          >
                            <span className={`${lang === 'en' ? 'text-[9.5px]' : 'text-[11px]'} font-black leading-none`}>{link.name}</span>
                            {isLinkLocked(link.href) && (
                              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-indigo-500 text-white flex items-center justify-center shadow">
                                <Lock size={9} />
                              </span>
                            )}
                          </Link>
                        </motion.div>
                      </div>
                    );
                  })}
                </motion.div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}