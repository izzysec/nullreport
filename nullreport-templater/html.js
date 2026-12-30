/**
 * HTML-to-DOCX conversion
 * Converts HTML content (from TipTap editor) to OOXML paragraphs
 */

import { parse as parseHtml } from 'node-html-parser';
import { escapeXml, decodeHtmlEntities } from './utils.js';

// Tags that indicate a value is HTML content, not plain text
const HTML_BLOCK_TAGS = /^<(p|h[1-6]|ul|ol|blockquote|pre|table|div)[\s>]/i;

// Common named colors to hex mapping
const NAMED_COLORS = {
  black: '000000', white: 'FFFFFF', red: 'FF0000', green: '00FF00', blue: '0000FF',
  yellow: 'FFFF00', cyan: '00FFFF', magenta: 'FF00FF', orange: 'FFA500', pink: 'FFC0CB',
  purple: '800080', gray: '808080', grey: '808080', navy: '000080', teal: '008080',
  maroon: '800000', olive: '808000', lime: '00FF00', aqua: '00FFFF', silver: 'C0C0C0',
};

/**
 * Parse various color formats to 6-char hex (without #)
 * Supports: #RGB, #RRGGBB, rgb(r,g,b), rgba(r,g,b,a), named colors
 */
function parseColorToHex(color) {
  if (!color) return null;
  color = color.trim().toLowerCase();

  // Already hex: #RGB or #RRGGBB
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 3) {
      // Expand #RGB to #RRGGBB
      return (hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]).toUpperCase();
    }
    if (hex.length === 6) {
      return hex.toUpperCase();
    }
    return null;
  }

  // rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Math.min(255, parseInt(rgbMatch[1], 10)).toString(16).padStart(2, '0');
    const g = Math.min(255, parseInt(rgbMatch[2], 10)).toString(16).padStart(2, '0');
    const b = Math.min(255, parseInt(rgbMatch[3], 10)).toString(16).padStart(2, '0');
    return (r + g + b).toUpperCase();
  }

  // Named color
  if (NAMED_COLORS[color]) {
    return NAMED_COLORS[color];
  }

  return null;
}

export function isHtml(value) {
  return typeof value === 'string' && HTML_BLOCK_TAGS.test(value.trim());
}

/**
 * Handle inline <img> tags from HTML content
 * Converts to image markers for processImages to handle
 * Extracts width from style attribute and alignment from data attribute or parent
 */
export function handleInlineImage(imgNode, parentAlign = null) {
  const src = imgNode.getAttribute('src') || '';
  if (!src) return '';

  // Extract width from style attribute (e.g., style="width: 400px")
  const style = imgNode.getAttribute('style') || '';
  const widthMatch = style.match(/width:\s*(\d+)px/i);
  const width = widthMatch ? widthMatch[1] : '';

  // Extract alignment from data attribute or parent
  const align = imgNode.getAttribute('data-align') || parentAlign || '';

  // Build marker with optional width and alignment
  // Format: {{image:=src|width|align}}
  let marker;
  if (width || align) {
    marker = `{{image:=${src}|${width}|${align}}}`;
  } else {
    marker = `{{image:=${src}}}`;
  }

  return `<w:r><w:t xml:space="preserve">${marker}</w:t></w:r>`;
}

/**
 * Convert inline child nodes to DOCX run XML
 * Handles text, bold, italic, underline, strikethrough, code
 */
export function inlineNodesToRuns(nodes, inheritedMarks = []) {
  let runs = '';
  for (const node of nodes) {
    if (node.nodeType === 3) {
      // Text node
      const text = decodeHtmlEntities(node.rawText);
      if (!text) continue;
      let rPr = '';
      if (inheritedMarks.length > 0) {
        rPr = `<w:rPr>${inheritedMarks.join('')}</w:rPr>`;
      }
      runs += `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
    } else if (node.nodeType === 1) {
      // Element node - check for inline formatting
      const tag = node.tagName?.toLowerCase();
      const newMarks = [...inheritedMarks];

      switch (tag) {
        case 'strong':
        case 'b':
          newMarks.push('<w:b/>');
          break;
        case 'em':
        case 'i':
          newMarks.push('<w:i/>');
          break;
        case 'u':
          newMarks.push('<w:u w:val="single"/>');
          break;
        case 's':
        case 'del':
          newMarks.push('<w:strike/>');
          break;
        case 'code':
          newMarks.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>');
          break;
        case 'mark': {
          // <mark> is for highlighting - data-color means background color
          const style = node.getAttribute('style') || '';

          // Background from style
          const bgMatch = style.match(/(?:^|;)\s*background(?:-color)?:\s*([^;]+)/i);
          if (bgMatch) {
            const bgVal = parseColorToHex(bgMatch[1].trim());
            if (bgVal) {
              newMarks.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bgVal}"/>`);
            }
          }

          // data-color on <mark> = highlight color (NOT text color)
          const dataColor = node.getAttribute('data-color');
          if (dataColor) {
            const bgVal = parseColorToHex(dataColor);
            if (bgVal) {
              newMarks.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bgVal}"/>`);
            }
          }
          break;
        }
        case 'span': {
          // <span> handles both text color and background
          const style = node.getAttribute('style') || '';

          // Text color: style="color: #ff0000"
          const colorMatch = style.match(/(?:^|;)\s*color:\s*([^;]+)/i);
          if (colorMatch) {
            const colorVal = parseColorToHex(colorMatch[1].trim());
            if (colorVal) {
              newMarks.push(`<w:color w:val="${colorVal}"/>`);
            }
          }

          // Background/highlight: style="background-color: #ffff00"
          const bgMatch = style.match(/(?:^|;)\s*background(?:-color)?:\s*([^;]+)/i);
          if (bgMatch) {
            const bgVal = parseColorToHex(bgMatch[1].trim());
            if (bgVal) {
              newMarks.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bgVal}"/>`);
            }
          }

          // data-color on <span> = text color
          const dataColor = node.getAttribute('data-color');
          if (dataColor) {
            const colorVal = parseColorToHex(dataColor);
            if (colorVal) {
              newMarks.push(`<w:color w:val="${colorVal}"/>`);
            }
          }

          // data-background-color = highlight
          const dataBg = node.getAttribute('data-background-color');
          if (dataBg) {
            const bgVal = parseColorToHex(dataBg);
            if (bgVal) {
              newMarks.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bgVal}"/>`);
            }
          }
          break;
        }
        case 'a': {
          // Hyperlinks handled via {{__richlink:N}} markers, resolved later
          const href = node.getAttribute('href');
          if (href) {
            newMarks.push('__LINK__' + href);
          }
          break;
        }
        case 'br':
          runs += '<w:r><w:br/></w:r>';
          continue;
        case 'img':
          // Inline images - insert a marker that processImages will pick up later
          runs += handleInlineImage(node);
          continue;
      }

      // Check if this is a link element
      const linkIdx = newMarks.findIndex(m => m.startsWith('__LINK__'));
      if (linkIdx !== -1) {
        const href = newMarks[linkIdx].slice(8);
        const cleanMarks = newMarks.filter((_, i) => i !== linkIdx);
        // Add link styling
        cleanMarks.push('<w:color w:val="0563C1"/>');
        cleanMarks.push('<w:u w:val="single"/>');
        // Generate a placeholder that will be resolved to a real hyperlink
        const innerRuns = inlineNodesToRuns(node.childNodes, cleanMarks);
        runs += `{{__hyperlink:${escapeXml(href)}}}${innerRuns}{{/__hyperlink}}`;
      } else {
        runs += inlineNodesToRuns(node.childNodes, newMarks);
      }
    }
  }
  return runs;
}

/**
 * Convert <ul>/<ol> to DOCX list paragraphs
 */
export function convertList(listNode, isOrdered, depth, numState) {
  const paragraphs = [];
  const numId = isOrdered ? (numState?.orderedNumId || 100) : (numState?.bulletNumId || 101);

  for (const li of listNode.childNodes) {
    if (li.nodeType !== 1 || li.tagName?.toLowerCase() !== 'li') continue;

    // Separate inline content from nested lists
    const inlineNodes = [];
    const nestedLists = [];
    for (const child of li.childNodes) {
      if (child.nodeType === 1 && (child.tagName?.toLowerCase() === 'ul' || child.tagName?.toLowerCase() === 'ol')) {
        nestedLists.push(child);
      } else {
        inlineNodes.push(child);
      }
    }

    // The li's own text as a list paragraph
    const runs = inlineNodesToRuns(inlineNodes);
    paragraphs.push(
      `<w:p><w:pPr>` +
      `<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${numId}"/></w:numPr>` +
      `</w:pPr>${runs}</w:p>`
    );

    // Process nested lists
    for (const nested of nestedLists) {
      const nestedOrdered = nested.tagName?.toLowerCase() === 'ol';
      paragraphs.push(...convertList(nested, nestedOrdered, depth + 1, numState));
    }
  }

  return paragraphs;
}

/**
 * Convert <table> to DOCX table XML
 */
export function convertTable(tableNode) {
  // Count columns from the first row
  const rows = tableNode.querySelectorAll('tr');
  let colCount = 0;
  if (rows.length > 0) {
    colCount = rows[0].querySelectorAll('td, th').length;
  }

  let xml = '<w:tbl>';
  // Table properties with explicit borders (no style reference)
  xml += '<w:tblPr>' +
    '<w:tblW w:w="0" w:type="auto"/>' +
    '<w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>' +
    '</w:tblBorders>' +
    '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>' +
    '</w:tblPr>';

  // tblGrid is required by OOXML schema
  xml += '<w:tblGrid>';
  for (let i = 0; i < colCount; i++) {
    xml += '<w:gridCol w:w="0"/>';
  }
  xml += '</w:tblGrid>';

  for (const tr of rows) {
    xml += '<w:tr>';
    const cells = tr.querySelectorAll('td, th');
    for (const cell of cells) {
      const isHeader = cell.tagName?.toLowerCase() === 'th';
      const runs = inlineNodesToRuns(cell.childNodes, isHeader ? ['<w:b/>'] : []);
      xml += `<w:tc><w:p>${runs}</w:p></w:tc>`;
    }
    xml += '</w:tr>';
  }

  xml += '</w:tbl>';
  return xml;
}

/**
 * Convert parsed HTML to DOCX XML paragraphs
 * Returns an array of w:p elements as strings
 */
export function htmlToDocxParagraphs(html, context = {}) {
  const root = parseHtml(html, {
    blockTextElements: { script: true, noscript: true, style: true }
  });
  const paragraphs = [];
  const { numState } = context;

  for (const node of root.childNodes) {
    if (node.nodeType === 3) {
      // Top-level text node - wrap in a paragraph
      const text = decodeHtmlEntities(node.rawText).trim();
      if (!text) continue;
      paragraphs.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`);
      continue;
    }

    if (node.nodeType !== 1) continue;
    const tag = node.tagName?.toLowerCase();

    switch (tag) {
      case 'p':
        paragraphs.push(`<w:p>${inlineNodesToRuns(node.childNodes)}</w:p>`);
        break;

      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const level = tag[1];
        paragraphs.push(`<w:p><w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr>${inlineNodesToRuns(node.childNodes)}</w:p>`);
        break;
      }

      case 'ul': {
        const listParas = convertList(node, false, 0, numState);
        paragraphs.push(...listParas);
        break;
      }

      case 'ol': {
        // Allocate a unique numId per <ol> so independent lists restart — but
        // honor the `start` attribute, so a list continued after an interrupting
        // block (e.g. an image splits it into <ol>…<img><ol start="2">) keeps
        // counting (2, 3…) instead of restarting at 1.
        let olNumId = numState?.orderedNumId || 1;
        const startAttr = parseInt(node.getAttribute('start'), 10);
        const start = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
        if (numState && numState.nextNumId) {
          olNumId = numState.nextNumId++;
          numState.newOrderedNumIds = numState.newOrderedNumIds || [];
          numState.newOrderedNumIds.push({ numId: olNumId, start });
        }
        const olState = { ...numState, orderedNumId: olNumId };
        const listParas = convertList(node, true, 0, olState);
        paragraphs.push(...listParas);
        break;
      }

      case 'blockquote': {
        // Indent and recurse - inner content could be <p> tags
        const innerHtml = node.innerHTML;
        const innerParas = htmlToDocxParagraphs(innerHtml, context);
        for (const para of innerParas) {
          // Add left indent to each paragraph
          if (para.includes('<w:pPr>')) {
            paragraphs.push(para.replace('<w:pPr>', '<w:pPr><w:ind w:left="720"/>'));
          } else {
            paragraphs.push(para.replace('<w:p>', '<w:p><w:pPr><w:ind w:left="720"/></w:pPr>'));
          }
        }
        break;
      }

      case 'pre': {
        // Code block - look for inner <code>
        const codeNode = node.querySelector('code');
        const codeText = decodeHtmlEntities(codeNode ? codeNode.textContent : node.textContent);
        const lines = codeText.split('\n');
        for (const line of lines) {
          paragraphs.push(
            `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:pPr>` +
            `<w:r><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/></w:rPr>` +
            `<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
          );
        }
        break;
      }

      case 'table':
        paragraphs.push(convertTable(node));
        break;

      case 'img': {
        // Block-level image (not nested inside <p>)
        const imgRun = handleInlineImage(node);
        if (imgRun) {
          paragraphs.push(`<w:p>${imgRun}</w:p>`);
        }
        break;
      }

      case 'div': {
        // Check if this is an image wrapper div (TipTap outputs <div style="text-align: center"><img ...></div>)
        const innerImg = node.querySelector('img');
        if (innerImg && node.childNodes.length === 1) {
          // Extract alignment from div style
          const divStyle = node.getAttribute('style') || '';
          const alignMatch = divStyle.match(/text-align:\s*(left|center|right)/i);
          const align = alignMatch ? alignMatch[1].toLowerCase() : '';

          const imgRun = handleInlineImage(innerImg, align);
          if (imgRun) {
            paragraphs.push(`<w:p>${imgRun}</w:p>`);
          }
        } else {
          // Regular div - recurse into children
          const innerParas = htmlToDocxParagraphs(node.innerHTML, context);
          paragraphs.push(...innerParas);
        }
        break;
      }

      default:
        // Unknown block element - treat like a paragraph
        paragraphs.push(`<w:p>${inlineNodesToRuns(node.childNodes)}</w:p>`);
        break;
    }
  }

  return paragraphs;
}
