import "server-only";

/** No proxy on the way may collect the lines or pack them, or everything arrives at once again. */
const HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };

/**
 * One JSON object per line, each as soon as it is there. Waits for the first step, because the status can only tell what went
 * wrong as long as nothing has been sent. Whoever leaves ends the lines, not the work behind them.
 */
export async function answerInLines(steps: AsyncGenerator<unknown>, report: (error: unknown) => void): Promise<Response> {
  const encoder = new TextEncoder();
  let next: IteratorResult<unknown> | null = await steps.next();
  const lines = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = next ?? await steps.next();
        next = null;
        if (done) controller.close(); else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      } catch (error) {
        // What has arrived stays on the screen. The missing last line tells the page that this was not all.
        report(error);
        controller.close();
      }
    },
    cancel: async () => void (await steps.return(undefined)),
  });
  return new Response(lines, { headers: HEADERS });
}
