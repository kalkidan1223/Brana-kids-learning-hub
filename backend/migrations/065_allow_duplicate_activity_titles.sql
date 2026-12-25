-- Activity IDs are the stable identity for activity editing and submissions.
-- A title is presentation text and may legitimately repeat inside a lesson
-- (for example, several "Practice" activities), so it must not be unique.
ALTER TABLE activities
  DROP CONSTRAINT IF EXISTS activities_lesson_id_title_key;
