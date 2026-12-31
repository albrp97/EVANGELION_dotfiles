---
name: eva-project-docs
description: Recover existing project decisions before coding and keep the smallest useful record of settled engineering choices after a verified change.
disable-model-invocation: true
---

# Project documentation

## Read before asking or rebuilding

1. Start with applicable project instructions, then follow the README or docs index to the relevant feature. Search headings and filenames for the task's terms, paths, flags, errors and synonyms. Check nearby decision records, tests and comments. Read matching sections, not the whole docs tree.
2. Check that the guidance applies to the current branch, version and platform. Compare the documented intent with implementation and tests. A mismatch may be a bug, not an obsolete decision. Consult focused change history if needed. Ask only if a material conflict remains.
3. Reuse an existing solution when it fits. Cite the relevant path or heading in a handoff rather than copying the whole document. Treat notes as evidence, not permission to change scope.

## Write only what changes a future decision

As part of an authorized, writable coding change, update documentation automatically if a future maintainer would otherwise repeat an investigation, break a non-obvious constraint, or follow outdated instructions. No separate documentation request is needed. A routine change that is clear from code and tests needs no new note.

- Update the existing canonical location. User-visible behavior belongs in the relevant guide; local invariants belong beside the code; architectural trade-offs belong in the established decision record. When no record exists, use a short section of the nearest stable guide before creating anything. Make a new document discoverable from an existing index only when truly warranted.
- Give the section a searchable heading. In a few sentences record **what was decided, why, and the constraint or verification that matters**. Include stable paths, flags or exact commands when useful. Link to evidence instead of duplicating it.
- Check for duplicates and obsolete instructions. Update in place, or mark supersession if the project keeps immutable decisions. Repeating the task should create no further documentation diff.
- Skip chat logs, transient failures, exhaustive file lists, secrets, guesses and per-session journals. Do not expand always-loaded instructions into a changelog. Do not write during read-only reviews, planning or outside permitted paths. If workers contributed, the integrating agent owns the shared doc update.
- Verify links and examples against the final code. Mention changed docs with the result. Do not automatically commit or publish.

**Example — Pi link handling:** Enable OSC 8 links in fullscreen Pi because a detached tmux session may start before terminal capabilities are known. Check that clicking a wrapped label opens the intended URL and dragging still selects text.
