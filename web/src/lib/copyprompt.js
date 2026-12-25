// Without an image service, the prompt goes to the clipboard (with its reference picture) for use in ChatGPT.
import { api, assetUrl } from './api.js';

export async function copyWithImage(text, url) {
  let png = await (await fetch(url)).blob();
  if (png.type !== 'image/png') {
    const bmp = await createImageBitmap(png), c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'image/png': png })]);
}

// Returns what to tell the user.
export async function copyPrompt(sid, body, data, views = data?.views || []) {
  const job = await api.post(`/series/${sid}/image/preview`, body);
  // The clipboard holds one picture. The style sample takes it only when nothing drawn already carries the look.
  const all = job.refs || [], refs = all.filter((x) => !x.style), style = !refs.length && all.find((x) => x.style);
  if (style) {
    const text = `${job.prompt}\nThe attached image is ${style.note}.`;
    if (await copyWithImage(text, assetUrl(style.asset)).then(() => true, () => false)) return 'Prompt and style sample copied';
    await navigator.clipboard.writeText(text); return 'Prompt copied. Attach the style sample.';
  }
  const ids = refs.map((x) => x.asset || x), ref = ids[0];
  const withImage = ref && (await copyWithImage(job.prompt, assetUrl(ref)).then(() => true, () => false));
  if (!withImage) await navigator.clipboard.writeText(job.prompt);
  const like = data?.likeness?.some((x) => x?.asset === ref), what = like ? 'likeness' : views.find((v) => v.asset === ref)?.slot || 'reference';
  // The clipboard holds one picture; a uniform's own picture is the second.
  if (withImage && ids[1]) return `Prompt and ${what} image copied. Attach the ${refs[1].note ? 'emblem' : 'uniform'} image too.`;
  return withImage ? `Prompt and ${what} ${like ? 'photo' : 'image'} copied` : ref ? `Prompt copied. Attach the ${what} ${like ? 'photo' : 'view'}.` : 'Prompt copied to clipboard';
}

// The same for one panel or shot, with the drawing it has to agree with most.
export async function copyShot(sid, { id, frame, frameId, prompt }) {
  const job = await api.post(`/series/${sid}/image/preview`, { id, frame, frameId }), all = (job.refs || []).filter((x) => x.asset);
  const ref = all.find((x) => !x.style) || all[0], text = [prompt || job.prompt, ref?.note && `The attached image is ${ref.note}.`].filter(Boolean).join('\n');
  if (ref && (await copyWithImage(text, assetUrl(ref.asset)).then(() => true, () => false))) return 'Prompt and reference copied. Paste them into ChatGPT.';
  await navigator.clipboard.writeText(prompt || job.prompt);
  return 'Prompt copied. Paste it into ChatGPT.';
}
