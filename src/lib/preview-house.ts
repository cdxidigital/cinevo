import type { LibraryTitle } from "./library";

/** Licensed Blender Foundation shorts (Creative Commons). Not the user's library. */
export const PREVIEW_PREFIX = "preview:";

export function isPreviewId(id: string | null | undefined) {
  return Boolean(id && id.startsWith(PREVIEW_PREFIX));
}

// Blender Studio project art and credits are listed in public/stills/preview/CREDITS.txt.
const images = "/stills/preview/";

export const PREVIEW_TITLES: LibraryTitle[] = [
  {
    id: "preview:bunny",
    title: "Big Buck Bunny",
    kind: "movie",
    year: "2008",
    runtime: "10m",
    genre: "Animation",
    genres: ["Animation", "Comedy"],
    synopsis: "A gentle giant takes on three woodland bullies after they ruin a perfect morning in the meadow.",
    cast: [],
    director: "Sacha Goedegebure",
    studio: "Blender Foundation",
    contentRating: "G",
    writers: [],
    rating: 7.4,
    addedAt: "2008-04-10",
    poster: images + "big-buck-bunny.webp",
    still: images + "big-buck-bunny.webp",
    accent: "amber",
    source: "cinevo",
    sourceLabel: "Preview House",
    path: "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
  },
  {
    id: "preview:sintel",
    title: "Sintel",
    kind: "movie",
    year: "2010",
    runtime: "2m",
    genre: "Fantasy",
    genres: ["Fantasy", "Drama"],
    synopsis: "A lone traveller crosses a frozen wilderness in search of the young dragon she once rescued. Watch the trailer for this animated short.",
    cast: [],
    director: "Colin Levy",
    studio: "Blender Foundation",
    contentRating: "PG",
    writers: [],
    rating: 7.6,
    addedAt: "2010-09-27",
    poster: images + "sintel.webp",
    still: images + "sintel.webp",
    accent: "magenta",
    source: "cinevo",
    sourceLabel: "Preview House",
    path: "https://download.blender.org/durian/trailer/sintel_trailer-480p.mp4",
  },
  {
    id: "preview:tears",
    title: "Tears of Steel",
    kind: "movie",
    year: "2012",
    runtime: "12m",
    genre: "Science Fiction",
    genres: ["Science Fiction"],
    synopsis: "With robots closing in on Amsterdam, a group of survivors tries to save the city by restaging a break-up.",
    cast: [],
    director: "Ian Hubert",
    studio: "Blender Foundation",
    contentRating: "PG",
    writers: [],
    rating: 7.1,
    addedAt: "2012-09-26",
    poster: images + "tears-of-steel.webp",
    still: images + "tears-of-steel.webp",
    accent: "cyan",
    source: "cinevo",
    sourceLabel: "Preview House",
    path: "https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov",
  },
];

export function previewTitle(id: string | null | undefined) {
  return PREVIEW_TITLES.find((title) => title.id === id);
}

export function previewStream(id: string | null | undefined) {
  return previewTitle(id)?.path;
}

export function withoutPreviewIds<T extends string>(ids: T[]) {
  return ids.filter((id) => !isPreviewId(id));
}

export function withoutPreviewProgress(progress: Record<string, number>) {
  const next: Record<string, number> = {};
  for (const [id, value] of Object.entries(progress)) {
    if (!isPreviewId(id)) next[id] = value;
  }
  return next;
}
