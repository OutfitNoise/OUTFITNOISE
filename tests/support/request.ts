/** Route handlers read the request through next/headers. In a test it is the request of the current call. */
export const current = { headers: new Headers() };
export const nextHeaders = {
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {}, has: () => false }),
};
