package main

import (
	"cmp"
	"crypto/sha256"
	"fmt"
	"log"
	"runtime/debug"
	"slices"
	"sync"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/bulk"
	"github.com/wowsims/tbc/sim/core/proto"
	reforgeoptimizer "github.com/wowsims/tbc/sim/core/reforge_optimizer"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

const bulkSimReforgeProgressOptimizedCandidateFlushSize = 250

type bulkSimReforgeTask struct {
	position  int
	candidate *proto.BulkGearCandidate
}

type bulkSimReforgeGearHash [sha256.Size]byte

type bulkSimReforgeCandidateCacheKey struct {
	gearKey bulkSimReforgeGearHash
}

// Lets workers that ask for a gear key already being solved wait on the existing solve instead
// of running their own: candidate de-duplication happens after this pre-pass, so duplicate gear
// sets do reach the optimizer, and a single solve can take seconds. gear is written before done
// is closed, so a waiter that has received from done reads it safely.
// The outcome of one solve: the gear, or nil when it failed; infeasible when no gem choice
// from the pool meets the batch's stat constraints for that gear.
type bulkSimReforgeSolve struct {
	gear       *proto.EquipmentSpec
	infeasible bool
}

type bulkSimReforgeInFlightSolve struct {
	done  chan struct{}
	solve bulkSimReforgeSolve
}

type bulkSimReforgeOptimizer struct {
	templateRequest    *proto.ReforgeOptimizeRequest
	templateRaid       *proto.Raid
	optimizedGearByKey map[bulkSimReforgeCandidateCacheKey]bulkSimReforgeSolve
	inFlightByKey      map[bulkSimReforgeCandidateCacheKey]*bulkSimReforgeInFlightSolve
	cacheMu            sync.RWMutex
}

// Runs entirely on its own goroutine: candidate generation alone can take minutes for a
// large selection, and the HTTP handler has to hand the client its progress id first or
// there is nothing to poll and nothing to cancel.
func BulkSimAsync(request *proto.BulkSimRequest, progress chan *proto.ProgressMetrics, requestId string) {
	go runBulkSimAsync(request, progress, requestId)
}

// Terminal outcome: publishes the result and closes the progress channel.
func finishBulkSim(progress chan *proto.ProgressMetrics, step proto.BulkRankingStep, result *proto.BulkSimResult) {
	progress <- &proto.ProgressMetrics{RankingStep: step, FinalBulkSimResult: result}
	close(progress)
}

func runBulkSimAsync(request *proto.BulkSimRequest, progress chan *proto.ProgressMetrics, requestId string) {
	defer func() {
		if err := recover(); err != nil {
			errStr := fmt.Sprint(err) + "\nStack Trace:\n" + string(debug.Stack())
			log.Printf("[ERROR] Bulk sim panicked: %s", errStr)
			finishBulkSim(progress, proto.BulkRankingStep_BulkRankingStepError, &proto.BulkSimResult{
				Error: &proto.ErrorOutcome{Message: errStr},
			})
		}
	}()

	// Registered before generation, not after: generation can take minutes, and the
	// client already holds its progress id, so an abort arriving in that window has to
	// land somewhere. bulk.BulkSimAsync registers the same id itself, so the id is
	// handed back before delegating to it.
	signals, err := simsignals.RegisterWithId(requestId)
	if err != nil {
		finishBulkSim(progress, proto.BulkRankingStep_BulkRankingStepError, &proto.BulkSimResult{
			Error: &proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()},
		})
		return
	}
	registered := true
	unregister := func() {
		if registered {
			simsignals.UnregisterId(requestId)
			registered = false
		}
	}
	defer unregister()

	// When all reforge candidates are restored from cache, request.Candidates is
	// intentionally empty and request.OptimizedCandidates is pre-populated.
	// In this case, do not regenerate candidates from bulk settings.
	fullyCachedReforgeRequest :=
		request != nil &&
			request.GetReforgeRequest() != nil &&
			len(request.GetCandidates()) == 0 &&
			len(request.GetOptimizedCandidates()) > 0
	if !fullyCachedReforgeRequest {
		shouldLogReforgeStages := request.GetReforgeRequest() != nil
		candidateGenerationStartedAt := time.Now()
		if shouldLogReforgeStages {
			log.Printf("[Bulk Sim] Candidate generation started")
		}
		if err := bulk.EnsureBulkSimCandidatesGenerated(request); err != nil {
			finishBulkSim(progress, proto.BulkRankingStep_BulkRankingStepError, &proto.BulkSimResult{
				Error: &proto.ErrorOutcome{Message: err.Error()},
			})
			return
		}
		if shouldLogReforgeStages {
			log.Printf("[Bulk Sim] Candidate generation completed total=%s candidates=%d optimizedCandidates=%d", time.Since(candidateGenerationStartedAt), len(request.GetCandidates()), len(request.GetOptimizedCandidates()))
		}
	} else {
		log.Printf("[Bulk Sim] Candidate generation skipped optimizedCandidates=%d", len(request.GetOptimizedCandidates()))
	}
	if signals.Abort.IsTriggered() {
		log.Printf("[Bulk Sim] Cancelled during candidate generation")
		finishBulkSim(progress, proto.BulkRankingStep_BulkRankingStepError, &proto.BulkSimResult{
			Error: &proto.ErrorOutcome{Type: proto.ErrorOutcomeType_ErrorOutcomeAborted},
		})
		return
	}
	if request.GetReforgeRequest() == nil {
		// As after the gem pre-pass: no duplicates, and the equipped gear is simmed as the baseline.
		request.Candidates = dedupeBulkSimCandidates(request, request.GetCandidates())
		unregister()
		bulk.BulkSimAsync(request, progress, requestId)
		return
	}

	optimizeBulkSimReforgeCandidates(request, progress, signals)
	if signals.Abort.IsTriggered() {
		unregister()
		log.Printf("[Bulk Sim] Cancelled during reforge optimization")
		finishBulkSim(progress, proto.BulkRankingStep_BulkRankingStepReforge, &proto.BulkSimResult{
			OptimizedCandidates: request.GetOptimizedCandidates(),
			Error:               &proto.ErrorOutcome{Type: proto.ErrorOutcomeType_ErrorOutcomeAborted},
		})
		return
	}
	request.ReforgeRequest = nil
	unregister()
	bulk.BulkSimAsync(request, progress, requestId)
}

func optimizeBulkSimReforgeCandidates(request *proto.BulkSimRequest, progress chan *proto.ProgressMetrics, signals simsignals.Signals) {
	reforgeRequest := request.GetReforgeRequest()
	if reforgeRequest == nil || request.GetBaseRequest().GetRaid() == nil {
		return
	}

	totalCandidates := countBulkSimReforgeCandidates(request.GetCandidates())
	if totalCandidates == 0 {
		request.Candidates = dedupeBulkSimCandidates(request, request.GetOptimizedCandidates())
		request.OptimizedCandidates = nil
		return
	}
	concurrency := core.SimWorkers(request.GetBaseRequest().GetSimOptions())
	concurrency = max(1, min(concurrency, int(totalCandidates)))
	stageStartedAt := time.Now()
	log.Printf("[Bulk Sim] Reforge optimization started candidates=%d concurrency=%d", totalCandidates, concurrency)
	warmBulkSimReforgeDatabase(request)
	emitBulkSimReforgeProgress(progress, 0, totalCandidates, nil)

	optimizer := newBulkSimReforgeOptimizer(request)
	accumulator := newBulkSimReforgeAccumulator(request.GetCandidates(), totalCandidates, progress != nil)

	jobs := make(chan bulkSimReforgeTask, max(16, 2*concurrency))
	var wg sync.WaitGroup
	for range concurrency {
		wg.Go(func() {
			for task := range jobs {
				if signals.Abort.IsTriggered() {
					continue
				}

				duration, completed, optimized := optimizeBulkSimReforgeCandidateTask(optimizer, reforgeRequest, task.candidate, signals)
				update := accumulator.complete(task, duration, completed, optimized)
				if update.shouldEmit() {
					emitBulkSimReforgeProgress(progress, update.completedCandidates, totalCandidates, update.candidateBatch)
				}
			}
		})
	}

	for position, candidate := range request.GetCandidates() {
		if signals.Abort.IsTriggered() {
			break
		}
		if candidate == nil || candidate.Gear == nil {
			continue
		}
		jobs <- bulkSimReforgeTask{position: position, candidate: candidate}
	}
	close(jobs)
	wg.Wait()
	// Flush any remaining partial candidates at the end.
	if finalUpdate := accumulator.flush(); finalUpdate.shouldEmit() {
		emitBulkSimReforgeProgress(progress, finalUpdate.completedCandidates, totalCandidates, finalUpdate.candidateBatch)
	}
	completedCandidates, minCandidateDuration, avgCandidateDuration, maxCandidateDuration := accumulator.timings()
	log.Printf("[Bulk Sim] Reforge optimization completed candidates=%d total=%s minCandidate=%s avgCandidate=%s maxCandidate=%s", completedCandidates, time.Since(stageStartedAt), minCandidateDuration, avgCandidateDuration, maxCandidateDuration)

	restoredCandidates := request.GetOptimizedCandidates()
	// Only the solves that succeeded are reported as optimized, because that list is what
	// the frontend writes into its reforge cache.
	optimizedCandidates := slices.Concat(restoredCandidates, accumulator.optimizedCandidates())
	if signals.Abort.IsTriggered() {
		request.OptimizedCandidates = optimizedCandidates
		request.Candidates = nil
		return
	}

	// Everything that finished gets simmed, optimized or not. Deduplicate: avoid running
	// the same reforged gear twice and exclude gear identical to the baseline (it is
	// already simmed separately).
	simCandidates := slices.Concat(restoredCandidates, compactBulkGearCandidates(accumulator.completedByPosition()))
	request.Candidates = dedupeBulkSimCandidates(request, simCandidates)
	// Include ALL optimized candidates (before dedup) so the frontend can write a cache entry
	// for every input gear set, including those whose optimal reforge matched another candidate
	// or the baseline. Without this, filtered runs would always miss the cache because the
	// matching entries were never written after the first run.
	request.OptimizedCandidates = optimizedCandidates
}

// Collects reforge pre-pass completions from all workers and decides what progress to
// emit. The mutex has a single owner here, and emitting is deliberately left to the
// caller: emitBulkSimReforgeProgress does a blocking channel send, which must not
// happen under the lock or every worker stalls behind the holder when the consumer
// falls behind.
type bulkSimReforgeAccumulator struct {
	mutex                sync.Mutex
	totalCandidates      int32
	reportProgress       bool
	completedByPositions []*proto.BulkGearCandidate
	// Which completed positions actually produced an optimized solve. Only those may be
	// reported as optimized candidates; completedByPositions also holds the ones that fell
	// back to their input gear. One bit per position rather than a second pointer slice —
	// the candidate is always the one already in completedByPositions.
	optimizedByPositions []bool
	completedCandidates  int32
	totalDuration        time.Duration
	minDuration          time.Duration
	maxDuration          time.Duration
	// Completions are emitted in larger cache-write batches so progress updates stay
	// lightweight even for very large candidate counts.
	candidateBatch   []*proto.BulkGearCandidate
	lastProgressEmit time.Time
}

// What the caller should emit after a completion. A nil batch with emitUpdate false
// means nothing is due yet.
type bulkSimReforgeProgressUpdate struct {
	completedCandidates int32
	candidateBatch      []*proto.BulkGearCandidate
	emitUpdate          bool
}

func (update bulkSimReforgeProgressUpdate) shouldEmit() bool {
	return update.candidateBatch != nil || update.emitUpdate
}

func newBulkSimReforgeAccumulator(candidates []*proto.BulkGearCandidate, totalCandidates int32, reportProgress bool) *bulkSimReforgeAccumulator {
	return &bulkSimReforgeAccumulator{
		totalCandidates:      totalCandidates,
		reportProgress:       reportProgress,
		completedByPositions: make([]*proto.BulkGearCandidate, len(candidates)),
		optimizedByPositions: make([]bool, len(candidates)),
		candidateBatch:       make([]*proto.BulkGearCandidate, 0, bulkSimReforgeProgressOptimizedCandidateFlushSize),
		lastProgressEmit:     time.Now(),
	}
}

func (accumulator *bulkSimReforgeAccumulator) complete(task bulkSimReforgeTask, duration time.Duration, completed bool, optimized bool) bulkSimReforgeProgressUpdate {
	accumulator.mutex.Lock()
	defer accumulator.mutex.Unlock()

	accumulator.totalDuration += duration
	var batch []*proto.BulkGearCandidate
	if completed {
		accumulator.completedCandidates++
		accumulator.completedByPositions[task.position] = task.candidate
		if optimized {
			accumulator.optimizedByPositions[task.position] = true
			accumulator.candidateBatch = append(accumulator.candidateBatch, task.candidate)
		}
		if accumulator.completedCandidates == 1 || duration < accumulator.minDuration {
			accumulator.minDuration = duration
		}
		if duration > accumulator.maxDuration {
			accumulator.maxDuration = duration
		}
		if len(accumulator.candidateBatch) >= bulkSimReforgeProgressOptimizedCandidateFlushSize {
			batch = accumulator.takeBatchLocked()
		}
	}

	update := bulkSimReforgeProgressUpdate{completedCandidates: accumulator.completedCandidates, candidateBatch: batch}
	if batch == nil {
		update.emitUpdate = accumulator.progressUpdateDueLocked()
	}
	return update
}

func (accumulator *bulkSimReforgeAccumulator) flush() bulkSimReforgeProgressUpdate {
	accumulator.mutex.Lock()
	defer accumulator.mutex.Unlock()
	return bulkSimReforgeProgressUpdate{
		completedCandidates: accumulator.completedCandidates,
		candidateBatch:      accumulator.takeBatchLocked(),
	}
}

// Hands the accumulated batch to the caller and starts a fresh one. Ownership must
// transfer rather than the slice being reused, because the batch is emitted after the
// lock is released and other workers keep appending in the meantime.
func (accumulator *bulkSimReforgeAccumulator) takeBatchLocked() []*proto.BulkGearCandidate {
	if len(accumulator.candidateBatch) == 0 {
		return nil
	}
	batch := accumulator.candidateBatch
	accumulator.candidateBatch = make([]*proto.BulkGearCandidate, 0, bulkSimReforgeProgressOptimizedCandidateFlushSize)
	return batch
}

func (accumulator *bulkSimReforgeAccumulator) progressUpdateDueLocked() bool {
	if !accumulator.reportProgress {
		return false
	}
	if accumulator.completedCandidates < accumulator.totalCandidates && time.Since(accumulator.lastProgressEmit) < bulk.BulkSimProgressThrottle {
		return false
	}

	accumulator.lastProgressEmit = time.Now()
	return true
}

func (accumulator *bulkSimReforgeAccumulator) completedByPosition() []*proto.BulkGearCandidate {
	accumulator.mutex.Lock()
	defer accumulator.mutex.Unlock()
	return accumulator.completedByPositions
}

// The subset of completed candidates whose solve succeeded, in position order.
func (accumulator *bulkSimReforgeAccumulator) optimizedCandidates() []*proto.BulkGearCandidate {
	accumulator.mutex.Lock()
	defer accumulator.mutex.Unlock()
	optimized := make([]*proto.BulkGearCandidate, 0, len(accumulator.completedByPositions))
	for position, candidate := range accumulator.completedByPositions {
		if accumulator.optimizedByPositions[position] && candidate != nil && candidate.Gear != nil {
			optimized = append(optimized, candidate)
		}
	}
	return optimized
}

func (accumulator *bulkSimReforgeAccumulator) timings() (completed int32, minDuration time.Duration, avgDuration time.Duration, maxDuration time.Duration) {
	accumulator.mutex.Lock()
	defer accumulator.mutex.Unlock()

	avgDuration = time.Duration(0)
	if accumulator.completedCandidates > 0 {
		avgDuration = time.Duration(int64(accumulator.totalDuration) / int64(accumulator.completedCandidates))
	}
	return accumulator.completedCandidates, accumulator.minDuration, avgDuration, accumulator.maxDuration
}

func newBulkSimReforgeOptimizer(request *proto.BulkSimRequest) *bulkSimReforgeOptimizer {
	templateRequest := googleProto.Clone(request.GetReforgeRequest()).(*proto.ReforgeOptimizeRequest)
	if templateRequest.Settings == nil {
		templateRequest.Settings = &proto.ReforgeSettings{}
	}
	templateRequest.Mode = proto.ReforgeOptimizeMode_ReforgeOptimizeModeBulk
	// The batch's stat constraints become rows of every candidate's model. The client sets them on
	// the gem optimizer's request, the copy its cache key is made from; the batch settings' copy is
	// the fallback for a request that did not.
	if len(templateRequest.StatConstraints) == 0 {
		templateRequest.StatConstraints = request.GetBulkSettings().GetStatConstraints()
	}
	templateRaid := googleProto.Clone(request.GetBaseRequest().GetRaid()).(*proto.Raid)
	return &bulkSimReforgeOptimizer{
		templateRequest:    templateRequest,
		templateRaid:       templateRaid,
		optimizedGearByKey: make(map[bulkSimReforgeCandidateCacheKey]bulkSimReforgeSolve),
		inFlightByKey:      make(map[bulkSimReforgeCandidateCacheKey]*bulkSimReforgeInFlightSolve),
	}
}

func warmBulkSimReforgeDatabase(request *proto.BulkSimRequest) {
	raid := googleProto.Clone(request.GetBaseRequest().GetRaid()).(*proto.Raid)
	result := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, SkipRotation: true})
	if result.GetErrorResult() != "" {
		log.Printf("[Bulk Sim] Reforge database warm-up failed: %s", result.GetErrorResult())
	}
}

// Returns whether the candidate is done (and so should be simmed) and, separately, whether
// it was actually optimized. A failed solve still sims with its original gear, but must not
// be reported as an optimized candidate: the frontend writes those into a 14-day reforge
// cache, and caching gear as its own optimization poisons every later run of that gear.
func optimizeBulkSimReforgeCandidateTask(optimizer *bulkSimReforgeOptimizer, _ *proto.ReforgeOptimizeRequest, candidate *proto.BulkGearCandidate, signals simsignals.Signals) (duration time.Duration, completed bool, optimized bool) {
	startedAt := time.Now()
	gearKey := bulkSimReforgeGearKey(candidate.Gear)
	solve := optimizer.optimizeWithKey(candidate.Gear, gearKey, signals)
	// No gem choice from the pool meets the stat constraints. That says nothing about the gems the
	// candidate already has, so it keeps them, like a failed solve, and the final-stats check in
	// the bulk sim decides. It is not logged: with a constraint, that can be most candidates.
	if solve.infeasible {
		return time.Since(startedAt), true, false
	}
	optimizedGear := solve.gear
	if optimizedGear == nil {
		if signals.Abort.IsTriggered() {
			return time.Since(startedAt), false, false
		}
		log.Printf("[Bulk Sim] Reforge optimization failed for candidate %d; using original gear", candidate.Index)
		return time.Since(startedAt), true, false
	}

	candidate.Gear = optimizedGear
	return time.Since(startedAt), true, true
}

func countBulkSimReforgeCandidates(candidates []*proto.BulkGearCandidate) int32 {
	var count int32
	for _, candidate := range candidates {
		if candidate != nil && candidate.Gear != nil {
			count++
		}
	}
	return count
}

func emitBulkSimReforgeProgress(progress chan *proto.ProgressMetrics, completed int32, total int32, partialCandidates []*proto.BulkGearCandidate) {
	if progress == nil {
		return
	}

	progress <- &proto.ProgressMetrics{
		RankingStep:         proto.BulkRankingStep_BulkRankingStepReforge,
		CompletedSims:       completed,
		TotalSims:           total,
		CompletedIterations: completed,
		TotalIterations:     total,
		OptimizedCandidates: partialCandidates,
	}
}

func cloneSolve(solve bulkSimReforgeSolve) bulkSimReforgeSolve {
	return bulkSimReforgeSolve{gear: cloneEquipmentSpecOrNil(solve.gear), infeasible: solve.infeasible}
}

func (optimizer *bulkSimReforgeOptimizer) optimizeWithKey(gear *proto.EquipmentSpec, gearKey bulkSimReforgeGearHash, signals simsignals.Signals) bulkSimReforgeSolve {
	key := bulkSimReforgeCandidateCacheKey{gearKey: gearKey}
	optimizer.cacheMu.RLock()
	cachedSolve, cached := optimizer.optimizedGearByKey[key]
	optimizer.cacheMu.RUnlock()
	if cached {
		// Clone on the hit path too: the caller assigns the result to candidate.Gear, so
		// handing out the cache's own pointer would let any later in-place edit of one
		// candidate's gear corrupt the entry every other candidate with the same gear reads.
		return cloneSolve(cachedSolve)
	}

	optimizer.cacheMu.Lock()
	// Re-check under the write lock: another worker may have finished, or started, in the
	// window since the read lock was dropped.
	if cachedSolve, cached := optimizer.optimizedGearByKey[key]; cached {
		optimizer.cacheMu.Unlock()
		return cloneSolve(cachedSolve)
	}
	if running := optimizer.inFlightByKey[key]; running != nil {
		optimizer.cacheMu.Unlock()
		<-running.done
		return cloneSolve(running.solve)
	}
	inFlight := &bulkSimReforgeInFlightSolve{done: make(chan struct{})}
	optimizer.inFlightByKey[key] = inFlight
	optimizer.cacheMu.Unlock()

	solve := optimizer.runReforgeOptimize(gear, key, signals)

	// Publish to the waiters before dropping the map entry. Closing first means a worker that
	// took the entry just before this point still gets the result, and one arriving just after
	// finds the cache entry runReforgeOptimize wrote - so no window reopens a duplicate solve.
	inFlight.solve = solve
	close(inFlight.done)
	optimizer.cacheMu.Lock()
	delete(optimizer.inFlightByKey, key)
	optimizer.cacheMu.Unlock()

	return cloneSolve(solve)
}

func (optimizer *bulkSimReforgeOptimizer) runReforgeOptimize(gear *proto.EquipmentSpec, key bulkSimReforgeCandidateCacheKey, signals simsignals.Signals) bulkSimReforgeSolve {
	reforgeRequest := optimizer.optimizeRequest(gear)
	if reforgeRequest == nil {
		return bulkSimReforgeSolve{}
	}

	result := reforgeoptimizer.OptimizeAsync(reforgeRequest, signals)
	if result.GetInfeasibleStatConstraints() {
		solve := bulkSimReforgeSolve{infeasible: true}
		optimizer.storeCachedSolve(key, solve)
		return solve
	}
	if result.GetError() != nil {
		if result.GetError().GetType() == proto.ErrorOutcomeType_ErrorOutcomeAborted {
			return bulkSimReforgeSolve{}
		}
		log.Printf("[Bulk Sim] Reforge optimization failed: %s", result.GetError().GetMessage())
		optimizer.storeCachedSolve(key, bulkSimReforgeSolve{})
		return bulkSimReforgeSolve{}
	}
	solve := bulkSimReforgeSolve{gear: result.GetOptimizedGear()}
	optimizer.storeCachedSolve(key, solve)
	return solve
}

func (optimizer *bulkSimReforgeOptimizer) optimizeRequest(gear *proto.EquipmentSpec) *proto.ReforgeOptimizeRequest {
	reforgeRequest := googleProto.Clone(optimizer.templateRequest).(*proto.ReforgeOptimizeRequest)
	raid := googleProto.Clone(optimizer.templateRaid).(*proto.Raid)
	if len(raid.Parties) == 0 || raid.Parties[0] == nil || len(raid.Parties[0].Players) == 0 || raid.Parties[0].Players[0] == nil {
		return nil
	}

	if reforgeRequest.Settings == nil {
		reforgeRequest.Settings = &proto.ReforgeSettings{}
	}
	player := raid.Parties[0].Players[0]
	player.Equipment = googleProto.Clone(gear).(*proto.EquipmentSpec)
	bulk.AdjustCandidateImbues(player)
	reforgeRequest.Raid = raid

	return reforgeRequest
}

func (optimizer *bulkSimReforgeOptimizer) storeCachedSolve(key bulkSimReforgeCandidateCacheKey, solve bulkSimReforgeSolve) {
	optimizer.cacheMu.Lock()
	defer optimizer.cacheMu.Unlock()
	optimizer.optimizedGearByKey[key] = cloneSolve(solve)
}

func cloneEquipmentSpecOrNil(gear *proto.EquipmentSpec) *proto.EquipmentSpec {
	if gear == nil {
		return nil
	}
	return googleProto.Clone(gear).(*proto.EquipmentSpec)
}

// Drops each candidate whose gear the baseline or an earlier candidate wears. A Builds request's baseline is one of its
// candidates, so none is dropped as its copy, and of two bundles' gear sets the gem pre-pass regems alike the lowest
// index stays, whatever order the gem cache and the solves left them in.
func dedupeBulkSimCandidates(request *proto.BulkSimRequest, candidates []*proto.BulkGearCandidate) []*proto.BulkGearCandidate {
	if !request.GetBaselineFromCandidates() {
		return dedupeBulkSimReforgeCandidates(bulk.GetBulkSimBaselineGear(request), candidates)
	}
	byIndex := slices.Clone(candidates)
	slices.SortStableFunc(byIndex, func(a, b *proto.BulkGearCandidate) int { return cmp.Compare(a.GetIndex(), b.GetIndex()) })
	return dedupeBulkSimReforgeCandidates(nil, byIndex)
}

func dedupeBulkSimReforgeCandidates(baselineGear *proto.EquipmentSpec, candidates []*proto.BulkGearCandidate) []*proto.BulkGearCandidate {
	seen := make(map[bulkSimReforgeGearHash]struct{}, len(candidates)+1)
	if baselineGear != nil {
		seen[bulkSimReforgeGearKey(baselineGear)] = struct{}{}
	}

	deduped := make([]*proto.BulkGearCandidate, 0, len(candidates))
	for _, candidate := range candidates {
		if candidate == nil || candidate.Gear == nil {
			continue
		}

		key := bulkSimReforgeGearKey(candidate.Gear)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		deduped = append(deduped, candidate)
	}
	return deduped
}

func compactBulkGearCandidates(candidates []*proto.BulkGearCandidate) []*proto.BulkGearCandidate {
	compacted := make([]*proto.BulkGearCandidate, 0, len(candidates))
	for _, candidate := range candidates {
		if candidate == nil || candidate.Gear == nil {
			continue
		}
		compacted = append(compacted, candidate)
	}
	return compacted
}

var deterministicProtoMarshalOptions = googleProto.MarshalOptions{Deterministic: true}
var bulkSimReforgeMarshalBufferPool = sync.Pool{
	New: func() any {
		buf := make([]byte, 0, 1024)
		return &buf
	},
}

func bulkSimReforgeGearKey(gear *proto.EquipmentSpec) bulkSimReforgeGearHash {
	if gear == nil {
		return sha256.Sum256(nil)
	}

	bufferPtr := bulkSimReforgeMarshalBufferPool.Get().(*[]byte)
	buffer := (*bufferPtr)[:0]
	data, err := deterministicProtoMarshalOptions.MarshalAppend(buffer, gear)
	if err != nil {
		bulkSimReforgeMarshalBufferPool.Put(bufferPtr)
		return sha256.Sum256([]byte(gear.String()))
	}

	hash := sha256.Sum256(data)
	if cap(data) <= 64*1024 {
		*bufferPtr = data[:0]
		bulkSimReforgeMarshalBufferPool.Put(bufferPtr)
	}
	return hash
}
