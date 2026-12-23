// Without an image service, the prompt goes to the clipboard (with its reference picture) for use in ChatGPT.
import { api, assetUrl } from './api.js';

async function copyWithImage(text, url) {
  let png = await (await fetch(url)).blob();
  if (png.type !== 'image/png') {
    const bmp = await createImageBitmap(png), c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'image/png': png })]);
}

// Force a transparent, trimmed PNG for character art (generated or imported).

// Returns what to tell the user.
export async function copyPrompt(sid, body, data, views = data?.views || []) {
  const job = await api.post(`/series/${sid}/image/preview`, body);
  const ids = (job.refs || []).map((x) => x.asset || x), ref = ids[0];
  const withImage = ref && (await copyWithImage(job.prompt, assetUrl(ref)).then(() => true, () => false));
  if (!withImage) await navigator.clipboard.writeText(job.prompt);
  const like = data?.likeness?.some((x) => x?.asset === ref), what = like ? 'likeness' : views.find((v) => v.asset === ref)?.slot || 'reference';
  // The clipboard holds one picture; a uniform's own picture is the second.
  if (withImage && ids[1]) return `Prompt and ${what} image copied. Attach the ${job.refs[1].note ? 'emblem' : 'uniform'} image too.`;
  return withImage ? `Prompt and ${what} ${like ? 'photo' : 'image'} copied` : ref ? `Prompt copied. Attach the ${what} ${like ? 'photo' : 'view'}.` : 'Prompt copied to clipboard';
}
