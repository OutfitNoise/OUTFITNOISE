import "server-only";

/** What a listener hears: finished parts one by one, and at the end the result. */
export type Step<Part, Result> = { look: Part } | { done: Result };

/**
 * Work that several listeners can follow, each from the beginning. It goes on when they leave, because its answer is paid for and
 * will be stored. A failure reaches every listener.
 */
export function live<Part, Result>(work: (tell: (part: Part) => void) => Promise<Result>) {
  const parts: Part[] = [];
  let news = Promise.withResolvers<void>();
  let over = false;
  const result = work((part) => {
    parts.push(part);
    news.resolve();
    news = Promise.withResolvers();
  });
  const end = result.then(() => {}, () => {}).then(() => { over = true; });
  return {
    end,
    async *follow(): AsyncGenerator<Step<Part, Result>> {
      for (let next = 0; ;) {
        while (next < parts.length) yield { look: parts[next++] };
        if (over) break;
        await Promise.race([news.promise, end]);
      }
      yield { done: await result };
    },
  };
}
