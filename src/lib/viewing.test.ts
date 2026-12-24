import assert from "node:assert/strict";
import test from "node:test";
import type { Title } from "./catalog.ts";
import { appDestination, paramFromRoom, roomFromParam } from "./app-destination.ts";
import {
  backdrop,
  measuredRuntime,
  minutesOf,
  nameAndEpisode,
  remaining,
  viewingRows,
} from "./viewing.ts";

function item(id: string, extra: Partial<Title> = {}): Title {
  return {
    id,
    title: id,
    year: "2022",
    genre: "Drama",
    genres: ["Drama"],
    runtime: "50m",
    kind: "movie",
    addedAt: "2022-07-12",
    director: "",
    cast: [],
    rating: 0,
    poster: "",
    still: "",
    synopsis: "",
    accent: "cyan",
    ...extra,
  };
}
const a = item("a");
const b = item("b");
const c = item("c");
const e1 = item("pilot", { kind: "series", title: "Coast · S02E01 · North" });
const e2 = item("south", { kind: "series", title: "Coast · S02E02 · South" });

test("time left handles measured clips, full hours, completed and unknown durations", () => {
  assert.equal(minutesOf("1h 24m"), 84);
  assert.equal(remaining("2h", 50), "1h left");
  assert.equal(remaining("24s", 50), "12s left");
  assert.equal(remaining("1h 40m", 37.5), "1h 3m left");
  assert.equal(remaining("—", 12.5), "12% watched");
  assert.equal(remaining("~90m", 40), "40% watched");
  assert.equal(remaining("97m", 100), "");
  assert.equal(remaining("97m", 0), "");
});
test("runtime comes from media metadata when available", () => {
  assert.equal(measuredRuntime(24.03), "24s");
  assert.equal(measuredRuntime(6250), "1h 44m");
  assert.equal(measuredRuntime(3600), "1h");
  assert.equal(measuredRuntime(0), "");
  assert.equal(measuredRuntime(Infinity), "");
});
test("continue watching uses actual latest play and excludes completed titles", () => {
  const rows = viewingRows(
    [a, b, c],
    { a: 92, b: 8, c: 100 },
    [
      { id: "new", at: 10, titleId: "b" },
      { id: "mid", at: 7, titleId: "a" },
      { id: "old", at: 2, titleId: "b" },
    ],
    ["a", "c", "elsewhere"],
  );
  assert.deepEqual(rows.resume, [b, a]);
  assert.deepEqual(rows.queue, [c]);
  assert.deepEqual(rows.movies, []);
});
test("current source limits every shelf including queued features", () => {
  const rows = viewingRows([a], { b: 80 }, [], ["b", "unavailable"]);
  assert.deepEqual(rows.featured, [a]);
  assert.deepEqual(rows.queue, []);
  assert.deepEqual(rows.resume, []);
  assert.deepEqual(viewingRows([], {}, [], ["b"]).featured, []);
});
test("next episode is separate from recently added and unfinished episodes", () => {
  const rows = viewingRows([e2, e1], { pilot: 100 }, [], []);
  assert.deepEqual(rows.next, [e2]);
  assert.equal(rows.shows.length, 0);
  assert.deepEqual(nameAndEpisode(e2), { name: "Coast", episode: "S2 E2", episodeTitle: "South" });
  const started = viewingRows([e2, e1], { pilot: 100, south: 9 }, [], []);
  assert.deepEqual(started.next, []);
  assert.deepEqual(started.resume, [e2]);
});
test("features respect the queue and collapse seasons into one choice", () => {
  const pool = [a, b, c, e1, e2, item("d"), item("e"), item("f")];
  const rows = viewingRows(pool, {}, [], ["south", "pilot", "f"]);
  assert.equal(rows.featured.length, 5);
  assert.deepEqual(
    rows.featured.slice(0, 2).map((t) => t.id),
    ["south", "f"],
  );
  assert.deepEqual(rows.queue, [e2, e1, pool[7]]);
  assert.equal(rows.featured.filter((t) => t.kind === "series").length, 1);
});
test("art uses a real backdrop before poster or theatre fallback", () => {
  assert.equal(backdrop(item("a", { poster: "a.jpg", still: "b.jpg" })), "b.jpg");
  assert.equal(backdrop(item("b", { poster: "a.jpg", still: "/stills/theater.jpg" })), "a.jpg");
  assert.equal(backdrop(a), "/stills/theater.jpg");
});
test("saved and browse links round-trip while old source setup links still open", () => {
  for (const room of ["movies", "shows", "saved", "browse", "sidebar"] as const)
    assert.equal(roomFromParam(appDestination({ room: paramFromRoom(room) }).room), room);
  assert.equal(roomFromParam("library"), "sidebar");
  assert.deepEqual(appDestination({ room: "unknown" }), {});
});
