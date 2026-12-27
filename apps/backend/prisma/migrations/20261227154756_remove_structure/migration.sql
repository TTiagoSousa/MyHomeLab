-- A Estrutura (o diagrama de cada casa) saiu: vão o diagrama, o chat dele, o documento de
-- regras do desenho e as ferramentas structure_* dos agentes.
DELETE FROM "Conversation" WHERE "structureHouseId" IS NOT NULL;

DELETE FROM "Doc" WHERE 'estrutura-diagrama' = ANY("tags");

UPDATE "Agent"
SET "tools" = array_remove(array_remove(array_remove("tools", 'structure_get'), 'structure_save'), 'structure_generate')
WHERE "tools" && ARRAY['structure_get', 'structure_save', 'structure_generate'];

-- DropForeignKey
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_structureHouseId_fkey";

-- DropForeignKey
ALTER TABLE "StructureDiagram" DROP CONSTRAINT "StructureDiagram_houseId_fkey";

-- DropIndex
DROP INDEX "Conversation_structureHouseId_key";

-- AlterTable
ALTER TABLE "Conversation" DROP COLUMN "structureHouseId";

-- DropTable
DROP TABLE "StructureDiagram";
