import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Phase 0 scaffold</p>
        <h1 className="text-4xl font-semibold tracking-tight">WordPress Theme Workbench</h1>
        <p className="max-w-2xl text-muted-foreground">
          Inspect, organize, and edit <code>theme.json</code> design settings. Feature work
          starts with authentication and the project dashboard.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border p-5">
          <h2 className="font-medium">Domain layer</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pure TypeScript modules for parsing, merging, analysis, and color naming.
          </p>
        </div>
        <div className="rounded-xl border p-5">
          <h2 className="font-medium">Supabase</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hosted Postgres with RLS as the permission boundary. Migrations live in{" "}
            <code>supabase/migrations</code>.
          </p>
        </div>
      </section>

      <div>
        <Button type="button">Ready for Phase 1</Button>
      </div>
    </main>
  );
}
