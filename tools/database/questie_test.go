package database

import (
	"bytes"
	"compress/zlib"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools"
	googleProto "google.golang.org/protobuf/proto"
)

// The subset of CBOR the baked data holds, with strings as byte strings as it writes them.
func encodeCBOR(value any) []byte {
	head := func(major byte, arg int) []byte {
		switch {
		case arg < 24:
			return []byte{major<<5 | byte(arg)}
		case arg < 1<<8:
			return []byte{major<<5 | 24, byte(arg)}
		case arg < 1<<16:
			return []byte{major<<5 | 25, byte(arg >> 8), byte(arg)}
		default:
			return binary.BigEndian.AppendUint64([]byte{major<<5 | 27}, uint64(arg))
		}
	}
	switch value := value.(type) {
	case nil:
		return []byte{0xf6}
	case int:
		if value < 0 {
			return head(1, -1-value)
		}
		return head(0, value)
	case string:
		return append(head(2, len(value)), value...)
	case []any:
		out := head(4, len(value))
		for _, element := range value {
			out = append(out, encodeCBOR(element)...)
		}
		return out
	case map[any]any:
		out := head(5, len(value))
		for key, element := range value {
			out = append(append(out, encodeCBOR(key)...), encodeCBOR(element)...)
		}
		return out
	}
	panic(fmt.Sprintf("cannot encode %T", value))
}

func questieValue(value any) string {
	return base64.StdEncoding.EncodeToString(encodeCBOR(value))
}

func questieIDs(ids ...any) string {
	var compressed bytes.Buffer
	writer := zlib.NewWriter(&compressed)
	writer.Write(encodeCBOR(ids))
	writer.Close()
	return base64.StdEncoding.EncodeToString(compressed.Bytes())
}

// Splits a value into a "~N~" header and its N parts.
func questieChunks(key, value string, parts int) string {
	lines := []string{fmt.Sprintf("## X-%s: ~%d~", key, parts)}
	size := (len(value) + parts - 1) / parts
	for i := range parts {
		lines = append(lines, fmt.Sprintf("## X-%s-%d: %s", key, i+1, value[min(i*size, len(value)):min((i+1)*size, len(value))]))
	}
	return strings.Join(lines, "\n")
}

const questieTestItemMeta = `local meta = {
  entity = 'Item',
  keys = {
    -- Localized item name.
    ['name'] = 1,
    -- Quest IDs that reward this item.
    ['questRewards'] = 2,
    ['vendors'] = 3, -- NPC IDs for vendors that sell this item.
  },
  types = { [1]='string', [2]='table', [3]='table' },
}`

const questieTestQuestMeta = `local meta = {
  keys = {
    ['name'] = 1,
    ['zoneOrSort'] = 2, -- int, <0: QuestSort.dbc ID
    ['requiredRaces'] = 3, -- Allowed-race bitmask.
  },
}`

const questieTestNpcMeta = `local meta = {
  keys = {
    ['name'] = 1,
    ['spawns'] = 2, -- table {[zoneID(int)] = {coordPair(floatVector2D),...},...}
    ['zoneID'] = 3,
    ['friendlyToFaction'] = 4,
  },
}`

const questieTestQuestRewards = "## X-Item-100-2: "
const questieTestQuestRow = "## X-Quest-8561-S: "

// Item 100 has a quest with no row. Item 101's vendors are chunked: a list row, a row with a null zone and a vendor
// outside questieVendors, which alone sells item 104. Item 102 has no table fields, and item 103 has a vendors field its
// presence bits leave out. Item 111 rewards the Alliance and Horde quests of one name, one any race may take and one that
// never went live.
func questieTestTOC() string {
	return strings.Join([]string{
		"## Interface: 20506",
		"## X-Flavor: TBC",
		questieChunks("Item-IDS", questieIDs(100, 101, 102, 103, 104, 111), 3),
		"## X-Item-111-S: " + questieValue(map[any]any{1: "Darkmantle Cap", "p": 1 << 1}),
		"## X-Item-111-2: " + questieValue([]any{9004, 9010, 9011, 9012}),
		"## X-Quest-9004-S: " + questieValue(map[any]any{1: "Saving the Best for Last", 2: 3456, 3: 1101}),
		"## X-Quest-9010-S: " + questieValue(map[any]any{1: "Saving the Best for Last", 2: -364, 3: 690}),
		"## X-Quest-9011-S: " + questieValue(map[any]any{1: "Any Race", 3: 0}),
		"## X-Quest-9012-S: " + questieValue(map[any]any{1: "BETA Any Race", 3: 0}),
		"## X-Item-100-S: " + questieValue(map[any]any{1: "Conqueror's Crown", "p": 1 << 1}),
		questieTestQuestRewards + questieValue([]any{8561, 9999}),
		"## X-Item-101-S: " + questieValue(map[any]any{1: "Plain Ring", "p": 1 << 2}),
		questieChunks("Item-101-3", questieValue([]any{18525, 25977, 26300}), 2),
		"## X-Item-102-S: " + questieValue([]any{"Unsold, Unrewarded"}),
		"## X-Item-103-S: " + questieValue(map[any]any{1: "Stale Vendors"}),
		"## X-Item-103-3: " + questieValue([]any{18525}),
		"## X-Item-104-S: " + questieValue(map[any]any{1: "Raid Loot", "p": 1 << 2}),
		"## X-Item-104-3: " + questieValue([]any{26300}),
		"## X-Quest-IDS: " + questieIDs(8561),
		questieTestQuestRow + questieValue(map[any]any{1: "Conqueror's Crown", 2: -15}),
		"## X-Npc-IDS: " + questieIDs(18525, 25977, 26300),
		"## X-Npc-18525-S: " + questieValue([]any{`G'eras "Badges, Badges"`, nil, 3703, "AH"}),
		"## X-Npc-25977-S: " + questieValue(map[any]any{1: "Yrma", 3: nil, 4: "H"}),
		"## X-Npc-26300-S: " + questieValue([]any{"Test Vendor", nil, 3703, "AH"}),
	}, "\r\n")
}

func parseQuestieData(toc, itemMeta string) (*WowDatabase, error) {
	r, err := newQuestieReader(toc, itemMeta, questieTestQuestMeta, questieTestNpcMeta)
	if err != nil {
		return nil, err
	}
	return r.database()
}

func questSource(id int32, name string, zone int32, faction proto.Faction) *proto.UIItemSource {
	return &proto.UIItemSource{Source: &proto.UIItemSource_Quest{Quest: &proto.QuestSource{Id: id, Name: name, ZoneId: zone, Faction: faction}}}
}

func vendorSource(id int32, name string, zone int32, faction proto.Faction) *proto.UIItemSource {
	return &proto.UIItemSource{Source: &proto.UIItemSource_SoldBy{SoldBy: &proto.SoldBySource{NpcId: id, NpcName: name, ZoneId: zone, Faction: faction}}}
}

func checkSources(t *testing.T, db *WowDatabase, want map[int32][]*proto.UIItemSource) {
	t.Helper()
	for id, sources := range want {
		got := db.Items[id].GetSources()
		if !slices.EqualFunc(got, sources, func(a, b *proto.UIItemSource) bool { return googleProto.Equal(a, b) }) {
			t.Errorf("item %d sources = %v, want %v", id, got, sources)
		}
	}
	if len(db.Items) != len(want) {
		t.Errorf("got %d items, want %d", len(db.Items), len(want))
	}
}

func TestParseQuestieData(t *testing.T) {
	db, err := parseQuestieData(questieTestTOC(), questieTestItemMeta)
	if err != nil {
		t.Fatal(err)
	}
	checkSources(t, db, map[int32][]*proto.UIItemSource{
		100: {questSource(8561, "Conqueror's Crown", -15, proto.Faction_Unknown)},
		101: {
			vendorSource(18525, `G'eras "Badges, Badges"`, 3703, proto.Faction_Unknown),
			vendorSource(25977, "Yrma", 0, proto.Faction_Horde),
		},
		111: {
			questSource(9004, "Saving the Best for Last", 3456, proto.Faction_Alliance),
			questSource(9010, "Saving the Best for Last", -364, proto.Faction_Horde),
			questSource(9011, "Any Race", 0, proto.Faction_Unknown),
		},
	})
}

func TestParseQuestieDataRejectsMalformedData(t *testing.T) {
	toc := questieTestTOC()
	vendorsPart := "## X-Item-101-3-2: "
	for name, test := range map[string]struct{ toc, itemMeta string }{
		"missing chunk":      {strings.Replace(toc, vendorsPart, "## X-Item-101-3-9: ", 1), questieTestItemMeta},
		"bad base64":         {toc + "\n" + vendorsPart + "!", questieTestItemMeta},
		"truncated CBOR":     {toc + "\n" + questieTestQuestRewards + questieValue([]any{8561, 9999})[:4], questieTestItemMeta},
		"id is not a number": {toc + "\n" + questieTestQuestRewards + questieValue([]any{"8561"}), questieTestItemMeta},
		"name is a number":   {toc + "\n" + questieTestQuestRow + questieValue([]any{8561}), questieTestItemMeta},
		"quest with no name": {toc + "\n" + questieTestQuestRow + questieValue(map[any]any{2: -15}), questieTestItemMeta},
		"vendor with no row": {strings.Replace(toc, "## X-Npc-18525-S: ", "## X-Npc-18526-S: ", 1), questieTestItemMeta},
		"missing key":        {toc, strings.Replace(questieTestItemMeta, "['vendors'] = 3,", "", 1)},
		"no IDS":             {strings.Replace(toc, "## X-Npc-IDS: ", "## X-Npc-Ids: ", 1), questieTestItemMeta},
		"bad field index":    {toc, strings.Replace(questieTestItemMeta, "['name'] = 1,", "['name'] = 64,", 1)},
	} {
		if _, err := parseQuestieData(test.toc, test.itemMeta); err == nil {
			t.Errorf("%s: parsed without an error", name)
		}
	}
}

// An item keeps what it has, one the database lacks is not added, and a zone with no name is unknown.
func TestAppendQuestieSources(t *testing.T) {
	drop := &proto.UIItemSource{Source: &proto.UIItemSource_Drop{Drop: &proto.DropSource{NpcId: 1, ZoneId: 2017}}}
	db, questie := NewWowDatabase(), NewWowDatabase()
	db.Items[1] = &proto.UIItem{Id: 1, Sources: []*proto.UIItemSource{drop}}
	db.Items[2] = &proto.UIItem{Id: 2}
	db.Items[3] = &proto.UIItem{Id: 3, Sources: []*proto.UIItemSource{drop}}
	questie.Items[1] = &proto.UIItem{Id: 1, Sources: []*proto.UIItemSource{questSource(5, "In a zone", 1517, 0), vendorSource(18525, "G'eras", 3703, 0)}}
	questie.Items[2] = &proto.UIItem{Id: 2, Sources: []*proto.UIItemSource{questSource(6, "By theme", -364, 0), questSource(7, "Nowhere", 99999, 0)}}
	questie.Items[99] = &proto.UIItem{Id: 99, Sources: []*proto.UIItemSource{questSource(5, "In a zone", 1517, 0)}}

	AppendQuestieSources(db, questie, map[int32]string{1517: "Uldaman", 3703: "Shattrath City"})
	checkSources(t, db, map[int32][]*proto.UIItemSource{
		1: {drop, questSource(5, "In a zone", 1517, 0), vendorSource(18525, "G'eras", 3703, 0)},
		2: {questSource(6, "By theme", -364, 0), questSource(7, "Nowhere", 0, 0)},
		3: {drop},
	})
}

func TestAddSourceZonesAndNpcs(t *testing.T) {
	held := &proto.UIZone{Id: 1337, Name: "Held Uldaman", Expansion: proto.Expansion_ExpansionVanilla}
	db, from := NewWowDatabase(), NewWowDatabase()
	db.Zones[1337] = held
	from.Items[10] = &proto.UIItem{Id: 10, Sources: []*proto.UIItemSource{
		questSource(1, "", 1337, 0), questSource(2, "", 1517, 0), questSource(3, "", -364, 0), questSource(4, "", 0, 0),
		vendorSource(18525, "G'eras", 3703, 0),
		dropSource(5, "", 28, 0), dropSource(0, worldDropName, 0, 0),
	}}
	from.Enchants[trainersKey(1)] = &proto.UIEnchant{SpellId: 1, Sources: []*proto.UIItemSource{trainerSource(18753, "Johan Barnes", 3483, 0, 1)}}
	dropper := &proto.UINPC{Id: 5, Name: "Araj the Summoner", ZoneId: 28}
	AddSourceZonesAndNpcs(db, from, map[int32]*proto.UINPC{5: dropper, 6: {Id: 6}}, map[int32]string{28: "Western Plaguelands", 1337: "Uldaman", 1517: "Uldaman", 3703: "Shattrath City", 3483: "Hellfire Peninsula"})

	if db.Zones[1337] != held || held.Name != "Held Uldaman" {
		t.Errorf("zone 1337 = %v, want the held row unchanged", db.Zones[1337])
	}
	if len(db.Zones) != 5 || db.Zones[3483].GetName() != "Hellfire Peninsula" || db.Zones[1517].GetName() != "Uldaman" || db.Zones[3703].GetName() != "Shattrath City" ||
		db.Zones[28].GetName() != "Western Plaguelands" {
		t.Errorf("zones = %v, want the held row, Uldaman, Shattrath City, Western Plaguelands and Hellfire Peninsula", db.Zones)
	}
	if want := (&proto.UINPC{Id: 18525, Name: "G'eras", ZoneId: 3703}); len(db.Npcs) != 2 || db.Npcs[5] != dropper || !googleProto.Equal(db.Npcs[18525], want) {
		t.Errorf("npcs = %v, want %v and %v", db.Npcs, want, dropper)
	}
}

// What the source list of Upgrades counts on: the badge, Sunmote and reputation items, no side on a reputation both
// sides share, and a row for every zone and NPC a source names.
func TestCommittedSources(t *testing.T) {
	db := ReadDatabaseFromJson(tools.ReadFile("../../assets/database/db.json"))
	leftovers := ReadDatabaseFromJson(tools.ReadFile("../../assets/database/leftover_db.json"))

	sold := map[int32]int{}
	reps := map[proto.RepFaction]int{}
	for _, source := range []*WowDatabase{db, leftovers} {
		for _, item := range source.Items {
			for _, itemSource := range item.Sources {
				if quest := itemSource.GetQuest(); quest != nil && quest.ZoneId > 0 && db.Zones[quest.ZoneId].GetName() == "" {
					t.Errorf("item %d: quest %d names zone %d, which db.json has no name for", item.Id, quest.Id, quest.ZoneId)
				}
				if soldBy := itemSource.GetSoldBy(); soldBy != nil {
					sold[soldBy.NpcId]++
					if db.Zones[soldBy.ZoneId].GetName() == "" || db.Npcs[soldBy.NpcId].GetName() == "" {
						t.Errorf("item %d: db.json has no row for vendor %d or zone %d", item.Id, soldBy.NpcId, soldBy.ZoneId)
					}
				}
				if drop := itemSource.GetDrop(); drop != nil {
					if drop.ZoneId != 0 && db.Zones[drop.ZoneId].GetName() == "" || drop.NpcId != 0 && db.Npcs[drop.NpcId].GetName() == "" {
						t.Errorf("item %d: db.json has no row for NPC %d or zone %d", item.Id, drop.NpcId, drop.ZoneId)
					}
				}
				if rep := itemSource.GetRep(); rep != nil {
					if source == db {
						reps[rep.RepFactionId]++
					}
					var side proto.Faction
					switch rep.RepFactionId {
					case proto.RepFaction_RepFactionHonorHold, proto.RepFaction_RepFactionKurenai:
						side = proto.Faction_Alliance
					case proto.RepFaction_RepFactionThrallmar, proto.RepFaction_RepFactionTheMagHar:
						side = proto.Faction_Horde
					}
					if rep.FactionId != side {
						t.Errorf("item %d: %v has side %v, want %v", item.Id, rep.RepFactionId, rep.FactionId, side)
					}
				}
			}
		}
	}
	if sold[18525]+sold[27667] != 191 || sold[25977] != 28 {
		t.Errorf("items by vendor = %v, want 191 of G'eras 18525 and Anwehu 27667, and 28 of Yrma 25977", sold)
	}
	added := 0
	for _, faction := range []proto.RepFaction{
		proto.RepFaction_RepFactionTheAldor, proto.RepFaction_RepFactionTheScryers, proto.RepFaction_RepFactionTheShaTar,
		proto.RepFaction_RepFactionTheVioletEye, proto.RepFaction_RepFactionKeepersOfTime, proto.RepFaction_RepFactionScaleOfTheSands,
		proto.RepFaction_RepFactionLowerCity, proto.RepFaction_RepFactionShatariSkyguard, proto.RepFaction_RepFactionShatteredSunOffensive,
	} {
		added += reps[faction]
	}
	if added != 91 {
		t.Errorf("%d items of the nine reputations outside the Outland header, want 91: %v", added, reps)
	}
}

func TestCheckItemCount(t *testing.T) {
	file := filepath.Join(t.TempDir(), "sources.json")
	db := NewWowDatabase()
	if err := checkItemCount(file, db); err != nil {
		t.Errorf("with no file to compare with: %v", err)
	}
	if err := checkItemCount(filepath.Dir(file), db); err == nil {
		t.Error("a file that cannot be read passes")
	}
}
