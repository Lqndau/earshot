// Reads the song list of one public Spotify playlist or album.
// Browsers can't do this themselves, so the page asks /api/playlist/<kind>/<id>.
// The PC version (server.mjs) uses readSpotify too.
const tidy = s => String(s || '').replace(/\u00a0/g, ' ').trim();
// "Faith - 2011 Remaster" is still just "Faith" to someone guessing.
const cleanTitle = s => tidy(s).replace(/\s+-\s+[^-]*\b(remaster(ed)?|mono|stereo|single version|radio edit|album version)\b.*$/i, '') || tidy(s);

export async function readSpotify(kind, id) {
  const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('Spotify couldn’t find that playlist. Check the link, and that the playlist is public.');
  const data = (await res.text()).match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  const entity = data && JSON.parse(data[1])?.props?.pageProps?.state?.data?.entity;
  if (!entity?.trackList) throw new Error('Spotify didn’t share that playlist. Make sure it’s public.');
  const tracks = entity.trackList.filter(t => t.audioPreview?.url).map(t => ({
    id: t.uri.split(':').pop(), title: cleanTitle(t.title), artist: tidy(t.subtitle) || tidy(entity.subtitle), url: t.audioPreview.url
  }));
  if (!tracks.length) throw new Error('None of the songs in that playlist have a preview clip.');
  return { id, kind, name: tidy(entity.title || entity.name), total: entity.trackList.length, tracks, read: Date.now() };
}

export default async req => {
  const reply = (status, body, cache) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache || 'no-store' }
  });
  const link = new URL(req.url).pathname.match(/^\/api\/playlist\/(playlist|album)\/([A-Za-z0-9]{22})$/);
  if (!link) return reply(400, { error: 'That doesn’t look like a Spotify playlist link.' });
  try { return reply(200, await readSpotify(link[1], link[2]), 'public, max-age=300, s-maxage=3600'); }
  catch (e) {
    const offline = e.name === 'TimeoutError' || e.message === 'fetch failed';
    return reply(502, { error: offline ? 'Couldn’t reach Spotify. Try again in a moment.' : e.message });
  }
};
export const config = { path: '/api/playlist/:kind/:id', method: 'GET' };
