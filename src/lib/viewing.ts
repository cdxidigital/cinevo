import type { Title } from "./catalog";
import type { PlayLog } from "./house-tools";
import { episodeMark, onDeck, organizeLibrary } from "./plex-shelf.ts";
import { isGenericArt } from "./library.ts";

export function measuredRuntime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return Math.max(1, Math.floor(seconds)) + "s";
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + "h" + (minutes % 60 ? " " + (minutes % 60) + "m" : "") : minutes + "m";
}

export function minutesOf(runtime: string) {
  if (/[~+]/.test(runtime)) return 0;
  if (/^\d+s$/.test(runtime)) return Number.parseInt(runtime, 10) / 60;
  const hours = /(\d+)\s*h/i.exec(runtime);
  const mins = /(\d+)\s*m/i.exec(runtime);
  if (hours || mins) return Number(hours?.[1] || 0) * 60 + Number(mins?.[1] || 0);
  return /^\d+$/.test(runtime.trim()) ? Number(runtime) : 0;
}

export function remaining(runtime: string, percent: number) {
  if (!inProgress(percent)) return "";
  const duration = minutesOf(runtime);
  if (!duration) return Math.floor(percent) + "% watched";
  if (duration < 1) return Math.ceil((duration * 60 * (100 - percent)) / 100) + "s left";
  const mins = Math.ceil((duration * (100 - percent)) / 100);
  const parts = [mins >= 60 && Math.floor(mins / 60) + "h", mins % 60 && (mins % 60) + "m"];
  return parts.filter(Boolean).join(" ") + " left";
}

export function inProgress(percent = 0) {
  return percent > 0 && percent < 100;
}

export function nameAndEpisode(title: Title) {
  const mark = episodeMark(title);
  return {
    name: mark?.show || title.title,
    episode: mark ? "S" + mark.season + " E" + mark.episode : "",
    episodeTitle: mark?.name,
  };
}

export function backdrop(title: Title) {
  const still = !isGenericArt(title.still) && title.still;
  const poster = !isGenericArt(title.poster) && !title.poster.startsWith("data:") && title.poster;
  return still || poster || "/stills/theater.jpg";
}

// Limit each series to one discovery card, including when the first available episode isn't S01E01.
// Explicitly queued and partially watched titles retain their exact episode IDs.
export function viewingRows(
  pool: Title[],
  progress: Record<string, number>,
  plays: PlayLog[],
  tonight: string[],
) {
  const titles = new Map(pool.map((t) => [t.id, t]));
  const lastPlay = new Map<string, number>();
  for (const play of plays)
    lastPlay.set(play.titleId, Math.max(play.at, lastPlay.get(play.titleId) ?? 0));
  const resume = pool
    .filter((t) => inProgress(progress[t.id]))
    .sort((a, b) => (lastPlay.get(b.id) ?? 0) - (lastPlay.get(a.id) ?? 0));
  const queue = tonight.map((id) => titles.get(id)).filter((t): t is Title => Boolean(t));
  const { movies, shows } = organizeLibrary(pool);
  const next = onDeck(shows, progress).filter((t) => !inProgress(progress[t.id]));
  const showPicks = shows.map((show) => {
    const episode =
      show.episodes.find((t) => inProgress(progress[t.id])) ??
      show.episodes.find((t) => (progress[t.id] || 0) < 90) ??
      show.episodes[0];
    return { ...episode, poster: show.poster || episode.poster };
  });
  const newest = (a: Title, b: Title) => (b.addedAt || "").localeCompare(a.addedAt || "");
  const busy = new Set([...resume, ...queue].map((t) => t.id));
  const nextUp = next.filter((t) => !busy.has(t.id));
  for (const episode of nextUp) busy.add(episode.id);
  const added = (items: Title[]) =>
    items
      .filter((t) => !busy.has(t.id))
      .sort(newest)
      .slice(0, 18);
  const featured: Title[] = [];
  const seen = new Set<string>();
  const candidates = [...movies, ...showPicks].sort(
    (a, b) =>
      Number(isGenericArt(a.still)) - Number(isGenericArt(b.still)) ||
      Number(!!progress[a.id]) - Number(!!progress[b.id]) ||
      b.rating - a.rating ||
      newest(a, b),
  );
  for (const item of [...queue, ...candidates]) {
    const key = (item.sourceLabel || "") + "/" + nameAndEpisode(item).name;
    if (seen.has(key)) continue;
    seen.add(key);
    featured.push(item);
    if (featured.length === 5) break;
  }
  return {
    resume,
    queue: queue.filter((t) => !inProgress(progress[t.id])),
    next: nextUp,
    movies: added(movies),
    shows: added(showPicks),
    featured,
  };
}
