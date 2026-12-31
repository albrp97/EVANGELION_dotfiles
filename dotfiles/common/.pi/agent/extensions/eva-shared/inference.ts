import { randomUUID } from "node:crypto";
import { getSupportedThinkingLevels, type Context } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { modelFor, type Route } from "./policy.js";

// A fresh provider context, never a second Pi session: no project prompts, tools,
// persistent child transcripts, follow-ups or extension recursion by default.
export async function infer(ctx: ExtensionContext, spec: Route, input: Context, signal: AbortSignal, id = randomUUID()) {
  signal.throwIfAborted();
  const model = modelFor(ctx, spec);
  if (!getSupportedThinkingLevels(model).includes(spec.effort)) throw new Error(`${spec.model} does not support ${spec.effort} reasoning`);
  const idle = new AbortController();
  const stop = AbortSignal.any([signal, idle.signal]);
  const watchdog = setTimeout(() => idle.abort(new Error("Provider stopped streaming")), 180_000);
  watchdog.unref();
  try {
    const stream = ctx.modelRegistry.streamSimple(model, input, { reasoning: spec.effort, signal: stop, sessionId: id });
    for await (const event of stream) {
      stop.throwIfAborted();
      if (event.type.endsWith("_delta")) watchdog.refresh();
    }
    const message = await stream.result();
    stop.throwIfAborted();
    if (!["stop", "toolUse"].includes(message.stopReason)) throw new Error(`Incomplete ${spec.model} response (${message.stopReason})`);
    return { message, text: message.content.map(p => p.type === "text" ? p.text : "").join("\n").trim() };
  } finally { clearTimeout(watchdog); }
}
