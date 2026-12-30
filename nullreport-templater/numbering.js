/**
 * List numbering management for DOCX
 * Injects our own bullet + ordered list definitions with high IDs to avoid conflicts
 */

// Use high IDs to avoid conflicts with template's existing definitions
const ABSTRACT_NUM_ORDERED = 100;
const ABSTRACT_NUM_BULLET = 101;
const NUM_ID_ORDERED = 100;
const NUM_ID_BULLET = 101;

// Our ordered list definition (1, 2, 3 / a, b, c / i, ii, iii)
const ORDERED_ABSTRACT_NUM = `
  <w:abstractNum w:abstractNumId="${ABSTRACT_NUM_ORDERED}">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:suff w:val="space"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:suff w:val="space"/><w:lvlText w:val="%2."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:suff w:val="space"/><w:lvlText w:val="%3."/><w:lvlJc w:val="right"/><w:pPr><w:ind w:left="1080" w:hanging="360"/></w:pPr></w:lvl>
  </w:abstractNum>`;

// Our bullet list definition (•, ○, ▪)
// Minimal indent - bullets start at left margin
// Using Arial font with larger size for better bullet visibility
const BULLET_ABSTRACT_NUM = `
  <w:abstractNum w:abstractNumId="${ABSTRACT_NUM_BULLET}">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:suff w:val="space"/><w:lvlText w:val="\u2022"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:hint="default"/><w:sz w:val="28"/></w:rPr></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:suff w:val="space"/><w:lvlText w:val="\u25E6"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:hint="default"/><w:sz w:val="24"/></w:rPr></w:lvl>
    <w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:suff w:val="space"/><w:lvlText w:val="\u25AA"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1080" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:hint="default"/><w:sz w:val="22"/></w:rPr></w:lvl>
  </w:abstractNum>`;

// Num entries that link numId to abstractNumId
const NUM_ENTRIES = `
  <w:num w:numId="${NUM_ID_ORDERED}"><w:abstractNumId w:val="${ABSTRACT_NUM_ORDERED}"/></w:num>
  <w:num w:numId="${NUM_ID_BULLET}"><w:abstractNumId w:val="${ABSTRACT_NUM_BULLET}"/></w:num>`;

/**
 * Ensure word/numbering.xml has our bullet + ordered list definitions
 * Always injects our definitions with high IDs (100, 101) to avoid conflicts
 * Returns a numState object for tracking list numbering across the document
 */
export async function ensureNumberingXml(zip) {
  const existing = await zip.file('word/numbering.xml')?.async('string');

  if (existing) {
    // Check if our definitions are already injected
    if (existing.includes(`w:abstractNumId="${ABSTRACT_NUM_ORDERED}"`) &&
        existing.includes(`w:abstractNumId="${ABSTRACT_NUM_BULLET}"`)) {
      // Already has our definitions
      return {
        bulletNumId: NUM_ID_BULLET,
        orderedNumId: NUM_ID_ORDERED,
        nextNumId: NUM_ID_ORDERED + 2,
        newOrderedNumIds: []
      };
    }

    // Inject our definitions into existing numbering.xml
    let updated = existing;

    // Insert abstractNum definitions before </w:numbering> or before first <w:num>
    const numTagPos = updated.indexOf('<w:num ');
    const insertAbstractPos = numTagPos !== -1 ? numTagPos : updated.indexOf('</w:numbering>');

    if (insertAbstractPos !== -1) {
      updated = updated.slice(0, insertAbstractPos) +
        ORDERED_ABSTRACT_NUM + BULLET_ABSTRACT_NUM +
        updated.slice(insertAbstractPos);
    }

    // Insert num entries before </w:numbering>
    updated = updated.replace('</w:numbering>', NUM_ENTRIES + '\n</w:numbering>');

    zip.file('word/numbering.xml', updated);
  } else {
    // Create new numbering.xml from scratch
    const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${ORDERED_ABSTRACT_NUM}
  ${BULLET_ABSTRACT_NUM}
  ${NUM_ENTRIES}
</w:numbering>`;

    zip.file('word/numbering.xml', numberingXml);
  }

  // Ensure numbering.xml is referenced in content types
  let contentTypes = await zip.file('[Content_Types].xml')?.async('string') || '';
  if (!contentTypes.includes('numbering.xml')) {
    contentTypes = contentTypes.replace(
      '</Types>',
      '  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>\n</Types>'
    );
    zip.file('[Content_Types].xml', contentTypes);
  }

  // Ensure numbering.xml is referenced in relationships
  let rels = await zip.file('word/_rels/document.xml.rels')?.async('string') || '';
  if (!rels.includes('numbering.xml')) {
    rels = rels.replace(
      '</Relationships>',
      '  <Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>\n</Relationships>'
    );
    zip.file('word/_rels/document.xml.rels', rels);
  }

  return {
    bulletNumId: NUM_ID_BULLET,
    orderedNumId: NUM_ID_ORDERED,
    nextNumId: NUM_ID_ORDERED + 2,
    newOrderedNumIds: []
  };
}
