// Lässt Node die endungslosen Importe aus src/ direkt als .ts laden, Ordner über ihre index.ts.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(spec, ctx, next) {
    if (!spec.startsWith('.') || /\.\w+$/.test(spec)) return next(spec, ctx);
    return next(existsSync(new URL(`${spec}.ts`, ctx.parentURL)) ? `${spec}.ts` : `${spec}/index.ts`, ctx);
  },
});
