import { Marked, Renderer } from 'marked';
import { lessonSlug as slug, splitLessons } from './lessons';

/**
 * A concept page (`explain.md`) as HTML, in one place for the app's Learn tab
 * (src/ui/LearnPanel.svelte) and the static copy that scripts/prerender.mjs writes into each
 * page's HTML (src/prerender/pages.ts), so both render the same Markdown the same way.
 */

export interface Check {
  question: string;
  options: { text: string; correct: boolean }[];
  explain: string;
}

export type Segment = { kind: 'html'; html: string } | { kind: 'check'; check: Check };

export interface Lesson {
  /** Null for the introduction. */
  slug: string | null;
  title: string;
  segments: Segment[];
}

const escapeText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Each "##" section is a lesson with its own deep link (/<viz>/#lesson=<slug>).
const md = new Marked({
  renderer: {
    // Raw HTML in a concept page shows as text, never as markup. A token such as </s> (end of
    // sentence) written outside code marks would otherwise vanish from the sentence, and an
    // unclosed tag would swallow what follows it: in the static copy, the app's script and the
    // HintWise footer (src/prerender/pages.ts). src/viz/conformance.test.ts asks for code marks.
    html({ text }) {
      return escapeText(text);
    },
    heading({ tokens, depth, text }) {
      const inner = this.parser.parseInline(tokens);
      return `<h${depth} id="lesson-${slug(text)}">${inner}</h${depth}>\n`;
    },
    // A table can be wider than a phone: its longest words and code, one per column, do not
    // break. It scrolls inside its own box, so the page never scrolls sideways. A box that
    // scrolls must be reachable by keyboard (WCAG 2.1.1): a region named by its columns.
    table(token) {
      const name = token.header
        .map((cell) => this.parser.parseInline(cell.tokens).replace(/<[^>]+>/g, ''))
        .join(', ');
      const table = Renderer.prototype.table.call(this, token);
      return `<div class="table-wrap" role="region" tabindex="0" aria-label="Table: ${name}">\n${table}</div>\n`;
    },
  },
});

/** Inline Markdown (a concept check's question, options and explanation), with raw HTML as text. */
export const inlineMarkdown = (s: string): string => md.parseInline(s, { async: false }) as string;

/** A concept check's fenced block: `Q:` the question, `-` wrong, `*` right, `=` why. */
export function parseCheck(body: string): Check {
  const check: Check = { question: '', options: [], explain: '' };
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('Q:')) check.question = line.slice(2).trim();
    else if (line.startsWith('- ')) check.options.push({ text: line.slice(2), correct: false });
    else if (line.startsWith('* ')) check.options.push({ text: line.slice(2), correct: true });
    else if (line.startsWith('=')) check.explain = line.slice(1).trim();
  }
  return check;
}

/** Markdown as HTML, with each ```check block taken out as a concept check. */
export function segmentsOf(source: string): Segment[] {
  const out: Segment[] = [];
  const re = /```check\n([\s\S]*?)```/g;
  let last = 0;
  for (const m of source.matchAll(re)) {
    out.push({
      kind: 'html',
      html: md.parse(source.slice(last, m.index), { async: false }) as string,
    });
    out.push({ kind: 'check', check: parseCheck(m[1]!) });
    last = m.index! + m[0].length;
  }
  out.push({ kind: 'html', html: md.parse(source.slice(last), { async: false }) as string });
  return out;
}

/**
 * The concept page as lessons. The page already shows the title, so the Markdown's first heading
 * is dropped.
 */
export const explainLessons = (explain: string): Lesson[] =>
  splitLessons(explain.replace(/^# .*\n+/, '')).map((l) => ({
    slug: l.slug,
    title: l.title,
    segments: segmentsOf(l.body),
  }));
