const defaultBackend = 'https://learnproof-pilot-hjw.dreamymug4.chatgpt.site';
function backendOrigin() {
  const url = new URL(process.env.LEARNPROOF_BACKEND_URL ?? defaultBackend);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Backend must be an HTTPS origin.');
  }
  return url.origin;
}
const routes = new Map([['/api/action', 'POST'], ['/api/state', 'GET'], ['/api/export', 'GET'], ['/api/material', 'POST']]);
const error = (message, status) => Response.json({error:message}, {status,headers:{'Cache-Control':'no-store'}});
export async function gateway(req, transport = fetch) {
  const url = new URL(req.url);
  if (!routes.has(url.pathname)) return error('Not found.', 404);
  if (routes.get(url.pathname) !== req.method) return error('Method not allowed.',405);
  let backend;
  try { backend = backendOrigin(); }
  catch { return error('Learning service configuration is unavailable.',503); }
  const headers = new Headers();
  // Only LearnProof session cookies cross the server boundary.
  const cookies = (req.headers.get('cookie') || '').split(';').map(s=>s.trim()).filter(s=>/^(lp|lp_demo_staff)=/.test(s)).join('; ');
  if (cookies) headers.set('cookie', cookies);
  let body;
  if(req.method === 'POST') {
    const origin = req.headers.get('origin');
    const publicOrigin = `${req.headers.get('x-forwarded-proto') || url.protocol.slice(0,-1)}://${req.headers.get('host') || url.host}`;
    if ((origin && origin !== publicOrigin) || req.headers.get('sec-fetch-site') === 'cross-site') return error('Cross-origin request rejected.',403);
    if (!req.headers.get('content-type')?.startsWith('application/json')) return error('JSON required',415);
    body = await req.text();
    if(new TextEncoder().encode(body).length > (url.pathname === "/api/material" ? 400000 : 64000)) return error('Request too large',413);
    headers.set('content-type','application/json');
    // CSRF is checked above at the visitor's origin before addressing the backend.
    headers.set('origin', backend);
  }
  try {
    const response = await transport(backend + url.pathname + url.search, {method:req.method,headers,body,cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(110000)});
    if(response.status >= 300 && response.status < 400) return error('Backend unavailable.',502);
    const outgoing = new Headers({'Cache-Control':'no-store'});
    for(const name of ['content-type','content-disposition']) if(response.headers.has(name)) outgoing.set(name,response.headers.get(name));
    for(const cookie of response.headers.getSetCookie()) if(/^(lp|lp_demo_staff)=/.test(cookie)) outgoing.append('set-cookie',cookie);
    return new Response(response.body,{status:response.status,headers:outgoing});
  } catch { return error('Unable to reach the learning service. Please retry.',502); }
}
