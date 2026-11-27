"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Blend,
  Braces,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Contrast,
  FileCheck2,
  FileJson,
  Folder,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Moon,
  Palette,
  Settings as SettingsIcon,
  Share2,
  Shield,
  Sun,
  Type,
  UserRound,
  X,
} from "lucide-react";
import { signOut } from "@/lib/actions/auth";
import type { NavigationData, SidebarFolder, SidebarProject } from "@/lib/data/navigation";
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
import {
  applyAppearance,
  useAppearance,
  useApplyAppearance,
  useDensity,
  useIsDark,
} from "@/hooks/use-appearance";

type NavItem = {
  id?: string;
  href: string;
  label: string;
  icon: typeof Bell;
};

const TOP_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
];

const COLLECTIONS: NavItem[] = [
  { id: "projects", href: "/projects", label: "My Projects", icon: Folder },
  { id: "folders", href: "/folders", label: "My Folders", icon: Folder },
  { id: "shared", href: "/shared", label: "Shared with me", icon: Share2 },
];

const BOTTOM_ITEMS: NavItem[] = [
  { href: "/library", label: "Color Library", icon: Palette },
  { href: "/contrast", label: "Contrast Checker", icon: Contrast },
  { href: "/compare", label: "Compare themes", icon: GitCompareArrows },
  { href: "/validation", label: "Validation", icon: FileCheck2 },
  { href: "/typography", label: "Typography", icon: Type },
  { href: "/similar", label: "Similar colors", icon: Blend },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
  { href: "/account", label: "My Account", icon: UserRound },
];

const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin Center", icon: Shield };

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

function getExpandedSnapshot() {
  if (typeof window === "undefined") return "{}";
  return window.localStorage.getItem("sidebar-expanded") ?? "{}";
}

function getServerExpandedSnapshot() {
  return "{}";
}

function setExpanded(key: string, value: boolean) {
  let current: Record<string, boolean> = {};
  try {
    current = JSON.parse(getExpandedSnapshot()) as Record<string, boolean>;
  } catch {
    current = {};
  }
  current[key] = value;
  window.localStorage.setItem("sidebar-expanded", JSON.stringify(current));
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

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  href,
  label,
  active,
  collapsed,
  depth = 0,
  icon: Icon,
  onNavigate,
}: {
  href: string;
  label: string;
  active: boolean;
  collapsed: boolean;
  depth?: number;
  icon?: typeof Bell;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      className={cn(
        buttonVariants({ variant: active ? "secondary" : "ghost" }),
        "h-7 w-full justify-start",
        active && "bg-primary/10 text-foreground hover:bg-primary/15",
        collapsed && "justify-center px-0",
        depth > 0 && "h-6 pl-4 text-xs",
        depth > 1 && "pl-6",
      )}
      onClick={onNavigate}
    >
      {Icon ? <Icon className={cn("size-4", active && "text-primary")} /> : null}
      {!collapsed ? <span className="truncate">{label}</span> : null}
    </Link>
  );
}

function ExpandButton({
  label,
  open,
  onClick,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      onClick={onClick}
      className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
    </button>
  );
}

function FolderBranch({
  folder,
  expanded,
  onToggle,
  pathname,
  collapsed,
  onNavigate,
}: {
  folder: SidebarFolder;
  expanded: Record<string, boolean>;
  onToggle: (key: string, value: boolean) => void;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const key = `folder:${folder.id}`;
  const open = Boolean(expanded[key]) && !collapsed;

  return (
    <div className="space-y-0">
      <div className="flex items-center gap-0.5">
        {!collapsed ? (
          <ExpandButton label={folder.name} open={open} onClick={() => onToggle(key, !open)} />
        ) : null}
        <div className="min-w-0 flex-1">
          <NavLink
            href={`/folders/${folder.id}`}
            label={folder.name}
            active={isActive(pathname, `/folders/${folder.id}`)}
            collapsed={collapsed}
            depth={1}
            icon={Folder}
            onNavigate={onNavigate}
          />
        </div>
      </div>
      {open ? (
        <div className="space-y-0">
          {folder.projects.length === 0 ? (
            <p className="pl-14 text-[11px] text-muted-foreground">No projects</p>
          ) : (
            folder.projects.map((project: SidebarProject) => (
              <NavLink
                key={project.id}
                href={`/projects/${project.id}`}
                label={project.name}
                active={isActive(pathname, `/projects/${project.id}`)}
                collapsed={collapsed}
                depth={2}
                icon={FileJson}
                onNavigate={onNavigate}
              />
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function SidebarContent({
  collapsed,
  navigation,
  isAdmin,
  pathname,
  user,
  expanded,
  onToggleExpanded,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  navigation: NavigationData;
  isAdmin: boolean;
  pathname: string;
  user: AppUser;
  expanded: Record<string, boolean>;
  onToggleExpanded: (key: string, value: boolean) => void;
  onToggle?: () => void;
  onNavigate?: () => void;
}) {
  const bottomItems = isAdmin ? [...BOTTOM_ITEMS, ADMIN_ITEM] : BOTTOM_ITEMS;

  function renderCollection(collection: NavItem) {
    const key = `section:${collection.id ?? collection.href}`;
    const open = Boolean(expanded[key]) && !collapsed;
    const folders =
      collection.href === "/folders"
        ? navigation.ownedFolders
        : collection.href === "/shared"
          ? navigation.sharedFolders
          : [];
    const privateProjects = collection.href === "/projects" ? navigation.privateProjects : [];

    return (
      <div key={collection.href} className="space-y-0">
        <div className="flex items-center gap-0.5">
          {!collapsed ? (
            <ExpandButton label={collection.label} open={open} onClick={() => onToggleExpanded(key, !open)} />
          ) : null}
          <div className="min-w-0 flex-1">
            <NavLink
              href={collection.href}
              label={collection.label}
              active={isActive(pathname, collection.href) && !isActive(pathname, "/folders/") && !isActive(pathname, "/projects/")}
              collapsed={collapsed}
              icon={collection.icon}
              onNavigate={onNavigate}
            />
          </div>
        </div>
        {open ? (
          <div className="space-y-0">
            {privateProjects.map((project) => (
              <NavLink
                key={project.id}
                href={`/projects/${project.id}`}
                label={project.name}
                active={isActive(pathname, `/projects/${project.id}`)}
                collapsed={collapsed}
                depth={2}
                icon={FileJson}
                onNavigate={onNavigate}
              />
            ))}
            {folders.map((folder) => (
              <FolderBranch
                key={folder.id}
                folder={folder}
                expanded={expanded}
                onToggle={onToggleExpanded}
                pathname={pathname}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ))}
            {privateProjects.length === 0 && folders.length === 0 ? (
              <p className="pl-14 text-[11px] text-muted-foreground">Empty</p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5" title="Theme Workbench">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Braces className="size-4" />
          </span>
          {!collapsed ? (
            <span className="truncate text-sm font-semibold tracking-tight">Theme Workbench</span>
          ) : null}
        </Link>
        {onToggle ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={onToggle}
          >
            {collapsed ? <ChevronRight /> : <ChevronLeft />}
          </Button>
        ) : null}
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {TOP_ITEMS.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={item.label}
            active={isActive(pathname, item.href)}
            collapsed={collapsed}
            icon={item.icon}
            onNavigate={onNavigate}
          />
        ))}
        {COLLECTIONS.map(renderCollection)}
        <div className="my-1 border-t" />
        {bottomItems.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={item.label}
            active={isActive(pathname, item.href)}
            collapsed={collapsed}
            icon={item.icon}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <div className="space-y-2 border-t pt-3">
        <div className={cn("flex items-center gap-2 px-1", collapsed && "justify-center")}>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-accent-foreground">
            {initials(userDisplayName(user))}
          </span>
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium">{userDisplayName(user)}</span>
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
  navigation,
  children,
}: {
  user: AppUser;
  navigation: NavigationData;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useSyncExternalStore(
    subscribeToSidebar,
    getSidebarSnapshot,
    getServerSidebarSnapshot,
  );
  const expandedRaw = useSyncExternalStore(
    subscribeToSidebar,
    getExpandedSnapshot,
    getServerExpandedSnapshot,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [appearance, setAppearance] = useAppearance();
  const [density] = useDensity();
  const isDark = useIsDark();
  useApplyAppearance(appearance, density);

  const nextAppearance = isDark ? "light" : "dark";
  const ThemeIcon = isDark ? Moon : Sun;

  const expanded = useMemo(() => {
    try {
      return JSON.parse(expandedRaw) as Record<string, boolean>;
    } catch {
      return {};
    }
  }, [expandedRaw]);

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

  const allItems = useMemo(() => {
    const items = [...TOP_ITEMS, ...COLLECTIONS, ...BOTTOM_ITEMS];
    if (user.isAdmin) items.push(ADMIN_ITEM);
    return items;
  }, [user.isAdmin]);

  const commandEntries = useMemo(() => {
    const entries = allItems.map((item) => ({ href: item.href, label: item.label }));
    for (const folder of [...navigation.ownedFolders, ...navigation.sharedFolders]) {
      entries.push({ href: `/folders/${folder.id}`, label: folder.name });
      for (const project of folder.projects) {
        entries.push({ href: `/projects/${project.id}`, label: project.name });
      }
    }
    for (const project of navigation.privateProjects) {
      entries.push({ href: `/projects/${project.id}`, label: project.name });
    }
    const normalized = query.trim().toLowerCase();
    if (!normalized) return entries.slice(0, 20);
    return entries.filter((entry) => entry.label.toLowerCase().includes(normalized)).slice(0, 20);
  }, [allItems, navigation, query]);

  const currentLabel = useMemo(() => {
    const match = allItems.find((item) => isActive(pathname, item.href));
    if (match && !pathname.startsWith("/folders/") && !pathname.startsWith("/projects/")) {
      return match.label;
    }
    const folder = [...navigation.ownedFolders, ...navigation.sharedFolders].find((item) =>
      isActive(pathname, `/folders/${item.id}`),
    );
    if (folder) return folder.name;
    const project = [...navigation.privateProjects, ...navigation.ownedFolders.flatMap((item) => item.projects), ...navigation.sharedFolders.flatMap((item) => item.projects)].find(
      (item) => isActive(pathname, `/projects/${item.id}`),
    );
    return project?.name ?? "Workspace";
  }, [allItems, navigation, pathname]);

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
            navigation={navigation}
            isAdmin={user.isAdmin}
            pathname={pathname}
            user={user}
            expanded={expanded}
            onToggleExpanded={setExpanded}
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
          <aside className="absolute inset-y-0 left-0 w-72 overflow-hidden border-r bg-sidebar">
            <SidebarContent
              collapsed={false}
              navigation={navigation}
              isAdmin={user.isAdmin}
              pathname={pathname}
              user={user}
              expanded={expanded}
              onToggleExpanded={setExpanded}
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
            variant="ghost"
            size="icon-sm"
            className="ml-auto"
            aria-label={`Theme: ${isDark ? "dark" : "light"}. Switch to ${nextAppearance}.`}
            title={`Theme: ${isDark ? "dark" : "light"}`}
            onClick={() => {
              applyAppearance(nextAppearance, density);
              setAppearance(nextAppearance);
            }}
          >
            <ThemeIcon />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-muted-foreground"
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
            placeholder="Search pages, folders, projects..."
            onKeyDown={(event) => {
              if (event.key === "Enter" && commandEntries[0]) {
                router.push(commandEntries[0].href);
                setCommandOpen(false);
              }
            }}
          />
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {commandEntries.map((entry) => (
              <Link
                key={entry.href}
                href={entry.href}
                className={buttonVariants({ variant: "ghost" })}
                onClick={() => {
                  setCommandOpen(false);
                  setQuery("");
                }}
              >
                {entry.label}
              </Link>
            ))}
            {commandEntries.length === 0 ? (
              <p className="px-2 py-4 text-sm text-muted-foreground">No matches.</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
