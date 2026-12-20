-- Older recommendations were shown before the instructor approval gate existed.
-- Put unfinished legacy items back into review so they are not presented as approved.
UPDATE ai_recommendations
SET status = 'pending_review', reviewed_by = NULL, reviewed_at = NULL
WHERE status = 'started';
