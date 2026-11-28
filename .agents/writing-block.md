# WordPress Theme Workbench — PRD v1.3 Review Corrections

Review and update `.agents/wordpress-theme-workbench-prd.md` based on the following findings.

## Objective

Resolve specification contradictions and ambiguities without unnecessarily expanding product scope or changing already-approved product decisions.

Preserve all existing requirements unless a specific correction is necessary.

Do not rewrite the entire PRD.

## 1. Color canonical persistence

Resolve the contradiction between §8.5, §8.8 and §14.3.

The intended behavior is:

- Project creation, imports and saved project changes automatically create missing canonical records for encountered colors.
- Standalone color identification is preview-only.
- Manual identification must not create a canonical record until the user explicitly chooses Add to library.
- Project-specific color naming edits update learning observations, not existing canonical names.
- Existing canonical records must never be silently renamed.

Update all relevant sections consistently.

## 2. Nested folder permissions

Retain unlimited nested folders.

Explicitly define:

- How inherited memberships work.
- Whether a direct membership on a child folder overrides an inherited role.
- Whether a nested folder can be shared independently of its parent.
- How independently shared nested folders appear under Shared with me.
- What ancestor information is visible to users who only have access to a nested folder.
- Which Owner can manage memberships at each hierarchy level.
- Whether a parent Owner retains administrative control over descendants.
- What happens when a folder is moved and its effective permissions change.

Do not introduce accidental privilege escalation.

A user must never gain access to unrelated projects or folders through inherited permissions.

## 3. Folder movement

Define folder movement authorization and behavior.

Cover:

- Moving folders within an owned hierarchy.
- Moving folders between personal and shared workspaces.
- Moving folders across permission boundaries.
- Changes to effective descendant permissions.
- Permission-impact preview and explicit confirmation.
- Cycle prevention.
- Atomic movement of the folder subtree.

Ensure project movement rules remain consistent with the existing §15 decisions.

## 4. Recursive folder deletion and restoration

Clarify the behavior of deleting a folder containing nested folders and projects.

Define:

- Whether all descendant projects move to the workspace root under the default deletion option.
- Whether nested folders are soft-deleted.
- How original parent relationships are retained.
- Whether restoring a folder reconstructs its original hierarchy.
- How projects already moved to the root are handled during restoration.
- How project color-learning observations are deactivated and restored.

Never silently lose or orphan descendant projects.

## 5. Project ownership

Distinguish project creator from folder Owner.

Folder permissions should govern operational access.

Define deletion and restoration authorization using current permissions rather than historical project creation alone.

## 6. Theme.json merge

Retain incoming-wins behavior.

Refine array merge rules to use WordPress-specific structure and stable identifiers where appropriate.

Preserve ordering and distinguish omitted properties from explicit deletion.

Ensure unknown properties remain preserved unless explicitly replaced.

Require representative real-world theme.json fixtures.

## 7. Color consensus

Clarify:

- How conflicting names within one project are handled.
- Whether that project abstains from primary consensus.
- How the 75% denominator is calculated.
- How ties and insufficient evidence are handled.
- That only exact normalized HEX identity contributes to consensus.

Maintain the three-distinct-project minimum and configurable 75% threshold.

## 8. Ownership and account deletion

Define what happens when an account owner deletes their account while owning folders, projects or shared resources.

Prevent orphaned folders and undefined membership states.

## 9. Terminology

Standardize root storage terminology throughout the PRD.

Prefer:
- Workspace
- Root projects
- My Folders
- Shared with me
- Trash

Avoid using My Projects and Root-level projects interchangeably when referring to the same location.

## 10. Final validation

After editing:

1. Check all section references.
2. Check for contradictions between requirements and acceptance criteria.
3. Check that all existing approved decisions remain intact.
4. Update the version and document date.
5. Provide a concise change summary.
6. List any remaining genuinely unresolved product decisions.

Do not modify application source code, migrations, tests or implementation plans as part of this task.

The deliverable is an internally consistent, approved-ready PRD.