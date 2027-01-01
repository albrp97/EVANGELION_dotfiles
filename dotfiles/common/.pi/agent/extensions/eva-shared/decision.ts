import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Input, matchesKey, replaceControlCharacters, stripTerminalSequences, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { Type } from "typebox";

export const clean = (s: string) => replaceControlCharacters(stripTerminalSequences(s)).replace(/\s+/gu, " ").trim();

type Assignment = { id: string; meta: string; task: string };
const paragraphs = (s: string) => stripTerminalSequences(s).trim().split(/\r?\n/).map(clean);

// A real answer always comes from the TUI. Escape, abort and noninteractive mode never consent.
export async function choose(ctx: ExtensionContext, question: string, choices: string[], multi = false, signal?: AbortSignal, assignments: Assignment[] = []) {
  if (ctx.mode !== "tui" || signal?.aborted) return;
  return ctx.ui.custom<string[] | undefined>((tui, theme, _keys, done) => {
    const cursor = new Input({ prompt: "Other: " });
    const options = [...choices.map(clean), "Other…"];
    const picked = new Set<number>();
    let index = 0, top = 0, offset = 0, visible = 0, editing = false, finished = false;
    let scroll = 0, page = 1, maxScroll = 0;
    const move = (delta: number) => { scroll = Math.max(0, Math.min(maxScroll, scroll + delta)); };
    const answers = () => [...picked].map(i => choices[i]);
    function finish(answer?: string[]) {
      if (finished) return;
      finished = true;
      signal?.removeEventListener("abort", cancel);
      done(answer);
    }
    function cancel() { finish(); }
    signal?.addEventListener("abort", cancel, { once: true });
    cursor.onSubmit = value => { if (value.trim()) finish([...answers(), value.trim()]); };
    cursor.onEscape = () => { editing = false; };
    function select() {
      if (index === choices.length) { editing = true; cursor.focused = true; }
      else if (multi) { if (picked.has(index)) picked.delete(index); else picked.add(index); }
      else finish([choices[index]]);
    }
    return {
      invalidate() {},
      dispose() { signal?.removeEventListener("abort", cancel); },
      handleInput(data) {
        if (editing) cursor.handleInput(data);
        else if (matchesKey(data, "escape")) cancel();
        else if (matchesKey(data, "left") || matchesKey(data, "pageUp")) move(-page);
        else if (matchesKey(data, "right") || matchesKey(data, "pageDown")) move(page);
        else if (matchesKey(data, "up")) index = Math.max(0, index - 1);
        else if (matchesKey(data, "down")) index = Math.min(choices.length, index + 1);
        else if (/^[1-9]$/.test(data) && Number(data) <= options.length) { index = Number(data) - 1; select(); }
        else if (multi && data === " ") select();
        else if (matchesKey(data, "enter")) {
          if (multi && picked.size && index !== choices.length) finish(answers());
          else if (multi && index !== choices.length) finish([choices[index]]);
          else select();
        }
        tui.requestRender();
      },
      handleMouse(event) {
        if (editing) return;
        if (event.type === "wheel" && event.y < offset && maxScroll) move(Math.sign(event.wheelDelta ?? 0));
        else if (event.type === "wheel") index = Math.min(choices.length, Math.max(0, index + Math.sign(event.wheelDelta ?? 0)));
        else if (event.type === "click" && event.button === "left" && event.y >= offset && event.y < offset + visible) {
          index = event.y - offset + top; select();
        } else return;
        tui.requestRender();
        return { handled: true };
      },
      render(width) {
        const wrap = (text: string, indent: number) => wrapTextWithAnsi(text, Math.max(1, Math.min(100, width - indent)));
        const [title, ...rest] = paragraphs(question);
        const [first, ...continuation] = wrap(title, 2);
        const lines = [theme.fg("accent", theme.bold(`◆ ${first}`))];
        const body = continuation.map(s => theme.fg("accent", `  ${s}`));
        const prose = (s: string, indent: number) => body.push(...wrap(s, indent).map(line => line ? theme.fg("text", " ".repeat(indent) + line) : ""));
        for (const paragraph of rest) prose(paragraph, 2);
        for (const { id, meta, task } of assignments) {
          if (body.length || tui.terminal.rows >= 20) body.push("");
          const heading = `${theme.fg("accent", theme.bold(clean(id)))}  ${theme.fg("muted", clean(meta))}`;
          body.push(...wrap(heading, 2).map(s => `  ${s}`));
          for (const paragraph of paragraphs(task)) prose(paragraph, 4);
        }
        // Keep the question, actions and key hints pinned while the brief scrolls.
        const room = Math.max(1, tui.terminal.rows - 6 - Number(editing));
        visible = Math.max(1, Math.min(options.length, room - (body.length ? 2 : 0)));
        page = Math.max(1, room - visible - 1);
        maxScroll = Math.max(0, body.length - page);
        move(0);
        lines.push(...body.slice(scroll, scroll + page));
        if (maxScroll) lines.push(theme.fg("dim", `  ← → Read more  ${scroll + 1}–${scroll + page} / ${body.length}`));
        else if (body.length) lines.push("");
        offset = lines.length;
        top = Math.max(0, Math.min(index, Math.max(top, index - visible + 1), options.length - visible));
        options.slice(top, top + visible).forEach((option, row) => {
          const i = top + row;
          const mark = multi && i !== choices.length ? (picked.has(i) ? "[✓] " : "[ ] ") : "";
          lines.push(theme.fg(i === index ? "accent" : "text", `${i === index ? "›" : " "} ${i + 1}. ${mark}${option}`));
        });
        if (editing) lines.push(cursor.render(width)[0]);
        lines.push(theme.fg("dim", `↑↓ Choose  ${multi ? "Space Toggle  " : ""}Enter Submit  Esc Cancel`));
        return lines.map(line => truncateToWidth(line, width, "…"));
      },
    };
  }, { blocked: { kind: "question", message: paragraphs(question)[0] } });
}

// One wait spans the whole interaction, including edits and submenus.
export async function withInput<T>(pi: ExtensionAPI, ctx: ExtensionContext, signal: AbortSignal | undefined, ask: () => Promise<T>) {
  if (ctx.mode !== "tui" || signal?.aborted) return ask();
  pi.events.emit("eva:input", true);
  try { return await ask(); }
  finally { pi.events.emit("eva:input", false); }
}

export function registerDecision(pi: ExtensionAPI) {
  pi.registerTool({
    name: "eva_decide", label: "Decision", defaultActive: false, executionMode: "sequential",
    description: "Ask only for a material preference or missing authority. Put recommended option first. Other is automatic. Cancellation is not consent.",
    parameters: Type.Object({ question: Type.String({ minLength: 1 }), choices: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }), multiple: Type.Optional(Type.Boolean()) }),
    async execute(_, args, signal, _update, ctx) {
      const answer = await withInput(pi, ctx, signal, () => choose(ctx, args.question, args.choices, args.multiple, signal));
      return { content: [{ type: "text", text: answer ? `User chose: ${JSON.stringify(answer)}` : "No answer. Do not assume approval." }], details: { answer } };
    },
  });
}
