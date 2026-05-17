# Orbital Skirmish - Build Outline

## Game Concept
A turn-based, browser-based 2-player strategy game combining chess-like piece roles with realistic orbital mechanics. Players command a fleet of satellites in a GEO-regime orbital environment. The goal is to destroy the enemy mothership using fog of war, sensor networks, and orbital maneuvers. Think chess meets Battleship in space, with real physics.

---

## Tech Stack
- **Frontend:** Vanilla JS + HTML5 Canvas / WebGL (Three.js for 3D orbital view)
- **Backend:** Node.js + Express
- **Realtime Multiplayer:** Socket.io (turn-based, async friendly)
- **Physics:** Custom Keplerian propagator (no external physics library needed)
- **Styling:** Pure CSS, monochrome terminal aesthetic (black background, white/green text, scanline feel)
- **Deployment:** Single repo, deployable to Railway / Render / Fly.io

---

## Aesthetic
- Terminal / command line visual language throughout
- Black background, white and medium-green (`#00FF41` or similar) palette only
- All UI elements look like they belong in a 1980s military ops terminal
- Monospace font everywhere (e.g. `Courier New`, `Space Mono`)
- CRT scanline CSS overlay (subtle, optional toggle)
- No textures, no gradients, no color except green-on-black
- Sound: optional retro beeps/boops for actions

---

## Dual Display System

### 1. Tactical Display (Primary - 2D)
- Polar plot: radius = altitude (continuous, not discrete bands), angle = derived orbital plane angle
- Tactical display is authoritative for altitude, phase timing, uncertainty, and command readability, but it is still a projection
- Your pieces: solid green blips with designators
- Known enemy pieces: hollow blips, labeled with confidence ellipses showing projected uncertainty
- Destroyed pieces: brief static/flicker animation then gone
- Jammed zones: hash-pattern overlay sectors
- Pawn scans render as projected spherical sectors with azimuth slice, elevation slice, and range gate echoed in the terminal readout
- All UI chrome looks like terminal readouts: coordinates in km, angles in degrees, delta-v in m/s

### 2. Orbital Mechanics Display (Primary Geometry View - 3D)
- Three.js wireframe rendering, all white lines on black
- Earth at center (simple wireframe sphere)
- Your pieces: solid white orbital paths (ellipses drawn from state vectors)
- Known enemy pieces: dashed white orbital paths
- Unknown enemy pieces: not rendered at all
- True anomaly position: small moving dot along each orbit path
- Inclination, node crossings, and out-of-plane offsets must be readable at a glance; the 3D view is required gameplay UI, not cosmetic polish
- Pawn scans render as true spherical sectors originating at the scanning pawn: azimuth width, elevation width, and min/max range visualized directly in 3D
- Pieces selectable: clicking shows state vector readout in terminal panel
- Camera: freely rotatable, zoomable
- Looks like the NORAD display from WarGames

Both views update simultaneously. Player can toggle focus between them or run side by side if screen width allows. The 3D view is the source of truth for inclination and off-plane geometry; the 2D view is the source of truth for tactical readability and uncertainty management.

---

## Orbital Physics Bible

### Environment
- GEO-regime orbital theater
- Gravitational parameter: mu = 398,600 km^3/s^2
- Earth radius: 6,371 km
- Orbits defined by full Keplerian state vector: semi-major axis (a), eccentricity (e), inclination (i), RAAN (Omega), argument of perigee (omega), true anomaly (nu)
- Gameplay uses the full 3D orbital state. Tactical UI may project RAAN and argument of perigee into a derived "orbital plane angle" for readability, but the simulation does not collapse them
- Eccentricity is a core gameplay mechanic and must be fully implemented

### Altitude Reference Bands (UI only - soft guides, not hard constraints)
| Band | Altitude | Radius |
|------|----------|--------|
| 1 | 32,000 km | 38,371 km |
| 2 | 33,500 km | 39,871 km |
| 3 | 35,000 km | 41,371 km |
| 4 | 36,500 km approx GEO | 42,871 km |
| 5 | 38,000 km | 44,371 km |
| 6 | 39,500 km | 45,871 km |

These bands are visual guides in the UI only. Actual piece positions are continuous.

### Maneuver Costs (delta-v in m/s)
**Hohmann transfers (circular orbit changes):**
| Hop | Delta-v |
|-----|---------|
| 1 band (~1,500 km) | 61 |
| 2 bands | 119 |
| 3 bands | 175 |
| 4 bands | 228 |
| 5 bands (full range) | 278 |

**Plane changes (at GEO, v approx 3,049 m/s):**
delta-v = 2v * sin(theta / 2)
| Angle | Delta-v |
|-------|---------|
| 5 deg | 266 |
| 10 deg | 531 |
| 15 deg | 796 |
| 20 deg | 1,058 |

**Phase adjustment (same orbit, timing shift):** 35 m/s for a targeted plus or minus 12 degree true-anomaly shift

**Eccentricity raise (apoapsis raise to ~1 band higher):** 60 m/s

**Circularization at new altitude:** 60 m/s

### Propagation
- Each turn advances all pieces by a fixed time step: 1 turn = 6 hours = 21,600 seconds
- Position computed via Kepler's equation at each turn
- Eccentric orbits produce varying angular velocity: pieces move faster near periapsis, slower near apoapsis
- This makes eccentric orbit positions harder to predict from stale sensor data

### Propulsion
- Isp = 300 s (bipropellant)
- Tsiolkovsky rocket equation: delta-v = Isp * g0 * ln(m_wet / m_dry)
- g0 = 9.81 m/s^2

---

## Piece Specifications

### Piece Mass & Delta-v Budget Table
| Piece | Wet Mass | Delta-v Budget | Notes |
|-------|----------|----------------|-------|
| Pawn | 90 kg | 400 m/s | Smallsat, active repositioning |
| Knight | 350 kg | 600 m/s | EW satellite |
| Bishop | 750 kg | 1,200 m/s | Interceptor, highest budget |
| Rook | 4,000 kg | 300 m/s | Weapons platform, rarely maneuvers |
| Queen | 6,000 kg | 900 m/s | Carrier command ship |
| Mothership | 30,000 kg | 200 m/s | Nearly immobile, emergency burn only |

### Starting Fleet (per player)
- 8 Pawns
- 2 Knights
- 2 Bishops
- 2 Rooks
- 1 Queen
- 1 Mothership (King analog)

Pieces are permanent losses. No respawning. Losing a bishop or rook is a serious strategic setback.

---

## Piece Abilities

### PAWN - Radar/Jammer Picket
**Role:** Information warfare infrastructure. The foundation of your defensive sensor net.

**Actions (choose one per turn):**
- **Wide Scan:** Scan one spherical sector centered on a chosen azimuth/elevation from the pawn. Sector geometry: 60 deg azimuth x 30 deg elevation x 8,000 km to 24,000 km range. Returns a low-quality fix with base uncertainty score 40. Mark persists for 1 turn.
- **Narrow Scan:** Scan one spherical sector centered on a chosen azimuth/elevation from the pawn. Sector geometry: 18 deg azimuth x 10 deg elevation x 6,000 km to 18,000 km range. Returns a high-quality fix with base uncertainty score 12. Mark persists for 3 turns.
- **Jam:** Emit jamming signal on one friendly piece within 12,000 km. Applies `jam_level = 1` for 1 turn, multiplying incoming uncertainty by 1.8. Up to 3 friendly pawns may stack on the same target for jam levels 1-3 with multipliers of 1.8, 2.6, and 3.2.
- **Reposition:** Spend delta-v to move within or between altitude bands.

**Special:** Pawns have no radar warning receiver (RWR). They do not know when they have been scanned.

**Notes:**
- The pawn chain is the primary way to protect the mothership. A network of jamming pawns creates overlapping zones of sensor noise around the mothership's true position.
- Triangulation: two successful pawn scans against the same target in the same turn combine into one fix with uncertainty multiplied by 0.55. A third successful scan multiplies the combined value by 0.75 again.
- Low delta-v cost for same-band repositioning (~20-50 m/s). Cannot afford meaningful plane changes.

---

### KNIGHT - Electronic Warfare Satellite
**Role:** Information denial, deception, and the fleet's early warning system.

**Actions (choose one per turn):**
- **Break Jam:** Counter enemy jamming on one friendly piece within 14,000 km. Reduces target jam level by 2, to a minimum of 0.
- **Spoof:** Broadcast a false position signature for one friendly piece within 10,000 km. Lasts 2 turns. New enemy scans against that piece use the spoof centroid if their resulting uncertainty score is greater than 10.
- **Intercept Missile:** If an enemy missile is in flight toward a friendly piece and the missile is within 8,000 km of the Knight at resolution time, roll a 70% intercept chance. On failure, the missile continues normally.
- **Reposition:** Spend delta-v to maneuver.

**Special - RWR:** The Knight detects when any piece on its side has been scanned by an enemy pawn. Displays a warning in the terminal readout: which piece was pinged, approximate direction of the scan source. Bearing precision is plus or minus 15 degrees.

**Movement:** Can afford moderate plane changes (~266 m/s for 5 degrees). The knight analog is its ability to appear in sectors that are non-obvious to predict, unlike the more linear pieces.

---

### BISHOP - Interceptor/Hunter
**Role:** The only piece capable of closing to knife-fighting distance. High risk, high reward hunter-killer.

**Actions (choose one per turn):**
- **Burn (Burn 1 or 2):** Execute a maneuver: altitude change, plane change, phase adjustment, or eccentricity modification.
- **RPO (Rendezvous Proximity Operations):** Initiate a close-approach intercept on a targeted enemy piece. Requires a fix with uncertainty score 16 or lower and predicted closest approach within 500 km after propagation. On success, the bishop enters proximity lock for 2 turns. A locked target must spend its evasive burn if it wants to break contact.
- **Autocannon:** Rapid-fire burst weapon. Only usable while in proximity lock or against a target within 300 km at resolution time. Rolls hit chance from the weapon table below and may be fired on consecutive turns until the target is destroyed or bishop breaks off.

**Special:** The bishop is the only piece with sufficient delta-v budget for meaningful plane changes and an intercept maneuver in the same engagement. A committed intercept across altitude plus plane change costs ~700-900 m/s, leaving the bishop nearly dry. Committing a bishop is a serious gamble.

**RWR:** None. Bishops operate blind to enemy scans.

**Evasive Burn:** Costs 120 m/s. Most effective evasion in the fleet.

**Eccentricity tactic:** A bishop on a highly eccentric orbit sweeps through multiple altitude regimes per orbit, making its position harder to predict. It can time periapsis to rapidly close on a target.

---

### ROOK - Railgun Platform
**Role:** Long-range fire support. Devastating accuracy with good targeting data, nearly useless with stale data.

**Actions (choose one per turn):**
- **Railgun:** Long-range, high-damage shot. Requires target line-of-fire angular separation from the rook's orbital plane to be 3 degrees or less at resolution time. Uses the hit table below. Firing reveals rook's position for 3 turns.
- **Overcharge:** Skip one turn charging. On the next turn, the railgun's hit chance is computed as if the target uncertainty score were 8 points lower, to a minimum effective score of 4. Still reveals position.
- **Reposition:** Expensive for rooks. Plane changes are prohibitive. Mostly changes altitude bands.

**Special:** Rooks are slow and predictable. Once an enemy identifies which orbital plane a rook is in, they can roughly predict its location each turn. This makes rooks high-value targets to hunt early.

**RWR:** None.

**Evasive Burn:** Costs 200 m/s. Rarely worth it unless facing an existential threat.

---

### QUEEN - Carrier Command Ship
**Role:** Most powerful offensive piece. Long reach, guided weapons, and strategic intelligence.

**Actions (choose one per turn):**
- **Missile Launch:** Fire a guided missile at a targeted enemy piece using a fix with uncertainty score 28 or lower. The missile takes 2 turns to arrive. Turn 1 uses the launch fix; turn 2 reduces uncertainty by 30% before hit roll. Can be intercepted by an enemy Knight. Firing reveals queen's position for 2 turns.
- **SIGINT Sweep:** Scan one large spherical sector from the queen: 120 deg azimuth x 50 deg elevation x 10,000 km to 30,000 km range. Every enemy piece in the sector receives a fix with base uncertainty score 22. Cooldown: 3 turns. Using SIGINT sweep lights up the queen's position for 2 turns.
- **Reposition:** Good delta-v budget allows flexibility including moderate plane changes.

**Special - RWR:** The queen detects when she has been scanned by an enemy pawn. Receives directional bearing to approximate scan source, plus or minus 15 degrees.

**Evasive Burn:** Costs 175 m/s. Moderate cost, moderate effectiveness.

**Missiles in flight:** Up to 2 missiles can be in flight simultaneously. Each has a trajectory visible to the enemy if they have any fix on the missile.

---

### MOTHERSHIP - King
**Role:** The objective. Fragile, slow, hidden. Survival depends entirely on the pawn chain.

**Passive:** The mothership slowly drifts on its orbital path each turn. Its position is not static, which means even a good sensor fix becomes stale quickly.

**Actions (choose one per turn):**
- **Emergency Burn (once per game):** Costs 175 m/s. Immediately applies one 3-band altitude change plus a random signed true-anomaly offset of 18-36 degrees and a random signed inclination change of 1-3 degrees. Buys critical time but essentially strands the mothership afterward.
- **Reposition (minor):** Small station-keeping adjustment for 30 m/s, used to stay within pawn-chain coverage.

**Special - RWR:** The mothership detects when it has been directly scanned. This is a critical warning.

**No weapons.** The mothership depends entirely on its fleet for protection.

**Victory condition:** Destroy the enemy mothership. It does not have a health pool. Any successful weapon hit destroys it.

---

## Sensor Noise System

### Core Concept
All targeting is probabilistic. A successful scan produces a fix object with a centroid and an `uncertainty_score` on a 0-100 scale. Lower is better. The engine converts that score into a 3D error ellipsoid aligned to the target orbit:

- radial sigma = `0.25 * uncertainty_score` km
- cross-track sigma = `0.40 * uncertainty_score` km
- along-track sigma = `1.20 * uncertainty_score` km

Weapons target the centroid. Hit probability is derived from the current uncertainty score.

### Scan Detection Rules
| Rule | Value |
|------|-------|
| Pawn wide scan sector | 60 deg azimuth x 30 deg elevation x 8,000-24,000 km |
| Pawn narrow scan sector | 18 deg azimuth x 10 deg elevation x 6,000-18,000 km |
| Queen SIGINT sector | 120 deg azimuth x 50 deg elevation x 10,000-30,000 km |
| Scan success test | Target position must lie within azimuth, elevation, and range bounds at resolution time |
| Sector edge penalty | If target lies within 10% of any sector boundary, add +4 uncertainty |

### Uncertainty Modifiers
| Factor | Uncertainty Modifier |
|--------|----------------------|
| Wide pawn scan | Set base score to 40 |
| Narrow pawn scan | Set base score to 12 |
| Queen SIGINT sweep | Set base score to 22 |
| Two-scan triangulation in same turn | Multiply score by 0.55 |
| Third scan in same turn | Multiply current score by 0.75 |
| Target jam level 1 / 2 / 3 | Multiply by 1.8 / 2.6 / 3.2 |
| Target on eccentric orbit (`e >= 0.10`) | Add +3 immediately |
| Target on high eccentric orbit (`e >= 0.20`) | Add +6 immediately instead |
| Knight spoof active | If final score > 10, centroid is shifted to spoof location |
| Scan age 1 / 2 / 3 turns | Multiply by 1.25 / 1.60 / 2.10 |
| Additional age beyond 3 turns | Multiply by 1.35 per extra turn |

### Hard Rule Thresholds
- A fix with uncertainty score `<= 10` is a precision fix
- A fix with uncertainty score `<= 16` is a fire-control fix
- A fix with uncertainty score `<= 28` is a track-quality fix
- A fix with uncertainty score `> 28` is contact-only; it may inform movement but not missile launch, railgun fire, or RPO

### Weapon Hit Rules
| Weapon | Requirements | Hit Chance |
|--------|--------------|------------|
| Railgun | Fix score <= 16 and target within 3 deg of rook firing plane | `max(0, 98 - 5 * score)%` |
| Railgun overcharge | Same as railgun, but use effective score `max(4, score - 8)` | `max(0, 98 - 5 * effective_score)%` |
| Autocannon | Proximity lock active or target within 300 km | `max(20, 92 - 3 * score)%` |
| Missile launch | Fix score <= 28 at launch | no hit roll on turn 1 |
| Missile arrival | Use score after 30% reduction on turn 2 | `max(10, 88 - 2.5 * arrival_score)%` |

### Example Hit Chances
| Fix Score | Railgun | Autocannon | Missile Arrival |
|-----------|---------|------------|-----------------|
| 8 | 58% | 68% | 68% |
| 12 | 38% | 56% | 58% |
| 16 | 18% | 44% | 48% |
| 22 | Not allowed | 26% | 33% |
| 28 | Not allowed | 20% | 18% |

---

## Turn Structure

### Full Turn Sequence
1. **Active Side - Actions Phase**
   - Each piece gets one action: move (Burn 1), scan, jam, fire, spoof, and so on
   - Pieces with pending Burn 2 from a previous turn may execute it now

2. **Resolution Phase**
   - Scans resolve and fix objects are computed
   - Weapons fire and hit rolls resolve
   - Missiles in flight advance one turn toward target
   - All orbital positions propagate forward one time step via Kepler's equation

3. **Opposing Side - Actions Phase**
   - The other side does the same

4. **Evasive Burn Window**
   - Pieces with RWR that received a scan ping may execute evasive burn
   - Any piece that was fired upon may execute evasive burn if it still has sufficient delta-v
   - Evasive burn applies deterministic cost plus controlled randomness from the table below

5. **State Update**
   - RWR warnings delivered to appropriate pieces
   - Missile positions updated on 3D display
   - Turn counter increments

### Two-Burn Movement System
- **Burn 1:** Executed on your action phase. Commits the piece to a transfer orbit. Piece is now on a predictable path (coast phase).
- **Coast Phase:** Piece is in transit. A smart enemy with fresh scan data can lead the target and fire into its projected position.
- **Burn 2 (optional):** Can be saved and executed on a future turn. Completing the maneuver on the immediately following turn uses the listed maneuver cost. Delaying Burn 2 beyond that adds +15% delta-v cost per extra turn. Waiting is dangerous because you remain on a known trajectory.

### Evasive Burn Rules
| Piece | Cost | True Anomaly Shift | Secondary Effect |
|-------|------|--------------------|------------------|
| Bishop | 120 m/s | random signed 8-16 deg | random signed inclination change 0.5-1.5 deg |
| Knight | 150 m/s | random signed 6-12 deg | random signed plane-angle shift 0.5-1.0 deg |
| Queen | 175 m/s | random signed 4-10 deg | random signed altitude change 300-700 km |
| Rook | 200 m/s | random signed 3-8 deg | random signed altitude change 200-500 km |
| Mothership minor evasive reposition | 30 m/s | random signed 2-5 deg | none |

After any evasive burn, all enemy fixes on that piece have their uncertainty score multiplied by 2.4 and their centroid recomputed from the new state.

### Strategic Implication
A bishop mid-intercept on a coast phase is a prime railgun target. Delaying Burn 2 is a gamble: more efficient than improvising a fresh correction, but much more predictable.

---

## Fog of War

### What You See
- Your own pieces: exact position, state vector, remaining delta-v
- Enemy pieces with active scan fix: blip with error ellipsoid, labeled with turns-until-stale countdown
- Enemy pieces with no current fix: invisible
- Missiles in flight: visible if you have any fix on them
- Destroyed pieces: brief visual effect then removed

### What You Don't See
- Enemy piece positions without a scan fix
- Enemy delta-v budgets
- Enemy piece types until first successful scan contact
- Enemy mothership location (if properly hidden behind pawn jamming chain)

### RWR Information
- Knights receive fleet-wide RWR alerts
- Queen and mothership receive alerts only when they themselves are scanned
- Each alert includes the scanned piece and approximate bearing to scan source (plus or minus 15 degrees), but not exact enemy pawn position

---

## Multiplayer System

### Room / Invite System
- Player 1 creates a game and receives a 6-character room code (e.g. `DELTA7`) and a shareable URL
- Player 2 joins via code or URL
- Both players receive a deployment phase before game begins

### Deployment Phase
- Each player places their fleet in their starting hemisphere
- Mothership placed first, then fleet arranged around it
- Placement is hidden from opponent
- Starting positions are randomized per hemisphere quadrant each game to prevent memorization

### Turn Handling
- Async turns with no real-time waiting required
- Optional live turn mode if both players are online simultaneously
- Disconnect handling: game state persisted, resume on reconnect
- Optional terminal-style chat window

### Win Condition
- Mothership destroyed = game over
- Optional resignation button

---

## File Structure
```text
orbital-skirmish/
├── server/
│   ├── index.js              # Express + Socket.io server
│   ├── gameState.js          # Game state management
│   ├── physics/
│   │   ├── kepler.js         # Keplerian propagator
│   │   ├── maneuvers.js      # Hohmann, plane change, delta-v calculations
│   │   └── sensorNoise.js    # Error ellipsoid computation
│   ├── pieces/
│   │   ├── pawn.js
│   │   ├── knight.js
│   │   ├── bishop.js
│   │   ├── rook.js
│   │   ├── queen.js
│   │   └── mothership.js
│   └── rooms.js              # Multiplayer room management
├── client/
│   ├── index.html
│   ├── css/
│   │   └── terminal.css      # CRT/terminal aesthetic
│   ├── js/
│   │   ├── main.js           # Entry point
│   │   ├── tacticalDisplay.js # 2D polar radar view (Canvas)
│   │   ├── orbitalDisplay.js  # 3D wireframe view (Three.js)
│   │   ├── ui.js             # Terminal UI panels, readouts
│   │   ├── socket.js         # Socket.io client
│   │   └── input.js          # Player input handling
│   └── assets/
│       └── fonts/            # Monospace font files
├── shared/
│   └── constants.js          # Physics constants, piece stats, game config
└── package.json
```

---

## Physics Constants (constants.js)
```javascript
export const PHYSICS = {
  MU: 398600,           // km^3/s^2
  EARTH_RADIUS: 6371,   // km
  G0: 9.81,             // m/s^2
  ISP: 300,             // seconds (biprop)
  TURN_DURATION: 21600, // seconds (6 hours per turn)
};

export const PIECES = {
  PAWN:       { wetMass: 90,    dvBudget: 400,  type: 'pawn' },
  KNIGHT:     { wetMass: 350,   dvBudget: 600,  type: 'knight' },
  BISHOP:     { wetMass: 750,   dvBudget: 1200, type: 'bishop' },
  ROOK:       { wetMass: 4000,  dvBudget: 300,  type: 'rook' },
  QUEEN:      { wetMass: 6000,  dvBudget: 900,  type: 'queen' },
  MOTHERSHIP: { wetMass: 30000, dvBudget: 200,  type: 'mothership' },
};

export const MANEUVERS = {
  BAND_HOP_1:          61,
  BAND_HOP_2:          119,
  BAND_HOP_3:          175,
  BAND_HOP_4:          228,
  BAND_HOP_5:          278,
  PLANE_CHANGE_5DEG:   266,
  PLANE_CHANGE_10DEG:  531,
  PLANE_CHANGE_15DEG:  796,
  PLANE_CHANGE_20DEG:  1058,
  PHASE_ADJUST:        35,
  ECCENTRICITY_RAISE:  60,
  CIRCULARIZE:         60,
};

export const SCANNING = {
  WIDE_SCAN_BASE: 40,
  NARROW_SCAN_BASE: 12,
  SIGINT_SCAN_BASE: 22,
  FIRE_CONTROL_THRESHOLD: 16,
  TRACK_THRESHOLD: 28,
};
```

---

## Sandbox Mode

A single-player testing mode where the user controls both sides. It is also the first full playable version of the game.

### Features
- **Full control of both fleets**: player manually takes turns for both Player 1 and Player 2
- **Fog of war toggle**: can disable fog of war entirely to see all piece positions simultaneously, useful for testing sensor noise and pawn chain mechanics
- **God view**: 3D orbital display shows all pieces from both sides with distinct visual treatment
- **State inspector**: clicking any piece from either side shows full state vector, exact delta-v remaining, active scan fixes, and ellipsoid data regardless of fog of war setting
- **Turn skip**: can skip individual piece actions to speed through testing
- **Undo**: single-turn undo for iterating on maneuver planning
- **Teleport / set position**: manually set a piece's orbital parameters directly (semi-major axis, eccentricity, inclination, RAAN, argument of perigee, true anomaly)
- **Delta-v refill**: button to reset all delta-v budgets back to full for both sides
- **Scenario presets**: ability to save and load fleet configurations for repeatable test scenarios

### UI Treatment
- Sandbox mode banner visible at all times so it is never confused with a real game
- Turn indicator shows which side is active even though the same player controls both
- No invite code and no socket connection required

### Development Priority
- Sandbox mode is the first fully playable version of Orbital Skirmish
- All piece types, both displays, fog of war, sensor rules, and combat rules must work in sandbox before multiplayer begins
- Multiplayer is a transport and persistence layer added only after sandbox gameplay is complete and balanced

---

## Phased Build Order

### Phase 1 - Physics Engine, Dual Displays, and Sandbox Shell
- Implement Keplerian propagator (`kepler.js`)
- Implement Hohmann and plane change delta-v math
- Implement Tsiolkovsky fuel consumption
- Implement error ellipsoid propagation (`sensorNoise.js`)
- Render 3D orbital wireframe view (Three.js) with inclination-readable geometry and spherical scan sectors
- Render 2D polar tactical view (Canvas) with projected scan wedges and uncertainty overlays
- Implement sandbox shell: both sides controlled by one player, fog of war toggle, god view, state inspector, teleport/set position, delta-v refill

### Phase 2 - Complete Sandbox Gameplay
- Implement all 6 piece types with their actions
- Implement scan -> ellipsoid -> hit probability pipeline
- Implement two-burn movement system
- Implement evasive burn with bounded randomness
- Implement RWR for Knight, Queen, and Mothership
- Implement all weapons, jamming, spoofing, missile intercept, and mothership emergency burn

### Phase 3 - Polish the Full Sandbox
- Implement fog of war rendering across both displays
- Finish deployment phase, undo, scenario presets, and turn-log tooling
- Add scan sweep animations, missile flight animations, piece destruction effects, and terminal readout panels
- Balance uncertainty thresholds, weapon curves, and maneuver costs through sandbox playtests

### Phase 4 - Multiplayer
- Implement Socket.io room creation and join
- Implement turn passing between players
- Implement game state sync
- Implement invite code and URL generation
- Implement deployment sync between remote players
- Implement async turn persistence (save state to disk/DB between turns)

### Phase 5 - UI Polish
- Full terminal aesthetic CSS pass
- CRT scanline overlay
- Audio pass (optional)
- Multiplayer UX polish

---

## Key Design Principles to Preserve
1. **Orbital mechanics are deterministic**: the only uncertainty is information quality, not physics.
2. **Plane changes are expensive**: bishops are special because they can afford them. Most pieces live in one plane.
3. **The mothership is fragile and hidden, not tanky**: defense through obscurity via pawn chains, not hitpoints.
4. **Every action has a visibility cost**: scanning reveals pawn bearing, shooting reveals shooter, burning makes you predictable on coast phase.
5. **Information vs aggression vs fuel**: the core strategic tradeoff that skilled play resolves better than luck.
6. **No health pools**: pieces die in one clean hit.
7. **The 3D view is mandatory gameplay UI**: inclination, cross-plane geometry, and spherical scan sectors cannot be abstracted away without losing the game.
