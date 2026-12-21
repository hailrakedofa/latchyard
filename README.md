# Latchyard

**An offline OpenZeppelin timelock planner for DAO operations teams.** Move one executor’s requested time and see which dependent calls move with it. Latchyard distinguishes a *Ready* timer from a predecessor that is actually *Done*, then produces a UTC execution run sheet. No wallet, RPC, server or installation.

[**Open the standalone HTML**](Latchyard.html) · [Example plan](examples/harbor-handover.json) · [Example run sheet](examples/harbor-run-sheet.csv) · [Input format and timing model](docs/model.md)

![Latchyard's Harbor handover rehearsal. A 90-minute hold moves two dependent operations while the archive keeps its original slot. The Open route track moves by one hour.](docs/yard.jpg)

## Try the handoff in 30 seconds

1. Download **[Latchyard.html](Latchyard.html)** (on GitHub, choose **Download raw file**) and double-click the saved file. You can disconnect first. The synthetic **Harbor handover** is already loaded.
2. At **10:15 UTC**, select **Open route**. Its timer became Ready at **09:15**, but **Publish registry** cannot finish until **11:00** in this rehearsal. The route’s baseline slot was **10:00**.
3. Choose **Clear hold**, then **Try +90 min**. The two dependent slots move by **60** and **45 minutes**. The independent mirror stays at **10:30** and the archive absorbs the delay: it still starts at **11:20**.
4. Choose **Export run sheet** for a CSV of every operation in dependency-safe order, **Print** for a paper/PDF handoff, or **Save plan JSON** to send the reproducible scenario and inspection time to another reviewer.

## Use your own plan

Open **Open plan…**, load a local JSON file or edit the example, and select **Open this plan**. Give each operation a local ID, label, queue time, whole-second delay, earliest executor request and optional predecessor. All times are UTC. Set the fixed minimum delay once per plan.

The dark track runs from queue time to projected execution. The solid segment is the timer; the striped stretch is time spent waiting after the timer. Compare the baseline tick with the scenario diamond. Select any row, move the inspection cursor, or enter an exact second to see which gate is holding it. Finding a row affects the board only; exported and printed run sheets always include the complete plan.

**Why this is not a calendar reminder:** Calls may share a UTC second yet require a particular execution order. Latchyard schedules a predecessor first when timestamps tie, preserves independent work, and explicitly reports slack. A delay from **10:00** to **11:00** is not automatically an hour lost at the end of the day.

**Scope:** An inspectable model of the timing and predecessor behavior of [OpenZeppelin TimelockController v5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/governance/TimelockController.sol), not a simulator of the proposed calls. The planner assumes successful scheduling, authorization, execution and ordering; it neither observes actual *Done* status nor verifies transactions, funds, gas, block inclusion or target behavior. No financial recommendation. See [model and limits](docs/model.md).

## Develop and verify

No runtime or build dependencies. With Node 20+:

```sh
npm test
npm run build
```

Open the rebuilt `Latchyard.html` directly. For end-to-end Chromium and accessibility checks see [verification](docs/verification.md). No bundled fonts, external assets, telemetry or persistence. Only files you explicitly save leave the current tab; check their contents before sharing.

**Share a rehearsal:** “One delayed timelock call does not delay every dependent by the same amount. Open Latchyard, hold one operation, and take the UTC run sheet offline.”
