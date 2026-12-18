import { ExternalLink, Play } from 'lucide-react';
import { useState } from 'react';
import { Button } from './ui/button';
import { isFile, youtubeId } from '../lib/video';
// Video files and YouTube trailers play here. YouTube loads only after a click;
// any other page opens in a new tab.
export function MovieVideo({
  id,
  title,
  label,
  url,
  poster,
}: {
  id: string;
  title: string;
  label: string;
  url: string;
  poster: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const youtube = youtubeId(url);
  return (
    <section id={id} aria-label={title} className="scroll-mt-6">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      {youtube ? (
        <>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
            {playing ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1`}
                title={label}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full"
              />
            ) : (
              <button
                type="button"
                aria-label={`Play ${label}`}
                onClick={() => setPlaying(true)}
                className="group absolute inset-0 grid place-items-center"
              >
                {poster && (
                  <img
                    src={poster}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover opacity-80"
                  />
                )}
                <span className="relative grid size-16 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-105 motion-reduce:transform-none">
                  <Play aria-hidden="true" />
                </span>
              </button>
            )}
          </div>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block text-xs text-muted-foreground underline underline-offset-4"
          >
            Watch on YouTube
          </a>
        </>
      ) : isFile(url) && !failed ? (
        <video
          src={url}
          aria-label={label}
          controls
          playsInline
          preload="none"
          poster={poster ?? undefined}
          onError={() => setFailed(true)}
          className="aspect-video w-full rounded-xl border border-border bg-black"
        />
      ) : (
        <div className="rounded-xl border border-border bg-card p-6">
          {failed && (
            <p role="status" className="mb-4 text-sm text-muted-foreground">
              This video can’t play here. Try opening it directly.
            </p>
          )}
          <Button asChild variant="outline">
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink />
              Open on {new URL(url).hostname.replace(/^www\./, '')}
            </a>
          </Button>
        </div>
      )}
    </section>
  );
}
