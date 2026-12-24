# Inkframe Studio

- Add a field: edit `shared/schema.js` only; editor, wiki, assistant and prompts pick it up.
- Server is plain Node ESM with `node:sqlite`; no framework. Routes are in `server/index.mjs`.
- UI copy is product copy: short labels, no explainer paragraphs.
- Every change users notice adds `news/<version>.md`: lines like `- **Short title.** One or two sentences.` The app shows them as What's new, so write for customers: no PR numbers, code words or links.
- Run `npm test` and `npm run build` before committing.
