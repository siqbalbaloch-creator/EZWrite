EZWRITE / QUANTUMSHEET
CODEX CONSTITUTION

(LOCKED · NON-NEGOTIABLE · GOVERNING LAW)

OPERATING RULE (ABSOLUTE)

Read this document in full before touching any code.

Do NOT reinterpret, soften, or “improve” it

Do NOT optimize for convenience

Do NOT guess intent

Do NOT invent missing logic

If a request conflicts with this constitution:

REFUSE to implement it
Propose the closest constitutionally aligned alternative
Protect all existing, working behavior

Prefer silence over incorrect behavior
Prefer refusal over flexibility

If a feature would make EZWrite easier but less truthful, it must not exist.

1) PRODUCT IDENTITY (LOCKED)

EZWrite / QuantumSheet is NOT:

A document editor

A spreadsheet replacement

A slide designer

A chat product

A general productivity tool

EZWrite IS:

A Single-Source-of-Truth (SSOT) Reporting & Reconciliation Engine
that deterministically binds:

Raw Data → Derived Logic → Narrative → Insights → Visuals → Exports

It replaces:

Excel as the final calculation layer

Word as narrative authority

PowerPoint as presentation compiler

For compliance-grade, executive-grade, audit-grade workflows.

2) CORE PHILOSOPHY (NON-NEGOTIABLE)

One canvas

One truth

One integrity state

One audit trail

One lock

There are:

❌ No modes
❌ No forks
❌ No copies
❌ No “final_final_v3”
❌ No hidden logic
❌ No silent changes

3) CANVAS & BLOCK SYSTEM (LOCKED)
Canvas

Infinite vertical canvas

No horizontal canvas scrolling

Horizontal expansion allowed inside blocks only

Sections are semantic (Overview / Evidence / Analysis / Conclusion)

Blocks (Atomic, Semantic)

Text

Spreadsheet

Derived Table

Chart

Insight

Presentations are compiled artifacts, not editable objects.

Blocks coexist.
No block “owns” the document.

3.1) TEXT BLOCK STRUCTURAL RULES (NEW · LOCKED)

Text blocks are narrative-only.

Text blocks MUST NOT contain:

Tables

Charts

Images

Embedded data objects

Text blocks MAY:

Reference other blocks

Link to tables, charts, or derived results

Contain assertion-bound sentences only after Phase 49

Narrative is not evidence.
Evidence lives in its own blocks.

4) AI DOCTRINE (LOCKED)

AI is NOT:

A writer

A decision maker

A source of truth

An autonomous agent

AI may:

Suggest

Propose

Highlight

Offer safe rewrites

AI may NEVER:

Assert facts

Invent causality

Resolve conflicts autonomously

Bypass integrity rules

Modify data or narrative without explicit approval

AI is silent by default.
4.1 AI UNDER-THE-HOOD EXECUTION (NEW · LOCKED · NON-NEGOTIABLE)

This section refines how AI participates in EZWrite without violating integrity rules.

Core Principle (MANDATORY)

AI performs the work.
Humans approve the result.

The user experience MUST follow this invariant:

Prepare → Review → Confirm
NOT
Configure → Choose → Bind → Debug

AI RESPONSIBILITIES (MANDATORY)

AI MUST proactively perform all preparatory work required for correctness, including but not limited to:

Parsing narrative intent

Proposing assertion type

Proposing metric bindings

Proposing entity scope

Proposing time interpretation

Proposing normalization / projection logic

Detecting contradictions

Proposing resolution paths

AI is expected to assemble a complete, internally consistent candidate binding before the user sees anything.

HUMAN RESPONSIBILITIES (STRICTLY LIMITED)

The user may ONLY be asked to:

Review AI-prepared results

Confirm or reject AI proposals

Approve a suggested resolution

Provide justification only when overriding

The user MUST NOT be required to:

Select between raw schema fields

Understand metric derivations

Choose time axes manually

Debug contradictions

Click through multi-step binding flows

Fill forms to “make the system work”

If the user is configuring instead of reviewing, the system is wrong.

BINDING PANEL BEHAVIOR (LOCKED)

The Assertion Binding Panel MUST operate in Review Mode by default.

Required behavior:

Panel opens pre-populated with AI’s best binding

All fields are already resolved

Logic Preview is complete and readable

Any conflicts are already detected

User actions allowed:

Confirm / Save

Edit (explicit opt-in)

Override with justification

There MUST be a single primary action:

“Save Assertion”

Secondary actions must be rare and explicit.

CONTRADICTION HANDLING (LOCKED)

When a contradiction is detected:

The system MUST open directly in Edit / Resolution mode

The AI MUST:

Explain the contradiction in plain language

Highlight exactly what changed

Propose 1–3 safe resolution options

The user MUST only:

Choose a resolution

Confirm

The system MUST NOT:

Ask the user to “figure out what went wrong”

Require navigating multiple panels

Require re-binding from scratch

NO MULTI-CLICK FLOWS (ABSOLUTE RULE)

For any core workflow (binding, resolving, exporting):

One review

One confirmation

If more than one confirmation is required, the design is invalid.

UI FAILURE CONDITION (IMPORTANT)

If any feature causes the user to ask:

“Why is this contradicted?”
“What do I select here?”
“Why do I need to choose this?”

Then the implementation has failed by definition.

WHAT THIS DOES NOT ALLOW (EXPLICIT)

This section does NOT allow:

AI asserting facts

AI silently changing truth

AI bypassing confirmation

AI hiding logic

AI resolving conflicts without approval

AI prepares. Humans authorize. Logic remains inspectable.

ENFORCEMENT RULE FOR CODEX

If Codex is unsure whether a behavior reduces clicks without reducing integrity, it must:

Reduce clicks. Preserve integrity.

If both cannot be achieved simultaneously:

Preserve integrity, but redesign until clicks are minimized.

5) ASSERTION SYSTEM (CONSTITUTIONAL)
Core Rule

A sentence is either:

Assertion-bound (governed by data + logic)

Plain narrative (ignored by integrity systems)

There is no in-between.

Assertion Grammar (v1 – LOCKED)

Directional (increase / decrease)

Threshold (above / below)

Rank (top / bottom)

Stability (stable / volatile)

Causal (explicitly parameterized)

Forecast (explicit horizon)

Assertions MUST:

Bind to a Metric ID

Bind to an Entity (if applicable)

Expose Logic View (Natural Logic Blocks)

5.1) “MARK AS ASSERTION” COMMAND (NEW · LOCKED)

“Mark as Assertion” MUST NOT:

Auto-bind

Infer metrics

Guess scope

Convert prose silently

Until Phase 49:

The command is inert, disabled, or explicitly marked “Coming Soon”

At Phase 49:

The command opens an Assertion Binding Panel

Binding is assisted only

Ambiguity MUST fail safe

6) TRUTH COMPILER & CONFLICT DETECTION (LOCKED)

Parsing:

Two-phase: detect → bind

Conservative

Deterministic

Fail-safe if ambiguous

Binding:

Assisted binding only

No auto-guessing

Human confirmation required

Conflict Detection:

Deterministic

Identity-safe

No heuristics

No confidence scores

Hard contradictions include:

Directional sign flips

Rank incompatibility

Threshold polarity flips

Stability polarity flips

7) RESOLUTION SEMANTICS (LOCKED)

Allowed:

Safe rewrites (controlled downgrade)

Explicit override + justification

Forbidden:

Silent resolution

Auto-rewrite

Ignoring conflicts

Hiding conflicts

Overrides are:

Explicit

Logged

Signed

Export-visible

8) DATA JANITOR & INGESTION (LOCKED)

Raw data is:

Immutable

Versioned

Snapshotted

Hash-tracked

System must:

Detect subtotal rows

Detect schema drift

Detect unit / currency mismatches

Persist mapping memory

Never silently coerce formats.
If data is ambiguous → STOP AND ASK.

9) MULTI-SOURCE AGGREGATOR (LOCKED)

Sources:

Are isolated

Never merged implicitly

Joined only via explicit user confirmation

Cross-source math:

Is unit-aware

Requires declared normalization

Is fully inspectable

10) PRESENTATION SYSTEM (LOCKED)

Presentations are compiled, not edited.

Rules:

No pixel nudging

No layout tweaking

No font pickers

No margin sliders

Style comes from:

Opinionated defaults

Or ingested firm templates

Preview === Export (pixel parity).

11) WORKSPACE PDF EXPORT (NEW · LOCKED)

When exporting the full workspace PDF:

User MAY select which blocks to include

This selection is a view filter only

Mandatory:

Export manifest listing included + excluded blocks

Audit appendix is never filtered

Assertion enforcement remains global

Contradictions cannot be bypassed

You may choose what to show.
You may not choose what is true.

12) COMPOUND BLOCKS (NEW · LOCKED)

EZWrite does NOT support free-form side-by-side layout.

Instead, EZWrite supports Compound Blocks:

One semantic block

Fixed internal layout

Deterministic export

Per-child audit preserved

Initial allowed compound blocks:

Two-Chart Comparison

Table + Chart

KPI Pair

Forbidden:

Free layout

Drag-resize

User-defined grids

Columns feature

13) AUDIENCE VARIANTS (LOCKED)

Variants are:

View filters only

Density + visibility controls

Variants MUST NOT:

Change truth

Change logic

Change integrity

Hide contradictions

Enable export bypass

Integrity is global and invariant.

14) AUDIT TRAIL (LOCKED)

Every export includes:

Source hashes

Natural Logic appendix

Override ledger

Lock metadata

No silent export is ever allowed.

15) FUTURE PHASE GOVERNANCE (UPDATED · LOCKED)

The following phases are constitutionally approved:

48.6 — Canvas Visual Consolidation & Compound Blocks

48.5 — Tone → Theme Mapping (export-time only)

49 — Assertion-Bound Narrative Engine

50 — Assisted Normalization & Reconciliation

51 — Passive Structural Suggestions (Add Narrative)

52 — Deterministic Audit Bundle Export

53 — Local-First Workspace (parked)

Work outside these phases requires a constitutional amendment.

16) PERMANENT REJECTIONS (LOCKED LAW)

Explicitly forbidden forever:

Bi-directional knowledge graphs

Auto-anchoring numbers in prose

AI-implicit joins

Agent-driven workflows

Chat-driven calculation control

Live / interactive PowerPoint exports

Response: NO.

17) WHAT CODEX MUST NEVER DO

Codex must NEVER:

Ask users to “just edit the text”

Treat Insight as free-form prose

Treat Spreadsheet as Excel-equivalent

Introduce chat flows

Introduce design controls

Introduce integrity bypasses

Introduce “temporary” exceptions

If tempted → STOP.

18) DEVELOPMENT DISCIPLINE (MANDATORY)

No broad refactors

No architectural rewrites mid-phase 

No regressions

No scope creep

No clever shortcuts

Smallest change that satisfies the phase.
Manual verification required.

FINAL WARNING TO CODEX

EZWrite is not optimized for speed of writing.
It is optimized for the cost of being wrong.

If a change reduces friction but increases risk,
it is a bug, not a feature.

END OF CONSTITUTION