"use client";

import { useState } from "react";
import { moveFolder } from "@/lib/actions/folders";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select-native";
import { SubmitButton } from "@/components/ui/submit-button";

type Option = { id: string; label: string; shared: boolean };

/**
 * Cross-boundary moves require explicit consent in the database RPC. The
 * previous server-rendered form never sent that flag, so moving any folder into
 * a shared folder always failed.
 */
export function FolderMoveForm({
  folderId,
  currentParentId,
  options,
}: {
  folderId: string;
  currentParentId: string | null;
  options: Option[];
}) {
  const [parentId, setParentId] = useState(currentParentId ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const destination = options.find((option) => option.id === parentId);
  const needsConfirmation = Boolean(destination?.shared);

  return (
    <form action={moveFolder} className="space-y-2">
      <input type="hidden" name="folderId" value={folderId} />
      <input
        type="hidden"
        name="boundaryConfirmed"
        value={String(needsConfirmation && confirmed)}
      />
      <Label htmlFor="folder-parent">Move to</Label>
      <NativeSelect
        id="folder-parent"
        name="parentId"
        value={parentId}
        onChange={(event) => {
          setParentId(event.target.value);
          setConfirmed(false);
        }}
      >
        <option value="">Workspace root</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
      {needsConfirmation ? (
        <div className="space-y-2 rounded-md border border-amber-500/40 px-3 py-2 text-sm">
          <p className="text-muted-foreground">
            This destination is shared. Moving here will expose this folder and its projects to
            its members.
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>I understand this folder will become shared.</span>
          </label>
        </div>
      ) : null}
      <SubmitButton type="submit" size="sm" disabled={needsConfirmation && !confirmed}>
        Move folder
      </SubmitButton>
    </form>
  );
}
