import { AIAssistantToggle } from "@/components/AIAssistantSidebar";
import { GlobalSearch } from "@/components/GlobalSearch";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserMenu } from "@/components/UserMenu";
import { useSidebarNav } from "@/contexts/SidebarNavContext";
import { Menu } from "lucide-react";
import { useLocation } from "react-router-dom";

const PAGE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === "/", title: "Dashboard" },
  { match: (p) => p.startsWith("/customers"), title: "Customers" },
  { match: (p) => p.startsWith("/proposals"), title: "Proposals" },
  { match: (p) => p.startsWith("/deals"), title: "Deals" },
  { match: (p) => p.startsWith("/payments"), title: "Payments" },
  { match: (p) => p.startsWith("/inventory"), title: "Inventory" },
  { match: (p) => p.startsWith("/delivery"), title: "Delivery" },
  { match: (p) => p.startsWith("/automation"), title: "Automation" },
  { match: (p) => p.startsWith("/masters"), title: "Masters" },
  { match: (p) => p.startsWith("/users"), title: "Users" },
  { match: (p) => p.startsWith("/teams"), title: "Teams" },
  { match: (p) => p.startsWith("/regions"), title: "Regions" },
  { match: (p) => p.startsWith("/email-log"), title: "Email log" },
  { match: (p) => p.startsWith("/admin/executive-performance"), title: "Performance" },
  { match: (p) => p.startsWith("/admin/data-control"), title: "Data control" },
  { match: (p) => p.startsWith("/admin/analytics-api"), title: "Analytics API" },
];

function titleForPath(pathname: string): string {
  return PAGE_TITLES.find((t) => t.match(pathname))?.title ?? "Buildesk";
}

/**
 * App chrome. On phones: menu + title + bell + account (theme/AI live in the account menu).
 * Safe-area padding sits outside the 56px action row so icons stay centered.
 */
export function MobileShellHeader() {
  const { sidebarOpen, openSidebar } = useSidebarNav();
  const location = useLocation();
  const pageTitle = titleForPath(location.pathname);

  return (
    <header
      className="sticky top-0 z-[35] shrink-0 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      role="banner"
    >
      <div className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-3 lg:h-16 lg:px-4">
        <button
          type="button"
          onClick={openSidebar}
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-muted lg:hidden"
          aria-label="Open menu"
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        <h1 className="min-w-0 flex-1 truncate pr-1 text-[17px] font-semibold tracking-tight lg:hidden">
          {pageTitle}
        </h1>

        <GlobalSearch className="hidden min-w-0 flex-1 lg:block lg:max-w-md" />

        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
          {/* Theme + AI stay on tablet/desktop; phones use account menu items instead */}
          <div className="hidden items-center gap-0.5 sm:flex">
            <ThemeToggle />
            <AIAssistantToggle />
          </div>
          <NotificationBell />
          <UserMenu compact />
        </div>
      </div>
    </header>
  );
}
