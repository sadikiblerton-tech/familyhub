"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/Input";
import type { Area, Child, ShoppingItem, Task } from "@/lib/types/database";
import type { MemberWithProfile } from "@/services/householdService";

interface Results {
  tasks: Task[];
  shoppingItems: ShoppingItem[];
  areas: Area[];
  children: Child[];
  members: MemberWithProfile[];
}

const EMPTY: Results = { tasks: [], shoppingItems: [], areas: [], children: [], members: [] };

export default function SearchPage() {
  const router = useRouter();
  const { household, members } = useHousehold();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(EMPTY);
  const [searched, setSearched] = useState(false);

  async function runSearch(value: string) {
    setQuery(value);
    if (!value.trim()) {
      setResults(EMPTY);
      setSearched(false);
      return;
    }
    setSearched(true);
    const supabase = createClient();
    const like = `%${value.trim()}%`;

    const [tasksRes, shoppingRes, areasRes, childrenRes] = await Promise.all([
      supabase.from("tasks").select("*").eq("household_id", household.id).ilike("title", like).limit(20),
      supabase.from("shopping_items").select("*").eq("household_id", household.id).ilike("name", like).limit(20),
      supabase.from("areas").select("*").eq("household_id", household.id).ilike("name", like).limit(20),
      supabase.from("children").select("*").eq("household_id", household.id).ilike("name", like).limit(20),
    ]);

    setResults({
      tasks: tasksRes.data ?? [],
      shoppingItems: shoppingRes.data ?? [],
      areas: areasRes.data ?? [],
      children: childrenRes.data ?? [],
      members: members.filter((m) => m.profile.first_name.toLowerCase().includes(value.trim().toLowerCase())),
    });
  }

  const totalResults =
    results.tasks.length + results.shoppingItems.length + results.areas.length + results.children.length + results.members.length;

  return (
    <div className="pt-1">
      <button onClick={() => router.back()} className="mb-3 text-sm text-muted">
        ← Zurück
      </button>

      <div className="mb-6 flex items-center gap-2 rounded-xl border border-border bg-surface px-3">
        <SearchIcon size={18} className="text-muted" />
        <Input
          autoFocus
          value={query}
          onChange={(e) => runSearch(e.target.value)}
          placeholder="Suche nach Aufgaben, Artikeln, Bereichen…"
          className="border-none px-0 focus-visible:ring-0"
        />
      </div>

      {searched && totalResults === 0 && <p className="text-sm text-muted">Keine Ergebnisse.</p>}

      {results.tasks.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-muted">Aufgaben</h2>
          <div className="flex flex-col gap-1.5">
            {results.tasks.map((t) => (
              <Link key={t.id} href={`/tasks?open=${t.id}`} className="rounded-xl border border-border px-3.5 py-2.5 text-sm">
                {t.title}
              </Link>
            ))}
          </div>
        </section>
      )}

      {results.shoppingItems.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-muted">Einkauf</h2>
          <div className="flex flex-col gap-1.5">
            {results.shoppingItems.map((i) => (
              <Link key={i.id} href="/shopping" className="rounded-xl border border-border px-3.5 py-2.5 text-sm">
                {i.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {results.areas.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-muted">Bereiche</h2>
          <div className="flex flex-col gap-1.5">
            {results.areas.map((a) => (
              <Link key={a.id} href={`/areas/${a.id}`} className="rounded-xl border border-border px-3.5 py-2.5 text-sm">
                {a.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {results.children.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-muted">Kinder</h2>
          <div className="flex flex-col gap-1.5">
            {results.children.map((c) => (
              <Link key={c.id} href={`/children/${c.id}`} className="rounded-xl border border-border px-3.5 py-2.5 text-sm">
                {c.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {results.members.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted">Familienmitglieder</h2>
          <div className="flex flex-col gap-1.5">
            {results.members.map((m) => (
              <Link key={m.user_id} href="/family" className="rounded-xl border border-border px-3.5 py-2.5 text-sm">
                {m.profile.first_name}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
