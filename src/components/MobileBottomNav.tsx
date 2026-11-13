import { useSidebarNav } from "@/contexts/SidebarNavContext";
import { hasModuleAccess } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { Module } from "@/types";
import {
  Building2,
  FileText,
  Handshake,
  LayoutDashboard,
  MoreHorizontal,
} from "lucide-react";
import type { ElementType } from "react";
import { NavLink, useLocation } from "react-router-dom";

type Tab = {
  label: string;
  path?: string;
  module?: Module;
  icon: ElementType;
  more?: boolean;
};

const TABS: Tab[] = [
  { label: "Home", path: "/", module: "dashboard", icon: LayoutDashboard },
  { label: "Customers", path: "/customers", module: "customers", icon: Building2 },
  { label: "Proposals", path: "/proposals", module: "proposals", icon: FileText },
  { label: "Deals", path: "/deals", module: "deals", icon: Handshake },
  { label: "More", icon: MoreHorizontal, more: true },
];

/**
 * Phone/tablet primary destinations. RBAC hides modules the role cannot view.
 * “More” opens the existing sidebar drawer (admin + secondary modules).
 */
export function MobileBottomNav() {
  const me = useAppStore((s) => s.me);
  const location = useLocation();
  const { openSidebar, sidebarOpen } = useSidebarNav();

  const visible = TABS.filter((t) => {
    if (t.more) return true;
    if (!t.module) return true;
    return hasModuleAccess(me.role, t.module, me);
  });

  return (
    <nav
      className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))" }}
      aria-label="Primary"
    >
      <ul className="mx-auto flex h-14 max-w-lg items-stretch justify-around px-1 pt-0.5">
        {visible.map((tab) => {
          const Icon = tab.icon;
          if (tab.more) {
            return (
              <li key="more" className="flex min-w-0 flex-1">
                <button
                  type="button"
                  onClick={openSidebar}
                  className={cn(
                    "flex w-full flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium",
                    sidebarOpen ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                  aria-label="More modules"
                  aria-expanded={sidebarOpen}
                  aria-controls="app-sidebar"
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  More
                </button>
              </li>
            );
          }
          const active =
            tab.path === "/"
              ? location.pathname === "/"
              : location.pathname === tab.path || location.pathname.startsWith(`${tab.path}/`);
          return (
            <li key={tab.path} className="flex min-w-0 flex-1">
              <NavLink
                to={tab.path!}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="h-5 w-5" aria-hidden />
                <span className="truncate px-0.5">{tab.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
