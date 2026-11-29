/** Checks a learner's review. Returns { rating, body } or { error }. */
export function validateReview(input = {}) {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: 'Choose a rating from 1 to 5 stars.' };
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (body.length > 2000) return { error: 'A review can be at most 2000 characters.' };
  return { rating, body };
}

/** "4.6" style label, or '' when there are no ratings yet. */
export function ratingLabel(average, count) {
  if (!count) return '';
  return (Math.round(Number(average) * 10) / 10).toFixed(1);
}
