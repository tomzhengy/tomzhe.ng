// health.tomzhe.ng. the pages and the api are built and hosted by the tomzhe-ng
// pages project; this worker gives them their own host with short paths, and sends
// the old tomzhe.ng/health links here. it also runs the health sync. ORIGIN is the pages host to read from.
const HOST = 'health.tomzhe.ng';
const MAIN = 'https://tomzhe.ng';
const API = 'https://tomzhe-ng.pages.dev';
// short path here -> path on the pages project. the .txt files are next's page data.
const PAGES = {
  '/': '/health',
  '/index.txt': '/health.txt',
  '/biomarkers': '/health/biomarkers',
  '/biomarkers.txt': '/health/biomarkers.txt',
};
const ASSETS = /^\/(_next|sketch|fonts)\/|^\/[^/]+\.(svg|webp|ico|txt)$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/+$/, '$1');

    // /health and /health/... are the old paths, on either host
    if (path === '/health' || path.startsWith('/health/')) {
      if (!path.endsWith('.txt')) {
        return Response.redirect(`https://${HOST}${path.slice('/health'.length) || '/'}${url.search}`, 301);
      }
    }
    if (url.hostname !== HOST) return fetch(request);

    let target;
    if (/^\/api\/(health|auth|biomarkers)(\/|$)/.test(path)) target = API + path;
    else if (PAGES[path]) target = env.ORIGIN + PAGES[path];
    else if (ASSETS.test(path) || path.startsWith('/health/')) target = env.ORIGIN + path;
    else return Response.redirect(MAIN + path + url.search, 302);

    const headers = new Headers(request.headers);
    headers.delete('host');
    const upstream = await fetch(target + url.search, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
    });
    const response = new Response(upstream.body, upstream);
    // pages marks branch builds as noindex. that is about the build host, not this one.
    response.headers.delete('x-robots-tag');
    return response;
  },

  // the sync runs on the pages project, which holds the whoop, withings and
  // openrouter keys. throwing marks the run as failed in the cloudflare dashboard.
  async scheduled() {
    const response = await fetch(API + '/api/health/sync', { method: 'POST' });
    if (!response.ok) throw new Error('health sync returned ' + response.status);
    const { state, message, cycle, trend } = await response.json();
    if (state !== 'ok') throw new Error('health sync failed: ' + message);
    console.log({ synced: cycle?.start, days: trend.length });
    if (message) throw new Error('health sync finished with ' + message);
  },
};
