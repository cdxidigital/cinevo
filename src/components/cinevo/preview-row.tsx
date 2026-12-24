import { ArrowUpRight } from "lucide-react";
import { PREVIEW_TITLES } from "@/lib/preview-house";

export function PreviewRow({ onSelect }: { onSelect: (id: string) => void }) {
  return (
    <section className="preview-row" id="preview" aria-label="Preview library">
      <h2>Preview library</h2>
      <div className="sample-shelf">
        {[...PREVIEW_TITLES].reverse().map((t) => (
          <button key={t.id} type="button" onClick={() => onSelect(t.id)}>
            <img src={t.still} alt="" loading="lazy" />
            <span>
              <b>{t.title}</b>
              <small>
                {t.id === "preview:sintel" ? "Trailer" : t.genre} · {t.runtime}
              </small>
            </span>
            <ArrowUpRight size={21} />
          </button>
        ))}
      </div>
      <p className="movie-credits">
        Films and artwork © Blender Foundation ·{" "}
        <a href="/stills/preview/CREDITS.txt" target="_blank" rel="noreferrer">
          Credits & licences
        </a>
      </p>
    </section>
  );
}
