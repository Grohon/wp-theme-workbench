# OpenCode Master Prompt: Build the Color Intelligence Engine

## 1. Objective

Design and implement a deterministic, extensible **Color Intelligence Engine** for WordPress Theme Workbench.

The engine must convert HEX color values into meaningful, human-friendly color names using a combination of:

1. A curated color-name reference dataset.
2. Perceptual color analysis.
3. Intelligent descriptive-name generation.
4. Naming observations collected from all existing and future projects.
5. An administrator-managed canonical color library.

The goal is to provide color naming quality comparable to established color-naming tools while developing a naming system that improves from real-world WordPress theme data.

This must be a first-class application feature, not an external API integration.

## 2. Existing application architecture

Follow the existing project architecture and conventions.

Expected stack:

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- Supabase PostgreSQL
- Supabase Auth
- Supabase Row Level Security (RLS)

Before implementation:

1. Inspect the existing repository and understand its architecture.
2. Inspect the existing theme.json parsing, color management, project management and database implementations.
3. Identify existing reusable components and utilities.
4. Read the existing PRD and implementation decisions.
5. Avoid introducing duplicate functionality or incompatible database structures.
6. Verify current APIs against official documentation. Previous Context7 documentation lookup failures were reported by OpenCode; do not assume those issues represent product requirements.

Do not unnecessarily restructure existing application code.

## 3. Reference color dataset

Use `color-name-list` as the initial reference vocabulary.

Repository/package:
https://github.com/meodai/color-names

NPM:
https://www.npmjs.com/package/color-name-list

Use Culori for color conversion and perceptual color analysis where appropriate:

https://www.npmjs.com/package/culori

Requirements:

- Inspect the dataset's actual structure and licensing before integration.
- Bundle the required dataset locally.
- Do not require a third-party API for naming.
- Support dataset updates without changing the canonical names already stored in the database.
- Consider smaller curated subsets for common-name matching and the complete dataset for additional candidates.
- Normalize and preprocess reference entries during build or initialization rather than repeatedly processing the entire dataset for every request.

The reference dataset provides vocabulary and candidate names. It must NOT be the final authority for naming.

## 4. Color input normalization and validation

Create a reusable color normalization utility.

Support:

- `#FFF`
- `#fff`
- `FFF`
- `ffffff`
- `#FFFFFF`
- Valid CSS hexadecimal color formats, including alpha where supported.

Normalize opaque colors to uppercase six-digit HEX.

Examples:

| Input | Normalized |
|---|---|
| `#fff` | `#FFFFFF` |
| `ffffff` | `#FFFFFF` |
| `#375c5c` | `#375C5C` |

For alpha-bearing colors:

- Preserve alpha information where needed.
- Do not silently treat transparent colors as opaque colors.
- Define consistent rules for naming colors with alpha.
- Keep canonical solid-color records distinct from alpha variants unless the existing product model explicitly requires otherwise.

Reject invalid HEX values with clear validation errors.

## 5. Color analysis engine

Implement a reusable TypeScript service that analyzes colors using perceptually meaningful color spaces.

Use:

- HEX to RGB conversion.
- RGB to OKLCH conversion.
- OKLab for perceptual similarity.
- CIEDE2000 where useful for reference matching or comparison.

Extract:

- Lightness.
- Chroma.
- Hue.
- Dominant color family.
- Relative saturation/intensity.
- Whether the color is near-neutral.
- Whether the color is extremely light or dark.

Implement sensible handling of hue instability for very low-chroma colors.

The color analysis must be deterministic.

The same input and engine version must produce the same result, given identical reference data and database state.

## 6. Color matching and naming pipeline

Implement the following naming priority.

### Priority 1: Exact canonical HEX match

Check the application's canonical color library first.

If an exact normalized HEX exists:

- Return its approved canonical name.
- Return its approved slug.
- Do not rename it automatically.
- Include aliases and relevant metadata where permitted.

An approved canonical name must remain stable until explicitly changed by an administrator.

### Priority 2: Learned project consensus

Check naming observations collected from existing projects.

Find observations matching the exact normalized HEX.

Calculate consensus using independent project contributions.

Rules:

- One project contributes at most one primary naming observation per unique HEX.
- Repeated appearances of the same color inside one project do not increase its vote.
- Revisions do not count as separate votes.
- Only the current saved project state contributes.
- Manual color-name edits update the existing observation rather than creating additional votes.
- Deleting a project removes its active contribution.
- Imported names and manually edited names are both eligible primary evidence.
- Preserve source provenance for auditing.
- Do not arbitrarily give manual edits additional numerical weight unless a separately approved configuration establishes that rule.

Exclude functional labels from descriptive-name consensus, including:

- Primary
- Secondary
- Background
- Foreground
- Surface
- Text
- Accent
- Brand Primary
- Main Text

Retain these labels as project-specific semantic roles or aliases.

### Priority 3: Reference dataset matching

If there is no exact canonical match or sufficiently strong project consensus:

- Search the reference dataset.
- Find perceptually similar colors.
- Rank candidates using an appropriate perceptual distance algorithm.
- Prefer established and recognizable color names.
- Avoid choosing a candidate solely because it has the smallest numerical distance.
- Consider color family, lightness, chroma and naming quality.

Use configurable similarity thresholds.

Do not merge different HEX values merely because they are visually similar.

### Priority 4: Descriptive name generation

When the reference dataset does not provide a convincing name, generate a descriptive name.

Examples of useful modifiers:

- Light
- Pale
- Soft
- Muted
- Dusty
- Deep
- Dark
- Rich
- Bright
- Warm
- Cool
- Smoky

Examples:

- Muted Teal
- Deep Forest Green
- Dusty Rose
- Soft Lavender
- Pale Blue
- Warm Gray
- Dark Charcoal

These are illustrative naming patterns, not fixed mappings.

Generate names based on color analysis and reference vocabulary.

Avoid excessive or unnatural compound names.

Never generate numbered names such as:

- Blue 02
- Blue 03
- Gray 04

If a name collision occurs, use a meaningful descriptive distinction or request administrator review.

## 7. Naming confidence and alternatives

Every generated suggestion should include:

- Suggested name.
- Suggested slug.
- Normalized HEX.
- Color family.
- OKLCH values.
- Naming method.
- Confidence score.
- Alternative candidate names.
- Evidence summary.
- Algorithm version.

Suggested naming methods:

- `canonical_exact`
- `project_consensus`
- `reference_match`
- `descriptive_generated`
- `admin_assigned`

Confidence should be based on actual evidence.

Do not invent artificially precise confidence percentages.

Use understandable confidence levels:

- High
- Medium
- Low

Suggested behavior:

| Confidence | Behavior |
|---|---|
| High | Eligible for automatic canonical creation |
| Medium | Suggest name; consider consensus and admin review policy |
| Low | Present alternatives and flag for review |

Keep thresholds configurable.

The already-approved product policy is:

- Strong consensus can automatically create canonical names for new colors.
- Ambiguous cases go to administrator review.
- Existing canonical names remain stable.
- New evidence suggesting a better name creates an administrative suggestion, not an automatic rename.

## 8. Canonical color library

Implement a global canonical color library.

Each canonical record should contain at least:

- ID
- HEX
- Name
- Slug
- Color family
- OKLCH values
- Aliases
- Naming source
- Algorithm version, where applicable
- Created timestamp
- Updated timestamp
- Created or approved by
- Approval status

Requirements:

1. One canonical record per normalized opaque HEX.
2. Different HEX values must remain separate records.
3. Similar colors may share naming vocabulary but never share the same canonical identity.
4. Canonical names remain stable unless explicitly changed by an administrator.
5. Renaming a canonical color should preserve its previous name as an alias where appropriate.
6. Global canonical records must be available across projects.
7. The library may contain colors not currently used in any project.
8. Canonical records must not expose private project information.

Implement database uniqueness constraints rather than relying only on application-level checks.

## 9. Project naming observations and learning

All projects must contribute automatically to the naming intelligence system.

There must be no reference-project marker, reference-project mode or manual opt-in requirement.

Every project, whether private or shared, contributes its eligible observations.

For each project:

- Extract named solid palette colors.
- Extract manually edited project color names.
- Normalize HEX values.
- Deduplicate observations by project and HEX.
- Store the current active observation.
- Update the observation when a user renames a color.
- Remove the observation when its source project is deleted.
- Do not count historical revisions as additional observations.

Suggested observation fields:

- ID
- Project ID
- Normalized HEX
- Observed name
- Normalized observed name
- Source type (`imported`, `manual`)
- Evidence type (`primary`, `supplementary`)
- Source JSON path
- First observed timestamp
- Last updated timestamp
- Active status

Add appropriate uniqueness constraints and indexes.

A project should contribute only one primary naming vote per unique HEX.

### Privacy requirements

Private projects must never become visible to other users through the naming engine.

Global naming intelligence may use aggregated observations, but must not expose:

- Project names.
- Folder names.
- Project owners.
- Original theme.json content.
- Private JSON paths.
- User identities.
- Other private project metadata.

Administrator tools may show appropriately anonymized aggregate evidence and counts.

Inform users clearly that extracted color values and naming observations contribute to shared naming intelligence.

## 10. Extended theme.json color extraction

Do not restrict learning to `settings.color.palette`.

Extract recognized color-bearing structures throughout theme.json.

Include:

### Primary evidence

- `settings.color.palette`
- Manually edited project palette names

### Supplementary evidence

- `settings.color.gradients`
- Gradient color stops
- Duotone definitions
- Duotone color stops
- Global styles
- Block-specific styles
- Other recognized color-bearing theme.json structures

Important rules:

- Gradient names must not be used as names for their individual stops.
- Functional role names such as Background and Primary must not become descriptive color-name votes.
- Preserve source context for supplementary observations.
- Resolve `var:preset|color|...` references to their palette definitions whenever possible.
- Extract literal CSS HEX values where applicable.
- Do not count repeated references to the same color as independent votes.
- Handle missing or unresolved references gracefully.
- Preserve unsupported or unknown theme.json structures during extraction and subsequent export.

The extractor must be reusable independently of the naming engine.

## 11. Slug generation

Implement a dedicated slug-generation service.

Requirements:

- Lowercase.
- Hyphen-separated.
- Valid and predictable.
- No numeric suffixes such as `02`, `03`.
- Preserve approved canonical slugs.
- Detect slug collisions.
- Use meaningful alternative wording or administrator review when collisions cannot be resolved confidently.

A slug must not be silently changed after canonical approval.

## 12. Admin Color Intelligence Center

Build an administrator-only management interface.

It should provide:

### Overview

- Total projects scanned.
- Total unique HEX values.
- Total canonical colors.
- Total naming observations.
- Newly generated canonical colors.
- Pending naming conflicts.
- Suggested canonical renames.
- Naming engine version.

### Naming conflicts

Display:

- HEX preview.
- Current candidate names.
- Aggregate evidence counts.
- Naming method.
- Confidence level.
- Relevant anonymized evidence.
- Recommended name.

Admin actions:

- Approve suggested name.
- Change suggested name.
- Keep current canonical name.
- Add an alias.
- Reject suggestion.
- Defer for later review.

### Canonical library management

Support:

- Search by HEX, name and slug.
- Filter by color family.
- Preview colors.
- Edit canonical names.
- Manage aliases.
- Inspect naming history.
- View naming algorithm provenance.

### Intelligence settings

Allow administrators to inspect and configure appropriate naming thresholds, automatic approval policy and reference dataset version.

Do not expose private project information through any of these screens.

## 13. Integration with the Colors tab

Integrate the naming engine with the existing project editor.

Each color entry should display:

- Color preview.
- HEX.
- Canonical name.
- Project-specific name, if different.
- Slug.
- Naming confidence or source indicator where useful.

Support:

- Automatically suggesting a name for newly added HEX values.
- Adding a color from the global library.
- Editing project-specific color names.
- Showing alternative suggestions.
- Searching the canonical library.
- Bulk operations on selected colors.
- Copying/exporting color JSON.

Important:

A project-specific manual rename must not silently change the global canonical name.

It must update that project's learning observation.

Removing a palette entry must not automatically rewrite references elsewhere in global styles or block styles.

## 14. Suggested database architecture

Inspect the existing schema before creating tables.

Consider these logical entities:

1. `canonical_colors`
2. `color_aliases`
3. `color_observations`
4. `color_naming_suggestions`
5. `color_naming_settings`
6. `color_dataset_versions`
7. `color_naming_audit_logs`

The final schema must fit the existing project/folder/user architecture.

Requirements:

- UUID primary keys.
- Foreign keys.
- Appropriate unique constraints.
- Indexes for HEX, normalized names, slugs and project IDs.
- Timestamps.
- Proper cascade behavior.
- RLS policies.
- Server-side authorization.
- Admin-only canonical management.
- Secure handling of project observations.

Never rely solely on hiding admin buttons in the UI.

Implement and test RLS policies for all relevant operations.

Use Supabase migrations for schema changes.

## 15. Performance requirements

The engine must be fast enough to process large theme.json files and multiple projects.

Requirements:

- Cache or preprocess the reference dataset.
- Avoid recalculating unchanged project observations.
- Avoid scanning all projects for every individual color lookup.
- Use indexed HEX lookups.
- Batch observation extraction and updates.
- Deduplicate before database writes.
- Avoid N+1 database queries.
- Use bulk operations where appropriate.
- Separate synchronous color naming from background learning synchronization when necessary.
- Ensure a project save does not trigger a full database-wide rescan.

For similarity matching, use an efficient strategy such as a precomputed reference index and candidate shortlist before expensive perceptual comparisons.

Do not introduce unnecessary external services or infrastructure.

## 16. API and service architecture

Keep the engine modular.

Suggested service boundaries:

- `normalizeHex()`
- `analyzeColor()`
- `findExactCanonicalColor()`
- `findProjectConsensus()`
- `findSimilarReferenceColors()`
- `generateDescriptiveName()`
- `calculateNamingConfidence()`
- `generateColorSlug()`
- `suggestColorName()`
- `extractThemeJsonColors()`
- `syncProjectColorObservations()`
- `createCanonicalColor()`
- `reviewNamingSuggestion()`

Adapt filenames and locations to the existing repository conventions.

The core naming logic should be testable without Supabase.

Keep database operations in separate repositories or service layers.

Use server-side operations for canonical creation and administrative actions.

## 17. Testing requirements

Implement comprehensive automated tests.

### Normalization

Test:

- Three-digit HEX.
- Six-digit HEX.
- Lowercase input.
- Missing `#`.
- Invalid HEX.
- Alpha-bearing HEX.
- Whitespace.

### Color analysis

Test:

- Black.
- White.
- Gray.
- Near-neutral colors.
- Highly saturated colors.
- Similar shades of the same color family.
- Hue boundary cases.
- Very low chroma.

### Naming

Test:

- Exact canonical match.
- Strong project consensus.
- Conflicting project names.
- Reference dataset matching.
- Descriptive-name fallback.
- Stable existing canonical names.
- Slug collision handling.
- Functional labels excluded from descriptive consensus.

### Learning

Test:

- One vote per project and HEX.
- Duplicate occurrences do not increase votes.
- Revisions do not increase votes.
- Manual renames update existing observations.
- Project deletion removes active observations.
- Private projects do not leak identifying information.
- Supplementary observations do not become primary votes.

### Theme.json extraction

Test:

- Solid palettes.
- Gradients.
- Duotone.
- Global styles.
- Block-specific styles.
- CSS HEX values.
- Preset color references.
- Missing references.
- Duplicate colors across structures.
- Unknown properties preserved.

### Security

Test:

- Regular users cannot modify canonical records.
- Non-admin users cannot access admin intelligence screens.
- Users cannot inspect another user's private project observations.
- Aggregated data does not reveal private project metadata.
- RLS is enforced independently of UI permissions.

## 18. Implementation phases

Implement in manageable phases.

### Phase A — Foundation

- Inspect repository.
- Verify dataset licensing and structure.
- Integrate reference dataset.
- Implement normalization.
- Implement color analysis.
- Implement similarity matching.
- Implement descriptive-name generation.
- Add unit tests.

### Phase B — Canonical library

- Design database schema.
- Create Supabase migrations.
- Implement canonical lookup.
- Implement canonical creation.
- Implement aliases.
- Add RLS policies.
- Add database tests.

### Phase C — Project learning

- Implement theme.json color extraction.
- Implement observation storage.
- Implement project deduplication.
- Implement manual rename synchronization.
- Implement consensus calculations.
- Implement privacy-safe aggregation.

### Phase D — Application integration

- Integrate naming suggestions into Colors tab.
- Integrate global library search.
- Add alternatives and confidence.
- Implement bulk color operations.
- Preserve existing editor functionality.

### Phase E — Admin intelligence

- Build Color Intelligence Center.
- Build conflict review interface.
- Add canonical library management.
- Add naming settings.
- Add audit history.

### Phase F — Optimization and verification

- Performance testing.
- Security testing.
- RLS testing.
- Regression testing.
- Full theme.json import/export testing.
- Documentation.

Do not skip tests or implement placeholder security policies.

## 19. Implementation constraints

- TypeScript strict mode.
- No `any` unless unavoidable and documented.
- No external AI API dependency.
- No external runtime color-naming API.
- No automatic canonical renaming.
- No numeric name suffixes.
- No special reference-project designation.
- All eligible projects contribute automatically.
- No exposure of private project metadata.
- No loss of unknown theme.json properties.
- No destructive changes to existing project data.
- No unnecessary dependencies.

Keep the engine deterministic, modular and extensible.

## 20. Expected deliverables

Provide:

1. Architecture and implementation findings.
2. Final database schema.
3. Supabase migration files.
4. Color reference dataset integration.
5. Complete TypeScript naming engine.
6. Theme.json extraction service.
7. Project learning and consensus service.
8. Canonical library integration.
9. Colors tab integration.
10. Admin Color Intelligence Center.
11. RLS policies.
12. Unit and integration tests.
13. Developer documentation.
14. Updated environment/configuration documentation, if necessary.

## 21. Execution instructions

Start by inspecting the repository and producing a concise implementation plan.

Identify conflicts with existing architecture or the existing PRD before changing code.

Do not invent new product decisions where the specification is already explicit.

Where a technical detail is not specified, choose a sensible, reversible implementation and document the decision.

Where a product-level decision is required, report it rather than silently assuming approval.

Implement the work in phases, verify each phase with tests, and provide a summary of:

- Files created or modified.
- Database migrations.
- Dependencies added.
- Tests executed and results.
- Security considerations.
- Remaining issues.

The final implementation must be production-quality and integrated with the existing WordPress Theme Workbench, not a standalone demonstration.