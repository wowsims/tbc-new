package bulk

// The iterations a ranking of `candidates` candidates showing `shown` rows is expected to run, every lane together: the
// first result floor's worth with only the ceiling dropping, then the shown rows and the baseline to
// BulkRankingTopResultIterations. The run card gates on it and the progress bar starts from it. The browser reads it
// from BulkCombinationCount.
func estimateBulkSimIterations(candidateCount int, topResults int) int64 {
	c := int64(candidateCount)
	var iterations int64
	for n := int64(0); n < BulkRankingResultFloorIterations; n += BulkRankingBlockIterations {
		iterations += (min(c, bulkRankingCeiling(c, topResults, n)) + 1) * BulkRankingBlockIterations
	}
	return iterations + int64(topResults+1)*(BulkRankingTopResultIterations-BulkRankingResultFloorIterations)
}
