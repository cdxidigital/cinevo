import * as Dialog from "@radix-ui/react-dialog";
import {
  Bell,
  Bookmark,
  ChevronRight,
  Clapperboard,
  Home,
  Library,
  Menu,
  Plus,
  Search,
  Server,
  Settings2,
  Share2,
  Sparkles,
  Tv,
  Wrench,
  X,
  MonitorSmartphone,
  CircleHelp,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useCinevo, type Room, type SourceFilter } from "@/lib/cinevo-store";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { ArtworkSync } from "./artwork-sync";
import { AccountLibraries } from "./account-libraries";
import { AuthSlot, UsernameGate } from "./account";

const NAV: { id: Room; label: string; icon: typeof Home }[] = [
  { id: "stage", label: "Home", icon: Home },
  { id: "movies", label: "Movies", icon: Clapperboard },
  { id: "shows", label: "TV Shows", icon: Tv },
  { id: "saved", label: "My List", icon: Bookmark },
  { id: "browse", label: "Library", icon: Library },
];

export function LibrarySwitch() {
  const sources = useCinevo((s) => s.sources);
  const active = useCinevo((s) => s.activeSourceId);
  const filter = useCinevo((s) => s.sourceFilter);
  const setActive = useCinevo((s) => s.setActiveSource);
  const setFilter = useCinevo((s) => s.setSourceFilter);
  const preview = useCinevo((s) => s.previewHouse);
  if (preview || (!sources.length && filter === "all" && active === "all")) return null;
  const kinds = [...new Set(sources.map((s) => s.kind))];
  const labels = { folder: "Folders", plex: "Plex", jellyfin: "Jellyfin", shared: "Shared" };
  const value = filter !== "all" ? "kind:" + filter : active;
  return (
    <label className="source-select">
      <Library size={17} />
      <select
        aria-label="Choose library"
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          setFilter(next.startsWith("kind:") ? (next.slice(5) as SourceFilter) : "all");
          setActive(next.startsWith("kind:") ? "all" : next);
        }}
      >
        <option value="all">All libraries</option>
        {kinds.length > 1 && (
          <optgroup label="By service">
            {kinds.map((k) => (
              <option key={k} value={"kind:" + k}>
                {labels[k]}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Sources">
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}

export function Shell({
  children,
  overlays,
}: {
  children: React.ReactNode;
  overlays?: React.ReactNode;
}) {
  const room = useCinevo((s) => s.room);
  const setSearchOpen = useCinevo((s) => s.setSearchOpen);
  const setSettingsOpen = useCinevo((s) => s.setSettingsOpen);
  const setCoreOpen = useCinevo((s) => s.setCoreOpen);
  const setNoticesOpen = useCinevo((s) => s.setNoticesOpen);
  const unread = useCinevo((s) => s.notices.filter((n) => !n.readAt).length);
  const night = useCinevo((s) => s.prefs.nightMode);
  const zen = useCinevo((s) => s.prefs.zenMode);
  const fullScreen = useCinevo((s) => !!s.playingId && s.playerDock === "full");
  const party = useCinevo((s) => s.party);
  const endParty = useCinevo((s) => s.endParty);
  const [drawer, setDrawer] = useState(false);
  const hydrated = useCinevo((s) => s.hydrated);
  const noteVisit = useCinevo((s) => s.noteVisit);
  const gamification = useCinevo((s) => s.prefs.gamification);
  const previewHouse = useCinevo((s) => s.previewHouse);
  const leavePreview = useCinevo((s) => s.leavePreview);
  const nodeOffline = useCinevo((s) => s.nodeOffline);
  const nodeUrl = useCinevo((s) => s.nodeUrl);
  const nodeToken = useCinevo((s) => s.nodeToken);
  const setNodeOffline = useCinevo((s) => s.setNodeOffline);

  useEffect(() => {
    if (hydrated && gamification) noteVisit();
  }, [hydrated, noteVisit, gamification]);

  useEffect(() => {
    if (!nodeToken || !nodeUrl) {
      setNodeOffline(false);
      return;
    }
    let stop = false;
    const ping = () => {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2500);
      void fetch(`${nodeUrl.replace(/\/$/, "")}/v1/status`, { signal: ctrl.signal })
        .then((res) => {
          if (!stop) setNodeOffline(!res.ok);
        })
        .catch(() => {
          if (!stop) setNodeOffline(true);
        })
        .finally(() => window.clearTimeout(timer));
    };
    ping();
    const id = window.setInterval(ping, 30000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [nodeUrl, nodeToken, setNodeOffline]);

  const hasPanel = useCinevo(
    (s) => !!(s.selectedId || s.coreOpen || s.settingsOpen || s.noticesOpen || s.searchOpen),
  );
  const [scrolled, setScrolled] = useState(false);
  const go = (id: Room) => {
    if (previewHouse && id === "sidebar") leavePreview();
    setDrawer(false);
    useCinevo.setState({
      room: id,
      selectedId: null,
      coreOpen: false,
      settingsOpen: false,
      searchOpen: false,
      noticesOpen: false,
      libraryQuery: "",
    });
    setScrolled(false);
    document.getElementById("viewing-room")?.scrollTo(0, 0);
  };
  useEffect(() => setScrolled(false), [room]);
  const navigation = (
    <nav className="screen-tabs" aria-label="Main">
      {NAV.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={room === id && !hasPanel ? "page" : undefined}
          onClick={() => go(id)}
        >
          <Icon size={21} />
          {label}
        </button>
      ))}
    </nav>
  );

  return (
    <div className={cn("cinevo-house", "cinema-app", night && "cinevo-night", zen && "cinevo-zen")}>
      <header
        className="screen-nav"
        hidden={fullScreen}
        data-solid={scrolled || room !== "stage" || hasPanel || nodeOffline}
      >
        <button
          type="button"
          onClick={() => go("stage")}
          className="screen-logo"
          aria-label="CINEVO home"
        >
          <Logo size="sm" tagline={false} />
        </button>
        {navigation}
        <div className="screen-tools">
          {previewHouse && (
            <button
              className="preview-flag"
              type="button"
              title="Leave preview and connect a library"
              onClick={() => go("sidebar")}
            >
              Preview <X size={14} />
            </button>
          )}
          <button
            type="button"
            className="screen-icon"
            aria-label="Search"
            title="Search (/)"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={22} />
          </button>
          <Link
            className="screen-icon remote-link"
            to="/remote"
            aria-label="Remote control"
            title="Remote control"
          >
            <MonitorSmartphone size={21} />
          </Link>
          <button
            type="button"
            className="screen-icon alerts-link"
            aria-label={unread ? unread + " unread notices" : "Notices"}
            onClick={() => setNoticesOpen(true)}
          >
            <Bell size={21} />
            {!!unread && <i />}
          </button>
          <AuthSlot className="screen-user" />
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger className="screen-icon" aria-label="Open menu">
              <Menu size={23} />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="cinema-scrim" />
              <Dialog.Content aria-describedby={undefined} className="cinema-menu">
                <div className="menu-title">
                  <Dialog.Title>Menu</Dialog.Title>
                  <Dialog.Close className="screen-icon" aria-label="Close menu">
                    <X />
                  </Dialog.Close>
                </div>
                <LibrarySwitch />
                <div className="menu-links" onClick={() => setDrawer(false)}>
                  <button onClick={() => go("sidebar")}>
                    <Plus /> {previewHouse ? "Leave preview & add library" : "Add library"}
                  </button>
                  <button onClick={() => setCoreOpen(true, "libraries")}>
                    <Server />
                    Manage libraries
                  </button>
                  <button onClick={() => setCoreOpen(true, "ai")}>
                    <Sparkles />
                    Ask CINEVO
                  </button>
                  <button onClick={() => setCoreOpen(true, "sharing")}>
                    <Share2 />
                    Sharing
                  </button>
                  <button onClick={() => go("tools")}>
                    <Wrench />
                    Tools & collections
                  </button>
                  <Link to="/remote">
                    <MonitorSmartphone />
                    Remote control
                  </Link>
                  {party && (
                    <button onClick={endParty}>End session with {party.with || "guest"}</button>
                  )}
                  <button onClick={() => setNoticesOpen(true)}>
                    <Bell />
                    Notices {unread || ""}
                  </button>
                  <button onClick={() => setSettingsOpen(true)}>
                    <Settings2 />
                    Account & settings
                  </button>
                  <Link to="/help">
                    <CircleHelp />
                    Help
                  </Link>
                  <Link to="/">
                    CINEVO website <ChevronRight />
                  </Link>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </header>
      <main
        key={room}
        id="viewing-room"
        className="viewing-room"
        inert={fullScreen}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 24)}
      >
        {nodeOffline && !previewHouse && (
          <p className="server-notice" role="status">
            Server offline. Previously loaded titles are still visible.
          </p>
        )}
        {children}
      </main>
      <ArtworkSync />
      <AccountLibraries />
      {overlays}
      <UsernameGate />
    </div>
  );
}
