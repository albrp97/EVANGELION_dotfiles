---
name: eva-coding
description: Use for software changes and debugging. Recover prior decisions, define success, test behavior first, and keep the diff focused.
---

# Coding

1. **Look before asking.** Reuse current context. Find the relevant symbol, nearby tests and, when needed, the [prior decision](../eva-project-docs/SKILL.md). Check it against the checkout. Widen only for unresolved dependencies; no repository-wide scan. Do not repeat an investigation or ask the user to restate a decision already established.
2. **Define done.** Identify the requested change and nearby behavior that must not break. For multi-step work, give a short plan. Make a reasonable reversible assumption when safe; name it if it affects the outcome. Ask only when the evidence cannot resolve a consequential choice, conflicting requirements or missing authority.
3. **Test first.** For new or changed behavior, including bug fixes, read and follow [EVA TDD](../eva-tdd/SKILL.md) before editing production code. For a behavior-preserving refactor, establish coverage first. For documentation or configuration without runnable behavior, use the relevant validator or a concrete manual check.
4. **Make the smallest complete change.** Follow local idioms. Prefer existing facilities to a new dependency or abstraction. Avoid incidental cleanup, speculative options and unrelated formatting. Remove only debris introduced by this work. Preserve user edits.
5. **Verify and leave a useful record.** Check the diff. Use [focused review](../eva-review/SKILL.md) only on request or for a specific remaining risk. Update the existing guide once if a durable decision or stale instruction would affect future work; otherwise leave docs alone. Report the outcome, checks actually run and material uncertainty. Never claim a test passed without running it.
