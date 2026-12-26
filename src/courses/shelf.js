import { categoriesOf } from './metadata.js';

export const ANY_SHELF = { query: '', category: 'All', level: 'All', price: 'All', sort: 'oldest' };

const price = book => Number(book.price) || 0;
const SORTS = {
  cheapest: (a, b) => price(a) - price(b),
  dearest: (a, b) => price(b) - price(a),
  shortest: (a, b) => (a.lessons?.length || 0) - (b.lessons?.length || 0),
};

/** The published courses that match the filters of the Courses page, in the chosen order. */
export function filterShelf(books, filters = {}) {
  const f = { ...ANY_SHELF, ...filters };
  const words = f.query.trim().toLowerCase();
  const list = books.filter(book => book.status === 'published'
    && (f.category === 'All' || categoriesOf(book).includes(f.category))
    && (f.level === 'All' || book.level === f.level)
    && (f.price === 'All' || (f.price === 'free') === (price(book) === 0))
    && `${book.title} ${book.author} ${categoriesOf(book).join(' ')}`.toLowerCase().includes(words)); // the server lists the oldest first
  if (f.sort === 'newest') return list.reverse();
  return SORTS[f.sort] ? list.sort(SORTS[f.sort]) : list;
}
