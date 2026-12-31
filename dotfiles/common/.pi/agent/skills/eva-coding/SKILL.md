---
name: eva-coding
description: Use for software changes and debugging. Recover prior decisions, define success, test behavior first, and keep the diff focused.
---

# Coding

1. **Look before asking.** Follow the [project documentation workflow](../eva-project-docs/SKILL.md). Find the relevant decision, code path and nearest tests. Verify the docs against the checkout. Do not repeat an investigation or ask the user to restate a decision already established.
2. **Define done.** Translate the request into observable outcomes and checks. For multi-step work, give a short plan. Make a reasonable reversible assumption when safe; name it if it affects the outcome. Ask only when the evidence cannot resolve a consequential choice, conflicting requirements or missing authority.
3. **Test first.** For new or changed behavior, including bug fixes, read and follow [EVA TDD](../eva-tdd/SKILL.md) before editing production code. For a behavior-preserving refactor, establish coverage first. For documentation or configuration without runnable behavior, use the relevant validator or a concrete manual check.
4. **Make the smallest complete change.** Follow local idioms. Prefer existing facilities to a new dependency or abstraction. Avoid incidental cleanup, speculative options and unrelated formatting. Remove only debris introduced by this work. Preserve user edits.
5. **Verify and leave a useful record.** Run the relevant checks and inspect the diff against the goal. Apply the documentation write test from step 1 even on short tasks. Report the outcome, checks actually run and material uncertainty. Never claim a test passed without running it.
