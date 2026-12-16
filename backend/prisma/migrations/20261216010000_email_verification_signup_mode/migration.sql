CREATE TYPE "SignupMethod" AS ENUM ('EMAIL', 'GOOGLE');

ALTER TABLE "inscriptions_en_cours"
  ADD COLUMN "mode_inscription" "SignupMethod";

ALTER TABLE "utilisateurs"
  ADD COLUMN "signup_method" "SignupMethod";
