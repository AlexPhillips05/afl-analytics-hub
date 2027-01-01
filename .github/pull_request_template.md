## What changes

<!-- One or two lines. -->

## Before merging

- [ ] CI is green (pytest, frontend, R lint, deploy scripts)
- [ ] **Migration?** No / Yes: additive only (a column or table is dropped only in a later release, once nothing reads it)
- [ ] **Live models, settings or anything that changes live tips, estimates or projections?** No / Yes: only between the Grand Final and Round 1
- [ ] **Retrained a model?** No / Yes: `./prod.sh record-models` run and `deploy/models.sha256` committed
- [ ] **Live data to recalculate?** No / Yes: a steps file added (`deploy/releases/README.md`)
- [ ] Playwright run locally if the website changed (`npm run test:e2e`)

## After the deploy (from the PC)

<!-- `./prod.sh release` if either of the two above is Yes, plus anything it can't do. "None" if none. -->
None
