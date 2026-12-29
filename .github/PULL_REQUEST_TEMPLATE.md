## Summary
<!-- What does this PR change and why? Link related issue: Fixes #... -->

## Type of Change
- [ ] Bug fix (`fix`)
- [ ] New feature (`feat`)
- [ ] Docs / community (`docs`)
- [ ] Tests (`test`)
- [ ] Refactor / chore (`chore`)

## Verification
<!-- Run inside ui/ and paste or check results -->
- [ ] `npx tsc --noEmit` passes
- [ ] `npx vite build --base=./` passes
- [ ] `npm test` passes
- [ ] If touching pure engines (`ui/src/autocad/*.ts`), `cd packages/cad-core && npm run build` passes
- [ ] Screenshot attached for UI changes (tested at `1440×900`)

## Checklist
- [ ] No `window.prompt()` / `window.alert()` introduced
- [ ] No secrets, `.env`, or build artifacts committed
- [ ] Scope kept minimal and focused
