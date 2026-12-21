-- Courses bought in the Android app are now consumed on Google Play after they are granted, like passes.
-- The course belongs to the Chess Arena account (play_purchases.user_id), not to the Google account, so
-- another Chess Arena account on the same phone can buy it too. Purchases that were only acknowledged
-- are settled again by the hourly job, which now consumes them.
UPDATE play_purchases SET settled = FALSE WHERE kind = 'course' AND state = 'granted';
