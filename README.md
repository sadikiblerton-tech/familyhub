# FamilyHub

Der gemeinsame Kopf für Zuhause. Eine geteilte Haushaltszentrale für Aufgaben,
Putzplan, Einkauf, Vorräte und Kinderorganisation — gebaut mit Next.js,
TypeScript, Tailwind CSS und Supabase.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript, Turbopack)
- **Tailwind CSS 4**
- **Supabase**: Postgres, Auth, Realtime, Storage, Row Level Security
- Hand-rolled PWA (manifest + service worker), no external framework

## Projektstruktur

```
src/
  app/
    (auth)/login, (auth)/register     Auth-Seiten
    (onboarding)/onboarding            Einrichtungs-Wizard
    (app)/home, tasks, shopping,       Hauptbereiche (Bottom-Navigation)
          family, areas, children,
          settings, activity, search
    invite/[token]                     Einladung annehmen
    api/account                        Account-Löschung (Service Role)
  components/                          UI-Komponenten (siehe Komponentenliste)
  services/                            Typisierte Supabase-Zugriffsschicht
  hooks/                               Realtime-/State-Hooks
  contexts/                            HouseholdContext (aktueller Haushalt)
  lib/                                 Supabase-Clients, Typen, Utilities
supabase/
  migrations/                          SQL-Migrationen (Schema, Funktionen, RLS, Storage)
  seed_demo.sql                        Demo-Haushalt "Familie Demo"
```

## Setup

### 1. Supabase-Projekt anlegen

1. Neues Projekt auf [supabase.com](https://supabase.com) erstellen.
2. Unter **Project Settings → API** die `Project URL`, den `anon public` Key
   und den `service_role` Key notieren.
3. Unter **Authentication → Providers** ist E-Mail/Passwort standardmäßig
   aktiv. Für lokale Entwicklung kann "Confirm email" deaktiviert werden,
   damit neue Konten sofort nutzbar sind.

### 2. Migrationen ausführen

Im Supabase SQL-Editor (oder via Supabase CLI: `supabase db push`) die
Dateien in `supabase/migrations/` **in Reihenfolge** ausführen:

1. `0001_schema.sql` – Tabellen, Enums, Indizes
2. `0002_functions.sql` – Haushalts-/Einladungs-RPCs, Wiederholungslogik,
   Rotation, Undo
3. `0003_rls.sql` – Row Level Security auf allen Tabellen
4. `0004_storage.sql` – Storage-Buckets (`avatars`, `child-avatars`,
   `task-photos`) + Policies

### 3. Umgebungsvariablen

```bash
cp .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...   # nur server-seitig, für Kontolöschung
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### 4. Installieren & starten

```bash
npm install
npm run dev
```

App läuft unter `http://localhost:3000`. Registrierung → Onboarding →
Haushalt einrichten.

### 5. Demo-Daten (optional)

1. In der laufenden App zwei Konten registrieren:
   `bler@familyhub.demo` (Vorname "Bler") und `anila@familyhub.demo`
   (Vorname "Anila"). Der Registrierungs-Flow führt danach in den
   Onboarding-Wizard — dieser kann für die Demo-Accounts übersprungen
   werden.
2. `supabase/seed_demo.sql` einmalig im SQL-Editor ausführen. Das Skript
   erstellt "Familie Demo" mit Bereichen, Kindern, Aufgaben, Einkaufsliste
   und Vorräten (siehe Musteraufgaben in der Spezifikation).

## Architekturentscheidungen

- **Realtime**: `tasks`, `shopping_items` und `household_members` werden
  über Supabase-Realtime-Channels synchronisiert (`useRealtimeTasks`,
  `useRealtimeShopping`, `HouseholdContext`). Änderungen erscheinen ohne
  manuelles Neuladen bei allen Haushaltsmitgliedern.
- **Wiederkehrende Aufgaben**: Ein Postgres-Trigger
  (`fh_handle_task_completion`) erzeugt beim Abschließen einer Aufgabe mit
  `recurring_rule_id` automatisch die nächste Instanz. Ein partieller
  Unique-Index (`tasks_recurring_open_unique`) verhindert doppelte offene
  Instanzen derselben Regel. Rotation wird anhand der zuletzt erledigenden
  Person berechnet (`rotation_members`-Array), nicht über einen separaten
  Zähler, der aus dem Tritt geraten könnte.
- **Undo**: `undo_task_completion()` macht Erledigung/Überspringen
  atomar rückgängig und entfernt eine bereits automatisch erzeugte
  Folgeinstanz, damit der Unique-Index nicht verletzt wird.
- **RLS**: Jede Tabelle ist auf Haushaltsmitgliedschaft beschränkt
  (`fh_is_household_member`/`fh_is_household_admin`, beide
  `security definer`, um RLS-Rekursion auf `household_members` zu
  vermeiden). Haushalts-/Mitgliedschafts-Erstellung läuft über
  `security definer`-RPCs (`create_household`,
  `join_household_via_invite`), nicht über direkte Inserts.
- **Fotos**: `task-photos` und `child-avatars` sind private Buckets;
  Zugriff ausschließlich über kurzlebige Signed URLs. `avatars` ist
  öffentlich lesbar (Profilbilder), aber nur vom jeweiligen Nutzer
  beschreibbar.
- **Service-Schicht**: Alle Supabase-Zugriffe laufen durch
  `src/services/*` (typisierte Funktionen, keine Business-Logik in
  UI-Komponenten). Komponenten rufen Services mit einem übergebenen
  Supabase-Client auf, dadurch funktionieren sie sowohl client- als auch
  serverseitig.

## Bekannte Einschränkungen (V1)

Diese Punkte sind bewusst als einfachste sinnvolle Variante umgesetzt bzw.
für spätere Erweiterung vorbereitet, statt volle Infrastruktur aufzubauen:

- **Push-Benachrichtigungen**: Die Datenstruktur
  (`notification_preferences`, inkl. `push_subscription`-Spalte) und die
  Einstellungs-UI sind vorhanden, aber es ist kein Push-Server/VAPID-Setup
  angebunden. Für echte Push-Benachrichtigungen fehlt ein Worker, der bei
  Zuweisung/Weitergabe/Fälligkeit eine Push-Nachricht auslöst.
- **Spracheingabe → KI**: `nlTaskParser.ts` ist ein regelbasierter Parser
  für die in der Spezifikation genannten Beispielsätze ("Bad diese Woche
  auf mich", "jede Woche", Namens-Erkennung). Er ist bewusst austauschbar
  gebaut — ein echtes LLM ließe sich als Drop-in-Ersatz mit gleicher
  Rückgabeform anbinden, ohne die Aufrufer zu ändern.
- **Offline-First**: Der Service Worker cached den App-Shell und statische
  Assets (Netzwerk-zuerst mit Fallback), das reicht für eine grundlegend
  robuste PWA-Erfahrung. Es gibt keine vollständige Offline-Warteschlange
  für Schreibvorgänge (spec #40 nennt das explizit als optional für V1).
- **Magic Link / Apple / Google Login**: Nicht verdrahtet. Supabase Auth
  unterstützt beides nativ; `authService` und die Login-Seite müssten um
  die entsprechenden Provider-Aufrufe ergänzt werden.
- **Mehrere Haushalte pro Nutzer**: Das Datenmodell erlaubt es
  (`household_members` ist eine n:m-Beziehung), die UI zeigt aktuell aber
  immer den zuerst beigetretenen Haushalt. Ein Haushalts-Switcher wäre eine
  spätere Erweiterung.
- **Tauschen (Swap)**: Die Datenbank-Funktion `respond_task_handoff`
  unterstützt sowohl Weitergabe als auch Tausch (`task_handoffs.type =
  'swap'`); die UI bietet aktuell nur die Weitergabe-Anfrage aus der
  Aufgaben-Detailansicht an, da Tauschen laut Spezifikation optional ist.
- **Datenexport**: Noch nicht als Download-Funktion umgesetzt; die
  Kontolöschung (`/api/account`, `DELETE`) und Haushalt-Löschung sind
  funktionsfähig.

## Akzeptanzkriterien

Alle 20 in der Spezifikation genannten Szenarien sind abgedeckt:
Registrierung, Haushalt erstellen, Einladungslink, Beitritt, gemeinsame
Sicht, Aufgaben erstellen/sehen/erledigen in Echtzeit, automatische
Folgeinstanz bei Wiederholung, Rotation, gemeinsame Einkaufsliste mit
Status-Sync, "Wird knapp" → automatischer Einkaufsartikel, Kinderprofile,
Kind-Zuordnung zu Aufgaben, Foto-Anhänge, Aufgaben weitergeben,
haushaltsscoped Sichtbarkeit über RLS, responsives Mobile-First-Layout mit
Bottom-Navigation und Bottom-Sheets.
