// Lets `node --test` load modules that use the app's "@/..." alias, extensionless imports and `server-only`, so a test can run the real
// published-content assembly (src/lib/content/assemble.ts) instead of a copy of its rules. Usage: node --import ./scripts/test/alias-hooks.mjs --test <file>
import { registerHooks } from "node:module";
import { statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve as join } from "node:path";

const src = join(dirname(fileURLToPath(import.meta.url)), "../../src");
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const file = (base) => [base, base + ".ts", base + ".tsx", join(base, "index.ts")].find(isFile);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    const base = specifier.startsWith("@/") ? join(src, specifier.slice(2)) : /^\.\.?\//.test(specifier) && context.parentURL?.startsWith("file:") ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    const hit = base && file(base);
    if (!hit) return next(specifier, context);
    return { url: pathToFileURL(hit).href, shortCircuit: true, importAttributes: hit.endsWith(".json") ? { type: "json" } : context.importAttributes };
  },
});
