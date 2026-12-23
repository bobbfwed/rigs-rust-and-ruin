# Rigs, Rust, and Ruin — Game Design & Technical Specification

> **Status:** Design Complete — Ready for M0 Scaffold  
> **Player Count:** Up to **8 players** simultaneously on a shared 2D battlefield  
> **Target Platform:** Web (Desktop & Mobile responsive), hosted statically on `github.io`  
> **Implementation Target:** TypeScript + Vite + HTML5 Canvas 2D (deterministic simulation)

---

## 1. High Concept & Core Pillars

A 2D turn-based-planning, **simultaneous real-time resolution** physics artillery and structural-engineering game for up to **8 players**. Players construct and fortify modular mobile castles (rigs) around a vulnerable **Keep Core**, mount directional weapons, and program a 30-second combat round using a full-width **Gantt-style action timeline**. When all players lock in, every move, jump, and weapon salvo resolves concurrently—creating high-chaos physics interactions, multi-angle crossfire, mid-air clashes, structural collapses, and rig-to-rig collisions.

**Core Pillars:**
1. **Real Structural Engineering Matters:** Block geometry, beam lengths, bracing, and material choices directly govern load-bearing strength and survivability—smart engineering genuinely keeps your Keep Core alive longer.
2. **Simultaneous 8-Player Chaos:** Planning is calm and tactical (30–60s); execution is concurrent and unpredictable (20–30s) across up to 8 rival rigs sharing one destructible map.
3. **Physical Castles, No Global HP Bars:** Blocks exist purely as structural armor shielding the Keep Core. Load-bearing damage triggers cascading collapses.
4. **Always-Movable & Never-Stuck:** Relocation is intentionally cheap, point-and-click previewed, and backed by anti-stuck terrain conditioning.
5. **Built-In Comeback Pacing:** Matches are designed to last **2–5+ rounds**. A sliding-scale economy taxes heavy bunkers and boosts stripped or struggling cores.

---

## 2. Round Structure & Action Timeline

### 2.1 Round Phases
1. **Phase 1 — Planning & Fortification (30–60s asymmetric):**
   - Modes: `30s` (Blitz), `45s` (Standard), `60s` (Siege). Ready-up early to compress downtime.
   - Players spend Credits (`Cr`) on blocks, bracing, repairs, weapons, defenses, and queued mobility.
   - Enemy plans remain hidden during this phase.
2. **Phase 2 — Simultaneous Combat Resolution (20–30s):**
   - Once all players lock in (or the timer hits 0), all programmed timelines execute concurrently in a fixed-timestep deterministic physics simulation.
   - Zero manual aiming is required during playback.

### 2.2 Full-Width Gantt Chart Action Queue
The programmable action queue spans most of the viewport width as a horizontal **0s–30s Gantt chart** so players can visually pack their combat round and minimize dead air.

- **Swimlanes (dedicated horizontal tracks):**
  - **Mobility Lane:** Ground Crawl, Thruster Hop/Jump, Hover Skim, Self-Jack / Thruster Clear.
  - **Weapon Mount Lanes:** One lane per active hardpoint (or grouped batteries) showing firing wind-up, burst duration, and reload/cooldown bars.
  - **Defense & Core Lane:** Shields, Flak/Point-Defense activation windows, Keep Core Overcharge, or manual Emergency Eject.
- **Interaction:**
  - Drag-and-drop duration blocks along 1-second snap intervals (zoomable to 0.5s precision).
  - Color-coded conflict warnings (e.g., overlapping thruster uses or firing while barrel is obstructed).
  - **Example Macros:** `Move Right (0s–5s) → Stop & Fire Mortar (5s–7s)` or `Fire Railgun (0s–2s) → Thruster Jump (10s–13s)`.
- **Responsive Mobile Adaptation:** Collapsible bottom sheet on portrait screens with tap-to-add action blocks and coarse snap handles.
- **Interrupt & Fallback Rules:**
  - Destroying a hardpoint or knocking a rig out of bounds cancels its remaining queued actions.
  - If terrain shifts underneath a queued Move/Jump path, the rig executes a best-effort fallback along the original vector or halts if blocked, refunding partial Credit cost.

---

## 3. Unified Economy & Sliding-Scale Balancing

A single universal currency—**Credits (`Cr`)**—funds everything: structural blocks, weapon mounts, ammunition, active defenses, and relocation. There is no spatial resource harvesting.

### 3.1 Round Income Tick Order
1. **Measure Active Rig Mass:** Count all intact structural blocks and mounted hardware currently attached to the Keep Core.
2. **Compute Inverse Base Scavenge:** Players receive a flat baseline (`~180 Cr` nominal, playtest-tunable) scaled **inversely** by remaining rig mass.
   - Larger, heavily armored castles incur a progressive **maintenance weight penalty** deducted from their tick.
   - Stripped or damaged rigs receive higher scavenge income.
3. **Apply Underdog Surge:** An exposed Keep Core (zero or minimal shielding blocks) qualifies for the **maximum Underdog Surge** (e.g., `+35% Cr` bonus on top of ceiling Base Scavenge) to fund an immediate rebuild if it survives the round.
4. **Storage Soft Cap:** `600 Cr` max carryover to discourage passive hoarding.

### 3.2 Win Conditions & Keep Core Rules
- **No Global Castle HP:** Destroying enemy **Keep Cores** (direct damage or out-of-bounds fall) wins the match. Last Core standing wins.
- **Independent Physics Body:** The Keep Core sits inside a breakable socket. If structural failure or a manual **Emergency Eject** detaches it, the Core becomes a free-rolling, high-restitution rigid body with limited-fuel directional thrusters for escape and optional re-anchoring.
- **High Vulnerability When Exposed:** Once unshielded or ejected, the Keep Core has **drastically reduced durability**—direct weapon hits or falling debris will usually destroy it. Surviving an exposed round is unlikely but rewarded with maximum rebuild Credits.
- **Core High-Risk Abilities:** Players may channel excess energy directly through the Keep Core for active gambles (e.g., overcharge beam or emergency thrust boost), keeping the Core dangerous even after outer walls fall.
- **Match Pacing & Draw-Breaks (Round 12 Limit):**
  - Sudden death escalates after Round 10 (stronger wind gusts, environmental hazards, disabled repair drones at Round 12+).
  - Tie-break order: Keep Core HP % → Remaining Rig Mass % → Cumulative Damage Dealt → Interceptions/Tactical Score → Final Salvo.

---

## 4. Castles, Materials & Structural Physics

- **Modular Geometry & Engineering Shapes:** Vary block lengths and shapes (square blocks, long load-bearing beams, corner braces/trusses) so players engineer both weight distribution and armor depth. Good bracing prevents upper weapons from shearing off under recoil or blast shockwaves.
- **Material Tiers:**
  - **Timber:** Lightest, cheapest, low structural durability.
  - **Stone:** Heavy, affordable, high compression strength, brittle against high-explosives.
  - **Steel:** High durability and tensile strength, heavier maintenance/relocation cost.
  - **Reactive Armor:** Absorbs explosive impulse and dampens blast transfer to adjacent joints.
- **Structural Weakening & Chain Collapse:**
  - Blocks visibly degrade through states: `Intact → Cracked → Critical → Collapsed`.
  - Destroying load-bearing supports destabilizes upper beams and blocks, triggering gravity-driven collapses where falling debris damages lower layers and the Core.
- **Rig-to-Rig Collision Damage:**
  - Simultaneous slides and jumps resolve via rigid-body momentum transfer. Damage scales with relative velocity and combined mass—shearing armor, weakening internal joints, and knocking rival rigs off ledges.
- **Active Defenses:**
  - **Point-Defense / Flak Turret:** Intercepts incoming light projectiles and bomblets within a time window.
  - **Aegis Dome:** Directional shield that mitigates ballistic damage and dampens ramming impulse.
  - **Repair Drone Bay:** Restores adjacent damaged blocks during upkeep.

---

## 5. Weapons, Mounts & Aiming UI

### 5.1 Directional Hardpoints
- Weapons attach to explicit hardpoints (`Left`, `Right`, `Dorsal/Top`, `Under-chassis/Bottom`).
- Supports **asymmetric builds** (e.g., stacking armor/guns on one flank while leaving the rear exposed) or balanced 360° coverage for 8-player crossfire.
- Destroying a weapon's supporting block disables or detaches the weapon.
- Firing applies physical **recoil impulse** to the rig chassis.

### 5.2 Mount Aiming Categories
| Mount Type | Aiming Behavior | Trade-off |
|---|---|---|
| **Fixed-Angle Mount** | Locked elevation relative to hull; aim via power or moving the rig. | Low `Cr` cost, reinforced profile, high recoil tolerance. |
| **Turn-Rotatable Mount** | Swivels within a defined arc each round via directional radial drag UI. | Higher `Cr` cost, slightly more exposed profile. |

### 5.3 Weapon Roster
- **Kinetic & Direct Fire:** Standard Cannon, Piercing Railgun (low wind drift, punches toward the Core).
- **High-Explosive & Siege:** Heavy Mortar, Drill Charge (high crater/structural damage to collapse foundations).
- **Wide-Angle Scattershots:** Broad multi-pellet cone, low per-pellet damage. Designed for stripping thin plating, catching moving rigs, and hitting ejecting Keep Cores.
- **High-Range Artillery:** Extreme ballistic reach with wide dispersion (low precision, massive impact damage).
- **Cluster & Area Denial:** Airburst Shells, Cluster Bombs (exhaust Point-Defense turrets).
- **Utility & Tactical:** Smoke Screens, EMP Strikes (disable shields/flak), Repulsors (physics knockback).

---

## 6. Relocation & Anti-Stuck Terrain Carving

### 6.1 Point-and-Click Path Preview
- Clicking/tapping a valid terrain destination renders a live path preview tailored to the rig's mobility class (`Ground Crawl` contour line, `Thruster Hop` parabolic arc, or `Hover Skim` spline), displaying exact `Cr` cost and landing-footprint clearance.
- **Ghost vs. Actual Feedback:** During simultaneous playback, a faint ghost marker marks the queued destination while the actual path shifts from cyan → amber/red when wind, craters, or incoming hits deflect the rig off course.

### 6.2 Smooth Pixel-Mask Terrain Carving
- **Data Structure:** 1-bit solid collision mask (`Uint8Array`) + 8-bit material/scorch layer rendered to an `OffscreenCanvas` / `ImageData` buffer (1:1 or 2:1 world-to-pixel scale) for organic curved craters without blockiness.
- **Carving Formula:** Deterministic radial noise around blast center `(cx, cy)`:
  `R_eff(theta) = R_base * (1 + a*sin(k1*theta + p1) + 0.5*a*sin(k2*theta + p2))`
  Clear solid bits where `d <= R_eff`; apply scorched rim blend where `R_eff < d <= R_eff + W_scorch`.
- **Dirty-Rect Updates & Normals:** Redraw only the clamped blast bounding box. Compute smoothed surface normals via a 3–5 px gradient kernel so units climb slopes cleanly instead of snagging on pixel staircases.

### 6.3 Guaranteed Pit-Escape / Anti-Stuck Failsafes
- **Post-Blast Conditioning:** Automatically chamfer 1–2 px slivers and widen vertical chimneys narrower than `chassisWidth + margin` so needle pits cannot softlock a rig.
- **Low-Cost Escape Actions:**
  - `Self-Jack` (`~10–15 Cr`): Raises chassis 18–24 px and packs a rubble ramp beneath treads.
  - `Thruster Clear` (`~15–20 Cr`): Micro-burst upward/directional impulse plus small funnel carve (`R_burn`).
- **Emergency Winch Failsafe:** If horizontally blocked on both sides with zero valid climb path, automatically surface a free/low-cost Emergency Winch/Self-Jack action.

---

## 7. Build Milestones for Claude Code

*Note: Reuse existing lobby/networking `ClientSession` modules from prior projects where applicable.*

- **M0 — Vite + `gh-pages` Scaffold:** TypeScript + Vite repo, strict `tsconfig`, ESLint/Prettier, GitHub Pages base path, deploy workflow.
- **M1 — Deterministic Core & Fuzzer:** Headless engine package, typed state/action/event schemas, seeded `mulberry32` PRNG, Vitest fuzzer harness (1,000+ turns, identical hashes, zero NaNs).
- **M2 — Simultaneous Resolution & Physics:** Fixed-timestep simulation supporting up to 8 concurrent rigs, Gantt action queue execution, pixel-mask terrain carving, structural load-bearing collapse, Keep Core ejection, and rig collision impulse.
- **M3 — Responsive Canvas 2D & Controls:** DPR-scaled Canvas renderer, full-width Gantt chart UI, radial weapon aiming, point-and-click relocation preview, touch/pointer drag handling with anti-stuck `pointercancel`/blur recovery.
- **M4 — `ClientSession` Lobby Integration:** Plug into existing room create/join (up to 8 players), ready checks, simultaneous turn-commit sync, reconnect/resync, and state-hash desync detection.
- **M5 — Bots & Headless Soak Testing:** Baseline/heuristic AI bots and CLI batch match runner (500+ matches, 8-player FFA telemetry for tuning economy & weapon costs).
- **M6 — Polish & Release:** VFX/audio feedback, HUD clarity, mobile safe-area tuning, Lighthouse smoke test, and live `github.io` deployment.