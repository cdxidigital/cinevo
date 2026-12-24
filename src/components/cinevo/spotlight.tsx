import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus, Star } from "lucide-react";
import type { Title } from "@/lib/catalog";
import { useCinevo } from "@/lib/cinevo-store";
import { backdrop, inProgress, nameAndEpisode } from "@/lib/viewing";
import { ArtImage } from "./poster";

export function Facts({ title }: { title: Title }) {
  const { episode } = nameAndEpisode(title);
  const fields = [episode, title.year, title.runtime, title.genre].filter((s) => s && s !== "—");
  return (
    <div className="film-facts">
      {title.rating > 0 && (
        <b>
          <Star fill="currentColor" size={15} /> {title.rating.toFixed(1)}
        </b>
      )}
      {fields.map((item, i) => (
        <span key={i}>{item}</span>
      ))}
      {title.contentRating && title.contentRating !== "—" && <em>{title.contentRating}</em>}
    </div>
  );
}

export function Spotlight({ titles }: { titles: Title[] }) {
  const [picked, setPicked] = useState("");
  const index = Math.max(
    0,
    titles.findIndex((t) => t.id === picked),
  );
  const title = titles[index];
  const progress = useCinevo((s) => s.progress[title.id] ?? 0);
  const play = useCinevo((s) => s.play);
  const openTitle = useCinevo((s) => s.openTitle);
  const saved = useCinevo((s) => s.favorites.includes(title.id));
  const toggleFavorite = useCinevo((s) => s.toggleFavorite);
  const { name, episodeTitle } = nameAndEpisode(title);
  const select = (delta: number) =>
    setPicked(titles[(index + delta + titles.length) % titles.length].id);
  return (
    <section
      className="billboard"
      aria-roledescription="carousel"
      aria-label="Featured in your library"
    >
      <ArtImage
        key={title.id}
        src={backdrop(title)}
        className="feature-still"
        fallback="/stills/theater.jpg"
        eager
      />
      <div className="feature-shade" />
      <div className="feature-copy">
        <div aria-live="polite" aria-atomic="true">
          <div className="feature-tag">
            {title.kind === "series" ? "Featured series" : "Featured movie"}
          </div>
          <h1 className={name.length > 26 ? "long-title" : ""}>{name}</h1>
          <Facts title={title} />
          {(title.synopsis || episodeTitle) && (
            <p>
              {episodeTitle && <strong>{episodeTitle}. </strong>}
              {title.synopsis}
            </p>
          )}
        </div>
        <div className="feature-actions">
          <button type="button" className="play-now" onClick={() => play(title.id)}>
            <Play size={19} fill="currentColor" />
            {inProgress(progress) ? "Resume" : "Play"}
          </button>
          <button type="button" onClick={() => openTitle(title.id)}>
            <Info size={20} />
            More info
          </button>
          <button
            type="button"
            className="round-action"
            aria-label={saved ? "Remove from My List" : "Add to My List"}
            aria-pressed={saved}
            title={saved ? "Remove from My List" : "Add to My List"}
            onClick={() => toggleFavorite(title.id)}
          >
            {saved ? <Check size={22} /> : <Plus size={22} />}
          </button>
        </div>
      </div>
      {titles.length > 1 && (
        <div className="feature-switch">
          <button type="button" aria-label="Previous feature" onClick={() => select(-1)}>
            <ChevronLeft />
          </button>
          <div className="feature-dots">
            {titles.map((item, i) => (
              <button
                type="button"
                aria-current={i === index ? "true" : undefined}
                key={item.id}
                aria-label={"Feature " + item.title}
                onClick={() => setPicked(item.id)}
              >
                <i />
              </button>
            ))}
          </div>
          <button type="button" aria-label="Next feature" onClick={() => select(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
