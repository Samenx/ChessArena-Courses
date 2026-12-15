/**
 * Takes back a refunded Pro or Premium period, and only that. `activate` (server/bots/routes.js) chains
 * periods and moves unused Pro days into a Premium that starts early, so ending the row alone would
 * take days the person paid for elsewhere, or leave refunded days behind.
 */
const SLACK = 7200; // a clock change can make a period an hour longer or shorter

/** Seconds a period has beyond the days it was sold with (Pro days moved into Premium), or is short of. */
const EXTRA = 'EXTRACT(EPOCH FROM ends_at-starts_at)::float - days*86400';

const pullForward = (client, userId, after, seconds) => client.query(
  `UPDATE bot_subscriptions SET starts_at=starts_at-make_interval(secs=>$3),ends_at=ends_at-make_interval(secs=>$3)
   WHERE user_id=$1 AND status='active' AND starts_at>=$2::timestamptz-INTERVAL '1 second' AND ends_at>NOW()`, [userId, after, seconds]);

/** Ends the subscription now. Runs inside the caller's transaction. */
export async function revokePass(client, subscriptionId) {
  const { rows: [sub] } = await client.query(
    `SELECT *,ends_at::text AS old_end,GREATEST(starts_at,NOW())::text AS cut,${EXTRA} AS extra,
       GREATEST(0,EXTRACT(EPOCH FROM ends_at-GREATEST(starts_at,NOW())))::float AS remaining
     FROM bot_subscriptions WHERE id=$1 AND status='active' FOR UPDATE`, [subscriptionId]);
  if (!sub) return;

  // Pro that was cut short by an upgrade: its days are now at the end of that Premium.
  if (sub.tier === 'pro' && sub.extra < -SLACK) {
    const { rows: [premium] } = await client.query(
      `SELECT id,user_id,ends_at::text AS old_end,LEAST($3::float,${EXTRA},EXTRACT(EPOCH FROM ends_at-GREATEST(starts_at,NOW()))::float) AS moved
       FROM bot_subscriptions WHERE user_id=$1 AND status='active' AND tier='premium' AND reviewed_at>=$2 AND ends_at>NOW() AND ${EXTRA} > ${SLACK}
       ORDER BY reviewed_at LIMIT 1 FOR UPDATE`, [sub.user_id, sub.reviewed_at, -sub.extra]);
    if (premium?.moved > 0) {
      await client.query('UPDATE bot_subscriptions SET ends_at=ends_at-make_interval(secs=>$2) WHERE id=$1', [premium.id, premium.moved]);
      await pullForward(client, premium.user_id, premium.old_end, premium.moved);
    }
  }
  if (!(sub.remaining > 0)) return;

  await client.query('UPDATE bot_subscriptions SET ends_at=$2 WHERE id=$1', [sub.id, sub.cut]);
  // Pro days that were moved into this Premium were paid for separately: they come back as Pro.
  const back = sub.tier === 'premium' && sub.extra > SLACK ? Math.min(sub.extra, sub.remaining) : 0;
  await pullForward(client, sub.user_id, sub.old_end, sub.remaining - back);
  if (back) {
    await client.query(
      `INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,reference,plan,tier,starts_at,ends_at,reviewed_at)
       VALUES($1,'active',0,$2,$3,'Pro days returned after a Premium refund','','pro',$4,$4::timestamptz+make_interval(secs=>$5),NOW())`,
      [sub.user_id, sub.currency, Math.ceil(back / 86400), sub.cut, back]);
  }
}
