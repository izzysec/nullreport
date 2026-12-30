/**
 * Image processing for DOCX templates
 * Handles image markers from HTML content (created by html.js)
 * Format: {{image:=src}} or {{image:=src|width|align}}
 */

import { readFileSync } from 'fs';
import { escapeXml } from './utils.js';
import { getNestedValue } from './utils.js';

// EMU (English Metric Units) conversion: 914400 EMU = 1 inch
const EMU_PER_INCH = 914400;
const EMU_PER_PX = EMU_PER_INCH / 96; // assuming 96 DPI

/**
 * Get image dimensions from buffer
 * Supports PNG, JPEG, and GIF
 */
function getImageDimensions(buffer) {
  const buf = Buffer.from(buffer);

  // PNG: bytes 16-23 contain width and height as 4-byte big-endian integers
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return { width, height, type: 'png', mime: 'image/png', ext: 'png' };
  }

  // JPEG: need to parse segments to find SOF0/SOF2
  if (buf[0] === 0xFF && buf[1] === 0xD8) {
    let offset = 2;
    while (offset < buf.length) {
      if (buf[offset] !== 0xFF) break;
      const marker = buf[offset + 1];
      // SOF0 (0xC0) or SOF2 (0xC2) contain dimensions
      if (marker === 0xC0 || marker === 0xC2) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return { width, height, type: 'jpeg', mime: 'image/jpeg', ext: 'jpeg' };
      }
      // Skip to next segment
      const segmentLength = buf.readUInt16BE(offset + 2);
      offset += 2 + segmentLength;
    }
    // Default fallback for JPEG
    return { width: 400, height: 300, type: 'jpeg', mime: 'image/jpeg', ext: 'jpeg' };
  }

  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    return { width, height, type: 'gif', mime: 'image/gif', ext: 'gif' };
  }

  // Unknown - return default
  return { width: 400, height: 300, type: 'png', mime: 'image/png', ext: 'png' };
}

/**
 * Parse width string like "400px" or "auto" to pixels
 */
function parseWidth(width) {
  if (!width || width === 'auto') return null;
  if (typeof width === 'number') return width;
  const match = String(width).match(/^(\d+)(px)?$/);
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Generate the XML for an inline image
 * @param {string} rId - Relationship ID
 * @param {number} naturalWidth - Natural image width in pixels
 * @param {number} naturalHeight - Natural image height in pixels
 * @param {number} imageId - Unique image ID
 * @param {string} name - Image filename
 * @param {object} options - Optional settings
 * @param {number|string} options.width - User-specified width in pixels or "400px"
 * @param {number|string} options.height - User-specified height in pixels
 * @param {string} options.align - Alignment: 'left', 'center', 'right'
 */
function generateImageXml(rId, naturalWidth, naturalHeight, imageId, name, options = {}) {
  const userWidth = parseWidth(options.width);
  const userHeight = parseWidth(options.height);
  const align = options.align || options.alignment || 'left';

  // Determine final dimensions
  let finalWidth = naturalWidth;
  let finalHeight = naturalHeight;

  if (userWidth && userHeight) {
    // Both specified - use as-is
    finalWidth = userWidth;
    finalHeight = userHeight;
  } else if (userWidth) {
    // Only width specified - calculate height maintaining aspect ratio
    const scale = userWidth / naturalWidth;
    finalWidth = userWidth;
    finalHeight = Math.round(naturalHeight * scale);
  } else if (userHeight) {
    // Only height specified - calculate width maintaining aspect ratio
    const scale = userHeight / naturalHeight;
    finalHeight = userHeight;
    finalWidth = Math.round(naturalWidth * scale);
  }

  // Convert pixels to EMU
  const maxWidthEmu = 6 * EMU_PER_INCH;
  let widthEmu = Math.round(finalWidth * EMU_PER_PX);
  let heightEmu = Math.round(finalHeight * EMU_PER_PX);

  // Scale down if too wide (only if user didn't specify dimensions)
  if (!userWidth && !userHeight && widthEmu > maxWidthEmu) {
    const scale = maxWidthEmu / widthEmu;
    widthEmu = maxWidthEmu;
    heightEmu = Math.round(heightEmu * scale);
  }

  // Build the drawing XML (compact, no extra whitespace)
  const drawingXml = `<w:r><w:drawing>` +
    `<wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${widthEmu}" cy="${heightEmu}"/>` +
    `<wp:docPr id="${imageId}" name="${name}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${imageId}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic>` +
    `</wp:inline></w:drawing></w:r>`;

  return { drawingXml, align };
}

/**
 * Process images in the document
 * Finds image markers (from HTML content) and replaces them with actual images
 */
export async function processImages(xml, data, zip, relsFile = 'word/_rels/document.xml.rels') {
  // Find all image markers: {{image:=src}} or {{image:=src|width|align}}
  const imagePattern = /\{\{image:=([^}]+)\}\}/g;
  const matches = [...xml.matchAll(imagePattern)];

  if (matches.length === 0) {
    return xml;
  }

  // Load existing relationships
  let relsXml = await zip.file(relsFile)?.async('string');
  if (!relsXml) {
    // Create new relationships file
    relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`;
  }

  // Find highest existing rId and image number
  const rIdMatches = [...relsXml.matchAll(/Id="rId(\d+)"/g)];
  let maxRId = rIdMatches.length > 0 ? Math.max(...rIdMatches.map(m => parseInt(m[1]))) : 0;

  const mediaFiles = Object.keys(zip.files).filter(f => f.startsWith('word/media/'));
  let imageCount = mediaFiles.length;

  // Load content types
  let contentTypesXml = await zip.file('[Content_Types].xml')?.async('string') || '';

  let result = xml;

  for (const match of matches) {
    const placeholder = match[0];
    const markerContent = match[1].trim();

    // Parse marker: src or src|width|align
    const parts = markerContent.split('|');
    const imageSource = parts[0];
    const imageOptions = {
      width: parts[1] || null,
      align: parts[2] || null
    };

    if (!imageSource) {
      // No image source - remove placeholder
      result = result.replace(placeholder, '');
      continue;
    }

    // Get image buffer
    let imageBuffer;
    if (Buffer.isBuffer(imageSource)) {
      imageBuffer = imageSource;
    } else if (imageSource instanceof Uint8Array) {
      imageBuffer = Buffer.from(imageSource);
    } else if (typeof imageSource === 'string') {
      if (imageSource.startsWith('data:')) {
        // Base64 data URL: data:image/png;base64,iVBOR...
        const base64Match = imageSource.match(/^data:image\/[^;]+;base64,(.+)$/);
        if (base64Match) {
          imageBuffer = Buffer.from(base64Match[1], 'base64');
        } else {
          result = result.replace(placeholder, '');
          continue;
        }
      } else {
        // File path
        try {
          imageBuffer = readFileSync(imageSource);
        } catch (err) {
          console.warn(`Warning: Could not read image file: ${imageSource}`);
          result = result.replace(placeholder, '');
          continue;
        }
      }
    } else if (imageSource && typeof imageSource === 'object' && imageSource.buffer) {
      // Object with buffer property
      imageBuffer = Buffer.isBuffer(imageSource.buffer) ? imageSource.buffer : Buffer.from(imageSource.buffer);
    } else {
      result = result.replace(placeholder, '');
      continue;
    }

    // Get image dimensions and type
    const dims = getImageDimensions(imageBuffer);

    // Generate IDs
    maxRId++;
    imageCount++;
    const rId = `rId${maxRId}`;
    const imageName = `image${imageCount}.${dims.ext}`;
    const imageId = imageCount;

    // Add image to media folder
    zip.file(`word/media/${imageName}`, imageBuffer);

    // Add relationship
    const newRel = `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${imageName}"/>`;
    relsXml = relsXml.replace('</Relationships>', `  ${newRel}\n</Relationships>`);

    // Add content type if not present
    const extLower = dims.ext.toLowerCase();
    if (!contentTypesXml.includes(`Extension="${extLower}"`)) {
      const contentTypeEntry = `<Default Extension="${extLower}" ContentType="${dims.mime}"/>`;
      // Insert after the opening <Types ...> tag
      contentTypesXml = contentTypesXml.replace(
        /(<Types[^>]*>)/,
        `$1\n  ${contentTypeEntry}`
      );
    }

    // Generate image XML with options
    const { drawingXml, align } = generateImageXml(rId, dims.width, dims.height, imageId, imageName, imageOptions);

    // Find and replace the entire <w:r>...</w:r> containing the placeholder
    // This prevents invalid nesting (can't have <w:r> inside <w:t>)
    const placeholderPos = result.indexOf(placeholder);
    if (placeholderPos !== -1) {
      // Find the enclosing <w:r> element
      const rStart = result.lastIndexOf('<w:r', placeholderPos);
      const rEnd = result.indexOf('</w:r>', placeholderPos);

      if (rStart !== -1 && rEnd !== -1) {
        // Check if we need alignment
        if (align === 'center' || align === 'right') {
          // Find the enclosing <w:p> element
          // Use a proper search that doesn't match <w:pPr> etc.
          let pStart = rStart;
          while (pStart >= 0) {
            pStart = result.lastIndexOf('<w:p', pStart - 1);
            if (pStart === -1) break;
            const nextChar = result[pStart + 4]; // char after '<w:p'
            if (nextChar === '>' || nextChar === ' ') break; // Found <w:p> or <w:p ...>
          }
          const pEnd = result.indexOf('</w:p>', rEnd);

          if (pStart !== -1 && pEnd !== -1) {
            // Extract the original <w:p ...> opening tag (preserve attributes like w14:paraId)
            const pTagEnd = result.indexOf('>', pStart) + 1;
            const originalPTag = result.slice(pStart, pTagEnd);
            const paragraphInner = result.slice(pTagEnd, pEnd);

            // Check if there's an existing <w:pPr> in this paragraph
            const existingPPrMatch = paragraphInner.match(/^(\s*<w:pPr[^>]*>)([\s\S]*?)(<\/w:pPr>)/);

            let pPrSection;
            if (existingPPrMatch) {
              // Merge: add <w:jc> to existing pPr (or replace if exists)
              const pPrContent = existingPPrMatch[2];
              if (pPrContent.includes('<w:jc')) {
                pPrSection = existingPPrMatch[0].replace(/<w:jc[^/]*\/>/, `<w:jc w:val="${align}"/>`);
              } else {
                pPrSection = existingPPrMatch[1] + pPrContent + `<w:jc w:val="${align}"/>` + existingPPrMatch[3];
              }
            } else {
              pPrSection = `<w:pPr><w:jc w:val="${align}"/></w:pPr>`;
            }

            // Build new paragraph: original opening tag + pPr + image + closing tag
            const alignedParagraph = `${originalPTag}${pPrSection}${drawingXml}</w:p>`;
            result = result.slice(0, pStart) + alignedParagraph + result.slice(pEnd + '</w:p>'.length);
          } else {
            // Fallback: just replace the run
            result = result.slice(0, rStart) + drawingXml + result.slice(rEnd + '</w:r>'.length);
          }
        } else {
          // Left alignment (default) - just replace the run
          result = result.slice(0, rStart) + drawingXml + result.slice(rEnd + '</w:r>'.length);
        }
      } else {
        // Fallback: just replace placeholder
        result = result.replace(placeholder, drawingXml);
      }
    }
  }

  // Save updated relationships and content types
  zip.file(relsFile, relsXml);
  zip.file('[Content_Types].xml', contentTypesXml);

  return result;
}
