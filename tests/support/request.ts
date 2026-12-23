/** Route handlers read the request through next/headers. In a test it is the request of the current call. */
export const current = { headers: new Headers({ "accept-language": "de" }), jar: new Map<string, string>() };
export const nextHeaders = {
  headers: async () => current.headers,
  cookies: async () => ({
    get: (name: string) => (current.jar.has(name) ? { name, value: current.jar.get(name)! } : undefined), getAll: () => [], has: (name: string) => current.jar.has(name),
    set: (name: string, value: string) => { current.jar.set(name, value); }, delete: (name: string) => { current.jar.delete(name); },
  }),
};
