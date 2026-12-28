/**
 * Previews only: the API answers browsers on hajapps.org alone, so a preview page reads through here.
 */
export const onRequestGet = ({ request }: { request: Request }): Promise<Response> | Response => {
  const { hostname, pathname, search } = new URL(request.url);
  if (!hostname.endsWith('.pages.dev') || !/^\/api\/(apps|categories|home|search)\//.test(pathname)) {
    return new Response(null, { status: 404 });
  }
  return fetch(`https://api.hajapps.org${pathname}${search}`, { headers: { accept: 'application/json' } });
};
