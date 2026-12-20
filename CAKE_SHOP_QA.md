# Cake shop verification · 20 December 2026

The run used an isolated MongoDB instance, synthetic customers and a local FastAPI server. No shop orders or live inventory were changed.

## Verified scenarios

| Area | Checks | Evidence |
| --- | --- | --- |
| Takeaway | Add a ₹200 truffle cake, reload cart, enter details, submit and reload tracking | Chrome at 390 × 844 showed Ready. |
| Scheduled pickup | Select the following day at 4 PM and enter cake writing with two finished cakes available | Chrome showed one new bake, then Pending with the selected slot. |
| Order entry | Invalid and past slots, missing details, removed products, weights, custom prices, notes and explicit stock reuse | Backend tests |
| Inventory | Partial reservations, shared display stock, stock arriving later, mixed sale with one missing cake, competing sales for the last cake | Backend and board tests |
| Baking | Partial completion, reducing and cancelling orders while baking, scheduling, rework and removal | Backend and board tests |
| Handover | Block incomplete delivery, deliver once ready, check manager reversals and returns, verify receipt actors | Backend and board tests |
| Recovery | Concurrent duplicate submissions, retry after closing and menu changes, stale batch revisions, interrupted commit recovery, legacy import | Backend tests |
| Menu and photos | Gallery edits, ambiguous results, invalid vectors, cache refresh, tracking moving cakes, cancellation and timeouts | Automated tests with fixtures and simulated network responses |
| Staff | Sign-in and permissions, production deadlines across midnight, activity history, order priority | Backend and board tests |

## Repeating the automated checks

Run from the repository root with a local disposable MongoDB listening on the example port. The Python tests create temporary databases and remove them on completion.

```bash
(cd backend && STAFF_TEST_PORT=37861 .venv/bin/python -m unittest discover -s tests -v)
node --test menuApp/tests/*.mjs webMenu/tests/*.js
(cd webMenu && npm run lint && npm run build)
(cd menuApp && npm run lint)
```

The browser walkthroughs were separate checks.

## Remaining rollout checks

- On Android and iOS, sign in as each role, background the app during a bake, and check that a second device sees changes after reconnecting.
- Test camera permissions, photographs, uploads and recognition against the configured external services. Fixture tests do not measure real-world accuracy.
- Exercise the quantity slider, interrupted gestures, reduced motion, modal dismissal and the keyboard on small screens.
- Verify historical order import on a staging backup. The concurrency tests cover small races, not sustained load.
- Review remaining Expo dependency findings when a compatible update is available. The forced fix proposed a major SDK downgrade.
