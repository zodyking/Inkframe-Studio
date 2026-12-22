// Formatted writing, kept as plain text with light marks so every writer, search and rename still reads it:
// **bold**, *italic*, ~~strike~~, <u>underline</u>, # headings, - and 1. lists, > quotes, --- dividers.
// toDoc / fromDoc translate between that text and the editor's document. Text nobody formatted comes back unchanged.

const MARKS = [['strong', '**', '**'], ['em', '*', '*'], ['strike', '~~', '~~'], ['underline', '<u>', '</u>']];
const SPECIAL = /[*~\\#>]|<u>|^\s*(-|\d+[.)])\s|^---$/m;
const names = (n) => (n.marks || []).map((m) => m.type);
const node = (text, marks) => ({ type: 'text', text, ...(marks.length ? { marks: MARKS.filter(([t]) => marks.includes(t)).map(([type]) => ({ type })) } : {}) });
const push = (out, text, marks) => {
  if (!text) return;
  const last = out.at(-1);
  if (last?.type === 'text' && names(last).join() === names(node('x', marks)).join()) last.text += text;
  else out.push(node(text, marks));
};

// One line of text into marked runs. An opening mark with no matching end is just a character.
function parseLine(s) {
  const run = (i, marks, close) => {
    const out = [];
    while (i < s.length) {
      if (close && s.startsWith(close, i) && i > 0 && !/\s/.test(s[i - 1])) return { out, i: i + close.length };
      if (s[i] === '\\' && /[\\*~<]/.test(s[i + 1] || '')) { push(out, s[i + 1], marks); i += 2; continue; }
      const m = MARKS.find(([t, open]) => !marks.includes(t) && s.startsWith(open, i) && !/\s/.test(s[i + open.length] ?? ' ') && s.includes(MARKS.find((x) => x[0] === t)[2], i + open.length + 1));
      const inner = m && run(i + m[1].length, [...marks, m[0]], m[2]);
      if (inner?.out.length) { for (const n of inner.out) push(out, n.text, names(n)); i = inner.i; continue; }
      push(out, s[i], marks); i++;
    }
    return close ? null : { out, i };
  };
  return run(0, [], '').out;
}
const inline = (lines) => lines.flatMap((l, i) => [...(i ? [{ type: 'hard_break' }] : []), ...parseLine(l)]);
export const toInline = (text) => inline(String(text ?? '').split('\n'));

// Marks never start or end on a space, so they can always be read back.
function tidy(nodes) {
  const out = [], shared = (n, x) => (x?.type === 'text' ? names(n).filter((m) => names(x).includes(m)) : []);
  nodes.forEach((n, i) => {
    if (n.type !== 'text') return out.push(n);
    const [, a, b, c] = n.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    push(out, a, shared(n, nodes[i - 1])); push(out, b, names(n)); push(out, c, shared(n, nodes[i + 1]));
  });
  return out;
}
function printRun(nodes, escape) {
  let out = '', open = [];
  const to = (want) => {
    let k = 0; while (k < open.length && open[k] === want[k]) k++;
    for (const t of open.slice(k).reverse()) out += MARKS.find((m) => m[0] === t)[2];
    for (const t of want.slice(k)) out += MARKS.find((m) => m[0] === t)[1];
    open = want;
  };
  for (const n of nodes) {
    if (n.type === 'hard_break') { to([]); out += '\n'; continue; }
    to(names(node('x', names(n)))); out += escape ? n.text.replace(/[\\*~<]/g, '\\$&') : n.text;
  }
  to([]);
  return out;
}
export function fromInline(nodes = []) {
  const clean = tidy(nodes.map((n) => (n.type === 'text' ? n : { type: 'hard_break' }))), s = printRun(clean, false);
  // Typed characters that would read as formatting are escaped, only then.
  return !SPECIAL.test(s) || JSON.stringify(toInline(s)) === JSON.stringify(clean) ? s : printRun(clean, true);
}

const ITEM = /^( *)(?:([-*])|(\d{1,4})[.)]) (.*)$/;
const kindOf = (l) => (/^#{1,3} \S/.test(l) ? 'heading' : /^ {0,1}(?:[-*]|\d{1,4}[.)]) \S/.test(l) ? 'list' : /^>( |$)/.test(l) ? 'quote' : /^---$/.test(l) ? 'rule' : 'para');
const para = (lines) => { const content = inline(lines); return { type: 'paragraph', ...(content.length ? { content } : {}) }; };

function lists(lines) {
  const items = [];
  for (const l of lines) {
    const m = l.match(ITEM);
    if (m) items.push({ depth: Math.floor(m[1].length / 2), type: m[2] ? 'bullet_list' : 'ordered_list', n: +m[3] || 1, lines: [m[4]] });
    else items.at(-1).lines.push(l.trim());
  }
  const build = (i, depth) => {
    const out = [];
    while (i < items.length && items[i].depth >= depth) {
      const { type, n } = items[i], list = { type, ...(type === 'ordered_list' ? { attrs: { order: n } } : {}), content: [] };
      while (i < items.length && items[i].depth >= depth && items[i].type === type) {
        const item = { type: 'list_item', content: [para(items[i].lines)] };
        const own = items[i].depth; i++;
        if (i < items.length && items[i].depth > own) { const sub = build(i, own + 1); item.content.push(...sub.out); i = sub.i; }
        list.content.push(item);
      }
      out.push(list);
    }
    return { out, i };
  };
  return build(0, 0).out;
}

export function toDoc(text) {
  const content = [];
  for (const chunk of String(text ?? '').split('\n\n')) {
    let group = [], kind = '';
    const flush = () => {
      if (!group.length) return;
      if (kind === 'list') content.push(...lists(group));
      else if (kind === 'quote') content.push({ type: 'blockquote', content: group.map((l) => l.replace(/^> ?/, '')).join('\n').split('\n\n').map((p) => para(p.split('\n'))) });
      else content.push(para(group.map((l, i) => (i ? l : l.replace(/^\\(?=[#>\-*\d])(?!\*)/, '')))));
      group = [];
    };
    for (const l of chunk.split('\n')) {
      const k = kindOf(l);
      if (kind === 'list' && group.length && k === 'para' && /^ {2}/.test(l)) { group.push(l); continue; }
      if (kind === 'list' && group.length && ITEM.test(l)) { group.push(l); continue; }
      if (k === 'heading' || k === 'rule') {
        flush(); kind = '';
        content.push(k === 'rule' ? { type: 'horizontal_rule' } : { type: 'heading', attrs: { level: l.match(/^#+/)[0].length }, content: parseLine(l.replace(/^#+ /, '')) });
        continue;
      }
      if (k !== kind) { flush(); kind = k; }
      group.push(l);
    }
    flush();
  }
  return { type: 'doc', content };
}

function printBlock(b) {
  if (b.type === 'heading') return `${'#'.repeat(b.attrs?.level || 1)} ${fromInline(b.content).replace(/\n/g, ' ')}`;
  if (b.type === 'horizontal_rule') return '---';
  if (b.type === 'blockquote') return b.content.map((p) => fromInline(p.content).split('\n').map((l) => `> ${l}`.trimEnd()).join('\n')).join('\n>\n');
  if (b.type === 'bullet_list' || b.type === 'ordered_list') return b.content.map((it, i) => {
    const [p, ...rest] = it.content, mark = b.type === 'bullet_list' ? '-' : `${(b.attrs?.order || 1) + i}.`;
    return [`${mark} ${fromInline(p.content).replace(/\n/g, '\n  ')}`, ...rest.map((x) => printBlock(x).replace(/^/gm, '  '))].join('\n');
  }).join('\n');
  const s = fromInline(b.content);
  return kindOf(s.split('\n')[0]) === 'para' ? s : `\\${s}`;
}
export const fromDoc = (doc) => (doc?.content || []).filter((b) => b.type !== 'heading' || b.content?.length).map(printBlock).join('\n\n').replace(/\n+$/, '');

// The words alone, for lists, previews and anything read aloud.
const bare = (nodes = []) => nodes.map((n) => (n.type === 'text' ? n.text : '\n')).join('');
export const plainLine = (text) => { const s = String(text ?? ''); return /[*~\\]|<u>/.test(s) ? bare(toInline(s)) : s; };
export function plain(text) {
  const s = String(text ?? '');
  if (!SPECIAL.test(s)) return s;
  const read = (b) => (b.type === 'horizontal_rule' ? '' : /list$/.test(b.type) ? b.content.map((it) => it.content.map(read).join('\n')).join('\n') : b.type === 'blockquote' ? b.content.map(read).join('\n') : bare(b.content));
  return toDoc(s).content.map(read).filter((x, i, a) => x || a.length === 1).join('\n\n');
}

// ---------- Scripts ----------
// A script is one page to write on: scene headings, a line on what happens, then action, dialogue and sound.
// Saved scenes and beats keep their ids and every field the page doesn't show.
export const SPOKEN = ['line', 'thought'];
const some = (nodes) => (nodes.length ? { content: nodes } : {});
export function scriptToDoc(scenes) {
  return { type: 'doc', content: (scenes || []).flatMap((s) => {
    const { beats, ...data } = s;
    const list = beats?.length ? beats : [{ kind: 'action', text: '' }];
    return [
      { type: 'scene', attrs: { id: s.id || '', location: s.location || '', time: s.time || '', data }, ...some(s.heading ? [{ type: 'text', text: String(s.heading).replace(/\s*\n\s*/g, ' ') }] : []) },
      { type: 'gist', ...some(toInline(s.summary)) },
      ...list.map((b) => ({ type: 'beat', attrs: { id: b.id || '', kind: b.kind || 'action', speaker: b.speaker || '', direction: b.direction || '', data: b }, ...some(toInline(b.text)) })),
    ];
  }) };
}
export function docToScript(doc) {
  const scenes = [];
  // A field that was never there stays away while it is blank, so undoing an edit gives back the very same script.
  const put = (o, k, v) => { if (v || (k in o && o[k] !== v)) o[k] = v || (typeof o[k] === 'string' ? '' : o[k]); };
  for (const n of doc.content || []) {
    const text = n.type === 'scene' ? bare(n.content) : fromInline(n.content);
    if (n.type === 'scene') {
      const s = { ...(n.attrs.data || {}), id: n.attrs.id };
      put(s, 'heading', text); put(s, 'location', n.attrs.location); put(s, 'time', n.attrs.time); put(s, 'summary', '');
      scenes.push({ ...s, beats: [], _sum: [] });
    } else if (n.type === 'gist') { if (text) scenes.at(-1)._sum.push(text); }
    else {
      const b = { ...(n.attrs.data || {}), id: n.attrs.id, kind: n.attrs.kind };
      put(b, 'speaker', n.attrs.speaker); put(b, 'text', text); put(b, 'direction', n.attrs.direction);
      // An empty line is only somewhere to type.
      if (text.trim() || b.speaker) scenes.at(-1).beats.push({ ...b, text });
    }
  }
  const out = scenes.map(({ _sum, ...s }) => { const sum = _sum.join('\n\n'); return sum || 'summary' in s ? { ...s, summary: sum } : s; });
  return out.length === 1 && !out[0].beats.length && !out[0].heading && !out[0].summary && !out[0].location && !out[0].time ? [] : out;
}

// Pasted text into beats: scene headings, "Name: words" and everything else as action.
export function readScript(text, speakers = []) {
  const who = (n) => speakers.find((s) => s.names.some((x) => x.toLowerCase() === n.trim().toLowerCase()));
  return String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (/^(INT|EXT|INT\/EXT|I\/E)[.\s]/.test(l) || /^#{1,3} /.test(l) || /^scene \d+\b/i.test(l)) return { type: 'scene', attrs: { id: '' }, ...some([{ type: 'text', text: l.replace(/^#+ /, '') }]) };
    const m = l.match(/^([^:()]{1,40}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/), s = m && who(m[1]);
    if (s) return { type: 'beat', attrs: { id: '', kind: /think/i.test(m[2] || '') ? 'thought' : 'line', speaker: s.id, direction: /think/i.test(m[2] || '') ? '' : m[2] || '' }, ...some(toInline(m[3].replace(/^["“](.*)["”]$/, '$1'))) };
    const k = l.match(/^\[(action|caption|sfx|music|transition)\]\s*(.*)$/i);
    return { type: 'beat', attrs: { id: '', kind: k ? k[1].toLowerCase() : 'action' }, ...some(toInline(k ? k[2] : l)) };
  });
}
