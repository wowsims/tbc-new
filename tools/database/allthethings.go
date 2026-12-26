package database

import (
	"cmp"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/proto"
)

// AllTheThings (github.com/ATTWoWAddon/AllTheThings, MIT) keeps the source of every collectible item by hand.
// sourceVersions pins the commit. These are the files its own parser writes for the TBC game: what TBC does not have is
// left out or marked, where the database they are written from holds every version of the game behind preprocessor
// comments and helper functions.
const (
	allTheThingsURL = "https://github.com/ATTWoWAddon/AllTheThings"
	allTheThingsDir = "db/TBC"
	attNamesFile    = "NameDB.lua"
)

// The categories that hold sources, PVP first because an item it lists takes no source from the rest. Of the others,
// Craftables repeats the game files' recipes, NeverImplemented, Unsorted and the Hidden files list what no player can
// get, and the remaining ones hold no gear.
var attCategories = []string{"PVP", "Holidays", "Instances", "WorldDrops", "WorldEvents", "Zones"}

// The files parseAllTheThings reads at a commit, by name without the ".lua" of a category.
func readAllTheThingsFiles(commit string) (map[string]string, error) {
	dir, err := os.MkdirTemp("", "allthethings")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	paths := map[string]string{attNamesFile: allTheThingsDir + "/" + attNamesFile}
	for _, category := range attCategories {
		paths[category] = allTheThingsDir + "/Categories/" + category + ".lua"
	}
	sparse := []string{"sparse-checkout", "set", "--no-cone"}
	for _, name := range slices.Sorted(maps.Keys(paths)) {
		sparse = append(sparse, "/"+paths[name])
	}
	for _, args := range [][]string{
		{"init", "-q"},
		{"remote", "add", "origin", allTheThingsURL},
		sparse,
		{"fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit},
		{"checkout", "-q", "FETCH_HEAD"},
	} {
		if err := runGit(append([]string{"-C", dir}, args...)...); err != nil {
			return nil, err
		}
	}
	files := map[string]string{}
	for name, path := range paths {
		data, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(path)))
		if err != nil {
			return nil, err
		}
		files[name] = string(data)
	}
	return files, nil
}

func runGit(args ...string) error {
	_, err := exec.Command("git", args...).Output()
	if exit, ok := err.(*exec.ExitError); ok {
		return fmt.Errorf("git %s: %w: %s", strings.Join(args, " "), err, strings.TrimSpace(string(exit.Stderr)))
	}
	return err
}

// What an entry's NPCs do with the items below them, from the header above them.
type attRole int

const (
	attDrops attRole = iota
	attSells
	attNone // Neither: quest givers, trainers, flight masters.
)

var attHeaderRoles = map[string]attRole{
	"VENDORS": attSells, "COMMON_VENDOR_ITEMS": attSells,
	"DROPS": attDrops, "RARES": attDrops, "TREASURES": attDrops, "WORLD_BOSSES": attDrops, "ZONE_DROPS": attDrops, "COMMON_BOSS_DROPS": attDrops,
	"QUESTS": attNone, "ACHIEVEMENTS": attNone, "FACTIONS": attNone, "FLIGHT_PATHS": attNone, "PROFESSIONS": attNone, "EXPLORATION": attNone,
}

// Items below these headers drop from the zone's mobs.
var attZoneDropHeaders = map[string]bool{"ZONE_DROPS": true, "COMMON_BOSS_DROPS": true}

// AllTheThings' zone of an instance is the one the game shows on the screen. These have none there, or one that is not
// the zone AtlasLoot's drops name.
var attInstanceZones = map[int32]int32{
	76:  1977, // Zul'Gurub
	230: 2557, // Dire Maul
	231: 721,  // Gnomeregan
	237: 1477, // The Temple of Atal'Hakkar
	241: 1176, // Zul'Farrak
	249: 4131, // Magisters' Terrace
	250: 3792, // Mana-Tombs
	254: 3848, // The Arcatraz
	745: 3457, // Karazhan
	746: 3923, // Gruul's Lair
	749: 3845, // Tempest Keep
	751: 3959, // Black Temple
}

// The zones of Outland and of the Isle of Quel'Danas by AllTheThings' map, for the vendors, mobs and objects QuestieDB
// has no zone for.
var attMapZones = map[int32]int32{
	1944: 3483, // Hellfire Peninsula
	1946: 3521, // Zangarmarsh
	1948: 3520, // Shadowmoon Valley
	1949: 3522, // Blade's Edge Mountains
	1951: 3518, // Nagrand
	1952: 3519, // Terokkar Forest
	1953: 3523, // Netherstorm
	1955: 3703, // Shattrath City
	1957: 4080, // Isle of Quel'Danas
}

// The dungeons of the holiday bosses. QuestieDB has no zone for the first two. They stand there during their holiday
// alone and drop gear for level 70, so their drops take no difficulty, which would count them as the dungeon's own.
var attHolidayBosses = map[int32]int32{
	23682: 796,  // Headless Horseman, in the Scarlet Monastery
	25740: 3717, // Ahune, in the Slave Pens
	23872: 1584, // Coren Direbrew, in Blackrock Depths
}

// The quartermasters of the original rank gear. AllTheThings lists the part of it no title is needed for under them, not
// under PvP.
var attRankQuartermasters = map[int32]bool{
	12781: true, // Master Sergeant Biggins
	12784: true, // Lieutenant Jackspring
	12785: true, // Sergeant Major Clate
	12792: true, // Lady Palanseer
	12799: true, // Sergeant Ba'sha
	12805: true, // Officer Areyn
	14581: true, // Sergeant Thunderhorn
}

const (
	attBurningCrusade = "2" // The id of an expansion header, x(2, {...}).
	attWorldDrops     = "WORLD_DROPS"
	attPVP            = "PVP"
	attHeroic         = "2" // The ids of a difficulty header, d(2, {...}).
	attBothModes      = "102"

	attEnchanting = 333 // The skill line of Enchanting, which a recipe requires (requireSkill).

	attRemoved = "2"
	// 2.5.4, the last patch of TBC Classic's first run. TBC Anniversary, which starts at 2.5.5, still has what it took
	// out: players wear the Veteran's rings and pendants in its logs.
	attLastPatchBefore = 20504
)

// The marks (u) of what no player gets by playing: never implemented, removed from the game, sold for real money.
var attUnobtainable = map[string]bool{"1": true, "2": true, "3": true}

// The sides an entry is open to (r), when it is not open to both.
var attSides = map[string]proto.Faction{"1": proto.Faction_Horde, "2": proto.Faction_Alliance}

// The season 1 honor pieces each side has its own copy of. AllTheThings gives their side in a comment alone.
var attItemSides = map[int32]proto.Faction{
	24551: proto.Faction_Horde,    // Talisman of the Horde
	25829: proto.Faction_Alliance, // Talisman of the Alliance
	28377: proto.Faction_Horde,    // Sergeant's Heavy Cloak
	28378: proto.Faction_Horde,    // Sergeant's Heavy Cape
	28379: proto.Faction_Alliance, // Sergeant's Heavy Cape
	28380: proto.Faction_Alliance, // Sergeant's Heavy Cloak
}

type attContext struct {
	kind         string  // The function that made the entry: "n" an NPC, "e" an encounter, "o" an object, "q" a quest.
	id           int32   // The entry's.
	creatures    []int32 // The NPCs of the entry or of the header, which drop or sell what is below.
	role         attRole
	zoneDrops    bool
	worldDrops   bool
	pvp          bool
	tbc          bool
	season       int32
	side         proto.Faction
	zone         int32 // An instance's or a map's of attMapZones.
	difficulties []proto.DungeonDifficulty
	inItem       bool  // Inside a container, or what another item turns into.
	npc          int32 // The NPC the entry is below, through the headers that sort what it teaches.
}

type attDrop struct {
	npc        int32
	name       string // The object, or the zone's or the world's mobs. Empty for an NPC.
	zone       int32
	difficulty proto.DungeonDifficulty // Unknown outside the instances.
}

type attVendor struct {
	side proto.Faction
	zone int32
}

// What the files list for one item.
type attItem struct {
	drops   map[attDrop]bool
	vendors map[int32]attVendor
	quests  map[int32]proto.Faction // The side each is open to.
	pvp     *proto.PvpSource
}

type attReader struct {
	items         map[int32]*attItem
	trainers      map[int32]map[int32]proto.Faction // By spell, the NPCs that teach it and the side each is open to.
	headers       map[int32]string                  // The names of the headers, from HeaderConstants.
	seasons       map[int32]int32                   // The arena season of each season's header.
	objects       map[string]luaValue
	instanceZones map[int32]bool
}

// A season's header, as in: [-248] = "Merciless Gladiator: Season 2",
var attSeasonHeader = regexp.MustCompile(`\[(-\d+)\] = "(?:\w+ )?Gladiator: Season (\d+)"`)

func parseAllTheThings(files map[string]string) (*attReader, error) {
	names, err := parseLuaAssignments(files[attNamesFile])
	if err != nil {
		return nil, fmt.Errorf("%s: %w", attNamesFile, err)
	}
	r := &attReader{
		items:         map[int32]*attItem{},
		trainers:      map[int32]map[int32]proto.Faction{},
		headers:       map[int32]string{},
		seasons:       map[int32]int32{},
		objects:       names["ObjectNames"].fields,
		instanceZones: map[int32]bool{},
	}
	for name, id := range names["_.HeaderConstants"].fields {
		r.headers[luaID(id)] = name
	}
	for _, match := range attSeasonHeader.FindAllStringSubmatch(files[attNamesFile], -1) {
		r.seasons[atoi32(match[1])] = atoi32(match[2])
	}
	if len(r.headers) == 0 || len(r.objects) == 0 || len(r.seasons) == 0 {
		return nil, fmt.Errorf("%s: %d headers, %d objects and %d arena seasons", attNamesFile, len(r.headers), len(r.objects), len(r.seasons))
	}
	// A renamed header would leave its items to the header above it: a vendor's goods would read as drops.
	known := slices.Collect(maps.Values(r.headers))
	for _, name := range slices.Concat(slices.Sorted(maps.Keys(attHeaderRoles)), []string{attWorldDrops, attPVP}) {
		if !slices.Contains(known, name) {
			return nil, fmt.Errorf("%s: no header %s", attNamesFile, name)
		}
	}
	for _, category := range attCategories {
		values, err := parseLuaAssignments(files[category])
		if err != nil {
			return nil, fmt.Errorf("%s: %w", category, err)
		}
		value, ok := values["categories."+category]
		if !ok {
			return nil, fmt.Errorf("%s: no categories.%s", category, category)
		}
		if err := r.walk(value, attContext{}); err != nil {
			return nil, fmt.Errorf("%s: %w", category, err)
		}
	}
	return r, nil
}

func atoi32(text string) int32 {
	number, _ := strconv.ParseInt(text, 10, 32)
	return int32(number)
}

// The number a value holds, 0 for any other value.
func luaID(value luaValue) int32 {
	if value.kind != luaNumber {
		return 0
	}
	return atoi32(value.text)
}

// The creatures a table names, in the order it does.
func attCreatures(table luaValue) []int32 {
	var ids []int32
	for _, field := range []string{"npcID", "cr", "crs"} {
		value := table.fields[field]
		for _, creature := range append([]luaValue{value}, value.list...) {
			if id := luaID(creature); id > 0 && !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	}
	return ids
}

func (r *attReader) walk(value luaValue, ctx attContext) error {
	switch value.kind {
	case luaTable:
		return r.walkChildren(value, ctx)
	case luaCall:
	default:
		return nil
	}

	// s(sourceID, itemID, {...}) is an item with an appearance. Any other entry is i(id, {...}).
	args := value.list
	if value.text == "s" && len(args) > 0 {
		args = args[1:]
	}
	if len(args) == 0 {
		return nil
	}
	id := luaID(args[0])
	table := args[len(args)-1]
	if table.kind == luaCall && table.text == "_.ResolveQuestData" && len(table.list) > 0 {
		table = table.list[0]
	}
	// What that patch or a later phase took out of the game is or was there in TBC Anniversary.
	mark := table.fields["u"].text
	if attUnobtainable[mark] && !(mark == attRemoved && luaID(table.fields["rwp"]) >= attLastPatchBefore) {
		return nil
	}
	if side, ok := attSides[table.fields["r"].text]; ok {
		ctx.side = side
	}

	switch value.text {
	case "h":
		name := r.headers[id]
		ctx.kind, ctx.id, ctx.creatures = "", 0, attCreatures(table)
		ctx.zoneDrops = attZoneDropHeaders[name]
		ctx.worldDrops = ctx.worldDrops || name == attWorldDrops
		ctx.pvp = ctx.pvp || name == attPVP
		if role, ok := attHeaderRoles[name]; ok {
			ctx.role = role
		}
		if season, ok := r.seasons[id]; ok {
			ctx.season = season
		}
	case "flt":
		if creatures := attCreatures(table); len(creatures) > 0 {
			ctx.creatures = creatures
		}
	case "x":
		ctx.tbc = args[0].text == attBurningCrusade
	case "m":
		ctx.zone = cmp.Or(attMapZones[id], ctx.zone)
	case "inst":
		zone, ok := attInstanceZones[id]
		if !ok {
			zone = luaID(table.fields["zoneTextAreaID"])
		}
		if zone == 0 {
			return fmt.Errorf("instance %d has no zone: add it to attInstanceZones", id)
		}
		r.instanceZones[zone] = true
		ctx.zone, ctx.difficulties = zone, []proto.DungeonDifficulty{proto.DungeonDifficulty_DifficultyNormal}
	case "d":
		switch args[0].text {
		case attHeroic:
			ctx.difficulties = []proto.DungeonDifficulty{proto.DungeonDifficulty_DifficultyHeroic}
		case attBothModes:
			ctx.difficulties = []proto.DungeonDifficulty{proto.DungeonDifficulty_DifficultyNormal, proto.DungeonDifficulty_DifficultyHeroic}
		}
	case "n", "e", "o", "q":
		ctx.kind, ctx.id, ctx.creatures = value.text, id, attCreatures(table)
		ctx.npc = 0
		if value.text == "n" {
			ctx.creatures, ctx.npc = []int32{id}, id
		}
	case "qo": // A quest's objective holds the items the quest asks for.
		return nil
	case "i", "s":
		r.addItem(id, table, ctx)
		ctx.inItem = true
	case "r": // r(spellID, {itemID=...}) is a recipe and r(spellID, {...}) what a trainer teaches. Enchants alone show either.
		if luaID(table.fields["requireSkill"]) != attEnchanting {
			return nil
		}
		if recipe := luaID(table.fields["itemID"]); recipe != 0 {
			r.addItem(recipe, table, ctx)
			ctx.inItem = true
		} else if ctx.npc != 0 {
			if r.trainers[id] == nil {
				r.trainers[id] = map[int32]proto.Faction{}
			}
			r.trainers[id][ctx.npc] = ctx.side
		}
	}
	return r.walkChildren(table, ctx)
}

func (r *attReader) walkChildren(table luaValue, ctx attContext) error {
	for _, child := range append(slices.Clip(table.list), table.fields["g"]) {
		if err := r.walk(child, ctx); err != nil {
			return err
		}
	}
	return nil
}

func (r *attReader) addItem(id int32, table luaValue, ctx attContext) {
	item := r.items[id]
	if item == nil {
		item = &attItem{drops: map[attDrop]bool{}, vendors: map[int32]attVendor{}, quests: map[int32]proto.Faction{}}
	}
	drop := func(drop attDrop) {
		if len(ctx.difficulties) == 0 {
			item.drops[drop] = true
		}
		for _, difficulty := range ctx.difficulties {
			drop.difficulty = difficulty
			item.drops[drop] = true
		}
	}
	creatures := attCreatures(table)
	if len(creatures) == 0 {
		creatures = ctx.creatures
	}
	_, bought := table.fields["cost"]
	sold := ctx.role == attSells || bought

	rankGear := sold && attRankQuartermasters[ctx.id]
	switch {
	case ctx.inItem:
	case item.pvp == nil && (ctx.pvp || rankGear):
		item.pvp = &proto.PvpSource{HonorGear: ctx.tbc, Season: ctx.season, Faction: cmp.Or(attItemSides[id], ctx.side)}
	case item.pvp != nil && !ctx.pvp:
		return
	}
	switch {
	case rankGear:
	case ctx.kind == "q":
		item.quests[ctx.id] = ctx.side
	case ctx.inItem || ctx.role == attNone:
	case sold && ctx.kind == "n":
		item.vendors[ctx.id] = attVendor{side: ctx.side, zone: ctx.zone}
	case sold:
	case ctx.kind == "o":
		if name := r.objects[strconv.Itoa(int(ctx.id))].text; name != "" && ctx.zone != 0 {
			drop(attDrop{name: name, zone: ctx.zone})
		}
	case len(creatures) > 0:
		for _, npc := range creatures {
			drop(attDrop{npc: npc, zone: ctx.zone})
		}
	case ctx.zoneDrops && ctx.zone != 0:
		drop(attDrop{name: multipleNpcsName, zone: ctx.zone})
	case ctx.worldDrops:
		drop(attDrop{name: worldDropName})
	}
	if item.pvp != nil || len(item.quests)+len(item.vendors)+len(item.drops) > 0 {
		r.items[id] = item
	}
}

// An item with more dropping NPCs than this takes one source in their place, since a list can run to dozens of mobs: a
// world drop, or for up to this many instances one source each.
const (
	maxListedDrops   = 5
	worldDropName    = "World Drop"
	multipleNpcsName = "Multiple NPCs"
)

// The sources of every item, with the NPCs of the listed drops in Npcs, and the trainers of each enchanting spell as an
// enchant under trainersKey. AllTheThings' TBC files name no NPC and no quest, so those come from QuestieDB with the
// zone, and what it has no row for is left out. All PvP gear of level 70 is marked as honor gear here:
// FillAllTheThingsSources has the names that tell the arena gear.
func (r *attReader) database(questie *questieReader) (*WowDatabase, error) {
	db := NewWowDatabase()
	for id, item := range r.items {
		var sources []*proto.UIItemSource
		unsold, err := questie.unsold(int(id))
		if err != nil {
			return nil, err
		}
		// Patch 1.11 replaced the first rank armor sets, and AllTheThings still lists the Horde's.
		if item.pvp != nil && !unsold {
			sources = append(sources, &proto.UIItemSource{Source: &proto.UIItemSource_Pvp{Pvp: item.pvp}})
		}
		for _, questID := range slices.Sorted(maps.Keys(item.quests)) {
			source, err := questie.questSource(int(questID))
			if err != nil {
				return nil, err
			}
			if source != nil {
				quest := source.GetQuest()
				quest.Faction = cmp.Or(quest.Faction, item.quests[questID])
				sources = append(sources, source)
			}
		}
		for _, npcID := range slices.Sorted(maps.Keys(item.vendors)) {
			source, err := questie.vendorSource(int(npcID))
			if err != nil {
				return nil, err
			}
			if source != nil {
				vendor := source.GetSoldBy()
				vendor.Faction = cmp.Or(vendor.Faction, item.vendors[npcID].side)
				vendor.ZoneId = cmp.Or(vendor.ZoneId, item.vendors[npcID].zone)
				if vendor.ZoneId != 0 {
					sources = append(sources, source)
				}
			}
		}
		drops, err := r.dropSources(db, questie, item.drops)
		if err != nil {
			return nil, err
		}
		if sources = append(sources, drops...); len(sources) > 0 {
			db.Items[id] = &proto.UIItem{Id: id, Sources: sources}
		}
	}
	for spellID, trainers := range r.trainers {
		enchant := &proto.UIEnchant{SpellId: spellID}
		for _, npcID := range slices.Sorted(maps.Keys(trainers)) {
			npc, side, err := questie.readNpc(int(npcID))
			if err != nil {
				return nil, err
			}
			if npc == nil {
				continue
			}
			enchant.Sources = append(enchant.Sources, &proto.UIItemSource{Source: &proto.UIItemSource_Trainer{Trainer: &proto.TrainerSource{
				NpcId: npc.Id, NpcName: npc.Name, ZoneId: npc.ZoneId, Faction: cmp.Or(side, trainers[npcID]), SpellId: spellID,
			}}})
		}
		if len(enchant.Sources) > 0 {
			db.Enchants[trainersKey(spellID)] = enchant
		}
	}
	return db, nil
}

func (r *attReader) dropSources(db *WowDatabase, questie *questieReader, drops map[attDrop]bool) ([]*proto.UIItemSource, error) {
	order := func(a, b attDrop) int {
		return cmp.Or(cmp.Compare(a.zone, b.zone), cmp.Compare(a.difficulty, b.difficulty), cmp.Compare(a.npc, b.npc), cmp.Compare(a.name, b.name))
	}
	npcs := map[int32]bool{}
	var placed []attDrop
	for _, drop := range slices.SortedFunc(maps.Keys(drops), order) {
		if drop.npc != 0 {
			npcs[drop.npc] = true
			npc, _, err := questie.readNpc(int(drop.npc))
			if err != nil {
				return nil, err
			}
			if npc == nil || npc.Name == "" {
				continue
			}
			if drop.difficulty == proto.DungeonDifficulty_DifficultyUnknown {
				drop.zone = cmp.Or(npc.ZoneId, drop.zone, attHolidayBosses[drop.npc])
			}
			if drop.zone == 0 {
				continue
			}
			npc.ZoneId = drop.zone
			db.Npcs[drop.npc] = npc
		}
		if drop.difficulty == 0 && r.instanceZones[drop.zone] && attHolidayBosses[drop.npc] == 0 {
			drop.difficulty = proto.DungeonDifficulty_DifficultyNormal
		}
		placed = append(placed, drop)
	}
	if len(npcs) > maxListedDrops {
		mobs := map[attDrop]bool{}
		for _, drop := range placed {
			if drop.npc != 0 {
				drop.npc, drop.name = 0, multipleNpcsName
			}
			mobs[drop] = true
		}
		zones, inWorld := map[int32]bool{}, false
		for drop := range mobs {
			zones[drop.zone] = true
			inWorld = inWorld || !r.instanceZones[drop.zone]
		}
		if len(zones) > 1 && (inWorld || len(zones) > maxListedDrops) {
			mobs = map[attDrop]bool{{name: worldDropName}: true}
		}
		placed = slices.SortedFunc(maps.Keys(mobs), order)
	}
	var sources []*proto.UIItemSource
	for _, drop := range placed {
		sources = append(sources, &proto.UIItemSource{Source: &proto.UIItemSource_Drop{Drop: &proto.DropSource{
			NpcId: drop.npc, OtherName: drop.name, ZoneId: drop.zone, Difficulty: drop.difficulty,
		}}})
	}
	return sources, nil
}

// Gives AllTheThings' sources to the items that have none.
func FillAllTheThingsSources(db, allTheThings *WowDatabase) {
	for id, listed := range allTheThings.Items {
		item, ok := db.Items[id]
		if !ok || len(item.Sources) > 0 {
			continue
		}
		item.Sources = listed.Sources
		for _, source := range item.Sources {
			// An arena season's vendors sell its "Gladiator" gear alone, and the honor vendors the rest.
			if pvp := source.GetPvp(); pvp != nil && strings.Contains(item.Name, "Gladiator") {
				pvp.HonorGear = false
			}
		}
	}
}
