/**
 * frontend/components/Navbar.tsx  — REPLACE EXISTING FILE
 *
 * Fixes:
 *  1. Nav items no longer overflow into a single cramped line
 *  2. Items grouped into logical clusters with a subtle separator
 *  3. On smaller screens, secondary items collapse behind a "More" dropdown
 *  4. Auto-refresh and System Online moved to right side with proper spacing
 *  5. Active state highlight preserved, badge counts preserved
 */

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  LayoutDashboard,
  Shield,
  Eye,
  Bell,
  Radar,
  BookOpen,
  Biohazard,
  Zap,
  RotateCcw,
  TrendingUp,
  GitBranch,
  RefreshCw,
  Activity,
  ChevronDown,
  X,
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface NavItem {
  label:    string;
  href:     string;
  icon:     React.ReactNode;
  badge?:   number | string;
  primary?: boolean; // always visible
}

interface NavbarProps {
  alertCount?:      number;
  threatCount?:     number;
  watchdogCount?:   number;
  isAutoRefresh?:   boolean;
  onToggleRefresh?: () => void;
  systemOnline?:    boolean;
}

// ── Nav config ────────────────────────────────────────────────────────────────

const PRIMARY_NAV: NavItem[] = [
  { label: "Dashboard",     href: "/",                  icon: <LayoutDashboard className="w-3.5 h-3.5" />, primary: true },
  { label: "Protocols",     href: "/protocols",         icon: <Shield          className="w-3.5 h-3.5" />, primary: true },
  { label: "Threat Intel",  href: "/threat-intel",      icon: <Eye             className="w-3.5 h-3.5" />, primary: true },
  { label: "Alerts",        href: "/alerts",            icon: <Bell            className="w-3.5 h-3.5" />, primary: true },
  { label: "Watchdog",      href: "/wallet-watchdog",   icon: <Radar           className="w-3.5 h-3.5" />, primary: true },
];

const SECONDARY_NAV: NavItem[] = [
  { label: "Contagion",     href: "/contagion",             icon: <Biohazard  className="w-3.5 h-3.5" /> },
  { label: "Proof",         href: "/proof-of-prediction", icon: <BookOpen   className="w-3.5 h-3.5" /> },
  { label: "Heatmap",       href: "/heatmap",             icon: <Activity   className="w-3.5 h-3.5" /> },
  // { label: "AI Guardian",   href: "/agent",               icon: <Eye        className="w-3.5 h-3.5" /> },
  { label: "Simulation",    href: "/simulation",           icon: <Zap        className="w-3.5 h-3.5" /> },
  { label: "Crisis Replay", href: "/crisis-replay",        icon: <RotateCcw  className="w-3.5 h-3.5" /> },
  { label: "vs Competitors",href: "/comparison",           icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { label: "Architecture",  href: "/architecture",         icon: <GitBranch  className="w-3.5 h-3.5" /> },
];

// ── Sub-components ────────────────────────────────────────────────────────────

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      className={`
        flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium
        whitespace-nowrap transition-all duration-150
        ${active
          ? "bg-defi-primary/20 text-defi-primary"
          : "text-gray-400 hover:text-white hover:bg-white/5"
        }
      `}
    >
      {item.icon}
      <span>{item.label}</span>
      {item.badge !== undefined && item.badge !== 0 && (
        <span className={`
          ml-0.5 text-xs px-1.5 py-0.5 rounded-full font-semibold min-w-[18px] text-center
          ${active ? "bg-defi-primary text-white" : "bg-gray-700 text-gray-300"}
        `}>
          {item.badge}
        </span>
      )}
    </Link>
  );
}

function MoreDropdown({ items, activeHref }: { items: NavItem[]; activeHref: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const hasActive = items.some(i => i.href === activeHref);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={`
          flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium
          whitespace-nowrap transition-all duration-150
          ${hasActive
            ? "bg-defi-primary/20 text-defi-primary"
            : "text-gray-400 hover:text-white hover:bg-white/5"
          }
        `}
      >
        <span>More</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full right-0 mt-1 w-48 rounded-xl border border-white/10 bg-dark-800 shadow-xl z-50 py-1">
          {items.map(item => {
            const active = activeHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={`
                  flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors
                  ${active
                    ? "text-defi-primary bg-defi-primary/10"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                  }
                `}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main Navbar ───────────────────────────────────────────────────────────────

export default function Navbar({
  alertCount     = 0,
  threatCount    = 0,
  watchdogCount  = 0,
  isAutoRefresh  = false,
  onToggleRefresh,
  systemOnline   = true,
}: NavbarProps) {
  const router = useRouter();
  const active = router.pathname;

  // Inject dynamic badges
  const primaryWithBadges = PRIMARY_NAV.map(item => {
    if (item.href === "/alerts")     return { ...item, badge: alertCount };
    if (item.href === "/threat-intel") return { ...item, badge: threatCount };
    if (item.href === "/wallet-watchdog") return { ...item, badge: watchdogCount };
    return item;
  });

  return (
    <nav className="sticky top-0 z-40 border-b border-white/[0.06] bg-dark-900/80 backdrop-blur-md">
      <div className="flex items-center h-14 px-4 gap-2 max-w-[1600px] mx-auto">

        {/* ── Logo ─────────────────────────────────────────────────────────── */}
        <Link href="/" className="flex items-center gap-2.5 mr-3 flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-defi-primary/20 border border-defi-primary/30 flex items-center justify-center">
            <Activity className="w-4 h-4 text-defi-primary" />
          </div>
          <div className="leading-none">
            <div className="text-white font-bold text-sm">VeriRisk</div>
            <div className="text-gray-500 text-[10px]">AI Risk Oracle</div>
          </div>
        </Link>

        {/* ── Divider ──────────────────────────────────────────────────────── */}
        <div className="w-px h-5 bg-white/10 flex-shrink-0 mr-1" />

        {/* ── Primary nav items (always visible) ───────────────────────────── */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          {primaryWithBadges.map(item => (
            <NavLink key={item.href} item={item} active={active === item.href} />
          ))}
        </div>

        {/* ── Divider ──────────────────────────────────────────────────────── */}
        <div className="w-px h-5 bg-white/10 flex-shrink-0 mx-1" />

        {/* ── Secondary nav — "More" dropdown ──────────────────────────────── */}
        <MoreDropdown items={SECONDARY_NAV} activeHref={active} />

        {/* ── Spacer ───────────────────────────────────────────────────────── */}
        <div className="flex-1" />

        {/* ── Right side controls ──────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Auto-refresh toggle */}
          <button
            onClick={onToggleRefresh}
            className={`
              flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
              border transition-all duration-150
              ${isAutoRefresh
                ? "bg-defi-primary/20 border-defi-primary/40 text-defi-primary"
                : "bg-transparent border-white/10 text-gray-500 hover:text-gray-300 hover:border-white/20"
              }
            `}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAutoRefresh ? "animate-spin" : ""}`}
              style={{ animationDuration: "3s" }}
            />
            <span className="hidden sm:inline">Auto-refresh</span>
          </button>

          {/* System status */}
          <div className={`
            flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border
            ${systemOnline
              ? "bg-green-500/10 border-green-500/20 text-green-400"
              : "bg-red-500/10 border-red-500/20 text-red-400"
            }
          `}>
            <span className={`w-1.5 h-1.5 rounded-full ${systemOnline ? "bg-green-400 animate-pulse" : "bg-red-400"}`} />
            <span className="hidden sm:inline">{systemOnline ? "System Online" : "System Error"}</span>
          </div>
        </div>
      </div>
    </nav>
  );
}