-- AlterEnum
ALTER TYPE "ConnectionProvider" ADD VALUE 'GOOGLE_CLOUD';

-- O Engenheiro de Infraestrutura recebe o resumo do Google Cloud (os MCP da Google vão diretos com ele, só no Claude Code).
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['gcloud_overview']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'infra' AND NOT ('gcloud_overview' = ANY("tools"));
