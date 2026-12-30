/**
 * Shared utility functions for XML and data handling
 */

/**
 * Escape special XML characters
 */
export function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Unescape XML entities for processing
 */
export function unescapeXml(str) {
  return str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Decode HTML entities to plain text
 * Handles named entities and numeric/hex character references
 */
export function decodeHtmlEntities(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&ndash;/g, '\u2013')
    .replace(/&lsquo;/g, '\u2018')
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&ldquo;/g, '\u201C')
    .replace(/&rdquo;/g, '\u201D')
    .replace(/&bull;/g, '\u2022')
    .replace(/&hellip;/g, '\u2026')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Get nested value from object using dot notation
 * e.g., getNestedValue({client: {name: 'Acme'}}, 'client.name') => 'Acme'
 */
export function getNestedValue(obj, path) {
  return path.split('.').reduce((current, key) => {
    return current && current[key] !== undefined ? current[key] : undefined;
  }, obj);
}

/**
 * Find the last index of a tag, ensuring we match the exact tag (not tags that start with same letters)
 * e.g., findLastTagIndex('<w:p', ...) should not match <w:pPr or <w:pStyle
 */
export function findLastTagIndex(xml, tag, beforePos) {
  let pos = beforePos;
  while (pos >= 0) {
    pos = xml.lastIndexOf(tag, pos);
    if (pos === -1) return -1;

    // Check the character after the tag name - should be space, >, or /
    const nextChar = xml[pos + tag.length];
    if (nextChar === ' ' || nextChar === '>' || nextChar === '/') {
      return pos;
    }
    pos--; // Keep searching backwards
  }
  return -1;
}
