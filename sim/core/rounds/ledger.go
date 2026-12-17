package rounds

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
)

type pendingBlock[B any] struct {
	value B
	err   *proto.ErrorOutcome
}

// Takes blocks in any order and decides each round by the rule once every live lane's block of it is in, rounds in
// order, so a decision sees the same blocks whatever order they arrived in.
type Ledger[B any] struct {
	rule    Rule[B]
	live    []int32 // Ascending.
	round   int32   // The next round to decide.
	ended   bool
	pending map[int32]map[int32]pendingBlock[B] // By round, then lane.
}

func NewLedger[B any](lanes int32, rule Rule[B]) *Ledger[B] {
	live := make([]int32, lanes)
	for i := range live {
		live[i] = int32(i)
	}
	return &Ledger[B]{rule: rule, live: live, ended: lanes == 0, pending: map[int32]map[int32]pendingBlock[B]{}}
}

func (l *Ledger[B]) IsLive(lane int32) bool {
	_, found := slices.BinarySearch(l.live, lane)
	return found
}

// The live lanes, ascending. The slice is the ledger's own.
func (l *Ledger[B]) Live() []int32 { return l.live }

// The rounds decided so far.
func (l *Ledger[B]) Round() int32 { return l.round }

func (l *Ledger[B]) Ended() bool { return l.ended }

// The decisions of every round block `round` of `lane` completes, in round order. A block of a lane that has left,
// or one that arrives after the run ended, is dropped. A block's error fails the run only when its round is decided
// with its lane still live.
func (l *Ledger[B]) Add(lane, round int32, result *proto.RaidSimResult) (decisions []Decision, err *proto.ErrorOutcome) {
	if l.ended || round < l.round || !l.IsLive(lane) {
		return nil, nil
	}
	block := pendingBlock[B]{err: result.Error}
	if result.Error == nil {
		block.value = l.rule.Extract(lane, result)
	}
	if l.pending[round] == nil {
		l.pending[round] = map[int32]pendingBlock[B]{}
	}
	l.pending[round][lane] = block

	for !l.ended {
		inRound := l.pending[l.round]
		if len(inRound) < len(l.live) {
			return decisions, nil
		}
		blocks := make([]B, 0, len(l.live))
		for _, a := range l.live {
			b, ok := inRound[a]
			if !ok {
				return decisions, nil
			}
			if b.err != nil {
				l.ended = true
				return decisions, b.err
			}
			blocks = append(blocks, b.value)
		}
		delete(l.pending, l.round)
		decision := l.rule.Decide(l.round, slices.Clone(l.live), blocks)
		for i := 1; i < len(decision.Leave); i++ {
			if decision.Leave[i] <= decision.Leave[i-1] {
				panic(fmt.Sprintf("rounds: round %d's Decision.Leave %v is not ascending", l.round, decision.Leave))
			}
		}
		l.round++
		decisions = append(decisions, decision)
		l.live = slices.DeleteFunc(l.live, func(a int32) bool {
			_, leaves := slices.BinarySearch(decision.Leave, a)
			return leaves
		})
		if decision.End || len(l.live) == 0 {
			l.ended = true
			l.pending = nil
		}
	}
	return decisions, nil
}
