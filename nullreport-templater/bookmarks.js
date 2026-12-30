/**
 * Bookmark and cross-reference processing for DOCX templates
 *
 * Syntax:
 *   {{bookmark}}              - Creates bookmark named "finding_1", "finding_2", etc.
 *   {{bookmark:'vuln_'}}      - Creates bookmark with custom prefix: "vuln_1", "vuln_2", etc.
 *   {{ref:title}}             - Creates hyperlink to bookmark, using field value as link text
 *   {{ref:'See details'}}     - Creates hyperlink with static text
 */

import { getNestedValue, escapeXml } from './utils.js';

// Global counter for unique bookmark IDs within a document
let bookmarkIdCounter = 1000;

/**
 * Reset bookmark ID counter (call at start of document processing)
 */
export function resetBookmarkCounter() {
  bookmarkIdCounter = 1000;
}

/**
 * Generate a unique bookmark ID
 */
function getNextBookmarkId() {
  return bookmarkIdCounter++;
}

/**
 * Process bookmark placeholders in content
 * Called during placeholder replacement with access to loop scope
 *
 * @param {string} xml - The XML content
 * @param {object} data - Current data scope (includes _num, _index, etc. in loops)
 * @returns {string} - Processed XML with bookmark markers inserted
 */
export function processBookmarks(xml, data) {
  let result = xml;

  // Process {{bookmark}} and {{bookmark:'prefix'}}
  result = result.replace(/\{\{bookmark(?::(['"])([^'"]*)\1)?\}\}/g, (match, quote, prefix) => {
    const bookmarkPrefix = prefix || 'finding_';
    const num = data._num || data._index + 1 || 1;
    const bookmarkName = `${bookmarkPrefix}${num}`;
    const bookmarkId = getNextBookmarkId();

    // DOCX bookmark XML - start and end markers together (zero-width bookmark)
    return `<w:bookmarkStart w:id="${bookmarkId}" w:name="${bookmarkName}"/><w:bookmarkEnd w:id="${bookmarkId}"/>`;
  });

  // Process {{ref:fieldName}} and {{ref:'static text'}}
  result = result.replace(/\{\{ref:(['"]?)([^}'"]+)\1\}\}/g, (match, quote, content) => {
    // Determine the link text
    let linkText;
    if (quote) {
      // Static text: {{ref:'Click here'}}
      linkText = content;
    } else {
      // Field reference: {{ref:title}}
      linkText = getNestedValue(data, content);
      if (linkText === undefined || linkText === null) {
        linkText = content; // Fallback to field name if not found
      }
    }

    // Determine the bookmark name to link to
    const bookmarkPrefix = 'finding_';
    const num = data._num || data._index + 1 || 1;
    const bookmarkName = `${bookmarkPrefix}${num}`;

    // DOCX hyperlink to bookmark (internal link)
    // Note: This must be inside a paragraph <w:p>, we'll handle structure
    return `</w:t></w:r><w:hyperlink w:anchor="${bookmarkName}"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t>${escapeXml(String(linkText))}</w:t></w:r></w:hyperlink><w:r><w:t>`;
  });

  return result;
}
