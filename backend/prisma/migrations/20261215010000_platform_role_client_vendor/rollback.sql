CREATE TYPE "PlatformRole_legacy" AS ENUM ('USER', 'ADMIN', 'SUPER_ADMIN', 'OPTICIEN');

ALTER TABLE "utilisateurs" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "utilisateurs"
  ALTER COLUMN "role" TYPE "PlatformRole_legacy"
  USING (
    CASE "role"::text
      WHEN 'client' THEN 'USER'
      WHEN 'vendeur' THEN 'OPTICIEN'
      ELSE "role"::text
    END
  )::"PlatformRole_legacy";

DROP TYPE "PlatformRole";
ALTER TYPE "PlatformRole_legacy" RENAME TO "PlatformRole";
ALTER TABLE "utilisateurs" ALTER COLUMN "role" SET DEFAULT 'USER';
