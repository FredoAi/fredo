// main.js — the tscircuit Editor package shell.
//
// The package declares no capabilities, so the host serves this document with no
// backend key. The mount adapter appends the pinned Honest Shell panel into ctx.root
// and returns; the editor bundle is not imported or mounted here.

const NO_BACKEND_NOTE =
  "The tscircuit editor is not available in this window. This package declares no local backend, so the editor is not loaded here; the editor's files ship in the package and are served from it.";

export async function mount(ctx) {
  document.documentElement.style.background = 'var(--body-bg)';
  document.body.style.background = 'var(--body-bg)';
  document.body.style.color = 'var(--text-primary)';
  document.body.style.margin = '0';
  document.body.style.padding = '16px';

  const shell = document.createElement('main');
  shell.setAttribute('data-testid', 'tscircuit-editor-shell');
  shell.setAttribute('data-backend-state', 'none');
  shell.style.padding = '16px';
  shell.style.borderRadius = '8px';
  shell.style.maxWidth = '640px';
  shell.style.margin = '0 auto';
  shell.style.boxSizing = 'border-box';
  shell.style.background = 'var(--card-bg)';
  shell.style.border = '1px solid var(--border-strong)';
  shell.style.color = 'var(--text-primary)';

  const heading = document.createElement('h1');
  heading.textContent = 'tscircuit Editor';
  heading.style.fontSize = '18px';
  heading.style.lineHeight = '1.3';
  heading.style.fontWeight = '600';
  heading.style.margin = '0 0 8px';
  heading.style.color = 'var(--text-primary)';

  const note = document.createElement('p');
  note.setAttribute('data-testid', 'tscircuit-editor-no-backend');
  note.textContent = NO_BACKEND_NOTE;
  note.style.fontSize = '14px';
  note.style.lineHeight = '1.5';
  note.style.fontWeight = '400';
  note.style.margin = '0';
  note.style.color = 'var(--text-primary)';

  shell.append(heading, note);
  ctx.root.append(shell);
}
