import Link from "next/link";
import { ArrowRight, Braces } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { IdentifyForm } from "@/components/library/identify-form";

const capabilities = [
  {
    term: "Organize",
    detail: "Private projects, shared folders, and role-based access for small teams.",
  },
  {
    term: "Edit",
    detail: "Visual settings, solid palettes, and a raw JSON editor over one document.",
  },
  {
    term: "Learn",
    detail: "A shared color library that names colors from real project data.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-16 px-6 py-16">
      <section className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className="space-y-7">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Braces className="size-5" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Theme Workbench</span>
          </div>

          <h1 className="max-w-2xl text-4xl font-semibold sm:text-5xl">
            Manage <code>theme.json</code> with clarity.
          </h1>

          <p className="max-w-xl text-base text-muted-foreground">
            Inspect, organize, and edit WordPress design settings across your themes. Import a
            document, work visually or in raw JSON, and keep every change under version control.
          </p>

          <div className="flex flex-wrap gap-3">
            <Link href="/dashboard" className={buttonVariants()}>
              Open dashboard
              <ArrowRight />
            </Link>
            <Link href="/analyze" className={buttonVariants({ variant: "outline" })}>
              Analyze theme.json
            </Link>
            <Link href="/register" className={buttonVariants({ variant: "ghost" })}>
              Create account
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-4 py-3 text-xs font-medium text-muted-foreground">
            <span className="size-2 rounded-full bg-primary" />
            theme.json
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-xs leading-6 text-foreground">
            <code>
              <span className="text-muted-foreground">{"{"}</span>{"\n"}
              {"  "}
              <span className="text-primary">&quot;version&quot;</span>:{" "}
              <span className="text-foreground">3</span>,{"\n"}
              {"  "}
              <span className="text-primary">&quot;settings&quot;</span>:{" "}
              <span className="text-muted-foreground">{"{"}</span>
              {"\n"}
              {"    "}
              <span className="text-primary">&quot;layout&quot;</span>:{" "}
              <span className="text-muted-foreground">{"{"}</span>
              {"\n"}
              {"      "}
              <span className="text-primary">&quot;contentSize&quot;</span>:{" "}
              <span className="text-accent-foreground">&quot;620px&quot;</span>,{"\n"}
              {"      "}
              <span className="text-primary">&quot;wideSize&quot;</span>:{" "}
              <span className="text-accent-foreground">&quot;1100px&quot;</span>
              {"\n"}
              {"    "}
              <span className="text-muted-foreground">{"}"}</span>
              {"\n"}
              {"  "}
              <span className="text-muted-foreground">{"}"}</span>
              {"\n"}
              <span className="text-muted-foreground">{"}"}</span>
            </code>
          </pre>
        </div>
      </section>

      <section className="grid gap-10 border-t pt-12 lg:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <h2 className="text-2xl font-semibold">Name a color instantly</h2>
          <p className="text-sm text-muted-foreground">
            Try any HEX value without an account. Identification is a preview; sign in only if you
            want to keep the result in your library.
          </p>
        </div>
        <IdentifyForm publicPreview />
      </section>

      <section className="grid gap-x-12 gap-y-6 border-t pt-8 sm:grid-cols-3">
        {capabilities.map((capability) => (
          <dl key={capability.term} className="space-y-2">
            <dt className="text-sm font-semibold">{capability.term}</dt>
            <dd className="text-sm text-muted-foreground">{capability.detail}</dd>
          </dl>
        ))}
      </section>
    </main>
  );
}
