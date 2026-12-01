-- Migration 053: Add optional thumbnail_url to lessons
-- Ensures lesson-level thumbnails are supported and prevents l.thumbnail_url errors

ALTER TABLE lessons ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
