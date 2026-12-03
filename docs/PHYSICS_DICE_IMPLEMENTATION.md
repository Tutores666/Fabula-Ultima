# Physics Dice implementation plan

Status: design baseline only. The current 3D dice animation is predetermined and is not a physics simulation.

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
