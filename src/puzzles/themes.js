/*
 * The puzzle categories and their sub-categories. This is the list the site starts with; the Studio saves its own
 * version of it, and `catalogOf` joins the two. The page, the import template, the importer and the server all
 * read a catalog. `about` is the tagline on the page; `use` tells an author what belongs here; `names` are
 * other spellings the importer accepts. A sub-category's `key` is what its puzzles store: it never changes.
 */
const GROUPS = [
  { key: 'finish', name: 'Finish the game', color: 'red' },
  { key: 'win', name: 'Win something', color: 'green' },
  { key: 'defend', name: 'Defense', color: 'plum' },
  { key: 'think', name: 'Look twice', color: 'gold' },
  { key: 'stages', name: 'From first move to last', color: 'blue' },
];

const THEMES = [
  { key: 'mate1', group: 'finish', name: 'Checkmate in one', about: 'One move and it is over.', use: 'The first move is checkmate.', names: ['mate in one', 'mate in 1', 'checkmate in 1'] },
  { key: 'mate2', group: 'finish', name: 'Checkmate in two', about: 'Set the net, then close it.', use: 'Two moves by the student, the second is checkmate. Write the whole LINE.', names: ['mate in two', 'mate in 2', 'checkmate in 2'] },
  { key: 'mate3', group: 'finish', name: 'Longer checkmates', about: 'See the end before you begin.', use: 'Three or more moves by the student, ending in checkmate. Write the whole LINE.', names: ['mate in three', 'mate in 3', 'checkmate in three', 'mate in 4', 'mate in four', 'long mate'] },
  { key: 'backrank', group: 'finish', name: 'Back rank', about: 'The king hid behind its own pawns.', use: 'The king cannot leave its first rank because its own pawns are in the way.', names: ['back rank mate', 'back-rank'] },
  { key: 'fork', group: 'win', name: 'Forks', about: 'One piece, two victims.', use: 'One piece attacks two things at once.', names: ['fork', 'double attack', 'double attacks'] },
  { key: 'pin', group: 'win', name: 'Pins', about: 'It wants to move. It cannot.', use: 'A piece cannot move, or should not, because something more valuable stands behind it.', names: ['pin'] },
  { key: 'skewer', group: 'win', name: 'Skewers', about: 'The big piece steps aside. You take the one behind.', use: 'The more valuable piece is attacked first; when it moves, the piece behind it falls.', names: ['skewer', 'x-ray'] },
  { key: 'discovered', group: 'win', name: 'Discovered attacks', about: 'Move one piece, fire with another.', use: 'A piece moves away and opens the line of the piece behind it.', names: ['discovered attack', 'discovery', 'discovered check'] },
  { key: 'doublecheck', group: 'win', name: 'Double check', about: 'Two checks. Only the king may answer.', use: 'One move gives check with two pieces.', names: ['double checks'] },
  { key: 'hanging', group: 'win', name: 'Free pieces', about: 'Somebody left this here.', use: 'A piece is undefended, or defended too few times, and can simply be taken.', names: ['free piece', 'hanging piece', 'hanging pieces', 'loose pieces'] },
  { key: 'trapped', group: 'win', name: 'Trapped pieces', about: 'It went in. It is not coming out.', use: 'A piece has no safe square left.', names: ['trapped piece', 'trap a piece'] },
  { key: 'defender', group: 'win', name: 'Remove the defender', about: 'Take the guard, then the treasure.', use: 'Capture or chase away the piece that protects something.', names: ['removing the defender', 'capture the defender', 'remove defender'] },
  { key: 'decoy', group: 'win', name: 'Decoys and deflections', about: 'Make them look the other way.', use: 'Force a piece onto a bad square (decoy) or away from its duty (deflection).', names: ['decoy', 'deflection', 'deflections', 'decoys', 'attraction'] },
  { key: 'stopmate', group: 'defend', name: 'Stop the checkmate', about: 'They threaten mate. Not today.', use: 'The opponent threatens checkmate on the next move, and the student must prevent it.', names: ['stop mate', 'prevent mate', 'stop the mate'] },
  { key: 'defcheck', group: 'defend', name: 'Answer the check', about: 'Run, block or take. Only one works.', use: 'The student is in check and must find the right answer.', names: ['in check', 'escape check', 'escape the check'] },
  { key: 'defence', group: 'defend', name: 'Hold the position', about: 'Under attack. Find the move that holds.', use: 'The student is under attack and must find the one move that holds.', names: ['survive', 'defense', 'defending', 'defence', 'defend', 'defensive move'] },
  { key: 'counter', group: 'defend', name: 'Strike back', about: 'The best defense hits first.', use: 'The student is under attack and answers with a capture or a check of their own.', names: ['counterattack', 'counter attack'] },
  { key: 'sacrifice', group: 'think', name: 'Sacrifices', about: 'Give a little, take everything.', use: 'The student gives up material to get more back, or mate.', names: ['sacrifice', 'sac'] },
  { key: 'inbetween', group: 'think', name: 'In-between moves', about: 'They expect you to take back. First, this.', use: 'Instead of the expected move, a stronger one is slipped in first.', names: ['in between moves', 'in-between move', 'intermezzo', 'zwischenzug'] },
  { key: 'quiet', group: 'think', name: 'Quiet moves', about: 'No check, no capture, no escape.', use: 'The winning move is neither a check nor a capture.', names: ['quiet move'] },
  { key: 'opening', group: 'stages', name: 'Opening traps', about: 'Won before move fifteen.', use: 'A tactic from the first moves of a game.', names: ['opening', 'opening trap'] },
  { key: 'promotion', group: 'stages', name: 'Pawns that promote', about: 'Every pawn is a queen with patience.', use: 'A pawn reaches the last rank, or the threat of it wins.', names: ['promotion', 'pawn promotion', 'advanced pawn', 'passed pawns'] },
  { key: 'endgame', group: 'stages', name: 'Endgames', about: 'Few pieces, no second chances.', use: 'Few pieces are left and precision decides.', names: ['endgame', 'endings', 'ending'] },
];
/** Addresses under /puzzles/play that are not sub-categories. */
export const RESERVED = ['mixed', 'rematch'];
export const CATEGORY_COLORS = ['red', 'green', 'plum', 'gold', 'blue', 'teal', 'clay', 'stone'];
export const MAX_THEMES = 4; // in one puzzle

const builtIn = new Map(THEMES.map(({ group, ...theme }) => [theme.key, { nameAr: '', aboutAr: '', hidden: false, art: theme.key, builtIn: true, ...theme, home: group }]));

/** The saved categories (or none) as the site uses them: { categories, themes, theme(key), find(name) }. */
export function catalogOf(saved) {
  const given = Array.isArray(saved?.categories) && saved.categories.length ? saved.categories : GROUPS.map(group => ({ ...group, themes: THEMES.filter(theme => theme.group === group.key).map(theme => ({ key: theme.key })) }));
  const categories = given.map(category => ({ nameAr: '', hidden: false, ...category, themes: category.themes.map(theme => ({ ...builtIn.get(theme.key), ...theme })) }));
  // a sub-category added by a later version of the site joins the list by itself
  const have = new Set(categories.flatMap(category => category.themes.map(theme => theme.key)));
  for (const theme of builtIn.values()) {
    if (have.has(theme.key)) continue;
    let home = categories.find(category => category.key === theme.home);
    if (!home) { home = { nameAr: '', hidden: false, ...GROUPS.find(group => group.key === theme.home), themes: [] }; categories.push(home); }
    home.themes.push({ ...theme });
  }
  const themes = categories.flatMap(category => category.themes.map(theme => ({ ...theme, color: category.color, category: category.key, open: !theme.hidden && !category.hidden })));
  const byKey = new Map(themes.map(theme => [theme.key, theme]));
  return { categories, themes, theme: key => byKey.get(key) || null, find: name => findIn(themes, name) };
}

const plain = text => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "Forks", "fork", "double attack" or the Arabic name → the sub-category, or null. Its current name wins over old ones. */
function findIn(themes, name) {
  const wanted = plain(name);
  if (!wanted) return null;
  return themes.find(theme => [theme.key, theme.name, theme.nameAr].some(other => plain(other) === wanted))
    || themes.find(theme => [builtIn.get(theme.key)?.name, ...(theme.names || [])].some(other => plain(other) === wanted)) || null;
}
export const DEFAULT_CATALOG = catalogOf(null);

/** Checks what the Studio sends: { categories } ready to save, or { error }. */
export function checkCatalog(input) {
  const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  const isKey = key => typeof key === 'string' && /^[a-z0-9][a-z0-9-]{1,39}$/.test(key) && !RESERVED.includes(key);
  if (!Array.isArray(input) || !input.length || input.length > 30) return { error: 'Keep at least one category, and at most 30.' };
  const keys = new Set(), names = new Map(), categories = [];
  for (const category of input) {
    const name = text(category?.name, 60);
    if (!isKey(category?.key) || keys.has(`#${category.key}`)) return { error: 'A category could not be read. Reload the page and try again.' };
    keys.add(`#${category.key}`);
    if (!name) return { error: 'Give every category a name.' };
    const themes = [];
    for (const theme of Array.isArray(category.themes) ? category.themes : []) {
      const own = text(theme?.name, 60);
      if (!isKey(theme?.key) || keys.has(theme.key)) return { error: 'A sub-category could not be read. Reload the page and try again.' };
      keys.add(theme.key);
      if (!own) return { error: 'Give every sub-category a name.' };
      if (/[,;]/.test(own)) return { error: `“${own}”: a sub-category name cannot contain a comma, because puzzle files separate names with commas.` };
      if (names.has(plain(own))) return { error: `Two sub-categories are called “${own}”. Give one of them another name.` };
      names.set(plain(own), theme.key);
      themes.push({
        key: theme.key, name: own, nameAr: text(theme.nameAr, 60), about: text(theme.about, 120), aboutAr: text(theme.aboutAr, 120), use: text(theme.use, 300),
        names: (Array.isArray(theme.names) ? theme.names : []).map(other => text(other, 60)).filter(Boolean).slice(0, 12), art: /^[a-z0-9-]{1,40}$/.test(theme.art) ? theme.art : 'one-pawn', hidden: theme.hidden === true,
      });
    }
    categories.push({ key: category.key, name, nameAr: text(category.nameAr, 60), color: CATEGORY_COLORS.includes(category.color) ? category.color : 'green', hidden: category.hidden === true, themes });
  }
  if (keys.size > 250) return { error: 'There can be at most 200 sub-categories.' };
  return { categories };
}

/** A category's or sub-category's own text in a language: the Studio's Arabic, else the site's translation. */
export const wordsOf = (item, field, language, translate) => (language === 'ar' && item[`${field}Ar`]) || translate(item[field], language);
