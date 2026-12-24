# CINEVO viewing experience

The first action on Home is to play a title. Continue Watching follows the featured title when a viewer has unfinished media. Library opens the catalogue. Add library and Manage libraries stay in the menu and can also be reached from an empty library.

## What informed the design

These observations come from public product documentation. The decisions in the last column are specific to CINEVO.

| Reference | Observed interaction | CINEVO decision |
| --- | --- | --- |
| [Plex · Manage Recommendations](https://support.plex.tv/articles/manage-recommendations/) | Pinned libraries contribute recommendation rows. Continue Watching has a stable place. | Apply the selected library to discovery, progress and queued titles. Keep source setup separate. |
| [Disney+ · Homepage and navigation](https://thewaltdisneycompany.com/news/hulu-global-brand-disney-plus/) | Top tabs separate catalogues. A featured carousel and poster artwork lead discovery. | Use five persistent destinations, a manually controlled feature and poster shelves with distinct landscape resume cards. Skip autoplay. |
| [Apple TV · Find things to watch](https://support.apple.com/en-au/guide/tvapp/atvbb35c9fc3/web) | Resume a title or save one for later from the Home experience. | The wide card plays immediately. Its title and info button open details. My List is one tap away. |

## Behaviour and implementation

- **Navigation** lives in [shell.tsx](../src/components/cinevo/shell.tsx). The same five destinations move to a bottom bar on small screens. The drawer provides account, library, remote, sharing and tool controls. Existing links with `room=library` still open setup. Use `room=browse` for the catalogue and `room=saved` for My List.
- **Discovery** in [viewing.ts](../src/lib/viewing.ts) uses local rules. Queued titles take precedence in the five feature positions. Distinct shows get one feature each. Continue Watching keeps the exact episode and sorts by latest playback. Already queued and unfinished episodes stay out of Recently Added. This ordering is a design choice, independent of other services’ ranking algorithms.
- **Finding a title** in [rooms.tsx](../src/components/cinevo/rooms.tsx) supports source, genre, decade and unwatched filters, plus folders and seasons. The first 24 matches in quick search lead to a full filtered catalogue. The details screen keeps its parent mounted so the query, filters, scroll position and keyboard focus can survive the return trip.
- **Playback** can be minimised while browsing. Local media reports its measured duration during thumbnail capture or playback when available. Unknown durations show percentage watched. The app no longer infers runtime from file size.
- **Accessibility** includes keyboard focus indicators, a homepage skip link, text labels for icon actions and reduced motion. The feature changes only on request. Arrow controls and touch scrolling both work on horizontal shelves.
- **Visuals** use the CINEVO mark, self-hosted Montserrat and existing theme choices. The astronaut landscape was generated for this interface. The three preview stills have [separate credits](../public/stills/preview/CREDITS.txt). Personal libraries use their own titles and artwork.

## Review checklist

Use Node 24 with the checked-in lockfile. Run `npm ci`, `npm test`, `npm run typecheck` and `npm run build`. For local sign-in on the built preview, use `BETTER_AUTH_URL=http://127.0.0.1:8081 npm run preview:restart`. Development uses port 8080. The preview origin override applies only to the local command.

1. With an empty account, try the preview, open TV Shows and use the empty state to add a folder. Confirm that preview titles stay separate.
2. Import a local video, play it, seek partway through, minimise it, browse Movies and close the player. On Home, select the landscape card and check that playback resumes.
3. Save and queue a title, write a note, reopen it from My List and check both states.
4. Filter Movies, open details and use browser Back, Forward, the on-screen Back button and Escape. Check that the filter and poster focus return. Open a direct link to a saved title separately.
5. Search for an episode, return to results, then open the show's seasons. Clear an unmatched filter. Check keyboard navigation, touch scrolling, theme switching and the mobile safe area.

## Validation scope

Chromium checks used an isolated account, a synthetic library and a silent 24-second WebM. The browser checks covered 320 to 1920 CSS pixels. The production preview used the embedded database. The hosted editor extension failed to load in this network. The app rendered and the flows completed without page exceptions. Real Plex and Jellyfin servers, physical televisions, casting hardware, native releases and external sign-in providers still need device and integration testing.

The [viewing tests](../src/lib/viewing.test.ts) cover time and progress labels, recency, source isolation, episode selection, artwork fallback and navigation compatibility. Lint passes on the changed modules. The full repository still reports 23 errors in unrelated modules including CommonJS packaging and existing auth helpers.
