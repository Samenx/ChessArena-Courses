/** Short localized date for bot pages. */
export const dateLabel = value => (value ? new Date(value).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
