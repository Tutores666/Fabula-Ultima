# Physics Dice implementation plan

Status: physics-roll implementation is present on `feature/preserve-core-physics-dice`; it is not merged to `main`.

## Reference audit (2026-12-03)

- The official Owlbear Rodeo Dice extension uses Three.js and Rapier. Its public implementation runs physics for both the result and animation; its multiplayer approach relies on Rapier determinism so clients can simulate locally from the same initial parameters.
- The Fabula Ultima branch currently uses `cannon-es` with convex colliders generated from the existing d6/d8/d10/d12 geometry. The initiating client resolves the top face from the settled quaternion, runs the existing Fabula Ultima check rules, and broadcasts the authoritative result plus sampled trajectory frames for other clients to replay.
- This is a deliberate compatibility-first choice: do not switch to Rapier just to match the reference. Re-evaluate only if measured Cannon stability, fairness, or cross-device behavior fails acceptance tests.
- The Dice+ store listing is useful as a feature reference for dice customization and roll history, but no public source repository was identified during this audit; do not claim its internal implementation has been inspected.

## Current implementation status

- Real rigid-body simulation with gravity, collision, friction, restitution, angular velocity and sleep detection.
- Result values are resolved from the settled physical orientation; no target face is selected in advance.
- The sender broadcasts the resolved RollEntry and physics trajectory; clients replay the same trajectory rather than independently rolling.
- Persistent player metadata omits transient frame arrays to limit storage size.
- A visible fallback label and warning are used when physics simulation fails.
- The overlay camera looks down the Z axis, matching the simulation's Z-up tray. Physical height is preserved during trajectory replay.
- The roll panel waits for the actual physics duration plus the reveal buffer before showing the final result.



## Preserve contract

- Keep the current crypto-based rules roller and current deterministic visual overlay available as a compatibility fallback.
- Do not change Character v1 metadata, Fultimator import, permissions, roll log schema, or existing rule calculations as part of the first physics milestone.
- Keep d6, d8, d10 and d12 face geometry, attribute colors, reduced-motion behavior, WebGL-unavailable behavior, and disposal of GPU resources.
- Never silently label a fallback roll as a physics roll.

## Target architecture

1. `DiceScene` remains the renderer and owns Three.js resources.
2. A physics adapter owns rigid bodies, collision shapes, gravity, friction, restitution, damping, and the fixed-step simulation clock. Prefer a maintained rigid-body engine rather than hand-written visual easing.
3. A face resolver maps the settled die quaternion to the face whose outward normal has the greatest world-space dot product with world-up. The resolved face is the authoritative die value.
4. The roll coordinator waits for all dice to settle, validates the resolved values, then calls the existing Fabula Ultima check calculation. Critical, Fumble, HR, DL, success, and damage must be calculated from those physical values.
5. The initiating client publishes one authoritative result and settled transforms. Other clients replay the settled visual state; they must not independently re-roll or independently decide the result.
6. A bounded simulation timeout handles jammed dice. The UI must disclose when it switches to the existing crypto fallback.

## Fairness and calibration

- Randomize initial positions, linear impulses, and angular impulses with cryptographically secure randomness.
- Do not choose a target face or rotate a die toward a preselected result.
- Test each die shape over a large sample and inspect face-frequency distribution, edge/corner resting frequency, and timeout rate.
- Tune mass properties, collision hulls, friction and restitution against measured distributions. A physics simulation is not automatically fair merely because it uses gravity.
- Keep a repeatable seeded test mode for regression tests, separate from production entropy.

## Multiplayer protocol

The sender is authoritative for one roll. The event should contain a protocol version, roll ID, validated RollEntry, die side counts, settled position/quaternion for presentation, and a mode field (`physics` or `fallback`). Receivers validate the payload and render the same settled result. Never accept remote transforms as rule inputs for a second independent calculation.

## Acceptance gates

- Existing rules, import, and geometry tests remain unchanged and pass.
- Add unit tests for face resolution for all four die shapes and quaternion orientations.
- Add simulation tests for settling, floor contact, die-die collision, timeout, and disposal.
- Statistical fairness tests report per-face counts and a goodness-of-fit metric; do not claim fairness from a handful of rolls.
- TypeScript build passes and manual Owlbear tests cover two clients, reduced motion, WebGL unavailable, and low-performance fallback.
- No changes are merged to `main` until the acceptance gates pass.

## Test commands

- `npm run test:physics-face-resolver`: verifies every face orientation for d6, d8, d10 and d12.
- `npm run test:physics-simulation`: performs a live rigid-body integration smoke test, validates settled values/transforms/trajectory bounds, and checks timeout rejection.
- `npm run analyze:physics-fairness -- 1000`: samples 1,000 four-die batches and reports per-face counts, chi-square statistics, spread, failures, and alignment. Increase the sample size for more useful analysis; this command is intentionally not part of every CI run because it performs many live simulations and takes substantially longer.

The fairness analyzer is diagnostic, not a fairness certificate. Review per-face deviations, edge/corner resting behavior, timeout frequency, and repeat the sample across browsers/devices before tuning mass, collider geometry, friction, or restitution. Do not force or preselect outcomes to make the histogram look uniform.

## Known validation boundary

CI validates compilation, existing rules/import behavior, face resolution, and one live simulation batch. It does not yet certify long-run statistical fairness, cross-browser determinism, Owlbear two-client playback, mobile viewport fit, or audio latency. These require larger samples and manual Owlbear tests.
