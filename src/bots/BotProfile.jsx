import React, { useEffect, useState } from 'react';
import { api, enc } from '../app/api.js';
import MiniBoard from '../ui/MiniBoard.jsx';
import { t, tn } from '../i18n.js';
import { dateLabel } from './format.js';
import { LineChart, MeterList, Radar, RankedBars, SegmentedBar, StackedRows, StatTile } from './charts.jsx';
import { firstMoves, resultSplit, styleLabel, styleScores } from './style.js';

export const MOTIF = {
  knight_fork: 'Knight forks', fork: 'Forks', pin: 'Pins', discovered_attack: 'Discovered attacks', discovered_check: 'Discovered checks',
  sacrifice: 'Material sacrifices', piece_sac: 'Piece sacrifices', greek_gift: 'Greek gift (Bxh7+)', f7_strike: 'Strikes on f7 / f2', back_rank: 'Back-rank checks',
  exchange_sac: 'Exchange sacrifices', pawn_break: 'Pawn breaks', pawn_storm: 'Pawn storms', zwischenzug: 'In-between moves',
};
const MISTAKE = {
  opening: 'Opening mistakes', tactical: 'Tactical mistakes', positional: 'Positional mistakes', defensive: 'Defensive mistakes',
  calculation: 'Calculation mistakes', risky_sac: 'Unsound sacrifices', endgame: 'Endgame mistakes', time: 'Mistakes in time trouble',
};
const TIME = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily' };
const CAT = ['var(--viz-cat-1)', 'var(--viz-cat-2)', 'var(--viz-cat-3)'];
const QUALITY = [
  { key: 'best', label: 'Best', color: 'var(--viz-pos-2)' },
  { key: 'good', label: 'Good', color: 'var(--viz-pos-1)' },
  { key: 'inaccuracy', label: 'Inaccuracy', color: 'var(--viz-mid)' },
  { key: 'mistake', label: 'Mistake', color: 'var(--viz-neg-1)' },
  { key: 'blunder', label: 'Blunder', color: 'var(--viz-neg-2)' },
];

function Panel({ title, hint, children, className = '' }) {
  return (
    <section className={`panel ov-panel ${className}`}>
      <header><h3>{title}</h3>{hint && <p className="muted small">{hint}</p>}</header>
      {children}
    </section>
  );
}

export default function BotProfile({ botId, username }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/bots/${enc(botId)}`).then(setData).catch(e => setError(e.message)); }, [botId]);
  if (error) return <p className="field-error">{error}</p>;
  if (!data?.active?.profile) return null;
  const p = data.active.profile, s = p.summary, games = data.active.games || [];
  const player = username;
  const scores = styleScores(p);
  const results = resultSplit(games.length ? games : [...Array(s.results.win).fill({ result: 'win' }), ...Array(s.results.draw).fill({ result: 'draw' }), ...Array(s.results.loss).fill({ result: 'loss' })]);
  const fm = firstMoves(p.repertoire);
  const classes = Object.entries(s.timeClasses || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const series = classes.slice(0, 3).map((tc, i) => ({
    key: tc, label: t(TIME[tc] || tc), color: CAT[i],
    points: games.filter(g => g.timeClass === tc && g.rating && g.playedAt).map(g => ({ x: new Date(g.playedAt), y: g.rating })),
  })).filter(x => x.points.length >= 3);
  if (series.length === 1) series[0].color = 'var(--viz-1)'; // one series: the theme colour, no legend needed
  const byColor = c => resultSplit(games.filter(g => g.color === c));
  const wdl = r => [
    { key: 'win', label: t('Wins'), value: r.win, color: 'var(--viz-pos-2)' },
    { key: 'draw', label: t('Draws'), value: r.draw, color: 'var(--viz-mid)', ink: 'dark' },
    { key: 'loss', label: t('Losses'), value: r.loss, color: 'var(--viz-neg-2)' },
  ];
  const real = p.tactics.filter(x => x.motif !== 'pawn_break' && x.motif !== 'pawn_storm');
  const tactics = [...real].filter(x => x.attempted).sort((a, b) => b.attempted - a.attempted).slice(0, 6);
  const weak = [...real].map(x => ({ ...x, weak: x.missed + x.allowed })).filter(x => x.weak).sort((a, b) => b.weak - a.weak).slice(0, 5);
  const top = fm.white[0];
  const ratingTiles = classes.filter(tc => s.ratings?.[tc]).slice(0, 2);

  return (
    <div className="overview">
      <section className="ov-intro">
        <div>
          <h2>{t(styleLabel(scores))}</h2>
          <p className="muted">{t('Built from {n} games played between {from} and {to}.', { n: s.games, from: dateLabel(s.from), to: dateLabel(s.to) })}</p>
        </div>
        <div className="viz-stats">
          <StatTile label={t('Win rate')} value={`${results.winPct}%`} sub={t('{w} wins · {d} draws · {l} losses', { w: results.win, d: results.draw, l: results.loss })} />
          {ratingTiles.map(tc => <StatTile key={tc} label={t('{tc} rating', { tc: t(TIME[tc] || tc) })} value={s.ratings[tc].latest || s.ratings[tc].average} sub={t('average {n}', { n: s.ratings[tc].average })} />)}
          {top && <StatTile label={t('Favourite first move')} value={<span dir="ltr">{top.move}</span>} sub={t('{pct}% of games with White', { pct: top.share })} />}
        </div>
      </section>

      <Panel title={t('Play style')} hint={t('50 is a typical player. Hover a point for what it measures.')} className="ov-style">
        <div className="ov-style-body">
          <Radar scores={scores} labelFor={x => t(x.label)} />
          <MeterList rows={scores.map(x => ({ key: x.key, label: t(x.label), hint: t(x.hint), value: x.value }))} />
        </div>
      </Panel>

      <div className="ov-grid">
        <Panel title={t('Results')}>
          <SegmentedBar tall parts={wdl(results)} label={t('Results')} />
          <ul className="ov-color-results">
            {[['w', t('With White')], ['b', t('With Black')]].map(([c, label]) => { const r = byColor(c); return r.total ? (
              <li key={c}><span>{label}</span><SegmentedBar parts={wdl(r)} label={label} /><b>{t('{pct}% won', { pct: r.winPct })}</b></li>
            ) : null; })}
          </ul>
        </Panel>
        {series.length > 0 && (
          <Panel title={t('Rating over time')}>
            <LineChart series={series} monthLabel={d => d.toLocaleDateString(document.documentElement.lang || undefined, { month: 'short' })} />
          </Panel>
        )}
      </div>

      <Panel title={t('Openings')} hint={t('What {player} plays most, and how it goes.', { player })}>
        <div className="ov-openings">
          <div>
            <h4>{t('First move with White')}</h4>
            <RankedBars rows={fm.white.map(m => ({ key: m.move, label: m.move, dir: 'ltr', value: m.share, display: `${m.share}%`, sub: tn(m.games, '{n} game', '{n} games') }))} max={100} />
            <h4>{t('Favourite openings')}</h4>
            <RankedBars rows={p.repertoire.openings.slice(0, 6).map(o => ({ key: o.color + o.name, label: o.name, dir: 'ltr', value: o.games, display: tn(o.games, '{n} game', '{n} games'), sub: `${o.color === 'w' ? t('White') : t('Black')} · ${t('score {pct}', { pct: `${o.score}%` })}` }))} />
          </div>
          <div>
            {fm.black.map(b => (
              <div key={b.against} className="ov-reply">
                <h4>{t('Against {move}', { move: b.against })} <span className="muted">· {tn(b.games, '{n} game', '{n} games')}</span></h4>
                <RankedBars rows={b.replies.map(r => ({ key: r.move, label: r.move, dir: 'ltr', value: r.share, display: `${r.share}%` }))} max={100} />
              </div>
            ))}
          </div>
        </div>
      </Panel>

      {p.traps.length > 0 && (
        <Panel title={t('Signature lines')} hint={t('Moves {player} plays again and again in the same position. The bot plays them too.', { player })}>
          <ul className="ov-lines">{p.traps.slice(0, 6).map(line => (
            <li key={line.fen + line.move}>
              <MiniBoard fen={line.fen} flipped={line.fen.split(' ')[1] === 'b'} />
              <div>
                <b dir="ltr">{line.move}</b>
                <p className="muted small" dir="ltr">{line.line || t('Start position')}</p>
                <p className="small">{tn(line.games, 'Played in {n} game', 'Played in {n} games')}</p>
              </div>
            </li>
          ))}</ul>
        </Panel>
      )}

      <div className="ov-grid">
        <Panel title={t('Favourite tactics')} hint={t('How often each idea was tried, and how often it worked.')}>
          {tactics.length ? <RankedBars rows={tactics.map(x => ({ key: x.motif, label: t(MOTIF[x.motif] || x.motif), value: x.attempted, display: x.attempted, sub: t('worked {n}', { n: x.successful }) }))} /> : <p className="muted">{t('Not enough tactics to say.')}</p>}
        </Panel>
        <Panel title={t('Weak spots')} hint={t('Tactics {player} missed or allowed the opponent.', { player })}>
          {weak.length ? <RankedBars rows={weak.map(x => ({ key: x.motif, label: t(MOTIF[x.motif] || x.motif), value: x.weak, display: x.weak, sub: t('missed {m} · allowed {a}', { m: x.missed, a: x.allowed }) }))} /> : <p className="muted">{t('No clear weak spots.')}</p>}
        </Panel>
      </div>

      <div className="ov-grid">
        <Panel title={t('Move quality')} hint={t('Share of moves in each stage of the game.')}>
          <StackedRows keys={QUALITY.map(q => ({ ...q, label: t(q.label) }))} rows={['opening', 'middlegame', 'endgame'].filter(ph => p.mistakes.quality[ph]?.n).map(ph => ({
            key: ph, label: t(ph === 'opening' ? 'Opening' : ph === 'middlegame' ? 'Middlegame' : 'Endgame'), sub: tn(p.mistakes.quality[ph].n, '{n} move', '{n} moves'),
            values: Object.fromEntries(QUALITY.map(q => [q.key, p.mistakes.quality[ph][q.key] || 0])),
          }))} />
        </Panel>
        <Panel title={t('Typical mistakes')}>
          {p.mistakes.categories.length ? <RankedBars rows={[...p.mistakes.categories].sort((a, b) => b.count - a.count).map(c => ({ key: c.kind, label: t(MISTAKE[c.kind] || c.kind), value: c.count, display: c.count }))} /> : <p className="muted">{t('Hardly any mistakes found.')}</p>}
        </Panel>
      </div>

      <Panel title={t('Habits')}>
        <div className="ov-habits">
          <div>
            <h4>{t('Castling')}{p.strategy.castling.averageMove ? <span className="muted"> · {t('usually by move {n}', { n: p.strategy.castling.averageMove })}</span> : null}</h4>
            <SegmentedBar tall label={t('Castling')} parts={[
              { key: 'k', label: t('Kingside'), value: p.strategy.castling.kingside, color: CAT[0] },
              { key: 'q', label: t('Queenside'), value: p.strategy.castling.queenside, color: CAT[1], ink: 'dark' },
              { key: 'n', label: t('Did not castle'), value: p.strategy.castling.none, color: CAT[2], ink: 'dark' },
            ]} />
          </div>
          <div>
            <h4>{t('Positions they reach')}</h4>
            <SegmentedBar tall label={t('Positions they reach')} parts={[
              { key: 'o', label: t('Open'), value: p.strategy.structures.open || 0, display: `${p.strategy.structures.open || 0}%`, color: CAT[0] },
              { key: 's', label: t('Semi-open'), value: p.strategy.structures.semi || 0, display: `${p.strategy.structures.semi || 0}%`, color: CAT[1], ink: 'dark' },
              { key: 'c', label: t('Closed'), value: p.strategy.structures.closed || 0, display: `${p.strategy.structures.closed || 0}%`, color: CAT[2], ink: 'dark' },
            ]} />
          </div>
          <div>
            <h4>{t('Trades pieces…')}</h4>
            <MeterList rows={[['ahead', t('when ahead')], ['equal', t('when level')], ['behind', t('when behind')]].map(([k, label]) => ({ key: k, label, value: (p.strategy.trades[k].share || 0) * 5, display: `${p.strategy.trades[k].share ?? 0}%` }))} />
          </div>
        </div>
      </Panel>
    </div>
  );
}
