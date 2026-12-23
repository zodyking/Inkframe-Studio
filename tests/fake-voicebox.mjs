// The few calls of Voicebox a spoken line makes, for tests that replace fetch.
export function fakeVoicebox(lines, wav) {
  const json = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } }), profiles = [];
  return (path, body, method = 'GET') => {
    if (path === '/health') return json({ status: 'healthy' });
    if (path === '/models/status') return json({ models: [{ model_name: 'kokoro', downloaded: true }] });
    if (path === '/profiles' && method === 'POST') { const p = { id: `p${profiles.length}`, sample_count: 0, ...body }; profiles.push(p); return json(p); }
    if (path === '/profiles') return json(profiles);
    if (path === '/generate') { const p = profiles.find((x) => x.id === body.profile_id); lines.push({ ...body, voice: `${p.preset_engine}:${p.preset_voice_id}` }); return json({ id: `g${lines.length}` }); }
    if (path.startsWith('/history/')) return json({ status: 'completed' });
    if (path.startsWith('/audio/')) return wav();
    return json({});
  };
}
