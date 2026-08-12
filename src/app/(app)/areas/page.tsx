"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useAreas } from "@/hooks/useAreas";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { areaService } from "@/services/areaService";
import { createClient } from "@/lib/supabase/client";
import { AreaCard } from "@/components/AreaCard";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AREA_TEMPLATES } from "@/lib/templates";

export default function AreasPage() {
  const router = useRouter();
  const { household, profile } = useHousehold();
  const { areas, setAreas, loading } = useAreas(household.id);
  const { tasks } = useRealtimeTasks(household.id, profile.id);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);

  async function addArea() {
    if (!name.trim()) return;
    setAdding(true);
    try {
      const supabase = createClient();
      const template = AREA_TEMPLATES.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
      const created = await areaService.createArea(supabase, {
        household_id: household.id,
        name: name.trim(),
        icon: template?.icon ?? "home",
        sort_order: areas.length,
      });
      setAreas((prev) => [...prev, created]);
      setName("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="pt-1">
      <button onClick={() => router.back()} className="mb-3 text-sm text-muted">
        ← Zurück
      </button>
      <h1 className="mb-5 text-xl font-semibold">Bereiche</h1>

      <div className="mb-5 flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Neuer Bereich, z. B. Terrasse"
          onKeyDown={(e) => e.key === "Enter" && addArea()}
        />
        <Button onClick={addArea} disabled={!name.trim() || adding} size="icon" aria-label="Bereich hinzufügen">
          <Plus size={20} />
        </Button>
      </div>

      {!loading && areas.length === 0 ? (
        <EmptyState title="Noch keine Bereiche" description="Füge Räume hinzu, um Aufgaben zu organisieren." />
      ) : (
        <div className="flex flex-col gap-2.5">
          {areas.map((area) => (
            <AreaCard
              key={area.id}
              area={area}
              openCount={tasks.filter((t) => t.area_id === area.id && t.status === "open").length}
            />
          ))}
        </div>
      )}
    </div>
  );
}
