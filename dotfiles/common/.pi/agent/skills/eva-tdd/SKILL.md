---
name: eva-tdd
description: Use before changing software behavior. Demonstrate a failing requirement, make it pass, then refactor with regression coverage.
disable-model-invocation: true
---

# Test-driven development

Use the repository's existing test runner and conventions. Test the behavior consumers rely on, not private helper calls or the incidental structure of the solution.

- **Baseline.** Locate the narrowest realistic test boundary and run the relevant existing checks. Distinguish existing failures from new ones.
- **Red.** Pick one observable requirement. Add the smallest test or deterministic reproduction, run it against the unchanged behavior, and confirm the expected failure. A setup error or unrelated exception is not red. If it passes unexpectedly, check whether the feature already works or the test misses the defect.
- **Green.** Make the smallest production change that satisfies that requirement. Rerun the same check. Do not weaken assertions, skip a failure or hard-code a fixture to pass.
- **Refactor.** Improve only what this change requires, keeping tests green. Repeat one behavior at a time. Include important boundaries or failures, not every imaginable permutation.
- **Finish.** Protect nearby behavior that could break. Stop at the smallest check that answers the question. Exercise a real integration path only on request or when the defect cannot be verified locally. Ask before an unrequested expensive run; no routine broad suite. Keep useful regressions. Report the observed failure, passing checks and anything left unverified.

For refactors, characterize current behavior with passing tests before restructuring. If a normal test cannot run, use a small reproducible check or document the exact blocker and manual verification steps. Don't introduce a testing framework solely for a one-off check. Never touch live accounts or destructive resources just to get a red test.
