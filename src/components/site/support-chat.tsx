import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { getSupportConversation, sendSupportMessage } from "@/lib/support.functions";
import { QuickEmojiReactions } from "@/components/site/quick-emoji-reactions";
import { appendEmoji } from "@/lib/composer-utils";

const quickPrompts = [
  "I need help with my account",
  "I want to report an issue",
  "How do I post or edit a story?",
  "I have a privacy question",
];

export function SupportChat({
  raised = false,
  mobileVisible = true,
}: {
  raised?: boolean;
  mobileVisible?: boolean;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [launcherRevealed, setLauncherRevealed] = useState(false);
  const [body, setBody] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const launcherSwipeStart = useRef<number | null>(null);
  const suppressLauncherClick = useRef(false);
  const launcherHideTimer = useRef<number | null>(null);
  const queryClient = useQueryClient();
  const fetchConversation = useServerFn(getSupportConversation);
  const send = useServerFn(sendSupportMessage);
  const chat = useQuery({
    queryKey: ["support-conversation", user?.uid],
    queryFn: () => fetchConversation(),
    enabled: open && Boolean(user),
    refetchInterval: open ? 60_000 : false,
  });
  const sendMutation = useMutation({
    mutationFn: () => send({ data: { body } }),
    onSuccess: () => {
      setBody("");
      setEmojiOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["support-conversation", user?.uid] });
    },
  });

  useEffect(() => {
    const bottom = bottomRef.current;
    if (typeof bottom?.scrollIntoView === "function") {
      bottom.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [chat.data?.messages.length, open]);

  useEffect(
    () => () => {
      if (launcherHideTimer.current !== null) window.clearTimeout(launcherHideTimer.current);
    },
    [],
  );

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (body.trim() && !sendMutation.isPending) sendMutation.mutate();
  }

  function revealMobileLauncher() {
    setLauncherRevealed(true);
    if (launcherHideTimer.current !== null) window.clearTimeout(launcherHideTimer.current);
    launcherHideTimer.current = window.setTimeout(() => {
      setLauncherRevealed(false);
      launcherHideTimer.current = null;
    }, 3000);
  }

  function hideMobileLauncher() {
    setLauncherRevealed(false);
    if (launcherHideTimer.current !== null) {
      window.clearTimeout(launcherHideTimer.current);
      launcherHideTimer.current = null;
    }
  }

  function onLauncherPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse") return;
    launcherSwipeStart.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onLauncherPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const start = launcherSwipeStart.current;
    launcherSwipeStart.current = null;
    if (start === null) return;

    const deltaX = event.clientX - start;
    if (!launcherRevealed && deltaX <= -16) revealMobileLauncher();
    else if (launcherRevealed && deltaX >= 16) hideMobileLauncher();
    else return;

    suppressLauncherClick.current = true;
    window.setTimeout(() => {
      suppressLauncherClick.current = false;
    }, 250);
  }

  function activateMobileLauncher() {
    if (suppressLauncherClick.current) return;
    if (!launcherRevealed) {
      revealMobileLauncher();
      return;
    }
    hideMobileLauncher();
    setOpen(true);
  }

  return (
    <div
      className={[
        "pointer-events-none fixed right-0 z-[95] md:right-0",
        !mobileVisible && "hidden md:block",
        raised
          ? "bottom-[calc(env(safe-area-inset-bottom)+6.25rem)] md:bottom-6"
          : "bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] md:bottom-6",
      ].join(" ")}
    >
      {open ? (
        <section
          id="support-chat-panel"
          aria-label="Candid support chat"
          className="pointer-events-auto fixed inset-0 z-[100] flex h-dvh w-full flex-col overflow-hidden bg-background/95 shadow-[0_24px_90px_rgba(0,0,0,0.42)] backdrop-blur-2xl animate-in slide-in-from-bottom-8 fade-in duration-300 md:inset-y-0 md:left-auto md:right-0 md:top-0 md:bottom-0 md:mb-0 md:h-dvh md:w-[min(50vw,760px)] md:rounded-l-[0.3rem] md:rounded-r-none md:border md:border-r-0 md:border-b-0 md:border-border/70 md:bg-card md:shadow-[-24px_0_80px_rgba(0,0,0,0.2)]"
        >
          <header className="relative flex shrink-0 items-center gap-3 overflow-hidden border-b border-border/70 bg-card/75 px-4 py-3 backdrop-blur-xl md:px-5">
            <div className="pointer-events-none absolute -right-8 -top-16 size-32 rounded-full bg-primary/10 blur-3xl" />
            <div className="relative flex size-10 shrink-0 items-center justify-center rounded-[0.3rem] bg-gradient-to-br from-primary via-primary to-primary/70 text-primary-foreground shadow-[0_8px_20px_rgba(153,255,116,0.16)] ring-1 ring-primary/20">
              <MessageCircle className="size-[18px]" />
              <span className="absolute -bottom-1 -right-1 size-3 rounded-full border-2 border-card bg-emerald-400" />
            </div>
            <div className="relative min-w-0 flex-1">
              <span className="mb-0.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-primary">
                Candid help
              </span>
              <strong className="block truncate font-display text-base font-semibold tracking-tight">
                Support assistant
              </strong>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="relative size-9 shrink-0 rounded-[0.3rem] border border-border/70 bg-background/65 text-muted-foreground transition-all hover:border-border hover:bg-secondary hover:text-foreground"
              aria-label="Close support chat"
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </Button>
          </header>

          {!user ? (
            <div className="flex flex-1 flex-col justify-center overflow-y-auto p-6 text-center md:p-8">
              <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-[22px] border border-primary/15 bg-primary/10 text-primary shadow-inner shadow-primary/10">
                <Sparkles className="size-6" />
              </div>
              <p className="font-display text-xl font-semibold tracking-tight">
                Let’s get you sorted
              </p>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted-foreground">
                Sign in to start a private conversation with the Candid team.
              </p>
              <Button
                asChild
                className="mx-auto mt-6 h-11 rounded-2xl px-6 shadow-lg shadow-primary/15"
              >
                <Link to="/auth" onClick={() => setOpen(false)}>
                  Sign in
                </Link>
              </Button>
              <p className="mt-4 text-xs text-muted-foreground">
                Need help without an account?{" "}
                <Link
                  to="/support"
                  onClick={() => setOpen(false)}
                  className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-primary"
                >
                  Visit support
                </Link>
              </p>
            </div>
          ) : (
            <>
              <div className="shrink-0 border-b border-border/70 bg-secondary/20 px-3 py-2 md:px-4 md:py-2.5">
                {chat.data?.escalation?.needsOwner ? (
                  <p className="mb-2 rounded-[0.3rem] border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-[11px] leading-4 text-muted-foreground">
                    A Candid team member has been asked to follow up here.
                  </p>
                ) : null}
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className="text-[10px] font-medium text-muted-foreground">
                    Start with a topic
                  </span>
                  <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-muted-foreground/70">
                    Quick replies
                  </span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setBody(prompt)}
                      className="shrink-0 rounded-[0.3rem] border border-border/80 bg-background/80 px-2.5 py-1.5 text-[10px] text-muted-foreground transition-colors hover:border-primary/45 hover:bg-primary/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[radial-gradient(ellipse_at_top,_rgba(153,255,116,0.06),_transparent_55%)] px-3 py-3 md:space-y-3 md:px-4 md:py-4">
                {chat.isLoading ? (
                  <div className="flex items-center gap-2 rounded-[0.3rem] border border-border/70 bg-card/75 px-3 py-2 text-xs text-muted-foreground">
                    <span className="size-2 animate-pulse rounded-full bg-primary" />
                    Connecting to support…
                  </div>
                ) : null}
                {chat.isError ? (
                  <div
                    role="status"
                    className="rounded-[0.3rem] border border-destructive/25 bg-destructive/5 p-3 text-xs"
                  >
                    <p className="font-medium">Support chat could not load.</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Check your connection and try again.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => void chat.refetch()}
                    >
                      Try again
                    </Button>
                  </div>
                ) : null}
                {chat.data?.messages?.length === 0 ? (
                  <div className="mx-auto mt-4 max-w-sm rounded-[0.3rem] border border-border/70 bg-card/75 p-4 text-center backdrop-blur-sm">
                    <div className="mx-auto mb-2 flex size-9 items-center justify-center rounded-[0.3rem] bg-primary/10 text-primary">
                      <Sparkles className="size-4" />
                    </div>
                    <p className="text-sm font-semibold">Start a conversation</p>
                  </div>
                ) : null}
                {chat.data?.messages?.map(
                  (message: { id: string; sender_type: string; body: string }) => (
                    <div
                      key={message.id}
                      className={
                        message.sender_type === "user"
                          ? "ml-auto max-w-[88%] rounded-[0.3rem] rounded-br-none bg-gradient-to-br from-primary to-primary/85 px-3 py-2 text-sm leading-5 text-primary-foreground shadow-[0_6px_18px_rgba(153,255,116,0.12)]"
                          : "mr-auto max-w-[88%] rounded-[0.3rem] rounded-bl-none border border-border/70 bg-card/85 px-3 py-2 text-sm leading-5 text-foreground backdrop-blur-sm"
                      }
                    >
                      {message.body}
                    </div>
                  ),
                )}
                {sendMutation.isPending ? (
                  <div className="mr-auto flex items-center gap-1.5 rounded-[0.3rem] border border-border/70 bg-card/85 px-3 py-2">
                    <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.2s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.1s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
                  </div>
                ) : null}
                <div ref={bottomRef} />
              </div>
              <form
                onSubmit={submit}
                className="shrink-0 border-t border-border/70 bg-card/85 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl md:p-3 md:pb-3"
              >
                <div className="flex min-h-10 items-center gap-1.5 rounded-[0.3rem] border border-border/80 bg-background p-1 shadow-[0_4px_16px_rgba(0,0,0,0.06)] transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
                  <input
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    maxLength={4000}
                    placeholder="Write a message…"
                    className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground/70"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    <QuickEmojiReactions
                      open={emojiOpen}
                      onOpenChange={setEmojiOpen}
                      onSelect={(emoji) => setBody((value) => appendEmoji(value, emoji))}
                      className="flex items-center"
                    />
                  </div>
                  <Button
                    size="icon"
                    type="submit"
                    disabled={!body.trim() || sendMutation.isPending}
                    aria-label="Send message"
                    className="size-8 shrink-0 rounded-[0.3rem] shadow-sm shadow-primary/15 transition-transform active:scale-95"
                  >
                    <Send className="size-4" />
                  </Button>
                </div>
                <p className="mt-1 hidden text-center text-[9px] text-muted-foreground/70 md:block">
                  Private conversation · Candid support
                </p>
              </form>
            </>
          )}
        </section>
      ) : null}
      {!open ? (
        <button
          type="button"
          aria-label={launcherRevealed ? "Open Candid support chat" : "Reveal support chat button"}
          aria-expanded={launcherRevealed}
          aria-controls="support-chat-panel"
          onPointerDown={onLauncherPointerDown}
          onPointerUp={onLauncherPointerUp}
          onPointerCancel={() => {
            launcherSwipeStart.current = null;
          }}
          onClick={activateMobileLauncher}
          className={[
            "pointer-events-auto absolute bottom-0 right-0 flex h-14 touch-pan-y items-center justify-end overflow-hidden transition-[width,transform,box-shadow] duration-200 md:hidden",
            launcherRevealed
              ? "w-14 rounded-l-2xl border border-r-0 border-primary-foreground/15 bg-gradient-to-br from-primary via-primary to-primary/80 text-primary-foreground shadow-[0_12px_32px_rgba(153,255,116,0.25)] active:scale-[0.98]"
              : "w-6 rounded-l-full",
          ].join(" ")}
        >
          {launcherRevealed ? (
            <span className="relative flex size-14 shrink-0 items-center justify-center">
              <MessageCircle className="size-[21px]" />
              <span className="absolute right-3 top-3 size-2 rounded-full border-2 border-primary bg-emerald-300" />
            </span>
          ) : (
            <span className="h-10 w-1 rounded-l-full bg-primary shadow-[0_0_12px_rgba(190,242,100,0.55)]" />
          )}
        </button>
      ) : null}
      {!open ? (
        <Button
          onClick={() => setOpen((value) => !value)}
          size="default"
          aria-expanded={open}
          aria-controls="support-chat-panel"
          className={[
            "group pointer-events-auto relative hidden h-14 w-12 justify-start overflow-hidden rounded-l-[20px] rounded-r-none border border-r-0 border-primary-foreground/15 bg-gradient-to-br from-primary via-primary to-primary/80 p-0 text-primary-foreground shadow-[0_16px_42px_rgba(153,255,116,0.28)] transition-[width,transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_22px_52px_rgba(153,255,116,0.38)] active:translate-y-0 active:scale-[0.98] md:inline-flex",
            open
              ? "md:w-40 md:translate-x-0"
              : "md:translate-x-10 md:hover:w-40 md:hover:translate-x-0 md:focus-visible:w-40 md:focus-visible:translate-x-0",
          ].join(" ")}
          aria-label={open ? "Close support chat" : "Open support chat"}
        >
          <span className="relative flex size-11 shrink-0 items-center justify-center">
            <MessageCircle className="size-[21px] transition-transform duration-300 group-hover:scale-110" />
            <span className="absolute right-1 top-1 size-2 rounded-full border-2 border-primary bg-emerald-300" />
          </span>
          <span
            className={[
              "overflow-hidden whitespace-nowrap text-left text-sm font-semibold leading-4 transition-[max-width,opacity] duration-300",
              open
                ? "max-w-24 opacity-100"
                : "max-w-0 opacity-0 group-hover:max-w-24 group-hover:opacity-100 group-focus-visible:max-w-24 group-focus-visible:opacity-100",
            ].join(" ")}
          >
            {open ? "Close chat" : "Need help?"}
          </span>
        </Button>
      ) : null}
    </div>
  );
}
