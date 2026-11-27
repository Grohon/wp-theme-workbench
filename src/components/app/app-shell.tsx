"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Blend,
  Braces,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Folder,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Palette,
  Settings as SettingsIcon,
  Share2,
  Shield,
  UserRound,
  X,
} from "lucide-react";
import { signOut } from "@/lib/actions/auth";
import type { AppUser } from "@/lib/user";
import { userDisplayName } from "@/lib/user";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Bell;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "My Projects", icon: Folder },
  { href: "/folders", label: "My Folders", icon: Folder },
  { href: "/shared", label: "Shared with me", icon: Share2 },
  { href: "/library", label: "Color Library", icon: Palette },
  { href: "/contrast", label: "Contrast Checker", icon: Contrast },
  { href: "/compare", label: "Compare themes", icon: GitCompareArrows },
  { href: "/similar", label: "Similar colors", icon: Blend },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
  { href: "/account", label: "My Account", icon: UserRound },
];

const sidebarListeners = new Set<() => void>();

function subscribeToSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}

function getSidebarSnapshot() {
  return typeof window !== "undefined" && window.localStorage.getItem("sidebar-collapsed") === "true";
}

function getServerSidebarSnapshot() {
  return false;
}

function setSidebarCollapsed(value: boolean) {
  window.localStorage.setItem("sidebar-collapsed", String(value));
  for (const listener of sidebarListeners) listener();
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function SidebarContent({
  collapsed,
  items,
  pathname,
  user,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  items: NavItem[];
  pathname: string;
  user: AppUser;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <Link
          href="/dashboard"
          className="flex min-w-0 items-center gap-2.5"
          title="Theme Workbench"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Braces className="size-4" />
          </span>
          {!collapsed ? (
            <span className="truncate text-sm font-semibold tracking-tight">
              Theme Workbench
            </span>
          ) : null}
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={onToggle}
        >
          {collapsed ? <ChevronRight /> : <ChevronLeft />}
        </Button>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                buttonVariants({ variant: active ? "secondary" : "ghost" }),
                "w-full justify-start",
                active && "bg-primary/10 text-foreground hover:bg-primary/15",
                collapsed && "justify-center px-0",
              )}
              onClick={onNavigate}
            >
              <Icon className={active ? "text-primary" : undefined} />
              {!collapsed ? <span className="truncate">{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t pt-3">
        <div className={cn("flex items-center gap-2 px-1", collapsed && "justify-center")}>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-accent-foreground">
            {initials(userDisplayName(user))}
          </span>
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium">
                {userDisplayName(user)}
              </span>
              <span className="block truncate text-[11px] text-muted-foreground" title={user.email}>
                {user.email}
              </span>
            </span>
          ) : null}
        </div>
        <form action={signOut}>
          <Button
            type="submit"
            variant="ghost"
            className={cn("w-full justify-start", collapsed && "justify-center px-0")}
          >
            {!collapsed ? "Sign out" : <X />}
          </Button>
        </form>
      </div>
    </div>
  );
}

export function AppShell({
  user,
  children,
}: {
  user: AppUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useSyncExternalStore(
    subscribeToSidebar,
    getSidebarSnapshot,
    getServerSidebarSnapshot,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const items = useMemo(() => {
    const all = [...NAV_ITEMS];
    if (user.isAdmin) {
      all.push({ href: "/admin", label: "Admin Center", icon: Shield });
    }
    return all;
  }, [user.isAdmin]);

  const commandItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return items;
    return items.filter((item) => item.label.toLowerCase().includes(normalized));
  }, [items, query]);

  const currentLabel =
    items.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    )?.label ?? "Workspace";

  return (
    <div className="flex min-h-full">
      <aside
        className={cn(
          "hidden shrink-0 border-r bg-sidebar transition-[width] md:block",
          collapsed ? "w-14" : "w-60",
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent
            collapsed={collapsed}
            items={items}
            pathname={pathname}
            user={user}
            onToggle={() => setSidebarCollapsed(!collapsed)}
          />
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r bg-sidebar">
            <SidebarContent
              collapsed={false}
              items={items}
              pathname={pathname}
              user={user}
              onToggle={() => setMobileOpen(false)}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background px-4">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </Button>
          <div className="flex min-w-0 items-center gap-2">
            <span className="size-1.5 shrink-0 rounded-full bg-primary" />
            <span className="truncate text-sm font-medium">{currentLabel}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto text-muted-foreground"
            onClick={() => setCommandOpen(true)}
          >
            Search or jump to...
            <kbd className="ml-2 rounded border px-1 text-[10px]">Ctrl K</kbd>
          </Button>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>

      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Command menu</DialogTitle>
            <DialogDescription>Search navigation and quick actions.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages..."
            onKeyDown={(event) => {
              if (event.key === "Enter" && commandItems[0]) {
                router.push(commandItems[0].href);
                setCommandOpen(false);
              }
            }}
          />
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {commandItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={buttonVariants({ variant: "ghost" })}
                  onClick={() => {
                    setCommandOpen(false);
                    setQuery("");
                  }}
                >
                  <Icon />
                  {item.label}
                </Link>
              );
            })}
            {commandItems.length === 0 ? (
              <p className="px-2 py-4 text-sm text-muted-foreground">No matches.</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
