import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { MessageCircle, Send, X } from 'lucide-react';
import type { ChatResponse, Movie } from '@frame/contracts';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { AiError, NewsLinks, useAiStatus } from './ai';
import { AgeBadge } from './movie-card';
import { Button } from './ui/button';
import { Input } from './ui/input';
type Turn =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; answer: ChatResponse };
const starters = [
  'What’s new this year?',
  'Suggest something for a family night',
  'Find me an adventure',
];
const inviteLength = 12_000;
const requests = new EventTarget();
// Opens the assistant from anywhere and asks it something.
export const askAssistant = (question: string) =>
  requests.dispatchEvent(new CustomEvent('ask', { detail: question }));
// A small chat button on every page. The conversation survives closing the
// panel and changing pages; the layout resets it when the account changes.
export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [asked, setAsked] = useState<{ question: string }>();
  // The invitation also returns while pointing at the button.
  const [invite, setInvite] = useState(true);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onAsk = (event: Event) => {
      setAsked({ question: (event as CustomEvent<string>).detail });
      setStarted(true);
      setOpen(true);
    };
    requests.addEventListener('ask', onAsk);
    return () => requests.removeEventListener('ask', onAsk);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => setInvite(false), inviteLength);
    return () => window.clearTimeout(timer);
  }, []);
  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };
  return (
    <div
      className="chatbot"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) close();
      }}
    >
      {started && <ChatPanel open={open} close={close} asked={asked} />}
      {!open && (
        <p id="chat-invite" className="chat-invite" data-shown={invite}>
          I can suggest movies for you!
        </p>
      )}
      <button
        ref={launcher}
        type="button"
        aria-label={open ? 'Close film assistant' : 'Open film assistant'}
        aria-expanded={open}
        aria-describedby={open ? undefined : 'chat-invite'}
        onClick={() => {
          setStarted(true);
          setInvite(false);
          setOpen(!open);
        }}
        className="chat-launcher"
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
      </button>
    </div>
  );
}
function ChatPanel({
  open,
  close,
  asked,
}: {
  open: boolean;
  close: () => void;
  asked?: { question: string };
}) {
  const status = useAiStatus();
  const { user } = useSession();
  // Conversations live in this component only; nothing is stored.
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const chat = useMutation({
    mutationFn: (history: Turn[]) =>
      // The latest turns, starting with a question as the API requires.
      api.chat({
        messages: history.slice(-11).map(({ role, content }) => ({
          role,
          content: content.slice(0, 2000),
        })),
      }),
    onSuccess: (answer) =>
      setTurns((all) => [
        ...all,
        { role: 'assistant', content: answer.reply, answer },
      ]),
  });
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  // Keep the latest question at the top, with its answer below.
  useEffect(() => {
    if (log.current && question.current)
      log.current.scrollTop = question.current.offsetTop - 16;
  }, [turns, chat.isPending]);
  const send = (content: string) => {
    // A question that failed is replaced, so turns always alternate.
    const answered = turns.at(-1)?.role === 'user' ? turns.slice(0, -1) : turns;
    const next: Turn[] = [...answered, { role: 'user', content }];
    setTurns(next);
    setText('');
    chat.mutate(next);
  };
  const answered = useRef<typeof asked>(undefined);
  useEffect(() => {
    if (!asked || asked === answered.current || chat.isPending) return;
    answered.current = asked;
    send(asked.question);
  });
  // If the status is unknown, assume messages may be sent to the model.
  const free = status.data?.enabled === false;
  const lastQuestion = turns.length - (turns.at(-1)?.role === 'user' ? 1 : 2);
  return (
    <section
      role="dialog"
      aria-label="Film assistant"
      hidden={!open}
      className="chat-panel"
    >
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">A conversation about cinema</h2>
        {!status.isPending && (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {free
              ? 'Free mode: a small open-source model on this server searches your catalog.'
              : 'Answers are AI-generated and can be wrong.'}
          </p>
        )}
      </header>
      <div
        ref={log}
        // Takes focus from buttons that disappear once used.
        tabIndex={-1}
        role="log"
        aria-label="Conversation"
        className="relative flex-1 space-y-4 overflow-y-auto p-4 outline-none"
      >
        {!turns.length && (
          <div className="flex flex-col items-start gap-2">
            <p className="mb-2 text-sm leading-6">
              Looking for something to watch?
            </p>
            {starters.map((starter) => (
              <Button
                key={starter}
                variant="outline"
                size="sm"
                onClick={() => {
                  send(starter);
                  log.current?.focus();
                }}
              >
                {starter}
              </Button>
            ))}
          </div>
        )}
        {turns.map((turn, index) =>
          turn.role === 'user' ? (
            <p
              key={index}
              ref={index === lastQuestion ? question : undefined}
              translate="no"
              className="ms-auto w-fit max-w-[85%] whitespace-pre-line rounded-xl bg-accent px-3 py-2 text-sm leading-6"
            >
              {turn.content}
            </p>
          ) : (
            <div key={index}>
              <p className="whitespace-pre-line text-sm leading-6">
                {turn.content}
              </p>
              {turn.answer.movies.length > 0 && (
                <ul className="mt-3 space-y-1">
                  {turn.answer.movies.map((movie) => (
                    <li key={movie.id}>
                      <ChatMovie
                        movie={movie}
                        reason={turn.answer.reasons?.[movie.id]}
                        // On a phone the panel covers the page it opens.
                        onOpen={() => {
                          if (window.innerWidth < 640) close();
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {turn.answer.sources.length > 0 && (
                <NewsLinks items={turn.answer.sources} />
              )}
            </div>
          ),
        )}
        {chat.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Looking through the catalog…
          </p>
        )}
        {chat.error && (
          <div>
            <AiError error={chat.error} />
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                chat.mutate(turns);
                log.current?.focus();
              }}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
      <form
        className="flex gap-2 border-t border-border px-4 pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() && !chat.isPending) send(text.trim());
        }}
      >
        <Input
          ref={input}
          aria-label="Your message"
          placeholder="What should I watch tonight?"
          value={text}
          maxLength={1000}
          onChange={(event) => setText(event.target.value)}
        />
        <Button
          type="submit"
          size="icon"
          className="size-11 shrink-0"
          aria-label="Send message"
          disabled={chat.isPending || !text.trim()}
        >
          <Send className="rtl:-scale-x-100" />
        </Button>
      </form>
      <p className="px-4 pb-3 pt-2 text-[.6875rem] leading-4 text-muted-foreground">
        {free
          ? 'Your messages stay on the FRAME server.'
          : `Messages are sent to Anthropic’s Claude.${user ? ' Films in your library may be included if you ask about them; your email and date of birth never are.' : ''}`}
        {!user && ' Sign in to ask about your library.'}
      </p>
    </section>
  );
}
function ChatMovie({
  movie,
  reason,
  onOpen,
}: {
  movie: Movie;
  reason?: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const image = movie.backdropUrl ?? movie.posterUrl;
  return (
    <Link
      to={`/movies/${movie.id}`}
      onClick={onOpen}
      className="-mx-2 flex items-center gap-3 rounded-lg p-2 hover:bg-accent"
    >
      <span className="h-12 w-20 shrink-0 overflow-hidden rounded-md bg-accent">
        {image && !failed && (
          <img
            src={image}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span translate="no" className="block truncate text-sm font-medium">
          {movie.title}
        </span>
        <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          {`${movie.year} · ${movie.genres[0]}`}
          <AgeBadge age={movie.minimumAge} />
        </span>
        {reason && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {reason}
          </span>
        )}
      </span>
    </Link>
  );
}
