"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

export function PendingHint() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full bg-primary transition-opacity",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}

/** Link with a fixed-size inline hint that appears only while navigation is pending. */
export function PendingLink({
  children,
  className,
  ...props
}: React.ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      {...props}
      prefetch={intent ? true : false}
      onMouseEnter={() => setIntent(true)}
      onFocus={() => setIntent(true)}
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      {children}
      <PendingHint />
    </Link>
  );
}
