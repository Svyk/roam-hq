# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-08-24

### Added

- HQ chip painter: synchronous check against a replica uid index (union of the `roam/hq/metadata` uid list and parents of `HQ::` children) with a MutationObserver over added nodes only.
- `HQ: today` command listing replica task names with `BT_attrDue::` text, capped at 20. No network access.
- `HQ: insert marker` command appending a bare `HQ::` child under a TODO/DONE parent; fail-closed on `BT_attr*`, Better Tasks-owned, descendant-managed, v1-only, and unknown blocks, with own-write echo absorption.
- `HQ: version` command logging and toasting the running version.
- Settings panel (`HQ Replica`) with an `enabled` switch and a `chip-label` text setting.
- Fail-closed ownership classifier routing Better Tasks v2 `classifyBlock` results.
- `.hq-root`-scoped stylesheet and a task-plugin coexistence contract (`docs/task-plugin-contract.md`).
- Scaffold, build, lifecycle, and CI inherited from `roam-extension-template`.
