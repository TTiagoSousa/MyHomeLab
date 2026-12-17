-- A ponte dos ficheiros para o MCP do Stirling (stirling_file_in/out) em quem já mexe no Stirling-PDF.
UPDATE "Agent" SET "tools" = "tools" || ARRAY(SELECT t FROM unnest(ARRAY['stirling_file_in','stirling_file_out']::TEXT[]) AS t WHERE NOT (t = ANY("tools"))), "updatedAt" = NOW()
WHERE 'stirling_run' = ANY("tools");
