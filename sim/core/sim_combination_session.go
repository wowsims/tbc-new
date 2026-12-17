package core

import (
	"fmt"
	"sync"

	"github.com/wowsims/tbc/sim/core/proto"
)

var combinationSessions = struct {
	sync.Mutex
	byID map[string]*raidSimResultCombiner
}{byID: map[string]*raidSimResultCombiner{}}

func combinationError(format string, args ...any) *proto.ErrorOutcome {
	return &proto.ErrorOutcome{Message: fmt.Sprintf(format, args...)}
}

func combinationSession(id string) *raidSimResultCombiner {
	combinationSessions.Lock()
	defer combinationSessions.Unlock()
	return combinationSessions.byID[id]
}

func closeCombinationSession(id string) {
	combinationSessions.Lock()
	delete(combinationSessions.byID, id)
	combinationSessions.Unlock()
}

func RaidSimResultCombinationOpen(request *proto.RaidSimResultCombinationOpenRequest) *proto.RaidSimResultCombinationOpenResult {
	if request.Session == "" {
		return &proto.RaidSimResultCombinationOpenResult{Error: combinationError("A combination session needs an id.")}
	}
	combinationSessions.Lock()
	defer combinationSessions.Unlock()
	if combinationSessions.byID[request.Session] != nil {
		return &proto.RaidSimResultCombinationOpenResult{Error: combinationError("Combination session %q is already open in this worker.", request.Session)}
	}
	combinationSessions.byID[request.Session] = newRaidSimResultCombiner(request.Debug)
	return &proto.RaidSimResultCombinationOpenResult{}
}

// A block that fails to add closes the session.
func RaidSimResultCombinationAdd(request *proto.RaidSimResultCombinationAddRequest) (result *proto.RaidSimResultCombinationAddResult) {
	defer func() {
		if err := recover(); err != nil {
			closeCombinationSession(request.GetSession())
			result = &proto.RaidSimResultCombinationAddResult{Error: RecoveredError(err)}
		}
	}()
	combiner := combinationSession(request.Session)
	if combiner == nil {
		return &proto.RaidSimResultCombinationAddResult{Error: combinationError("Combination session %q is not open in this worker.", request.Session)}
	}
	if request.Result == nil {
		closeCombinationSession(request.Session)
		return &proto.RaidSimResultCombinationAddResult{Error: combinationError("Combination session %q was sent no block.", request.Session)}
	}
	combiner.Add(request.Result)
	return &proto.RaidSimResultCombinationAddResult{}
}

// Ends the session with its blocks' combined result, or with none for a drop.
func RaidSimResultCombinationClose(request *proto.RaidSimResultCombinationCloseRequest) (result *proto.RaidSimResult) {
	defer func() {
		if err := recover(); err != nil {
			result = &proto.RaidSimResult{Error: RecoveredError(err)}
		}
	}()
	combiner := combinationSession(request.Session)
	if combiner == nil {
		return &proto.RaidSimResult{Error: combinationError("Combination session %q is not open in this worker.", request.Session)}
	}
	closeCombinationSession(request.Session)
	if request.Drop {
		return &proto.RaidSimResult{}
	}
	if combiner.first == nil && combiner.combined == nil {
		return &proto.RaidSimResult{Error: combinationError("Combination session %q holds no block.", request.Session)}
	}
	return combiner.Result()
}
