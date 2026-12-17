import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { BaristaAvatar } from "../types/barista.ts";
import {
  getBaristaAvatarAssetUrl,
  getBaristaCartoonSvgDataUrl,
} from "../utils/baristaAvatars.ts";

interface BaristaAvatarBadgeProps {
  name: string;
  initials?: string;
  avatar?: BaristaAvatar;
  accentColor?: string;
  sizePx?: number;
  isAdmin?: boolean;
  className?: string;
}

export function resolveBaristaAvatarDataUrl(avatar?: BaristaAvatar): string | undefined {
  if (!avatar) return undefined;
  if (avatar.kind === "image" && avatar.dataUrl) return avatar.dataUrl;
  if (avatar.kind === "cartoon") return getBaristaAvatarAssetUrl(avatar.presetId);
  return undefined;
}

export const BaristaAvatarBadge: React.FC<BaristaAvatarBadgeProps> = ({
  name,
  initials,
  avatar,
  accentColor = "#f59e0b",
  sizePx = 40,
  isAdmin = false,
  className = "",
}) => {
  const primarySrc = resolveBaristaAvatarDataUrl(avatar);
  const [fallbackSrc, setFallbackSrc] = useState<string | undefined>(undefined);

  useEffect(() => {
    setFallbackSrc(undefined);
  }, [primarySrc]);

  const src = fallbackSrc ?? primarySrc;
  const fallbackInitials =
    initials ||
    String(name || "BR")
      .trim()
      .slice(0, 2)
      .toUpperCase();

  return (
    <div
      className={`relative rounded-full shrink-0 flex items-center justify-center overflow-hidden bg-slate-900 select-none ${className}`}
      style={{
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        border: `2px solid ${accentColor}`,
      }}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          className="w-full h-full object-cover"
          draggable={false}
          onError={() => {
            if (avatar?.kind === "cartoon" && !fallbackSrc) {
              setFallbackSrc(getBaristaCartoonSvgDataUrl(avatar.presetId));
            }
          }}
        />
      ) : (
        <span
          className="font-bold text-white"
          style={{ fontSize: `${Math.max(10, Math.round(sizePx * 0.36))}px` }}
        >
          {fallbackInitials}
        </span>
      )}
      {isAdmin && (
        <span
          title="Administrator Barista"
          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow"
        >
          <ShieldCheck className="w-2.5 h-2.5" />
        </span>
      )}
    </div>
  );
};
