import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { Movie } from '@frame/contracts';
import { changeSettings, useSettings, wantsPreviews } from '../lib/settings';
import { isFile, trailerFrames, youtubeId } from '../lib/video';
import { VolumeSlider } from './volume-slider';
// Long enough that passing over a shelf loads nothing.
const hoverDelay = 130;
const clipLength = 15_000;
// After this long without a video, show the pictures instead.
const patience = 8000;
// YouTube covers the start of a video with its title and a pause button.
const playerControls = 3000;
const player = 'https://www.youtube-nocookie.com';
export function useHoverPreview() {
  const [active, setActive] = useState(false);
  const timer = useRef(0);
  const stop = () => {
    window.clearTimeout(timer.current);
    setActive(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    active,
    hover: {
      onMouseEnter: () => {
        if (!wantsPreviews()) return;
        timer.current = window.setTimeout(() => setActive(true), hoverDelay);
      },
      onMouseLeave: stop,
    },
  };
}
const clip = (movie: Movie) => ({
  youtube: movie.trailerUrl && youtubeId(movie.trailerUrl),
  file: [movie.trailerUrl, movie.watchUrl].find((url) => url && isFile(url)),
});
// One choice for every preview. Browsers refuse sound until the person has
// clicked or typed somewhere on the page, so until then previews are silent.
const useSound = () =>
  useSettings().sound && !!navigator.userActivation?.hasBeenActive;
export function SoundControl({ movie }: { movie: Movie }) {
  const sound = useSound();
  const { youtube, file } = clip(movie);
  if (!youtube && !file) return null;
  return (
    // Only there while pointing; the settings have the same choices.
    <div className="sound-control">
      <VolumeSlider sound={sound} tabIndex={-1} />
      <button
        type="button"
        tabIndex={-1}
        aria-label={sound ? 'Mute all previews' : 'Turn on preview sound'}
        onClick={() => changeSettings({ sound: !sound })}
      >
        {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
    </div>
  );
}
// A loading ring, a short part of the trailer with its sound, then moments from
// it as pictures. Clicks go through to the movie link.
export function MoviePreview({ movie }: { movie: Movie }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const sound = useSound();
  const { volume } = useSettings();
  const [playing, setPlaying] = useState(false);
  const [stage, setStage] = useState<'loading' | 'clip' | 'pictures'>(
    'loading',
  );
  // The player reports its state once it has been asked to.
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (
        event.origin === player &&
        event.source === frame.current?.contentWindow
      ) {
        if (/"playerState":1\b/.test(String(event.data))) setPlaying(true);
        // For example, a trailer that may only play on YouTube.
        if (/"event":"onError"/.test(String(event.data))) setStage('pictures');
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setStage('clip'), playerControls);
    return () => window.clearTimeout(timer);
  }, [playing]);
  useEffect(() => {
    if (stage === 'pictures' || (stage === 'loading' && playing)) return;
    const timer = window.setTimeout(
      () => setStage('pictures'),
      stage === 'clip' ? clipLength : patience,
    );
    return () => window.clearTimeout(timer);
  }, [stage, playing]);
  // Every clip starts silent, which browsers always allow. Its sound starts
  // when the picture appears.
  useEffect(() => {
    if (!playing) return;
    const send = (func: string, args: (number | string)[] = []) =>
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        player,
      );
    // YouTube adds captions to silent videos.
    send('unloadModule', ['captions']);
    if (sound) send('setVolume', [volume]);
    send(sound && stage === 'clip' ? 'unMute' : 'mute');
  }, [playing, sound, stage, volume]);
  const { youtube, file } = clip(movie);
  if (!youtube && !file) return null;
  return (
    <div className="movie-preview" data-stage={stage} aria-hidden="true">
      {stage === 'pictures' ? (
        trailerFrames(movie.trailerUrl).map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        ))
      ) : youtube ? (
        <iframe
          ref={frame}
          src={`${player}/embed/${youtube}?autoplay=1&mute=1&enablejsapi=1&controls=0&disablekb=1&playsinline=1&iv_load_policy=3&start=20`}
          title={`${movie.title} preview`}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          tabIndex={-1}
          onLoad={() =>
            frame.current?.contentWindow?.postMessage(
              JSON.stringify({ event: 'listening' }),
              player,
            )
          }
        />
      ) : (
        <video
          ref={(video) => {
            if (video) video.volume = volume / 100;
          }}
          src={file!}
          autoPlay
          muted={!sound}
          playsInline
          onPlaying={() => setStage('clip')}
          onError={() => setStage('pictures')}
        />
      )}
      {stage === 'loading' && <span className="preview-loading" />}
    </div>
  );
}
