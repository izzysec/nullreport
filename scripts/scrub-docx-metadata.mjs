// Neutralizes identifying metadata in a DOCX so shipped templates (and exports
// built from them) don't leak an author/company name. Word stores this in
// docProps/core.xml (creator, lastModifiedBy, title, keywords…) and
// docProps/app.xml (Company, Manager).
//
//   node scripts/scrub-docx-metadata.mjs <file.docx> [<file2.docx> ...]
//
// Also exported as scrubDocxBuffer(buffer) for reuse by other scripts.
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const JSZip = require(path.join(process.cwd(), 'nullreport-backend/node_modules/jszip'));

const AUTHOR = 'NullReport';

// Replace the text inside <tag>…</tag>; insert nothing if the tag is absent.
const setTag = (xml, tag, value) =>
  xml.replace(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g'), `<${tag}>${value}</${tag}>`);

export async function scrubDocxBuffer(buffer) {
  const zip = await JSZip.loadAsync(buffer);

  const core = zip.file('docProps/core.xml');
  if (core) {
    let xml = await core.async('string');
    xml = setTag(xml, 'dc:creator', AUTHOR);
    xml = setTag(xml, 'cp:lastModifiedBy', AUTHOR);
    // Wipe any free-text fields that could carry a name/client/project.
    xml = setTag(xml, 'dc:title', '');
    xml = setTag(xml, 'dc:subject', '');
    xml = setTag(xml, 'dc:description', '');
    xml = setTag(xml, 'cp:keywords', '');
    xml = setTag(xml, 'cp:category', '');
    xml = setTag(xml, 'cp:lastPrinted', '');
    zip.file('docProps/core.xml', xml);
  }

  const app = zip.file('docProps/app.xml');
  if (app) {
    let xml = await app.async('string');
    xml = setTag(xml, 'Company', '');
    xml = setTag(xml, 'Manager', '');
    zip.file('docProps/app.xml', xml);
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// CLI: scrub each file in place.
const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('usage: node scripts/scrub-docx-metadata.mjs <file.docx> [...]');
    process.exit(1);
  }
  for (const f of files) {
    const out = await scrubDocxBuffer(readFileSync(f));
    writeFileSync(f, out);
    console.log('scrubbed', f);
  }
}
