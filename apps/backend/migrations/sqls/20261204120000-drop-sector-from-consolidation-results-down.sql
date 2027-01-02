ALTER TABLE consolidation_results
  ADD COLUMN sector VARCHAR(100),
  ADD COLUMN industry VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_consolidation_results_sector ON consolidation_results(sector);
