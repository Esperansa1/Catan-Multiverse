# Agent guidance

## Current state

This workspace is a private prototype. The base game is the current milestone. The four expansion entries in `packages/rules/src/extensions.ts` describe planned modules; they are intentionally marked unplayable until their rule engines, scenarios, client controls, and tests are complete. Do not expose an expansion as selectable before it is playable end to end.

## Architecture

- Keep game rules in `packages/rules`, independent of React, Colyseus, and the browser. The server alone creates random dice, development draws, and stolen cards.
- Add expansion mechanics through `RuleModule` and `BaseRuleModule` in `extensions.ts`. Register a concrete module, add its state and typed actions, then add scenario map definitions and client controls. Use composition of modules for supported combinations; reject conflicts in the registry. Avoid changing base behavior for an expansion unless it is a general hook needed by all modules.
- Put rule quantities, costs, deck counts, scenario settings, map metadata, and user-facing labels in named constants or data definitions. Avoid raw numeric or string literals scattered through action handling. Use interfaces for extension contracts and the base class only for shared no-op behavior.
- Preserve server authority and visibility: clients send intent, the server validates, and `playerView` removes other players' hidden information and the development deck. Test any new hidden state from two player views.
- Rooms are independent and in memory. Do not add a database or persistence unless the requirement changes. Restarting the server ends games. Seat tokens stay private to the joining browser; a host-approved replacement invalidates the former token.
- Keep asset lookup isolated in client constants and CSS. Use the supplied `assets/` SVGs where appropriate. Ask for new assets when an expansion needs visuals that cannot be clearly represented with simple SVG shapes.

## Rule sources

Use these supplied official books as the authoritative rules. The expansion-specific book takes precedence over the 2020 base book for its scenario. Do not copy rulebook prose or art into the app.

- [Base game (2020)](https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf)
- [Seafarers (2025)](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf)
- [Cities & Knights (2025)](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf)
- [Traders & Barbarians (2025)](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf)
- [Explorers & Pirates (2025)](https://www.catan.com/sites/default/files/2025-04/CN3085%20CATAN%20%E2%80%93%20E%26P%20Rulebook.pdf)

Seafarers and Explorers & Pirates have incompatible ship rules. Other combinations require explicit, tested combination rules rather than automatic mixing.

## Verification

Run `npm run build` and rules tests after changing shared types or rules. Test legal and illegal actions, bank conservation, turn order, scoring, hidden information, room isolation, reconnect/replacement, and a complete browser game. Add scenario and combination tests before making an expansion selectable. Docker Compose must start the client and server without a database.

## Version control

Keep each verified working milestone on `main`. Develop larger changes on a branch when useful, run the relevant checks, then merge the working result into `main`. Do not commit generated build output, dependencies, or temporary screenshots.

## Publication

Keep the project private until publication rights are resolved. CATAN's [IP guidelines](https://www.catan.com/guidelines-dealing-intellectual-property-catan) say authorization is needed to publish derivative works, including free software. Do not claim official affiliation or add official logos without authorization.
