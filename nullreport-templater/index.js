/**
 * NullReport DOCX Templater
 * Renders DOCX templates with data, supporting placeholders, loops, images,
 * rich HTML content, hyperlinks, and list numbering.
 */

import JSZip from 'jszip';
import { mergeTextRuns, processLoops, processRichContent, replacePlaceholders } from './placeholders.js';
import { processConditionals } from './conditionals.js';
import { processImages } from './images.js';
import { processHyperlinks } from './hyperlinks.js';
import { ensureNumberingXml } from './numbering.js';
import { processPageBreaks } from './pagebreaks.js';
import { resetBookmarkCounter } from './bookmarks.js';

/**
 * Deduplicate w14:paraId attributes
 * Word requires every paraId to be unique; loop expansion duplicates them
 */
function deduplicateParaIds(xml) {
  const seen = new Set();
  return xml.replace(/w14:paraId="([A-Fa-f0-9]+)"/g, (match, id) => {
    if (!seen.has(id)) {
      seen.add(id);
      return match;
    }
    // Generate a random 8-char hex ID
    const newId = Math.random().toString(16).slice(2, 10).toUpperCase().padStart(8, '0');
    seen.add(newId);
    return `w14:paraId="${newId}"`;
  });
}

/**
 * Process a single XML file through the full rendering pipeline
 */
async function processXmlFile(xml, data, zip, numState, relsFile) {
  let processed = mergeTextRuns(xml);
  processed = processConditionals(processed, data, true); // skipInsideLoops=true
  processed = processLoops(processed, data, numState);
  processed = deduplicateParaIds(processed);
  processed = processRichContent(processed, data, numState);
  processed = await processImages(processed, data, zip, relsFile);
  processed = await processHyperlinks(processed, zip, relsFile);
  processed = replacePlaceholders(processed, data);
  processed = processPageBreaks(processed);
  return processed;
}

/**
 * Main templater function
 * @param {Buffer|ArrayBuffer|Uint8Array} docxBuffer - The DOCX file as a buffer
 * @param {Object} data - Key-value pairs for placeholder replacement
 * @returns {Promise<Buffer>} - The processed DOCX as a buffer
 */
export async function render(docxBuffer, data) {
  // Reset bookmark counter for this document
  resetBookmarkCounter();

  // Load the DOCX (it's a ZIP file)
  const zip = await JSZip.loadAsync(docxBuffer);

  // Get the main document XML
  const documentXml = await zip.file('word/document.xml')?.async('string');

  if (!documentXml) {
    throw new Error('Invalid DOCX: word/document.xml not found');
  }

  // Ensure numbering definitions exist for lists
  const numState = await ensureNumberingXml(zip);

  // Process the main document
  const processed = await processXmlFile(documentXml, data, zip, numState, 'word/_rels/document.xml.rels');
  zip.file('word/document.xml', processed);

  // Also process headers and footers if they exist
  const headerFooterFiles = Object.keys(zip.files).filter(
    name => name.match(/word\/(header|footer)\d*\.xml/)
  );

  for (const file of headerFooterFiles) {
    let content = await zip.file(file)?.async('string');
    if (content) {
      const relsFile = file.replace(/word\//, 'word/_rels/').replace(/\.xml$/, '.xml.rels');
      content = await processXmlFile(content, data, zip, numState, relsFile);
      zip.file(file, content);
    }
  }

  // Add new numId entries for restarted ordered lists
  if (numState.newOrderedNumIds && numState.newOrderedNumIds.length > 0) {
    let numberingXml = await zip.file('word/numbering.xml')?.async('string');
    if (numberingXml) {
      for (const { numId, start } of numState.newOrderedNumIds) {
        const numEntry = `<w:num w:numId="${numId}"><w:abstractNumId w:val="100"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`;
        numberingXml = numberingXml.replace('</w:numbering>', `  ${numEntry}\n</w:numbering>`);
      }
      zip.file('word/numbering.xml', numberingXml);
    }
  }

  // Generate the output DOCX
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 }
  });
}

export default { render };
