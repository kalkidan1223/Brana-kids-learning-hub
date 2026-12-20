ALTER TABLE ai_recommendations
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
