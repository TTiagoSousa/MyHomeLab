-- O Engenheiro de Infraestrutura recebe as ferramentas do GitHub (issues, pull requests e CI).
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['github_overview', 'github_repos', 'github_issues', 'github_issue', 'github_pulls', 'github_runs', 'github_create_issue', 'github_comment', 'github_set_issue_state']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'infra' AND NOT ('github_overview' = ANY("tools"));
