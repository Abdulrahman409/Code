-- Technical condition becomes a fixed scale: good, fair, poor (decided 15 December 2026).
-- Existing free text is converted where it clearly matches (English or Arabic);
-- anything else becomes empty, to be set again on the asset form.

CREATE TYPE "TechnicalCondition" AS ENUM ('GOOD', 'FAIR', 'POOR');

ALTER TABLE "Asset"
  ALTER COLUMN "technicalCondition" TYPE "TechnicalCondition"
  USING (
    CASE lower(btrim("technicalCondition"))
      WHEN 'good' THEN 'GOOD'
      WHEN 'جيد' THEN 'GOOD'
      WHEN 'جيدة' THEN 'GOOD'
      WHEN 'fair' THEN 'FAIR'
      WHEN 'متوسط' THEN 'FAIR'
      WHEN 'متوسطة' THEN 'FAIR'
      WHEN 'poor' THEN 'POOR'
      WHEN 'سيء' THEN 'POOR'
      WHEN 'سيئة' THEN 'POOR'
      WHEN 'رديء' THEN 'POOR'
      WHEN 'رديئة' THEN 'POOR'
      ELSE NULL
    END
  )::"TechnicalCondition";
