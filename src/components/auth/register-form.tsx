"use client";
import { SubmitButton } from "@/components/ui/submit-button";

import Link from "next/link";
import { useEffect, useActionState } from "react";
import { signUp } from "@/lib/actions/auth";
import { safeNextPath } from "@/lib/navigation/safe-next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function RegisterForm() {
  const [state, action, pending] = useActionState(signUp, {});

  useEffect(() => {
    // A full page load is required: the session cookie arrives with the action response.
    if (!state.success) return;
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(safeNextPath(next));
  }, [state.success]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create account</CardTitle>
        <CardDescription>Start organizing your theme.json projects.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input id="firstName" name="firstName" autoComplete="given-name" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input id="lastName" name="lastName" autoComplete="family-name" />
            </div>
          </div>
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
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
          {state.message ? <p className="text-sm text-muted-foreground">{state.message}</p> : null}
          <SubmitButton type="submit" className="w-full" disabled={pending}>
            {pending ? "Creating..." : "Create account"}
          </SubmitButton>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">
          Already registered?{" "}
          <Link href="/login" className="hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
