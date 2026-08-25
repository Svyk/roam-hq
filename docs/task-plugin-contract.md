# Task plugin coexistence contract

How HQ Replica shares a graph with the other task-related extensions. This is
a factual boundary statement, not a feature list.

## What HQ Replica writes

v1 writes almost nothing: the `HQ: insert marker` command appends one bare
`HQ::` child block under a TODO/DONE parent, and only after ownership checks
pass. That is the entire write surface.

HQ Replica never writes:

- `{{[[TODO]]}}` / `{{[[DONE]]}}` macros (completion stays native)
- `BT_attr*` blocks
- `#[[task-status/…]]` tokens
- `:harc/*` / `:entity/attrs` / `:attr/proxy` structures

## Ownership table

| Plugin | Owns | HQ Replica behavior |
|---|---|---|
| Better Tasks | Task metadata, recurrence, `BT_attr*`, completion pipeline, `task-owned` children | Never writes recognized BT tasks' strings; treats `task-owned`, descendant-managed, and unclassifiable blocks as read-only |
| Task Status Tags | The `#[[task-status/<Name>]]` prefix slot after the TODO/DONE macro | Never creates, moves, or deletes status tags; a status-tag-only block counts as owned |
| roam-auto-attribute | `BT_attr*` attribute writes | Never writes or edits any `BT_attr*` block; insert-marker refuses them outright |
| roam-grid | `roam-grid/table::` metadata prefixes and enhanced tables | No interaction; grid blocks are not TODO/DONE parents, so insert-marker fails closed on them |

## Rules

- Native TODO/DONE remains the only completion state. HQ Replica never toggles it.
- Better Tasks owns task metadata. When Better Tasks is present but its
  classification is v1-only, throws, or returns `unknown`, HQ Replica refuses
  to write.
- Replica identity is the `HQ::` child marker plus the optional
  `roam/hq/metadata` uid index (schema-version gated). Either source alone is
  sufficient to paint a chip; neither authorizes a write.
- The chip is a paint-only DOM decoration (`.hq-root`) and carries no state.
