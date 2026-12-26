package database

import (
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools"
	googleProto "google.golang.org/protobuf/proto"
)

const attTestNames = `
_.HeaderConstants = {
	VENDORS = -375,
	DROPS = -71,
	QUESTS = -309,
	COMMON_VENDOR_ITEMS = -901,
	RARES = -902,
	TREASURES = -903,
	WORLD_BOSSES = -904,
	COMMON_BOSS_DROPS = -905,
	ACHIEVEMENTS = -906,
	FACTIONS = -907,
	FLIGHT_PATHS = -908,
	PROFESSIONS = -909,
	EXPLORATION = -910,
	ZONE_DROPS = -400,
	WORLD_DROPS = -399,
	PVP = -303,
};
local HeaderStrings = {
	[-247] = "Gladiator: Season 1",
	[-248] = "Merciless Gladiator: Season 2",
};
local ObjectNames = {
	[184465] = "Cache of the Legion",
} _.ObjectNames = ObjectNames
`

func attTestCategory(name, entries string) string {
	return `local appName, _ = ...
_.AddEventHandler("OnBuildDataCache", function(categories)
local h,i,n=_.CreateCustomHeader,_.CreateItem,_.CreateNPC;
categories.` + name + `=
` + entries + `;
end);`
}

// NPCs 18525, 25977 and 26300 and quests 9004 and 9010 have a row in the QuestieDB test data, and NPC 14354 has none.
func attTestFiles() map[string]string {
	return map[string]string{
		attNamesFile: attTestNames,
		"PVP": attTestCategory("PVP", `h(-303,{pvp=1,g={
			x(1,{h(-210,{g={
				h(-3,{r=2,g={s(1,101,{cost={{"i",20560,30}}}),i(102)}}),
				h(-4,{r=1,g={s(2,128,{pvp=1})}})}})}),
			x(2,{g={
				h(-299,{g={i(104,{r=2})}}),
				h(-247,{g={n(20278,{g={s(3,105,{cost=1})}})}}),
				h(-248,{awp=20100,g={h(-296,{g={i(106,{r=1}),i(107,{u=2,rwp=20503}),i(129,{u=2,rwp=20504})}})}})}})}})`),
		"Holidays": attTestCategory("Holidays", `h(-50,{g={n(25740,{g={i(108)}}),n(23872,{g={i(127)}})}})`),
		"Instances": attTestCategory("Instances", `x(2,{g={inst(749,{savedInstanceID=550,g={
			h(-375,{n(18525,{g={i(109,{cost={{"i",29434,10}}}),i(105,{cost=5})}})}),
			d(1,{e(733,{npcID=26300,g={i(110,{g={i(111)}}),i(112,{u=1})}})}),
			d(2,{e(733,{npcID=26300,g={i(110)}})}),
			d(102,{o(184465,{g={i(113)}}),r(27984,{cr=26300,itemID=130,requireSkill=333})}),
			flt(200,{crs={26300},g={r(25074,{itemID=133,requireSkill=333})}}),
			h(-400,{g={i(114),i(115,{crs={18525,26300}})}})}})}})`),
		"WorldDrops": attTestCategory("WorldDrops", `h(-399,{g={flt(4,{g={i(116,{OnUpdate=function(t) if t then t.g = {}; end end}),
			i(117,{crs={18525,25977,26300,1,2,3}})}})}})`),
		"WorldEvents": attTestCategory("WorldEvents", `h(-51,{g={i(118)}})`),
		"Zones": attTestCategory("Zones", `m(1945,{g={
			m(1944,{g={
				h(-375,{n(25977,{r=1,g={i(119)}}),n(14354,{g={i(120)}})}),
				h(-309,{q(9004,_.ResolveQuestData({qgs={18525},g={i(121),qo(1,{g={i(122)}})}})),q(9010,{r=1,g={i(121)}})}),
				n(25977,{g={i(123)}}),
				prof(333,{n(18525,{r=2,g={r(33996,{requireSkill=333}),h(-901,{g={r(27899,{requireSkill=333})}}),r(29550,{requireSkill=164})}}),
					n(14354,{g={r(27899,{requireSkill=333})}})}),
				h(-375,{n(18525,{g={r(27960,{itemID=131,requireSkill=333}),r(29551,{itemID=132,requireSkill=164})}})}),
				h(-400,{g={i(124),i(117,{crs={25977}})}})}}),
			h(-400,{g={i(126,{crs={18525,1,2,3,4,5}})}}),
			h(-375,{n(12784,{r=1,g={i(125,{cost=1})}})})}})`),
	}
}

const attTestHolidayBoss = "\n## X-Npc-23872-S: "

func attTestDatabase(t *testing.T, files map[string]string) *WowDatabase {
	t.Helper()
	att, err := parseAllTheThings(files)
	if err != nil {
		t.Fatal(err)
	}
	questie, err := newQuestieReader(questieTestTOC()+attTestHolidayBoss+questieValue([]any{"Coren Direbrew", nil, questieShadowforgeCity, nil}), questieTestItemMeta, questieTestQuestMeta, questieTestNpcMeta)
	if err != nil {
		t.Fatal(err)
	}
	db, err := att.database(questie)
	if err != nil {
		t.Fatal(err)
	}
	return db
}

func dropSource(npc int32, name string, zone int32, difficulty proto.DungeonDifficulty) *proto.UIItemSource {
	return &proto.UIItemSource{Source: &proto.UIItemSource_Drop{Drop: &proto.DropSource{NpcId: npc, OtherName: name, ZoneId: zone, Difficulty: difficulty}}}
}

func pvpSource(honorGear bool, season int32, side proto.Faction) *proto.UIItemSource {
	return &proto.UIItemSource{Source: &proto.UIItemSource_Pvp{Pvp: &proto.PvpSource{HonorGear: honorGear, Season: season, Faction: side}}}
}

func TestAllTheThingsSources(t *testing.T) {
	const (
		normal = proto.DungeonDifficulty_DifficultyNormal
		heroic = proto.DungeonDifficulty_DifficultyHeroic
		none   = proto.DungeonDifficulty_DifficultyUnknown
	)
	geras := `G'eras "Badges, Badges"`
	db := attTestDatabase(t, attTestFiles())
	checkSources(t, db, map[int32][]*proto.UIItemSource{
		101: {pvpSource(false, 0, proto.Faction_Alliance)}, // Level 60 gear, with no vendor. QuestieDB lists none for 102 beside it.
		128: {pvpSource(false, 0, proto.Faction_Horde)},
		104: {pvpSource(true, 0, proto.Faction_Alliance)},
		105: {pvpSource(true, 1, proto.Faction_Unknown)}, // Not from the vendor in the raid.
		106: {pvpSource(true, 2, proto.Faction_Horde)},
		129: {pvpSource(true, 2, proto.Faction_Unknown)}, // Gone since a later phase.
		109: {vendorSource(18525, geras, 3703, proto.Faction_Unknown)},
		110: {dropSource(26300, "", 3845, normal), dropSource(26300, "", 3845, heroic)},
		113: {dropSource(0, "Cache of the Legion", 3845, normal), dropSource(0, "Cache of the Legion", 3845, heroic)},
		114: {dropSource(0, multipleNpcsName, 3845, normal)},
		115: {dropSource(18525, "", 3845, normal), dropSource(26300, "", 3845, normal)},
		116: {dropSource(0, worldDropName, 0, none)},
		117: {dropSource(0, worldDropName, 0, none)}, // Too many mobs to list, in more than one zone.
		126: {dropSource(0, multipleNpcsName, 3703, none)},
		127: {dropSource(23872, "", 1584, none)},                      // A holiday boss, not the dungeon's own.
		119: {vendorSource(25977, "Yrma", 3483, proto.Faction_Horde)}, // QuestieDB has no zone for her.
		121: {
			questSource(9004, "Saving the Best for Last", 3456, proto.Faction_Alliance),
			questSource(9010, "Saving the Best for Last", -364, proto.Faction_Horde),
		},
		123: {dropSource(25977, "", 3483, none)},
		124: {dropSource(0, multipleNpcsName, 3483, none)},
		125: {pvpSource(false, 0, proto.Faction_Horde)}, // Rank gear a quartermaster sells.
		130: {dropSource(26300, "", 3845, normal), dropSource(26300, "", 3845, heroic)},
		133: {dropSource(26300, "", 3845, normal)},
		131: {vendorSource(18525, geras, 3703, proto.Faction_Unknown)}, // A formula. The plans 132 are another profession's.
	})
	trainers := map[int32][]*proto.UIItemSource{}
	for _, enchant := range db.Enchants {
		trainers[enchant.SpellId] = enchant.Sources
	}
	if want := map[int32][]*proto.UIItemSource{
		33996: {trainerSource(18525, geras, 3703, proto.Faction_Alliance, 33996)},
		27899: {trainerSource(18525, geras, 3703, proto.Faction_Alliance, 27899)}, // QuestieDB has no row for the second.
	}; !reflect.DeepEqual(trainers, want) {
		t.Errorf("trainers %v, want %v", trainers, want)
	}
	if got, want := slices.Sorted(maps.Keys(db.Npcs)), []int32{18525, 23872, 25977, 26300}; !slices.Equal(got, want) {
		t.Errorf("NPCs %v, want the dropping %v", got, want)
	}
}

func TestParseAllTheThingsRefusesFilesItCannotRead(t *testing.T) {
	for name, change := range map[string]func(files map[string]string){
		"unclosed table":        func(files map[string]string) { files["PVP"] = "categories.PVP=h(-303,{" },
		"missing category":      func(files map[string]string) { files["Zones"] = "categories.Other={}" },
		"instance with no zone": func(files map[string]string) { files["Instances"] = "categories.Instances={inst(1,{g={i(1)}})}" },
		"no season headers": func(files map[string]string) {
			files[attNamesFile] = strings.ReplaceAll(files[attNamesFile], ": Season", "")
		},
	} {
		files := attTestFiles()
		change(files)
		if _, err := parseAllTheThings(files); err == nil {
			t.Errorf("%s: read without an error", name)
		}
	}
}

func TestParseLuaAssignmentsRefusesAnUnclosedFile(t *testing.T) {
	for _, src := range []string{"a=n(1, {", `a=n("b`, "a=n(1, { b = [[x })", "a=n(1 2"} {
		if values, err := parseLuaAssignments(src); err == nil {
			t.Errorf("%q: read %v without an error", src, values)
		}
	}
}

func TestFillAllTheThingsSources(t *testing.T) {
	world := []*proto.UIItemSource{dropSource(0, worldDropName, 0, 0)}
	crafted := []*proto.UIItemSource{{Source: &proto.UIItemSource_Crafted{Crafted: &proto.CraftedSource{SpellId: 1}}}}
	db := NewWowDatabase()
	db.Items[1] = &proto.UIItem{Id: 1, Name: "Bloodrazor"}
	db.Items[2] = &proto.UIItem{Id: 2, Name: "Crafted Sword", Sources: crafted}
	db.Items[3] = &proto.UIItem{Id: 3, Name: "Merciless Gladiator's Slicer"}
	db.Items[4] = &proto.UIItem{Id: 4, Name: "Veteran's Plate Belt"}
	listed := NewWowDatabase()
	listed.Items[1] = &proto.UIItem{Id: 1, Sources: world}
	listed.Items[2] = &proto.UIItem{Id: 2, Sources: world}
	listed.Items[3] = &proto.UIItem{Id: 3, Sources: []*proto.UIItemSource{pvpSource(true, 2, 0)}}
	listed.Items[4] = &proto.UIItem{Id: 4, Sources: []*proto.UIItemSource{pvpSource(true, 2, 0)}}
	listed.Items[5] = &proto.UIItem{Id: 5, Sources: world}
	FillAllTheThingsSources(db, listed)
	for id, want := range map[int32][]*proto.UIItemSource{1: world, 2: crafted, 3: {pvpSource(false, 2, 0)}, 4: {pvpSource(true, 2, 0)}} {
		if !reflect.DeepEqual(db.Items[id].Sources, want) {
			t.Errorf("%s = %v, want %v", db.Items[id].Name, db.Items[id].Sources, want)
		}
	}
	if len(db.Items) != 4 {
		t.Errorf("got %d items, want the 4 the database has", len(db.Items))
	}
}

// AllTheThings gives the season by its header, so a piece named for another season is one of the two read wrong.
func TestCommittedPvpSources(t *testing.T) {
	db := ReadDatabaseFromJson(tools.ReadFile("../../assets/database/db.json"))
	type season struct {
		arena, honor string
		pieces       int
	}
	seasons := []season{
		{"Gladiator's ", "", 0}, {"Merciless Gladiator's ", "Veteran's ", 0}, {"Vengeful Gladiator's ", "Vindicator's ", 0}, {"Brutal Gladiator's ", "Guardian's ", 0},
	}
	// Blade of Alacrity and Swift Judgement, which AllTheThings does not list.
	unlisted := map[int32]bool{37739: true, 37740: true}
	for _, item := range db.Items {
		if len(item.Sources) == 0 && !unlisted[item.Id] && slices.ContainsFunc(seasons, func(season season) bool {
			return strings.HasPrefix(item.Name, season.arena) || season.honor != "" && strings.HasPrefix(item.Name, season.honor)
		}) {
			t.Errorf("%s (%d) has no source", item.Name, item.Id)
		}
		for _, source := range item.Sources {
			pvp := source.GetPvp()
			if pvp == nil {
				continue
			}
			if !pvp.HonorGear && pvp.Season == 0 && pvp.Faction == proto.Faction_Unknown {
				t.Errorf("%s (%d): level 60 rank gear for no side", item.Name, item.Id)
			}
			for i, season := range seasons {
				arena := strings.HasPrefix(item.Name, season.arena)
				honor := season.honor != "" && strings.HasPrefix(item.Name, season.honor)
				if !arena && !honor {
					continue
				}
				seasons[i].pieces++
				if want := (&proto.PvpSource{HonorGear: honor, Season: int32(i + 1)}); !googleProto.Equal(pvp, want) {
					t.Errorf("%s (%d) = %v, want %v", item.Name, item.Id, pvp, want)
				}
			}
		}
	}
	for i, season := range seasons {
		if season.pieces < 100 {
			t.Errorf("season %d has %d pieces, want over 100", i+1, season.pieces)
		}
	}
}

func TestRenamedAllTheThingsHeaderFails(t *testing.T) {
	files := attTestFiles()
	files[attNamesFile] = strings.Replace(files[attNamesFile], "VENDORS =", "MERCHANTS =", 1)
	if _, err := parseAllTheThings(files); err == nil || !strings.Contains(err.Error(), "VENDORS") {
		t.Fatalf("got error %v, want the header that is missing", err)
	}
}
