package rounds

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A block's value is lane·1000 + round, carried in FirstIterationDuration.
func scriptedBlock(lane, round int32) *proto.RaidSimResult {
	return &proto.RaidSimResult{IterationsDone: 100, FirstIterationDuration: float64(lane*1000 + round)}
}

func erroredBlock(message string) *proto.RaidSimResult {
	return &proto.RaidSimResult{Error: &proto.ErrorOutcome{Message: message}}
}

type scriptRule struct {
	mu        sync.Mutex
	decisions map[int32]Decision
	decided   []string
}

func (r *scriptRule) Extract(_ int32, result *proto.RaidSimResult) float64 {
	return result.FirstIterationDuration
}

func (r *scriptRule) Decide(round int32, live []int32, blocks []float64) Decision {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.decided = append(r.decided, fmt.Sprint(round, live, blocks))
	return r.decisions[round]
}

func (r *scriptRule) recorded() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.decided)
}

func leavingScript() map[int32]Decision {
	return map[int32]Decision{
		1: {Leave: []int32{2}},
		3: {Leave: []int32{1}},
		5: {End: true},
	}
}

var leavingDecisions = []string{
	"0 [0 1 2 3] [0 1000 2000 3000]",
	"1 [0 1 2 3] [1 1001 2001 3001]",
	"2 [0 1 3] [2 1002 3002]",
	"3 [0 1 3] [3 1003 3003]",
	"4 [0 3] [4 3004]",
	"5 [0 3] [5 3005]",
}

// Rounds are decided in order with their live lanes in lane order, whatever order the blocks arrive in. Blocks of an lane
// that has left and blocks past the end are dropped, errors in them included.
func TestLedgerDecidesInOrderUnderShuffle(t *testing.T) {
	for seed := range uint64(200) {
		rule := &scriptRule{decisions: leavingScript()}
		ledger := NewLedger[float64](4, rule)
		var arrivals [][2]int32
		for lane := range int32(4) {
			for round := range int32(8) {
				arrivals = append(arrivals, [2]int32{lane, round})
			}
		}
		rand.New(rand.NewPCG(seed, 0)).Shuffle(len(arrivals), func(i, j int) { arrivals[i], arrivals[j] = arrivals[j], arrivals[i] })
		var decided []Decision
		for _, a := range arrivals {
			result := scriptedBlock(a[0], a[1])
			if (a[0] == 2 && a[1] == 3) || (a[0] == 1 && a[1] == 4) || (a[0] == 0 && a[1] == 6) {
				result = erroredBlock("past its lane's last round")
			}
			decisions, err := ledger.Add(a[0], a[1], result)
			if err != nil {
				t.Fatalf("seed %d: failed with %v", seed, err)
			}
			decided = append(decided, decisions...)
		}
		if got := rule.recorded(); !slices.Equal(got, leavingDecisions) {
			t.Fatalf("seed %d: decisions %q, want %q", seed, got, leavingDecisions)
		}
		if len(decided) != 6 || !decided[5].End || !ledger.Ended() || ledger.Round() != 6 {
			t.Fatalf("seed %d: %d decisions, ended %v at round %d; want 6, ending at round 6", seed, len(decided), ledger.Ended(), ledger.Round())
		}
	}
}

// An error fails the run at the Add that completes its round, and no Decide sees that round.
func TestLedgerErrorCountsWhenItsRoundIsDecided(t *testing.T) {
	rule := &scriptRule{decisions: map[int32]Decision{}}
	ledger := NewLedger[float64](2, rule)
	for _, add := range []struct {
		lane, round int32
		result      *proto.RaidSimResult
	}{
		{1, 2, erroredBlock("round 2")},
		{0, 0, scriptedBlock(0, 0)},
		{0, 2, scriptedBlock(0, 2)},
		{1, 0, scriptedBlock(1, 0)},
		{1, 1, scriptedBlock(1, 1)},
	} {
		if _, err := ledger.Add(add.lane, add.round, add.result); err != nil {
			t.Fatalf("failed at lane %d round %d, before round 2 was complete", add.lane, add.round)
		}
	}
	if _, err := ledger.Add(0, 1, scriptedBlock(0, 1)); err.GetMessage() != "round 2" {
		t.Fatalf("failed %v, want round 2's error", err)
	}
	if got := rule.recorded(); len(got) != 2 || !ledger.Ended() {
		t.Fatalf("decisions %q, ended %v; want rounds 0 and 1 decided and the run ended", got, ledger.Ended())
	}
}

func TestLedgerPanicsOnUnorderedLeave(t *testing.T) {
	for _, leave := range [][]int32{{2, 1}, {1, 1}} {
		ledger := NewLedger[float64](3, &scriptRule{decisions: map[int32]Decision{0: {Leave: leave}}})
		ledger.Add(0, 0, scriptedBlock(0, 0))
		ledger.Add(1, 0, scriptedBlock(1, 0))
		func() {
			defer func() {
				if message, _ := recover().(string); !strings.Contains(message, "not ascending") {
					t.Errorf("Leave %v: recovered %q, want the not ascending panic", leave, message)
				}
			}()
			ledger.Add(2, 0, scriptedBlock(2, 0))
		}()
	}
}
