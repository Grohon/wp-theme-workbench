# WordPress Theme Workbench — Product Requirements Document

**Document type:** Product / functional requirements  
**Status:** Approved-ready; all shipped phases complete and all product decisions resolved  
**Version:** 1.4  
**Date:** 28 November 2026  
**Working product name:** WordPress Theme Workbench (name not finalized)

---

## 1. Product overview

WordPress Theme Workbench is a collaborative web application for inspecting, organizing, editing, and maintaining WordPress `theme.json` design settings. It combines project and folder management, a visual theme editor, a raw JSON editor, a standalone theme analyzer, and a shared color-naming intelligence system.

The product is intended primarily for WordPress developers and small teams managing multiple custom themes. It should be desktop-first, modern, responsive, and optimized for quick navigation and editing.

The product should remain focused on `theme.json`. It is not intended to become a general-purpose WordPress administration dashboard or a full website builder.

### 1.1 Product principles

1. **Preserve source data.** Editing recognized settings must not remove properties the application does not understand.
2. **Keep developers in control.** Automation should accelerate work without silently changing project-specific names, JSON, or design decisions.
3. **Make project information easy to understand.** A user should be able to inspect a theme's layout, typography, and colors quickly.
4. **Learn from real projects.** All projects contribute color-name observations to the shared color intelligence system.
5. **Keep collaboration simple.** Folder-level sharing and inherited project permissions are sufficient for the initial release.
6. **Prefer predictable behavior.** Color naming, merging, autosaving, and revisions must be deterministic and transparent.

## 2. Goals and non-goals

### 2.1 Goals

- Organize private and shared WordPress theme projects.
- Import `theme.json` through file upload, URL, or pasted content.
- Analyze a `theme.json` without requiring a project to be created.
- Display and edit supported theme settings through a visual interface.
- Provide a raw JSON editor that stays synchronized with the visual editor.
- Provide detailed solid-color palette management.
- Maintain one application-wide canonical color library.
- Generate consistent standard or descriptive color names.
- Learn naming patterns automatically from all current projects.
- Provide folder-based collaboration with Owner, Editor, and Viewer roles.
- Preserve project revisions and detect conflicting edits.

### 2.2 Non-goals

- General WordPress site administration.
- Editing or deploying theme files other than `theme.json`.
- Full CSS authoring or a general CSS design-token manager.
- Real-time simultaneous collaborative editing (Google Docs-style editing).
- Editing every WordPress block-specific property in a visual interface; recognized color values are editable, and other properties are preserved as raw JSON.
- A runtime dependency on an external color-naming API. Reference data is bundled locally.

## 3. Users, accounts, and roles

### 3.1 Account model

- Anyone may register an application account.
- Email verification and password-reset flows should be supported.
- Password credentials are managed by the authentication service, not stored in the user profile.
- Folder invitations can only be sent to existing registered users.
- A user's avatar may use Gravatar, an uploaded avatar, or generated initials. Gravatar should not be mandatory.
- User profile fields: email, first name, last name, optional display name, avatar preference, account creation date, and last-login information.

### 3.2 Application roles

Application-level administration is separate from folder ownership.

| Application role | Capabilities |
|---|---|
| Administrator | Manage application users, canonical color records, color intelligence settings/recommendations, and administrative activity. Does not automatically gain access to every private project. |
| Regular user | Create and manage personal projects/folders and participate in folders shared with them, according to folder role. |

An ordinary folder Owner does not become an application Administrator.

### 3.3 Folder roles

Projects inside a folder inherit the folder's permissions. There is no independent project-membership configuration in Phase 1.

| Capability | Owner | Editor | Viewer |
|---|:---:|:---:|:---:|
| View folder and projects | Yes | Yes | Yes |
| Create projects in folder | Yes | Yes | No |
| Edit projects | Yes | Yes | No |
| Delete projects | Yes | Yes | No |
| Add/remove project colors | Yes | Yes | No |
| Rename projects | Yes | Yes | No |
| Invite folder members | Yes | No | No |
| Change member roles | Yes | No | No |
| Remove folder members | Yes | No | No |
| Rename folder | Yes | No | No |
| Delete folder | Yes | No | No |

The Owner has full control of the folder and its membership. Editors may create, edit, and delete projects, but may not delete the folder or manage membership. Viewers are read-only.

### 3.4 Private projects and folders

- Each user has a personal **Workspace** root. Projects may live directly at the root or inside folders.
- Root projects are private by default and are listed under **Root projects** on the dashboard.
- Each user may create folders they own. Folders may contain nested folders and projects to unlimited depth.
- Moving a folder into itself or one of its descendants is blocked by a cycle guard.
- Roles are inherited from the nearest ancestor with an explicit membership; personal root folders remain separate from **Shared with me**.
- A shared folder appears under **Shared with me** for accepted invitees, together with its nested tree.
- Child projects inherit the effective folder role from their folder ancestry.

### 3.5 Invitations

1. An Owner selects an existing registered user and assigns Editor or Viewer.
2. The invitee receives an in-app notification (and, where configured, an email).
3. The invitation remains pending until accepted or declined.
4. Access is not granted while the invitation is pending.
5. On acceptance, the folder and its projects appear under Shared with me.
6. The Owner may revoke a pending invitation or remove an accepted member.

Invitation states: Pending, Accepted, Declined, Revoked, and optionally Expired.

### 3.6 Nested folder permissions

- A user's **effective role** for a folder is the role from the nearest ancestor with a direct accepted membership, walking upward from the folder itself. If no membership is found and the folder is in the user's Workspace, the user is the Owner.
- A direct accepted membership on a child folder overrides an inherited role for that user. A direct role may reduce or preserve access, but must never grant a role higher than the granting folder Owner holds. An inherited Owner cannot be downgraded on a descendant folder.
- A nested folder may be shared independently of its parent by any user who is Owner of that folder, including a parent Owner acting through inheritance.
- An independently shared nested folder appears under **Shared with me** for its invitees even when they have no access to its parent. Only the minimal ancestor path needed for a breadcrumb is visible; sibling folders, ancestor projects, and unrelated content remain hidden.
- The Owner of a folder may manage memberships for that folder and its descendants. Editors and Viewers cannot manage memberships at any level. A parent Owner retains administrative control over all descendants.
- When a folder is moved, effective roles for the moved subtree are recomputed. The move must present a permission-impact preview listing users who would gain or lose access, require explicit confirmation, and must never expose unrelated projects or folders through inheritance.

## 4. Information architecture and navigation

### 4.1 Main navigation

The persistent desktop sidebar contains:

1. Dashboard
2. Workspace (expandable folder/project tree)
3. Shared with me (expandable folder/project tree)
4. Color Library
5. Identify a color
6. Contrast Checker
7. Compare themes
8. Validation
9. Typography
10. Similar colors
11. Notifications
12. Trash
13. Settings
14. My Account
15. Admin Center (administrators only)

The most specific matching item is highlighted; for example, `/library/identify` highlights **Identify a color**, not **Color Library**.

The sidebar should be collapsible. Expansion state should persist across navigation. On smaller screens, the sidebar should become a drawer or compact navigation surface.

### 4.2 Folder navigation

- Clicking a folder name opens its folder page; clicking its chevron expands or collapses nested folders and projects.
- Expanded folders show direct projects first, then child folders, with indentation by depth.
- The Folders page presents the tree with routine management forms collapsed behind a **Manage folder** disclosure; detailed creation, move, rename, member, and delete controls also live on each folder page.
- Deleting a folder moves its projects to the workspace root by default, or soft-deletes them when that option is cleared; child folders are soft-deleted with their parent through the guarded action and can be restored together.
- Shared folders show ownership and the current user's effective role where useful.

### 4.3 Project navigation

Project context menu actions may include Open, Rename, Duplicate, and Delete. Delete is available to folder Owners and Editors, and to the owner of a private project. Viewers cannot modify projects.

### 4.4 Dashboard

The dashboard should provide four quick actions:

- New project
- Create folder
- Identify a color
- Analyze theme.json

An inline **Identify a color** tool appears immediately after the quick actions so the primary naming workflow is available without navigating away. It reuses the same preview-only identification flow as the dedicated page.

Main dashboard sections, in this order:

1. **My Folders** — folder cards with project count and member count.
2. **Shared with me** — folders shared by other users, showing owner and current role.
3. **Root projects** — private projects stored directly in the Workspace root.
4. **Recent activity** — a lightweight summary of accessible recent events.

Project cards should show useful metadata such as project name, last modified date, color count, and font-family count where available. Folder cards should show folder name, number of projects, and member count.

### 4.5 Global search and command menu

A keyboard-accessible global command menu should be available (suggested shortcut: Ctrl/Cmd+K). It should search projects, folders, canonical colors, names, slugs, and HEX values, and expose quick actions such as creating a project, creating a folder, identifying a color, and analyzing `theme.json`.

## 5. Project model and workspace

### 5.1 Project creation methods

Users can create projects in three ways:

1. Start from scratch.
2. Import a `theme.json` file or content.
3. Duplicate an existing project.

The project creation flow asks for a destination: the Workspace root or a folder the user can edit. Creating a project from inside a folder should preselect that folder.

### 5.2 Project metadata

A project should have application-level metadata distinct from the WordPress theme's own metadata:

- Project name.
- Optional description.
- Parent folder, if any; otherwise it is a Root project in the Workspace.
- Creator.
- Created and last-modified timestamps.
- Last-modified user.
- Detected theme name/version and `theme.json` schema version, where available.
- Source information for imports, including source URL where applicable.

Renaming a project must not silently change the theme's own metadata inside `theme.json`.

### 5.3 Project workspace tabs

The project workspace has three top-level tabs:

- **Settings**
- **Colors**
- **JSON**

A clear save indicator should show Saving, Saved, or Unsaved/Save failed states.

### 5.4 Settings tab

The Settings tab displays supported settings in organized, collapsible sections.

**Layout**
- `contentSize`
- `wideSize`
- A derived width-difference value, based on the absolute difference between `contentSize` and `wideSize`.

The interface may label this as **Gutter / width difference**, but must explain that it is a calculated difference and is not necessarily the actual CSS grid gap or gutter used by the theme.

**Grid and spacing**
- Recognized grid/container values and spacing presets where present.
- Other recognized layout-related properties.

**Typography**
- Font families.
- Font sizes.
- Font weights.
- Line heights and other recognized typography properties.

**Other settings**
- Additional recognized settings that are practical to expose in Phase 1.
- Unrecognized or unsupported values remain preserved in the underlying document.

The visual editor should allow inline editing where practical. Editing one property must not remove unrelated or unknown JSON properties.

### 5.5 Colors tab

The Colors tab is a detailed solid-color palette workspace. It includes:

- Visual palette grid.
- Detailed list view with name, slug, HEX, and canonical-match state.
- Search and filtering.
- Add from Global Color Library.
- Identify a new HEX value.
- Create a custom project color.
- Copy HEX, individual color JSON, or complete palette JSON.
- Bulk selection, add, export, and remove operations.
- Duplicate HEX detection.

A project color may have a name and slug different from its canonical global name. Project naming must not alter the canonical record.

When a global color is added to a project, the default is to use its canonical name and slug. If the project already contains the exact HEX under a different name, do not create a duplicate silently; offer the user a choice to retain the existing project entry or update its project-level naming.

Removing a palette entry must not automatically rewrite other references to that color in global styles or block styles.

### 5.6 JSON tab

The JSON tab provides:

- Syntax-highlighted editing.
- Formatting/pretty-printing.
- Syntax validation and useful error locations.
- Search within JSON.
- Copy and download.
- Clear indication of unsaved changes.

Visual settings edits and raw JSON edits operate on the same project document. A valid save from either view must be reflected in the other. Unknown properties must be preserved.

## 6. theme.json import and standalone analyzer

### 6.1 Input sources

Support:

- Uploading a `.json` file.
- Importing from a direct URL.
- Pasting JSON into an editor.

Drag-and-drop onto the dashboard or import surface is desirable.

URL imports are snapshots by default. The application may retain the source URL and offer an explicit future refresh operation. A refresh must show an analysis and change preview; it must never silently overwrite the project.

### 6.2 Standalone analysis

The analyzer works independently of project creation. Users can analyze, inspect, copy, and download the result without creating a project.

Analysis should report:

- JSON validity and parse errors.
- Detected `theme.json` schema version, where present.
- Layout values.
- Number of solid palette colors.
- Font families and recognized typography settings.
- Recognized spacing/layout settings.
- Gradients, duotone definitions, and other color-bearing structures.
- Unknown, unsupported, or unusual properties as informational warnings, not automatic blockers.

A valid document should not be rejected simply because the visual editor does not understand every property.

### 6.3 Import naming

When creating a project, suggest a project name based on the filename or detected theme metadata. The user must confirm the name.

### 6.4 Import destinations and operations

The importer supports:

1. Create a new project.
2. Replace an existing project.
3. Merge into an existing project.

Only projects the current user can edit should be available as destinations. Context should provide sensible defaults: from a folder, preselect that folder; from the Workspace, preselect the Workspace root.

### 6.5 Merge policy

Incoming-wins remains the rule: imported values take priority when a property conflicts.

- **Omission vs explicit deletion:** a property absent from the imported document is preserved unchanged. An explicit `null`, empty object, or empty array in the imported document replaces the existing value and is shown as an explicit deletion in the review.
- **Objects:** recursively merged; omitted keys remain untouched.
- **Primitive values:** imported value replaces the existing value.
- **WordPress arrays with stable identifiers:** merge by the WordPress-specific identifier. Palette entries, font families, font sizes, and similar preset collections merge by `slug`; other recognized collections use their documented stable key where available. Imported entries replace matching entries, new imported entries are appended, and existing entries absent from the imported array are preserved unless the imported array is explicitly empty.
- **Arrays without reliable identifiers:** imported array replaces the existing array, and the review must call this out.
- **Ordering:** preserve the order of existing entries that are not replaced; append new imported entries in imported order. An explicitly empty imported array clears the collection.
- **Unknown properties:** preserved unless explicitly replaced by an imported value at the same path.

The review screen must clearly explain added, updated, preserved, and explicitly deleted values. Representative real-world `theme.json` fixtures — including palettes, font families, gradients, duotone, and block styles — must be used to verify these array rules before release.

### 6.6 Review and commit

Before replace or merge, show a human-readable summary and allow inspection of a detailed JSON diff. The user may cancel before applying.

- Replacement must show what will be removed and added.
- Merge must show conflicts and preserved values.
- Imported values win by default; users do not need to resolve every conflict manually.
- Create a revision before replacement, merge, or restoration.
- Validate the resulting JSON before committing.
- If saving fails, retain the pending imported content so the user can retry.

URL fetching must be protected against unsafe destinations, including private/internal network targets and unsafe redirects.

## 7. Global Color Library

### 7.1 Purpose

The Global Color Library is an application-wide collection of canonical colors. It is independent of individual projects and can be browsed even before a color has been used in a project.

### 7.2 Canonical color record

A canonical entry conceptually contains:

- Stable UUID and exact normalized HEX value.
- Canonical display name and unique slug.
- Naming type: Standard or Descriptive; the UI does not expose a type filter, but the type is retained internally.
- Color family and OKLCH lightness, chroma, and hue.
- Alternative names stored in a dedicated `color_aliases` table; the legacy `aliases` array is kept in sync for existing API responses.
- Naming source/provenance, algorithm version, approval status, and created/approved-by references.
- Creation and update timestamps.

There is one canonical record per exact normalized HEX value. Distinct HEX values must never be merged, even when they are perceptually very similar.

### 7.3 Library interface

The library provides a responsive grid view and search by name, slug, or HEX. Standard/descriptive filters were removed from the UI; naming type remains an internal field.

If a HEX search has no canonical match and the input is HEX-like, the library previews a name and shows a **Not in your library yet** note with the suggested name, swatch, source, and an explicit **Add to library** action. Identification itself never writes a canonical record.

A color detail view shows its swatch, canonical name, slug, HEX, naming type, aliases, and JSON copy action.

### 7.4 Project-level naming

Project palette names and slugs are independently editable. They may differ from canonical names. Project-level edits contribute naming observations to the learning system but never directly modify canonical records.

### 7.5 Administration

Only application administrators may manage canonical records. Administrators can:

- Correct canonical display names and slugs; the previous name is preserved as an alias.
- Add and remove aliases.
- Change review status, including approving provisional records.
- Inspect aggregate naming evidence through a privacy-safe function that exposes no project identity.
- Manage standard dictionary entries and review naming suggestions.
- Configure consensus thresholds and automatic-approval policy.
- View the canonical naming audit history and bundled reference dataset version.

Canonical HEX is immutable after record creation. If a HEX value is wrong, it is a different color record, not an edit to the existing record's HEX.

## 8. Color Naming Intelligence and automatic learning

This is a defining product capability.

### 8.1 Learning scope

Every current project in the application contributes automatically. There is no reference-project marker, no opt-in designation, and no separate reference-project import mode.

This includes:

- Private Root projects in the Workspace.
- Projects in folders owned by the current user.
- Projects in folders shared with the current user.
- Newly created, imported, duplicated, and edited projects.

All projects are treated equally as sources of current naming observations. The learning system must not expose private project names, folder names, owners, or source JSON to other users.

### 8.2 Extraction scope

Extract color information from recognized color-bearing structures throughout `theme.json`, including:

- Explicitly named solid color palette entries.
- Manually edited project color names.
- Gradient definitions and color stops.
- Duotone definitions and stops.
- Global styles.
- Block-specific styles and palettes.
- Other recognized properties containing CSS color values.
- WordPress preset references such as `var:preset|color|...`, resolving them to actual palette definitions when possible.

Preserve source context, such as palette entry, gradient stop, duotone stop, global background, text color, or block style.

### 8.3 Primary and supplementary evidence

**Primary naming evidence**

- Explicitly named solid palette entries.
- Manually edited project color names.

These may contribute candidate names for a canonical HEX.

**Supplementary observations**

- Colors appearing only in gradients.
- Duotone stops.
- Global-style role values such as background, text, or primary.
- Other contextual color occurrences.

These help the system understand which colors are used and where. They must not be treated as direct votes for misleading names such as “Background”, “Primary”, or the name of a gradient.

Functional names such as Primary, Secondary, Accent, Background, Foreground, Main Text, and similar role labels should not be accepted as canonical descriptive color names. They may be retained as project-level names or contextual aliases where appropriate.

### 8.4 Counting and deduplication

- One project contributes at most one active primary naming vote per unique HEX. Duplicate palette occurrences and multiple appearances of the same color do not multiply that project's vote.
- If one project contains multiple different explicit names for the same HEX, that project **abstains** from primary consensus for that HEX. Source details are retained for diagnosis, but the project contributes no primary vote.
- The 75% agreement denominator is the number of eligible projects: distinct projects with exactly one valid primary name for that exact HEX after functional-label exclusion. Projects that abstain are not counted in the denominator.
- Ties, fewer than the configured minimum of eligible projects, or agreement below the configured threshold mean no consensus. Naming then continues to the standard dictionary, reference dataset, and descriptive fallback; ambiguous results are flagged for administrator review.
- Only exact normalized HEX identity contributes to consensus. Perceptually similar colors never contribute votes or identity to a different HEX.
- Revisions are not independent votes.
- Repeated occurrences of the same HEX in one project do not increase that project's contribution.
- The active learning snapshot reflects the current saved project state.
- When a project color name changes, replace that project's prior active observation rather than adding a second vote.
- When a project is soft-deleted, deactivate its active contribution; restoring the project recreates observations from its current saved document.
- Preserve provenance with source type (`imported` or `manual`), normalized name, first-observed time, and last-updated time, without exposing the originating private project to ordinary users.
- Observation identity is stable across saves; syncing updates existing rows and deactivates stale ones instead of deleting and reinserting them.

Manually edited project names are included as valid naming evidence. They are not automatically assigned extra numerical weight unless a later product decision explicitly changes the weighting policy.

### 8.5 Naming pipeline and precedence

For a new input HEX:

1. Normalize and validate the input.
2. Look up the exact HEX in the canonical library. If found, return the existing record unchanged.
3. Examine exact-HEX primary naming evidence from all current projects. Strong consensus requires at least three distinct projects and 75% agreement, and functional role labels are excluded.
4. Consult the standard color dictionary for an exact named-color match.
5. Search the locally bundled `color-name-list` reference dataset. Candidates are shortlisted by OKLCH family and lightness band, then ranked with CIEDE2000 distance and natural-name quality scoring; the curated `bestof` subset receives a preference bonus.
6. If no reference name is close enough, use the deterministic descriptive generator based on OKLCH hue family, lightness, and chroma, with modifiers such as Light, Deep, Muted, Vivid, and Soft.
7. Resolve collisions with natural qualifiers such as Warm, Cool, Soft, Dusty, Vivid, and Muted; if none is unique, use a deterministic `<base> Variant` name flagged for administrator review. Numbered suffixes are never used.
8. Validate display-name and slug uniqueness.
9. Persist automatically for project creation, import, duplication, or saved project changes that encounter this HEX. Standalone identification is preview-only and persists only when the user explicitly chooses **Add to library** from the Identify page or inline library suggestion.

The exact HEX match always has highest priority. For a previously unseen HEX, the order is project consensus, standard dictionary, reference match, then generated descriptive name.

### 8.6 Naming vocabulary and consistency

Supported canonical naming classes:

- Standard names (based on recognized standard color names and a curated standard vocabulary).
- Descriptive names (natural names such as Light Gray, Graphite, Dusty Rose, Deep Teal, or Soft Sage).

Never generate numbered suffixes such as “Muted Blue 03” or random identifiers in the display name or slug.

If a generated name conflicts, try a more informative natural descriptor based on the actual color characteristics. If a natural unique name cannot be established confidently, create a deterministic provisional descriptive name and flag it for administrator review; do not block color identification.

Names should be deterministic: the same HEX, dataset state, and naming algorithm version should yield the same result unless an administrator has explicitly curated the canonical record.

### 8.7 Perceptual similarity

Use OKLab/OKLCH-based color analysis for classification and similarity suggestions. Similarity is informational only:

- Never merge different HEX values.
- Never reuse another HEX record as the identity of a new HEX.
- Similar colors may provide naming vocabulary or be shown as related colors.
- Exact HEX identity remains authoritative.

### 8.8 Automatic creation and review

Canonical records are created automatically when a project is created, imported, duplicated, or saved because those flows store the theme's colors. Manual color identification is preview-only: it returns a suggested name but does not create a record until the user explicitly adds it. If evidence is ambiguous, the engine still produces a deterministic provisional name and flags it for administrator review.

Existing canonical records are never silently renamed. If new project evidence indicates a better name, create an administrator recommendation. The administrator may keep the current name, rename the canonical record, or retain alternatives as aliases. Project-specific names must remain unchanged when canonical names are edited.

### 8.9 Suggestion metadata and integration

Every naming suggestion includes a confidence level (High, Medium, or Low), alternative candidate names, an evidence summary, the naming method/source, and the algorithm version. Confidence is shown on the Identify page and in the project Colors tab.

The Colors tab shows the canonical name and source indicator for each palette color, allows an alternative name to be applied with one click, lets users add colors from the global library, and supports bulk rename and bulk removal for selected palette rows.

### 8.10 Supported input and preservation

At minimum, the color identifier accepts shorthand and full HEX with or without `#`, such as `fff`, `#fff`, `ffffff`, and `#ffffff`, and normalizes opaque values to uppercase six-digit HEX.

The importer and JSON editor must preserve valid CSS color forms that the naming engine does not support for canonical HEX identity. The extraction engine should identify and parse supported CSS color forms, and clearly distinguish recognized colors from values it cannot normalize. Non-opaque or unsupported values must not be silently converted to a different color.

### 8.11 Privacy disclosure

Because all projects contribute automatically, the application must clearly disclose this learning behavior in onboarding/privacy information. Aggregated color observations may contribute to global naming intelligence, but ordinary users must not be able to discover private project names, folder names, owners, original theme files, or other private project content through the Color Library or learning interface.

## 9. Autosave, undo, revisions, and concurrent editing

### 9.1 Autosave

- Autosave after a short period of inactivity (initial target: approximately 1–2 seconds, subject to usability testing).
- Show Saving, Saved, or Save failed states.
- Do not create a revision for every keystroke.
- Group related changes into meaningful saved revisions.
- If saving fails, retain local pending edits and allow retry.

### 9.2 Undo and redo

Provide session-level undo/redo for recent editing operations. Undo/redo is distinct from long-term revision restoration.

### 9.3 Revision history

- Keep the initial imported or created version.
- Store meaningful saved project states and the modifying user/time.
- Create a revision before replacement, merge, and restoration.
- Restoring an old revision creates a new revision; it must not erase later history.
- Revision retention is administrator-configurable. The default keeps the most recent 100 revisions and all revisions from the last 90 days, whichever is greater, and always protects the initial revision, the current head, and the most recent 10 revisions.
- Pruning runs after each save and never removes the just-created revision.

### 9.4 Concurrent editing

Real-time collaborative editing is not required in Phase 1. The application must detect when another user has saved a newer project revision since the current editor loaded the document.

It must prevent silent overwrites and offer a safe reload/review path. Users should be able to see who made the newer change and when, subject to project permissions.

## 10. Activity and notifications

### 10.1 Activity records

Keep lightweight activity records indefinitely initially. Activity records are separate from project revisions.

Examples:

- Project created, renamed, duplicated, deleted, or restored.
- Layout or typography settings changed.
- Color added, removed, or renamed.
- JSON imported, replaced, or merged.
- Folder created, renamed, or deleted.
- Member invited, accepted, removed, or had their role changed.

Group changes from one editing session; do not record every keystroke or autosave as a separate event.

### 10.2 Activity views

- Dashboard: recent activity across projects/folders the user can access.
- Folder: activity related to that folder and its child projects.
- Project: more detailed changes, including relevant property changes where practical.

### 10.3 Notifications

Provide an in-app notification center. Important notifications include folder invitations, invitation acceptance, role changes, security events, project deletion, and revision conflicts. Project-change notifications may be configurable. Do not notify users for every autosave.

## 11. Deletion, movement, and lifecycle behavior

### 11.1 Project deletion

Owners and Editors can delete projects in folders they can edit. Owners can delete private projects they own. Viewers cannot delete.

A confirmation step is required. Deletion is a soft delete: the project moves to Trash and can be restored by the project owner or folder Owner/Editor within the configured recovery window (30 days by default). Restoring re-syncs that project's color observations. Permanent removal occurs only when the window expires or an administrator explicitly purges expired items.

### 11.2 Folder deletion

Only the folder Owner can delete a folder. The full recursive behavior, including descendant projects, retained parent relationships, and restoration, is defined in §11.4.

### 11.3 Project and folder movement

Owners may move projects between the Workspace root and folders they own. Editors may move projects within folders they can edit but not across permission boundaries. A private-to-shared move requires an explicit confirmation warning.

Folder movement follows the same rules applied to a subtree:

- A folder may be moved within an owned hierarchy without changing its descendants' membership records.
- Moving a folder into the Workspace root, into Shared with me, or across permission boundaries requires authorization from both the source and destination Owners and an explicit confirmation.
- Cross-boundary moves must state what happens to existing memberships: memberships that no longer apply are removed, and no new membership is inferred for unrelated users.
- Effective descendant permissions are recomputed after the move and shown in a permission-impact preview before confirmation.
- Moving a folder into itself or any descendant is blocked by a cycle guard.
- The folder and its entire subtree move atomically; a partial move is never acceptable.

### 11.4 Recursive folder deletion and restoration

Deleting a folder operates on the whole subtree:

- With the default option, all descendant projects — not only direct children — move to the Workspace root.
- With the explicit delete-contents option, descendant projects are soft-deleted together with the folder.
- Nested folders are soft-deleted, retain their original `parent_id` values, and are never orphaned or detached silently.
- Restoring a folder reconstructs its original hierarchy by restoring its nested folders in place.
- Projects that were moved to the Workspace root during deletion stay at the root after restoration; they are not moved back automatically. Users may move them deliberately afterward.
- Active color-learning observations for soft-deleted projects are deactivated. Restoring a project restores its observations from its current saved document.

Never silently lose or orphan a descendant folder or project.

### 11.5 Project ownership and operational authority

The project creator is provenance metadata, not the sole owner of the project's lifecycle. Folder permissions govern operational access:

- A Root project is managed by its creator while it remains in the Workspace root.
- A project inside a folder is managed according to the effective folder role of the current folder hierarchy, not by historical creation alone.
- Delete and restore authorization use current permissions. A former creator who no longer has folder access cannot delete or restore that project.
- Folder Owners and Editors may delete folder projects; only Owners may delete or restore folders.

### 11.6 Trash

The Trash page lists deleted projects and folders with the remaining recovery time and a restore action. Ordinary users can restore only items they are authorized to manage. Administrators can purge items whose recovery window has expired.

### 11.7 Account deletion and owned resources

Account deletion must not leave orphaned folders, projects, or undefined membership states.

- Before deletion, the user must resolve ownership of every folder they own. An eligible recipient is an accepted Owner or Editor of that folder; the user may promote a recipient to Owner before deleting the account.
- If no eligible recipient exists, the folder and its subtree are soft-deleted into Trash with the standard recovery window rather than being left without an Owner.
- Root projects created by the user are soft-deleted into Trash.
- Projects in folders are governed by the folder resolution above; undeleted folders retain their projects.
- Shared memberships held by the deleting user are removed. If that leaves a folder without an Owner, the folder is soft-deleted.
- Canonical colors and aggregate naming intelligence remain; no private project metadata is exposed. Audit actors are anonymized when the account is removed.
- The confirmation screen must list the resources that will be transferred, soft-deleted, or have memberships removed.

## 12. Settings and user experience

### 12.1 My Account

Profile details, avatar preference, password/security management, active sessions, and account deletion.

### 12.2 Application Settings

- Appearance: Light, Dark, System; Compact or Comfortable density; sidebar preference.
- Notifications: configurable project-activity notifications; mandatory security/invitation notifications remain enabled where appropriate.
- Keyboard shortcuts: reference and customization where supported.
- Privacy and security: sessions and relevant account controls.

### 12.3 Admin Center

Administrator-only sections:

- User administration: search, activate/suspend, and manage application administrator status.
- Canonical Color Library administration.
- Color Intelligence: aggregate learning statistics, naming conflicts, generated colors, review recommendations, and algorithm configuration/version information.
- System activity: administrative events.

Application administrators do not automatically gain ordinary access to every private project document.

## 13. Phase scope and current status

### 13.1 Phase 1

- Authentication, open registration, and user profiles.
- Dashboard, sidebar with Workspace, My Folders, Shared with me, and Trash.
- Folder sharing, invitations, and Owner/Editor/Viewer permissions.
- Project creation, duplication, deletion, and metadata.
- `theme.json` upload, URL snapshot/optional refresh, and paste.
- Standalone analyzer with copy/download.
- Project Settings, Colors, and JSON tabs.
- Solid theme-wide palette management.
- Global canonical Color Library.
- Deterministic standard/descriptive naming engine.
- Automatic learning from every project's current color data.
- Extraction from palettes, gradients, duotone, global styles, block-specific styles, and other recognized color-bearing structures.
- Autosave, undo/redo, revision history with configurable retention, and concurrent-edit conflict detection.
- Soft-delete trash with restore and administrator purge.
- In-app notifications and lightweight activity history.
- Administrator tools for users, canonical colors, and color intelligence.

### 13.2 Phase 2

- Theme-to-theme comparison.
- WCAG color contrast checker.
- Advanced typography preview/specimen tools.
- Advanced theme validation and diagnostics.
- Rich revision comparison interface.
- Advanced color similarity explorer.
- More extensive visual editing for block-specific palettes, gradients, and duotone definitions.
- Additional export formats and advanced palette visualization, if validated by user needs.

### 13.3 Color Intelligence Engine

The completed Color Intelligence Engine phases are summarized below; implementation details live in the codebase and README.

- **Phase A — Foundation (shipped):** bundled reference dataset, normalization, perceptual analysis, reference matching, descriptive generation, and unit tests.
- **Phase B — Canonical library (shipped):** richer canonical records, dedicated alias table, admin rename/alias management, RLS, and database tests.
- **Phase C — Project learning (shipped):** observation provenance, stable observation identity, per-project deduplication, manual rename detection, consensus rules, and privacy-safe aggregate evidence.
- **Phase D — Application integration (shipped):** confidence levels, alternative suggestions, Colors tab canonical indicators, add-from-library, and bulk rename/remove.
- **Phase E — Admin intelligence (shipped):** conflict review with approve/reject/defer, canonical audit history, configurable naming settings, and reference dataset version tracking.
- **Phase F — Verification (shipped):** unit, E2E, remote RLS, detector, production build, browser walkthroughs, and development-mode performance sampling.

The nested virtual workspace, inline color naming, and preview-only identification described in this PRD were shipped alongside this work.

## 14. Product acceptance criteria

The following criteria define expected behavior for the first release.

### 14.1 Organization and access

- A user can create private projects without creating a folder.
- A user can create folders and add projects to them.
- An Owner can invite an existing user as Editor or Viewer.
- A pending invitee cannot view folder contents until acceptance.
- Editors can create, edit, and delete projects but cannot manage members or delete the folder.
- Viewers cannot modify projects.
- Folder access is inherited by its child projects and nested folders.
- Folders can contain nested folders to unlimited depth, with moves blocked into the same folder or any descendant.
- Effective folder roles come from the nearest accepted ancestor membership; a direct child membership overrides an inherited role without granting higher authority than the folder Owner.
- An independently shared nested folder appears under Shared with me with only the minimal ancestor path visible.
- Folder moves show a permission-impact preview, require confirmation across permission boundaries, and move the subtree atomically.
- Root projects remain separate from folder projects and from Shared with me.
- Shared folders appear under Shared with me after invitation acceptance.

### 14.2 Import and editing

- Upload, URL, and pasted JSON sources are supported.
- The analyzer works without creating a project.
- New project names are suggested but require confirmation.
- Replace and merge show a preview before committing.
- Merge gives imported conflicting values priority and preserves unrelated existing properties.
- Merge uses WordPress-specific stable identifiers for recognized arrays, preserves existing ordering, and distinguishes omitted properties from explicit deletion.
- The raw JSON editor and visual editor remain synchronized.
- Unknown JSON properties survive edits to recognized settings.
- Save failure does not discard pending changes.

### 14.3 Color identity and learning

- `fff`, `#fff`, `ffffff`, and `#ffffff` normalize to the same exact opaque HEX identity.
- Each distinct normalized HEX has its own canonical record.
- Similarity never merges different HEX values.
- Canonical records are shared across the application.
- Project-specific names can differ from canonical names.
- Creating, importing, duplicating, or saving a project automatically creates missing canonical records for encountered colors; standalone identification never persists a record without explicit Add to library.
- Standard and descriptive names are supported; numbered suffixes are prohibited.
- All projects contribute current naming observations automatically.
- Manually edited project color names contribute to learning and are recorded as manual evidence.
- Observations keep a stable identity and first-seen timestamp across saves, and stale observations are deactivated rather than reinserted.
- Revisions and repeated occurrences do not increase one project's contribution.
- A project with conflicting names for the same HEX abstains from consensus; the threshold is calculated over eligible projects, and only exact normalized HEX identity contributes.
- A HEX that is missing from the library shows an inline suggested name, and identifying a color never creates a canonical record without an explicit Add to library action.
- Naming suggestions expose confidence, alternatives, and evidence in the Identify page and Colors tab.
- Administrators can review provisional naming suggestions, adjust consensus thresholds, and inspect a naming audit history.
- Gradient, duotone, global-style, and other recognized color occurrences are extracted as supplementary observations with source context.
- Functional role labels do not become canonical descriptive color names.
- Existing canonical names are never silently changed.
- Private project metadata and documents are not exposed through global learning views.

### 14.4 Revisions and collaboration

- Meaningful edits autosave and show status.
- Users can undo/redo recent editing operations.
- Important import/restore operations create revisions.
- Restoring a revision does not erase later revisions.
- A stale editor session cannot silently overwrite a newer saved revision.
- Deleted projects and folders appear in Trash and can be restored within the recovery window.
- Restoring a folder reconstructs its nested hierarchy; projects moved to the Workspace root during deletion remain there unless moved deliberately.
- Soft-deleted projects have their active color observations deactivated, and restoration recreates observations from the current saved document.
- Revision pruning preserves the initial revision, current head, most recent 10 revisions, and all revisions from the configured recent-days window.
- Activity history records meaningful events and does not log every keystroke.

## 15. Product decisions

The following decisions were resolved and implemented:

1. **Project movement rules — resolved.** Owners may move projects between the workspace root and folders they own. Editors may move projects within folders they can edit but not across permission boundaries. Moving a folder into itself or a descendant is blocked. A private-to-shared move requires an explicit confirmation warning.
2. **Deletion recovery — resolved.** Project and folder deletion uses a 30-day soft-delete window with restore. Expired items are purged by an administrator action or a scheduled call to the purge function. Revisions remain with their project until purge.
3. **Learning confidence thresholds — resolved for the current release.** Strong consensus requires naming evidence from at least three distinct projects with 75% agreement, excluding functional role labels. Ambiguous cases use a provisional name and administrator review. Both values are configurable by administrators.
4. **Canonical name collision handling — resolved for the current release.** Natural OKLCH-derived qualifiers are tried first; if no unique natural name is available, the engine uses a deterministic `<base> Variant` name flagged for administrator review. Numbered suffixes are never used.
5. **Revision retention defaults — resolved.** Keep the most recent 100 revisions and all revisions from the last 90 days, whichever is greater; always protect the initial revision, current head, and most recent 10. Administrators can configure all values.

## 16. Explicitly deferred implementation decisions

This PRD intentionally does not select or define:

- Frontend framework or UI component library.
- Backend architecture.
- Database schema or table structure.
- Supabase configuration, policies, or migrations.
- Hosting/deployment architecture.
- Detailed API contracts.
- Detailed algorithm implementation or code-level data structures.

These belong in a later technical design and implementation specification, after the product requirements are approved.

---

## 17. Change summary for v1.4

- Clarified canonical-color persistence: automatic on project creation/import/save, preview-only on standalone identification, never a silent rename of an existing canonical record (§7.3, §8.5, §8.8, §14.3).
- Defined nested-folder permission inheritance, child overrides, independent sharing, ancestor visibility, member management, and move-time permission previews (§3.6).
- Defined folder movement authorization, permission-impact preview, atomic subtree movement, and cycle prevention (§11.3).
- Clarified recursive folder deletion and restoration, hierarchy reconstruction, root-project handling, and observation deactivation/restoration (§11.4).
- Distinguished project creator provenance from current folder-based operational authority for deletion and restoration (§11.5).
- Refined theme.json merge rules for WordPress stable identifiers, ordering, omission vs explicit deletion, unknown-property preservation, and required fixtures (§6.5).
- Clarified consensus abstention, denominator, ties, insufficient evidence, and exact-HEX-only contribution (§8.4).
- Defined account-deletion ownership transfer, soft-delete fallback, membership cleanup, and anonymized audit actors (§11.7).
- Standardized terminology to Workspace, Root projects, My Folders, Shared with me, and Trash throughout.

**Remaining unresolved product decisions:** none.

---

**End of document.**
