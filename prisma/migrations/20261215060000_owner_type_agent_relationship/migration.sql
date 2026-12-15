-- Owner type and agent relationship become fixed lists (decided 15 December 2026).
-- Existing free text is converted where it clearly matches (English or Arabic);
-- anything else becomes empty, to be set again.

CREATE TYPE "OwnerType" AS ENUM ('INDIVIDUAL', 'COMPANY', 'GOVERNMENT');
CREATE TYPE "AgentRelationship" AS ENUM ('EMPLOYEE', 'BROKER', 'CONTRACTOR');

ALTER TABLE "Owner"
  ALTER COLUMN "type" TYPE "OwnerType"
  USING (
    CASE lower(btrim("type"))
      WHEN 'individual' THEN 'INDIVIDUAL'
      WHEN 'فرد' THEN 'INDIVIDUAL'
      WHEN 'company' THEN 'COMPANY'
      WHEN 'شركة' THEN 'COMPANY'
      WHEN 'government' THEN 'GOVERNMENT'
      WHEN 'government entity' THEN 'GOVERNMENT'
      WHEN 'جهة حكومية' THEN 'GOVERNMENT'
      ELSE NULL
    END
  )::"OwnerType";

ALTER TABLE "Agent"
  ALTER COLUMN "relationshipType" TYPE "AgentRelationship"
  USING (
    CASE lower(btrim("relationshipType"))
      WHEN 'employee' THEN 'EMPLOYEE'
      WHEN 'موظف' THEN 'EMPLOYEE'
      WHEN 'broker' THEN 'BROKER'
      WHEN 'وسيط' THEN 'BROKER'
      WHEN 'contractor' THEN 'CONTRACTOR'
      WHEN 'متعاقد' THEN 'CONTRACTOR'
      WHEN 'مقاول' THEN 'CONTRACTOR'
      ELSE NULL
    END
  )::"AgentRelationship";
