package rounds

import (
	"fmt"
	"runtime/debug"
	"slices"
	"sync/atomic"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

type RunOptions[B any] struct {
	LaneCount       int32
	MaxRounds       int32 // No lane runs block MaxRounds or later.
	BlockIterations int32 // Block k starts at iteration k·BlockIterations.
	Workers         int
	Rule            Rule[B]
	// Runs one block and returns its result. report hears the block's finished iterations and the sums of its raid DPS
	// and HPS over them as its sim reports them.
	Block func(lane, round int32, abort simsignals.Signals, report func(done int32, dps, hps Sums)) *proto.RaidSimResult
	// Called on the goroutine that calls Run, the one that calls Extract and Decide.
	OnProgress   func(Progress)
	InitialTotal int64 // The progress bar's total until the first decision: exact or an upper bound, as a fraction shown against a lower total is held. A one-lane run counts only the blocks that start below it. A 0 counts every block.
	// Until round 0 is decided, the bar's total as the sums of every block that has reported forecast it, counted or
	// not. A 0 keeps the total it had. Called on the goroutine that calls OnProgress.
	Forecast func(dps, hps Sums) int64
	Signals  simsignals.Signals
	InWasm   bool
}

type Progress struct {
	Completed, Total int64 // Iterations, every lane together.
	LanesDone, Lanes int32 // LanesDone have left the run.
	Projected        int64 // The total as the rule projects it, before it is lowered to hold the fraction shown: what a time left reads.
	// The raid's DPS and HPS sums over the counted blocks whose round is not decided, which a one-lane run shows with
	// those of its decided rounds.
	PendingDps, PendingHps Sums
	IsForecast             bool  // Forecast gave the total: no round is decided and the blocks' spread forecasts it.
	DecidedRounds          int32 // The rounds the rule has decided.
}

type blockKey struct{ lane, round int32 }

type blockReport struct {
	done     int32
	dps, hps Sums
}

// The sums with another block's added.
func (s Sums) merge(other Sums) Sums {
	return Sums{N: s.N + other.N, Sum: s.Sum + other.Sum, SumSq: s.SumSq + other.SumSq}
}

type runningBlock struct {
	abort    simsignals.Signals
	reported atomic.Pointer[blockReport] // The block's sim writes it and the coordinator reads it. It is nil before the first report.
}

func (block *runningBlock) last() blockReport {
	if report := block.reported.Load(); report != nil {
		return *report
	}
	return blockReport{}
}

type blockJob struct {
	blockKey
	*runningBlock
}

type finishedBlock struct {
	blockKey
	result   *proto.RaidSimResult
	panicked any // The block's panic with its stack, which Run panics with on its own goroutine.
}

func abortedResult() *proto.RaidSimResult {
	return &proto.RaidSimResult{Error: &proto.ErrorOutcome{Type: proto.ErrorOutcomeType_ErrorOutcomeAborted}}
}

// Runs blocks round first, at most Workers at a time, and takes blocks of the next round for the lanes live now while
// a round is still running. A block of a lane that leaves is aborted, and Run aborts every block still running when it
// returns or panics. A block that panics makes Run panic, on the caller's goroutine.
func Run[B any](options RunOptions[B]) *proto.ErrorOutcome {
	workers := max(1, options.Workers)
	ledger := NewLedger(options.LaneCount, options.Rule)
	jobs := make(chan blockJob, workers)
	// At most workers blocks are in flight, so no worker waits to hand in a block after Run returns.
	finished := make(chan finishedBlock, workers)
	defer close(jobs)
	for range workers {
		go func() {
			for job := range jobs {
				// A job aborted while it waited in the queue is handed back unrun. The coordinator counts one result
				// per job.
				result := abortedResult()
				var panicked any
				if !job.abort.Abort.IsTriggered() {
					func() {
						// A panic on this goroutine would end the process with no caller to name, as a test's
						// sim with IsTest set, which recovers nothing, would.
						defer func() {
							if err := recover(); err != nil {
								panicked = fmt.Sprintf("%v\n\nThe block's goroutine:\n%s", err, debug.Stack())
							}
						}()
						result = options.Block(job.lane, job.round, job.abort, func(done int32, dps, hps Sums) {
							job.reported.Store(&blockReport{done, dps, hps})
						})
					}()
				}
				finished <- finishedBlock{job.blockKey, result, panicked}
			}
		}()
	}

	inFlight := map[blockKey]*runningBlock{}
	defer func() {
		for _, block := range inFlight {
			block.abort.Abort.Trigger()
		}
	}()

	issueRound, lastIssued := int32(0), int32(-1)
	nextBlock := func() (blockKey, bool) {
		for issueRound < options.MaxRounds {
			live := ledger.Live()
			if i, _ := slices.BinarySearch(live, lastIssued+1); i < len(live) {
				lastIssued = live[i]
				return blockKey{live[i], issueRound}, true
			}
			issueRound, lastIssued = issueRound+1, -1
		}
		return blockKey{}, false
	}

	// The blocks' sims watch only their own signals, so the parent's abort is polled.
	poll := time.NewTicker(50 * time.Millisecond)
	defer poll.Stop()

	ran := map[blockKey]blockReport{} // The finished blocks that may still count, by block.
	var counted int64                 // The finished blocks of decided rounds that count.
	leftIn := map[int32]int32{}       // The round each lane that left was decided last in.
	var barCompleted, barTotal int64
	projected := options.InitialTotal
	var lastProgress time.Time
	// A block counts, finished, failed, aborted or running as far as it reported, unless its lane left before its round,
	// so the last report reads the iterations the result keeps and a lane that leaves takes its run-ahead blocks back
	// out. A run of many lanes counts every other block and raises the total to its count. A one-lane run counts the
	// blocks of the rounds it decided and, until it ends, those that start below the projection (every block while there
	// is none), so a projection that falls takes the count back with it.
	counts := func(key blockKey, end bool) bool {
		if left, gone := leftIn[key.lane]; gone && key.round > left {
			return false
		}
		return options.LaneCount > 1 || key.round < ledger.Round() || (!end && (projected <= 0 || int64(key.round)*int64(options.BlockIterations) < projected))
	}
	// At most one report every 100 ms, and one at the end that shows the run done. Completed never reads above Total.
	reportProgress := func(end bool) {
		if options.OnProgress == nil || (!end && time.Since(lastProgress) < 100*time.Millisecond) {
			return
		}
		// Before a round is decided the blocks' own spread forecasts the total, from every block that has reported: the
		// blocks counted depend on that total.
		forecast := false
		if options.Forecast != nil && ledger.Round() == 0 && !end {
			var dps, hps Sums
			for _, report := range ran {
				dps, hps = dps.merge(report.dps), hps.merge(report.hps)
			}
			for _, block := range inFlight {
				report := block.last()
				dps, hps = dps.merge(report.dps), hps.merge(report.hps)
			}
			if forecastTotal := options.Forecast(dps, hps); forecastTotal > 0 {
				projected, forecast = forecastTotal, true
			}
		}
		done := counted
		var pendingDps, pendingHps Sums
		count := func(key blockKey, report blockReport) {
			done += int64(report.done)
			if key.round >= ledger.Round() {
				pendingDps, pendingHps = pendingDps.merge(report.dps), pendingHps.merge(report.hps)
			}
		}
		for key, report := range ran {
			if counts(key, end) {
				count(key, report)
			}
		}
		for key, block := range inFlight {
			if counts(key, end) {
				count(key, block.last())
			}
		}
		if done == 0 {
			return
		}
		total := projected
		if end || total <= 0 || (options.LaneCount > 1 && done > total) {
			total = done
		}
		done = min(done, total)
		unheld := total
		// The bar only moves forward: where the fraction would fall, the total is held at the last fraction shown. The
		// products come before the division, so a fraction held with no new iterations keeps its total exactly.
		if barCompleted > 0 && float64(done)*float64(barTotal) < float64(total)*float64(barCompleted) {
			total = max(done, int64(float64(done)*float64(barTotal)/float64(barCompleted)))
		}
		barCompleted, barTotal = done, total
		options.OnProgress(Progress{
			Completed: done, Total: total, LanesDone: options.LaneCount - int32(len(ledger.Live())), Lanes: options.LaneCount, Projected: unheld,
			PendingDps: pendingDps, PendingHps: pendingHps, IsForecast: forecast, DecidedRounds: ledger.Round(),
		})
		lastProgress = time.Now()
	}

	for {
		for len(inFlight) < workers {
			key, ok := nextBlock()
			if !ok {
				break
			}
			block := &runningBlock{abort: simsignals.CreateSignals()}
			inFlight[key] = block
			jobs <- blockJob{key, block}
		}
		if len(inFlight) == 0 {
			reportProgress(true)
			return nil
		}

		var f finishedBlock
		select {
		case <-poll.C:
			if options.Signals.Abort.IsTriggered() {
				return abortedResult().Error
			}
			// Parks the coordinator so that, with no block running, wasm returns to the JS event loop.
			if options.InWasm {
				time.Sleep(time.Millisecond)
			}
			reportProgress(false)
			continue
		case f = <-finished:
		}
		if f.panicked != nil {
			panic(f.panicked)
		}
		if options.Signals.Abort.IsTriggered() {
			return abortedResult().Error
		}
		// An aborted or failed block keeps what it reported.
		report := inFlight[f.blockKey].last()
		report.done = max(f.result.IterationsDone, report.done)
		if metrics := f.result.RaidMetrics; metrics != nil {
			report.dps, report.hps = SumsOfMetric(metrics.Dps), SumsOfMetric(metrics.Hps)
		}
		ran[f.blockKey] = report
		delete(inFlight, f.blockKey)
		decisions, err := ledger.Add(f.lane, f.round, f.result)
		if err != nil {
			return err
		}
		first := ledger.Round() - int32(len(decisions))
		for i, decision := range decisions {
			for _, lane := range decision.Leave {
				leftIn[lane] = first + int32(i)
			}
		}
		if ledger.Ended() {
			// A run that ends leaves with every lane it did not name.
			for _, lane := range ledger.Live() {
				if _, gone := leftIn[lane]; !gone {
					leftIn[lane] = ledger.Round() - 1
				}
			}
			reportProgress(true)
			return nil
		}
		// A finished block settles or drops out only when a round is decided or its lane leaves.
		if len(decisions) > 0 {
			for key, report := range ran {
				if left, gone := leftIn[key.lane]; gone && key.round > left {
					delete(ran, key)
				} else if key.round < ledger.Round() {
					counted += int64(report.done)
					delete(ran, key)
				}
			}
		}
		for _, decision := range decisions {
			projected = decision.ProjectedIterations
			if len(decision.Leave) > 0 {
				for key, block := range inFlight {
					if !ledger.IsLive(key.lane) {
						block.abort.Abort.Trigger()
					}
				}
			}
		}
		reportProgress(false)
		// A block's sim yields only at its progress reports, 100 ms apart, and wasm returns to the JS event loop, which
		// delivers an abort, only while every goroutine waits. So between two blocks the coordinator sleeps before it issues the next one, while the workers
		// wait for a job, and reads the abort after. It sleeps twice: the first timer is set against the event loop's
		// clock from before the block, so it is already due and fires before the loop reads its messages. The second
		// is set against a fresh clock, and the messages that came in during the block are read before it fires.
		if options.InWasm {
			time.Sleep(time.Millisecond)
			time.Sleep(time.Millisecond)
			if options.Signals.Abort.IsTriggered() {
				return abortedResult().Error
			}
		}
	}
}
