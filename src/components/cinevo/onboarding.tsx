import { useMemo, useState } from "react";
import { houseRank, houseStamps } from "@/lib/house-card";
import { organizeLibrary } from "@/lib/plex-shelf";
import { useCinevo } from "@/lib/cinevo-store";

import { Plus, Clapperboard } from "lucide-react";
import { PreviewRow } from "./preview-row";

export function Onboarding() {
  const finish = useCinevo((s) => s.finishOnboarding);
  const enterPreview = useCinevo((s) => s.enterPreview);
  const setRoom = useCinevo((s) => s.setRoom);
  const openTitle = useCinevo((s) => s.openTitle);
  return (
    <div className="first-run">
      <section className="billboard">
        <img className="feature-still" src="/stills/horizon.webp" alt="" fetchPriority="high" />
        <div className="feature-shade" />
        <div className="feature-copy">
          <div className="feature-tag">Welcome to CINEVO</div>
          <h1>Your cinema starts here.</h1>
          <p>
            Connect Plex, Jellyfin or a folder on your device. You can also explore the player with
            three free short films and trailers.
          </p>
          <div className="feature-actions">
            <button
              className="play-now"
              onClick={() => {
                finish();
                setRoom("sidebar");
              }}
            >
              <Plus size={20} />
              Add library
            </button>
            <button onClick={enterPreview}>
              <Clapperboard size={19} />
              Try preview
            </button>
          </div>
        </div>
      </section>
      <PreviewRow
        onSelect={(id) => {
          enterPreview();
          openTitle(id);
        }}
      />
    </div>
  );
}

export function HouseCard() {
  const house = useCinevo((s) => s.house);
  const sources = useCinevo((s) => s.sources.length);
  const plays = useCinevo((s) => s.plays.length);
  const saved = useCinevo((s) => s.favorites.length);
  const progress = useCinevo((s) => s.progress);
  const local = useCinevo((s) => s.localTitles);
  const remote = useCinevo((s) => s.remoteTitles);
  const [open, setOpen] = useState(false);
  const stamps = useMemo(() => {
    const shelf = organizeLibrary([...local, ...remote]);
    const finishedFilms = shelf.movies.filter((title) => (progress[title.id] ?? 0) >= 90).length;
    const finishedEpisodes = shelf.shows
      .flatMap((show) => show.episodes)
      .filter((title) => (progress[title.id] ?? 0) >= 90).length;
    return houseStamps({
      onboarded: house.onboarded,
      libraries: sources,
      plays,
      finishedFilms,
      finishedEpisodes,
      saved,
      visits: house.visits,
      today: new Date().toISOString().slice(0, 10),
    });
  }, [progress, house.onboarded, house.visits, sources, plays, saved, local, remote]);
  const earned = stamps.filter((stamp) => stamp.earned);
  const rank = houseRank(earned.length);
  return (
    <section className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-4">
      <button
        type="button"
        className="flex w-full items-baseline justify-between gap-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span>
          <b className="block font-ui text-sm tracking-[0.12em] text-cine-cyan">{rank.name}</b>
          <span className="text-sm text-cine-muted">{rank.line}</span>
        </span>
        <span className="font-ui text-sm text-cine-faint">
          {earned.length} of {stamps.length}
        </span>
      </button>
      {open ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {stamps.map((stamp) => (
            <li
              key={stamp.id}
              className={
                stamp.earned
                  ? "rounded-xl border border-white/15 bg-white/5 px-3 py-2"
                  : "rounded-xl border border-white/5 px-3 py-2 opacity-50"
              }
            >
              <b className="block font-ui text-sm">{stamp.name}</b>
              <span className="text-xs text-cine-faint">{stamp.detail}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-cine-faint">
          {earned.length
            ? earned.map((stamp) => stamp.name).join(" · ")
            : "Stamps appear as you use the house."}
        </p>
      )}
    </section>
  );
}
