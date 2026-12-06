import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MapPin, Star, Trash2, Users } from "lucide-react";
import {
  getCompanyIntel,
  getMyCompanyRating,
  getMyCompanyRatingEligibility,
  deleteMyCompanyRatingFn,
  setCompanyLocation,
} from "@/lib/company.functions";
import { getOnboardingState } from "@/lib/onboarding.functions";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { notify as toast } from "@/lib/notifications-store";
import { CompanyRatingDialog } from "@/components/site/company-rating-dialog";
import { MapModal } from "@/components/site/map-modal";

export function companyIntelQueryKey(companyId: string) {
  return ["company-intel", companyId] as const;
}

export function useCompanyIntel(companyId: string) {
  return useQuery({
    queryKey: companyIntelQueryKey(companyId),
    queryFn: () => getCompanyIntel({ data: { company_id: companyId } }),
  });
}

/** Location chip on a story — hidden entirely when the employer has no location. */
export function StoryLocationTag({
  companyId,
  county,
}: {
  companyId: string;
  county: string | null;
}) {
  const { data } = useCompanyIntel(companyId);
  const [open, setOpen] = useState(false);
  const location = data?.location;
  if (!location) return null;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-primary"
      >
        <MapPin className="size-3" /> {location.label ?? county ?? "View on map"}
      </button>
      <MapModal
        open={open}
        onOpenChange={setOpen}
        target={{
          label: location.label,
          lat: location.lat,
          lng: location.lng,
          map_url: location.map_url,
        }}
      />
    </>
  );
}

export function CompanyIntelPanel({
  companyId,
  companyName,
  metooTotal,
}: {
  companyId: string;
  companyName: string;
  metooTotal: number;
}) {
  const { user } = useAuth();
  const intel = useCompanyIntel(companyId);
  const getMyRating = useServerFn(getMyCompanyRating);
  const removeRating = useServerFn(deleteMyCompanyRatingFn);
  const checkRatingEligibility = useServerFn(getMyCompanyRatingEligibility);
  const myRating = useQuery({
    queryKey: ["my-company-rating", user?.uid ?? null, companyId],
    queryFn: () => getMyRating({ data: { company_id: companyId } }),
    enabled: Boolean(user),
  });
  const ratingEligibility = useQuery({
    queryKey: ["company-rating-eligibility", user?.uid ?? null, companyId],
    queryFn: () => checkRatingEligibility({ data: { company_id: companyId } }),
    enabled: Boolean(user),
  });
  const [rateOpen, setRateOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [deletingRating, setDeletingRating] = useState(false);

  const data = intel.data;
  const location = data?.location ?? null;

  async function deleteRating() {
    if (!user || !myRating.data) return;
    const confirmed = window.confirm(
      `Delete your rating for ${companyName}? It will be removed from the company totals, and you can rate again afterward.`,
    );
    if (!confirmed) return;

    setDeletingRating(true);
    try {
      await removeRating({ data: { company_id: companyId } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-company-rating", user.uid, companyId] }),
        queryClient.invalidateQueries({ queryKey: ["company-intel", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["company"] }),
      ]);
      toast.success("Your rating was deleted. You can rate this company again.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete your rating");
    } finally {
      setDeletingRating(false);
    }
  }

  return (
    <div className="space-y-4 xl:space-y-2">
      <div className="rounded-2xl border border-border bg-card p-5 xl:home-surface xl:rounded-[0.3rem] xl:p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">What people say</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {data?.respondents ?? 0} people answered the questionnaire
            </p>
          </div>
          {myRating.data ? (
            <Button
              size="sm"
              variant="outline"
              className="xl:h-8 xl:rounded-[0.3rem] xl:px-2 xl:text-xs"
              disabled={deletingRating}
              onClick={() => void deleteRating()}
            >
              {deletingRating ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Delete rating
            </Button>
          ) : myRating.isSuccess && myRating.data === null && ratingEligibility.data ? (
            <Button
              size="sm"
              className="xl:h-8 xl:rounded-[0.3rem] xl:px-2 xl:text-xs"
              onClick={() => setRateOpen(true)}
            >
              <Star className="size-4" /> Rate
            </Button>
          ) : null}
        </div>
        {ratingEligibility.isError ? (
          <p className="mt-2 text-xs text-destructive">
            Rating eligibility could not be checked. Try again later.
          </p>
        ) : null}
        {myRating.isError ? (
          <p className="mt-2 text-xs text-destructive">
            Your existing rating could not be checked, so rating actions are temporarily unavailable.
          </p>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-3 text-center xl:mt-3 xl:gap-2">
          <div className="rounded-xl border border-border/60 p-3 xl:rounded-[0.3rem] xl:p-2">
            <p className="text-xl font-semibold text-primary xl:text-base">
              {data?.would_work_here_pct === null || data?.would_work_here_pct === undefined
                ? "—"
                : `${data.would_work_here_pct}%`}
            </p>
            <p className="text-[11px] text-muted-foreground">would work here</p>
          </div>
          <div className="rounded-xl border border-border/60 p-3 xl:rounded-[0.3rem] xl:p-2">
            <p className="inline-flex items-center gap-1 text-xl font-semibold xl:text-base">
              <Users className="size-4 text-muted-foreground" /> {metooTotal}
            </p>
            <p className="text-[11px] text-muted-foreground">“me too” on these stories</p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {intel.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : (data?.reasons.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">
              No red flags reported yet. Be the first to answer.
            </p>
          ) : (
            data?.reasons.slice(0, 6).map((item) => (
              <div key={item.reason}>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{item.reason}</span>
                  <span>{item.pct}%</span>
                </div>
                <Progress value={item.pct} className="mt-1 h-1.5" />
              </div>
            ))
          )}
        </div>
      </div>

      {location ? (
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          className="flex w-full items-center gap-2 rounded-2xl border border-border bg-card p-4 text-left text-sm transition hover:border-primary/50 xl:home-surface xl:rounded-[0.3rem] xl:p-3 xl:text-xs"
        >
          <MapPin className="size-4 text-primary" />
          <span className="flex-1">{location.label ?? "View this employer on the map"}</span>
          <span className="text-xs text-primary">Open map</span>
        </button>
      ) : null}

      <CompanyLocationPrompt companyId={companyId} hasLocation={Boolean(location)} />

      {location ? (
        <MapModal
          open={mapOpen}
          onOpenChange={setMapOpen}
          target={{
            label: location.label,
            lat: location.lat,
            lng: location.lng,
            map_url: location.map_url,
          }}
        />
      ) : null}

      <CompanyRatingDialog
        open={rateOpen}
        onOpenChange={setRateOpen}
        companyId={companyId}
        companyName={companyName}
      />
    </div>
  );
}

/** Only company accounts see this, and only until a location exists. */
function CompanyLocationPrompt({
  companyId,
  hasLocation,
}: {
  companyId: string;
  hasLocation: boolean;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const stateFn = useServerFn(getOnboardingState);
  const save = useServerFn(setCompanyLocation);
  const [label, setLabel] = useState("");
  const [mapUrl, setMapUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinning, setPinning] = useState(false);

  const state = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? "anon"],
    queryFn: () => stateFn(),
    enabled: Boolean(user),
  });

  if (!user || hasLocation || state.data?.accountType !== "company") return null;

  async function persist(lat: number | null, lng: number | null) {
    setBusy(true);
    try {
      await save({
        data: {
          company_id: companyId,
          label: label.trim() || null,
          map_url: mapUrl.trim() || null,
          lat,
          lng,
        },
      });
      await queryClient.invalidateQueries({ queryKey: companyIntelQueryKey(companyId) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the location");
    } finally {
      setBusy(false);
    }
  }

  function pin() {
    if (!navigator.geolocation) {
      toast.error("This device cannot share a location.");
      return;
    }
    setPinning(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPinning(false);
        void persist(position.coords.latitude, position.coords.longitude);
      },
      () => {
        setPinning(false);
        toast.error("Location permission denied. Paste a map link instead.");
      },
    );
  }

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 xl:rounded-[0.3rem] xl:p-3">
      <h2 className="text-sm font-semibold xl:text-xs">Add your workplace location</h2>
      <p className="mt-1 text-xs text-muted-foreground xl:text-[11px]">
        Pin it automatically or paste a map link. Location tags on stories stay hidden until you do.
      </p>
      <div className="mt-3 space-y-2">
        <div className="space-y-1.5">
          <Label htmlFor="loc-label" className="xl:text-xs">
            Label
          </Label>
          <Input
            id="loc-label"
            className="xl:h-8 xl:rounded-[0.3rem] xl:text-xs"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Head office, Westlands"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="loc-url" className="xl:text-xs">
            Map link
          </Label>
          <Input
            id="loc-url"
            className="xl:h-8 xl:rounded-[0.3rem] xl:text-xs"
            value={mapUrl}
            onChange={(event) => setMapUrl(event.target.value)}
            placeholder="https://maps.google.com/..."
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1 xl:h-8 xl:rounded-[0.3rem] xl:text-xs"
            disabled={pinning || busy}
            onClick={pin}
          >
            {pinning ? <Loader2 className="size-4 animate-spin" /> : <MapPin className="size-4" />}
            Auto-pin
          </Button>
          <Button
            className="flex-1 xl:h-8 xl:rounded-[0.3rem] xl:text-xs"
            disabled={busy || !mapUrl.trim()}
            onClick={() => void persist(null, null)}
          >
            Save link
          </Button>
        </div>
      </div>
    </div>
  );
}
