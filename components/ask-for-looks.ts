import type { Step } from "@/lib/server/live";

/**
 * Sends a question to the stylist and hands over every look as soon as it is there. Answers with the result, with the reason why
 * there is none, or with null when the connection broke. A form is about the look in a picture.
 */
export async function askForLooks<Part, Result>(question: object | FormData, onLook: (look: Part) => void, signal?: AbortSignal): Promise<{ done?: Result; error?: string } | null> {
  try {
    const response = question instanceof FormData
      ? await fetch("/api/recreate", { method: "POST", body: question, signal })
      : await fetch("/api/looks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(question), signal });
    if (!response.ok || !response.body) return await response.json();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let rest = ""; ;) {
      const { value, done } = await reader.read();
      if (done) return null;
      const lines = (rest + value).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const step = JSON.parse(line) as Step<Part, Result>;
        if ("done" in step) return step;
        onLook(step.look);
      }
    }
  } catch {
    return null;
  }
}
