-- Guided lesson uploads previously defaulted every file to PDF.
-- Reclassify those uploads from their stored file extension.
UPDATE learning_materials
SET type = CASE
  WHEN file_url ~* '\.(doc|docx|rtf|txt|csv|xls|xlsx|zip)$' THEN 'document'
  WHEN file_url ~* '\.(ppt|pptx)$' THEN 'presentation'
  WHEN file_url ~* '\.(jpg|jpeg|png|gif|webp|svg)$' THEN 'image'
  WHEN file_url ~* '\.(mp3|wav|ogg|m4a|aac)$' THEN 'audio'
  WHEN file_url ~* '\.(mp4|webm|mov)$' THEN 'video'
  WHEN file_url ~* '\.pdf$' THEN 'pdf'
  ELSE 'other'
END::material_type
WHERE type = 'pdf'
  AND file_url LIKE '/uploads/materials/%'
  AND file_url !~* '\.pdf$';
