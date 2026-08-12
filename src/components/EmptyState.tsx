import { CheckCircle2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function EmptyState({
  icon: Icon = CheckCircle2,
  title = "Alles erledigt",
  description,
  actionLabel,
  onAction,
}: {
  icon?: LucideIcon;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border py-12 px-6 text-center">
      <Icon className="text-positive" size={32} />
      <div>
        <p className="font-medium">{title}</p>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <Button onClick={onAction} size="md" className="mt-2">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
