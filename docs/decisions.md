# Decisions

Standing decisions that apply to every agent and every session. Check a proposal against this list before filing or implementing it. Each entry is a generalised rule with its reason, not a per-ticket note.

## Module ownership

- **A value object belongs to the module whose concept it is.** A downstream module importing the owning module's value objects is an accepted one-way dependency, not a leak. Promote to `shared/` only when no single module owns the concept (`Symbol`, `DateRange`). A second importer alone is not enough.
  Why: moving owned concepts into `shared/` turns it into a catch-all. Rejected in #94 (`WatchlistId`, `WatchlistTicker` stay in `watchlist`).

## API routes

- **A route with no frontend caller that exists to re-run a job by hand carries `@ManualTrigger()`** (`shared/decorators/manual-trigger.decorator.ts`). A route so marked is in use: do not remove it as dead code. An uncalled route without the marker is a removal candidate.
  Why: these routes are the way to re-run a failed or skipped scheduled job, and nothing in the code otherwise distinguishes them from leftovers. Kept on 2026-11-26 when the potent-scan triggers were proposed for removal.

## Frontend layout

- **A chart floor in a detail pane is set from the measured legend share in that pane, not copied from a sibling pane.** Measure the legend against the price pane at the floor on a phone viewport, and raise the floor only if the legend crowds the candles.
  Why: the Potent and Industry detail panes differ in RS pane, MA count and container height (50vh vs 55vh asides), so the same `min-h-[280px]` leaves 31% legend share in one and over 100% in the other. Measured in #612 and #629.

## Potent-scan clustering

- **A new potent cluster needs one shared catalyst; an addition to a tracked cluster needs only theme fit.** Simultaneous company-specific news (each member's own earnings beat in the same reporting window) is not a shared catalyst unless one common driver explains it. A hit whose business belongs to a tracked theme and that moved on positive news consistent with it joins that cluster, even on its own earnings.
  Why: a theme outlives the event that revealed it. On 2026-12-04 the proposer grouped DOCU, PD, S and TTAN as a "beat-and-raise wave" and kept S out of the tracked Cybersecurity cluster.

## How to add an entry

When a ticket or PR is rejected, or the user corrects an agent, add the generalised rule here with a one-line _Why_ and the ticket or PR number. Do not log the individual ticket.
