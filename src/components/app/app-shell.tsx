"use client";
import { SubmitButton } from "@/components/ui/submit-button";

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
  Palette,
  Pipette,
  Search,
  Settings as SettingsIcon,
  Shield,
  Sun,
  Moon,
  Trash2,
  Type,
  UserRound,
  X,
} from "lucide-react";
import { signOut } from "@/lib/actions/auth";
import {
  collectFolderProjects,
  flattenFolderTree,
  type NavigationData,
  type SidebarFolder,
  type SidebarProject,
} from "@/lib/navigation/types";
import type { AppUser } from "@/lib/user";
import { userDisplayName } from "@/lib/user";
import { Button, buttonVariants } from "@/components/ui/button";
import { PendingHint, PendingLink } from "@/components/app/pending-link";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  applyAppearance,
  useAppearance,
  useApplyAppearance,
  useDensity,
  useIsDark,
} from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Bell;
};

const TOP_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
];

const UTILITY_ITEMS: NavItem[] = [
  { href: "/library/identify", label: "Identify a color", icon: Pipette },
  { href: "/library", label: "Color Library", icon: Palette },
  { href: "/contrast", label: "Contrast Checker", icon: Contrast },
  { href: "/compare", label: "Compare themes", icon: GitCompareArrows },
  { href: "/validation", label: "Validation", icon: FileCheck2 },
  { href: "/typography", label: "Typography", icon: Type },
  { href: "/similar", label: "Similar colors", icon: Blend },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/trash", label: "Trash", icon: Trash2 },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
  { href: "/account", label: "My Account", icon: UserRound },
];

const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin Center", icon: Shield };

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCollapsed() {
  return typeof window !== "undefined" &&
    window.localStorage.getItem("sidebar-collapsed") === "true";
}

function getCollapsedServer() {
  return false;
}

function setCollapsed(value: boolean) {
  window.localStorage.setItem("sidebar-collapsed", String(value));
  for (const listener of listeners) listener();
}

function getExpanded() {
  if (typeof window === "undefined") return "{}";
  return window.localStorage.getItem("sidebar-expanded") ?? "{}";
}

function getExpandedServer() {
  return "{}";
}

function setExpanded(key: string, value: boolean) {
  let current: Record<string, boolean> = {};
  try {
    current = JSON.parse(getExpanded()) as Record<string, boolean>;
  } catch {
    current = {};
  }
  current[key] = value;
  window.localStorage.setItem("sidebar-expanded", JSON.stringify(current));
  for (const listener of listeners) listener();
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

/** Prefers the most specific nav item, e.g. /library/identify over /library. */
function mostSpecificActiveHref(pathname: string, items: NavItem[]): string | null {
  return (
    items
      .filter((item) => isActive(pathname, item.href))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null
  );
}

function NavLink({
  href,
  label,
  active,
  collapsed,
  icon: Icon,
  count,
  tree = false,
  indent,
  onNavigate,
}: {
  href: string;
  label: string;
  active: boolean;
  collapsed: boolean;
  icon?: typeof Bell;
  count?: number;
  /** Tree rows are text-xs and own the caret slot plus their nesting indent. */
  tree?: boolean;
  indent?: number;
  onNavigate?: () => void;
}) {
  // Prefetch only after intent. With Partial Prefetching, `false` skips the
  // App Shell request and `true` resolves the destination before navigation.
  const [intent, setIntent] = useState(false);
  // The caret sits over this padding, so the hover/active fill still spans the
  // full row instead of starting after the gutter.
  const indentStyle =
    !collapsed && indent !== undefined ? { paddingLeft: indent + 16 } : undefined;

  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      prefetch={intent ? true : false}
      onMouseEnter={() => setIntent(true)}
      onFocus={() => setIntent(true)}
      style={indentStyle}
      className={cn(
        buttonVariants({ variant: active ? "secondary" : "ghost" }),
        "h-7 w-full justify-start",
        active && "bg-primary/10 text-foreground hover:bg-primary/15",
        collapsed && "justify-center px-0",
        tree && "px-0 text-xs",
      )}
      onClick={onNavigate}
    >
      {Icon ? <Icon className={cn("size-4 shrink-0", active && "text-primary")} /> : null}
      {!collapsed ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
      {!collapsed && count !== undefined ? (
        <span className="shrink-0 text-[10px] text-muted-foreground" data-tabular>
          {count}
        </span>
      ) : null}
      <PendingHint />
    </Link>
  );
}

function ExpandButton({
  label,
  open,
  onClick,
  className,
  style,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      onClick={onClick}
      style={style}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
    </button>
  );
}

/** Nested rows step right by 12px; the row itself always spans the full width. */
function treeIndent(depth: number): number {
  return Math.max(0, depth - 1) * 12;
}

function ProjectLink({
  project,
  activePathname,
  collapsed,
  depth,
  onNavigate,
}: {
  project: SidebarProject;
  activePathname: string;
  collapsed: boolean;
  depth: number;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      href={`/projects/${project.id}`}
      label={project.name}
      active={isActive(activePathname, `/projects/${project.id}`)}
      collapsed={collapsed}
      icon={FileJson}
      tree
      indent={treeIndent(depth)}
      onNavigate={onNavigate}
    />
  );
}

function FolderNode({
  folder,
  expanded,
  pathname,
  collapsed,
  onToggle,
  onNavigate,
  depth,
}: {
  folder: SidebarFolder;
  expanded: Record<string, boolean>;
  pathname: string;
  collapsed: boolean;
  onToggle: (key: string, value: boolean) => void;
  onNavigate?: () => void;
  depth: number;
}) {
  const key = `folder:${folder.id}`;
  const open = Boolean(expanded[key]) && !collapsed;
  const indent = treeIndent(depth);

  return (
    <div className="space-y-0">
      <div className="relative">
        <NavLink
          href={`/folders/${folder.id}`}
          label={folder.name}
          active={isActive(pathname, `/folders/${folder.id}`)}
          collapsed={collapsed}
          icon={Folder}
          count={folder.totalCount}
          tree
          indent={indent}
          onNavigate={onNavigate}
        />
        {!collapsed ? (
          <ExpandButton
            label={folder.name}
            open={open}
            onClick={() => onToggle(key, !open)}
            className="absolute top-1/2 -translate-y-1/2"
            style={{ left: indent }}
          />
        ) : null}
      </div>
      {open ? (
        <div className="space-y-0">
          {folder.projects.map((project) => (
            <ProjectLink
              key={project.id}
              project={project}
              activePathname={pathname}
              collapsed={collapsed}
              depth={depth + 1}
              onNavigate={onNavigate}
            />
          ))}
          {folder.children.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              expanded={expanded}
              pathname={pathname}
              collapsed={collapsed}
              onToggle={onToggle}
              onNavigate={onNavigate}
              depth={depth + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function TreeSection({
  id,
  label,
  folders,
  projects,
  expanded,
  pathname,
  collapsed,
  onToggle,
  onNavigate,
}: {
  id: string;
  label: string;
  folders: SidebarFolder[];
  projects: SidebarProject[];
  expanded: Record<string, boolean>;
  pathname: string;
  collapsed: boolean;
  onToggle: (key: string, value: boolean) => void;
  onNavigate?: () => void;
}) {
  const key = `section:${id}`;
  const open = Boolean(expanded[key]) && !collapsed;
  const total = folders.reduce((sum, folder) => sum + folder.totalCount, 0) + projects.length;

  return (
    <div className="space-y-0">
      <div className="relative">
        <button
          type="button"
          onClick={() => onToggle(key, !open)}
          style={collapsed ? undefined : { paddingLeft: 16 }}
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "h-7 w-full justify-start px-0",
            collapsed && "justify-center",
          )}
          title={collapsed ? label : undefined}
        >
          <Folder className="size-4 shrink-0" />
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1 truncate text-left">{label}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground" data-tabular>
                {total}
              </span>
            </>
          ) : null}
        </button>
        {!collapsed ? (
          <ExpandButton
            label={label}
            open={open}
            onClick={() => onToggle(key, !open)}
            className="absolute top-1/2 -translate-y-1/2"
            style={{ left: 0 }}
          />
        ) : null}
      </div>
      {open ? (
        <div className="space-y-0">
          {/* Folders and root projects are siblings, so both sit one level in. */}
          {projects.map((project) => (
            <ProjectLink
              key={project.id}
              project={project}
              activePathname={pathname}
              collapsed={collapsed}
              depth={1}
              onNavigate={onNavigate}
            />
          ))}
          {folders.map((folder) => (
            <FolderNode
              key={folder.id}
              folder={folder}
              expanded={expanded}
              pathname={pathname}
              collapsed={collapsed}
              onToggle={onToggle}
              onNavigate={onNavigate}
              depth={1}
            />
          ))}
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
  const utilityItems = isAdmin ? [...UTILITY_ITEMS, ADMIN_ITEM] : UTILITY_ITEMS;
  const activeHref = mostSpecificActiveHref(pathname, [...TOP_ITEMS, ...utilityItems]);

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
            active={item.href === activeHref}
            collapsed={collapsed}
            icon={item.icon}
            onNavigate={onNavigate}
          />
        ))}

        <TreeSection
          id="workspace"
          label="Workspace"
          folders={navigation.workspaceFolders}
          projects={navigation.workspaceProjects}
          expanded={expanded}
          pathname={pathname}
          collapsed={collapsed}
          onToggle={onToggleExpanded}
          onNavigate={onNavigate}
        />

        <TreeSection
          id="shared"
          label="Shared with me"
          folders={navigation.sharedFolders}
          projects={navigation.sharedProjects}
          expanded={expanded}
          pathname={pathname}
          collapsed={collapsed}
          onToggle={onToggleExpanded}
          onNavigate={onNavigate}
        />

        <div className="my-1 border-t" />
        {utilityItems.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={item.label}
            active={item.href === activeHref}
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
          <SubmitButton
            type="submit"
            variant="ghost"
            className={cn("w-full justify-start", collapsed && "justify-center px-0")}
          >
            {!collapsed ? "Sign out" : <X />}
          </SubmitButton>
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
  const collapsed = useSyncExternalStore(subscribe, getCollapsed, getCollapsedServer);
  const expandedRaw = useSyncExternalStore(subscribe, getExpanded, getExpandedServer);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [appearance, setAppearance] = useAppearance();
  const [density] = useDensity();
  const isDark = useIsDark();
  useApplyAppearance(appearance, density);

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
    const items = [...TOP_ITEMS, ...UTILITY_ITEMS];
    if (user.isAdmin) items.push(ADMIN_ITEM);
    return items;
  }, [user.isAdmin]);

  const commandCatalog = useMemo(() => {
    const entries = allItems.map((item) => ({ href: item.href, label: item.label }));
    for (const folder of [
      ...flattenFolderTree(navigation.workspaceFolders),
      ...flattenFolderTree(navigation.sharedFolders),
    ]) {
      entries.push({ href: `/folders/${folder.id}`, label: folder.label });
    }
    for (const project of [
      ...navigation.workspaceProjects,
      ...navigation.sharedProjects,
      ...collectFolderProjects(navigation.workspaceFolders),
      ...collectFolderProjects(navigation.sharedFolders),
    ]) {
      entries.push({ href: `/projects/${project.id}`, label: project.name });
    }
    return entries;
  }, [allItems, navigation]);

  const commandEntries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commandCatalog.slice(0, 20);
    return commandCatalog
      .filter((entry) => entry.label.toLowerCase().includes(normalized))
      .slice(0, 20);
  }, [commandCatalog, query]);

  const currentLabel = useMemo(() => {
    const match = allItems
      .filter((item) => isActive(pathname, item.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (match && !pathname.startsWith("/folders/") && !pathname.startsWith("/projects/")) {
      return match.label;
    }
    const folders = [
      ...flattenFolderTree(navigation.workspaceFolders),
      ...flattenFolderTree(navigation.sharedFolders),
    ];
    const folder = folders.find((item) => isActive(pathname, `/folders/${item.id}`));
    if (folder) return folder.name;
    if (pathname.startsWith("/projects/")) return "Project";
    return "Workspace";
  }, [allItems, navigation, pathname]);

  const ThemeIcon = isDark ? Moon : Sun;
  const nextAppearance = isDark ? "light" : "dark";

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
            onToggle={() => setCollapsed(!collapsed)}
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
            className="shrink-0 text-muted-foreground"
            aria-label="Search or jump to"
            onClick={() => setCommandOpen(true)}
          >
            <Search className="sm:hidden" />
            <span className="hidden sm:inline">Search or jump to...</span>
            <kbd className="ml-2 hidden rounded border px-1 text-[10px] lg:inline">Ctrl K</kbd>
          </Button>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>

      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Command menu</DialogTitle>
            <DialogDescription>Search pages, folders, and projects.</DialogDescription>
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
              <PendingLink
                key={entry.href}
                href={entry.href}
                className={buttonVariants({ variant: "ghost" })}
                onClick={() => {
                  setCommandOpen(false);
                  setQuery("");
                }}
              >
                {entry.label}
              </PendingLink>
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
