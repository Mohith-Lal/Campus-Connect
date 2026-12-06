import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  Menu,
  Megaphone,
  Search,
  Settings,
  Moon,
  Sun,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import CampusMap from "./CampusMap.jsx";
import Faculty from "./pages/Faculty.jsx";
import Login from "./pages/Login.jsx";
import Announcements from "./pages/Announcements.jsx";
import Events from "./pages/Events.jsx";
import Messages from "./pages/Messages.jsx";
import Assistant from "./pages/Assistant.jsx";
import { useAuth } from "./auth/useAuth.js";
import { useTheme } from "./theme/useTheme.js";
import { apiRequest } from "./api/client.js";
import { formatIndiaEventDate, formatIndiaTime, relativeTimeInIndia } from "./lib/dateTime.js";

const navigation = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Campus Map", icon: MapPin },
  { label: "Faculty", icon: Users },
  { label: "Messages", icon: MessageSquare },
  { label: "Assistant", icon: Sparkles },
  { label: "Events", icon: CalendarDays },
  { label: "Announcements", icon: Megaphone },
];

const quickLinks = [
  {
    label: "Campus map",
    detail: "Find your way around",
    icon: Compass,
    color: "blue",
    page: "Campus Map",
  },
  {
    label: "Faculty directory",
    detail: "Get to know your faculty",
    icon: Users,
    color: "purple",
    page: "Faculty",
  },
  {
    label: "Events",
    detail: "What’s happening on campus",
    icon: CalendarDays,
    color: "orange",
    page: "Events",
  },
  {
    label: "Announcements",
    detail: "The latest campus updates",
    icon: Megaphone,
    color: "green",
    page: "Announcements",
  },
];

function Sidebar({ activePage, onNavigate, isOpen, onClose, user, onLogout, unreadCount }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <>
      {isOpen && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-30 bg-overlay/30 backdrop-blur-[2px] lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-line bg-surface transition-transform duration-200 lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-[76px] items-center justify-between border-b border-line px-6">
          <button
            className="flex items-center gap-3 text-left"
            onClick={() => onNavigate("Dashboard")}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-fill text-white shadow-sm ">
              <Building2 size={19} strokeWidth={2.2} />
            </span>
            <span>
              <span className="brand-name block text-[15px] font-bold tracking-tight text-primary">
                campus<span className="text-brand">connect</span>
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
                Student portal
              </span>
            </span>
          </button>
          <button
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-faint hover:bg-elevated lg:hidden"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-4 pt-8">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">
            Workspace
          </p>
          <nav aria-label="Main navigation" className="space-y-1">
            {navigation
              .filter(({ label }) => label !== "Messages" || user.role !== "admin")
              .map(({ label, icon: Icon }) => (
              <button
                key={label}
                aria-current={activePage === label ? "page" : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${
                  activePage === label
                    ? "bg-brand-accent/10 text-brand before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[3px] before:rounded-full before:bg-brand-accent"
                    : "text-muted hover:bg-elevated hover:text-primary"
                }`}
                onClick={() => onNavigate(label)}
              >
                <Icon
                  size={18}
                  strokeWidth={activePage === label ? 2.2 : 1.8}
                  className={
                    activePage === label
                      ? "text-brand"
                      : "text-faint group-hover:text-muted"
                  }
                />
                {label}
                {label === "Messages" && unreadCount > 0 && (
                  <span
                    aria-label={`${unreadCount} unread messages`}
                    className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-fill px-1.5 text-[9px] font-bold text-white"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
                {label === "Announcements" && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand" />
                )}
              </button>
              ))}
          </nav>
        </div>

        <div className="mt-8 px-4">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">
            Preferences
          </p>
          <button
            aria-current={activePage === "Settings" ? "page" : undefined}
            className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${
              activePage === "Settings"
                ? "bg-brand-accent/10 text-brand before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[3px] before:rounded-full before:bg-brand-accent"
                : "text-muted hover:bg-elevated hover:text-primary"
            }`}
            onClick={() => onNavigate("Settings")}
          >
            <Settings size={18} className="text-faint group-hover:text-muted" />
            Settings
          </button>
        </div>

        <div className="mt-auto border-t border-line p-4">
          <div className="flex items-center gap-2 rounded-xl p-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-accent/10 text-xs font-bold text-brand ring-2 ring-line">
              {user.name
                .split(/\s+/)
                .map((part) => part[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold text-primary">
                {user.name}
              </span>
              <span className="block truncate text-[10px] text-faint">
                {user.email}
              </span>
            </span>
            <span className="mt-1 inline-flex rounded-full bg-elevated px-2 py-0.5 text-[9px] font-semibold capitalize text-muted">
              {user.role}
            </span>
          </div>
          <button
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            className="mt-2 inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-muted transition hover:bg-elevated hover:text-primary"
            onClick={toggleTheme}
            type="button"
          >
            {theme === "dark" ? (
              <Sun className="theme-icon" key="sun" size={15} />
            ) : (
              <Moon className="theme-icon" key="moon" size={15} />
            )}
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button
            className="mt-1 inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-muted transition hover:bg-elevated hover:text-primary"
            onClick={onLogout}
            type="button"
          >
            <LogOut size={15} />
            Log out
          </button>
        </div>
      </aside>
    </>
  );
}

function SectionHeading({ title, action, onAction }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 className="text-[15px] font-bold tracking-tight text-primary">
        {title}
      </h2>
      {action && (
        <button
          className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-brand transition hover:text-brand"
          onClick={onAction}
        >
          {action} <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
}

function EventCard({ event }) {
  const date = formatIndiaEventDate(event.starts_at);
  return (
    <article className="flex gap-4 rounded-2xl border border-line/80 bg-surface p-4 transition hover:-translate-y-0.5 hover:border-line hover:shadow-md ">
      <div className="flex h-[58px] w-[54px] shrink-0 flex-col items-center justify-center rounded-xl bg-brand-accent/10 text-brand">
        <span className="font-display text-[19px] font-bold leading-none">{date.day}</span>
        <span className="mt-1 text-[9px] font-bold tracking-[0.12em]">
          {date.month}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-brand">{event.category}</span>
        <h3 className="mt-1 truncate text-[13px] font-semibold text-primary">
          {event.title}
        </h3>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-faint">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={12} /> {formatIndiaTime(event.starts_at)}{event.ends_at ? ` – ${formatIndiaTime(event.ends_at)}` : ''}
          </span>
          {event.venue && <span className="inline-flex items-center gap-1"><MapPin size={12} />{event.venue}</span>}
        </div>
      </div>
    </article>
  );
}

function AnnouncementRow({ announcement }) {
  return (
    <article className="flex gap-3.5 border-b border-line py-4 last:border-b-0 last:pb-0 first:pt-0">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand">
        <Megaphone aria-hidden="true" size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-faint">{announcement.category.replace('_', ' ')}</span>
        <h3 className="mt-1 text-[12px] font-semibold leading-relaxed text-primary">
          {announcement.title}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-muted">{announcement.body}</p>
        <p className="mt-1.5 text-[10px] text-faint">{announcement.author_name} · {relativeTimeInIndia(announcement.created_at)}</p>
      </div>
      <ArrowRight size={15} className="mt-4 shrink-0 text-faint" />
    </article>
  );
}

function Dashboard({ searchTerm, onNavigate, user }) {
  const [dashboardEvents, setDashboardEvents] = useState([]);
  const [dashboardAnnouncements, setDashboardAnnouncements] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [announcementsError, setAnnouncementsError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest('/events?upcoming=true&limit=3', { signal: controller.signal })
      .then((result) => { if (active) setDashboardEvents(result); })
      .catch((error) => { if (active && error.name !== 'AbortError') setEventsError(true); })
      .finally(() => { if (active) setEventsLoading(false); });
    apiRequest('/announcements?limit=3', { signal: controller.signal })
      .then((result) => { if (active) setDashboardAnnouncements(result); })
      .catch((error) => { if (active && error.name !== 'AbortError') setAnnouncementsError(true); })
      .finally(() => { if (active) setAnnouncementsLoading(false); });
    return () => { active = false; controller.abort(); };
  }, []);

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const visibleLinks = quickLinks.filter((link) =>
    `${link.label} ${link.detail}`.toLowerCase().includes(normalizedSearch),
  );
  const visibleEvents = dashboardEvents.filter((event) =>
    `${event.title} ${event.category} ${event.venue || ''}`
      .toLowerCase()
      .includes(normalizedSearch),
  );
  const visibleAnnouncements = dashboardAnnouncements.filter((announcement) =>
    `${announcement.title} ${announcement.category}`
      .toLowerCase()
      .includes(normalizedSearch),
  );

  return (
    <>
      <section className="dashboard-hero page-enter mb-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-semibold text-faint">{new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date())}</p>
            <h1 className="text-[27px] font-bold tracking-[-0.04em] text-primary sm:text-[30px]">
              Welcome, {user.name.split(/\s+/)[0]}
            </h1>
            <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted">
              Your campus, connected. Explore everything happening around you.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[11px] font-medium text-muted shadow-sm ">
            <span className="h-2 w-2 rounded-full bg-status-available" />
            Fall semester 2024
            <ChevronDown size={14} className="text-faint" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {visibleLinks.map(({ label, detail, icon: Icon, color, page }) => (
            <button
              key={label}
              className="group flex items-center gap-3 rounded-2xl border border-line/80 bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md "
              onClick={() => onNavigate(page)}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  color === "purple"
                    ? "bg-brand-accent/10 text-brand"
                    : color === "orange"
                      ? "bg-status-class/10 text-status-class"
                      : color === "green"
                        ? "bg-status-available/10 text-status-available"
                        : "bg-brand-accent/10 text-brand"
                }`}
              >
                <Icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-primary">
                  {label}
                </span>
                <span className="mt-1 block truncate text-[10px] text-faint">
                  {detail}
                </span>
              </span>
              <ArrowUpRight
                size={15}
                className="text-faint transition group-hover:text-brand"
              />
            </button>
          ))}
          {normalizedSearch && visibleLinks.length === 0 && (
            <p className="py-3 text-xs text-faint sm:col-span-2 xl:col-span-4">
              No quick links match “{searchTerm}”.
            </p>
          )}
        </div>
      </section>

      <section className="mb-8">
        <SectionHeading
          title="Your campus at a glance"
          action="Explore campus"
          onAction={() => onNavigate("Campus Map")}
        />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={Building2}
            label="Campus buildings"
            value="28"
            note="Across 3 campuses"
            trend="blue"
          />
          <StatCard
            icon={Users}
            label="Faculty members"
            value="240+"
            note="Ready to help"
            trend="purple"
          />
          <StatCard
            icon={CalendarDays}
            label="Events this week"
            value="12"
            note="4 happening today"
            trend="orange"
          />
          <StatCard
            icon={Check}
            label="Campus services"
            value="16"
            note="Here when you need them"
            trend="green"
          />
        </div>
      </section>

      <div className="grid items-start gap-8 xl:grid-cols-[1.25fr_0.85fr]">
        <section>
          <SectionHeading
            title="Upcoming events"
            action="View all events"
            onAction={() => onNavigate("Events")}
          />
          <div className="space-y-3">
            {eventsLoading && [1, 2, 3].map((key) => <div aria-hidden="true" className="skeleton-shimmer h-24 rounded-2xl" key={key} />)}
            {eventsError && <p className="text-xs text-status-unavailable" role="alert">Events could not be loaded.</p>}
            {visibleEvents.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
            {!eventsLoading && !eventsError && visibleEvents.length === 0 && (
              <EmptySearch searchTerm={searchTerm} section="events" />
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-line/80 bg-surface p-5 shadow-sm ">
          <SectionHeading
            title="Latest announcements"
            action="See all"
            onAction={() => onNavigate("Announcements")}
          />
          <div>
            {announcementsLoading && [1, 2, 3].map((key) => <div aria-hidden="true" className="skeleton-shimmer mb-3 h-16 rounded-xl" key={key} />)}
            {announcementsError && <p className="text-xs text-status-unavailable" role="alert">Announcements could not be loaded.</p>}
            {visibleAnnouncements.map((announcement) => (
              <AnnouncementRow
                key={announcement.id}
                announcement={announcement}
              />
            ))}
            {!announcementsLoading && !announcementsError && visibleAnnouncements.length === 0 && (
              <EmptySearch searchTerm={searchTerm} section="announcements" />
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function StatCard({ icon: Icon, label, value, note, trend }) {
  return (
    <article className="rounded-2xl border border-line/80 bg-surface p-4 shadow-sm ">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-muted">{label}</span>
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-lg ${
            trend === "purple"
              ? "bg-brand-accent/10 text-brand"
              : trend === "orange"
                ? "bg-status-class/10 text-status-class"
                : trend === "green"
                  ? "bg-status-available/10 text-status-available"
                  : "bg-brand-accent/10 text-brand"
          }`}
        >
          <Icon size={14} />
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <span className="metric-number text-[25px] font-bold leading-none tracking-tight text-primary">
          {value}
        </span>
        <span className="inline-flex items-center gap-1 text-[9px] font-medium text-faint">
          {trend === "orange" ? (
            <ArrowDownRight size={12} />
          ) : (
            <ArrowUpRight size={12} className="text-status-available" />
          )}
          {note}
        </span>
      </div>
    </article>
  );
}

function EmptySearch({ searchTerm, section }) {
  if (!searchTerm.trim()) return null;

  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-8 text-center text-xs text-faint">
      No {section} match “{searchTerm}”.
    </div>
  );
}

function PlaceholderPage({ page }) {
  const pageInfo = {
    "Campus Map": {
      icon: Compass,
      eyebrow: "EXPLORE YOUR SURROUNDINGS",
      description:
        "Discover buildings, services, and places across campus. The interactive campus map is coming soon.",
      badge: "Map experience coming soon",
      color: "blue",
    },
    Settings: {
      icon: Settings,
      eyebrow: "MAKE IT YOURS",
      description:
        "Your preferences and account details will live here. Settings are coming soon.",
      badge: "Settings coming soon",
      color: "blue",
    },
  };
  const { icon: Icon, eyebrow, description, badge, color } = pageInfo[page];

  return (
    <div className="page-enter mx-auto flex min-h-[65vh] max-w-3xl items-center justify-center">
      <div className="w-full rounded-3xl border border-line/80 bg-surface px-6 py-12 text-center shadow-sm sm:px-12">
        <span
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            color === "purple"
              ? "bg-brand-accent/10 text-brand"
              : color === "orange"
                ? "bg-status-class/10 text-status-class"
                : color === "green"
                  ? "bg-status-available/10 text-status-available"
                  : "bg-brand-accent/10 text-brand"
          }`}
        >
          <Icon size={25} />
        </span>
        <p className="mt-6 text-[10px] font-bold tracking-[0.16em] text-faint">
          {eyebrow}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-primary">
          {page}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted">
          {description}
        </p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-elevated px-3.5 py-2 text-[11px] font-medium text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          {badge}
        </span>
      </div>
    </div>
  );
}

function App() {
  const { user, loading, logout } = useAuth();
  const [activePage, setActivePage] = useState("Dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [pendingMapDestination, setPendingMapDestination] = useState(null);
  const [mapNavigationBanner, setMapNavigationBanner] = useState(null);
  const [pendingMessageConversationId, setPendingMessageConversationId] = useState(null);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [simulatedAt, setSimulatedAt] = useState("");
  const userId = user?.id;
  const userRole = user?.role;

  const refreshUnreadCount = useCallback(async () => {
    if (!userId || !["student", "faculty"].includes(userRole)) return;
    if (document.visibilityState !== "visible") return;
    try {
      const result = await apiRequest("/messages/unread-count");
      setUnreadMessageCount(Number(result.unread_count) || 0);
    } catch {
      // Keep the last known count until the next poll succeeds.
    }
  }, [userId, userRole]);

  useEffect(() => {
    if (!userId) return undefined;
    const initialRefresh = window.setTimeout(() => void refreshUnreadCount(), 0);
    const interval = window.setInterval(refreshUnreadCount, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refreshUnreadCount();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshUnreadCount, userId]);

  const navigateTo = (page) => {
    setActivePage(page);
    setSearchTerm("");
    setIsSidebarOpen(false);
  };

  const navigateToFacultyLocation = (destination) => {
    if (!destination) {
      setPendingMapDestination(null);
      setMapNavigationBanner(null);
      navigateTo("Campus Map");
      return;
    }

    setPendingMapDestination(destination);
    setMapNavigationBanner(destination);
    navigateTo("Campus Map");
  };

  const openFacultyConversation = async (facultyId) => {
    const conversation = await apiRequest("/conversations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ facultyId }),
    });
    setPendingMessageConversationId(conversation.id);
    navigateTo("Messages");
  };

  const consumePendingMessageConversation = useCallback(() => {
    setPendingMessageConversationId(null);
  }, []);

  const handleLogout = () => {
    setUnreadMessageCount(0);
    setSimulatedAt("");
    logout();
  };

  if (loading) {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-app text-sm text-muted"
        role="status"
      >
        Checking your session...
      </main>
    );
  }
  if (!user) return <Login />;

  return (
    <div className="min-h-screen bg-app text-primary">
      <Sidebar
        activePage={activePage}
        onNavigate={navigateTo}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        user={user}
        onLogout={handleLogout}
        unreadCount={userRole === "student" || userRole === "faculty" ? unreadMessageCount : 0}
      />

      <main className="min-h-screen lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center gap-3 border-b border-line/80 bg-surface/90 px-4 backdrop-blur-md sm:px-7 lg:px-10">
          <button
            aria-label="Open navigation menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line text-muted hover:bg-elevated lg:hidden"
            onClick={() => setIsSidebarOpen(true)}
          >
            <Menu size={18} />
          </button>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-4">
            <div className="hidden items-center gap-2 text-[11px] text-faint sm:flex">
              <span>Workspace</span>
              <span className="text-faint">/</span>
              <span className="font-semibold text-primary">{activePage}</span>
            </div>
            <label className="relative ml-auto block w-full max-w-[340px]">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                aria-label="Search campus information"
                className="h-9 w-full rounded-xl border border-line bg-elevated pl-10 pr-16 text-xs text-primary outline-none transition placeholder:text-faint focus:border-brand-accent focus:bg-surface focus:ring-4 focus:ring-brand"
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search campus, events..."
                type="search"
                value={searchTerm}
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[9px] font-medium text-faint sm:block">
                ⌘ K
              </span>
            </label>
          </div>
        </header>

        <div className="page-enter mx-auto max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          {activePage === "Dashboard" ? (
            <Dashboard
              searchTerm={searchTerm}
              onNavigate={navigateTo}
              user={user}
            />
          ) : activePage === "Campus Map" ? (
            <CampusMap
              initialDestination={pendingMapDestination}
              mapNavigationBanner={mapNavigationBanner}
              onInitialDestinationConsumed={() => setPendingMapDestination(null)}
              onClearNavigationBanner={() => setMapNavigationBanner(null)}
            />
          ) : activePage === "Faculty" ? (
            <Faculty
              onNavigate={navigateToFacultyLocation}
              onOpenMessages={openFacultyConversation}
              simulatedAt={simulatedAt}
              setSimulatedAt={setSimulatedAt}
            />
          ) : activePage === "Assistant" ? (
            <Assistant simulatedAt={simulatedAt} />
          ) : activePage === "Messages" ? (
            <Messages
              initialConversationId={pendingMessageConversationId}
              onInitialConversationConsumed={consumePendingMessageConversation}
              onNavigate={navigateTo}
              refreshUnreadCount={refreshUnreadCount}
            />
          ) : activePage === "Events" ? (
            <Events onNavigate={navigateTo} user={user} />
          ) : activePage === "Announcements" ? (
            <Announcements user={user} />
          ) : (
            <PlaceholderPage page={activePage} />
          )}
          {activePage !== "Assistant" && <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-line/80 py-5 text-[10px] text-faint">
            <span>© 2024 Campus Connect</span>
            <span className="inline-flex items-center gap-1.5">
              Made for your campus <span className="text-brand">●</span>
            </span>
          </footer>}
        </div>
      </main>
    </div>
  );
}

export default App;
