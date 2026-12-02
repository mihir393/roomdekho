/**
 * Cloudflare Pages Function: serves the whole API under /api/* on the same domain as the site,
 * so the refresh cookie is first-party. Configuration comes from the Pages project's
 * environment variables and secrets (see README → Deploy).
 */
import { createApp } from '../../server/src/app.js';

const app = createApp();

export const onRequest = (context) => app.fetch(context.request, context.env, context);
