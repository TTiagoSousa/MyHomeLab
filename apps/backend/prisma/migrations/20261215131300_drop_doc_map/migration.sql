-- Os mapas deixam de existir: os que havia ficam documentos normais do utilizador.
UPDATE "Doc"
SET "kind" = 'RULES',
    "owner" = 'USER',
    "tags" = array_remove(array_remove("tags", 'mapa-auto'), 'mapa')
WHERE "kind" = 'MAP';

UPDATE "DocProposal" SET "kind" = 'RULES' WHERE "kind" = 'MAP';

-- AlterEnum
ALTER TYPE "DocKind" RENAME TO "DocKind_old";
CREATE TYPE "DocKind" AS ENUM ('RULES', 'LOG');
ALTER TABLE "Doc" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "Doc" ALTER COLUMN "kind" TYPE "DocKind" USING ("kind"::text::"DocKind");
ALTER TABLE "Doc" ALTER COLUMN "kind" SET DEFAULT 'RULES';
ALTER TABLE "DocProposal" ALTER COLUMN "kind" TYPE "DocKind" USING ("kind"::text::"DocKind");
DROP TYPE "DocKind_old";
