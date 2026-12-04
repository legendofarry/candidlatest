import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Flame, Star, Undo2 } from "lucide-react";
import { getLeaderboards } from "@/lib/public.functions";
import { formatCount } from "@/lib/utils";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";

const boardsQuery = queryOptions({
  queryKey: ["leaderboards"],
  queryFn: () => getLeaderboards(),
});

export const Route = createFileRoute("/leaderboards")({
  loader: ({ context }) => context.queryClient.ensureQueryData(boardsQuery),
  head: () => ({
    meta: [
      { title: "Kenya employer leaderboards — most reported & best rated | Candid" },
      {
        name: "description",
        content:
          "Live leaderboards of Kenyan employers: most reported workplaces, best rated for pay and respect, and the companies people would actually work for again.",
      },
      { property: "og:title", content: "Kenya employer leaderboards | Candid" },
      {
        property: "og:description",
        content: "Most reported, best rated, and would-work-again rankings from Kenyan workers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LeaderboardsPage,
});

type Row = {
  company_id: string | null;
  slug: string | null;
  name: string | null;
  verified: boolean;
  story_count: number | null;
  overall: number | null;
  rating_count: number | null;
  would_work_again_pct: number | null;
};

function Board({
  title,
  blurb,
  icon,
  rows,
  value,
}: {
  title: string;
  blurb: string;
  icon: React.ReactNode;
  rows: Row[];
  value: (row: Row) => string;
}) {
  return (
    <section className="glass-card animate-rise rounded-2xl border border-border p-5 xl:home-surface xl:rounded-[0.3rem] xl:p-4 xl:shadow-none">
      <div className="flex items-center gap-2">
        <span className="text-primary">{icon}</span>
        <h2 className="font-display text-lg font-semibold xl:text-sm">{title}</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground xl:text-xs">{blurb}</p>
      <ol className="mt-4 space-y-1 xl:mt-3">
        {rows.length === 0 ? (
          <li className="py-6 text-sm text-muted-foreground">Not enough data yet.</li>
        ) : (
          rows.map((row, index) => (
            <li key={row.company_id ?? index}>
              <Link
                to="/companies/$slug"
                params={{ slug: row.slug ?? "" }}
                className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-secondary xl:gap-2 xl:rounded-[0.3rem] xl:py-2"
              >
                <span className="w-6 text-sm font-semibold text-muted-foreground xl:text-xs">{index + 1}</span>
                <span className="flex min-w-0 flex-1 items-center gap-1 truncate text-sm font-medium xl:text-xs">
                  <span className="truncate">{row.name}</span>
                  {row.verified ? <CompanyVerifiedBadge /> : null}
                </span>
                <span className="text-sm font-semibold text-primary xl:text-xs">{value(row)}</span>
              </Link>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}

function LeaderboardsPage() {
  const { data } = useSuspenseQuery(boardsQuery);

  return (
    <div className="space-y-6 xl:space-y-4">
      <header>
        <h1 className="text-3xl font-semibold md:text-4xl xl:text-[28px]">Leaderboards</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground xl:text-sm">
          Rankings built from workplace stories and culture ratings by Kenyan workers.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-3 xl:gap-3">
        <Board
          title="Most reported"
          blurb="Employers with the highest number of published exit stories."
          icon={<Flame className="size-5" />}
          rows={data.mostReported as Row[]}
          value={(row) => `${formatCount(row.story_count)} stories`}
        />
        <Board
          title="Best rated"
          blurb="Highest overall culture score across pay, compliance, respect, workload and growth."
          icon={<Star className="size-5" />}
          rows={data.bestRated as Row[]}
          value={(row) => `${Number(row.overall ?? 0).toFixed(1)}/5`}
        />
        <Board
          title="Would work again"
          blurb="Share of raters who said they would return to this employer."
          icon={<Undo2 className="size-5" />}
          rows={data.wouldReturn as Row[]}
          value={(row) => `${Math.round(Number(row.would_work_again_pct ?? 0))}%`}
        />
      </div>
    </div>
  );
}
