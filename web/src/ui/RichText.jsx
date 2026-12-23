// The writing surface of the Story page: formatted prose, and scripts made of scenes, action and dialogue.
// It edits the text the studio already stores (shared/rich.js), so nothing here has its own copy.
import './richtext.css';
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Schema, Slice, Fragment as Frag } from 'prosemirror-model';
import { EditorState, Plugin, PluginKey, TextSelection, Selection } from 'prosemirror-state';
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view';
import { baseKeymap, toggleMark, setBlockType, wrapIn, lift, chainCommands, exitCode } from 'prosemirror-commands';
import { history, undo, redo, undoDepth, redoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule } from 'prosemirror-inputrules';
import { splitListItem, liftListItem, sinkListItem, wrapInList } from 'prosemirror-schema-list';
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Quote, Minus, Undo2, Redo2, Heading1, Heading2, Heading3, Pilcrow, ChevronDown, Clapperboard, MessageCircle, Cloud, Captions, AudioLines, Music, Shuffle, PersonStanding, Wand2, ArrowUp, ArrowDown, Trash2, AlignLeft } from 'lucide-react';
import { toDoc, fromDoc, scriptToDoc, docToScript, readScript, SPOKEN } from '@shared/rich.js';
import { BEAT_KINDS } from '@shared/schema.js';
import { asExtra, extraLabel } from '@shared/filler.js';
import { useStudio } from '../lib/store.jsx';
import { useMarker, markClass } from '../lib/marks.js';
import { Menu, Picker, useMenu } from './kit.jsx';
import { tokenAt, useSlash } from './Slash.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
const mac = /Mac/.test(navigator.platform), key = (k) => (mac ? '⌘' : 'Ctrl ') + k;

// ---------- Document types ----------
const br = { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' };
const marks = {
  strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (n) => n.style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v) && null }], toDOM: () => ['strong', 0] },
  em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
  strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { style: 'text-decoration=line-through' }], toDOM: () => ['s', 0] },
  underline: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }], toDOM: () => ['u', 0] },
};
const prose = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: { attrs: { level: { default: 1 } }, content: 'inline*', group: 'block', defining: true, parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: 'h' + level, attrs: { level: Math.min(3, level) } })), toDOM: (n) => ['h' + n.attrs.level, 0] },
    blockquote: { content: 'paragraph+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    bullet_list: { content: 'list_item+', group: 'block list', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
    ordered_list: { attrs: { order: { default: 1 } }, content: 'list_item+', group: 'block list', parseDOM: [{ tag: 'ol', getAttrs: (n) => ({ order: n.start || 1 }) }], toDOM: (n) => ['ol', { start: n.attrs.order }, 0] },
    list_item: { content: 'paragraph list*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    text: { group: 'inline' }, hard_break: br,
  }, marks,
});
const script = new Schema({
  nodes: {
    doc: { content: 'scene (scene | gist | beat)*' },
    beat: { attrs: { id: { default: '' }, kind: { default: 'action' }, speaker: { default: '' }, direction: { default: '' }, data: { default: null } }, content: 'inline*', defining: true,
      parseDOM: [{ tag: 'div[data-beat]', contentElement: 'p', getAttrs: (n) => ({ kind: n.dataset.beat, speaker: n.dataset.speaker || '', direction: n.dataset.direction || '' }) }, { tag: 'p' }, { tag: 'li' }],
      toDOM: (n) => ['div', { 'data-beat': n.attrs.kind, 'data-speaker': n.attrs.speaker, 'data-direction': n.attrs.direction }, ['p', 0]] },
    scene: { attrs: { id: { default: '' }, location: { default: '' }, time: { default: '' }, data: { default: null } }, content: 'text*', marks: '', defining: true,
      parseDOM: [{ tag: 'h1,h2,h3', getAttrs: (n) => ({ location: n.dataset.location || '', time: n.dataset.time || '' }) }], toDOM: (n) => ['h2', { 'data-location': n.attrs.location, 'data-time': n.attrs.time }, 0] },
    gist: { content: 'inline*', defining: true, parseDOM: [{ tag: 'div[data-gist]' }], toDOM: () => ['div', { 'data-gist': '1' }, 0] },
    text: { group: 'inline' }, hard_break: br,
  }, marks,
});

// ---------- Editor core ----------
// The document follows `value` from outside (AI drafts, renames, undo elsewhere) by changing only what differs,
// so the caret and the undo steps stay.
// Names of characters, places, items… stand out. Only a look: the text itself stays plain.
const NAMES = new PluginKey('names');
const names = (mark) => {
  const draw = (doc) => {
    const out = [];
    doc.descendants((n, pos) => { if (!n.isTextblock) return true; for (const h of mark.current(n.textBetween(0, n.content.size, undefined, '\n'))) out.push(Decoration.inline(pos + 1 + h.from, pos + 1 + h.to, { class: markClass(h.m), 'data-nm': h.m.key })); return false; });
    return DecorationSet.create(doc, out);
  };
  return new Plugin({ key: NAMES, state: { init: (_, s) => draw(s.doc), apply: (tr, set) => (tr.docChanged || tr.getMeta(NAMES) ? draw(tr.doc) : set) }, props: { decorations: (s) => NAMES.getState(s) } });
};
// Puts a name where the writing stopped, or at the end if nobody has written yet.
const insertName = (view, name, used) => {
  if (!view) return;
  const st = view.state, sel = used ? st.selection : Selection.atEnd(st.doc), $f = sel.$from, before = $f.parent.textBetween(0, $f.parentOffset, undefined, '\n').slice(-1), after = $f.parent.textBetween($f.parentOffset, $f.parent.content.size, undefined, '\n')[0];
  view.dispatch(st.tr.insertText(`${before && /\S/.test(before) ? ' ' : ''}${name}${after && /[\s.,!?;:)]/.test(after) ? '' : ' '}`, sel.from, sel.to).scrollIntoView()); view.focus();
};

function useDoc({ schema, parse, print, value, onChange, plugins, nodeViews, props = {} }) {
  const host = useRef(), view = useRef(null), sent = useRef([]), used = useRef(false), cb = useRef(); cb.current = { onChange, props };
  const [, tick] = useState(0), found = useMarker(), mark = useRef(found); mark.current = found;
  const read = (v) => schema.nodeFromJSON(parse(v));
  const fresh = (v) => { try { return read(v); } catch (e) { console.error(e); return schema.topNodeType.createAndFill(); } };
  const stamp = (v) => JSON.stringify(v ?? '');
  useLayoutEffect(() => {
    sent.current = [stamp(value)];
    const v = new EditorView(host.current, {
      state: EditorState.create({ doc: fresh(value), plugins: [...plugins, names(mark)] }), nodeViews,
      attributes: () => cb.current.props.attributes || {},
      handleKeyDown: (_, e) => cb.current.props.onKey?.(e) || false,
      handleTextInput: (vw, from, to, text) => cb.current.props.onText?.(vw, from, to, text) || false,
      handleDOMEvents: { focus: () => { used.current = true; return false; }, blur: () => { cb.current.props.onBlur?.(); return false; } },
      clipboardTextParser: (t) => { const list = cb.current.props.paste?.(t); if (!list?.length) return Slice.empty; const f = Frag.from(list.map((n) => schema.nodeFromJSON(n))); const open = list.length === 1 && f.firstChild.isTextblock ? 1 : 0; return new Slice(f, open, open); },
      dispatchTransaction(tr) {
        const was = v.state; v.updateState(was.apply(tr));
        if (v.state.doc !== was.doc && !tr.getMeta('outside')) {
          const out = print(v.state.doc.toJSON()), s = stamp(out);
          if (s !== sent.current.at(-1)) { sent.current = [...sent.current.slice(-30), s]; cb.current.onChange(out); }
        }
        tick((n) => n + 1);
      },
    });
    view.current = v; tick((n) => n + 1);
    return () => { view.current = null; v.destroy(); };
  }, []);
  useLayoutEffect(() => {
    const v = view.current, s = stamp(value); if (!v || sent.current.includes(s)) return;
    sent.current = [s];
    const next = fresh(value), a = next.content.findDiffStart(v.state.doc.content); if (a == null) return;
    let { a: end, b: endOld } = next.content.findDiffEnd(v.state.doc.content);
    const over = a - Math.min(end, endOld); if (over > 0) { end += over; endOld += over; }
    let tr;
    try { tr = v.state.tr.replace(a, endOld, next.slice(a, end)); tr.doc.check(); } catch { tr = null; }
    if (!tr?.doc.eq(next)) tr = v.state.tr.replaceWith(0, v.state.doc.content.size, next.content);
    v.dispatch(tr.setMeta('outside', true));
  }, [value]);
  useEffect(() => { const v = view.current; if (v) v.dispatch(v.state.tr.setMeta(NAMES, true)); }, [found]);
  return { host, view: view.current, insert: (name) => insertName(view.current, name, used.current) };
}

// The "/" menu inside a document.
function useDocSlash(view, blocks) {
  const [off, setOff] = useState(false);
  const sel = view?.state.selection, at = sel?.empty && sel.$from.parent.isTextblock ? sel.$from : null;
  const found = at && !off ? tokenAt(at.parent.textBetween(0, at.parentOffset, undefined, '\n')) : null;
  const token = found && { start: at.start() + found.start, q: found.q };
  const mark = token?.start;
  useEffect(() => setOff(false), [mark, view?.state.doc]);
  const cut = () => view.state.tr.delete(token.start, token.start + 1 + token.q.length);
  const own = useMemo(() => blocks.map((b) => ({ ...b, run: () => run.current(b) })), [blocks]);
  const run = useRef(); run.current = (b) => { view.dispatch(cut()); view.focus(); b.run(view); };
  const slash = useSlash({
    token, blocks: own, clear: () => setOff(true), focus: () => view.focus(),
    where: () => { const c = view.coordsAtPos(token.start); return { x: c.left, y: c.top, h: c.bottom - c.top }; },
    insert: (name) => {
      const end = token.start + 1 + token.q.length, $e = view.state.doc.resolve(end), next = $e.parent.textBetween($e.parentOffset, Math.min($e.parent.content.size, $e.parentOffset + 1), undefined, ' ');
      view.dispatch(view.state.tr.insertText(name + (/^[\s.,!?;:)]/.test(next) ? '' : ' '), token.start, end)); view.focus();
    },
  });
  return slash;
}

const active = (state, type) => { const { from, $from, to, empty } = state.selection; return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type); };
const inNode = (state, name) => { const { $from } = state.selection; for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === name) return true; return false; };

function Bar({ view, label, items, tools = [], children }) {
  const m = useMenu(), st = view?.state;
  const press = (fn) => (e) => { e.preventDefault(); if (view) { fn(view.state, view.dispatch, view); view.focus(); } };
  const T = ({ icon: I, title, on, run, off }) => <button type="button" className={on ? 'on' : ''} title={title} aria-label={title} aria-pressed={!!on} disabled={off} onMouseDown={press(run)}><I size={16} /></button>;
  const mk = view?.state.schema.marks;
  return (
    <div className="rt-bar" role="toolbar">
      <button type="button" className="rt-kind" onMouseDown={(e) => e.preventDefault()} onClick={m.open}>{label}<ChevronDown size={14} /></button>
      {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>{items.map((b) => <button key={b.id} onMouseDown={(e) => e.preventDefault()} onClick={() => { m.close(); view.focus(); b.run(view); }}><b.icon size={15} /><span className="sp">{b.label}</span>{b.hint && <span className="mute small">{b.hint}</span>}</button>)}</Menu>}
      <i />
      {mk && <>
        <T icon={Bold} title={`Bold (${key('B')})`} on={active(st, mk.strong)} run={toggleMark(mk.strong)} />
        <T icon={Italic} title={`Italic (${key('I')})`} on={active(st, mk.em)} run={toggleMark(mk.em)} />
        <T icon={Underline} title={`Underline (${key('U')})`} on={active(st, mk.underline)} run={toggleMark(mk.underline)} />
        <T icon={Strikethrough} title="Strikethrough" on={active(st, mk.strike)} run={toggleMark(mk.strike)} />
        {tools.length > 0 && <i />}
        {tools.map((t) => <T key={t.title} {...t} on={t.on?.(st)} />)}
        <i />
        <T icon={Undo2} title={`Undo (${key('Z')})`} run={undo} off={!undoDepth(st)} />
        <T icon={Redo2} title={`Redo (${key('Shift Z')})`} run={redo} off={!redoDepth(st)} />
      </>}
      {children && <><span className="sp" />{children}</>}
    </div>
  );
}
const markKeys = (s) => ({ 'Mod-b': toggleMark(s.marks.strong), 'Mod-i': toggleMark(s.marks.em), 'Mod-u': toggleMark(s.marks.underline), 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo });
const softBreak = (s) => chainCommands(exitCode, (state, dispatch) => { if (!state.selection.$from.parent.type.contentMatch.matchType(s.nodes.hard_break)) return true; dispatch?.(state.tr.replaceSelectionWith(s.nodes.hard_break.create()).scrollIntoView()); return true; });
const markRule = (re, type) => new InputRule(re, (state, m, from, to) => { const lead = m[0].length - m[0].trimStart().length, text = m[1]; return state.tr.replaceWith(from + lead, to, state.schema.text(text, [type.create()])).removeStoredMark(type); });

const markRules = (s) => [markRule(/(?:^|\s)\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, s.marks.strong), markRule(/(?:^|\s)\*([^*\s](?:[^*]*[^*\s])?)\*$/, s.marks.em), markRule(/(?:^|\s)~~([^~\s](?:[^~]*[^~\s])?)~~$/, s.marks.strike)];

// ---------- Prose ----------
const P = prose.nodes;
const toBlock = (type, attrs) => (v) => setBlockType(type, attrs)(v.state, v.dispatch);
const PROSE_BLOCKS = [
  { id: 'p', label: 'Text', icon: Pilcrow, alias: ['paragraph'], run: toBlock(P.paragraph) },
  { id: 'h1', label: 'Title', icon: Heading1, hint: '#', alias: ['heading', 'h1'], run: toBlock(P.heading, { level: 1 }) },
  { id: 'h2', label: 'Heading', icon: Heading2, hint: '##', alias: ['h2'], run: toBlock(P.heading, { level: 2 }) },
  { id: 'h3', label: 'Small heading', icon: Heading3, hint: '###', alias: ['heading', 'h3'], run: toBlock(P.heading, { level: 3 }) },
  { id: 'ul', label: 'Bulleted list', icon: List, hint: '-', alias: ['list', 'bullet'], run: (v) => wrapInList(P.bullet_list)(v.state, v.dispatch) },
  { id: 'ol', label: 'Numbered list', icon: ListOrdered, hint: '1.', alias: ['list'], run: (v) => wrapInList(P.ordered_list)(v.state, v.dispatch) },
  { id: 'q', label: 'Quote', icon: Quote, hint: '>', run: (v) => wrapIn(P.blockquote)(v.state, v.dispatch) },
  { id: 'hr', label: 'Divider', icon: Minus, hint: '---', alias: ['line', 'rule'], run: (v) => { const { $from } = v.state.selection, at = $from.after(1), tr = v.state.tr.insert(at, [P.horizontal_rule.create(), P.paragraph.create()]); v.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView()); } },
];
const flipList = (type) => (state, dispatch, view) => (inNode(state, type.name) ? liftListItem(P.list_item) : wrapInList(type))(state, dispatch, view);
const PROSE_TOOLS = [
  { icon: List, title: 'Bulleted list', on: (s) => inNode(s, 'bullet_list'), run: flipList(P.bullet_list) },
  { icon: ListOrdered, title: 'Numbered list', on: (s) => inNode(s, 'ordered_list'), run: flipList(P.ordered_list) },
  { icon: Quote, title: 'Quote', on: (s) => inNode(s, 'blockquote'), run: (s, d) => (inNode(s, 'blockquote') ? lift(s, d) : wrapIn(P.blockquote)(s, d)) },
];
const holder = (text) => new Plugin({ props: { decorations: (s) => (s.doc.childCount === 1 && s.doc.firstChild.isTextblock && !s.doc.firstChild.content.size ? DecorationSet.create(s.doc, [Decoration.node(0, s.doc.firstChild.nodeSize, { class: 'rt-empty', 'data-ph': text })]) : null) } });

// value: text with light marks (shared/rich.js).
export function RichText({ value, onChange, placeholder = 'Write, or press / to insert', label, short, api, children }) {
  const plugins = useMemo(() => [
    inputRules({ rules: [
      textblockTypeInputRule(/^(#{1,3})\s$/, P.heading, (m) => ({ level: m[1].length })), wrappingInputRule(/^\s*>\s$/, P.blockquote), wrappingInputRule(/^\s*[-*]\s$/, P.bullet_list),
      wrappingInputRule(/^(\d{1,2})\.\s$/, P.ordered_list, (m) => ({ order: +m[1] }), (m, n) => n.childCount + n.attrs.order === +m[1]),
      new InputRule(/^---$/, (state, m, from) => { const $f = state.doc.resolve(from); if ($f.depth !== 1) return null; const at = $f.before(1), tr = state.tr.replaceWith(at, $f.after(1), [P.horizontal_rule.create(), P.paragraph.create()]); return tr.setSelection(TextSelection.create(tr.doc, at + 2)); }),
      ...markRules(prose),
    ] }),
    keymap({ ...markKeys(prose), Enter: splitListItem(P.list_item), 'Shift-Enter': softBreak(prose), Tab: (s, d) => { sinkListItem(P.list_item)(s, d); return inNode(s, 'list_item'); }, 'Shift-Tab': (s, d) => { liftListItem(P.list_item)(s, d); return inNode(s, 'list_item'); } }),
    keymap(baseKeymap), history(), holder(placeholder),
  ], []);
  const slashRef = useRef();
  const { host, view, insert } = useDoc({ schema: prose, parse: toDoc, print: fromDoc, value: value || '', onChange, plugins, props: { attributes: { 'aria-label': label || 'Text', role: 'textbox', 'aria-multiline': 'true' }, onKey: (e) => !slashRef.current.picking && slashRef.current.keys(e), onBlur: () => slashRef.current.left(), paste: (t) => toDoc(t.replace(/\r\n?/g, '\n').trim()).content } });
  const slash = slashRef.current = useDocSlash(view, PROSE_BLOCKS);
  useImperativeHandle(api, () => ({ insert, goto: (i) => { const h = host.current?.querySelectorAll('h1,h2,h3')[i]; h?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }), []);
  const st = view?.state, par = st?.selection.$from.parent;
  const now = par?.type === P.heading ? ['Title', 'Heading', 'Small heading'][par.attrs.level - 1] : 'Text';
  return <div className={'rt' + (short ? ' short' : '')}><Bar view={view} label={now} items={PROSE_BLOCKS} tools={PROSE_TOOLS}>{children}</Bar><div ref={host} className="rt-page" onMouseDown={(e) => { if (e.target === e.currentTarget && view) { e.preventDefault(); view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc))); view.focus(); } }} />{slash.menu}</div>;
}

// ---------- Script ----------
const S = script.nodes;
export const KINDS = { action: ['Action', PersonStanding], line: ['Dialogue', MessageCircle], thought: ['Thought', Cloud], caption: ['Caption', Captions], sfx: ['Sound', AudioLines], music: ['Music', Music], transition: ['Transition', Shuffle] };
const HINT = { action: 'What happens, or / for more', line: 'Line', thought: 'Thought', caption: 'Caption', sfx: 'Sound', music: 'Music', transition: 'Cut to' };
const blockAt = (state) => { const { $from } = state.selection; return $from.depth ? { node: $from.node(1), pos: $from.before(1), $from } : {}; };
const caretIn = (tr, pos) => tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView();
const setKind = (view, kind) => {
  const { node, pos } = blockAt(view.state); if (!node) return null;
  if (node.type === S.beat) { view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...node.attrs, kind })); return pos; }
  const at = pos + node.nodeSize; view.dispatch(caretIn(view.state.tr.insert(at, S.beat.create({ kind })), at)); return at;
};
// From the "/" menu: turn an empty line into the kind, or start a new one after what is written.
const startKind = (view, kind) => {
  const { node, pos } = blockAt(view.state);
  if (node?.type === S.beat && !node.content.size) return setKind(view, kind);
  const at = pos + node.nodeSize; view.dispatch(caretIn(view.state.tr.insert(at, S.beat.create({ kind })), at)); return at;
};
const addScene = (view) => {
  const { node, pos } = blockAt(view.state), empty = node.type === S.beat && !node.content.size && !node.attrs.speaker;
  const at = empty ? pos : pos + node.nodeSize, made = [S.scene.create(), S.gist.create(), S.beat.create()];
  view.dispatch(caretIn(empty ? view.state.tr.replaceWith(pos, pos + node.nodeSize, made) : view.state.tr.insert(at, made), at));
};
const scenesOf = (doc) => { const out = []; doc.forEach((n, pos) => { if (n.type === S.scene) out.push({ from: pos, node: n }); if (out.length) out.at(-1).to = pos + n.nodeSize; }); return out; };

const enter = (state, dispatch) => {
  const { node, pos, $from } = blockAt(state); if (!node) return false;
  const end = pos + node.nodeSize, next = state.doc.nodeAt(end), atEnd = state.selection.empty && $from.parentOffset === node.content.size;
  if (node.type !== S.beat) {
    if (next && next.type !== S.scene && (next.type === S.gist || !next.content.size)) dispatch?.(caretIn(state.tr, end));
    else dispatch?.(caretIn(state.tr.insert(end, S.beat.create()), end));
    return true;
  }
  if (!node.content.size) { if (node.attrs.kind !== 'action') dispatch?.(state.tr.setNodeMarkup(pos, null, { ...node.attrs, kind: 'action', speaker: '', direction: '' })); return true; }
  if (atEnd) { dispatch?.(caretIn(state.tr.insert(end, S.beat.create()), end)); return true; }
  return false;
};
const cycle = (by) => (state, dispatch) => {
  const { node, pos } = blockAt(state); if (node?.type !== S.beat) return !!node;
  const k = BEAT_KINDS[(BEAT_KINDS.indexOf(node.attrs.kind) + by + BEAT_KINDS.length) % BEAT_KINDS.length];
  dispatch?.(state.tr.setNodeMarkup(pos, null, { ...node.attrs, kind: k })); return true;
};
const swapBeat = (by) => (state, dispatch) => {
  const { node, pos, $from } = blockAt(state); if (node?.type !== S.beat) return false;
  const i = state.doc.resolve(pos).index(), other = state.doc.maybeChild(i + by); if (other?.type !== S.beat) return true;
  const at = by < 0 ? pos - other.nodeSize : pos + other.nodeSize, tr = state.tr.delete(pos, pos + node.nodeSize).insert(at, node);
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1 + $from.parentOffset)).scrollIntoView()); return true;
};
const back = (state, dispatch) => {
  const { node, pos, $from } = blockAt(state); if (!state.selection.empty || $from.parentOffset || node?.type !== S.beat || node.attrs.kind === 'action') return false;
  dispatch?.(state.tr.setNodeMarkup(pos, null, { ...node.attrs, kind: 'action', speaker: '', direction: '' })); return true;
};
// Every scene and line needs its own id; splitting or pasting copies one.
const ids = new Plugin({ appendTransaction: (trs, _, state) => {
  if (!trs.some((t) => t.docChanged)) return null;
  const seen = new Set(); let tr = null;
  state.doc.forEach((n, pos) => { if (n.type === S.gist) return; if (!n.attrs.id || seen.has(n.attrs.id)) { const id = uid(); tr = (tr || state.tr).setNodeMarkup(pos, null, { ...n.attrs, id }); seen.add(id); } else seen.add(n.attrs.id); });
  return tr;
} });

const el = (tag, cls, props = {}) => Object.assign(document.createElement(tag), { className: cls, ...props });
const glyph = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>';
// Plain DOM rather than React: a long script holds hundreds of these.
const block = (paint, build) => (ctx) => (node, view, getPos) => {
  const dom = el('div', ''), text = el('p', 'sc-t'), ui = build({ dom, text, ctx, getPos, set: (k, v) => view.dispatch(view.state.tr.setNodeAttribute(getPos(), k, v)) });
  const self = { dom, contentDOM: text, node,
    paint() { paint(self.node, { dom, text, ui, ctx }); text.classList.toggle('rt-empty', !self.node.content.size); },
    update(n) { if (n.type !== self.node.type) return false; self.node = n; self.paint(); return true; },
    stopEvent: (e) => !text.contains(e.target) && dom.contains(e.target), ignoreMutation: (m) => m.type !== 'selection' && !text.contains(m.target) || (m.type === 'attributes' && m.target === text),
    destroy: () => ctx.views.delete(self) };
  ctx.views.add(self); self.paint();
  return self;
};
const field = (cls, ph, onSet) => { const i = el('input', cls, { placeholder: ph, spellcheck: true }); i.setAttribute('aria-label', ph); i.addEventListener('input', () => onSet(i.value)); return i; };
const btn = (cls, title, run) => { const b = el('button', cls, { type: 'button', title }); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => run(b)); return b; };
const tag = (b, id) => { if (id) b.dataset.nm = id; else delete b.dataset.nm; };
const setVal = (i, v) => { if (i.value !== v) i.value = v; i.style.width = `calc(${Math.max(i.placeholder.length, v.length) + 1}ch + 18px)`; };

const sceneView = block((n, { dom, text, ui, ctx }) => {
  dom.className = 'sc'; dom.dataset.scene = n.attrs.id; text.dataset.ph = 'Scene heading';
  ui.loc.textContent = ctx.name(n.attrs.location) || 'Location'; ui.loc.classList.toggle('unset', !n.attrs.location); tag(ui.loc, ctx.name(n.attrs.location) && n.attrs.location); setVal(ui.time, n.attrs.time);
}, ({ dom, text, ctx, getPos, set }) => {
  const top = el('div', 'sc-h'), num = el('span', 'sc-n'), more = btn('sc-more', 'Scene options', (b) => ctx.open({ kind: 'scene', el: b, pos: getPos() })); more.innerHTML = glyph;
  const meta = el('div', 'sc-meta'), loc = btn('sc-loc', 'Location', (b) => ctx.open({ kind: 'location', el: b, pos: getPos() })), time = field('sc-time', 'Time', (v) => set('time', v));
  for (const x of [num, more, meta]) x.contentEditable = 'false';
  meta.append(loc, time); top.append(num, text, more); dom.append(top, meta);
  return { loc, time };
});
const gistView = block((n, { dom, text }) => { dom.className = 'sc-gist'; text.dataset.ph = 'What happens in this scene'; }, ({ dom, text }) => { dom.append(text); return {}; });
const beatView = block((n, { dom, text, ui, ctx }) => {
  const { kind, speaker, direction } = n.attrs, [label] = KINDS[kind] || [kind], spoken = SPOKEN.includes(kind);
  dom.className = `bt ${kind}`; ui.k.textContent = label; text.dataset.ph = HINT[kind] || label; ui.who.hidden = !spoken;
  ui.spk.textContent = (speaker && (ctx.name(speaker) || extraLabel(speaker) || speaker)) || 'Speaker'; ui.spk.classList.toggle('unset', !speaker); tag(ui.spk, ctx.name(speaker) && speaker); setVal(ui.dir, direction);
}, ({ dom, text, ctx, getPos, set }) => {
  const k = btn('bt-k', 'Change type (Tab)', (b) => ctx.open({ kind: 'kind', el: b, pos: getPos() })), body = el('div', 'bt-b'), who = el('div', 'bt-who');
  const spk = btn('bt-spk', 'Speaker', (b) => ctx.open({ kind: 'speaker', el: b, pos: getPos() })), dir = field('bt-dir', 'Delivery', (v) => set('direction', v));
  k.contentEditable = 'false'; who.contentEditable = 'false';
  who.append(spk, dir); body.append(who, text); dom.append(k, body);
  return { k, who, spk, dir };
});

// scenes: script scenes as stored. sceneItems(id): extra menu entries for a scene.
export function ScriptText({ scenes, onChange, cast = [], label, api, sceneItems, children }) {
  const { ents, byType } = useStudio();
  const [pop, setPop] = useState(null); // { kind, el, pos }
  const ctx = useRef(null); ctx.current ||= { views: new Set(), open: setPop, name: () => '' };
  const names = useRef(); names.current = ents; ctx.current.name = (id) => names.current[id]?.name;
  useEffect(() => { ctx.current.views.forEach((v) => v.paint()); }, [ents]);
  const people = useMemo(() => (byType.character || []).map((c) => ({ id: c.id, names: [c.name, c.name.trim().split(/\s+/)[0], ...(c.data.aliases || [])].filter(Boolean) })), [byType.character]);
  const talk = useRef(); talk.current = people;

  const blocks = useMemo(() => [
    { id: 'scene', label: 'Scene', icon: Clapperboard, hint: key('Enter'), alias: ['heading', 'new scene'], run: addScene },
    ...BEAT_KINDS.map((k) => ({ id: k, label: KINDS[k][0], icon: KINDS[k][1], alias: k === 'line' ? ['line', 'speech'] : [k === 'sfx' ? 'sfx' : k], run: (v) => {
      const pos = startKind(v, k);
      if (SPOKEN.includes(k)) requestAnimationFrame(() => { const b = v.nodeDOM(pos)?.querySelector('.bt-spk'); if (b?.classList.contains('unset')) setPop({ kind: 'speaker', el: b, pos }); });
    } })),
  ], []);
  const plugins = useMemo(() => [
    inputRules({ rules: markRules(script) }),
    keymap({ ...markKeys(script), Enter: enter, 'Shift-Enter': softBreak(script), 'Mod-Enter': (s, d, v) => { addScene(v); return true; }, Tab: cycle(1), 'Shift-Tab': cycle(-1), 'Alt-ArrowUp': swapBeat(-1), 'Alt-ArrowDown': swapBeat(1), Backspace: back }),
    keymap(baseKeymap), history(), ids,
  ], []);
  // "Goro: " at the start of a line makes it his dialogue.
  const onText = (v, from, to, text) => {
    if (text !== ':') return false;
    const { node, pos } = blockAt(v.state); if (node?.type !== S.beat || node.attrs.kind !== 'action' || from !== pos + 1 + node.content.size) return false;
    const said = node.textContent.trim().toLowerCase(), who = said && talk.current.find((p) => p.names.some((n) => n.toLowerCase() === said)); if (!who) return false;
    v.dispatch(v.state.tr.delete(pos + 1, from).setNodeMarkup(pos, null, { ...node.attrs, kind: 'line', speaker: who.id })); return true;
  };
  const slashRef = useRef();
  const { host, view, insert } = useDoc({ schema: script, parse: scriptToDoc, print: docToScript, value: scenes, onChange, plugins,
    nodeViews: useMemo(() => ({ scene: sceneView(ctx.current), gist: gistView(ctx.current), beat: beatView(ctx.current) }), []),
    props: { attributes: { 'aria-label': label || 'Script', role: 'textbox', 'aria-multiline': 'true' }, onKey: (e) => !slashRef.current.picking && slashRef.current.keys(e), onBlur: () => slashRef.current.left(), onText, paste: (t) => { const l = readScript(t, talk.current); return l; } } });
  const slash = slashRef.current = useDocSlash(view, blocks);
  useImperativeHandle(api, () => ({ insert, goto: (id) => { const s = view && scenesOf(view.state.doc).find((x) => x.node.attrs.id === id); if (!s) return; view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, s.from + 1))); view.focus(); view.nodeDOM(s.from)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }), [view]);

  const set = (patch) => { const n = view.state.doc.nodeAt(pop.pos); if (n) view.dispatch(view.state.tr.setNodeMarkup(pop.pos, null, { ...n.attrs, ...patch })); setPop(null); };
  const close = () => setPop(null);
  const here = pop?.kind === 'scene' && view ? scenesOf(view.state.doc) : [], si = here.findIndex((s) => s.from === pop?.pos), scene = here[si];
  const shift = (by) => { const a = here[Math.min(si, si + by)], b = here[Math.max(si, si + by)], d = view.state.doc; view.dispatch(view.state.tr.replaceWith(a.from, b.to, [...d.slice(b.from, b.to).content.content, ...d.slice(a.from, a.to).content.content])); close(); };
  const now = view && blockAt(view.state).node;
  return (
    <div className="rt script"><Bar view={view} items={blocks} label={now?.type === S.beat ? KINDS[now.attrs.kind]?.[0] || 'Action' : now?.type === S.gist ? 'Summary' : 'Scene'}>{children}</Bar>
      <div ref={host} className="rt-page" onMouseDown={(e) => { if (e.target === e.currentTarget && view) { e.preventDefault(); view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc))); view.focus(); } }} />
      {slash.menu}
      {pop?.kind === 'kind' && <Menu anchor={pop.el} onClose={close} width={180}>{BEAT_KINDS.map((k) => { const [l, I] = KINDS[k]; return <button key={k} onClick={() => set({ kind: k })}><I size={14} />{l}</button>; })}</Menu>}
      {pop?.kind === 'speaker' && <Picker anchor={pop.el} onClose={() => { close(); view.focus(); }} placeholder="Who is speaking?" items={[...people].sort((a, b) => cast.includes(b.id) - cast.includes(a.id)).map((c) => ({ id: c.id, label: ents[c.id].name, group: !cast.length ? '' : cast.includes(c.id) ? 'In this one' : 'Everyone' }))} onPick={(c) => { set({ speaker: c.id }); view.dispatch(caretEnd(view.state, pop.pos)); view.focus(); }} onCreate={(t) => { set({ speaker: asExtra(t) }); view.focus(); }} createLabel={(t) => `Extra: ${t}`} />}
      {pop?.kind === 'location' && <Picker anchor={pop.el} onClose={close} placeholder="Search places…" items={[...(view.state.doc.nodeAt(pop.pos)?.attrs.location ? [{ id: '', label: 'No location' }] : []), ...(byType.location || []).map((l) => ({ id: l.id, label: l.name }))]} onPick={(l) => set({ location: l.id })} />}
      {scene && <Menu anchor={pop.el} onClose={close} width={200}>
        {(sceneItems?.(scene.node.attrs.id) || []).map((x) => <button key={x.label} onClick={() => { close(); x.run(); }}><x.icon size={14} />{x.label}</button>)}
        {si > 0 && <button onClick={() => shift(-1)}><ArrowUp size={14} />Move up</button>}
        {si < here.length - 1 && <button onClick={() => shift(1)}><ArrowDown size={14} />Move down</button>}
        <div className="menu-sep" />
        <button onClick={() => { const tr = view.state.tr; if (here.length === 1) tr.replaceWith(0, view.state.doc.content.size, [S.scene.create(), S.gist.create(), S.beat.create()]); else tr.delete(scene.from, scene.to); view.dispatch(tr); close(); }}><Trash2 size={14} />Delete scene</button>
      </Menu>}
    </div>
  );
}
const caretEnd = (state, pos) => { const n = state.doc.nodeAt(pos); return state.tr.setSelection(TextSelection.create(state.doc, pos + 1 + n.content.size)); };
export const SCENE_ICONS = { redo: Wand2, summary: AlignLeft };

// Read-only view of the same text.
const show = (nodes = []) => nodes.map((n, i) => (n.type === 'hard_break' ? <br key={i} /> : (n.marks || []).reduceRight((x, m) => { const T = { strong: 'strong', em: 'em', strike: 's', underline: 'u' }[m.type]; return <T key={i}>{x}</T>; }, n.text)));
function Block({ b }) {
  if (b.type === 'heading') { const H = 'h' + (b.attrs.level + 1); return <H>{show(b.content)}</H>; }
  if (b.type === 'horizontal_rule') return <hr />;
  if (b.type === 'blockquote') return <blockquote>{b.content.map((p, i) => <Block key={i} b={p} />)}</blockquote>;
  if (b.type === 'bullet_list' || b.type === 'ordered_list') { const L = b.type === 'bullet_list' ? 'ul' : 'ol'; return <L start={b.attrs?.order}>{b.content.map((it, i) => <li key={i}>{show(it.content[0].content)}{it.content.slice(1).map((x, j) => <Block key={j} b={x} />)}</li>)}</L>; }
  return <p>{show(b.content)}</p>;
}
export function Rich({ text }) { return <div className="rt-read">{toDoc(text).content.filter((b) => b.type !== 'paragraph' || b.content).map((b, i) => <Block key={i} b={b} />)}</div>; }
