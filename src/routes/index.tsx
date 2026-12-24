import { createFileRoute, Link } from "@tanstack/react-router";
import { Clapperboard, Play, X } from "lucide-react";
import { InstallerCards, PhoneApps } from "@/components/cinevo/installers";
import { Logo } from "@/components/cinevo/logo";
import { LandingAuth } from "@/components/cinevo/account";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { PreviewRow } from "@/components/cinevo/preview-row";
import { previewTitle } from "@/lib/preview-house";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useCinevo } from "@/lib/cinevo-store";
import { THEMES } from "@/lib/library";

export const Route = createFileRoute("/")({ component: Home });

function EnterHouse({
  className = "public-primary",
  label = "Enter CINEVO",
}: {
  className?: string;
  label?: string;
}) {
  const { user, isPending } = useCurrentUserState();
  if (isPending || !user || user.isDevFallback) {
    return (
      <Link to="/login" search={{ mode: "in" }} className={className}>
        <Play size={15} fill="currentColor" /> {label}
      </Link>
    );
  }
  return (
    <Link to="/app" className={className}>
      <Play size={15} fill="currentColor" /> {label}
    </Link>
  );
}

function Home() {
  const theme = useCinevo((s) => s.prefs.theme);
  const setTheme = useCinevo((s) => s.setTheme);

  const { user } = useCurrentUserState();
  const [picked, setPicked] = useState("");
  const film = previewTitle(picked);
  return (
    <div className="landing">
      <a className="skip-content" href="#cine-main">
        Skip to content
      </a>
      <header className="landing-nav">
        <Link to="/" className="screen-logo" aria-label="CINEVO home">
          <Logo size="sm" tagline={false} />
        </Link>
        <nav aria-label="Homepage">
          <a href="#preview">Preview</a>
          <a href="#cine-themes">Themes</a>
          <Link to="/node">Server</Link>
          <a href="#downloads">Downloads</a>
          <Link to="/help">Help</Link>
        </nav>
        <LandingAuth />
      </header>
      <main id="cine-main" tabIndex={-1}>
        <section className="billboard">
          <img className="feature-still" src="/stills/horizon.webp" alt="" fetchPriority="high" />
          <div className="feature-shade" />
          <div className="feature-copy">
            <div className="feature-tag">Personal cinema</div>
            <h1>
              Your media.
              <br />
              Your moment.
            </h1>
            <p>
              Bring your movies and TV shows together from Plex, Jellyfin or a local folder. Resume
              a title in one tap or save it for later.
            </p>
            <div className="feature-actions">
              <EnterHouse className="play-now" label="Open library" />
              <a href="#preview">
                <Clapperboard size={19} />
                Explore preview
              </a>
            </div>
          </div>
        </section>
        <PreviewRow onSelect={setPicked} />
        <Dialog.Root
          open={!!film}
          onOpenChange={(open) => {
            if (!open) setPicked("");
          }}
        >
          {film && (
            <Dialog.Portal>
              <Dialog.Overlay className="cinema-scrim" />
              <Dialog.Content className="sample-info">
                <img src={film.still} alt="" />
                <Dialog.Close className="screen-icon" aria-label="Close">
                  <X size={19} />
                </Dialog.Close>
                <div>
                  <Dialog.Title>{film.title}</Dialog.Title>
                  <small>
                    {film.year} · {film.runtime} · {film.genre}
                  </small>
                  <Dialog.Description>{film.synopsis}</Dialog.Description>
                  <div className="feature-actions">
                    {user && !user.isDevFallback ? (
                      <Link to="/app" search={{ title: film.id }} className="play-now">
                        View in CINEVO
                      </Link>
                    ) : (
                      <Link
                        to="/login"
                        search={{ mode: "in", title: film.id }}
                        className="play-now"
                      >
                        Sign in to watch
                      </Link>
                    )}
                  </div>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </Dialog.Root>
        <section id="cine-themes" className="home-reel" aria-labelledby="home-reel-title">
          <h2 id="home-reel-title">Choose a theme</h2>
          <div className="theme-rail" role="group" aria-label="Themes">
            {THEMES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={theme === item.id}
                className={theme === item.id ? "is-on" : undefined}
                onClick={() => setTheme(item.id)}
              >
                <i className="swatch" data-swatch={item.id} />
                <b>{item.label}</b>
                <small>{item.feel}</small>
              </button>
            ))}
          </div>
        </section>
        <section className="home-downloads" id="downloads">
          <h2>CINEVO Server</h2>
          <p className="mt-3 mb-6 max-w-xl text-cine-muted">
            Install the server on the computer where you keep your movies and shows.
          </p>
          <InstallerCards />
          <h2 className="mt-12">CINEVO Player</h2>
          <p className="mt-3 mb-6 max-w-xl text-cine-muted">
            Watch in the browser, install a player or use your phone as a remote.
          </p>
          <PhoneApps />
        </section>
      </main>

      <footer className="public-footer">
        <Link to="/" className="public-brand" aria-label="CINEVO home">
          <Logo size="lg" layout="stacked" />
        </Link>
        <div>
          <nav className="public-footer__links" aria-label="More">
            <Link to="/node">Server</Link>
            <Link to="/help">Help</Link>
            <a href="#downloads">Downloads</a>
            <Link to="/legal/privacy">Privacy</Link>
            <Link to="/legal/terms">Terms</Link>
          </nav>
          <p className="public-footer__credit">
            CINEVO — published by{" "}
            <a href="https://www.fourtee2.digital" target="_blank" rel="noreferrer">
              fourtee2digital
            </a>
            , developed by cdxidigital
          </p>
        </div>
        <EnterHouse className="public-footer__enter" label="Enter CINEVO" />
      </footer>
    </div>
  );
}
