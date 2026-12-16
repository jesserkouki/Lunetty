DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "utilisateurs"
    WHERE "role"::text NOT IN ('USER', 'OPTICIEN', 'ADMIN', 'SUPER_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unexpected PlatformRole value; review the mapping before migrating';
  END IF;
END $$;

CREATE TYPE "PlatformRole_new" AS ENUM ('client', 'vendeur', 'ADMIN', 'SUPER_ADMIN');

ALTER TABLE "utilisateurs" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "utilisateurs"
  ALTER COLUMN "role" TYPE "PlatformRole_new"
  USING (
    CASE "role"::text
      WHEN 'USER' THEN 'client'
      WHEN 'OPTICIEN' THEN 'vendeur'
      ELSE "role"::text
    END
  )::"PlatformRole_new";

DROP TYPE "PlatformRole";
ALTER TYPE "PlatformRole_new" RENAME TO "PlatformRole";
ALTER TABLE "utilisateurs" ALTER COLUMN "role" SET DEFAULT 'client';
