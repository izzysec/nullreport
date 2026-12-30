/**
 * Conditional processing for DOCX templates
 * Syntax: {{#if condition}}...{{/if}} or {{#if condition}}...{{else}}...{{/if}}
 *
 * Supported conditions:
 *   {{#if fieldName}}           - truthy check
 *   {{#if field == 'value'}}    - equality
 *   {{#if field != 'value'}}    - inequality
 *   {{#if field > 0}}           - greater than
 *   {{#if field >= 5}}          - greater or equal
 *   {{#if field < 10}}          - less than
 *   {{#if field <= 3}}          - less or equal
 */

import { getNestedValue } from './utils.js';

/**
 * Parse a condition string into its components
 * Returns { field, operator, value } or { field } for truthy checks
 */
function parseCondition(conditionStr) {
  const str = conditionStr.trim();

  // Try to match comparison operators
  const comparisonMatch = str.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);

  if (comparisonMatch) {
    let [, field, operator, value] = comparisonMatch;
    field = field.trim();
    value = value.trim();

    // Remove quotes from string values
    if ((value.startsWith("'") && value.endsWith("'")) ||
        (value.startsWith('"') && value.endsWith('"'))) {
      value = value.slice(1, -1);
    } else if (!isNaN(value)) {
      // Convert to number if it looks like one
      value = parseFloat(value);
    }

    return { field, operator, value };
  }

  // Simple truthy check
  return { field: str };
}

/**
 * Evaluate a parsed condition against data
 */
function evaluateCondition(condition, data) {
  const fieldValue = getNestedValue(data, condition.field);

  // Simple truthy check
  if (!condition.operator) {
    // Handle arrays - check if non-empty
    if (Array.isArray(fieldValue)) {
      return fieldValue.length > 0;
    }
    return Boolean(fieldValue);
  }

  // Comparison
  const { operator, value } = condition;

  // Convert field value to number if comparing with number
  let compareValue = fieldValue;
  if (typeof value === 'number' && typeof fieldValue === 'string') {
    compareValue = parseFloat(fieldValue) || 0;
  }

  switch (operator) {
    case '==':
      return compareValue == value;
    case '!=':
      return compareValue != value;
    case '>':
      return compareValue > value;
    case '>=':
      return compareValue >= value;
    case '<':
      return compareValue < value;
    case '<=':
      return compareValue <= value;
    default:
      return false;
  }
}

/**
 * Check if a position is inside a loop block {{#name}}...{{/name}}
 * Used to skip conditionals that are inside loops (they'll be processed by processLoops)
 */
function isInsideLoop(xml, pos) {
  // Find all loop starts before this position
  const loopStartPattern = /\{\{#(?!if\s)([^}]+)\}\}/g;
  let match;
  let loopStack = [];

  while ((match = loopStartPattern.exec(xml)) !== null) {
    if (match.index >= pos) break;

    const loopName = match[1].trim();
    const closeTag = `{{/${loopName}}}`;
    const closePos = xml.indexOf(closeTag, match.index);

    if (closePos === -1 || closePos > pos) {
      // We're inside this loop (no close before our position)
      loopStack.push(loopName);
    }
  }

  return loopStack.length > 0;
}

/**
 * Find the matching closing tag for an if block
 * Handles nested if blocks correctly
 */
function findClosingIf(xml, startPos) {
  let depth = 1;
  let pos = startPos;

  const ifPattern = /\{\{#if\s+[^}]+\}\}|\{\{\/if\}\}/g;
  ifPattern.lastIndex = startPos;

  let match;
  while ((match = ifPattern.exec(xml)) !== null) {
    if (match[0].startsWith('{{#if')) {
      depth++;
    } else {
      depth--;
      if (depth === 0) {
        return match.index;
      }
    }
  }

  return -1;
}

/**
 * Find else marker within an if block (not inside nested ifs)
 */
function findElse(xml, startPos, endPos) {
  let depth = 0;
  const content = xml.slice(startPos, endPos);

  const pattern = /\{\{#if\s+[^}]+\}\}|\{\{\/if\}\}|\{\{else\}\}/g;
  let match;

  while ((match = pattern.exec(content)) !== null) {
    if (match[0].startsWith('{{#if')) {
      depth++;
    } else if (match[0] === '{{/if}}') {
      depth--;
    } else if (match[0] === '{{else}}' && depth === 0) {
      return startPos + match.index;
    }
  }

  return -1;
}

/**
 * Process conditionals in XML
 * Finds {{#if condition}}...{{/if}} blocks and evaluates them
 * @param {string} xml - The XML content
 * @param {object} data - Data for evaluating conditions
 * @param {boolean} skipInsideLoops - If true, skip conditionals inside loop blocks
 */
export function processConditionals(xml, data, skipInsideLoops = false) {
  const ifPattern = /\{\{#if\s+([^}]+)\}\}/g;
  let result = xml;
  let match;

  // Find all if blocks (process from end to preserve positions)
  const blocks = [];
  while ((match = ifPattern.exec(xml)) !== null) {
    // Skip if inside a loop and skipInsideLoops is true
    if (skipInsideLoops && isInsideLoop(xml, match.index)) {
      continue;
    }
    blocks.push({
      condition: match[1].trim(),
      markerStart: match.index,
      markerEnd: match.index + match[0].length,
      marker: match[0]
    });
  }

  // Process in reverse order
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    const closingPos = findClosingIf(result, block.markerEnd);

    if (closingPos === -1) {
      console.warn(`Warning: No closing {{/if}} found for condition: ${block.condition}`);
      continue;
    }

    const closingEnd = closingPos + '{{/if}}'.length;

    // Check for else
    const elsePos = findElse(result, block.markerEnd, closingPos);

    // Parse and evaluate condition
    const parsed = parseCondition(block.condition);
    const isTrue = evaluateCondition(parsed, data);

    let replacement;
    if (elsePos !== -1) {
      // Has else block
      const ifContent = result.slice(block.markerEnd, elsePos);
      const elseContent = result.slice(elsePos + '{{else}}'.length, closingPos);
      replacement = isTrue ? ifContent : elseContent;
    } else {
      // No else block
      const ifContent = result.slice(block.markerEnd, closingPos);
      replacement = isTrue ? ifContent : '';
    }

    result = result.slice(0, block.markerStart) + replacement + result.slice(closingEnd);
  }

  return result;
}
