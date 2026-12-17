package core_test

import (
	"bytes"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	googleProto "google.golang.org/protobuf/proto"
)

// A block through its wire form, as the page sends it to the worker.
func sentBlock(t *testing.T, block *proto.RaidSimResult) *proto.RaidSimResult {
	t.Helper()
	sent := &proto.RaidSimResult{}
	if err := googleProto.Unmarshal(marshalled(t, block), sent); err != nil {
		t.Fatal(err)
	}
	return sent
}

func openCombination(t *testing.T, session string, debug bool) string {
	t.Helper()
	if opened := core.RaidSimResultCombinationOpen(&proto.RaidSimResultCombinationOpenRequest{Session: session, Debug: debug}); opened.Error != nil {
		t.Fatalf("open: %s", opened.Error.Message)
	}
	return session
}

func addToCombination(t *testing.T, session string, block *proto.RaidSimResult) {
	t.Helper()
	if added := core.RaidSimResultCombinationAdd(&proto.RaidSimResultCombinationAddRequest{Session: session, Result: block}); added.Error != nil {
		t.Fatalf("add: %s", added.Error.Message)
	}
}

func closeCombination(session string, drop bool) *proto.RaidSimResult {
	return core.RaidSimResultCombinationClose(&proto.RaidSimResultCombinationCloseRequest{Session: session, Drop: drop})
}

// Blocks sent one at a time close to CombineConcurrentSimResults' bytes over them in block order, Debug on and off.
func TestCombinationSessionCombinesInTheOrderReceived(t *testing.T) {
	for _, debug := range []bool{false, true} {
		blocks := combinerBlocks(t, debug)
		session := openCombination(t, t.Name(), debug)
		for _, block := range blocks {
			addToCombination(t, session, sentBlock(t, block))
		}
		result := closeCombination(session, false)
		if result.Error != nil {
			t.Fatalf("debug %v: close: %s", debug, result.Error.Message)
		}
		if !bytes.Equal(marshalled(t, result), marshalled(t, core.CombineConcurrentSimResults(blocks, debug))) {
			t.Errorf("debug %v: the session's result differs from CombineConcurrentSimResults over the blocks in order", debug)
		}
		if again := closeCombination(session, false); again.Error == nil {
			t.Errorf("debug %v: a second close of session %q answers with no error", debug, session)
		}
	}
}

// Sessions open at once keep their own blocks.
func TestCombinationSessionsAreSeparate(t *testing.T) {
	blocks := combinerBlocks(t, false)
	first, second := openCombination(t, t.Name()+"-first", false), openCombination(t, t.Name()+"-second", false)
	addToCombination(t, first, blocks[0])
	addToCombination(t, second, blocks[1])
	if got := closeCombination(first, false); got != blocks[0] {
		t.Errorf("session %q closed to another block than its own", first)
	}
	if got := closeCombination(second, false); got != blocks[1] {
		t.Errorf("session %q closed to another block than its own", second)
	}
}

// A session this worker does not hold answers an add and a close, dropped or not, with an error.
func TestCombinationSessionUnknown(t *testing.T) {
	const session = "combination-unknown"
	if added := core.RaidSimResultCombinationAdd(&proto.RaidSimResultCombinationAddRequest{Session: session, Result: &proto.RaidSimResult{}}); added.Error == nil {
		t.Error("an add to an unknown session answers with no error")
	}
	for _, drop := range []bool{false, true} {
		if closed := closeCombination(session, drop); closed.Error == nil {
			t.Errorf("drop %v: a close of an unknown session answers with no error", drop)
		}
	}
}

// A close with no block added answers with an error and ends the session.
func TestCombinationSessionClosesWithoutBlocks(t *testing.T) {
	session := openCombination(t, t.Name(), false)
	if closed := closeCombination(session, false); closed.Error == nil || closed.RaidMetrics != nil {
		t.Fatalf("a close with no block answers %v, want an error alone", closed)
	}
	if added := core.RaidSimResultCombinationAdd(&proto.RaidSimResultCombinationAddRequest{Session: session, Result: &proto.RaidSimResult{}}); added.Error == nil {
		t.Error("an add after the close answers with no error")
	}
}

// A drop ends the session with no result, whatever it holds.
func TestCombinationSessionDrop(t *testing.T) {
	blocks := combinerBlocks(t, false)
	session := openCombination(t, t.Name(), false)
	addToCombination(t, session, blocks[0])
	addToCombination(t, session, blocks[1])
	if dropped := closeCombination(session, true); !googleProto.Equal(dropped, &proto.RaidSimResult{}) {
		t.Errorf("a drop answers %v, want an empty result", dropped)
	}
	if closed := closeCombination(session, false); closed.Error == nil {
		t.Error("a close after the drop answers with no error")
	}
}

// A block the combiner panics on, or a request with no block, answers with an error and closes the session.
func TestCombinationSessionClosesOnAFailedAdd(t *testing.T) {
	for name, failing := range map[string]*proto.RaidSimResult{"a block with no metrics": {}, "no block": nil} {
		blocks := combinerBlocks(t, false)
		session := openCombination(t, t.Name()+"/"+name, false)
		addToCombination(t, session, blocks[0])
		addToCombination(t, session, blocks[1])
		if added := core.RaidSimResultCombinationAdd(&proto.RaidSimResultCombinationAddRequest{Session: session, Result: failing}); added.Error == nil {
			t.Fatalf("%s: the add answers with no error", name)
		}
		if closed := closeCombination(session, false); closed.Error == nil {
			t.Errorf("%s: a close after the failed add answers with no error", name)
		}
	}
}

// An open with no id answers with an error and opens nothing.
func TestCombinationSessionNeedsAnID(t *testing.T) {
	if opened := core.RaidSimResultCombinationOpen(&proto.RaidSimResultCombinationOpenRequest{}); opened.Error == nil {
		t.Fatal("an open with no id answers with no error")
	}
	if dropped := closeCombination("", true); dropped.Error == nil {
		t.Error("a drop with no id after the refused open answers with no error")
	}
}

// A second open of an open id answers with an error and leaves the first session's blocks.
func TestCombinationSessionOpensAnIDOnce(t *testing.T) {
	blocks := combinerBlocks(t, false)
	session := openCombination(t, t.Name(), false)
	addToCombination(t, session, blocks[0])
	if opened := core.RaidSimResultCombinationOpen(&proto.RaidSimResultCombinationOpenRequest{Session: session}); opened.Error == nil {
		t.Fatalf("a second open of session %q answers with no error", session)
	}
	if got := closeCombination(session, false); got != blocks[0] {
		t.Errorf("session %q closed to %v after the second open, want its block", session, got)
	}
}

// An id opens again once its session is closed, with none of the closed session's blocks.
func TestCombinationSessionReopensAfterClose(t *testing.T) {
	blocks := combinerBlocks(t, false)
	session := openCombination(t, t.Name(), false)
	addToCombination(t, session, blocks[0])
	closeCombination(session, false)
	openCombination(t, session, false)
	addToCombination(t, session, blocks[1])
	if got := closeCombination(session, false); got != blocks[1] {
		t.Errorf("the reopened session %q closed to %v, want its own block", session, got)
	}
}
