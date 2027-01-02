/**
 * The public copy of the CV. The CV sent to employers carries things the site deliberately does
 * not publish, so the copy linked from the site is rebuilt from the LaTeX source with three edits:
 *
 *   1. the phone number comes off the contact line;
 *   2. the status (citizenship, work rights, relocation, availability) is dropped, wherever the CV
 *      carries it: as a row under the contact line, or as parts of the subtitle under the name;
 *   3. the Sandfield bullets are replaced with the site's own capability-level wording, because
 *      the site names no metrics, products, clients or internal projects (see src/content/rules.ts).
 *      The CV may list more than one role there, each with its own bullets; the copy keeps every
 *      role's title and dates under the one heading and puts the site's wording beneath them all,
 *      since the site describes the time there as a whole.
 *
 * The edits are best effort: a CV whose layout has changed may slip past them. publicCvProblems is
 * the real guard. It reads the finished PDF's text and names anything that should not be there;
 * the build script refuses to publish, and a test fails, unless it comes back empty.
 */
import { SANDFIELD_DENY } from '../../src/content/rules';

export interface WebCopy {
  tex: string;
  /** What was changed, for the script's log. */
  notes: string[];
}

/** Site copy (plain text with **bold**) as LaTeX. */
export function latexFromInline(text: string): string {
  const escaped = text.replace(/[\\{}#$%&_^~]/g, (c) => {
    if (c === '\\') return '\\textbackslash{}';
    if (c === '^') return '\\^{}';
    if (c === '~') return '\\~{}';
    return `\\${c}`;
  });
  return escaped.replace(/\*\*([^*]+)\*\*/g, '\\textbf{$1}');
}

export function webCopyTex(source: string, sandfieldItems: readonly string[]): WebCopy {
  const notes: string[] = [];
  let tex = source;

  // 1. Phone number: everything after the email link on its line, when that tail holds a "+number".
  const phone = /^([ \t]*\\href\{mailto:[^}\n]*\}\{[^}\n]*\})[^\n]*\+[\d ]{6,}[^\n]*$/m;
  if (phone.test(tex)) {
    tex = tex.replace(phone, '$1');
    notes.push('removed the phone number from the contact line');
  } else {
    notes.push('no phone number found on the contact line');
  }

  // 2. Status. It has sat in two places in the header block. As a row of its own under the contact
  // line: a line there that starts with "\\". And, since December 2026, in the subtitle under the
  // name, whose parts are joined by dots: a part that is status goes, and the others stay.
  const header = /\\begin\{center\}[\s\S]*?\\end\{center\}/.exec(tex);
  if (!header) throw new Error('cv: no \\begin{center} header block found');
  let top = header[0];
  const rows = top.match(/^[ \t]*\\\\[ \t]+\S.*\n/gm) ?? [];
  top = top.replace(/^[ \t]*\\\\[ \t]+\S.*\n/gm, '');
  notes.push(rows.length ? `removed ${rows.length} status row(s) under the contact line` : 'no status row found under the contact line');
  let dropped = 0;
  top = top.replace(/^([ \t]*)((?![ \t%])[^\n]*\$\\cdot\$[^\n]*?)((?:[ \t]*\\\\)?[ \t]*)\n/gm, (line, indent: string, body: string, end: string) => {
    const parts = body.split(/\s*\$\\cdot\$\s*/);
    const kept = parts.filter((part) => !isStatus(part));
    if (kept.length === parts.length) return line;
    dropped += parts.length - kept.length;
    // A subtitle that was nothing but status goes with its line.
    return kept.length ? `${indent}${kept.join(' $\\cdot$ ')}${end}\n` : '';
  });
  if (dropped) notes.push(`removed ${dropped} status part(s) from the subtitle under the name`);
  tex = tex.replace(header[0], () => top);

  // 3. Sandfield: swap every bullet under its heading for the site's wording. The entry runs from
  // its heading to the next employer's (or the end of the list of employers).
  const heading = tex.indexOf('{Sandfield}');
  if (heading < 0) throw new Error('cv: no {Sandfield} heading found');
  const after = tex.slice(heading);
  const next = /\\resumeSubheading(?:TwoRoles)?\b|\\resumeSubHeadingListEnd\b/.exec(after);
  const entryEnd = next ? heading + next.index : tex.length;
  const entry = tex.slice(heading, entryEnd);
  const lists = [...entry.matchAll(/\\resumeItemListStart[\s\S]*?\\resumeItemListEnd/g)];
  if (lists.length === 0) throw new Error('cv: no bullet list found under the Sandfield heading');
  const before = lists.reduce((n, l) => n + (l[0].match(/\\resumeItem\b/g) ?? []).length, 0);
  // Earlier roles at the same employer, each written as a title and dates above its own bullets.
  const roles = [...entry.matchAll(/\\resumeRole\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)].map((m) => ({ title: m[1], dates: m[2] }));
  const first = lists[0].index;
  const last = lists[lists.length - 1];
  let head = entry.slice(0, first);
  const tail = entry.slice(last.index + last[0].length);
  let extra = '';
  const macro = tex.lastIndexOf('\\resumeSubheading', heading);
  const plain = macro >= 0 && /^\\resumeSubheading\s*$/.test(tex.slice(macro, heading));
  if (roles.length === 1 && plain && tex.includes('\\newcommand{\\resumeSubheadingTwoRoles}')) {
    // The CV has a heading for exactly this: one employer, both titles and dates.
    tex = `${tex.slice(0, macro)}\\resumeSubheadingTwoRoles${tex.slice(macro + '\\resumeSubheading'.length)}`;
    head = `${head.trimEnd()}\n    {${roles[0].title}}{${roles[0].dates}}\n    `;
    notes.push(`put both Sandfield roles under one heading (${roles[0].title}, ${roles[0].dates})`);
  } else if (roles.length > 0) {
    extra = roles.map((r) => `  \\resumeRole\n    {${r.title}}{${r.dates}}\n`).join('');
    head = `${head.trimEnd()}\n`;
    notes.push(`kept ${roles.length} earlier Sandfield role(s) as title and dates`);
  }
  // (Renaming the heading moved the entry along, so it is found again.)
  const at = tex.indexOf('{Sandfield}');
  const items = sandfieldItems.map((i) => `      \\resumeItem{}\n        {${latexFromInline(i)}}\n`).join('');
  const list = `\\resumeItemListStart\n${items}    \\resumeItemListEnd`;
  tex = `${tex.slice(0, at)}${head}${extra}${extra ? '    ' : ''}${list}${tail}${tex.slice(at + entry.length)}`;
  notes.push(`replaced ${before} Sandfield bullet(s) in ${lists.length} list(s) with the site's ${sandfieldItems.length}`);

  return { tex, notes };
}

/** Words that only appear in the status row or subtitle. A guard for this CV, not a general filter. */
const STATUS_WORDS = ['relocat', 'citizen', 'work rights', 'australia', 'available feb', 'available from'];
const isStatus = (text: string): boolean => STATUS_WORDS.some((w) => text.toLowerCase().includes(w));

/**
 * Everything in a CV's text that must not be on the public site. Empty means it may be published.
 * `text` is what scripts/lib/pdfText.ts reads out of the PDF.
 */
export function publicCvProblems(text: string): string[] {
  const problems: string[] = [];
  const flat = text.replace(/\s+/g, ' ');
  const lower = flat.toLowerCase();
  if (/\+\d/.test(flat) || /\b\d{2,4}[ -]\d{3}[ -]\d{3,4}\b/.test(flat)) problems.push('something that looks like a phone number');
  for (const w of STATUS_WORDS) if (lower.includes(w)) problems.push(`the status row ("${w}")`);
  for (const d of SANDFIELD_DENY) if (lower.includes(d.toLowerCase())) problems.push(`a Sandfield detail the site does not publish ("${d}")`);
  return problems;
}
