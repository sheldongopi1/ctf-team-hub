import { HttpInterceptorFn } from '@angular/common/http';
import { readStored } from './browser-storage';

/** Where the page keeps "I am"; the same key as ME_KEY in app.ts. */
const ME_KEY = 'ctfhub.me';

/**
 * Tells the server who makes a change, for the activity log. Only a label, not a login. Read at
 * every request, because "I am" can change while the page is open.
 */
export const actorInterceptor: HttpInterceptorFn = (req, next) => {
  const me =
    req.method !== 'GET' && req.url.startsWith('/api/') ? readStored('local', ME_KEY) : null;
  // Encoded, because a header cannot safely hold a name like "René".
  return next(me ? req.clone({ setHeaders: { 'X-Hub-Player': encodeURIComponent(me) } }) : req);
};
