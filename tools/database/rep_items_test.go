package database

// Runs the rep item query on a fixture shaped like the game files, holding only the columns it reads.

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools/database/dbc"
)

func TestRepItemsReadFactionStandingAndSide(t *testing.T) {
	cases := []struct {
		name          string
		faction       proto.RepFaction
		races         dbc.Race
		minReputation int
		side          proto.Faction
		level         proto.RepLevel
	}{
		{"alliance races only", proto.RepFaction_RepFactionHonorHold, dbc.Human | dbc.Dwarf, 7, proto.Faction_Alliance, proto.RepLevel_RepLevelExalted},
		{"horde races only", proto.RepFaction_RepFactionThrallmar, dbc.Orc | dbc.Troll, 5, proto.Faction_Horde, proto.RepLevel_RepLevelHonored},
		{"races of both sides", proto.RepFaction_RepFactionCenarionExpedition, dbc.Human | dbc.Orc, 6, proto.Faction_Unknown, proto.RepLevel_RepLevelRevered},
		{"every race", proto.RepFaction_RepFactionTheShaTar, -1, 3, proto.Faction_Unknown, proto.RepLevel_RepLevelNeutral},
		{"no race", proto.RepFaction_RepFactionKeepersOfTime, 0, 4, proto.Faction_Unknown, proto.RepLevel_RepLevelFriendly},
	}

	const argentDawn = 529
	factions := []string{fmt.Sprintf("(%d, -1)", argentDawn)}
	// Neither an item without a faction nor one of a faction the UI has no name for is a rep item.
	items := []string{"(900, 0, 0)", fmt.Sprintf("(901, %d, 5)", argentDawn)}
	for i, c := range cases {
		factions = append(factions, fmt.Sprintf("(%d, %d)", c.faction, c.races))
		items = append(items, fmt.Sprintf("(%d, %d, %d)", 100+i, c.faction, c.minReputation))
	}
	fixture := fmt.Sprintf(`
CREATE TABLE Faction (ID INTEGER PRIMARY KEY, ReputationRaceMasks0_0 INTEGER);
CREATE TABLE ItemSparse (ID INTEGER PRIMARY KEY, MinFactionID INTEGER, MinReputation INTEGER);
INSERT INTO Faction (ID, ReputationRaceMasks0_0) VALUES %s;
INSERT INTO ItemSparse (ID, MinFactionID, MinReputation) VALUES %s;`, strings.Join(factions, ", "), strings.Join(items, ", "))

	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "factions.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err := db.Exec(fixture); err != nil {
		t.Fatalf("building the fixture: %v", err)
	}
	sources, err := LoadRepItems(&DBHelper{db: db})
	if err != nil {
		t.Fatal(err)
	}

	if len(sources) != len(cases) {
		t.Errorf("got rep sources for %d items, want %d", len(sources), len(cases))
	}
	for i, c := range cases {
		got := sources[100+i]
		if len(got) != 1 {
			t.Errorf("%s: got %d rep sources, want 1", c.name, len(got))
			continue
		}
		if got[0].RepFactionId != c.faction || got[0].RepLevel != c.level || got[0].FactionId != c.side {
			t.Errorf("%s: got %v, want faction %v %v side %v", c.name, got[0], c.faction, c.level, c.side)
		}
	}
}
