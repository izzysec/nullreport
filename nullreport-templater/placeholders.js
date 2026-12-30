/**
 * Template placeholder processing
 * Handles {{placeholder}} replacement, {{#loops}}, and rich HTML content injection
 */

import { escapeXml, getNestedValue, findLastTagIndex } from './utils.js';
import { isHtml, htmlToDocxParagraphs } from './html.js';
import { processConditionals } from './conditionals.js';
import { parseFilters, applyFilters } from './filters.js';
import { processBookmarks } from './bookmarks.js';

/**
 * Merge fragmented XML text runs
 * Word splits text like "{{name}}" into multiple <w:t> elements
 * This merges them back so we can find placeholders
 */
export function mergeTextRuns(xml) {
  const textPattern = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
  let match;
  const segments = [];
  let lastIndex = 0;

  while ((match = textPattern.exec(xml)) !== null) {
    segments.push({
      before: xml.slice(lastIndex, match.index),
      fullMatch: match[0],
      text: match[1],
      start: match.index,
      end: match.index + match[0].length
    });
    lastIndex = match.index + match[0].length;
  }
  segments.push({ before: xml.slice(lastIndex), fullMatch: '', text: '' });

  // Now rebuild, merging text that contains placeholder fragments
  let result = '';
  let buffer = '';
  let bufferXmlStart = '';

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    result += seg.before;

    if (!seg.fullMatch) continue;

    // Check if this text or buffer has incomplete placeholder
    const combined = buffer + seg.text;
    const hasOpenBrace = combined.includes('{') && !combined.includes('}}');
    const hasCompletePlaceholder = /\{\{[^}]+\}\}/.test(combined);

    if (hasOpenBrace && !hasCompletePlaceholder) {
      // Accumulate - placeholder spans multiple runs
      if (!buffer) {
        bufferXmlStart = seg.fullMatch.match(/<w:t(?:\s[^>]*)?>/)?.[0] || '<w:t>';
      }
      buffer = combined;
    } else if (buffer) {
      // We have a buffer - output merged content
      result += bufferXmlStart + escapeXml(combined) + '</w:t>';
      buffer = '';
      bufferXmlStart = '';
    } else {
      // No buffer, no incomplete placeholder - output as-is
      result += seg.fullMatch;
    }
  }

  return result;
}

/**
 * Replace {{placeholder}} with values from data object
 * Supports filters: {{field | d:'N/A'}} or {{field | upper}}
 */
export function replacePlaceholders(xml, data) {
  return xml.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
    const trimmedKey = key.trim();

    // Skip internal markers (processed by other functions)
    if (trimmedKey.startsWith('image:') || trimmedKey.startsWith('__') || trimmedKey === 'pageBreak') {
      return match;
    }

    // Parse filters if present
    const { field, filters } = parseFilters(trimmedKey);

    // Get the value
    let value = getNestedValue(data, field);

    // Apply filters
    if (filters.length > 0) {
      value = applyFilters(value, filters);
    }

    if (value === undefined || value === null) {
      return ''; // Remove undefined placeholders
    }

    return escapeXml(String(value));
  });
}

/**
 * Find the enclosing XML block for a loop
 * Looks for table row <w:tr> first, then paragraph <w:p>
 */
function findEnclosingBlock(xml, startPos, endPos) {
  // Check if we're inside a table row
  const trStart = findLastTagIndex(xml, '<w:tr', startPos);
  const trEnd = xml.indexOf('</w:tr>', endPos);

  if (trStart !== -1 && trEnd !== -1) {
    // Verify this <w:tr> actually contains our markers
    const trCloseBeforeStart = xml.lastIndexOf('</w:tr>', startPos);
    if (trCloseBeforeStart < trStart) {
      return {
        type: 'row',
        start: trStart,
        end: trEnd + '</w:tr>'.length,
        content: xml.slice(trStart, trEnd + '</w:tr>'.length)
      };
    }
  }

  // Fall back to paragraph
  const pStart = findLastTagIndex(xml, '<w:p', startPos);
  const pEnd = xml.indexOf('</w:p>', endPos);

  if (pStart !== -1 && pEnd !== -1) {
    const pCloseBeforeStart = xml.lastIndexOf('</w:p>', startPos);
    if (pCloseBeforeStart < pStart) {
      return {
        type: 'paragraph',
        start: pStart,
        end: pEnd + '</w:p>'.length,
        content: xml.slice(pStart, pEnd + '</w:p>'.length)
      };
    }
  }

  // No enclosing block found - use the content as-is
  return {
    type: 'inline',
    start: startPos,
    end: endPos,
    content: xml.slice(startPos, endPos)
  };
}

/**
 * Process loops in the XML
 * Syntax: {{#arrayName}}...content...{{/arrayName}}
 */
export function processLoops(xml, data, numState = null) {
  // Find all loop markers (exclude {{#if ...}} conditionals)
  const loopPattern = /\{\{#(?!if\s)([^}]+)\}\}/g;
  let match;
  let result = xml;

  // Process loops from end to start (to preserve positions)
  const loops = [];
  while ((match = loopPattern.exec(xml)) !== null) {
    loops.push({
      name: match[1].trim(),
      markerStart: match.index,
      markerEnd: match.index + match[0].length,
      marker: match[0]
    });
  }

  // Process in reverse order
  for (let i = loops.length - 1; i >= 0; i--) {
    const loop = loops[i];
    const endMarker = `{{/${loop.name}}}`;
    const endMarkerPos = result.indexOf(endMarker, loop.markerEnd);

    if (endMarkerPos === -1) {
      console.warn(`Warning: No closing marker found for {{#${loop.name}}}`);
      continue;
    }

    // Find the enclosing XML block
    const block = findEnclosingBlock(result, loop.markerStart, endMarkerPos + endMarker.length);

    // Get the array data
    const arrayData = getNestedValue(data, loop.name);

    if (!Array.isArray(arrayData)) {
      // Not an array - remove the loop markers and keep content (or remove if null)
      if (arrayData === null || arrayData === undefined) {
        result = result.slice(0, block.start) + result.slice(block.end);
      } else {
        // Single object - treat as array of one
        const innerContent = block.content
          .replace(loop.marker, '')
          .replace(endMarker, '');
        const rendered = replacePlaceholders(innerContent, { ...data, ...arrayData });
        result = result.slice(0, block.start) + rendered + result.slice(block.end);
      }
      continue;
    }

    // Empty array - remove the block
    if (arrayData.length === 0) {
      result = result.slice(0, block.start) + result.slice(block.end);
      continue;
    }

    // Render for each item in the array
    let expandedContent = '';
    const templateContent = block.content
      .replace(loop.marker, '')
      .replace(endMarker, '');

    for (let j = 0; j < arrayData.length; j++) {
      const item = arrayData[j];
      // Create scope with item data + index + parent data
      const itemScope = {
        ...data,
        ...item,
        _index: j,
        _num: j + 1,
        _first: j === 0,
        _last: j === arrayData.length - 1
      };

      // Process conditionals, nested loops, rich content, bookmarks, then plain placeholders
      let itemContent = processConditionals(templateContent, itemScope);
      itemContent = processLoops(itemContent, itemScope, numState);
      itemContent = processRichContent(itemContent, itemScope, numState);
      itemContent = processBookmarks(itemContent, itemScope);
      itemContent = replacePlaceholders(itemContent, itemScope);
      expandedContent += itemContent;
    }

    result = result.slice(0, block.start) + expandedContent + result.slice(block.end);
  }

  return result;
}

/**
 * Process rich HTML content in the document
 * Finds placeholders whose values are HTML, converts to DOCX XML,
 * and replaces the enclosing <w:p> with multi-paragraph output
 */
export function processRichContent(xml, data, numState) {
  // Find all {{placeholder}} patterns in the XML
  const placeholderPattern = /\{\{([^#/}][^}]*)\}\}/g;
  let match;
  const htmlPlaceholders = [];

  while ((match = placeholderPattern.exec(xml)) !== null) {
    const key = match[1].trim();
    // Skip image placeholders and special keys
    if (key.startsWith('image:') || key.startsWith('_') || key.startsWith('__')) continue;

    const value = getNestedValue(data, key);
    if (isHtml(value)) {
      htmlPlaceholders.push({
        placeholder: match[0],
        key,
        value,
        index: match.index
      });
    }
  }

  if (htmlPlaceholders.length === 0) return xml;

  // Process from end to start to preserve positions
  let result = xml;
  for (let i = htmlPlaceholders.length - 1; i >= 0; i--) {
    const { placeholder, value } = htmlPlaceholders[i];
    const pos = result.indexOf(placeholder);
    if (pos === -1) continue;

    // Find the enclosing <w:p> element
    const pStart = findLastTagIndex(result, '<w:p', pos);
    let pEnd = result.indexOf('</w:p>', pos);
    if (pEnd !== -1) pEnd += '</w:p>'.length;

    if (pStart === -1 || pEnd === -1) continue;

    // Extract the existing paragraph to get its properties (styling from template)
    const existingPara = result.slice(pStart, pEnd);
    const pPrMatch = existingPara.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
    const templatePPr = pPrMatch ? pPrMatch[0] : '';

    // Convert HTML to DOCX paragraphs
    const docxParagraphs = htmlToDocxParagraphs(value, { numState });

    // For paragraphs that don't have their own style, inherit the template style
    const outputParas = docxParagraphs.map(para => {
      // Don't override headings, list styles, or other styled paragraphs
      if (para.includes('<w:pPr>') || para.includes('<w:pStyle')) return para;
      // Tables don't get paragraph properties
      if (para.startsWith('<w:tbl>')) return para;
      if (templatePPr) {
        return para.replace('<w:p>', `<w:p>${templatePPr}`);
      }
      return para;
    });

    result = result.slice(0, pStart) + outputParas.join('') + result.slice(pEnd);
  }

  return result;
}
