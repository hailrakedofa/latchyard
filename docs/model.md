# A small, explicit timing model

Latchyard is for rehearsing a group of scheduled operations in **one** OpenZeppelin-style timelock with a **fixed** minimum. A planned execution time is an executor’s *no-earlier-than* request, not a promise about a future block.

## Source and terminology

The reference is [OpenZeppelin Contracts v5.4.0, TimelockController.sol](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/governance/TimelockController.sol). `_schedule` requires a delay at least as long as the minimum; `getOperationState` uses the ready timestamp; `_beforeCall` separately requires that a nonzero predecessor is Done. The planner implements their timing consequences in new, independent JavaScript. It does not embed contract code. The [official governance API reference](https://docs.openzeppelin.com/contracts/5.x/api/governance#TimelockController) provides the full contract interface.

- Every local row represents one hypothetical successful schedule and later successful execution.
- Local IDs are case-sensitive aliases, **not** hashes. A null or omitted predecessor means no predecessor; otherwise it must identify another row.
- For a batch planned as one atomic operation, use one row. Call contents and inner actions are not modeled. A queue may have fan-out (several successors) but one row may have at most one predecessor.
- A schedule’s fixed timer is independent of its predecessor’s queue or execution. A predecessor constrains execution, not scheduling.
- Dependencies must be acyclic. Missing predecessors, duplicates, illegal times and delays below the minimum reject the import without replacing the current plan.

## Calculation

For each operation in predecessor-first order:

```text
timerReady   = queuedAt + delaySeconds
heldRequest  = requestedAt + (this is the focused operation ? holdMinutes × 60 : 0)
baselineSlot = max(timerReady, requestedAt, predecessor.baselineSlot if present)
scenarioSlot = max(timerReady, heldRequest, predecessor.scenarioSlot if present)
shift        = scenarioSlot - baselineSlot
```

At a selected second, the modeled clock is **Unset** before queueing, **Waiting** before timerReady, **Ready** until projected execution, then **Done (projected)**. Within the Ready state, the execution gate is **Predecessor pending** until the predecessor finishes; it is **Executor pending** otherwise. At the exact scenario slot, the inspector shows the post-execution state for that second. The run sheet breaks same-second ties in predecessor-first order, not an invented one-second gap. Independent ties are deterministic but do not imply a required order.

“Dependents later” and “Dependents on time” count strict descendants of the focused operation, not unrelated rows. With zero hold, unchanged descendants have zero propagated delay. The last slot is the maximum projected time over all rows; it need not change just because some calls move within the day.

## JSON v1

See [harbor-handover.json](../examples/harbor-handover.json) for a complete importable plan.

| Field | Meaning |
|---|---|
| `schema` | Exactly `latchyard/plan-v1`. |
| `title` | A plain-text name, 1–96 characters. |
| `minDelaySeconds` | Whole seconds, 0–315,360,000. Same minimum for all schedules in this plan. |
| `operations` | 1–200 rows; see below. |
| `scenario` | Optional. If present: valid operation `focus`, integer `holdMinutes` (0–10,080) and optional UTC `inspectAt`. |

A row contains `id`, `label`, `queuedAt`, `delaySeconds`, `requestedAt` and optional `predecessor`. IDs are 1–48 characters: an ASCII letter or digit, followed by letters, digits, period, dash or underscore. Labels follow the same length rule as the title. Dates require the exact `YYYY-MM-DDTHH:mm:ssZ` form and a real instant between 1971 and 9999 inclusive. Leap seconds are not supported. Delays use the same range as the minimum. Derived times must also fit the supported calendar. Seconds and bounded arithmetic use exact safe integers. Input size is capped at 512 KiB UTF-8; unknown fields and control or bidi-override characters in labels are rejected.

If an imported inspection time is outside the displayed interval, the cursor stops at the nearest edge. Opening the editor starts from the current valid plan. Saving the plan stores local inputs, scenario and cursor but not search, selection, transaction data or external state. Reopen it on another machine to repeat the rehearsal.

## Export and boundaries

CSV contains one row per operation in projected execution order, with both slots, independent constraints, shift in seconds, all binding gates in a tie, and the clock and gate at the inspection cursor. Text that begins with a spreadsheet formula prefix is escaped for CSV only; original text is preserved in JSON. Print uses the whole run sheet even for a filtered or paginated board. No network or wallet access; the input tab does not persist data across reloads.

Configured holds do **not** modify a contract or guarantee order. No roles, call contents, chain state or hashes are validated. Changes to minimum delay, failed or cancelled calls, execution gas and block timestamps, reorgs, multisigs, protocol-specific grace periods and re-scheduling are outside this model. Split a changing-policy scenario into separate verified plans rather than treating a rehearsal as a receipt.
