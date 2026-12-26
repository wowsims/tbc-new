package database

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// QuestieDB (github.com/Questie/QuestieDB, see THIRD_PARTY_NOTICES.md for its terms) names each item's quest rewards
// and vendors, which the game files do not hold. A release's baked TBC data has QuestieDB's TBC corrections applied. The
// repository's data Lua files do not. sourceVersions pins the release.

const (
	AllTheThingsFile   = "allthethings_db.json"
	QuestieFile        = "questie_db.json"
	sourceVersionsFile = "source_versions.json"
)

// The version of each outside item source the committed files under assets/db_inputs come from.
type sourceVersions struct {
	Questie      string `json:"questie"`      // A QuestieDB release, without its "v".
	AllTheThings string `json:"allTheThings"` // A commit.
}

// The vendors whose goods become sources. QuestieDB also lists the honor, arena and token vendors, and test vendors
// that sell raid loot (26300, 26301, 26305, 26306, 26308 and 26309).
var questieVendors = []int32{
	18525, // G'eras, for Badges of Justice
	27667, // Anwehu, for Badges of Justice
	25977, // Yrma, for Sunmotes
}

// The names of quests that never went live.
var questieUnusedQuest = regexp.MustCompile(`^BETA |<NYI>|^Lee's Ultimate Test Quest|\(123\)aa$`)

// Rewrites the item sources QuestieDB and AllTheThings give, from their pinned versions.
func UpdateSources(inputsDir string) error {
	var pinned sourceVersions
	versionsPath := filepath.Join(inputsDir, sourceVersionsFile)
	data, err := os.ReadFile(versionsPath)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, &pinned); err != nil {
		return fmt.Errorf("%s: %w", versionsPath, err)
	}
	reader, err := readQuestieRelease(pinned.Questie)
	if err != nil {
		return fmt.Errorf("QuestieDB release %s: %w", pinned.Questie, err)
	}
	db, err := reader.database()
	if err != nil {
		return fmt.Errorf("QuestieDB release %s: %w", pinned.Questie, err)
	}
	if err := writeSources(filepath.Join(inputsDir, QuestieFile), db); err != nil {
		return fmt.Errorf("QuestieDB release %s: %w", pinned.Questie, err)
	}

	files, err := readAllTheThingsFiles(pinned.AllTheThings)
	if err != nil {
		return fmt.Errorf("AllTheThings commit %s: %w", pinned.AllTheThings, err)
	}
	allTheThings, err := parseAllTheThings(files)
	if err != nil {
		return fmt.Errorf("AllTheThings commit %s: %w", pinned.AllTheThings, err)
	}
	if db, err = allTheThings.database(reader); err != nil {
		return fmt.Errorf("AllTheThings commit %s: %w", pinned.AllTheThings, err)
	}
	if err := writeSources(filepath.Join(inputsDir, AllTheThingsFile), db); err != nil {
		return fmt.Errorf("AllTheThings commit %s: %w", pinned.AllTheThings, err)
	}
	return nil
}

func writeSources(file string, db *WowDatabase) error {
	if err := checkItemCount(file, db); err != nil {
		return err
	}
	db.WriteJson(file)
	return nil
}

// An error when db has under 90% of the items of the committed file it replaces: a source that changes how it is
// written can lose items without an error.
func checkItemCount(file string, db *WowDatabase) error {
	existing, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		return nil // Nothing to compare with.
	} else if err != nil {
		return err
	}
	if held := len(ReadDatabaseFromJson(string(existing)).Items); len(db.Items) < held*9/10 {
		name := filepath.Base(file)
		return fmt.Errorf("gives sources to %d items and %s holds %d: check how it reads, or delete %s to take it", len(db.Items), name, held, name)
	}
	return nil
}

func readQuestieRelease(release string) (*questieReader, error) {
	archive, err := tools.ReadWeb("https://github.com/Questie/QuestieDB/releases/download/v" + release + "/QuestieDB-" + release + "-TBC.zip")
	if err != nil {
		return nil, err
	}
	files, err := zip.NewReader(strings.NewReader(archive), int64(len(archive)))
	if err != nil {
		return nil, err
	}
	var contents [4]string
	for i, name := range []string{"QuestieDB_TBC.toc", "src/meta/itemMeta.lua", "src/meta/questMeta.lua", "src/meta/npcMeta.lua"} {
		data, err := fs.ReadFile(files, "QuestieDB/"+name)
		if err != nil {
			return nil, err
		}
		contents[i] = string(data)
	}
	return newQuestieReader(contents[0], contents[1], contents[2], contents[3])
}

// The baked data of one release.
type questieReader struct {
	items, quests, npcs *questieEntity

	questRewards, vendors            int
	questName, questRaces, questZone int
	npcName, npcZone, npcFriendlyTo  int
}

// The baked data is the TOC's "## X-<entity>-<id>-<field>: <value>" lines. Each meta file maps an entity's field
// names to indexes.
func newQuestieReader(toc, itemMeta, questMeta, npcMeta string) (*questieReader, error) {
	store := readQuestieStore(toc)
	r := &questieReader{}
	var err error
	if r.items, err = newQuestieEntity(store, "Item", itemMeta); err != nil {
		return nil, err
	}
	if r.quests, err = newQuestieEntity(store, "Quest", questMeta); err != nil {
		return nil, err
	}
	if r.npcs, err = newQuestieEntity(store, "Npc", npcMeta); err != nil {
		return nil, err
	}
	for _, key := range []struct {
		entity *questieEntity
		name   string
		index  *int
	}{
		{r.items, "questRewards", &r.questRewards},
		{r.items, "vendors", &r.vendors},
		{r.quests, "name", &r.questName},
		{r.quests, "requiredRaces", &r.questRaces},
		{r.quests, "zoneOrSort", &r.questZone},
		{r.npcs, "name", &r.npcName},
		{r.npcs, "zoneID", &r.npcZone},
		{r.npcs, "friendlyToFaction", &r.npcFriendlyTo},
	} {
		index, ok := key.entity.keys[key.name]
		if !ok {
			return nil, fmt.Errorf("%s has no key %q", key.entity.name, key.name)
		}
		*key.index = index
	}
	return r, nil
}

// Nil for a quest with no row and for one that never went live. The zone is QuestieDB's, a negative QuestSort id for a
// quest sorted by theme.
func (r *questieReader) questSource(id int) (*proto.UIItemSource, error) {
	quest, err := r.quests.row(id)
	if err != nil || quest == nil {
		return nil, err
	}
	name, err := quest.text(r.questName)
	if err != nil {
		return nil, err
	}
	if name == "" {
		return nil, fmt.Errorf("QuestieDB has no name for quest %d", id)
	}
	if questieUnusedQuest.MatchString(name) {
		return nil, nil
	}
	races, err := quest.integer(r.questRaces)
	if err != nil {
		return nil, err
	}
	zone, err := quest.integer(r.questZone)
	if err != nil {
		return nil, err
	}
	return &proto.UIItemSource{Source: &proto.UIItemSource_Quest{Quest: &proto.QuestSource{
		Id:      int32(id),
		Name:    name,
		Faction: factionOfRaceMask(dbc.Race(races)),
		ZoneId:  int32(zone),
	}}}, nil
}

// A zone QuestieDB gives the NPCs of one part of Blackrock Depths, and which the game files do not have.
const questieShadowforgeCity, blackrockDepths = 1585, 1584

// An NPC with its zone, and the side it is friendly to. Nil for one with no row.
func (r *questieReader) readNpc(id int) (*proto.UINPC, proto.Faction, error) {
	npc, err := r.npcs.row(id)
	if err != nil || npc == nil {
		return nil, proto.Faction_Unknown, err
	}
	name, err := npc.text(r.npcName)
	if err != nil {
		return nil, proto.Faction_Unknown, err
	}
	zone, err := npc.integer(r.npcZone)
	if err != nil {
		return nil, proto.Faction_Unknown, err
	}
	if zone == questieShadowforgeCity {
		zone = blackrockDepths
	}
	friendlyTo, err := npc.text(r.npcFriendlyTo)
	if err != nil {
		return nil, proto.Faction_Unknown, err
	}
	return &proto.UINPC{Id: int32(id), Name: name, ZoneId: int32(zone)}, questieNpcFaction(friendlyTo), nil
}

// Nil for an NPC with no row.
func (r *questieReader) vendorSource(id int) (*proto.UIItemSource, error) {
	npc, faction, err := r.readNpc(id)
	if err != nil || npc == nil {
		return nil, err
	}
	return &proto.UIItemSource{Source: &proto.UIItemSource_SoldBy{SoldBy: &proto.SoldBySource{
		NpcId:   npc.Id,
		NpcName: npc.Name,
		ZoneId:  npc.ZoneId,
		Faction: faction,
	}}}, nil
}

// Nil for an NPC questieVendors leaves out.
func (r *questieReader) listedVendorSource(id int) (*proto.UIItemSource, error) {
	if !slices.Contains(questieVendors, int32(id)) {
		return nil, nil
	}
	source, err := r.vendorSource(id)
	if err == nil && source == nil {
		err = fmt.Errorf("QuestieDB has no NPC %d", id)
	}
	return source, err
}

// Whether QuestieDB has the item and lists no vendor for it.
func (r *questieReader) unsold(id int) (bool, error) {
	item, err := r.items.row(id)
	if err != nil || item == nil {
		return false, err
	}
	vendors, err := item.ids(r.vendors)
	return len(vendors) == 0, err
}

// Every item QuestieDB lists a reward quest or one of questieVendors for, as Quest and SoldBy sources.
func (r *questieReader) database() (*WowDatabase, error) {
	db := NewWowDatabase()
	for _, id := range r.items.ids {
		item, err := r.items.row(id)
		if err != nil {
			return nil, err
		}
		if item == nil {
			continue
		}
		var sources []*proto.UIItemSource
		for _, kind := range []struct {
			index  int
			source func(int) (*proto.UIItemSource, error)
		}{{r.questRewards, r.questSource}, {r.vendors, r.listedVendorSource}} {
			ids, err := item.ids(kind.index)
			if err != nil {
				return nil, err
			}
			for _, sourceID := range ids {
				source, err := kind.source(sourceID)
				if err != nil {
					return nil, fmt.Errorf("item %d: %w", id, err)
				}
				if source != nil {
					sources = append(sources, source)
				}
			}
		}
		if len(sources) > 0 {
			db.Items[int32(id)] = &proto.UIItem{Id: int32(id), Sources: sources}
		}
	}
	return db, nil
}

// The side an NPC's friendlyToFaction holds, "A" or "H": unknown for "AH", and for no value, an NPC hostile to both.
func questieNpcFaction(friendlyTo string) proto.Faction {
	switch friendlyTo {
	case "A":
		return proto.Faction_Alliance
	case "H":
		return proto.Faction_Horde
	}
	return proto.Faction_Unknown
}

// Adds QuestieDB's sources to the items the database has, each after the item's own. A quest zone the game files have no
// AreaTable row for reads as unknown (0).
func AppendQuestieSources(db, questie *WowDatabase, areaNames map[int32]string) {
	for id, questieItem := range questie.Items {
		item, ok := db.Items[id]
		if !ok {
			continue
		}
		for _, source := range questieItem.Sources {
			if quest := source.GetQuest(); quest != nil && quest.ZoneId > 0 && areaNames[quest.ZoneId] == "" {
				quest.ZoneId = 0
			}
		}
		item.Sources = append(slices.Clip(item.Sources), questieItem.Sources...)
	}
}

// Adds the row of each zone and NPC the sources of from's items and enchants name that the UI database lacks. npcs has
// the rows of the dropping NPCs.
func AddSourceZonesAndNpcs(db, from *WowDatabase, npcs map[int32]*proto.UINPC, areaNames map[int32]string) {
	addZone := func(id int32) {
		if _, ok := db.Zones[id]; id > 0 && !ok {
			db.Zones[id] = &proto.UIZone{Id: id, Name: areaNames[id]}
		}
	}
	addNpc := func(npc *proto.UINPC) {
		if _, ok := db.Npcs[npc.GetId()]; npc != nil && !ok {
			db.Npcs[npc.Id] = npc
		}
	}
	add := func(sources []*proto.UIItemSource) {
		for _, source := range sources {
			addZone(source.GetQuest().GetZoneId())
			addZone(source.GetTrainer().GetZoneId())
			if soldBy := source.GetSoldBy(); soldBy != nil {
				addZone(soldBy.ZoneId)
				addNpc(&proto.UINPC{Id: soldBy.NpcId, Name: soldBy.NpcName, ZoneId: soldBy.ZoneId})
			}
			if drop := source.GetDrop(); drop != nil {
				addZone(drop.ZoneId)
				addNpc(npcs[drop.NpcId])
			}
		}
	}
	for _, item := range from.Items {
		add(item.Sources)
	}
	for _, enchant := range from.Enchants {
		add(enchant.Sources)
	}
}

// The TOC's X- fields by key, without the "X-".
type questieStore map[string]string

func readQuestieStore(toc string) questieStore {
	store := questieStore{}
	for line := range strings.SplitSeq(toc, "\n") {
		if key, value, ok := strings.Cut(strings.TrimSuffix(line, "\r"), ": "); ok && strings.HasPrefix(key, "## X-") {
			store[strings.TrimPrefix(key, "## X-")] = value
		}
	}
	return store
}

var questieChunkHeader = regexp.MustCompile(`^~(\d+)~$`)

// The base64-decoded value of a key, false when the key is missing. A "~N~" value stands for the values of
// <key>-1 to <key>-N joined.
func (s questieStore) base64(key string) ([]byte, bool, error) {
	value, ok := s[key]
	if !ok {
		return nil, false, nil
	}
	if header := questieChunkHeader.FindStringSubmatch(value); header != nil {
		parts, _ := strconv.Atoi(header[1])
		var joined strings.Builder
		for i := 1; i <= parts; i++ {
			part, ok := s[key+"-"+strconv.Itoa(i)]
			if !ok {
				return nil, false, fmt.Errorf("%s declares %d parts but part %d is missing", key, parts, i)
			}
			joined.WriteString(part)
		}
		value = joined.String()
	}
	data, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return nil, false, fmt.Errorf("%s: %w", key, err)
	}
	return data, true, nil
}

// The CBOR value of a key, nil when the key is missing.
func (s questieStore) value(key string) (any, error) {
	data, ok, err := s.base64(key)
	if err != nil || !ok {
		return nil, err
	}
	value, err := decodeCBOR(data)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", key, err)
	}
	return value, nil
}

type questieEntity struct {
	name  string
	store questieStore
	keys  map[string]int // Field names to indexes, from the keys table of the entity's meta file.
	ids   []int          // Every id the entity has, from <name>-IDS: a CBOR list, zlib compressed.
}

func newQuestieEntity(store questieStore, name, meta string) (*questieEntity, error) {
	keys, err := readQuestieKeys(meta)
	if err != nil {
		return nil, fmt.Errorf("%s meta: %w", name, err)
	}
	compressed, ok, err := store.base64(name + "-IDS")
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, fmt.Errorf("no %s-IDS", name)
	}
	ids, err := decodeQuestieIDs(compressed)
	if err != nil {
		return nil, fmt.Errorf("%s-IDS: %w", name, err)
	}
	return &questieEntity{name: name, store: store, keys: keys, ids: ids}, nil
}

func decodeQuestieIDs(compressed []byte) ([]int, error) {
	reader, err := zlib.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(reader)
	if err != nil {
		return nil, err
	}
	value, err := decodeCBOR(data)
	if err != nil {
		return nil, err
	}
	return cborIDs(value)
}

// The scalar row of an id, nil when the entity has no such id. It is stored under <name>-<id>-S, as a map from field
// index or as a list when the indexes run from 1 without a gap.
func (e *questieEntity) row(id int) (*questieRow, error) {
	key := fmt.Sprintf("%s-%d", e.name, id)
	value, err := e.store.value(key + "-S")
	if err != nil {
		return nil, err
	}
	if value == nil {
		return nil, nil
	}
	row := &questieRow{store: e.store, key: key, fields: map[int64]any{}}
	switch value := value.(type) {
	case []any:
		for i, field := range value {
			row.fields[int64(i+1)] = field
		}
	case map[any]any:
		for index, field := range value {
			switch index := index.(type) {
			case int64:
				row.fields[index] = field
			case string:
				presence, ok := field.(int64)
				if index != "p" || !ok {
					return nil, fmt.Errorf("%s-S: %q = %v is not the presence bits", key, index, field)
				}
				row.presence = presence
			}
		}
	default:
		return nil, fmt.Errorf("%s-S: %v is not a row", key, value)
	}
	return row, nil
}

type questieRow struct {
	store    questieStore
	key      string
	fields   map[int64]any
	presence int64 // Bit index-1 is set for each table field the row has, each stored under <key>-<index>.
}

func (r *questieRow) text(index int) (string, error) {
	switch value := r.fields[int64(index)].(type) {
	case nil:
		return "", nil
	case string:
		return value, nil
	default:
		return "", fmt.Errorf("%s field %d: %v is not a string", r.key, index, value)
	}
}

func (r *questieRow) integer(index int) (int64, error) {
	switch value := r.fields[int64(index)].(type) {
	case nil:
		return 0, nil
	case int64:
		return value, nil
	default:
		return 0, fmt.Errorf("%s field %d: %v is not an integer", r.key, index, value)
	}
}

// The ids a table field holds, stored under <key>-<index>, or none when the presence bits leave the field out.
func (r *questieRow) ids(index int) ([]int, error) {
	if r.presence&(1<<(index-1)) == 0 {
		return nil, nil
	}
	key := fmt.Sprintf("%s-%d", r.key, index)
	value, err := r.store.value(key)
	if err != nil {
		return nil, err
	}
	if value == nil {
		return nil, fmt.Errorf("%s: no value", key)
	}
	ids, err := cborIDs(value)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", key, err)
	}
	return ids, nil
}

func cborIDs(value any) ([]int, error) {
	list, ok := value.([]any)
	if !ok {
		return nil, fmt.Errorf("%v is not a list", value)
	}
	ids := make([]int, len(list))
	for i, id := range list {
		number, ok := id.(int64)
		if !ok {
			return nil, fmt.Errorf("%v is not an id", id)
		}
		ids[i] = int(number)
	}
	return ids, nil
}

// A line that opens the keys table, so that a name ending in "keys" or a comment quoting it does not match.
var questieKeysTable = regexp.MustCompile(`(?m)^\s*keys = \{`)

// The field names and indexes of a meta file's table `keys = { ['name'] = 1, -- comment ... }`.
func readQuestieKeys(meta string) (map[string]int, error) {
	start := questieKeysTable.FindStringIndex(meta)
	if start == nil {
		return nil, fmt.Errorf("no keys table")
	}
	p := &luaParser{src: meta, pos: start[1]}
	keys := map[string]int{}
	for {
		p.skipSpace()
		if p.pos >= len(p.src) {
			return nil, p.errorf("unclosed table")
		}
		if p.src[p.pos] == '}' {
			return keys, nil
		}
		if err := p.expect('['); err != nil {
			return nil, err
		}
		name, err := p.string()
		if err != nil {
			return nil, err
		}
		if err := p.expect(']'); err != nil {
			return nil, err
		}
		if err := p.expect('='); err != nil {
			return nil, err
		}
		index, err := p.index()
		if err != nil {
			return nil, err
		}
		keys[name] = index
		p.skipSpace()
		if p.pos < len(p.src) && p.src[p.pos] == ',' {
			p.pos++
		} else if p.pos >= len(p.src) || p.src[p.pos] != '}' {
			return nil, p.errorf("expected , or }")
		}
	}
}

// Reads the Lua a keys table holds: quoted strings without escapes, field indexes and -- comments to the end of the
// line.
type luaParser struct {
	src string
	pos int
}

func (p *luaParser) errorf(format string, args ...any) error {
	return fmt.Errorf("offset %d: %s", p.pos, fmt.Sprintf(format, args...))
}

func (p *luaParser) skipSpace() {
	for p.pos < len(p.src) {
		switch {
		case strings.HasPrefix(p.src[p.pos:], "--"):
			if end := strings.IndexByte(p.src[p.pos:], '\n'); end >= 0 {
				p.pos += end + 1
			} else {
				p.pos = len(p.src)
			}
		case strings.IndexByte(" \t\r\n", p.src[p.pos]) >= 0:
			p.pos++
		default:
			return
		}
	}
}

func (p *luaParser) expect(c byte) error {
	p.skipSpace()
	if p.pos >= len(p.src) || p.src[p.pos] != c {
		return p.errorf("expected %q", c)
	}
	p.pos++
	return nil
}

func (p *luaParser) string() (string, error) {
	p.skipSpace()
	if p.pos >= len(p.src) || (p.src[p.pos] != '\'' && p.src[p.pos] != '"') {
		return "", p.errorf("expected a string")
	}
	quote := p.src[p.pos]
	end := strings.IndexByte(p.src[p.pos+1:], quote)
	if end < 0 {
		return "", p.errorf("unclosed string")
	}
	text := p.src[p.pos+1 : p.pos+1+end]
	if strings.ContainsAny(text, "\\\n") {
		return "", p.errorf("escape or newline in string %q", text)
	}
	p.pos += end + 2
	return text, nil
}

// A field index, from 1 to 63 so that it has a presence bit.
func (p *luaParser) index() (int, error) {
	p.skipSpace()
	start := p.pos
	for p.pos < len(p.src) && p.src[p.pos] >= '0' && p.src[p.pos] <= '9' {
		p.pos++
	}
	index, err := strconv.Atoi(p.src[start:p.pos])
	if err != nil || index < 1 || index > 63 {
		return 0, p.errorf("bad field index %q", p.src[start:p.pos])
	}
	return index, nil
}
