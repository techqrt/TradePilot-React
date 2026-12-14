import { api } from './client.js';

// GET companies/workflow/summary/get/ (any signed-in role, no parameters, read-only). Counts across all ACTIVE companies, each the same number the
// stage's own screen shows. There is no "stage done" flag or percentage: the numbers are shown as they are.
//   tanshuSetup { capabilities, profileSaved }  userImport { batches, processed, failed, rowsImported, lastImportAt|null }
//   entityResolution { resolved, needsReview, noCandidates }  researchCriteria { saved }
//   sourceEnrichment { activeRuns, companiesResearched, companiesNeverResearched, runsFinished { days, count } }
//   evidence { openConflicts, openGaps }  scoring { records, scored, pending, averageScore|null }
//   salesAction { openFollowUps, overdueFollowUps, waitingSuggestions, openPipeline }
export async function fetchWorkflowSummary({ signal } = {}) {
  const { data } = await api.get('companies/workflow/summary/get/', { signal });
  return data;
}
