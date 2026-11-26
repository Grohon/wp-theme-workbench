# WordPress Theme Workbench — Product Requirements Document

**Document type:** Product / functional requirements  
**Status:** Brainstorming decisions consolidated; ready for product review  
**Version:** 1.0  
**Date:** 26 November 2026  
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

### 2.2 Non-goals for Phase 1

- General WordPress site administration.
- Editing or deploying theme files other than `theme.json`.
- Full CSS authoring or a general CSS design-token manager.
- Real-time simultaneous collaborative editing (Google Docs-style editing).
- Deep visual editing of every WordPress block-specific color setting, gradient, or duotone definition.
- Theme-to-theme comparison, advanced accessibility analysis, or advanced visual typography previews.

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

- Each user has a personal **My Projects** area. These projects are not inside a folder and are private by default.
- Each user may create folders they own.
- A folder can be shared with existing users.
- A shared folder appears under **Shared with me** for accepted invitees.
- Child projects inherit the folder role.
- Nested folders are out of scope for Phase 1; folders contain projects directly.

### 3.5 Invitations

1. An Owner selects an existing registered user and assigns Editor or Viewer.
2. The invitee receives an in-app notification (and, where configured, an email).
3. The invitation remains pending until accepted or declined.
4. Access is not granted while the invitation is pending.
5. On acceptance, the folder and its projects appear under Shared with me.
6. The Owner may revoke a pending invitation or remove an accepted member.

Invitation states: Pending, Accepted, Declined, Revoked, and optionally Expired.

## 4. Information architecture and navigation

### 4.1 Main navigation

The persistent desktop sidebar should contain:

1. Dashboard
2. My Projects
3. My Folders (expandable)
4. Shared with me (expandable)
5. Color Library
6. Notifications
7. Settings
8. My Account
9. Admin Center (administrators only)

The sidebar should be collapsible. Expansion state should persist across navigation. On smaller screens, the sidebar should become a drawer or compact navigation surface.

### 4.2 Folder navigation

- Clicking a folder name opens its folder page.
- Clicking its chevron only expands or collapses its projects.
- Expanded folders show child projects and an inline **Add project** action where the current user has permission.
- Folder context menu: New project, Rename, Manage members, and Delete (Owner only).
- Shared folders show ownership and the current user's role where useful.

### 4.3 Project navigation

Project context menu actions may include Open, Rename, Duplicate, and Delete. Delete is available to folder Owners and Editors, and to the owner of a private project. Viewers cannot modify projects.

### 4.4 Dashboard

The dashboard should provide four quick actions:

- New project
- Create folder
- Color name
- Analyze theme.json

Main dashboard sections, in this order:

1. **My Folders** — folder cards with project count and member count.
2. **Shared with me** — folders shared by other users, showing owner and current role.
3. **My Projects** — private project cards.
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

The project creation flow asks for a destination: My Projects or a folder the user can edit. Creating a project from inside a folder should preselect that folder.

### 5.2 Project metadata

A project should have application-level metadata distinct from the WordPress theme's own metadata:

- Project name.
- Optional description.
- Parent folder, if any; otherwise it belongs to My Projects.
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

Only projects the current user can edit should be available as destinations. Context should provide sensible defaults: from a folder, preselect that folder; from My Projects, preselect My Projects.

### 6.5 Merge policy

Imported values take priority when a property conflicts. Existing properties absent from the imported document remain untouched.

Recommended merge behavior:

- Objects: recursively merge.
- Primitive values: imported value replaces existing value.
- Arrays with stable identifiers such as slugs: merge by identifier; imported entries replace matching entries and new imported entries are added.
- Arrays without reliable identifiers: imported array replaces the existing array.
- Preserve unrelated existing properties.

The review screen must clearly explain added, updated, preserved, and removed values. The array behavior above is the default functional rule and should be verified against representative WordPress `theme.json` structures before release.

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

- Exact normalized HEX value.
- Canonical display name.
- Unique slug.
- Naming type: Standard or Descriptive.
- Alternative names/aliases where appropriate.
- Naming source/provenance.
- Algorithm version for generated names.
- Creation and update timestamps.

There is one canonical record per exact normalized HEX value. Distinct HEX values must never be merged, even when they are perceptually very similar.

### 7.3 Library interface

Provide grid and list views, with filters for Standard and Descriptive names. Search should support name, slug, alias, full HEX, and partial HEX.

A color detail view should show its swatch, canonical name, slug, HEX, naming type, aliases, and JSON copy action.

### 7.4 Project-level naming

Project palette names and slugs are independently editable. They may differ from canonical names. Project-level edits contribute naming observations to the learning system but never directly modify canonical records.

### 7.5 Administration

Only application administrators may manage canonical records. Administrators can:

- Correct canonical display names and slugs.
- Manage aliases and standard dictionary entries.
- Review ambiguous naming results.
- Review suggestions to rename existing canonical entries.
- Inspect aggregate naming evidence and source categories.
- View canonical change history.

Canonical HEX is immutable after record creation. If a HEX value is wrong, it is a different color record, not an edit to the existing record's HEX.

## 8. Color Naming Intelligence and automatic learning

This is a defining product capability.

### 8.1 Learning scope

Every current project in the application contributes automatically. There is no reference-project marker, no opt-in designation, and no separate reference-project import mode.

This includes:

- Private projects under My Projects.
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
- If one project contains multiple different explicit names for the same HEX, retain the source details for diagnosis, but do not count those as multiple independent project votes.
- Revisions are not independent votes.
- Repeated occurrences of the same HEX in one project do not increase that project's contribution.
- The active learning snapshot reflects the current saved project state.
- When a project color name changes, replace that project's prior active observation rather than adding a second vote.
- When a project is deleted, remove its active contribution from the learning dataset.
- Preserve provenance sufficient for administrators to understand whether evidence came from an imported or manually edited project name, without exposing the originating private project to ordinary users.

Manually edited project names are included as valid naming evidence. They are not automatically assigned extra numerical weight unless a later product decision explicitly changes the weighting policy.

### 8.5 Naming pipeline and precedence

For a new input HEX:

1. Normalize and validate the input.
2. Look up the exact HEX in the canonical library. If found, return the existing record unchanged.
3. Examine exact-HEX primary naming evidence from all current projects.
4. If project evidence has strong consensus and yields a valid appearance-based name, use that learned name for the new canonical record.
5. If learned evidence is insufficient or conflicting, consult the standard color dictionary (CSS named colors plus a curated vocabulary).
6. If there is no suitable standard match, use the deterministic descriptive naming generator based on color characteristics such as hue, lightness, chroma/saturation, and undertone.
7. Use perceptually similar project colors as supplementary vocabulary and classification evidence, never as identity matches.
8. Validate display-name and slug uniqueness.
9. Persist the canonical record automatically.

The exact HEX match always has highest priority. For a previously unseen HEX, strong learned project consensus is preferred over generated naming. The standard dictionary and descriptive generator provide subsequent fallbacks.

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

Canonical record creation is automatic. Strong learned consensus may be applied immediately. If evidence is ambiguous, the engine still creates a deterministic descriptive provisional name and places the case in the administrator's review queue.

Existing canonical records are never silently renamed. If new project evidence indicates a better name, create an administrator recommendation. The administrator may keep the current name, rename the canonical record, or retain alternatives as aliases. Project-specific names must remain unchanged when canonical names are edited.

### 8.9 Supported input and preservation

At minimum, the color identifier accepts shorthand and full HEX with or without `#`, such as `fff`, `#fff`, `ffffff`, and `#ffffff`, and normalizes opaque values to uppercase six-digit HEX.

The importer and JSON editor must preserve valid CSS color forms that the naming engine does not support for canonical HEX identity. The extraction engine should identify and parse supported CSS color forms, and clearly distinguish recognized colors from values it cannot normalize. Non-opaque or unsupported values must not be silently converted to a different color.

### 8.10 Privacy disclosure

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
- Revision retention is configurable. Recent work must not be automatically lost under the default policy.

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

A confirmation step is required. The action should be recorded in activity history. Retention/soft-delete behavior should be defined before implementation so accidental deletion can be recovered where the product policy allows.

### 11.2 Folder deletion

Only the folder Owner can delete a folder. By default, offer to move its contained projects into the Owner's My Projects area. Provide a separate explicit option to delete the contained projects as well. Never silently delete folder contents.

### 11.3 Project movement

The product should support an intentional way to move a project between My Projects and folders, but cross-permission movement rules require final confirmation. At minimum, a move must never expose a private project to new users without an explicit user action and clear destination-permission warning.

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

## 13. Phase 1 and Phase 2 scope

### 13.1 Phase 1

- Authentication, open registration, and user profiles.
- Dashboard, sidebar, My Projects, My Folders, and Shared with me.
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
- Autosave, undo/redo, revision history, and concurrent-edit conflict detection.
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

## 14. Product acceptance criteria

The following criteria define expected behavior for the first release.

### 14.1 Organization and access

- A user can create private projects without creating a folder.
- A user can create folders and add projects to them.
- An Owner can invite an existing user as Editor or Viewer.
- A pending invitee cannot view folder contents until acceptance.
- Editors can create, edit, and delete projects but cannot manage members or delete the folder.
- Viewers cannot modify projects.
- Folder access is inherited by its child projects.
- Shared folders appear under Shared with me after invitation acceptance.

### 14.2 Import and editing

- Upload, URL, and pasted JSON sources are supported.
- The analyzer works without creating a project.
- New project names are suggested but require confirmation.
- Replace and merge show a preview before committing.
- Merge gives imported conflicting values priority and preserves unrelated existing properties.
- The raw JSON editor and visual editor remain synchronized.
- Unknown JSON properties survive edits to recognized settings.
- Save failure does not discard pending changes.

### 14.3 Color identity and learning

- `fff`, `#fff`, `ffffff`, and `#ffffff` normalize to the same exact opaque HEX identity.
- Each distinct normalized HEX has its own canonical record.
- Similarity never merges different HEX values.
- Canonical records are shared across the application.
- Project-specific names can differ from canonical names.
- New canonical records are created automatically.
- Standard and descriptive names are supported; numbered suffixes are prohibited.
- All projects contribute current naming observations automatically.
- Manually edited project color names contribute to learning.
- Revisions and repeated occurrences do not increase one project's contribution.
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
- Activity history records meaningful events and does not log every keystroke.

## 15. Decisions still requiring product confirmation

The product direction is substantially defined. The following details should be resolved before implementation planning:

1. **Project movement rules:** Who can move a project between My Projects and a folder, and whether Editors can move projects within their current folder.
2. **Deletion recovery:** Whether project/folder deletion uses a trash/recovery period and how that relates to revision retention.
3. **Learning confidence thresholds:** What constitutes strong naming consensus versus an ambiguous case requiring administrator review. Thresholds should be tested against the initial reference projects rather than chosen arbitrarily.
4. **Canonical name collision handling:** The engine should prefer meaningful natural descriptors and administrator review; the exact fallback behavior for extremely close colors that cannot be given clearly distinct natural names should be specified.
5. **Revision retention defaults:** Define a sensible default and administrator controls before implementation, ensuring recent revisions are protected.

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

**End of document.**
