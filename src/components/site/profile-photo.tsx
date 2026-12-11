import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Eye, ImagePlus, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { saveMyProfilePhoto } from "@/lib/onboarding.functions";
import { notify } from "@/lib/notifications-store";
import { PRESET_AVATARS, presetAvatarUrl } from "@/lib/preset-avatars";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MOBILE_VIEWPORT_QUERY = "(max-width: 639px)";
export const DEFAULT_PROFILE_COVER_URL = "/images/candid-community-cover.png";

function subscribeToMobileViewport(onChange: () => void) {
  const mediaQuery = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getIsMobileViewport() {
  return window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

function avatarDeliveryUrl(url: string) {
  return url.startsWith("/")
    ? url
    : url.replace("/upload/", "/upload/c_fill,g_face,ar_1:1,w_512,h_512,q_auto,f_auto/");
}

export function coverDeliveryUrl(url: string) {
  return url.startsWith("/")
    ? url
    : url.replace("/upload/", "/upload/c_fill,ar_16:6,w_1600,q_auto,f_auto/");
}

async function compressCoverImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not process the cover image.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.84),
  );
  if (!blob) throw new Error("This browser could not process the cover image.");
  return blob;
}

export function ProfileAvatar({
  photoUrl,
  initials,
  className = "",
  fallbackClassName = "",
}: {
  photoUrl?: string | null | undefined;
  initials: string;
  className?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photoUrl]);
  return photoUrl && !failed ? (
    <img
      src={avatarDeliveryUrl(photoUrl)}
      alt=""
      onError={() => setFailed(true)}
      className={`aspect-square rounded-full object-cover ${className}`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`flex aspect-square items-center justify-center rounded-full bg-primary/15 font-semibold text-primary ${className} ${fallbackClassName}`}
    >
      {initials || "?"}
    </span>
  );
}

export function ProfileCoverPicker({
  coverUrl,
  onSaved,
  editable = true,
  largeMobileText = false,
}: {
  coverUrl?: string | null | undefined;
  onSaved: (coverUrl: string) => void;
  editable?: boolean;
  largeMobileText?: boolean;
}) {
  const savePhoto = useServerFn(saveMyProfilePhoto);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  async function upload(file?: File) {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("Choose an image smaller than 20 MB.");
      return;
    }
    const cloudName = import.meta.env["VITE_CLOUDINARY_CLOUD_NAME"]?.trim();
    const uploadPreset = import.meta.env["VITE_CLOUDINARY_UPLOAD_PRESET"]?.trim();
    if (!cloudName || !uploadPreset) {
      setError("Cover photo uploads are not configured yet.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      const image = typeof createImageBitmap === "function" ? await compressCoverImage(file) : file;
      body.append("file", image, "cover.jpg");
      body.append("upload_preset", uploadPreset);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        { method: "POST", body },
      );
      const result = (await response.json()) as {
        secure_url?: string;
        error?: { message?: string };
      };
      if (!response.ok || !result.secure_url) {
        throw new Error(result.error?.message || "Could not upload that cover image.");
      }
      const saved = await savePhoto({ data: { photoUrl: result.secure_url, kind: "cover" } });
      onSaved(saved.photoUrl);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  }

  const imageUrl = coverDeliveryUrl(coverUrl || DEFAULT_PROFILE_COVER_URL);

  return (
    <>
      <div className="absolute inset-0">
        <button
          type="button"
          onClick={() => setViewerOpen(true)}
          className="absolute inset-0 z-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="View cover photo full screen"
        >
          <img src={imageUrl} alt="" className="size-full object-cover" />
        </button>
        <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-black/45 via-black/5 to-black/15" />
        {editable ? (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                void upload(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              aria-label={coverUrl ? "Change cover photo" : "Add cover photo"}
              className={`absolute bottom-3 right-3 z-10 rounded-full border border-white/20 bg-background/90 px-3 shadow-lg backdrop-blur ${largeMobileText ? "h-11 text-base sm:h-9 sm:text-sm" : "h-9"}`}
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ImagePlus className="size-4" />
              )}
              <span className="hidden sm:inline">{coverUrl ? "Edit cover" : "Add cover"}</span>
            </Button>
          </>
        ) : null}
        {error ? (
          <p
            role="alert"
            className={`absolute bottom-14 right-3 z-10 max-w-[80%] rounded-lg bg-destructive px-3 py-2 text-destructive-foreground shadow-lg ${largeMobileText ? "text-sm sm:text-xs" : "text-xs"}`}
          >
            {error}
          </p>
        ) : null}
      </div>
      <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
        <DialogContent
          hideCloseButton
          className="!inset-0 !left-0 !top-0 !h-[100dvh] !max-w-none !translate-x-0 !translate-y-0 rounded-none border-0 bg-black/95 p-4 sm:p-10 lg:p-16"
        >
          <DialogTitle className="sr-only">Cover photo</DialogTitle>
          <DialogDescription className="sr-only">A full-screen cover photo.</DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] z-10 !size-12 rounded-full bg-card text-foreground shadow-lg"
              aria-label="Close cover photo"
            >
              <X className="size-5" />
            </Button>
          </DialogClose>
          <img src={imageUrl} alt="Your cover photo" className="mx-auto h-full w-full rounded-lg object-contain shadow-2xl" />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ProfilePhotoPicker({
  photoUrl,
  initials,
  onSaved,
  compact = false,
  avatarOnly = false,
  largeMobileText = false,
  avatarClassName = "",
}: {
  photoUrl?: string | null | undefined;
  initials: string;
  onSaved: (photoUrl: string) => void;
  compact?: boolean;
  avatarOnly?: boolean;
  largeMobileText?: boolean;
  avatarClassName?: string;
}) {
  const savePhoto = useServerFn(saveMyProfilePhoto);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const isMobileViewport = useSyncExternalStore(
    subscribeToMobileViewport,
    getIsMobileViewport,
    () => false,
  );

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function selectFile(next: File | undefined) {
    setError(null);
    if (!next) return;
    if (!next.type.startsWith("image/")) {
      setError("Choose an image file.");
      setActionsOpen(true);
      return;
    }
    if (next.size > MAX_FILE_SIZE) {
      setError("That image is over 20 MB. Choose a smaller file or a character avatar.");
      setActionsOpen(true);
      return;
    }
    setFile(next);
    setActionsOpen(true);
  }

  async function compressImage(input: File) {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    let release = () => {};
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(input);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
        release = () => bitmap.close();
      } catch {
        ({ source, width, height, release } = await loadImageElement(input));
      }
    } else {
      ({ source, width, height, release } = await loadImageElement(input));
    }
    const edge = 640;
    const scale = Math.min(1, edge / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      release();
      throw new Error("This browser could not process the image.");
    }
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    release();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.86),
    );
    if (!blob) throw new Error("This browser could not process the image.");
    return blob;
  }

  function loadImageElement(input: File): Promise<{
    source: CanvasImageSource;
    width: number;
    height: number;
    release: () => void;
  }> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(input);
      const image = new Image();
      image.onload = () =>
        resolve({
          source: image,
          width: image.naturalWidth,
          height: image.naturalHeight,
          release: () => URL.revokeObjectURL(objectUrl),
        });
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(
          new Error(
            "This phone could not open that image. Try a JPG or PNG, or choose a character avatar.",
          ),
        );
      };
      image.src = objectUrl;
    });
  }

  async function upload() {
    if (!file || uploading) return;
    const cloudName = import.meta.env["VITE_CLOUDINARY_CLOUD_NAME"]?.trim();
    const uploadPreset = import.meta.env["VITE_CLOUDINARY_UPLOAD_PRESET"]?.trim();
    if (!cloudName || !uploadPreset) {
      setError(
        "Profile photo uploads are not configured yet. You can skip this and add a photo later.",
      );
      return;
    }
    setUploading(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await compressImage(file);
      const form = new FormData();
      form.append("file", image, "profile.jpg");
      form.append("upload_preset", uploadPreset);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        {
          method: "POST",
          body: form,
          signal: controller.signal,
        },
      );
      const result = (await response.json()) as {
        secure_url?: string;
        error?: { message?: string };
      };
      if (!response.ok || !result.secure_url) {
        throw new Error(result.error?.message || "Cloudinary could not upload that image.");
      }
      const saved = await savePhoto({ data: { photoUrl: result.secure_url } });
      onSaved(saved.photoUrl);
      setFile(null);
      setActionsOpen(false);
    } catch (uploadError) {
      if (controller.signal.aborted) return;
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed. Try again.");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setUploading(false);
    }
  }

  async function choosePresetAvatar(id: (typeof PRESET_AVATARS)[number]) {
    if (savingPreset) return;
    setSavingPreset(true);
    setError(null);
    try {
      const saved = await savePhoto({ data: { photoUrl: presetAvatarUrl(id) } });
      onSaved(saved.photoUrl);
      setFile(null);
      setActionsOpen(false);
    } catch (avatarError) {
      setError(avatarError instanceof Error ? avatarError.message : "Could not save that avatar.");
    } finally {
      setSavingPreset(false);
    }
  }

  function cancelUpload() {
    abortRef.current?.abort();
    abortRef.current = null;
    setUploading(false);
    setError("Upload cancelled. You can try again or continue without a photo.");
  }

  function openFilePicker() {
    setError(null);
    setActionsOpen(false);
    // Wait for the action dialog to close before opening the native file picker.
    window.setTimeout(() => inputRef.current?.click(), 0);
  }

  const photoActionsBody = (
    <div className="w-full min-w-0 space-y-4">
      <p
        role="note"
        className={`rounded-xl border border-border bg-secondary/50 p-3 leading-relaxed text-muted-foreground ${largeMobileText ? "text-base sm:text-sm" : "text-sm"}`}
      >
        Your profile photo is public and appears beside your posts and comments. A real photo could
        make you recognizable even when you use an alias. Adding a photo is optional; you can use an
        illustration or leave it blank.
      </p>
      <div className="flex min-w-0 flex-col items-center gap-4 py-2">
        <ProfileAvatar
          photoUrl={previewUrl ?? photoUrl}
          initials={initials}
          className="size-36 border-2 border-border shadow-sm"
        />
        {file ? (
          <p className={`max-w-full truncate text-muted-foreground ${largeMobileText ? "text-base sm:text-sm" : "text-sm"}`}>{file.name}</p>
        ) : null}
      </div>
      {!file ? (
        <div className="space-y-2">
          <p className={`font-medium ${largeMobileText ? "text-base sm:text-sm" : "text-sm"}`}>Choose a character avatar</p>
          <div className="grid grid-cols-6 gap-2">
            {PRESET_AVATARS.map((id) => {
              const url = presetAvatarUrl(id);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={savingPreset || uploading}
                  aria-label={`Use ${id.replace("candid-", "")} character avatar`}
                  title={`Use ${id.replace("candid-", "")} avatar`}
                  onClick={() => void choosePresetAvatar(id)}
                  className="rounded-full outline-none ring-offset-2 transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                >
                  <img src={url} alt="" className="aspect-square w-full rounded-full" />
                </button>
              );
            })}
          </div>
          {savingPreset ? <p className={`text-muted-foreground ${largeMobileText ? "text-sm sm:text-xs" : "text-xs"}`}>Saving avatar…</p> : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={`text-destructive ${largeMobileText ? "text-base sm:text-sm" : "text-sm"}`}>
          {error}
        </p>
      ) : null}
    </div>
  );

  const photoActionsFooter = (
    <DialogFooter
      className={`min-w-0 gap-2 sm:flex-row sm:flex-wrap sm:justify-center sm:space-x-0 [&>button]:w-full sm:[&>button]:w-auto ${largeMobileText ? "sm:flex-col sm:items-stretch sm:[&>button]:h-10 sm:[&>button]:w-full sm:[&>button]:flex-none [&>button]:h-12 [&>button]:text-base sm:[&>button]:text-sm" : ""}`}
    >
      {file ? (
        <>
          {!uploading ? (
            <Button type="button" variant="outline" onClick={openFilePicker}>
              <Camera className="size-4" /> Choose another
            </Button>
          ) : null}
          <Button type="button" onClick={() => void upload()} disabled={uploading}>
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {uploading ? "Uploading…" : "Upload photo"}
          </Button>
          {uploading ? (
            <Button type="button" variant="ghost" onClick={cancelUpload}>
              <X className="size-4" /> Cancel
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setFile(null);
                setError(null);
              }}
            >
              <RotateCcw className="size-4" /> Clear
            </Button>
          )}
        </>
      ) : (
        <>
          {photoUrl ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setActionsOpen(false);
                setViewerOpen(true);
              }}
            >
              <Eye className="size-4" /> View photo
            </Button>
          ) : null}
          <Button type="button" onClick={openFilePicker}>
            <Camera className="size-4" /> {photoUrl ? "Update photo" : "Add photo"}
          </Button>
        </>
      )}
    </DialogFooter>
  );

  return (
    <div
      className={
        avatarOnly
          ? "inline-flex"
          : compact
            ? "flex flex-col gap-3 sm:flex-row sm:items-center"
            : "space-y-4"
      }
    >
      <div className="flex items-center gap-4">
        <div className="group relative z-10 shrink-0">
          <button
            type="button"
            aria-label={photoUrl ? "View profile photo full screen" : "Add a profile photo"}
            aria-haspopup={photoUrl ? undefined : "dialog"}
            onClick={() => (photoUrl ? setViewerOpen(true) : setActionsOpen(true))}
            className="block cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <ProfileAvatar
              photoUrl={previewUrl ?? photoUrl}
              initials={initials}
              className={`${avatarClassName || (compact ? "size-14 border border-border" : "size-20 border-2 border-border")} transition-opacity group-hover:opacity-80`}
            />
          </button>
          <button
            type="button"
            aria-label={photoUrl ? "Update profile photo" : "Add a profile photo"}
            aria-haspopup="dialog"
            onClick={() => setActionsOpen(true)}
            className="absolute bottom-0 right-0 grid size-6 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Camera className="size-3" />
          </button>
        </div>
        {!avatarOnly ? (
          <div className="min-w-0">
            <p className="font-medium">{photoUrl ? "Profile photo" : "Add a profile photo"}</p>
            <p className={`text-muted-foreground ${largeMobileText ? "text-base leading-6 sm:text-xs sm:leading-normal" : "text-xs"}`}>
              {compact
                ? "Tap photo to view or update"
                : "Optional · tap photo to view or update · images up to 20 MB"}
            </p>
          </div>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(event) => {
          selectFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      {isMobileViewport ? (
        <Drawer open={actionsOpen} onOpenChange={setActionsOpen}>
          <DrawerContent className="max-h-[94dvh] rounded-t-[2rem] border-border bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-24px_70px_-24px_rgba(0,0,0,0.65)]">
            <DrawerHeader className="shrink-0 p-0 pb-4 pt-3 text-left">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <DrawerTitle>{file ? "Update profile photo" : "Profile photo"}</DrawerTitle>
                  <DrawerDescription>
                    {file
                      ? "Check the preview, then decide whether to upload it."
                      : "Choose a photo, illustration, or character avatar."}
                  </DrawerDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="-mr-2 -mt-2 size-9 shrink-0 rounded-full"
                  aria-label="Close profile photo options"
                  onClick={() => setActionsOpen(false)}
                >
                  <X className="size-4" />
                </Button>
              </div>
            </DrawerHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-4">
              {photoActionsBody}
            </div>
            <div className="-mx-5 shrink-0 border-t border-border/70 bg-background/95 px-5 pt-4 backdrop-blur-xl">
              {photoActionsFooter}
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog open={actionsOpen} onOpenChange={setActionsOpen}>
          <DialogContent className="w-[calc(100vw-2rem)] min-w-0 max-w-lg">
            <DialogHeader>
              <DialogTitle>{file ? "Update profile photo" : "Profile photo"}</DialogTitle>
              <DialogDescription>
                {file
                  ? "Check the preview, then decide whether to upload it."
                  : "View your photo, choose an illustration, or select a character avatar."}
              </DialogDescription>
            </DialogHeader>
            {photoActionsBody}
            {photoActionsFooter}
          </DialogContent>
        </Dialog>
      )}
      <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
        <DialogContent
          hideCloseButton
          className="!inset-0 !left-0 !top-0 !h-[100dvh] !max-w-none !translate-x-0 !translate-y-0 rounded-none border-0 bg-black/95 p-4 sm:p-10 lg:p-16"
        >
          <DialogTitle className="sr-only">Profile photo</DialogTitle>
          <DialogDescription className="sr-only">A full-screen profile photo.</DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] z-10 !size-12 rounded-full bg-card text-foreground shadow-lg"
              aria-label="Close profile photo"
            >
              <X className="size-5" />
            </Button>
          </DialogClose>
          {photoUrl ? (
            <img
              src={photoUrl}
              alt="Your profile photo"
              className="mx-auto h-full w-full rounded-lg object-contain shadow-2xl"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
