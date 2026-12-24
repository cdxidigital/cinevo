import {
  ChevronLeft,
  Folder,
  Library,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, useRef } from "react";
import { MOODS, filterCatalog, genresIn, type Title } from "@/lib/catalog";
import { useCinevo, type LibrarySort, type LibraryView, type Room } from "@/lib/cinevo-store";
import { Spotlight } from "./spotlight";
import { LibrarySwitch } from "./shell";
import { inProgress, minutesOf, viewingRows } from "@/lib/viewing";
import { mostPlayed, tasteFrom } from "@/lib/house-tools";
import { useLibrary } from "@/lib/use-library";
import {
  findFolder,
  folderOf,
  mapFolderNetwork,
  titlesInFolder,
  type FolderBranch,
} from "@/lib/folder-map";
import { isGenericArt } from "@/lib/library";
import {
  episodeLabel,
  episodeMark,
  onDeck,
  organizeLibrary,
  sortShows,
  type PlexShow,
} from "@/lib/plex-shelf";
import { HouseCard, Onboarding } from "./onboarding";
import { Rail, CoverImg, LibraryBoard, SeenBar } from "./poster";
import { AddLibrary } from "./add-library";
import { ToolsRoom } from "./tools-room";
import { nextMark, personalBadges, watchStreak } from "@/lib/milestones";
import { CoreModal, Detail, NoticesOverlay, SearchOverlay, SettingsModal } from "./overlays";

function branchIds(node: FolderBranch): string[] {
  return [...node.titleIds, ...node.children.flatMap(branchIds)];
}

function postersFor(node: FolderBranch, titles: Title[]) {
  const wanted = new Set(branchIds(node));
  const found: string[] = [];
  for (const title of titles) {
    if (!wanted.has(title.id)) continue;
    const art = !isGenericArt(title.showPoster)
      ? title.showPoster
      : !isGenericArt(title.poster)
        ? title.poster
        : "";
    if (!art || found.includes(art)) continue;
    found.push(art);
    if (found.length === 4) break;
  }
  return found;
}

function FolderPosters({ sources }: { sources: string[] }) {
  const [broken, setBroken] = useState<string[]>([]);
  const live = sources.filter((src) => !broken.includes(src));
  return (
    <span className={`folder-card__art is-${Math.min(live.length, 4) || 0}`}>
      {live.length ? (
        live.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            onError={() => setBroken((list) => (list.includes(src) ? list : [...list, src]))}
          />
        ))
      ) : (
        <Folder size={28} />
      )}
      <i className="folder-card__badge" aria-hidden="true">
        <Folder size={14} />
      </i>
    </span>
  );
}

function titlesHere(titles: Title[], path: string) {
  return titles.filter((title) => {
    const folder = folderOf(title);
    const full = folder ? `${title.sourceLabel || "Library"}/${folder}` : "";
    if (!path) return !folder;
    return full === path;
  });
}

function FolderBrowser({
  titles,
  extras,
  path,
  onOpen,
}: {
  titles: Title[];
  extras: { sourceLabel: string; folders?: string[] }[];
  path: string;
  onOpen: (path: string) => void;
}) {
  const trees = useMemo(() => mapFolderNetwork(titles, extras), [titles, extras]);
  const current = path ? findFolder(trees, path) : null;
  const nodes = current ? current.children : trees;
  const here = titlesHere(titles, path);
  const crumbs = path.split("/").filter(Boolean);
  if (!trees.length && !here.length) {
    return (
      <p className="library-empty">
        No folders in this library yet. Titles will appear here once a scan records their path.
      </p>
    );
  }
  return (
    <div className="folder-view">
      <div className="house-sources" role="navigation" aria-label="Folder path">
        <button
          type="button"
          className={path ? "house-chip" : "house-chip is-on"}
          onClick={() => onOpen("")}
        >
          <Folder size={14} /> Folders
        </button>
        {crumbs.map((crumb, index) => {
          const next = crumbs.slice(0, index + 1).join("/");
          return (
            <button
              key={next}
              type="button"
              className={next === path ? "house-chip is-on" : "house-chip"}
              onClick={() => onOpen(next)}
            >
              {crumb}
            </button>
          );
        })}
      </div>
      {nodes.length ? (
        <div className="folder-grid">
          {nodes.map((node) => (
            <button
              key={node.path}
              type="button"
              className="folder-card"
              onClick={() => onOpen(node.path)}
            >
              <FolderPosters sources={postersFor(node, titles)} />
              <span className="folder-card__copy">
                <b>{node.name}</b>
                <small>
                  {node.count} {node.count === 1 ? "title" : "titles"}
                  {node.children.length
                    ? ` · ${node.children.length} ${node.children.length === 1 ? "folder" : "folders"}`
                    : ""}
                </small>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {here.length ? <LibraryBoard titles={here} /> : null}
    </div>
  );
}

export function StageRoom() {
  const library = useLibrary();
  const progress = useCinevo((s) => s.progress);
  const favorites = useCinevo((s) => s.favorites);
  const tonight = useCinevo((s) => s.tonight);
  const plays = useCinevo((s) => s.plays);
  const collections = useCinevo((s) => s.collections);
  const gamification = useCinevo((s) => s.prefs.gamification);
  const visits = useCinevo((s) => s.house.visits);
  const offlineIds = useCinevo((s) => s.offlineIds);
  const aiConsent = useCinevo((s) => s.aiConsent);
  const preview = useCinevo((s) => s.previewHouse);
  const mood = useCinevo((s) => s.mood);
  const setMood = useCinevo((s) => s.setMood);
  const setRoom = useCinevo((s) => s.setRoom);
  const active = useCinevo((s) => s.activeSourceId !== "all" || s.sourceFilter !== "all");
  const hydrated = useCinevo((s) => s.hydrated);
  const rows = useMemo(
    () => viewingRows(library, progress, plays, tonight),
    [library, progress, plays, tonight],
  );
  const byId = useMemo(() => new Map(library.map((t) => [t.id, t])), [library]);
  const saved = library.filter((t) => favorites.includes(t.id));
  const played = useMemo(
    () =>
      mostPlayed(library, plays, 10)
        .filter((row) => row.count > 1)
        .map((row) => row.title),
    [library, plays],
  );
  const interests = useMemo(
    () => tasteFrom(library, favorites, progress),
    [library, favorites, progress],
  );
  const suggestions = useMemo(() => {
    const weights = new Map(interests.map((item) => [item.genre, item.count]));
    const score = (t: Title) => (t.genres || []).reduce((n, g) => n + (weights.get(g) ?? 0), 0);
    const genres = MOODS.find((m) => m.id === mood)?.genres || [];
    return library
      .filter(
        (t) =>
          !progress[t.id] &&
          (mood === "all"
            ? score(t) > 0 && !favorites.includes(t.id)
            : [t.genre, ...(t.genres || [])].some((genre) => genres.includes(genre))),
      )
      .sort((a, b) => score(b) - score(a))
      .slice(0, 12);
  }, [interests, mood, library, progress, favorites]);
  if (!hydrated)
    return (
      <p className="screen-loading" role="status">
        Opening your library…
      </p>
    );
  if (!library.length && !active) return <Onboarding />;
  if (!library.length)
    return (
      <div className="screen-home">
        <EmptyResults heading="No titles in this source" reset={resetLibrary} />
      </div>
    );
  return (
    <div className="screen-home">
      <Spotlight titles={rows.featured} />
      <div className="home-rows">
        <Rail heading="Continue Watching" titles={rows.resume} wide />
        <Rail heading="Next Episodes" titles={rows.next} wide />
        <Rail heading="Tonight’s Queue" titles={rows.queue} wide />
        <Rail
          heading={preview ? "Preview Movies" : "Recently Added Movies"}
          titles={rows.movies}
          wide={preview}
        />
        <Rail heading="Recently Added TV Shows" titles={rows.shows} />
        <Rail heading="My List" titles={saved} />
        {collections.map((c) => (
          <Rail
            key={c.id}
            heading={c.name}
            titles={c.titleIds.flatMap((id) => byId.get(id) ?? [])}
          />
        ))}
        {preview ? (
          <p className="credits-line">
            Preview library · Films and artwork © Blender Foundation.{" "}
            <a href="/stills/preview/CREDITS.txt" target="_blank" rel="noreferrer">
              Credits & licences
            </a>
          </p>
        ) : (
          <>
            <Rail heading="Most Played" titles={played} />
            {library.length > 4 && (
              <section className="mood-row">
                <div
                  className="mood-options"
                  role="group"
                  aria-label="Filter recommendations by mood"
                >
                  {MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={mood === m.id}
                      onClick={() => setMood(m.id)}
                    >
                      {m.id === "all" ? "For you" : m.label}
                    </button>
                  ))}
                </div>
                <Rail
                  heading={mood === "all" ? "More Like Your Favourites" : "Explore by Mood"}
                  titles={suggestions}
                  empty={
                    mood === "all"
                      ? "Save or watch a title to see similar picks here."
                      : "No unwatched matches. Try another mood."
                  }
                />
              </section>
            )}
            {aiConsent && <PrivateShelves titles={library} />}
            {gamification && (
              <details className="viewing-record">
                <summary>Viewing activity</summary>
                <HouseMarks
                  titles={library}
                  progress={progress}
                  favorites={favorites}
                  offlineIds={offlineIds}
                  plays={plays.length}
                  visits={visits}
                />
                <HouseCard />
              </details>
            )}
          </>
        )}
        <div className="library-footer">
          {!preview && <LibrarySwitch />}
          <button
            type="button"
            className="house-btn house-btn--ghost"
            onClick={() => (preview ? useCinevo.getState().leavePreview() : setRoom("sidebar"))}
          >
            <Plus size={18} />
            Add library
          </button>
        </div>
      </div>
    </div>
  );
}

function resetLibrary() {
  useCinevo.setState({ sourceFilter: "all", activeSourceId: "all", libraryQuery: "" });
}

function EmptyResults({
  heading,
  reset,
  saved = false,
}: {
  heading: string;
  reset?: () => void;
  saved?: boolean;
}) {
  const setRoom = useCinevo((s) => s.setRoom);
  const preview = useCinevo((s) => s.previewHouse);
  const leavePreview = useCinevo((s) => s.leavePreview);
  return (
    <section className="empty-results">
      <Library size={30} />
      <h2>{heading}</h2>
      <p>
        {reset
          ? "Try a different search or clear the filters."
          : saved
            ? "Use the plus button on a title to save it here."
            : preview
              ? "The preview library contains three short films and trailers."
              : "Add a folder or connect a media server to see more titles here."}
      </p>
      <button
        type="button"
        className="house-btn house-btn--play"
        onClick={
          reset ??
          (saved ? () => setRoom("browse") : preview ? leavePreview : () => setRoom("sidebar"))
        }
      >
        {reset ? "Clear filters" : saved ? "Browse library" : "Add library"}
      </button>
    </section>
  );
}

function SavedRoom() {
  const library = useLibrary();
  const favorites = useCinevo((s) => s.favorites);
  const tonight = useCinevo((s) => s.tonight);
  const filtered = useCinevo((s) => s.sourceFilter !== "all" || s.activeSourceId !== "all");
  const map = new Map(library.map((t) => [t.id, t]));
  const titles = favorites.flatMap((id) => map.get(id) ?? []);
  const queue = tonight.flatMap((id) => map.get(id) ?? []);
  return (
    <div className="house-page saved-page">
      <header>
        <h1>My List</h1>
        <LibrarySwitch />
      </header>
      <Rail heading="Tonight’s Queue" titles={queue} wide />
      {titles.length ? (
        <LibraryBoard titles={titles} />
      ) : (
        <EmptyResults
          saved
          heading={filtered ? "No saved titles in this source" : "Save something for later"}
          reset={filtered ? resetLibrary : undefined}
        />
      )}
    </div>
  );
}

function ShowWall({ shows, onOpen }: { shows: PlexShow[]; onOpen: (id: string) => void }) {
  const play = useCinevo((s) => s.play);
  const progress = useCinevo((s) => s.progress);
  if (!shows.length) return null;
  return (
    <div className="poster-grid">
      {shows.map((show) => {
        const next =
          show.episodes.find((t) => inProgress(progress[t.id])) ||
          onDeck([show], progress)[0] ||
          show.episodes[0];
        return (
          <article key={show.id} className="media-tile">
            <div className="tile-frame">
              <button
                type="button"
                className="tile-cover"
                aria-label={"Open " + show.title}
                onClick={() => onOpen(show.id)}
              >
                <CoverImg title={show.title} poster={show.poster} className="tile-art" />
              </button>
              {next && (
                <button
                  className="tile-quick"
                  type="button"
                  onClick={() => play(next.id)}
                  aria-label={(inProgress(progress[next.id]) ? "Resume " : "Play ") + next.title}
                >
                  <Play size={19} fill="currentColor" />
                </button>
              )}
            </div>
            <button type="button" className="series-label" onClick={() => onOpen(show.id)}>
              <b>{show.title}</b>
              <small>
                {show.seasons.length} {show.seasons.length === 1 ? "season" : "seasons"} ·{" "}
                {show.episodes.length} {show.episodes.length === 1 ? "episode" : "episodes"}
              </small>
            </button>
          </article>
        );
      })}
    </div>
  );
}

function ShowFacts({ show }: { show: PlexShow }) {
  const sample = show.episodes;
  const first = (read: (title: Title) => string | undefined) =>
    sample.map(read).find((value) => value && value !== "—" && value !== show.sourceLabel) || "";
  const genres = [...new Set(sample.flatMap((episode) => episode.genres || []))].filter(
    (genre) => genre && genre !== "Plex" && genre !== "Jellyfin" && genre !== show.sourceLabel,
  );
  const cast = [...new Set(sample.flatMap((episode) => episode.cast || []))].slice(0, 6);
  const facts = [
    first((episode) => episode.studio) ? ["Studio", first((episode) => episode.studio)] : null,
    first((episode) => episode.contentRating)
      ? ["Rated", first((episode) => episode.contentRating)]
      : null,
    genres.length ? ["Genres", genres.slice(0, 4).join(", ")] : null,
    first((episode) => episode.director)
      ? ["Director", first((episode) => episode.director)]
      : null,
  ].filter((item): item is [string, string] => Boolean(item));
  if (!facts.length && !cast.length) return null;
  return (
    <div className="show-facts">
      {facts.length ? (
        <ul className="detail-facts">
          {facts.map(([label, value]) => (
            <li key={label}>
              <span>{label}</span>
              <b>{value}</b>
            </li>
          ))}
        </ul>
      ) : null}
      {cast.length ? <p>Cast · {cast.join(", ")}</p> : null}
    </div>
  );
}

function SeasonBrowser({ show, onBack }: { show: PlexShow; onBack: () => void }) {
  const progress = useCinevo((s) => s.progress);
  const play = useCinevo((s) => s.play);
  const openTitle = useCinevo((s) => s.openTitle);
  return (
    <div className="show-seasons">
      <button type="button" className="house-back" onClick={onBack}>
        <ChevronLeft size={16} /> Shows
      </button>
      <header className="show-head">
        <CoverImg title={show.title} poster={show.poster} className="show-head__poster" />
        <div>
          <h2>{show.title}</h2>
          <p className="lede">
            {show.year !== "—" ? `${show.year} · ` : ""}
            {show.seasons.length} {show.seasons.length === 1 ? "season" : "seasons"} ·{" "}
            {show.episodes.length} {show.episodes.length === 1 ? "episode" : "episodes"}
          </p>
          <ShowFacts show={show} />
        </div>
      </header>
      {show.seasons.map((season) => (
        <section key={season.season} className="mt-8">
          <h3 className="rail-heading">Season {season.season}</h3>
          <div className="library-list">
            {season.episodes.map((episode) => {
              const mark = episodeMark(episode);
              return (
                <article key={episode.id} className="library-row">
                  <button
                    type="button"
                    className="library-row__open"
                    onClick={() => openTitle(episode.id)}
                  >
                    <CoverImg
                      title={episode.title}
                      poster={episode.poster}
                      accent={episode.accent}
                      className="library-thumb"
                    />
                    <span>
                      <h3>{mark ? episodeLabel(mark) : episode.title}</h3>
                      <p>{[episode.runtime, episode.genre].filter(Boolean).join(" · ")}</p>
                      <SeenBar id={episode.id} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="house-btn house-btn--play"
                    onClick={() => play(episode.id)}
                  >
                    <Play size={14} fill="currentColor" />{" "}
                    {inProgress(progress[episode.id]) ? "Resume" : "Play"}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function decadeOf(year: string) {
  const value = Number.parseInt(year, 10);
  if (!Number.isFinite(value) || value < 1900) return "";
  return `${Math.floor(value / 10) * 10}s`;
}

function unseen(id: string, progress: Record<string, number>) {
  return (progress[id] ?? 0) < 90;
}

function narrowShow(show: PlexShow, episodes: Title[]): PlexShow {
  const seasons = new Map<number, Title[]>();
  for (const episode of episodes) {
    const season = episodeMark(episode)?.season ?? 1;
    const list = seasons.get(season) || [];
    list.push(episode);
    seasons.set(season, list);
  }
  return {
    ...show,
    episodes,
    seasons: [...seasons.entries()].map(([season, rows]) => ({ season, episodes: rows })),
  };
}

export function BrowseRoom({ kind: initialKind = "all" }: { kind?: "all" | "movie" | "series" }) {
  const [kind, setKind] = useState<"all" | "movie" | "series" | "folders">(initialKind);
  const [genre, setGenre] = useState("All");
  const [folder, setFolder] = useState("");
  const [showId, setShowId] = useState<string | null>(null);
  const [unwatched, setUnwatched] = useState(false);
  const [decade, setDecade] = useState("All");
  const sources = useCinevo((s) => s.sources);
  const progress = useCinevo((s) => s.progress);
  const query = useCinevo((s) => s.libraryQuery);
  const setLibraryQuery = useCinevo((s) => s.setLibraryQuery);
  const sort = useCinevo((s) => s.prefs.librarySort);
  const patchPrefs = useCinevo((s) => s.patchPrefs);
  useEffect(() => {
    setKind(initialKind);
    setGenre("All");
    setDecade("All");
    setShowId(null);
  }, [initialKind]);
  const library = useLibrary();
  const scoped = useMemo(
    () => titlesInFolder(filterCatalog({ genre, query, pool: library }), folder),
    [genre, query, library, folder],
  );
  const shelf = useMemo(() => organizeLibrary(scoped), [scoped]);
  const decades = useMemo(() => {
    const found = new Set<string>();
    for (const title of library) {
      const label = decadeOf(title.year);
      if (label) found.add(label);
    }
    return ["All", ...[...found].sort().reverse()];
  }, [library]);
  const movies = useMemo(() => {
    return shelf.movies.filter((title) => {
      if (decade !== "All" && decadeOf(title.year) !== decade) return false;
      if (unwatched && !unseen(title.id, progress)) return false;
      return true;
    });
  }, [shelf.movies, decade, unwatched, progress]);
  const shows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const next = shelf.shows.flatMap((show) => {
      let episodes = show.episodes;
      if (q && !show.title.toLowerCase().includes(q)) {
        episodes = episodes.filter(
          (episode) => filterCatalog({ query: q, pool: [episode] }).length > 0,
        );
      }
      if (decade !== "All") {
        const inDecade =
          decadeOf(show.year) === decade ||
          episodes.some((episode) => decadeOf(episode.year) === decade);
        if (!inDecade) return [];
      }
      if (unwatched) episodes = episodes.filter((episode) => unseen(episode.id, progress));
      if (!episodes.length) return [];
      return [narrowShow(show, episodes)];
    });
    return sortShows(next, sort);
  }, [shelf.shows, query, decade, unwatched, progress, sort]);
  useEffect(() => {
    setShowId(null);
  }, [folder, genre, kind, query, decade, unwatched]);
  const show = shows.find((item) => item.id === showId) || null;
  const genres = genresIn(library);
  useEffect(() => {
    if (showId) document.getElementById("viewing-room")?.scrollTo(0, 0);
  }, [showId]);
  const [expanded, setExpanded] = useState(false);
  const layout = useCinevo((s) => s.prefs.libraryView);
  const filtered = useCinevo((s) => s.activeSourceId !== "all" || s.sourceFilter !== "all");
  const preview = useCinevo((s) => s.previewHouse);
  const heading =
    initialKind === "movie" ? "Movies" : initialKind === "series" ? "TV Shows" : "Library";
  const empty =
    kind === "movie"
      ? !movies.length
      : kind === "series"
        ? !shows.length
        : !movies.length && !shows.length;
  const filters = Number(unwatched) + Number(genre !== "All") + Number(decade !== "All");
  const clear = () => {
    setUnwatched(false);
    setGenre("All");
    setDecade("All");
    setFolder("");
    setShowId(null);
    resetLibrary();
  };
  const add = () => {
    const state = useCinevo.getState();
    if (preview) state.leavePreview();
    else state.setRoom("sidebar");
  };
  return (
    <div className="house-page catalogue">
      <header className="catalogue-title">
        <h1>{heading}</h1>
        <LibrarySwitch />
        {initialKind === "all" && (
          <button type="button" className="house-btn house-btn--ghost" onClick={add}>
            <Plus size={18} />
            Add library
          </button>
        )}
      </header>
      {!show && (
        <div className="catalogue-controls">
          {initialKind === "all" && (
            <div className="catalogue-type" role="group" aria-label="Browse by">
              {(["all", "movie", "series", "folders"] as const).map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setFolder("");
                  }}
                >
                  {{ all: "All", movie: "Movies", series: "TV Shows", folders: "Folders" }[k]}
                </button>
              ))}
            </div>
          )}
          <div className="catalogue-find">
            <Search size={18} />
            <input
              type="text"
              value={query}
              onChange={(e) => setLibraryQuery(e.target.value)}
              placeholder={"Search " + heading.toLowerCase()}
              aria-label="Search this library"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setLibraryQuery("")}>
                <X size={18} />
              </button>
            )}
          </div>
          <select
            aria-label="Sort library"
            value={sort}
            onChange={(e) => patchPrefs({ librarySort: e.target.value as LibrarySort })}
          >
            <option value="title">Title A–Z</option>
            <option value="year">Year</option>
            <option value="added">Recently added</option>
            <option value="rating">Rating</option>
            <option value="runtime">Duration</option>
          </select>
          <button
            className="filter-btn"
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={16} />
            Filters {filters || ""}
          </button>
        </div>
      )}
      {!show && expanded && (
        <div className="catalogue-filter">
          <select aria-label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
            {genres.map((g) => (
              <option key={g} value={g}>
                {g === "All" ? "All genres" : g}
              </option>
            ))}
          </select>
          <select aria-label="Decade" value={decade} onChange={(e) => setDecade(e.target.value)}>
            {decades.map((d) => (
              <option key={d} value={d}>
                {d === "All" ? "All years" : d}
              </option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={unwatched}
              onChange={(e) => setUnwatched(e.target.checked)}
            />
            Unwatched
          </label>
          {kind !== "series" && (
            <select
              aria-label="Library layout"
              value={layout}
              onChange={(e) => patchPrefs({ libraryView: e.target.value as LibraryView })}
            >
              <option value="grid">Grid</option>
              <option value="list">List</option>
              <option value="hybrid">Hybrid</option>
            </select>
          )}
          <button type="button" onClick={clear}>
            Reset
          </button>
        </div>
      )}
      <div className="catalogue-results">
        {kind === "folders" ? (
          <FolderBrowser
            titles={library.filter((title) => {
              if (query.trim() && !filterCatalog({ query, pool: [title] }).length) return false;
              if (genre !== "All" && !(title.genres || []).includes(genre) && title.genre !== genre)
                return false;
              if (decade !== "All" && decadeOf(title.year) !== decade) return false;
              if (unwatched && !unseen(title.id, progress)) return false;
              return true;
            })}
            extras={sources.map((source) => ({
              sourceLabel: source.name,
              folders: source.folders,
            }))}
            path={folder}
            onOpen={setFolder}
          />
        ) : show && kind !== "movie" ? (
          <SeasonBrowser show={show} onBack={() => setShowId(null)} />
        ) : (
          <>
            {empty && (
              <EmptyResults
                heading={
                  query || filters
                    ? "No matches"
                    : kind === "series"
                      ? "No TV shows yet"
                      : kind === "movie"
                        ? "No movies yet"
                        : "No titles yet"
                }
                reset={query || filters || filtered ? clear : undefined}
              />
            )}
            {kind !== "series" && movies.length ? (
              <section>
                {kind === "all" ? <h2 className="rail-heading">Movies</h2> : null}
                <LibraryBoard titles={movies} toolbar={false} />
              </section>
            ) : null}
            {kind !== "movie" && shows.length ? (
              <section className={kind === "all" ? "mt-10" : undefined}>
                {kind === "all" ? <h2 className="rail-heading">TV Shows</h2> : null}
                <ShowWall shows={shows} onOpen={setShowId} />
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function SidebarRoom() {
  const local = useCinevo((s) => s.localTitles);
  const remote = useCinevo((s) => s.remoteTitles);
  const yours = [...local, ...remote];
  return (
    <div className="house-page house-page--flow">
      <header>
        <h1>Add a library</h1>
        <p className="lede">
          Choose where your movies and shows are stored. You can connect more than one source.
        </p>
      </header>
      <AddLibrary />
      {yours.length ? (
        <div className="mt-10">
          <h2 className="rail-heading">In your library</h2>
          <LibraryBoard titles={yours} />
        </div>
      ) : null}
    </div>
  );
}

function HouseMarks({
  titles,
  progress,
  favorites,
  offlineIds,
  plays,
  visits,
}: {
  titles: Title[];
  progress: Record<string, number>;
  favorites: string[];
  offlineIds: string[];
  plays: number;
  visits: string[];
}) {
  const streak = watchStreak(visits);
  const finished = titles.filter((title) => (progress[title.id] ?? 0) >= 90).length;
  const next = nextMark({ titles, progress, favorites, plays });
  const badges = personalBadges({ titles, progress, favorites, offlineIds, plays });
  if (!streak && !finished && !next && !badges.length) return null;
  return (
    <section className="house-record" aria-label="Your record">
      <p>
        <strong>{streak ? `${streak} evening${streak === 1 ? "" : "s"}` : "Tonight"}</strong>
        <span>{finished} finished</span>
        <span>
          {badges.length} mark{badges.length === 1 ? "" : "s"}
        </span>
      </p>
      {next ? <p>Next · {next.detail}</p> : <p>The house record is complete.</p>}
    </section>
  );
}

function PrivateShelves({ titles }: { titles: Title[] }) {
  const shelves = [
    {
      name: "Under 90 minutes",
      why: "The runtime on the file is ninety minutes or less.",
      rows: titles.filter((title) => {
        const minutes = minutesOf(title.runtime);
        return minutes > 0 && minutes <= 90;
      }),
    },
    {
      name: "Rainy night",
      why: "Drama, noir, or mystery already in this house.",
      rows: titles.filter((title) =>
        /drama|noir|mystery/i.test(`${title.genre} ${(title.genres || []).join(" ")}`),
      ),
    },
  ].filter((shelf) => shelf.rows.length);
  if (!shelves.length) return null;
  return (
    <section aria-label="Private collections">
      {shelves.map((shelf) => (
        <div key={shelf.name}>
          <Rail heading={shelf.name} titles={shelf.rows.slice(0, 12)} />
          <p className="lede">Why this: {shelf.why}</p>
        </div>
      ))}
    </section>
  );
}

export function RoomSwitch({ room }: { room: Room }) {
  const selected = useCinevo((s) => s.selectedId);
  const playing = useCinevo((s) => !!s.playingId && s.playerDock === "full");
  const lastFocus = useRef<HTMLElement | null>(null);
  const covered = Boolean(selected || playing);
  useEffect(() => {
    if (!covered && document.activeElement === document.body && lastFocus.current?.isConnected) {
      lastFocus.current.focus({ preventScroll: true });
    }
  }, [covered]);
  return (
    <>
      <div
        className="room-surface"
        inert={covered}
        onFocusCapture={(event) => {
          lastFocus.current = event.target;
        }}
      >
        <RoomContent room={room} />
      </div>
      {selected && <Detail key={selected} />}
    </>
  );
}

function RoomContent({ room }: { room: Room }) {
  const page = useCinevo((s) =>
    s.searchOpen
      ? "search"
      : s.settingsOpen
        ? "settings"
        : s.noticesOpen
          ? "notices"
          : s.coreOpen
            ? "core"
            : "",
  );
  const sourceKey = useCinevo((s) => s.activeSourceId + "/" + s.sourceFilter);
  const onboarded = useCinevo(
    (s) =>
      s.house.onboarded || !!s.sources.length || !!s.localTitles.length || !!s.remoteTitles.length,
  );
  const hydrated = useCinevo((s) => s.hydrated);
  const playingId = useCinevo((s) => s.playingId);

  useEffect(() => {
    document.getElementById("viewing-room")?.scrollTo(0, 0);
  }, [page, sourceKey]);
  if (page === "search") return <SearchOverlay />;
  if (page === "settings") return <SettingsModal />;
  if (page === "notices") return <NoticesOverlay />;
  if (page === "core") return <CoreModal />;
  if (hydrated && !onboarded && !playingId && room === "stage") return <Onboarding />;
  switch (room) {
    case "saved":
      return <SavedRoom />;
    case "browse":
      return <BrowseRoom key={sourceKey} />;
    case "movies":
      return <BrowseRoom key={sourceKey} kind="movie" />;
    case "shows":
      return <BrowseRoom key={sourceKey} kind="series" />;
    case "sidebar":
      return <SidebarRoom />;
    case "tools":
      return <ToolsRoom />;
    default:
      return <StageRoom />;
  }
}
