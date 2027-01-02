export interface ThemeExtractionSummary {
  refreshed: number;
  skipped: string[];
  pruned: string[];
}

export interface ThemeService {
  extractAndSaveThemes(): Promise<ThemeExtractionSummary>;
}
