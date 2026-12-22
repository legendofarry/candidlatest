import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowLeft,
  BadgeCheck,
  BellOff,
  Inbox,
  MoreHorizontal,
  Pin,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  getConversations,
  getMentionSuggestions,
  startConversationByUsername,
  updateConversationPreference,
  getChatPreferences,
  saveChatPreferences,
} from "@/lib/messaging.functions";
import { readInboxScroll, saveInboxScroll } from "@/lib/message-panel-state";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProfileAvatar } from "@/components/site/profile-photo";
import { MembershipBadge } from "@/components/site/membership-badge";
import { MessageAppearanceSettings } from "@/components/site/message-appearance-settings";
import { useChatPrefsSync } from "@/lib/message-appearance";
import { useAutoCollapsingCount } from "@/hooks/use-auto-collapsing-count";
import { Input } from "@/components/ui/input";
import { notify } from "@/lib/notifications-store";
import { requiresEmailVerification } from "@/lib/email-verification";
import { useOnlineUsers } from "@/components/site/presence";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

export const Route = createFileRoute("/messages/")({
  head: () => ({
    meta: [
      { title: "Your messages | Candid" },
      {
        name: "description",
        content:
          "Private conversations on Candid — chat with other members and the Candid team, with full control over who can reach you.",
      },
      { property: "og:title", content: "Your messages | Candid" },
      {
        property: "og:description",
        content: "Private conversations on Candid, with full control over who can reach you.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MessagesInbox,
});

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function MessagesInbox({
  onSelectConversation,
}: {
  onSelectConversation?: (conversationId: string) => void;
} = {}) {
  const { user, loading } = useAuth();
  const emailVerificationRequired = requiresEmailVerification(user);
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchConversations = useServerFn(getConversations);
  const createConversation = useServerFn(startConversationByUsername);
  const listRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false);
  const { visibleCount, expandBy } = useAutoCollapsingCount(20);
  const [search, setSearch] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [composeError, setComposeError] = useState("");
  const [startingConversation, setStartingConversation] = useState(false);
  const [suggestions, setSuggestions] = useState<
    Array<{ username: string; photoUrl: string | null }>
  >([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const suggestionSearch = useServerFn(getMentionSuggestions);
  const [showArchived, setShowArchived] = useState(false);
  const [actionConversationId, setActionConversationId] = useState<string | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const embedded = Boolean(onSelectConversation);
  const updatePreference = useServerFn(updateConversationPreference);
  const loadChatPrefs = useServerFn(getChatPreferences);
  const saveChatPrefs = useServerFn(saveChatPreferences);
  useChatPrefsSync(user?.uid ?? null, {
    load: () => loadChatPrefs(),
    save: (payload) => saveChatPrefs({ data: payload }),
  });

  const {
    data,
    isLoading,
    isError,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["conversations", user?.uid, showArchived],
    initialPageParam: null as { lastMessageAt: string; id: string } | null,
    queryFn: ({ pageParam }) =>
      fetchConversations({ data: { limit: 20, cursor: pageParam, archived: showArchived } }),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextCursor : undefined),
    enabled: Boolean(user) && !emailVerificationRequired,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  // Restore the previous inbox scroll position once the list has rendered.
  useEffect(() => {
    if (isLoading || restoredRef.current) return;
    restoredRef.current = true;
    const saved = readInboxScroll();
    if (saved <= 0) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const drawer = listRef.current?.closest("[data-messages-scroll]") as HTMLElement | null;
        if (drawer) drawer.scrollTop = saved;
        else window.scrollTo({ top: saved });
      });
    });
  }, [isLoading]);

  // Remember the inbox scroll position so reopening messages resumes where it was.
  useEffect(() => {
    const drawer = listRef.current?.closest("[data-messages-scroll]") as HTMLElement | null;
    const target: HTMLElement | Window = drawer ?? window;
    const handler = () => saveInboxScroll(drawer ? drawer.scrollTop : window.scrollY);
    target.addEventListener("scroll", handler, { passive: true });
    return () => target.removeEventListener("scroll", handler);
  }, []);

  const conversations = data?.pages.flatMap((page) => page.items) ?? [];
  const onlineUsers = useOnlineUsers(conversations.map((item) => item.with?.id));

  useEffect(() => {
    const value = username.trim().replace(/^@/, "");
    if (!composeOpen || value.length < 2 || !user) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }
    let active = true;
    setSuggestionsLoading(true);
    const timer = window.setTimeout(() => {
      void suggestionSearch({ data: { query: value.toLowerCase() } })
        .then((result) => {
          if (!active) return;
          setSuggestions(
            (result.users as Array<{ username: string; photoUrl: string | null }>) ?? [],
          );
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSuggestionsLoading(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [composeOpen, suggestionSearch, user, username]);
  const matchingConversations = useMemo(() => {
    const query = search.trim().replace(/^@/, "").toLowerCase();
    if (!query) return conversations;
    return conversations.filter((item) =>
      `${item.with?.username ?? ""} ${item.last_message ?? ""}`.toLowerCase().includes(query),
    );
  }, [conversations, search]);
  const visibleConversations = matchingConversations.slice(0, visibleCount);
  const actionConversation = conversations.find((item) => item.id === actionConversationId) ?? null;

  function cancelLongPress() {
    if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  }

  function beginLongPress(id: string) {
    cancelLongPress();
    longPressTriggered.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      setActionConversationId(id);
    }, 520);
  }

  async function runConversationAction(
    conversationId: string,
    action: "archive" | "unarchive" | "mute" | "unmute" | "pin" | "unpin" | "delete" | "follow",
  ) {
    try {
      await updatePreference({ data: { conversation_id: conversationId, action } });
      await queryClient.invalidateQueries({ queryKey: ["conversations", user?.uid] });
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Could not update this conversation.");
    } finally {
      setActionConversationId(null);
    }
  }

  async function handleStartConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      void navigate({ to: "/auth" });
      return;
    }
    const cleanUsername = username.trim().replace(/^@/, "");
    if (!cleanUsername) {
      setComposeError("Enter a Candid username to start a chat.");
      return;
    }
    setStartingConversation(true);
    setComposeError("");
    try {
      const result = await createConversation({ data: { username: cleanUsername } });
      setComposeOpen(false);
      setUsername("");
      void queryClient.invalidateQueries({ queryKey: ["conversations", user.uid] });
      void navigate({ to: "/messages/$id", params: { id: result.conversation_id } });
    } catch (error) {
      setComposeError(
        error instanceof Error ? error.message : "Could not start this conversation.",
      );
    } finally {
      setStartingConversation(false);
    }
  }

  const actionButtons = actionConversation ? (
    <div
      className={cn(
        "grid",
        isMobile ? "w-full divide-y divide-border border-y border-border" : "gap-2",
      )}
    >
      <Button
        variant={isMobile ? "ghost" : "outline"}
        className={cn(
          "justify-start",
          isMobile ? "h-14 w-full rounded-none px-5 shadow-none" : "rounded-xl",
        )}
        onClick={() =>
          void runConversationAction(
            actionConversation.id,
            actionConversation.pinned ? "unpin" : "pin",
          )
        }
      >
        <Pin className="mr-2 size-4" />{" "}
        {actionConversation.pinned ? "Unpin conversation" : "Pin conversation"}
      </Button>
      <Button
        variant={isMobile ? "ghost" : "outline"}
        className={cn(
          "justify-start",
          isMobile ? "h-14 w-full rounded-none px-5 shadow-none" : "rounded-xl",
        )}
        onClick={() =>
          void runConversationAction(
            actionConversation.id,
            actionConversation.muted ? "unmute" : "mute",
          )
        }
      >
        <BellOff className="mr-2 size-4" />{" "}
        {actionConversation.muted ? "Unmute conversation" : "Mute conversation"}
      </Button>
      <Button
        variant={isMobile ? "ghost" : "outline"}
        className={cn(
          "justify-start",
          isMobile ? "h-14 w-full rounded-none px-5 shadow-none" : "rounded-xl",
        )}
        onClick={() =>
          void runConversationAction(actionConversation.id, showArchived ? "unarchive" : "archive")
        }
      >
        <Archive className="mr-2 size-4" />{" "}
        {showArchived ? "Move to inbox" : "Archive conversation"}
      </Button>
      <Button
        variant={isMobile ? "ghost" : "outline"}
        className={cn(
          "justify-start",
          isMobile ? "h-14 w-full rounded-none px-5 shadow-none" : "rounded-xl",
        )}
        onClick={() => void runConversationAction(actionConversation.id, "follow")}
      >
        <UserPlus className="mr-2 size-4" /> Follow @{actionConversation.with?.username ?? "member"}
      </Button>
      <Button
        variant="ghost"
        className={cn(
          "justify-start text-destructive hover:text-destructive",
          isMobile
            ? "h-14 w-full rounded-none px-5 shadow-none hover:bg-destructive/5"
            : "rounded-xl",
        )}
        onClick={() => void runConversationAction(actionConversation.id, "delete")}
      >
        <Trash2 className="mr-2 size-4" /> Remove from my inbox
      </Button>
    </div>
  ) : null;

  return (
    <div
      ref={listRef}
      className={cn(embedded ? "mx-auto max-w-2xl" : "-mx-4 max-w-none md:mx-auto md:max-w-5xl")}
    >
      {!embedded ? (
        <header className="border-b border-border bg-background px-4 pb-5 pt-4 sm:px-6 md:hidden">
          <div className="flex items-center gap-4">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Back to feed"
              className="!size-12 rounded-full border-2 bg-card"
              onClick={() => void navigate({ to: "/" })}
            >
              <ArrowLeft className="size-5" />
            </Button>
            <h1 className="min-w-0 flex-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Messages
            </h1>
            {user ? (
              <MessageAppearanceSettings className="size-11 border border-border bg-card" />
            ) : null}
          </div>
        </header>
      ) : null}

      <div className={cn("px-4 pt-5 sm:px-6", !embedded && "md:pt-6")}>
        {!embedded && user ? (
          <div
            className="mb-3 flex items-center gap-2"
            role="tablist"
            aria-label="Conversation folders"
          >
            <Button
              type="button"
              size="sm"
              variant={showArchived ? "outline" : "default"}
              role="tab"
              aria-selected={!showArchived}
              onClick={() => {
                setShowArchived(false);
                setActionConversationId(null);
              }}
              className="rounded-full"
            >
              <Inbox className="mr-1.5 size-4" /> Inbox
            </Button>
            <Button
              type="button"
              size="sm"
              variant={showArchived ? "default" : "outline"}
              role="tab"
              aria-selected={showArchived}
              onClick={() => {
                setShowArchived(true);
                setActionConversationId(null);
              }}
              className="rounded-full"
            >
              <Archive className="mr-1.5 size-4" /> Archive
            </Button>
          </div>
        ) : null}
        <label className="relative block">
          <Search className="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="h-10 rounded-[0.3rem] border-2 bg-card pl-12 text-base shadow-sm placeholder:text-muted-foreground/80"
          />
        </label>
        {!embedded ? (
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground sm:text-lg"></p>
        ) : null}
        {!user && !loading && !embedded ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            onClick={() => void navigate({ to: "/auth" })}
          >
            Sign in for private messages
          </Button>
        ) : null}
      </div>

      {loading || (isLoading && Boolean(user)) ? (
        <div className="mt-6 space-y-0 border-y border-border bg-background">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-24 animate-pulse border-b border-border bg-secondary/60"
            />
          ))}
        </div>
      ) : emailVerificationRequired ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 border-y border-border bg-background px-4 py-8 text-center sm:px-6"
          role="alert"
        >
          <p className="font-medium">Verify your email to access messages</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your conversations are still here. Verify your email, then come back to view them.
          </p>
          <Button asChild className="mt-4" size="sm">
            <Link to="/verify-email">Verify email</Link>
          </Button>
        </motion.div>
      ) : isError ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 border-y border-border bg-background px-4 py-8 text-center sm:px-6"
          role="alert"
        >
          <p className="font-medium">We couldn&apos;t load your conversations</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your messages are still here. Check your connection and try again.
          </p>
          <Button
            className="mt-4"
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            {isFetching ? "Trying again…" : "Try again"}
          </Button>
        </motion.div>
      ) : conversations.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 border-y border-border bg-background px-4 py-10 text-center sm:px-6"
        >
          <Sparkles className="mx-auto size-8 text-primary" />
          <p className="mt-4 font-medium">
            {showArchived ? "No archived conversations" : "No conversations yet"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {showArchived
              ? "Conversations you archive will appear here."
              : "Open someone's profile and tap Message to start a chat."}
          </p>
        </motion.div>
      ) : matchingConversations.length === 0 ? (
        <div className="mt-6 border-y border-border bg-background px-4 py-8 text-center sm:px-6">
          <Search className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-3 font-semibold">No chats match “{search.trim()}”</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try a username or a word from a message.
          </p>
        </div>
      ) : (
        <ul className={cn("mt-6 border-y border-border bg-background", embedded && "mt-4")}>
          <AnimatePresence initial={false}>
            {visibleConversations.map((item, index) => (
              <motion.li
                key={item.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0, transition: { delay: index * 0.03 } }}
                exit={{ opacity: 0 }}
                className={cn(
                  "border-b border-border last:border-b-0",
                  item.unread > 0 && "border-l-4 border-l-primary bg-primary/[0.07]",
                )}
              >
                <div
                  className="flex min-h-24 w-full items-center gap-4 px-4 py-4 transition-colors hover:bg-secondary/30 sm:px-5"
                  onTouchStart={() => beginLongPress(item.id)}
                  onTouchEnd={cancelLongPress}
                  onTouchMove={cancelLongPress}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setActionConversationId(item.id);
                  }}
                  onClickCapture={(event) => {
                    if (!longPressTriggered.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    longPressTriggered.current = false;
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Open conversation with @${item.with?.username ?? "member"}`}
                    onClick={() => {
                      if (onSelectConversation) onSelectConversation(item.id);
                      else void navigate({ to: "/messages/$id", params: { id: item.id } });
                    }}
                    className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="relative block">
                      <ProfileAvatar
                        photoUrl={item.with?.photo_url}
                        initials={item.with?.username?.slice(0, 2) ?? "??"}
                        className="size-14 border border-border/70 text-lg uppercase"
                      />
                      {item.with?.id && onlineUsers.has(item.with.id) ? (
                        <span
                          className="absolute bottom-0 right-0 size-3.5 rounded-full border-2 border-background bg-emerald-500"
                          aria-label="Online"
                        />
                      ) : null}
                    </span>
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {item.with?.username ? (
                        <Link
                          to="/u/$username"
                          params={{ username: item.with.username }}
                          className="truncate font-display text-base font-bold hover:text-primary sm:text-lg"
                        >
                          @{item.with.username}
                        </Link>
                      ) : (
                        <span className="truncate font-medium">Member</span>
                      )}
                      {item.with?.verified ? (
                        <BadgeCheck className="size-4 shrink-0 text-primary" />
                      ) : null}
                      <MembershipBadge
                        tier={item.with?.membership_tier}
                        official={item.with?.official}
                      />
                      <span className="ml-auto shrink-0 pl-2 text-sm font-semibold text-muted-foreground">
                        {timeAgo(item.last_message_at)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectConversation) onSelectConversation(item.id);
                        else void navigate({ to: "/messages/$id", params: { id: item.id } });
                      }}
                      className={cn(
                        "mt-1 block w-full truncate text-left text-sm text-muted-foreground sm:text-base",
                        item.unread > 0 && "font-semibold text-foreground",
                      )}
                    >
                      {item.mine ? "You: " : ""}
                      {item.last_message || "Say hello"}
                    </button>
                  </span>
                  {item.unread > 0 ? (
                    <span
                      aria-label={`${item.unread} unread messages`}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
                    >
                      {item.unread > 9 ? "9+" : item.unread}
                    </span>
                  ) : null}
                  <span className="flex shrink-0 items-center gap-1">
                    {item.pinned ? (
                      <Pin className="size-3.5 text-primary" aria-label="Pinned conversation" />
                    ) : null}
                    {item.muted ? (
                      <BellOff
                        className="size-3.5 text-muted-foreground"
                        aria-label="Muted conversation"
                      />
                    ) : null}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={"Conversation actions for @" + (item.with?.username ?? "member")}
                      className="size-9 rounded-full"
                      onClick={() => setActionConversationId(item.id)}
                    >
                      <MoreHorizontal className="size-5" />
                    </Button>
                  </span>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {!search.trim() &&
      visibleConversations.length > 0 &&
      (conversations.length > visibleConversations.length || hasNextPage) ? (
        <div className="flex flex-col items-center gap-2 px-4 py-5 sm:px-6">
          <p className="text-xs text-muted-foreground">
            {hasNextPage
              ? `Showing ${visibleConversations.length.toLocaleString()} conversations loaded so far`
              : `Showing ${visibleConversations.length.toLocaleString()} of ${conversations.length.toLocaleString()} conversations`}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={isFetchingNextPage}
            onClick={(event) => {
              if (visibleCount < conversations.length) {
                expandBy(20, event.currentTarget);
              } else if (hasNextPage) {
                const anchor = event.currentTarget;
                void fetchNextPage().then((result) => {
                  if (result.isSuccess) expandBy(20, anchor);
                });
              }
            }}
          >
            {isFetchingNextPage
              ? "Loading conversations…"
              : visibleCount < conversations.length
                ? "Show 20 more"
                : "Load next 20 conversations"}
          </Button>
        </div>
      ) : null}

      <Dialog
        open={composeOpen}
        onOpenChange={(open) => {
          if (!startingConversation) setComposeOpen(open);
          if (!open) {
            setComposeError("");
            setUsername("");
            setSuggestions([]);
          }
        }}
      >
        <DialogContent className="rounded-t-[2rem] border-0 p-0 sm:max-w-md sm:rounded-[2rem]">
          <div className="flex h-[min(88dvh,42rem)] flex-col bg-background">
            <div className="flex items-center justify-between border-b border-border px-4 pb-3 pt-4">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  New message
                </p>
                <DialogTitle className="mt-1 font-display text-2xl">Who to message</DialogTitle>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close new message"
                onClick={() => setComposeOpen(false)}
                className="rounded-full"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>

            <div className="border-b border-border bg-background px-4 pb-4 pt-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setComposeError("");
                  }}
                  placeholder="Search by @username"
                  aria-label="Search users to message"
                  className="h-12 rounded-full border-2 bg-card pl-11 text-base"
                  maxLength={21}
                />
              </div>
            </div>

            <form
              onSubmit={(event) => void handleStartConversation(event)}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 overflow-y-auto px-3 py-3">
                {suggestionsLoading ? (
                  <div className="space-y-2 px-1 py-2">
                    <div className="h-10 animate-pulse rounded-xl bg-secondary/70" />
                    <div className="h-10 animate-pulse rounded-xl bg-secondary/70" />
                  </div>
                ) : suggestions.length > 0 ? (
                  <div className="space-y-1">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion.username}
                        type="button"
                        onClick={() => {
                          setUsername(suggestion.username);
                          setSuggestions([]);
                        }}
                        className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-secondary/70"
                      >
                        <ProfileAvatar
                          photoUrl={suggestion.photoUrl}
                          initials={suggestion.username.slice(0, 1).toUpperCase()}
                          className="size-9 text-xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">@{suggestion.username}</div>
                        </div>
                        <span className="text-xs text-muted-foreground">Message</span>
                      </button>
                    ))}
                  </div>
                ) : username.trim() && !suggestionsLoading ? (
                  <div className="flex min-h-full items-center justify-center px-6 py-10 text-center">
                    <p className="text-sm text-muted-foreground">No matching account found.</p>
                  </div>
                ) : (
                  <div className="flex min-h-full items-center justify-center px-6 py-10 text-center">
                    <p className="text-sm text-muted-foreground">
                      Type a username to find someone.
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-border bg-background px-4 py-3">
                {composeError ? (
                  <p className="mb-3 text-sm text-destructive">{composeError}</p>
                ) : null}
                <DialogFooter className="sm:justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    disabled={startingConversation}
                    onClick={() => setComposeOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="rounded-full"
                    disabled={startingConversation || !username.trim()}
                  >
                    {startingConversation ? "Opening chat…" : "Start chat"}
                  </Button>
                </DialogFooter>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>
      <Drawer
        open={isMobile && Boolean(actionConversation)}
        onOpenChange={(open) => !open && setActionConversationId(null)}
      >
        <DrawerContent className="max-h-[85dvh] overflow-y-auto rounded-t-3xl px-0 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="relative px-5 pb-4 pt-3 text-center">
            <DrawerTitle>Chat with @{actionConversation?.with?.username ?? "member"}</DrawerTitle>
            <DrawerDescription>Manage this conversation in your inbox.</DrawerDescription>
            <DrawerClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close conversation actions"
                className="absolute right-0 top-1"
              >
                <X className="size-4" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          {actionButtons}
        </DrawerContent>
      </Drawer>
      <Dialog
        open={!isMobile && Boolean(actionConversation)}
        onOpenChange={(open) => !open && setActionConversationId(null)}
      >
        <DialogContent className="rounded-t-3xl p-5 sm:max-w-sm sm:rounded-3xl">
          <DialogHeader>
            <DialogTitle>Chat with @{actionConversation?.with?.username ?? "member"}</DialogTitle>
            <DialogDescription>Manage this conversation in your inbox.</DialogDescription>
          </DialogHeader>
          {actionButtons}
        </DialogContent>
      </Dialog>
    </div>
  );
}
