package bulk

import (
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A ranking the browser schedules, held in the one wasm worker every round's values go to. It decides each round as
// runBulkRanking's ranking does, with the same rule.
type bulkRankingSession struct {
	ranking      *bulkRanking
	baselineGear *proto.EquipmentSpec
	candidates   []BulkSimCandidate
	seed         int64
	workers      int
	round        int32 // The next round to decide.
	startedAt    time.Time
}

var bulkRankingSessions = struct {
	sync.Mutex
	byID map[string]*bulkRankingSession
}{byID: map[string]*bulkRankingSession{}}

func bulkRankingError(format string, args ...any) *proto.ErrorOutcome {
	return &proto.ErrorOutcome{Message: fmt.Sprintf(format, args...)}
}

func BulkRankingOpen(request *proto.BulkRankingOpenRequest) (result *proto.BulkRankingOpenResult) {
	defer func() {
		if err := recover(); err != nil {
			result = &proto.BulkRankingOpenResult{Error: core.RecoveredError(err)}
		}
	}()
	bulkRequest := request.GetRequest()
	if err := validateBulkSimRequest(bulkRequest); err != "" {
		return &proto.BulkRankingOpenResult{Error: &proto.ErrorOutcome{Message: err}}
	}
	if request.Session == "" {
		return &proto.BulkRankingOpenResult{Error: bulkRankingError("A Batch session needs an id.")}
	}
	seed := bulkRequest.BaseRequest.SimOptions.RandomSeed
	if seed == 0 {
		return &proto.BulkRankingOpenResult{Error: bulkRankingError("A Batch session needs the run's seed.")}
	}
	candidates := bulkSimCandidates(bulkRequest)
	topResults := bulkSimTopResults(bulkRequest, len(candidates))
	session := &bulkRankingSession{
		ranking:      newBulkRanking(int32(len(candidates)), topResults, bulkRequest.BaseRequest.SimOptions),
		baselineGear: GetBulkSimBaselineGear(bulkRequest),
		candidates:   candidates,
		seed:         seed,
		workers:      int(max(1, request.Workers)),
		startedAt:    time.Now(),
	}
	bulkRankingSessions.Lock()
	defer bulkRankingSessions.Unlock()
	if bulkRankingSessions.byID[request.Session] != nil {
		return &proto.BulkRankingOpenResult{Error: bulkRankingError("Batch session %q is already open.", request.Session)}
	}
	bulkRankingSessions.byID[request.Session] = session
	return &proto.BulkRankingOpenResult{
		Lanes:               int32(len(candidates) + 1),
		MaxIterations:       session.ranking.maxIterations,
		ProjectedIterations: estimateBulkSimIterations(len(candidates), topResults),
		Step:                session.ranking.step,
		TargetErrorPct:      session.ranking.finish.targetErrorPct,
	}
}

func closeBulkRankingSession(id string) {
	bulkRankingSessions.Lock()
	delete(bulkRankingSessions.byID, id)
	bulkRankingSessions.Unlock()
}

func BulkRankingClose(request *proto.BulkRankingCloseRequest) {
	closeBulkRankingSession(request.GetSession())
}

// Decides the session's next round, block `round` of every live lane in lane order. A round the session cannot decide,
// or a block's error, ends the run: the session is closed and the result says why. The round that ends the ranking
// carries the result and closes the session.
func BulkRankingDecide(request *proto.BulkRankingDecideRequest) (result *proto.BulkRankingDecideResult) {
	defer func() {
		if err := recover(); err != nil {
			closeBulkRankingSession(request.GetSession())
			result = &proto.BulkRankingDecideResult{Error: core.RecoveredError(err)}
		}
	}()
	bulkRankingSessions.Lock()
	session := bulkRankingSessions.byID[request.Session]
	bulkRankingSessions.Unlock()
	if session == nil {
		return &proto.BulkRankingDecideResult{Error: bulkRankingError("Batch session %q is not open in this worker.", request.Session)}
	}
	fail := func(err *proto.ErrorOutcome) *proto.BulkRankingDecideResult {
		closeBulkRankingSession(request.Session)
		return &proto.BulkRankingDecideResult{Error: err}
	}
	if request.Round != session.round {
		return fail(bulkRankingError("Round %d is out of order: %d rounds are decided.", request.Round, session.round))
	}
	ranking := session.ranking
	var live []int32
	for lane := range ranking.lanes {
		if ranking.lanes[lane].state == rankingLaneLive {
			live = append(live, int32(lane))
		}
	}
	blockLanes := make([]int32, len(request.Blocks))
	values := make([][]float64, len(request.Blocks))
	for i, block := range request.Blocks {
		if block.Error != nil && slices.Contains(live, block.Lane) {
			return fail(block.Error)
		}
		blockLanes[i], values[i] = block.Lane, block.Values
	}
	if !slices.Equal(blockLanes, live) {
		return fail(bulkRankingError("Round %d holds blocks of lanes %v, where lanes %v are live.", request.Round, blockLanes, live))
	}
	for i, blockValues := range values {
		if len(blockValues) != BulkRankingBlockIterations {
			return fail(bulkRankingError("Round %d's block of lane %d holds %d values, where a block holds %d.", request.Round, live[i], len(blockValues), BulkRankingBlockIterations))
		}
	}

	decision := ranking.Decide(request.Round, live, values)
	session.round++
	decideResult := &proto.BulkRankingDecideResult{
		Leave:               decision.Leave,
		End:                 decision.End,
		ProjectedIterations: decision.ProjectedIterations,
		Step:                ranking.step,
		BaselineDps:         ranking.baselineAvg(),
		ErrorPct:            ranking.errorPct,
		SettledPairs:        ranking.settledPairs,
		TotalPairs:          ranking.totalPairs,
	}
	if decision.End {
		closeBulkRankingSession(request.Session)
		decideResult.Result = ranking.result(session.baselineGear, session.candidates, session.seed, session.workers, session.startedAt)
	}
	return decideResult
}
