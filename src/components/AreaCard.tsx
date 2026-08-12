import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Area } from "@/lib/types/database";

export function AreaCard({ area, openCount }: { area: Area; openCount?: number }) {
  return (
    <Link
      href={`/areas/${area.id}`}
      className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5"
    >
      <div>
        <p className="font-medium">{area.name}</p>
        {typeof openCount === "number" && (
          <p className="text-xs text-muted">{openCount} offen</p>
        )}
      </div>
      <ChevronRight size={18} className="text-muted" />
    </Link>
  );
}
