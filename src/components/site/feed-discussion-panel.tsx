import { useState } from "react";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock3, Heart, MessageCircle, TrendingUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CommentThread,
  type CommentSortMode,
  type ThreadComment,
} from "@/components/site/comment-thread";
import type { PublicStory } from "@/components/site/story-card";
import { getStory } from "@/lib/public.functions";
import { cn } from "@/lib/utils";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { formatCount } from "@/lib/utils";

const sortOptions: { value: CommentSortMode; label: string; icon: typeof TrendingUp }[] = [
  { value: "top", label: "Top", icon: TrendingUp },
  { value: "newest", label: "Newest", icon: Clock3 },
  { value: "helpful", label: "Helpful", icon: Heart },
];

export function FeedDiscussionPanel({
  story,
  onClose,
}: {
  story: PublicStory;
  onClose: () => void;
}) {
  const [sortMode, setSortMode] = useState<CommentSortMode>("top");
  const fetchStory = useServerFn(getStory);
  const thread = useQuery({
    queryKey: ["story", story.id],
    queryFn: () => fetchStory({ data: { id: story.id! } }),
    enabled: Boolean(story.id),
  });
  const comments = thread.data?.comments ?? [];
  const total = Math.max(
    thread.data?.commentTotal ?? story.comment_count ?? countComments(comments),
    comments.length,
  );

  return (
    <motion.aside
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      aria-label="Post discussion"
      className="sticky top-20 flex h-[min(72dvh,52rem)] min-h-[34rem] w-full min-w-0 flex-col overflow-hidden rounded-[0.3rem] border border-border bg-card/95 shadow-[0_24px_80px_-32px_rgba(0,0,0,0.55)]"
    >
      <header className="shrink-0 border-b border-border bg-card/90 p-5 backdrop-blur-xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              <MessageCircle className="size-3.5" /> Discussion · {formatCount(total)}
            </p>
            <h2 className="mt-2 line-clamp-2 text-lg font-semibold leading-snug">
              {story.title || "Post discussion"}
            </h2>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                {story.company_name || "Employer not listed"}
                {story.company_verified ? <CompanyVerifiedBadge /> : null}
              </span>{" "}
              · Member story
            </p>
          </div>
          <Button variant="ghost" size="icon" className="size-9 shrink-0 rounded-[0.3rem]" onClick={onClose} aria-label="Close discussion">
            <X className="size-5" />
          </Button>
        </div>

        <div
          role="group"
          aria-label="Sort comments"
          className="mt-5 grid grid-cols-3 gap-1 rounded-[0.3rem] border border-border/70 bg-background/70 p-1"
        >
          {sortOptions.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={sortMode === value}
              onClick={() => setSortMode(value)}
              className={cn(
                "flex min-w-0 items-center justify-center gap-2 rounded-[0.3rem] px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground",
                sortMode === value && "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:text-primary-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col px-3 py-2">
        {thread.isPending ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
            <span className="size-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
            Loading discussion…
          </div>
        ) : thread.isError ? (
          <p className="p-5 text-sm text-muted-foreground">
            This discussion couldn’t load. Close it and try again.
          </p>
        ) : (
          <CommentThread
            storyId={story.id!}
            comments={comments}
            total={total}
            commentsHasMore={thread.data?.commentsHasMore ?? false}
            commentsCursor={thread.data?.commentsCursor ?? null}
            sortMode={sortMode}
            panelMode
          />
        )}
      </div>
    </motion.aside>
  );
}

function countComments(comments: ThreadComment[]): number {
  return comments.length;
}
