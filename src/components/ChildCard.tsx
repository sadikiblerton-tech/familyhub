import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Child } from "@/lib/types/database";
import { initials } from "@/lib/utils";

export function ChildCard({ child, openCount }: { child: Child; openCount?: number }) {
  return (
    <Link
      href={`/children/${child.id}`}
      className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5"
    >
      <div className="flex items-center gap-3">
        {child.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={child.avatar_url} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#d9c2d8] text-sm font-semibold text-[#4a2c47]">
            {initials(child.name)}
          </div>
        )}
        <div>
          <p className="font-medium">{child.name}</p>
          {typeof openCount === "number" && openCount > 0 && (
            <p className="text-xs text-muted">{openCount} offen</p>
          )}
        </div>
      </div>
      <ChevronRight size={18} className="text-muted" />
    </Link>
  );
}
