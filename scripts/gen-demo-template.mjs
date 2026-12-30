// Generates a "Templating Showcase" .docx that demonstrates every templater
// feature. It reuses the default template's valid Word skeleton (styles, theme,
// header/footer, section setup) and only swaps the document body.
//
//   node scripts/gen-demo-template.mjs
//
// Output: nullreport-backend/seed/templates/nullreport-templating-showcase.docx
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { createRequire } from 'module';
import { scrubDocxBuffer } from './scrub-docx-metadata.mjs';

const require = createRequire(import.meta.url);
const JSZip = require(path.join(process.cwd(), 'nullreport-backend/node_modules/jszip'));

const SRC = 'nullreport-backend/seed/templates/nullreport-default.docx';
const OUT = 'nullreport-backend/seed/templates/nullreport-templating-showcase.docx';

// ---- tiny OOXML helpers -----------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// A run of text (keeps {{ }} | ' verbatim - they're XML-safe).
const run = (text, { b, i, color, size } = {}) => {
  const rPr =
    (b ? '<w:b/>' : '') + (i ? '<w:i/>' : '') +
    (color ? `<w:color w:val="${color}"/>` : '') +
    (size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : '');
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
};
const para = (text, opts) => `<w:p>${run(text, opts)}</w:p>`;
const raw = (xml) => xml; // a paragraph/table authored directly
const heading = (text, size = 32) => `<w:p><w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr>${run(text, { b: true, size })}</w:p>`;
const sub = (text) => `<w:p><w:pPr><w:spacing w:before="120" w:after="40"/></w:pPr>${run(text, { b: true, size: 24 })}</w:p>`;
const note = (text) => `<w:p>${run(text, { i: true, color: '888888' })}</w:p>`;
const spacer = () => '<w:p/>';

// A simple bordered cell
const cell = (inner, w) =>
  `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
const tableBorders =
  '<w:tblBorders>' +
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`)
    .join('') +
  '</w:tblBorders>';

// ---- the demo body ----------------------------------------------------------
// IMPORTANT: captions/notes must contain NO live {{ }} tags. The engine
// interprets any double-brace sequence anywhere in the document (a loop marker
// inside a paragraph repeats that paragraph), so explanatory prose describes
// features in plain English. The real tags only ever appear in the body lines
// that are meant to be filled - which is exactly what a user sees when they
// open this .docx in Word.
const body = [
  // TITLE - placeholders + filters
  raw(`<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>${run('{{title}}', { b: true, size: 52 })}</w:p>`),
  para('Prepared for: {{client}}', { size: 24 }),
  para('Status: {{status | upper}}'),
  para('Assessment Date: {{assessment_date | date:\'long\'}}'),
  para('Report Version: {{report_version | d:\'1.0\'}}'),
  para('Assessor: {{assessor}}'),
  note('Every value above is a placeholder, filled from your report when you export. Some use a filter (written after a vertical bar) to upper-case text, format a date, or fall back to a default when the field is empty.'),
  para('{{pageBreak}}'),

  // INTRO
  heading('How this template works'),
  para('This document demonstrates every NullReport templating feature in one place. When you open it in Word you see the raw tags in their double curly braces; when you export a report against it, each tag is replaced with that report’s data. The grey italic notes explain what the surrounding tags do; delete them when you adapt this into your own template.'),
  spacer(),

  // SUMMARY + counts + conditional
  heading('Summary counts and conditionals'),
  para('Total findings: {{total_findings}}'),
  para('Critical: {{critical_count}}   High: {{high_count}}   Medium: {{medium_count}}   Low: {{low_count}}   Info: {{info_count}}'),
  spacer(),
  para('{{#if findings}}This assessment identified {{total_findings}} finding(s).{{else}}No findings were identified during this assessment.{{/if}}'),
  note('The sentence above is wrapped in a conditional: it shows one message when findings exist and a different one when there are none. A condition can also react to a value, for example showing a banner only on critical findings, or extra text only when the CVSS score is above a threshold.'),
  para('{{pageBreak}}'),

  // RICH SECTIONS - one placeholder per report section. The default report has
  // five sections; each is pulled in with section_<snake_case_title>.
  heading('Rich-text sections'),
  note('Section placeholders pull in content you wrote in the editor and convert it to native Word formatting: headings, bold and italic, bullet and numbered lists, tables, colours, links and images all carry over. Each section is referenced as section_<title>, e.g. the "Executive Summary" section below.'),
  sub('Executive Summary'),
  para('{{section_executive_summary}}'),
  sub('Scope'),
  para('{{section_scope}}'),
  sub('Methodology'),
  para('{{section_methodology}}'),
  para('{{pageBreak}}'),

  // FINDINGS SUMMARY TABLE (table loop + ref + filters)
  heading('Findings summary'),
  note('First the narrative "Findings Summary" section you wrote, then an auto-generated table. The shaded row below is a loop: it repeats once per finding, building the table automatically. Each finding name is a cross-reference link that jumps to its detailed write-up later in this document, the ID column turns the finding number into a label such as VULN-001, and the Severity column is colour-coded using your configured severity colours.'),
  para('{{section_findings_summary}}'),
  spacer(),
  raw(
    `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${tableBorders}</w:tblPr>` +
    // header row
    `<w:tr>` +
      cell(`<w:p>${run('ID', { b: true })}</w:p>`, 1200) +
      cell(`<w:p>${run('Finding', { b: true })}</w:p>`, 5000) +
      cell(`<w:p>${run('Severity', { b: true })}</w:p>`, 1600) +
      cell(`<w:p>${run('CVSS', { b: true })}</w:p>`, 1200) +
    `</w:tr>` +
    // loop row - {{#findings}} … {{/findings}} markers in the same row
    `<w:tr>` +
      cell(`<w:p><w:r><w:t xml:space="preserve">{{#findings}}{{_num | changeID:'VULN'}}</w:t></w:r></w:p>`, 1200) +
      cell(`<w:p><w:r><w:t xml:space="preserve">{{ref:title}}</w:t></w:r></w:p>`, 5000) +
      cell(`<w:p><w:r><w:t xml:space="preserve">{{severity_badge}}</w:t></w:r></w:p>`, 1600) +
      cell(`<w:p><w:r><w:t xml:space="preserve">{{cvss_score}}{{/findings}}</w:t></w:r></w:p>`, 1200) +
    `</w:tr>` +
    `</w:tbl>`
  ),
  para('{{pageBreak}}'),

  // DETAILED FINDINGS (loop + bookmark + conditional + rich fields + filters)
  heading('Detailed findings'),
  note('Everything between the two loop markers below repeats once per finding, and each finding starts on its own page. Each heading drops a bookmark that the summary table links back to, the number becomes a VULN-001 style label, and a per-finding conditional adds a red warning line only when that finding is critical. The four field placeholders pull in the rich text you wrote for each finding.'),
  raw('{{#findings}}'),
  // Page break before each finding EXCEPT the first: {{_index}} is 0 (falsy)
  // for the first finding and >=1 (truthy) for the rest, so the first sits under
  // the section heading and every later finding starts a fresh page - no stray
  // blank pages at the start or end.
  raw('{{#if _index}}'), para('{{pageBreak}}'), raw('{{/if}}'),
  raw(`<w:p><w:pPr><w:spacing w:before="240" w:after="40"/></w:pPr><w:bookmarkPlaceholder/>${run('{{_num | changeID:\'VULN\'}}: {{title}}', { b: true, size: 30 })}</w:p>`
      .replace('<w:bookmarkPlaceholder/>', '<w:r><w:t xml:space="preserve">{{bookmark}}</w:t></w:r>')),
  para('Severity: {{severity | upper}}      CVSS: {{cvss_score}}  ({{cvss_vector}})', { b: true }),
  raw(`<w:p>{{#if severity == 'critical'}}${run('⚠ CRITICAL: requires immediate remediation.', { b: true, color: 'C00000' })}{{/if}}</w:p>`),
  sub('Description'),
  para('{{description}}'),
  sub('Details'),
  para('{{details}}'),
  sub('Impact'),
  para('{{impact}}'),
  sub('Remediation'),
  para('{{remediation}}'),
  spacer(),
  raw('{{/findings}}'),

  // RECOMMENDATIONS - the final default section, on its own page.
  para('{{pageBreak}}'),
  heading('Recommendations'),
  note('The closing "Recommendations" section, pulled in with section_recommendations.'),
  para('{{section_recommendations}}'),
].join('');

// ---- splice into the valid skeleton ----------------------------------------
const zip = await JSZip.loadAsync(readFileSync(SRC));
let doc = await zip.file('word/document.xml').async('string');

const bodyOpen = doc.indexOf('<w:body>') + '<w:body>'.length;
const sectPrStart = doc.lastIndexOf('<w:sectPr'); // body-level section properties
if (bodyOpen < 8 || sectPrStart === -1) throw new Error('Could not locate body/sectPr in skeleton');

const prefix = doc.slice(0, bodyOpen);
const suffix = doc.slice(sectPrStart); // <w:sectPr>…</w:sectPr></w:body></w:document>
doc = prefix + body + suffix;

zip.file('word/document.xml', doc);
const built = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
// Strip any inherited author/company metadata from the cloned skeleton.
const out = await scrubDocxBuffer(built);
writeFileSync(OUT, out);
console.log('wrote', OUT, '(' + out.length + ' bytes)');
