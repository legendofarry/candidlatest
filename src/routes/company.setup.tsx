import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  CircleHelp,
  Flame,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { declareAccountType, getOnboardingState } from "@/lib/onboarding.functions";
import { listCompanyScores } from "@/lib/public.functions";
import { findCompanyClaimMatches } from "@/lib/company-match";
import {
  getMyCompanyAccountApplicationAction,
  submitCompanyAccountApplicationAction,
  saveMyCompanyProfileAction,
  withdrawMyCompanyAccountApplicationAction,
} from "@/lib/company-groups.functions";
import { notify as toast } from "@/lib/notifications-store";

export const Route = createFileRoute("/company/setup")({
  head: () => ({ meta: [{ title: "Company workspace | Candid" }] }),
  component: CompanySetupPage,
});

const applicationQuery = (userId: string | undefined) => ({
  queryKey: ["my-company-account-application", userId ?? null],
  queryFn: () => getMyCompanyAccountApplicationAction(),
  enabled: Boolean(userId),
  refetchInterval: 30_000,
  refetchOnWindowFocus: true,
});

function CompanySetupPage() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const getState = useServerFn(getOnboardingState);
  const submitApplication = useServerFn(submitCompanyAccountApplicationAction);
  const saveCompanyProfile = useServerFn(saveMyCompanyProfileAction);
  const repairAccountType = useServerFn(declareAccountType);
  const getApplication = useServerFn(getMyCompanyAccountApplicationAction);
  const withdrawRequest = useServerFn(withdrawMyCompanyAccountApplicationAction);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [requestType, setRequestType] = useState<"claim_existing" | "new_company">("claim_existing");
  const [roleTitle, setRoleTitle] = useState("");
  const [website, setWebsite] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [confirmAuthority, setConfirmAuthority] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [welcomeCelebration, setWelcomeCelebration] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [country, setCountry] = useState("Kenya");
  const [location, setLocation] = useState("");
  const [industry, setIndustry] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const [setupStep, setSetupStep] = useState(0);
  const [representativeName, setRepresentativeName] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationHint, setLocationHint] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [brandCoverUrl, setBrandCoverUrl] = useState<string | null>(null);
  const [uploadingBrand, setUploadingBrand] = useState(false);
  const [editingRequest, setEditingRequest] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [claimStep, setClaimStep] = useState<0 | 1>(0);

  const state = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => getState(),
    enabled: Boolean(user),
  });
  const companies = useQuery({
    queryKey: ["company-scores"],
    queryFn: () => listCompanyScores(),
    staleTime: 60_000,
  });
  const application = useQuery({ ...applicationQuery(user?.uid), queryFn: () => getApplication() });
  const companyRows = useMemo(
    () => (companies.data?.companies ?? []).filter((company): company is typeof company & { company_id: string; name: string; slug: string } => Boolean(company.company_id && company.name && company.slug)),
    [companies.data?.companies],
  );
  const matchedCompanies = useMemo(() => findCompanyClaimMatches(companyName, companyRows.map((company) => ({ ...company, id: company.company_id })), 5), [companyName, companyRows]);
  const selectedCompany = companyRows.find((company) => company.company_id === selectedCompanyId);

  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!state.data || state.data.accountType === "company") return;
    let signupType = "";
    try { signupType = window.sessionStorage.getItem("candid:signup-account-type") ?? ""; } catch { /* storage may be unavailable */ }
    if (signupType === "company") {
      void repairAccountType({ data: { accountType: "company" } }).then(() => void queryClient.invalidateQueries({ queryKey: ["onboarding-state", user?.uid ?? null] }));
      return;
    }
    void navigate({ to: "/profile" });
  }, [state.data, navigate, repairAccountType, queryClient, user?.uid]);

  useEffect(() => {
    const saved = state.data?.companyProfile;
    if (!saved) return;
    setCompanyName(saved.name);
    setCountry(saved.country);
    setLocation(saved.location);
    setIndustry(saved.industry);
    setCompanyWebsite(saved.website);
    setRepresentativeName(saved.representativeName);
    if (saved.roleTitle) setRoleTitle(saved.roleTitle);
    setLogoUrl(saved.logoUrl);
    setBrandCoverUrl(saved.coverUrl);
    if (state.data?.companyOnboardingComplete) setProfileSaved(true);
  }, [state.data?.companyProfile, state.data?.companyOnboardingComplete]);

  useEffect(() => {
    const saved = application.data;
    if (!saved || saved.status !== "pending_review") return;
    setRequestType(saved.request_type === "new_company" ? "new_company" : "claim_existing");
    setSelectedCompanyId(saved.company_id ?? "");
    setRoleTitle(saved.role_title ?? "");
    setWebsite(saved.company_website ?? "");
    setRegistrationNumber(saved.registration_number ?? "");
  }, [application.data]);

  useEffect(() => {
    if (!application.isFetched || !application.data || application.data.status !== "approved") return;
    setCelebrate(true);
  }, [application.data, application.isFetched]);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("candid:company-account-created") !== "1") return;
      window.sessionStorage.removeItem("candid:company-account-created");
      setWelcomeCelebration(true);
    } catch {
      // The workspace remains usable when session storage is unavailable.
    }
  }, [user?.uid]);

  async function requestCompanyAccess(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if ((requestType === "claim_existing" && !selectedCompanyId) || !confirmAuthority) {
      setError("Choose a matching company page or request a new listing, and confirm that you’re authorized to represent it.");
      return;
    }
    setSubmitting(true);
    try {
      await user?.getIdToken(true);
      await submitApplication({
        data: {
          company_id: requestType === "claim_existing" ? selectedCompanyId : null,
          request_type: requestType,
          role_title: roleTitle,
          website,
          registration_number: registrationNumber,
          confirmed_authority: confirmAuthority,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["my-company-account-application"] });
      setEditingRequest(false);
      setConfirmWithdraw(false);
      toast.success(requestType === "new_company" ? "New company listing request sent" : "Company page request sent", { description: "Candid will review the details." });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not send your request.";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function withdrawCompanyRequest() {
    setWithdrawing(true);
    setError(null);
    try {
      await user?.getIdToken(true);
      await withdrawRequest();
      await queryClient.invalidateQueries({ queryKey: ["my-company-account-application"] });
      await queryClient.invalidateQueries({ queryKey: ["onboarding-state", user?.uid ?? null] });
      setEditingRequest(false);
      setConfirmWithdraw(false);
      toast.success("Company request withdrawn", { description: "Your account remains in company setup. You can submit a request again when ready." });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not withdraw the request.";
      setError(message);
      toast.error(message);
    } finally {
      setWithdrawing(false);
    }
  }

  function cancelRequestEdit() {
    const saved = application.data;
    if (saved?.status === "pending_review") {
      setRequestType(saved.request_type === "new_company" ? "new_company" : "claim_existing");
      setSelectedCompanyId(saved.company_id ?? "");
      setRoleTitle(saved.role_title ?? "");
      setWebsite(saved.company_website ?? "");
      setRegistrationNumber(saved.registration_number ?? "");
    }
    setClaimStep(0);
    setEditingRequest(false);
    setError(null);
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setSubmitting(true);
    try {
      await user?.getIdToken(true);
      await saveCompanyProfile({ data: { company_name: companyName, country, location, industry, website: companyWebsite, representative_name: representativeName, role_title: roleTitle, logo_url: logoUrl, cover_url: brandCoverUrl } });
      try { window.sessionStorage.removeItem("candid:signup-account-type"); } catch { /* profile is saved even if storage is unavailable */ }
      await queryClient.invalidateQueries({ queryKey: ["onboarding-state", user?.uid ?? null] });
      setProfileSaved(true);
      setClaimStep(0);
      toast.success("Company profile saved");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save company profile."); }
    finally { setSubmitting(false); }
  }

  async function uploadBrandImage(file: File | undefined, kind: "logo" | "cover") {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) { setError("Choose an image under 8 MB."); return; }
    const cloudName = import.meta.env["VITE_CLOUDINARY_CLOUD_NAME"]?.trim();
    const preset = import.meta.env["VITE_CLOUDINARY_UPLOAD_PRESET"]?.trim();
    if (!cloudName || !preset) { setError("Image uploads are not configured. You can add branding later."); return; }
    setUploadingBrand(true); setError(null);
    try {
      const body = new FormData(); body.append("file", file); body.append("upload_preset", preset); body.append("folder", "candid-company-profiles");
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, { method: "POST", body });
      const data = await response.json() as { secure_url?: string; error?: { message?: string } };
      if (!response.ok || !data.secure_url) throw new Error(data.error?.message ?? "Image upload failed.");
      if (kind === "logo") setLogoUrl(data.secure_url); else setBrandCoverUrl(data.secure_url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Image upload failed."); }
    finally { setUploadingBrand(false); }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) { setLocationHint("Location is unavailable in this browser. Enter the company location manually."); return; }
    setLocationBusy(true); setLocationHint("Finding your location…");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}`);
        const result = await response.json() as { address?: Record<string, string>; display_name?: string };
        const address = result.address ?? {};
        setLocation([address["city"], address["town"], address["village"], address["county"]].find(Boolean) ?? result.display_name?.split(",")[0] ?? "");
        setCountry(address["country"] ?? country);
        setLocationHint("Detected from this device. Confirm it’s your company’s location.");
      } catch { setLocationHint("Could not look up that location. Enter the company location manually."); }
      finally { setLocationBusy(false); }
    }, () => { setLocationBusy(false); setLocationHint("Location permission wasn’t granted. Enter the company location manually."); }, { timeout: 10000, maximumAge: 60000 });
  }

  if (loading || !user || state.isLoading || application.isLoading) {
    return <div className="flex min-h-[70dvh] items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" />Setting up your company workspace…</div>;
  }

  const status = application.data?.status;

  return (
    <main className="relative left-1/2 min-h-dvh w-screen -translate-x-1/2 bg-background text-foreground lg:static lg:w-full lg:translate-x-0 lg:grid lg:min-h-dvh lg:grid-cols-[minmax(320px,0.78fr)_minmax(0,1.22fr)]">
      <section className="relative isolate flex min-h-0 flex-col justify-between gap-5 overflow-hidden border-b border-border bg-[radial-gradient(ellipse_at_12%_0%,rgba(34,197,94,.21),transparent_46%),linear-gradient(145deg,#101c1a,#0b0c10_72%)] px-5 py-5 text-white sm:px-8 sm:py-9 lg:sticky lg:top-0 lg:h-dvh lg:gap-0 lg:border-b-0 lg:border-r lg:px-12 lg:py-10 xl:px-16">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <motion.div {...(reduceMotion ? {} : { animate: { rotate: 360 }, transition: { duration: 60, repeat: Infinity, ease: "linear" as const } })} className="absolute -right-24 top-14 size-72 rounded-full border border-lime-300/10" />
          <motion.div {...(reduceMotion ? {} : { animate: { y: [0, -12, 0] }, transition: { duration: 6, repeat: Infinity, ease: "easeInOut" as const } })} className="absolute bottom-10 right-[16%] hidden size-24 items-center justify-center rounded-[2rem] border border-lime-200/15 bg-lime-200/[0.04] text-lime-200 shadow-[0_0_90px_-30px_rgba(190,242,100,.25)] lg:flex">
            <Building2 className="size-10 stroke-[1.25]" />
          </motion.div>
          <span className="absolute right-[21%] top-[28%] size-2 rounded-full bg-lime-200 shadow-[0_0_22px_6px_rgba(190,242,100,.28)]" />
        </div>
        <div className="relative z-10 max-w-xl py-0 lg:py-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200">Company workspace</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.045em] sm:text-5xl xl:text-6xl">Show up as the company, <span className="text-primary">with proof.</span></h1>
        </div>
      </section>

      <section className="min-w-0 px-5 pb-12 pt-5 sm:px-8 sm:pt-7 lg:h-dvh lg:overflow-y-auto lg:px-12 lg:pb-14 lg:pt-10 xl:px-16">
        <div className="mx-auto w-full max-w-4xl">
          <header className="border-b border-border pb-7 sm:pb-9">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary"><Sparkles className="size-4" />{status === "pending_review" ? "Company request under review" : profileSaved ? "Company profile complete" : "Company onboarding"}</div>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{status === "pending_review" ? "Your request is with Candid." : profileSaved ? "Claim a company page" : "Set up your company profile"}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">{status === "pending_review" ? "Your account remains in company setup while Candid reviews the company and representative. You can sign out and return later; sign-in will bring you back here until a decision is made." : profileSaved ? "Select the existing Candid company page you represent. We will review your website, verified email domain, and role before enabling official tools." : "Add a few details about your organization first. You can request a reviewed directory claim afterward."}</p>
          </header>

          {celebrate || welcomeCelebration ? (
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 overflow-hidden">
              {Array.from({ length: 22 }, (_, index) => (
                <motion.span key={index} initial={{ opacity: 0, y: -24, rotate: 0 }} animate={{ opacity: [0, 1, 1, 0], y: [0, 180 + (index % 5) * 38], x: [(index % 2 ? -1 : 1) * ((index * 31) % 270), (index % 2 ? -1 : 1) * ((index * 53) % 380)], rotate: 300 + index * 35 }} transition={{ duration: 2.2 + (index % 5) * 0.22, delay: (index % 8) * 0.08, ease: "easeOut" }} style={{ left: `${(index * 47) % 100}%` }} className={`absolute top-0 h-3 w-2 ${index % 3 === 0 ? "bg-primary" : index % 3 === 1 ? "bg-emerald-300" : "bg-amber-200"}`} />
              ))}
            </div>
          ) : null}

          {welcomeCelebration ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-40 flex items-center justify-center bg-background/90 px-6 text-center backdrop-blur-md">
              <div className="max-w-xl">
                <motion.span initial={{ scale: 0.6, rotate: -15 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 230, damping: 15 }} className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary"><Building2 className="size-9" /></motion.span>
                <p className="mt-7 text-xs font-semibold uppercase tracking-[0.2em] text-primary">Welcome to Candid</p>
                <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-6xl">Set up your company account.</h2>
                <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-muted-foreground">Complete your organization profile and send a page request for review. Company tools open after Candid approves the business and its representative.</p>
                <Button onClick={() => setWelcomeCelebration(false)} className="mt-7 h-12 rounded-full px-7">Start company setup <ArrowRight className="size-4" /></Button>
              </div>
            </motion.div>
          ) : null}

          {!profileSaved ? <form onSubmit={saveProfile} className="space-y-6 border-b border-border py-7 sm:py-9">
            <div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Company setup - Step {setupStep + 1} of 4</p><h3 className="mt-2 font-display text-2xl font-semibold">{["Company basics", "Company location", "Company details", "Your details"][setupStep]}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Your company profile is separate from claiming a directory page. It does not enable official replies.</p><div className="mt-5 flex gap-1.5">{[0,1,2,3].map(step => <span key={step} className={step <= setupStep ? "h-1 flex-1 rounded-full bg-primary" : "h-1 flex-1 rounded-full bg-muted"} />)}</div></div>
            {setupStep === 0 ? <div className="space-y-4"><div className="space-y-2"><Label htmlFor="company-profile-name">Company name</Label><Input id="company-profile-name" value={companyName} onChange={e => setCompanyName(e.target.value)} required maxLength={160} placeholder="e.g. Safaricom" /></div><div className="space-y-2"><Label htmlFor="company-profile-website">Company website <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="company-profile-website" type="url" value={companyWebsite} onChange={e => setCompanyWebsite(e.target.value)} placeholder="https://company.co.ke" /></div></div> : null}
            {setupStep === 1 ? <div className="space-y-4"><p className="text-sm text-muted-foreground">Add the company office or headquarters. Use your device location as a starting point, then confirm it is the company location.</p><Button type="button" variant="outline" onClick={useCurrentLocation} disabled={locationBusy} className="h-12 w-full"><MapPin className="size-4" />{locationBusy ? "Finding location..." : "Use my current location"}</Button>{locationHint ? <p className="text-xs text-muted-foreground">{locationHint}</p> : null}<div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="company-profile-country">Country</Label><Input id="company-profile-country" value={country} onChange={e => setCountry(e.target.value)} required maxLength={100} /></div><div className="space-y-2"><Label htmlFor="company-profile-location">City or location</Label><Input id="company-profile-location" value={location} onChange={e => setLocation(e.target.value)} required maxLength={160} placeholder="e.g. Nairobi" /></div></div></div> : null}
            {setupStep === 2 ? <div className="space-y-2"><Label htmlFor="company-profile-industry">Industry</Label><Input id="company-profile-industry" value={industry} onChange={e => setIndustry(e.target.value)} required maxLength={120} placeholder="e.g. Technology" /></div> : null}
            {setupStep === 3 ? <div className="space-y-4"><div className="space-y-2"><Label htmlFor="representative-name">Your name</Label><Input id="representative-name" value={representativeName} onChange={e => setRepresentativeName(e.target.value)} required maxLength={120} autoComplete="name" placeholder="Your name" /></div><div className="space-y-2"><Label htmlFor="representative-role">Your role</Label><Input id="representative-role" value={roleTitle} onChange={e => setRoleTitle(e.target.value)} required maxLength={120} placeholder="e.g. Communications lead" /></div><p className="text-xs leading-5 text-muted-foreground">Each representative uses their own Candid login. Your role helps with a later claim review but does not verify authority.</p><div className="border-t border-border pt-4"><p className="text-sm font-medium">Company branding <span className="font-normal text-muted-foreground">? Optional</span></p><p className="mt-1 text-xs leading-5 text-muted-foreground">Add these now or skip. You can update company branding later.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="space-y-2 text-xs text-muted-foreground">Logo<Input type="file" accept="image/*" disabled={uploadingBrand} onChange={e => void uploadBrandImage(e.target.files?.[0], "logo")} /></label><label className="space-y-2 text-xs text-muted-foreground">Cover image<Input type="file" accept="image/*" disabled={uploadingBrand} onChange={e => void uploadBrandImage(e.target.files?.[0], "cover")} /></label></div>{logoUrl ? <img src={logoUrl} alt="Company logo preview" className="mt-3 size-14 rounded-xl object-cover" /> : null}{brandCoverUrl ? <img src={brandCoverUrl} alt="Company cover preview" className="mt-3 h-24 w-full rounded-xl object-cover" /> : null}{uploadingBrand ? <p className="mt-2 text-xs text-muted-foreground">Uploading image...</p> : null}</div></div> : null}
            {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}<div className="flex gap-3">{setupStep > 0 ? <Button type="button" variant="outline" onClick={() => setSetupStep(step => step - 1)} className="h-12 rounded-full px-5"><ArrowLeft className="size-4" />Back</Button> : null}{setupStep < 3 ? <Button type="button" disabled={(setupStep === 0 && !companyName.trim()) || (setupStep === 1 && (!country.trim() || !location.trim())) || (setupStep === 2 && !industry.trim())} onClick={() => setSetupStep(step => step + 1)} className="h-12 flex-1 rounded-full">Continue<ArrowRight className="size-4" /></Button> : <Button type="submit" disabled={submitting} className="h-12 flex-1 rounded-full">{submitting ? "Saving?" : "Save company profile"}<ArrowRight className="size-4" /></Button>}</div>
          </form> : <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-5"><div><p className="font-medium">{companyName}</p><p className="text-sm text-muted-foreground">{industry} ? {location}, {country}</p></div><Button variant="outline" onClick={() => setProfileSaved(false)}>Edit profile</Button></div>}
          {profileSaved && (status === "approved" ? (
            <section className="py-10 sm:py-14">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-emerald-400/10 text-emerald-300"><BadgeCheck className="size-7" /></span>
              <h3 className="mt-5 font-display text-2xl font-semibold">Company page verified</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Your organization can now publish clearly labeled official updates when its account has Premium. Worker stories remain controlled by their authors and Candid’s community rules.</p>
              <Button asChild className="mt-6 h-12 rounded-full px-6"><Link to="/companies/$slug" params={{ slug: application.data?.company_slug ?? "" }}>Open company page <ArrowRight className="size-4" /></Link></Button>
            </section>
          ) : status === "pending_review" && !editingRequest ? (
            <section className="py-8 sm:py-12">
              <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300"><span className="flex size-11 items-center justify-center rounded-2xl bg-amber-400/10"><ShieldCheck className="size-5" /></span>Company request · under review</div>
              <h3 className="mt-6 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Candid is reviewing your request.</h3>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">Your account will stay in company setup while we review the business and your authority to represent it. Until approval, the proposed page is unpublished and this account has no official presence or company tools. You can leave and return later; sign-in will bring you back here.</p>
              <div className="mt-8 grid gap-0 border-y border-border sm:grid-cols-3">
                <div className="flex gap-3 border-b border-border py-4 sm:border-b-0 sm:border-r sm:pr-5"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">1</span><div><p className="text-sm font-semibold">Request sent</p><p className="mt-1 text-xs text-muted-foreground">{application.data?.created_at ? new Date(application.data.created_at).toLocaleDateString("en-KE") : "Submitted"}</p></div></div>
                <div className="flex gap-3 border-b border-border py-4 sm:border-b-0 sm:border-r sm:px-5"><span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-amber-400/10 text-xs font-bold text-amber-600 dark:text-amber-300">2</span><div><p className="text-sm font-semibold">Candid review</p><p className="mt-1 text-xs text-muted-foreground">Business and representative checks</p></div></div>
                <div className="flex gap-3 py-4 sm:pl-5"><span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-xs font-bold text-muted-foreground">3</span><div><p className="text-sm font-semibold">Company workspace</p><p className="mt-1 text-xs text-muted-foreground">Opens after approval</p></div></div>
              </div>
              <dl className="mt-7 grid gap-5 border-b border-border pb-7 sm:grid-cols-2">
                <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Company</dt><dd className="mt-1 font-medium">{application.data?.request_type === "new_company" ? companyName : application.data?.company_name}</dd><dd className="mt-1 text-sm text-muted-foreground">{application.data?.request_type === "new_company" ? "New directory listing requested" : "Claim of an existing Candid page"}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Representative</dt><dd className="mt-1 font-medium">{representativeName || "Company representative"}</dd><dd className="mt-1 text-sm text-muted-foreground">{application.data?.role_title}</dd></div>
              </dl>
              {application.data?.review_note ? <p className="mb-6 border-l-2 border-amber-400 px-4 py-3 text-sm leading-6 text-muted-foreground">Candid’s note: {application.data.review_note}</p> : null}
              {error ? <p role="alert" className="mb-4 text-sm text-danger">{error}</p> : null}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center mt-2">
                <Button onClick={() => { setEditingRequest(true); setClaimStep(1); setError(null); }} className="h-12 rounded-full px-6">Edit request <ArrowRight className="size-4" /></Button>
                {!confirmWithdraw ? <Button type="button" variant="ghost" disabled={withdrawing} onClick={() => setConfirmWithdraw(true)} className="h-11 rounded-full text-muted-foreground">Withdraw request</Button> : <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">Withdraw this review request?</span><Button type="button" variant="outline" disabled={withdrawing} onClick={() => void withdrawCompanyRequest()} className="h-10 rounded-full">{withdrawing ? <Loader2 className="size-4 animate-spin" /> : null}Yes, withdraw</Button><Button type="button" variant="ghost" disabled={withdrawing} onClick={() => setConfirmWithdraw(false)} className="h-10 rounded-full">Keep it</Button></div>}
                <Button type="button" variant="ghost" onClick={() => void signOut()} className="h-11 rounded-full text-muted-foreground"><LogOut className="size-4" />Sign out</Button>
              </div>
            </section>
          ) : (
            <form onSubmit={requestCompanyAccess} className="space-y-6 py-7 sm:space-y-8 sm:py-9">
              {status === "declined" && application.data?.review_note ? <p role="alert" className="border-l-2 border-amber-300 px-4 py-2 text-sm text-amber-100">Previous request: {application.data.review_note}</p> : null}
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">Company claim - Step {claimStep + 1} of 2</p>
                <h3 className="mt-2 font-display text-2xl font-semibold">{claimStep === 0 ? "Company page match" : "Representative details"}</h3>
                <div className="mt-5 flex gap-1.5">{[0, 1].map(step => <span key={step} className={step <= claimStep ? "h-1 flex-1 rounded-full bg-primary" : "h-1 flex-1 rounded-full bg-muted"} />)}</div>
              </div>

              {claimStep === 0 ? <div className="space-y-3">
                <p className="text-sm text-muted-foreground">We compare “{companyName}” with Candid’s company names and known aliases. Only close matches are shown.</p>
                {matchedCompanies.length ? <div className="divide-y divide-border border-y border-border">
                  {matchedCompanies.map((company) => (
                    <button key={company.company_id} type="button" aria-pressed={selectedCompanyId === company.company_id} onClick={() => { setSelectedCompanyId(company.company_id!); setRequestType("claim_existing"); }} className={`flex min-h-14 w-full items-center gap-3 px-2 text-left transition-colors hover:bg-secondary/50 ${selectedCompanyId === company.company_id ? "text-foreground" : "text-muted-foreground"}`}>
                      <span className={`flex size-9 items-center justify-center rounded-xl ${selectedCompanyId === company.company_id ? "bg-primary/15 text-primary" : "bg-secondary"}`}><Building2 className="size-4" /></span>
                      <span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-1 truncate text-sm font-medium"><span className="truncate">{company.name}</span>{company.verified ? <CompanyVerifiedBadge /> : null}</span><span className="block truncate text-xs text-muted-foreground">{company.industry ?? "Company"} · #{company.slug}</span></span>
                      {selectedCompanyId === company.company_id ? <Check className="size-4 text-primary" /> : null}
                    </button>
                  ))}
                </div> : <div className="border-y border-border py-5">
                  <p className="text-sm text-muted-foreground">We couldn’t find a close match in the directory.</p>
                  <Button type="button" onClick={() => { setRequestType("new_company"); setSelectedCompanyId(""); setClaimStep(1); }} className="mt-4 h-12 rounded-full px-6">Request a new company listing <ArrowRight className="size-4" /></Button>
                </div>}
                {selectedCompany ? <p className="text-xs text-muted-foreground">Category: {selectedCompany.industry ?? "Not yet categorized"}. Categories are managed in the company directory.</p> : null}
                {selectedCompany ? <p className="text-xs text-muted-foreground">Selected match: {selectedCompany.name}. If this is not your company, request a new listing for manual review.</p> : null}
                {matchedCompanies.length ? <button type="button" onClick={() => { setRequestType("new_company"); setSelectedCompanyId(""); setClaimStep(1); }} className="text-left text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">None of these is mine — request a new listing for review</button> : null}
                {matchedCompanies.length ? <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                  <Button type="button" disabled={!selectedCompanyId} onClick={() => setClaimStep(1)} className="h-12 rounded-full px-6">Continue <ArrowRight className="size-4" /></Button>
                  <Button type="button" variant="ghost" onClick={() => void signOut()} className="h-11 rounded-full text-muted-foreground">Sign out and finish later</Button>
                </div> : null}
              </div> : null}

              {claimStep === 1 ? <>
                {requestType === "new_company" ? <div className="border-l-2 border-primary px-4 py-3 text-sm leading-6 text-muted-foreground">Candid will review “{companyName}” before adding a directory page. A name similarity does not automatically create or verify a company.</div> : null}
                {selectedCompany ? <p className="text-sm text-muted-foreground">Selected company page: <span className="font-medium text-foreground">{selectedCompany.name}</span></p> : null}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="role-title">Your role</Label>
                  <Input id="role-title" value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} maxLength={120} placeholder="e.g. People & Culture lead" className="h-12 rounded-xl" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="company-website">Official company website <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input id="company-website" type="url" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://company.co.ke" className="h-12 rounded-xl" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="registration-number">Business registration number <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input id="registration-number" value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={80} placeholder="Company registration number" className="h-12 rounded-xl" />
              </div>

              <div className="flex items-start gap-3 border-y border-border py-4">
                <input id="authority-check" type="checkbox" checked={confirmAuthority} onChange={(event) => setConfirmAuthority(event.target.checked)} className="mt-1 size-4 accent-primary" />
                <Label htmlFor="authority-check" className="cursor-pointer text-sm leading-6 text-muted-foreground">I’m authorized to represent this organization, and I understand the company page can’t edit or remove independent worker stories.</Label>
              </div>
              <div className="flex items-start gap-3 text-xs leading-5 text-muted-foreground"><CircleHelp className="mt-0.5 size-4 shrink-0" />Your verified sign-in email domain is included in the review. Don’t upload ID cards, payslips, or personal documents here.</div>
              {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button type="button" variant="outline" onClick={() => setClaimStep(0)} className="h-12 rounded-full px-5"><ArrowLeft className="size-4" />Back</Button>
                <Button type="submit" disabled={submitting || (requestType === "claim_existing" && !selectedCompanyId)} className="h-12 w-full rounded-full text-base sm:w-auto sm:min-w-56 sm:text-sm">
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : null}{submitting ? "Sending for review…" : requestType === "new_company" ? "Request new company listing" : "Request company verification"}{!submitting ? <ArrowRight className="size-4" /> : null}
                </Button>
                <Button type="button" variant="ghost" onClick={() => status === "pending_review" ? cancelRequestEdit() : void signOut()} className="h-11 rounded-full">{status === "pending_review" ? "Cancel edits" : "Sign out and finish later"}</Button>
              </div>
              </> : null}
            </form>
          ))}
        </div>
      </section>
    </main>
  );
}

