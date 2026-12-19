import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export function requestTool(pi: ExtensionAPI, name: string, available = () => true) {
  const pending = new Map<string, number>();
  let active = false;

  function setActive(next: boolean) {
    active = next;
    const tools = pi.getActiveTools();
    if (tools.includes(name) !== next) {
      pi.setActiveTools(next ? [...tools, name] : tools.filter((tool) => tool !== name));
    }
  }

  pi.on("before_agent_start", (event) => {
    setActive(available() && event.messageType === "user" && pending.has(event.prompt));
  });

  pi.on("message_start", ({ message }) => {
    if (message.role !== "user") return;
    const text = typeof message.content === "string" ? message.content
      : message.content.flatMap((item) => item.type === "text" ? [item.text] : []).join("\n");
    const count = pending.get(text) ?? 0;
    if (count === 1) pending.delete(text);
    if (count > 1) pending.set(text, count - 1);
    setActive(available() && count > 0);
  });

  function revoke() {
    pending.clear();
    setActive(false);
  }

  pi.on("agent_end", revoke);
  pi.on("context_with_system", ({ messages }) => {
    if (active) return;
    // Keep tool results in history without including the inactive tool schema.
    return {
      messages: messages.map((message) => message.role !== "system" ? message : {
        ...message,
        toolsAdded: message.toolsAdded?.filter((tool) => tool.name !== name),
        toolsRemoved: message.toolsRemoved?.filter((tool) => tool.name !== name),
      }),
    };
  });

  return {
    get active() { return active; },
    revoke,
    submit(prompt: string) {
      pending.set(prompt, (pending.get(prompt) ?? 0) + 1);
      pi.sendUserMessage(prompt, { deliverAs: "followUp" });
    },
  };
}
