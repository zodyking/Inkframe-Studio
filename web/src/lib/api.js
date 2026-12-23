export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
async function req(method, url, body, way) {
  const r = await fetch('/api' + url, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(way ? { 'x-guard-way': way } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(data?.error || `Request failed (${r.status})`, r.status, data);
  return data;
}
export const api = {
  get: (u) => req('GET', u), post: (u, b = {}, way) => req('POST', u, b, way), put: (u, b, way) => req('PUT', u, b, way), del: (u, way) => req('DELETE', u, undefined, way),
  async upload(sid, file) {
    const r = await fetch(`/api/series/${sid}/assets`, { method: 'POST', headers: { 'content-type': file.type, 'x-name': encodeURIComponent(file.name || 'file') }, body: file });
    const d = await r.json(); if (!r.ok) throw new ApiError(d.error, r.status); return d;
  },
  async stream(url, body, onEvent, signal) {
    const r = await fetch('/api' + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6))); }
    }
  },
};
export const assetUrl = (id) => (id ? `/api/assets/${id?.asset || id}` : '');
