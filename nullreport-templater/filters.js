/**
 * Filter processing for template placeholders
 * Syntax: {{field | filterName:'arg'}}
 *
 * Supported filters:
 *   {{field | d:'N/A'}}           - Default value if empty
 *   {{field | default:'N/A'}}     - Same as d
 *   {{field | upper}}             - UPPERCASE
 *   {{field | lower}}             - lowercase
 *   {{field | title}}             - Title Case
 *   {{field | capitalize}}        - Capitalize first letter
 *   {{date | date:'short'}}       - Format date (short, long, iso, or custom format)
 *   {{_num | changeID:'VULN'}}    - Format as ID with prefix (VULN-001, VULN-002, etc.)
 */

/**
 * Apply a filter to a value
 * @param {any} value - The value to filter
 * @param {string} filterName - Name of the filter
 * @param {string} filterArg - Optional argument for the filter
 * @returns {any} - The filtered value
 */
function applyFilter(value, filterName, filterArg) {
  switch (filterName) {
    case 'd':
    case 'default':
      // Return default if value is empty/null/undefined
      if (value === undefined || value === null || value === '') {
        return filterArg || '';
      }
      return value;

    case 'upper':
    case 'uppercase':
      return String(value || '').toUpperCase();

    case 'lower':
    case 'lowercase':
      return String(value || '').toLowerCase();

    case 'title':
    case 'titlecase':
      return String(value || '').replace(/\b\w/g, c => c.toUpperCase());

    case 'capitalize':
    case 'capfirst':
      const str = String(value || '');
      return str.charAt(0).toUpperCase() + str.slice(1);

    case 'date':
    case 'formatDate':
      return formatDate(value, filterArg);

    case 'changeID':
    case 'id':
      // Format number as ID with prefix: VULN-001, F-002, etc.
      const prefix = filterArg || 'ID';
      const num = parseInt(value, 10) || 0;
      return `${prefix}-${String(num).padStart(3, '0')}`;

    default:
      // Unknown filter - return value unchanged
      return value;
  }
}

/**
 * Format a date value
 * @param {string|Date} value - Date string or Date object
 * @param {string} format - Format: 'short', 'long', 'iso', or custom
 */
function formatDate(value, format = 'short') {
  if (!value) return '';

  let date;
  if (value instanceof Date) {
    date = value;
  } else {
    date = new Date(value);
    if (isNaN(date.getTime())) {
      return String(value); // Return as-is if invalid
    }
  }

  switch (format) {
    case 'short':
      // MM/DD/YYYY
      return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;

    case 'long':
      // January 15, 2024
      const months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
      return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;

    case 'iso':
      // 2024-01-15
      return date.toISOString().split('T')[0];

    case 'us':
      // January 15, 2024
      return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    case 'eu':
      // 15 January 2024
      return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });

    default:
      // Custom format or fallback to short
      return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
  }
}

/**
 * Parse a placeholder with potential filters
 * Input: "field | d:'N/A' | upper"
 * Output: { field: 'field', filters: [{ name: 'd', arg: 'N/A' }, { name: 'upper', arg: null }] }
 */
export function parseFilters(placeholder) {
  const parts = placeholder.split('|').map(p => p.trim());
  const field = parts[0];
  const filters = [];

  for (let i = 1; i < parts.length; i++) {
    const filterPart = parts[i];

    // Match filter name and optional argument: d:'value' or just upper
    const match = filterPart.match(/^(\w+)(?::(['"]?)([^'"]*)\2)?$/);

    if (match) {
      filters.push({
        name: match[1],
        arg: match[3] || null
      });
    }
  }

  return { field, filters };
}

/**
 * Apply all filters to a value
 * @param {any} value - The initial value
 * @param {Array} filters - Array of { name, arg } filter objects
 * @returns {any} - The value after all filters applied
 */
export function applyFilters(value, filters) {
  let result = value;

  for (const filter of filters) {
    result = applyFilter(result, filter.name, filter.arg);
  }

  return result;
}
