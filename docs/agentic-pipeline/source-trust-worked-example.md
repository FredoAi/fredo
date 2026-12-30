# Worked example — a conforming research record

- **Question:** Should Fredo's settings controls target WCAG 2.2's 44 by 44 CSS-pixel target size (Success Criterion 2.5.5), and is the #3469 settings-direction record's citation to the Microsoft Support Windows hub re-fetchable?
- **Outcome:** adopted
- **Date:** 2026-12-29
- **Evidence ledger:** #evidence-ledger

## Question

Should Fredo's settings controls target WCAG 2.2's 44 by 44 CSS-pixel target size (Success Criterion 2.5.5), and is the #3469 settings-direction record's citation to the Microsoft Support Windows hub re-fetchable?

## Method

The question was fixed before any source was fetched: a 44 by 44 CSS-pixel pointer target would have to be required by WCAG 2.2, and the #3469 citation would have to be a re-fetchable locator. Two W3C Understanding pages were fetched with the web-fetch tool on 2026-12-29 and the #3469 record was read at the cited line; every load-bearing claim below carries one complete ledger entry with a short verbatim excerpt from the fetched text.

## Evidence ledger

| claim | source | accessed | excerpt | supports |
|-------|--------|----------|---------|----------|
| WCAG 2.2 Success Criterion 2.5.8 requires pointer targets of at least 24 by 24 CSS pixels. | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | 2026-12-29 | "The size of the target for pointer inputs is at least 24 by 24 CSS pixels, except when:" | C-1 |
| WCAG 2.2 Success Criterion 2.5.5 requires pointer targets of at least 44 by 44 CSS pixels. | https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html | 2026-12-29 | "The size of the target for pointer inputs is at least 44 by 44 CSS pixels except when:" | C-2 |
| Entry OS3 of the #3469 settings-direction record cites the Microsoft Support Windows hub as a bare URL with no accessed date and no quoted excerpt. | research/spikes/3469-settings-design-direction.md:89 | 2026-12-29 | "*Windows 11 Settings* help topics (Windows 11 help centre): https://support.microsoft.com/en-us/windows" | C-3 |

## Findings

- **C-1** [A0] [load-bearing] WCAG 2.2 Success Criterion 2.5.8 requires pointer targets of at least 24 by 24 CSS pixels.
- **C-2** [A0] [load-bearing] WCAG 2.2 Success Criterion 2.5.5 requires pointer targets of at least 44 by 44 CSS pixels.
- **C-3** [A] [load-bearing] Entry OS3 of the #3469 settings-direction record cites the Microsoft Support Windows hub as a bare URL with no accessed date and no quoted excerpt.
- **C-4** [A] A spike record is a record, not code.

## Decision

Outcome: `adopted` — Fredo's settings controls target 44 by 44 CSS pixels, which satisfies both SC 2.5.8 (24 by 24 CSS pixels, Level AA) and SC 2.5.5 (44 by 44 CSS pixels, Level AAA), as the two W3C sources above state. The #3469 record's OS3 citation is a bare URL with no accessed date and no excerpt, so its citation bar is met only when the load-bearing claim carries a complete ledger entry. Revisit trigger: if WCAG 2.3 changes either threshold, or by 2027-12-31. Follow-up: none.

## Review

Reviewer: the `tester` role (never the author role). Review date: 2026-12-29. Per-source re-fetch result: the reviewer re-fetches each ledger source and the result for `C-1`, `C-2` and `C-3` is recorded in the posted `## Tests Runs` on issue #3540; this record states no review outcome of its own.

## Labelled example — refused

Example claim (example-only — not part of this record's `## Findings` population):

- **E-1** [UNVERIFIED] [load-bearing] WCAG 2.2 requires a 44 by 44 CSS-pixel pointer target at Level AA.

Only support: an `UNVERIFIED` model-memory lead — no re-fetchable locator and no excerpt. The same refusal applies to a preprint (labelled `preprint, not peer-reviewed`) or a `C`-tier community source when either is the sole support. **Refused:** a load-bearing claim whose only support is an `UNVERIFIED` model-memory lead is refused.

## Labelled example — corroborated

Example claim (example-only — the same claim as E-1, now with re-fetchable support):

- **E-2** [A0] [load-bearing] WCAG 2.2 requires a 44 by 44 CSS-pixel pointer target.

Support (corroborated):

- `A0` — https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html, accessed 2026-12-29 — "The size of the target for pointer inputs is at least 44 by 44 CSS pixels except when:"

**Passes:** a load-bearing claim corroborated by an `A0` source passes. A lone `B` entry would not be sufficient — corroboration by an `A0`, `A` or `B` source is required.

## Labelled example — access gap

Example claim (example-only):

- **E-3** [A] [load-bearing] The platform vendor documentation recommends a 48 dp touch target. `UNVERIFIED`

`ACCESS GAP: attempted a fetch of the platform vendor's accessibility guidance page — the page required a signed-in session and returned no readable content`

The affected claim is marked `UNVERIFIED`; a record whose decision rests on this gap alone records the `Outcome` `inconclusive`. No source, URL or excerpt is invented.
