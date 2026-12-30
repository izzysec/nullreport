/**
 * Page break processing for DOCX templates
 * Syntax: {{pageBreak}}
 */

/**
 * Process page breaks in the document
 * Replaces {{pageBreak}} with DOCX page break XML
 * Handles the enclosing paragraph properly to avoid malformed XML
 */
export function processPageBreaks(xml) {
  // DOCX page break: <w:br w:type="page"/>
  // Must be inside a run <w:r> which is inside a paragraph <w:p>
  const pageBreakXml = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

  let result = xml;
  let pos;

  while ((pos = result.indexOf('{{pageBreak}}')) !== -1) {
    // Find the enclosing <w:p> element
    const pStart = result.lastIndexOf('<w:p', pos);
    let pEnd = result.indexOf('</w:p>', pos);

    if (pStart === -1 || pEnd === -1) {
      // Can't find enclosing paragraph - just remove the marker
      result = result.slice(0, pos) + result.slice(pos + '{{pageBreak}}'.length);
      continue;
    }

    pEnd += '</w:p>'.length;

    // Get the paragraph content
    const para = result.slice(pStart, pEnd);

    // Check if this paragraph has any other text content besides {{pageBreak}}
    const otherContent = para.replace(/\{\{pageBreak\}\}/g, '').replace(/<[^>]+>/g, '').trim();

    if (otherContent === '') {
      // Just the page break - replace entire paragraph with page break
      result = result.slice(0, pStart) + pageBreakXml + result.slice(pEnd);
    } else {
      // Has other content - remove marker and add page break after paragraph
      const cleanedPara = para.replace(/\{\{pageBreak\}\}/g, '');
      result = result.slice(0, pStart) + cleanedPara + pageBreakXml + result.slice(pEnd);
    }
  }

  return result;
}
