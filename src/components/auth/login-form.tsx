"use client";
import { SubmitButton } from "@/components/ui/submit-button";

import Link from "next/link";
import { useEffect, useActionState } from "react";
import { signIn } from "@/lib/actions/auth";
import { safeNextPath } from "@/lib/navigation/safe-next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, {});

  useEffect(() => {
    // A full page load is required: the session cookie arrives with the action response.
    if (!state.success) return;
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(safeNextPath(next));
  }, [state.success]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Access your projects and shared folders.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="remember"
              name="remember"
              type="checkbox"
              value="true"
              defaultChecked
              className="size-4 cursor-pointer accent-primary"
            />
            <Label htmlFor="remember" className="cursor-pointer font-normal text-muted-foreground">
              Keep me signed in
            </Label>
          </div>
          {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
          <SubmitButton type="submit" className="w-full" disabled={pending || state.success}>
            {pending || state.success ? "Signing in..." : "Sign in"}
          </SubmitButton>
        </form>
        <div className="mt-4 flex justify-between text-sm text-muted-foreground">
          <Link href="/forgot-password" className="hover:underline">
            Forgot password?
          </Link>
          <Link href="/register" className="hover:underline">
            Create account
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
