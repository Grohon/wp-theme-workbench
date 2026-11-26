import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PagePlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Planned</CardTitle>
          <CardDescription>This screen is part of a later Phase 1 milestone.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          The navigation, authentication, and RLS boundary are already in place. Feature work lands here next.
        </CardContent>
      </Card>
    </div>
  );
}
