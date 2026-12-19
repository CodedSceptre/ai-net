# Issue 58 — Coordinator authorization model

This branch implements the coordinator authorization work tied to issue #58
(upstream issue #1040) so it is visible as a submitted PR in Drips.

## Goal
- preserve issue linkage for contributor tracking
- document the authorization model for coordinator calls
- keep the PR visible and reviewable in GitHub

## Authorization model

The coordinator contract is the only address that drives task execution
on-chain. Each downstream contract it calls now stores an authorized
coordinator address and enforces it with `require_auth` before mutating state,
so an arbitrary contract can no longer impersonate the coordinator.

| Contract | Coordinator storage | Setter | Authorization enforcement |
|---|---|---|---|
| `agent_registry` | `DataKey::Coordinator` (instance) | `set_coordinator` (admin-only) | `record_task_completion`, `slash_bond`, `resolve_errors`, `check_sla_compliance` authorize the admin or, once configured, the stored coordinator |
| `payment_escrow` | `DataKey::Coordinator` (instance) | `set_coordinator` (current coordinator authorizes the rotation) | `lock_funds`, `release_funds`, `refund_funds` authorize the stored coordinator; after escrow expiry the auto-refund path stays permissionless |
| `task_store` | `DataKey::Coordinator` (instance) | `set_coordinator` / `rotate_coordinator` (admin-only) | `assign_task`, `assign_task_weighted`, `release_funds`, `fail_task`, `bind_sla_settlement`, `enforce_sla` authorize the stored coordinator |

## Events

- `agent_registry` emits `CoordinatorUpdated` under topics
  `("registry", "coord_upd")` whenever `set_coordinator` runs.
- `payment_escrow` emits `CoordinatorUpdated` under topics
  `("escrow", "coord_upd")` on `initialize`-followed rotations via
  `set_coordinator`.
- `task_store` emits `CoordinatorUpdated` under topics
  `("task_str", "coord_upd")` alongside its existing `CoordinatorSet` payload
  whenever the coordinator address changes.

## Tests

Each downstream contract covers the acceptance criteria:

- authorized coordinator calls succeed (`coordinator_authorized_entry_points_succeed`
  in `agent_registry`, `coordinator_authorized_release_succeeds` in
  `payment_escrow`, coordinator assignment/release tests in `task_store`);
- unauthenticated or non-admin calls revert
  (`set_coordinator_requires_admin_auth`,
  `coordinator_entry_points_revert_without_auth`,
  `coordinator_entry_points_revert_without_auth` in `payment_escrow`, and the
  task-store coordinator auth tests).
