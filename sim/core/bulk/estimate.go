package bulk

// The iterations a ranking of `candidates` candidates showing `shown` rows is expected to run, every lane together: the
// first result floor's worth with only the ceiling dropping, then the shown rows and the baseline to
// BulkRankingTopResultIterations. The run card gates on it and the progress bar starts from it. The browser has the
// same integer formula.
func estimateBulkSimIterations(candidateCount int, topResults int) int64 {
	c := int64(candidateCount)
	var iterations int64
	for n := int64(0); n < BulkRankingResultFloorIterations; n += BulkRankingBlockIterations {
		iterations += (min(c, bulkRankingCeiling(c, topResults, n)) + 1) * BulkRankingBlockIterations
	}
	return iterations + int64(topResults+1)*(BulkRankingTopResultIterations-BulkRankingResultFloorIterations)
}

// The iterations a rank_to_baseline run of `candidateCount` candidates is expected to run, every lane together: every
// candidate and the baseline to the result floor, where a candidate's pair with the baseline mostly settles, and the
// baseline on to BulkRankingTopResultIterations. The browser has the same formula.
func estimateRankToBaselineIterations(candidateCount int) int64 {
	return int64(candidateCount)*BulkRankingResultFloorIterations + BulkRankingTopResultIterations
}

// The estimate for the ranking's rule.
func (ranking *bulkRanking) estimatedIterations() int64 {
	if ranking.toBaseline {
		return estimateRankToBaselineIterations(int(ranking.candidateCount))
	}
	return estimateBulkSimIterations(int(ranking.candidateCount), ranking.topResults)
}
