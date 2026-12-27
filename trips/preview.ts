// shows the live boards with the local sketch files on top: bun trips/preview.ts
// only reads pass through, so trying things here cannot change the shared bookmarks.
const live = 'https://trips.tomzhe.ng';
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT || 4180),
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    if (request.method !== 'GET') return new Response('Preview is read only', { status: 405 });
    if (pathname.startsWith('/sketch/')) {
      const file = Bun.file(import.meta.dir + pathname);
      return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 });
    }
    const page = await fetch(live + pathname + search);
    const type = page.headers.get('content-type') || '';
    if (!type.startsWith('text/html')) return new Response(page.body, { status: page.status, headers: { 'content-type': type } });
    const html = (await page.text())
      .replace('</head>', '<link rel="stylesheet" href="/sketch/sketch.css">\n</head>')
      .replace('</body>', '<script src="/sketch/sketch.js"></script>\n</body>');
    return new Response(html, { status: page.status, headers: { 'content-type': type } });
  },
});
console.log(`http://localhost:${server.port}`);
