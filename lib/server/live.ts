import "server-only";

/** What a listener hears: finished parts one by one, and at the end the result. */
export type Step<Part, Result> = { look: Part } | { done: Result };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const running = new Map<string, ReturnType<typeof live<any, any>>>();
/** Two tabs, or a page that is opened twice, share one paid answer. `question` names the work, so the same words always stand for the same types. */
export function shared<Part, Result>(question: string, work: (tell: (part: Part) => void) => Promise<Result>): AsyncGenerator<Step<Part, Result>> {
  let mine = running.get(question);
  if (!mine) {
    running.set(question, mine = live(work));
    void mine.end.then(() => running.delete(question));
  }
  return mine.follow();
}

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
