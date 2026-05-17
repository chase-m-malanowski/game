# Orbital Skirmish — Combat & Weapons System Outline

## Core Philosophy
Combat is a pure physics simulation. There are no abstract dice rolls — all hit probability emerges from real orbital geometry. The sensor system feeds directly into combat: you cannot fire kinetic weapons without an orbit solution, and the quality of that solution determines effectiveness. Every projectile is a real object in the orbital sim with its own state vector.

---

## Track Confidence (TC) System

### Overview
TC is an internal float (0.0–1.0) that exists only post orbit-determination. It is never shown to the player as a number — all player-facing information is expressed in **km residuals**.

### TC → Residual Mapping
Interpolate between these anchor points:

| TC | Residual |
|----|----------|
| 0.50 | 100 km |
| 0.55 | 50 km |
| 0.60 | 25 km |
| 0.70 | 10 km |
| 0.80 | 5 km |
| 0.85 | 1 km |
| 0.95 | 0.01 km |

The curve is highly nonlinear — the last 0.1 of TC buys enormous solution quality improvement. Getting from 0.85 to 0.95 requires serious sustained scanning effort.

### Pre-OD: Data Points
Before OD is achieved, individual scans accumulate as raw positional data points. TC does not exist yet.

- **0 data points** — target invisible
- **1 data point** — single blip, large uncertainty ellipsoid, no orbit line in 3D view. Label: `CONTACT [?]`
- **2 data points** — rough velocity vector derivable, ellipsoid narrows slightly. Label: `CONTACT [TRACKING]`
- **3 consecutive successful scans** — OD achieved, TC initialized, orbit line appears in 3D view

Data points expire if older than 3–4 turns. A burn by the target between scans invalidates prior data points if the positional inconsistency exceeds the current ellipsoid — the OD algorithm rejects inconsistent observations.

### TC Initialization at OD
TC value at OD depends on founding scan quality:

| Scan Quality | Initial TC |
|-------------|------------|
| 3x wide cone scans | ~0.55 |
| 3x medium cone scans | ~0.65 |
| 3x narrow cone scans | ~0.78 |
| Triangulated (multiple pawns) | ~0.85–0.90 |

### Natural Decay
Each turn, TC degrades due to unmodeled perturbations (J2, solar radiation pressure, third-body effects):

```
TC_next = TC_current × (1 - base_decay_rate)
base_decay_rate ≈ 0.04 per turn (~10% per day at 6hr turns)
```

Decay accelerates slightly each turn without a refresh (compounding along-track error). A fresh solution at TC 0.85 drops below OD threshold (~TC 0.50) in roughly 9 turns without refreshing.

A new successful scan on an already-OD'd target partially restores TC — does not jump back to 1.0, but meaningfully slows decay and nudges confidence up.

### Burn-Induced Degradation
Burns degrade TC proportionally to Δv magnitude. Two regimes:

**Below track-break threshold — degradation:**
```
TC_after = TC_before - burn_penalty(Δv)
burn_penalty(Δv) = k × (Δv / 100)   where k ≈ 0.35
```

| Burn Size | TC Penalty |
|-----------|------------|
| 20 m/s (phase tweak) | ~0.07 |
| 60 m/s (altitude hop) | ~0.21 |
| 150 m/s (evasive burn) | ~0.525 |
| 175 m/s (emergency burn) | ~0.61 |

**Above track-break threshold — track lost:**
Burn large enough that the true orbit has diverged beyond the current solution's uncertainty volume. TC drops to 0.0, all data points cleared, target disappears from scope.

Track-break threshold: approximately **200–250 m/s**. Any plane change or full evasive burn breaks track. Small station-keeping does not.

### Decay Rate Display
Terminal readout shows predicted decay rate in plain language:
```
RESIDUAL: ±4.8 km
DECAY RATE: ~0.6 km/turn
LAST REFRESH: 3 TURNS AGO
```

This tells the player how quickly their firing window is closing without requiring manual calculation.

---

## Scan System Integration

### Cone Width Slider
Single continuous slider replacing wide/narrow scan binary. Range: 1° to 90° half-angle.

TC gain per scan:
```
TC_gain = k / cone_width_degrees
```

A 5° cone scan contributes ~18x more TC than a 90° scan. Player feels the tradeoff directly — wide cone has high detection probability, narrow cone builds TC fast if it hits.

### Proximity Track Bonus (Bishop Only)
Every turn the bishop spends within 20 km of a targeted enemy piece, residual improves passively as if a high-quality scan was performed. Represents physical confirmation of target position via close proximity sensors.

Dashboard displays:
```
PROXIMITY TRACK: ACTIVE
RESIDUAL IMPROVEMENT: ~0.4 km/turn
```

---

## Weapon Firing Gates

### Residual Requirements to Fire

| Weapon | Piece | Residual Required |
|--------|-------|------------------|
| Railgun | Rook | ≤ 0.5 km |
| Autocannon | Bishop | ≤ 1 km |
| Shotgun Burst | Knight | ≤ 50 km |
| Missile | Queen | ≤ 75 km |
| Ram | Any | N/A (Δv budget check only) |

### Weapon Availability Display
Terminal readout per targeted enemy piece:
```
TARGET: ENEMY BISHOP-2
TRACK STATUS: ORBIT DETERMINED
RESIDUAL: ±0.8 km
DECAY RATE: ~0.1 km/turn

RAILGUN    [MARGINAL]    REQ: ≤0.5 km   ← not yet available
MISSILE    [AVAILABLE]   REQ: ≤75 km
```

`AVAILABLE` / `MARGINAL` / `UNAVAILABLE` flags are plain-language residual threshold translations.

---

## Weapons

### Railgun (Rook)
**Type:** Single kinetic slug
**Range:** 3,000 km
**Residual to fire:** ≤ 0.5 km
**Behavior:**
- Slug launched with rook's orbital velocity + muzzle velocity vector (~5 km/s)
- Follows independent Keplerian arc from launch
- Resolves within same turn (sub-turn flight time at these ranges)
- Player must lead the target — firing at predicted position based on orbit solution
- Hit probability approaches ~95% at TC 0.95, degrades sharply as residual grows above 0.5 km
- Firing reveals rook's position for 3 turns (large energy signature)
- Overcharge option: skip one turn charging, next shot fires at reduced residual requirement

**Notes:** Pinpoint, zero spread. Completely wasted on a degraded orbit solution. Rewards sustained high-quality scan maintenance. The hardest weapon to use effectively.

---

### Autocannon (Bishop)
**Type:** Kinetic burst
**Range:** 150 km
**Residual to fire:** ≤ 1 km
**Behavior:**
- Fires a burst of rounds over a small dispersion cone
- Each round follows its own Keplerian arc (all modeled in sim)
- Designed for close-range engagement — RPO proximity naturally tightens residual to firing threshold
- Hit probability ~75–90% at ≤ 1 km residual
- Firing reveals bishop's position for 1 turn
- Proximity track bonus means bishop closing to RPO range passively builds the residual needed to fire

**Notes:** The RPO → autocannon sequence is the bishop's primary engagement loop. Residual requirement is achievable through physical proximity alone without exceptional scanning.

---

### Shotgun Burst (Knight)
**Type:** 12-slug kinetic spread
**Range:** 500 km
**Residual to fire:** ≤ 50 km
**Behavior:**
- Fires 12 slugs simultaneously with randomized velocity perturbations (±0.15 km/s perpendicular to fire vector, normally distributed)
- Each slug follows its own independent Keplerian arc — all 12 modeled in sim
- Only one slug needs to intersect target position for a kill
- Hit probability scales with residual — tighter solution means slugs converge on better-known position

**Hit Probability Curve:**

| Residual | P(at least 1 hit) |
|----------|------------------|
| 50 km | ~10% |
| 25 km | ~25% |
| 10 km | ~45% |
| 5 km | ~65% |
| 1 km | ~80% |
| 0.5 km | ~88% |

- Firing reveals knight's position for 2 turns
- At very low residual the railgun is a better choice — shotgun sweet spot is 5–25 km residual range

**Notes:** Medium-range ambush weapon. Most effective when TC is solid but not exceptional. Occupies the uncertainty band between missile and railgun thresholds. No other weapon covers this range.

**Implementation flag:** Each slug requires randomized initial velocity perturbation at launch. Dispersion cone is fixed — what changes is how the uncertainty sphere intersects the slug pattern geometrically.

---

### Missile (Queen)
**Type:** Guided homing weapon
**Range:** Theater-wide (no maximum range)
**Residual to fire:** ≤ 75 km
**Δv budget:** 150 m/s total
**Behavior:**
- Launched with queen's orbital velocity inherited
- 150 m/s split between insertion burn (reaching target's orbital regime) and homing corrections
- If target is multiple altitude bands away, insertion burn consumes most of budget leaving little for homing
- If queen is in favorable position near target's orbital band, full 150 m/s available for homing corrections
- Homes toward orbit-predicted position, correcting each turn
- Maximum flight time: 4 turns before fuel exhaustion and self-destruct
- Can be intercepted by Knight

**Missile defeat conditions:**

| Situation | Outcome |
|-----------|---------|
| Target does nothing | High probability intercept |
| Target does small burn (~30 m/s) | Missile corrects, slightly degraded |
| Target does evasive burn (~175 m/s) | Missile likely exhausts Δv, misses |
| Knight intercepts | Missile destroyed |
| 4 turns elapsed | Fuel exhaustion, self-destructs |

**Queen missile limit:** 2–3 missiles total per game. Each is a serious strategic commitment.

**Implementation flag:** Requires a missile intercept geometry algorithm — at launch, compute whether 150 m/s budget can close the intercept given current relative state vectors. If sufficient Δv for insertion + homing, show homing trajectory. If only sufficient for insertion, show ballistic trajectory with miss prediction. If insufficient for either, warn player before firing.

---

### Ram (Any Piece)
**Type:** Kinetic impact — piece is the weapon
**Range:** 0 km (requires physical intercept)
**Residual to fire:** N/A
**Behavior:**
- Any piece may execute a ramming burn if it has sufficient Δv for the intercept geometry
- Piece and target are both destroyed on successful intercept
- Uses RPO dashboard for planning — Lambert solver computes required burn
- Requires orbit determination on target (need to know where to ram)
- Dashboard shows required Δv, confirms mutual destruction before execution

**Natural Δv constraints per piece:**

| Piece | Practical Ram Viability |
|-------|------------------------|
| Pawn | Almost never — barely enough Δv |
| Knight | Possible but leaves piece nearly dry |
| Bishop | Natural rammer — has budget and RPO capability |
| Rook | Possible but rarely optimal — 4,000 kg is devastating |
| Queen | Possible but losing queen this way is almost always wrong |
| Mothership | Essentially impossible — 200 m/s total budget |

---

## RPO Dashboard & Encounter Visualization

### Layout
```
┌─────────────────────────┬──────────────────────────────┐
│                         │                              │
│   3D ENCOUNTER VIZ      │     RPO DASHBOARD            │
│   (bottom left)         │     (bottom right)           │
│                         │                              │
└─────────────────────────┴──────────────────────────────┘
```

Activates when a friendly piece targets an enemy piece. Both panels work in tandem — plans made in the dashboard are immediately reflected in the visualization.

---

### Left Panel — 3D Encounter Visualization

**Camera:** Free camera anchored to relative frame between the two pieces. RIC frame axes rendered as faint colored guide lines (R=red, I=green, C=blue) centered on target.

**Enemy piece rendering:**
- Wireframe satellite model blurred proportionally to residual
- At 100 km residual: barely a smear of geometry
- At 1 km residual: clear recognizable form
- At 0.01 km: crisp and detailed
- Uncertainty sphere surrounds piece — translucent shell of radius = current residual in km, scaled to view. Contracts as residual drops.
- Tightening the orbit solution literally brings the enemy into visual focus — satisfying feedback loop

**Weapon fire effects:**

*Railgun:*
- Brief intense flash at rook's position
- Dim tracer line streaking toward target
- Hit: enemy detonates in sharp geometric fragmentation — wireframe exploding outward
- Miss: tracer passes through uncertainty sphere and disappears. Near-miss distance visualized.

*Autocannon:*
- Rapid staccato burst of tracer lines fanning slightly
- Hit impacts shown on enemy geometry
- Satisfying visual rattle of hits at tight residual

*Shotgun burst:*
- 12 tracer lines fan out simultaneously from knight
- Each follows slightly different arc through encounter frame
- Ones passing through uncertainty sphere flash on contact
- At high residual: sphere is large, many tracers pass through it
- At low residual: tight sphere, only 1–2 tracers connect — player immediately sees why probability is what it is

*Missile:*
- Launches with brief engine plume
- Follows homing trajectory as moving object across multiple turns
- Corrections visible as small burn flashes during flight
- Intercept: slow-motion collision effect
- Fuel exhaustion: missile goes dark and drifts off

*Ram:*
- Piece accelerates visibly on collision course
- Closing velocity shown in terminal readout
- Impact: both pieces fragment simultaneously

---

### Right Panel — RPO Dashboard

Three tabs:

#### INTERCEPT Tab
Plans burns to close on the target. Displays a 2D RIC frame plot (relative position in In-track vs Radial plane). Friendly piece trajectory plotted as a line. Adding or modifying burns updates trajectory in real time.

**Step 1 — Plane match:**
- Shows remaining inclination difference in degrees
- Computes required Δv and optimal timing for plane change
- One-click "COMPUTE OPTIMAL PLANE CHANGE" generates burn parameters and adds to maneuver timeline

**Step 2 — Phase for intercept:**
- Lambert solver computes transfer burn for intercept trajectory
- Shows: time of flight, required Δv (Burn 1 + Burn 2), total Δv cost, predicted residual at intercept time
- Slider for time of flight — trades Δv cost against intercept timing
- RIC plot updates live showing approach corridor

**Step 3 — Loiter insertion (optional):**
- Plans a slightly different orbit for slow drift toward target from behind (V-bar approach)
- Shows drift rate in km/turn and estimated turns to close to weapon range

#### WEAPONS Tab
Activates once within weapon range. Shows all weapons with availability status, residual requirement, and hit probability percentage.

For missiles specifically: Δv budget breakdown showing insertion vs homing reserve split based on current geometry. Player can see immediately whether the queen is in a favorable firing position.

Firing any weapon requires confirmation — `ARE YOU SURE? THIS ACTION WILL REVEAL YOUR POSITION` — since all weapon fire reveals shooter location.

#### LOITER Tab
Bishop-specific. Plans sustained close proximity orbit for autocannon engagement.

- Current relative drift rate
- Turns until within autocannon range at current drift
- Fuel cost to adjust drift rate
- RIC frame plot shows classic box or V-bar relative orbit around target
- Option to circularize into co-orbital loiter once close enough
- Proximity track bonus displayed: `PROXIMITY TRACK: ACTIVE — RESIDUAL IMPROVING ~0.4 km/turn`

---

## Required Algorithms (Flag for Implementation)

1. **Lambert Solver** — computes intercept trajectories from arbitrary initial conditions. Universal variable formulation recommended. Core of the INTERCEPT tab. Most complex math in the system.

2. **Clohessy-Wiltshire Equations** — close-range relative motion in RIC frame. Valid within ~50 km. Drives the RIC frame proximity plot in all dashboard tabs.

3. **Missile Intercept Geometry Algorithm** — at launch, compute whether 150 m/s budget can close the intercept given current relative state vectors. Determines insertion vs homing Δv split. Shows homing trajectory if viable, ballistic trajectory with miss prediction if not.

4. **Shotgun Slug Dispersion** — 12 slugs with randomized ±0.15 km/s velocity perturbations perpendicular to fire vector, normally distributed. Each inserted into orbital sim as independent Keplerian object at fire time.

5. **Proximity Track Algorithm** — each turn bishop is within 20 km of targeted enemy, apply passive residual improvement equivalent to a high-quality narrow scan.

6. **TC → Residual Interpolation** — non-linear interpolation between anchor point table. Internal TC never exposed to player.

---

## Firing Reveals Shooter

All weapon fire creates an automatic scan fix on the shooter from the enemy's perspective:

| Weapon | Reveals shooter for |
|--------|-------------------|
| Railgun | 3 turns |
| Autocannon | 1 turn |
| Shotgun burst | 2 turns |
| Missile | 2 turns |
| Ram | N/A (piece destroyed) |

This creates a fundamental attacker's dilemma — firing is an intelligence gift to the enemy. A rook that fires its railgun is now a target for 3 turns. A bishop that fires its autocannon has revealed its position but only briefly, consistent with its mobile hunter identity.

---

## Key Design Principles

1. **No abstract dice rolls** — all probability emerges from geometric intersection of slug trajectories with uncertainty sphere
2. **Orbit determination is the firing prerequisite** — cannot fire kinetic weapons without it
3. **Residuals are the only player-facing uncertainty metric** — TC is internal
4. **Every projectile is a sim object** — railgun slug, each of 12 shotgun pellets, missiles all have state vectors and follow Keplerian arcs
5. **Firing costs information** — revealing your shooter position is the universal price of aggression
6. **Bishop RPO is a system, not just a maneuver** — proximity track bonus, loiter tab, and autocannon threshold are all designed together to reward sustained close-range engagement
7. **Queen missile position matters** — favorable geometry = more homing Δv. Encourages queen repositioning as a strategic action before firing
