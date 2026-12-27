Read `docs/STATUS.md` first, then `docs/SPEC.md` and `docs/DECISIONS.md`.

- `engine/` never imports rendering code and never uses `Math.random`. All randomness goes through `engine/rng.ts`.
- Numbers live in `data/`, never in logic. No logic branches on a class name.
- Every balance change is committed with regenerated `docs/tables/` showing its effect.
- Change `docs/SPEC.md` only for decisions Rett has confirmed. Mark anything else provisional in the data file and in `docs/DECISIONS.md`.
- Never push to `ephaugh/superdungeon`. The live game runs from it.
- Run `npm run check` before committing.
- Update `docs/STATUS.md` at the end of a session.
