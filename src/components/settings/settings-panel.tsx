"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useAppearance,
  useApplyAppearance,
  useDensity,
  type Appearance,
  type Density,
} from "@/hooks/use-appearance";

export function SettingsPanel() {
  const [appearance, setAppearance] = useAppearance();
  const [density, setDensity] = useDensity();
  useApplyAppearance(appearance, density);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Preferences are stored in this browser.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Theme</p>
            <div className="flex gap-2">
              {(["light", "dark", "system"] as Appearance[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={appearance === value ? "default" : "outline"}
                  aria-pressed={appearance === value}
                  onClick={() => setAppearance(value)}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Density</p>
            <div className="flex gap-2">
              {(["comfortable", "compact"] as Density[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={density === value ? "default" : "outline"}
                  aria-pressed={density === value}
                  onClick={() => setDensity(value)}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setAppearance("system");
              setDensity("comfortable");
            }}
          >
            Reset preferences
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Keyboard shortcuts</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p><kbd className="rounded border px-1">Ctrl/Cmd + K</kbd> — open command menu</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          All current projects contribute color-name observations to the shared naming intelligence.
          Private project names, folders, owners, and source JSON are never exposed to other users.
        </CardContent>
      </Card>
    </div>
  );
}
