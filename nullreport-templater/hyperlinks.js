/**
 * Hyperlink processing for DOCX templates
 * Resolves {{__hyperlink:url}} markers into proper w:hyperlink elements
 */

import { escapeXml, unescapeXml } from './utils.js';

/**
 * Process hyperlink markers and create proper w:hyperlink elements
 * Call this after processRichContent, before saving
 */
export async function processHyperlinks(xml, zip, relsFile = 'word/_rels/document.xml.rels') {
  const linkPattern = /\{\{__hyperlink:(.*?)\}\}([\s\S]*?)\{\{\/__hyperlink\}\}/g;
  const matches = [...xml.matchAll(linkPattern)];

  if (matches.length === 0) return xml;

  let relsXml = await zip.file(relsFile)?.async('string') || '';
  const rIdMatches = [...relsXml.matchAll(/Id="rId(\d+)"/g)];
  let maxRId = rIdMatches.length > 0 ? Math.max(...rIdMatches.map(m => parseInt(m[1]))) : 0;

  let result = xml;

  for (const match of matches) {
    const fullMatch = match[0];
    const href = unescapeXml(match[1]);
    const innerRuns = match[2];

    maxRId++;
    const rId = `rId${maxRId}`;

    // Add relationship
    const newRel = `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(href)}" TargetMode="External"/>`;
    relsXml = relsXml.replace('</Relationships>', `  ${newRel}\n</Relationships>`);

    // Replace marker with proper w:hyperlink
    const hyperlinkXml = `<w:hyperlink r:id="${rId}">${innerRuns}</w:hyperlink>`;
    result = result.replace(fullMatch, hyperlinkXml);
  }

  zip.file(relsFile, relsXml);
  return result;
}
