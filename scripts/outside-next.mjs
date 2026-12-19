// Lets command-line scripts import server modules: "server-only" only has a meaning inside the Next.js bundler.
import { registerHooks } from "node:module";
registerHooks({
  resolve: (specifier, context, next) => (specifier === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(specifier, context)),
});
