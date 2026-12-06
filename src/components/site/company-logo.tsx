import { useState } from "react";
import {
  getCompanyAccent,
  getCompanyBrand,
  getCompanyBrandLogoUrl,
  getCompanyMonogram,
} from "@/lib/company-branding";
import { cn } from "@/lib/utils";

export function CompanyLogo({
  name,
  sizeClassName = "size-11",
  directoryFallback = false,
}: {
  name: string;
  sizeClassName?: string;
  directoryFallback?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const brand = getCompanyBrand(name);
  const logoUrl = brand?.logoPath ? getCompanyBrandLogoUrl(brand.domain, brand.logoPath) : null;
  const accent = getCompanyAccent(name);

  if (logoUrl && !imageFailed) {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden rounded-xl",
          sizeClassName,
        )}
        style={{ backgroundColor: accent }}
      >
        <img
          src={logoUrl}
          alt=""
          className="size-full scale-[1.15] object-contain"
          onError={() => setImageFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl border font-display text-sm font-bold",
        sizeClassName,
        directoryFallback
          ? "border-[#8ecaf2] bg-[#e5f0f9] text-[#0876c9]"
          : "border-transparent text-white",
      )}
      style={
        directoryFallback
          ? undefined
          : {
              background: `linear-gradient(140deg, ${accent}, color-mix(in oklab, ${accent} 45%, black))`,
            }
      }
    >
      {getCompanyMonogram(name)}
    </span>
  );
}
