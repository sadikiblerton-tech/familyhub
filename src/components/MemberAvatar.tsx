import { cn, initials } from "@/lib/utils";
import type { Profile } from "@/lib/types/database";

const SIZE_CLASSES = {
  sm: "h-6 w-6 text-[10px]",
  md: "h-9 w-9 text-xs",
  lg: "h-14 w-14 text-lg",
};

const PALETTE = [
  "bg-[#e8c9a8] text-[#5c3a1e]",
  "bg-[#c9d8c2] text-[#33472c]",
  "bg-[#d9c2d8] text-[#4a2c47]",
  "bg-[#c2d3d8] text-[#264047]",
];

function colorFor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function MemberAvatar({
  profile,
  size = "md",
  className,
}: {
  profile: Pick<Profile, "id" | "first_name" | "last_name" | "avatar_url"> | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  if (!profile) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-full border-2 border-dashed border-border text-muted",
          SIZE_CLASSES[size],
          className
        )}
        aria-label="Niemand zugewiesen"
      >
        ?
      </div>
    );
  }

  if (profile.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.avatar_url}
        alt={profile.first_name}
        className={cn("rounded-full object-cover", SIZE_CLASSES[size], className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full font-semibold",
        colorFor(profile.id),
        SIZE_CLASSES[size],
        className
      )}
      title={profile.first_name}
    >
      {initials(profile.first_name, profile.last_name)}
    </div>
  );
}
