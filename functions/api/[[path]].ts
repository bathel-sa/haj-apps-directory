/**
 * Previews only: the API answers browsers on hajapps.org alone, so a preview page reads through here.
 * It never writes: a rating sent from a preview gets a sample answer and is not stored.
 */
export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const { hostname, pathname, search } = new URL(request.url);
  if (!hostname.endsWith('.pages.dev') || !/^\/api\/(apps|articles|categories|feedback|home|search)\//.test(pathname)) {
    return new Response(null, { status: 404 });
  }
  if (request.method === 'GET') {
    return fetch(`https://api.hajapps.org${pathname}${search}`, { headers: { accept: 'application/json' } });
  }
  const body: { app?: string } = await request.json().catch(() => ({}));
  return Response.json(
    pathname.includes('/polls/')
      ? { total: 1, options: [{ app: body.app, percent: 100 }] }
      : { count: 1, average: null, tags: [] },
  );
};
