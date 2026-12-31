---
name: eva-review
description: Inspect a requested change or a concrete regression risk. Return actionable findings, not edits.
disable-model-invocation: true
---

# Focused review

Start from the requested diff, path or behavior. Read only the surrounding contract, relevant tests and callers. Check what must still work, especially state transitions, error paths, data loss, compatibility, races or privacy when applicable. Distinguish introduced problems from pre-existing issues. Consult specific history only if it resolves a concrete question. No routine repository scan or churn scoring.

Lead with reproducible findings ordered by impact. Give the location, trigger, consequence and smallest useful remedy. Separate uncertainty from confirmed defects. Say when no actionable issue is found and mention material coverage gaps. Do not edit files, start another review, run expensive checks or publish. For an implementation request, return findings to the parent for in-scope fixes and focused verification.
