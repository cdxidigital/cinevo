import {
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  LayoutGrid,
  LayoutList,
  List,
  ListPlus,
  Play,
  Plus,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { Title } from "@/lib/catalog";
import { coverFor, isGenericArt } from "@/lib/library";
import { useCinevo, type LibrarySort, type LibraryView } from "@/lib/cinevo-store";
import { inProgress, minutesOf, nameAndEpisode, remaining } from "@/lib/viewing";

export function ArtImage({
  src,
  fallback,
  className,
  eager = false,
}: {
  src?: string;
  fallback: string;
  className?: string;
  eager?: boolean;
}) {
  const [current, setCurrent] = useState(src || fallback);
  useEffect(() => setCurrent(src || fallback), [src, fallback]);
  return (
    <img
      src={current}
      alt=""
      className={className}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => {
        if (current !== fallback) setCurrent(fallback);
      }}
    />
  );
}

export const PosterCard = memo(function PosterCard({
  title,
  wide = false,
}: {
  title: Title;
  wide?: boolean;
}) {
  const percent = useCinevo((s) => s.progress[title.id] ?? 0);
  const fav = useCinevo((s) => s.favorites.includes(title.id));
  const openTitle = useCinevo((s) => s.openTitle);
  const play = useCinevo((s) => s.play);
  const toggle = useCinevo((s) => s.toggleFavorite);
  const { name, episode } = nameAndEpisode(title);
  const resume = inProgress(percent);
  const action = (resume ? "Resume " : "Play ") + title.title;
  const info = "Open " + title.title;
  const subtitle = [
    episode || (!wide && title.year !== "—" && title.year),
    wide ? remaining(title.runtime, percent) || title.runtime : title.genre,
  ]
    .filter((s) => s && s !== "—")
    .join(" · ");
  const src = wide && !isGenericArt(title.still) ? title.still : title.poster;
  const open = () => openTitle(title.id);
  const start = () => play(title.id);
  return (
    <article className={cn("media-tile", wide && "landscape")}>
      <div className="tile-frame">
        <button
          type="button"
          onClick={wide ? start : open}
          aria-label={wide ? action : info}
          className="tile-cover"
        >
          <CoverImg title={title.title} poster={src} accent={title.accent} className="tile-art" />
          {wide && (
            <span className="tile-play">
              <Play size={15} fill="currentColor" />
            </span>
          )}
          {wide && <span className="tile-time">{subtitle}</span>}
          {resume && (
            <span className="tile-progress">
              <i style={{ width: percent + "%" }} />
            </span>
          )}
        </button>
        {!wide && (
          <button type="button" aria-label={action} onClick={start} className="tile-quick">
            <Play fill="currentColor" size={19} />
          </button>
        )}
      </div>
      <div className="tile-label">
        <button
          type="button"
          onClick={open}
          title={title.title}
          aria-label={"Details for " + title.title}
        >
          <b>{name}</b>
          {!wide && <small>{subtitle || title.sourceLabel}</small>}
        </button>
        {wide ? (
          <button type="button" aria-label={info} onClick={open}>
            <Info size={17} />
          </button>
        ) : (
          <button
            type="button"
            aria-label={
              (fav ? "Remove " : "Add ") + title.title + (fav ? " from My List" : " to My List")
            }
            onClick={() => toggle(title.id)}
            aria-pressed={fav}
          >
            {fav ? <Check size={19} /> : <Plus size={19} />}
          </button>
        )}
      </div>
    </article>
  );
});

export function Rail({
  heading,
  titles,
  empty,
  wide = false,
}: {
  heading: string;
  titles: Title[];
  empty?: string;
  wide?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [titles.length, wide]);
  const shift = (step: number) => {
    const el = track.current;
    if (!el) return;
    const item =
      (el.children[1] as HTMLElement)?.offsetLeft - (el.children[0] as HTMLElement)?.offsetLeft;
    if (!item) return;
    const page = Math.max(1, Math.floor((el.clientWidth + 8) / item));
    el.scrollBy({
      left: step * page * item,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  if (!titles.length && !empty) return null;
  return (
    <section className="film-row" aria-label={heading}>
      <header>
        <h2>{heading}</h2>
        {(edges.left || edges.right) && (
          <div className="row-switch">
            <button
              type="button"
              aria-label={"Previous in " + heading}
              disabled={!edges.left}
              onClick={() => shift(-1)}
            >
              <ChevronLeft size={21} />
            </button>
            <button
              type="button"
              aria-label={"Next in " + heading}
              disabled={!edges.right}
              onClick={() => shift(1)}
            >
              <ChevronRight size={21} />
            </button>
          </div>
        )}
      </header>
      {titles.length ? (
        <div ref={track} className={cn("film-track", wide && "wide-track")}>
          {titles.map((t) => (
            <PosterCard key={t.id} title={t} wide={wide} />
          ))}
        </div>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

const VIEWS: { id: LibraryView; label: string; icon: typeof LayoutGrid }[] = [
  { id: "grid", label: "Grid", icon: LayoutGrid },
  { id: "list", label: "List", icon: List },
  { id: "hybrid", label: "Hybrid", icon: LayoutList },
];

const SORTS: { id: LibrarySort; label: string }[] = [
  { id: "title", label: "Title" },
  { id: "year", label: "Year" },
  { id: "added", label: "Date added" },
  { id: "rating", label: "Rating" },
  { id: "runtime", label: "Duration" },
];

function sortTitles(titles: Title[], sort: LibrarySort) {
  const copy = [...titles];
  const byTitle = (a: Title, b: Title) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" });
  if (sort === "year")
    copy.sort(
      (a, b) =>
        (Number.parseInt(b.year, 10) || 0) - (Number.parseInt(a.year, 10) || 0) || byTitle(a, b),
    );
  else if (sort === "added")
    copy.sort((a, b) => (b.addedAt || "").localeCompare(a.addedAt || "") || byTitle(a, b));
  else if (sort === "rating")
    copy.sort((a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b));
  else if (sort === "runtime")
    copy.sort((a, b) => minutesOf(b.runtime) - minutesOf(a.runtime) || byTitle(a, b));
  else copy.sort(byTitle);
  return copy;
}

function TitleActions({ title }: { title: Title }) {
  const play = useCinevo((s) => s.play);
  const fav = useCinevo((s) => s.favorites.includes(title.id));
  const toggleFavorite = useCinevo((s) => s.toggleFavorite);
  return (
    <span className="library-actions">
      <button type="button" aria-label={`Play ${title.title}`} onClick={() => play(title.id)}>
        <Play size={15} fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label={fav ? "Remove from My List" : "Add to My List"}
        className={fav ? "is-on" : undefined}
        onClick={() => toggleFavorite(title.id)}
      >
        {fav ? <Check size={15} /> : <ListPlus size={15} />}
      </button>
    </span>
  );
}

export function SeenBar({ id }: { id: string }) {
  const seen = useCinevo((s) => s.progress[id]);
  if (seen == null || seen <= 0) return null;
  return (
    <i className="library-progress">
      <b style={{ width: `${Math.min(100, seen)}%` }} />
    </i>
  );
}

function Thumb({ title, className }: { title: Title; className?: string }) {
  const stored = title.poster;
  const [src, setSrc] = useState(stored && !isGenericArt(stored) ? stored : "");
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
    setSrc(coverFor(title.title, title.accent, stored));
  }, [stored, title.accent, title.id, title.title]);
  if (!src || broken) {
    return (
      <span className={cn("library-thumb library-thumb--empty", className)}>
        {title.title.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className={cn("library-thumb", className)}
      loading="lazy"
      decoding="async"
      onError={() => {
        const made = coverFor(title.title, title.accent);
        if (src !== made) setSrc(made);
        else setBroken(true);
      }}
    />
  );
}

export function CoverImg({
  title,
  poster,
  accent = "violet",
  className,
}: {
  title: string;
  poster?: string;
  accent?: Title["accent"];
  className?: string;
}) {
  const [src, setSrc] = useState(poster && !isGenericArt(poster) ? poster : "");
  useEffect(() => {
    setSrc(coverFor(title, accent, poster));
  }, [accent, poster, title]);
  if (!src) return <span className={cn("poster-fallback", className)}>{title}</span>;
  return (
    <img
      src={src}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => {
        const made = coverFor(title, accent);
        if (src !== made) setSrc(made);
      }}
    />
  );
}

export function LibraryBoard({
  titles,
  empty,
  toolbar = true,
}: {
  titles: Title[];
  empty?: string;
  toolbar?: boolean;
}) {
  const view = useCinevo((s) => s.prefs.libraryView);
  const sort = useCinevo((s) => s.prefs.librarySort);
  const patchPrefs = useCinevo((s) => s.patchPrefs);
  const openTitle = useCinevo((s) => s.openTitle);

  const ordered = useMemo(() => sortTitles(titles, sort), [titles, sort]);

  return (
    <div className="library-board">
      {toolbar && titles.length ? (
        <div className="library-toolbar">
          <p>{titles.length === 1 ? "1 title" : `${titles.length} titles`}</p>
          <div className="library-toolbar__controls">
            <label className="library-sort">
              <span>Sort</span>
              <select
                aria-label="Sort library"
                value={sort}
                onChange={(event) => patchPrefs({ librarySort: event.target.value as LibrarySort })}
              >
                {SORTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="library-views" role="group" aria-label="Library layout">
              {VIEWS.map((item) => {
                const Icon = item.icon;
                const on = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={on ? "is-on" : undefined}
                    aria-pressed={on}
                    onClick={() => patchPrefs({ libraryView: item.id })}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {view === "grid" ? (
        <div className="poster-grid">
          {ordered.map((title) => (
            <PosterCard key={title.id} title={title} />
          ))}
        </div>
      ) : null}

      {view === "list" ? (
        <div className="library-list">
          {ordered.map((title) => (
            <article key={title.id} className="library-row">
              <button
                type="button"
                className="library-row__open"
                onClick={() => openTitle(title.id)}
              >
                <Thumb title={title} />
                <span>
                  <h3>{title.title}</h3>
                  <p>
                    {[
                      title.year,
                      title.kind === "series" ? "Series" : "Movie",
                      title.genre,
                      title.sourceLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <SeenBar id={title.id} />
                </span>
              </button>
              <TitleActions title={title} />
            </article>
          ))}
        </div>
      ) : null}

      {view === "hybrid" ? (
        <div className="library-hybrid">
          {ordered.map((title) => (
            <article key={title.id} className="library-card">
              <button
                type="button"
                aria-label={`Open ${title.title}`}
                onClick={() => openTitle(title.id)}
              >
                <Thumb title={title} className="is-card" />
              </button>
              <div>
                <button
                  type="button"
                  className="library-card__title"
                  onClick={() => openTitle(title.id)}
                >
                  <h3>{title.title}</h3>
                </button>
                <p>
                  {[title.year, title.runtime, title.genre, title.sourceLabel]
                    .filter(Boolean)
                    .join(" · ")}
                  {title.rating > 0 ? ` · ${title.rating.toFixed(1)}` : ""}
                </p>
                {title.synopsis ? <p className="library-card__synopsis">{title.synopsis}</p> : null}
                <SeenBar id={title.id} />
                <TitleActions title={title} />
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {!titles.length && empty ? <p className="library-empty">{empty}</p> : null}
    </div>
  );
}
