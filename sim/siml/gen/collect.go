package gen

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"

	googleProto "google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	"github.com/wowsims/tbc/assets/database"
	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/itemfit"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/siml"
)

// Builds every spec the sim can build and reads the database. root is the repository's root, which holds the
// talent trees (ui/sim/talents/trees). old is the committed table, whose spell ids get game names besides the
// registered ones.
func Collect(root string, old *siml.Names) (*Collection, error) {
	if !core.WITH_DB {
		return nil, errors.New("the generator needs the database: run it with --tags=with_db")
	}
	sim.RegisterAll()
	db := database.Load()

	c := &Collection{
		ICDItems:   map[int32][]string{},
		Registered: map[siml.Namespace]map[Identity]Registration{},
		Classes:    map[proto.Class]map[siml.Namespace]map[Identity]bool{},
		Shared:     map[siml.Namespace]map[Identity]bool{},
		Specs:      map[proto.Class][]string{},
		SpellNames: map[int32]string{},
	}
	specs, err := c.specBuilds(root)
	if err != nil {
		return nil, err
	}
	c.addShared(db, c.addClasses(specs))
	c.addSpellNames(db, old)
	c.Items, c.Enchants, c.Suffixes = databaseEntries(db)
	return c, nil
}

// The specs the sim can build, each with its talent ranks. The others are skipped.
func (c *Collection) specBuilds(root string) ([]*specBuild, error) {
	var specs []*specBuild
	for _, info := range siml.Specs() {
		c.Specs[info.Class] = append(c.Specs[info.Class], string(info.Field.Name()))
		probe := &proto.Player{}
		probe.ProtoReflect().Set(info.Field, probe.ProtoReflect().NewField(info.Field))
		if _, err := core.PlayerProtoToSpecSafe(probe); err != nil {
			c.Skipped = append(c.Skipped, fmt.Sprintf("%s: %v", info.Field.Name(), err))
			continue
		}
		talents, err := talentRanks(root, siml.ClassName(info.Class))
		if err != nil {
			return nil, err
		}
		specs = append(specs, &specBuild{info: info, talents: talents})
	}
	for class := range c.Specs {
		slices.Sort(c.Specs[class])
	}
	return specs, nil
}

// Builds each spec with no gear, every race with every talent at each rank and every option variant, records what
// they register as their class's, and gives the specs that built, each with its source configuration. A rank select
// registers only the aura of the state it holds, so each source configuration runs again at state 2: selects have two
// states, and Battle Shout's third is the same aura.
func (c *Collection) addClasses(specs []*specBuild) []*specBuild {
	var base []*build
	for _, s := range specs {
		for i, variant := range append([]optionVariant{nil}, optionVariants(s.info)...) {
			for _, race := range core.ClassRaceCapabilities[s.info.Class] {
				for _, talents := range s.talents {
					base = append(base, &build{spec: s, player: s.player(race, talents, variant), fallback: true, variant: i})
				}
			}
		}
	}
	run(base, c.addClass)
	var built []*specBuild
	var states []*build
	for _, s := range specs {
		if s.pickSource(base) {
			built = append(built, s)
			states = append(states, &build{spec: s, player: s.source, buffState: 2, source: "at state 2"})
		}
	}
	run(states, c.addClass)
	for _, s := range specs {
		if !slices.ContainsFunc(base, func(b *build) bool { return b.spec == s && b.attempt >= 0 }) {
			i := slices.IndexFunc(base, func(b *build) bool { return b.spec == s })
			c.Skipped = append(c.Skipped, fmt.Sprintf("%s: %s", s.info.Field.Name(), base[i].errors[0]))
		}
	}
	c.Skipped = append(c.Skipped, fallbacks(base)...)
	c.Skipped = append(c.Skipped, failures(states)...)
	return built
}

// Records what a build with no gear registers as its class's.
func (c *Collection) addClass(b *build) {
	c.add(b)
	for ns, ids := range b.found {
		for id := range ids {
			set(c.Classes, b.spec.info.Class, ns)[id] = true
		}
	}
}

// Builds the specs with each source of gear, consumables and preset encounters, and records what a source adds
// beyond what its spec's class registers as shared.
func (c *Collection) addShared(db *proto.UIDatabase, specs []*specBuild) {
	builds := sourceBuilds(db, specs)
	run(builds, func(b *build) {
		c.add(b)
		for ns, ids := range b.found {
			for id := range ids {
				if !c.Classes[b.spec.info.Class][ns][id] {
					if c.Shared[ns] == nil {
						c.Shared[ns] = map[Identity]bool{}
					}
					c.Shared[ns][id] = true
				}
			}
		}
	})
	c.Skipped = append(c.Skipped, failures(builds)...)
	c.Skipped = append(c.Skipped, unusable(db, specs)...)
}

// Gives each spell id the builds register, and each the table names, its game name: the database's spell icon name,
// else the spell store's, else none.
func (c *Collection) addSpellNames(db *proto.UIDatabase, old *siml.Names) {
	icons := map[int32]string{}
	for _, icon := range db.SpellIcons {
		if _, ok := icons[icon.Id]; !ok && icon.Name != "" {
			icons[icon.Id] = icon.Name
		}
	}
	name := func(id int32) {
		if _, ok := c.SpellNames[id]; ok {
			return
		}
		if n, ok := icons[id]; ok {
			c.SpellNames[id] = n
		} else if spell := spelldata.Find(id); spell != nil {
			c.SpellNames[id] = spell.Name
		} else {
			c.SpellNames[id] = ""
		}
	}
	for _, regs := range c.Registered {
		for id := range regs {
			name(id.SpellID)
		}
	}
	for _, scope := range append(slices.Collect(maps.Values(old.Classes)), old.Shared) {
		for _, entries := range scope {
			for _, e := range entries {
				name(e.SpellID)
			}
		}
	}
}

func set(m map[proto.Class]map[siml.Namespace]map[Identity]bool, class proto.Class, ns siml.Namespace) map[Identity]bool {
	if m[class] == nil {
		m[class] = map[siml.Namespace]map[Identity]bool{}
	}
	if m[class][ns] == nil {
		m[class][ns] = map[Identity]bool{}
	}
	return m[class][ns]
}

// Merges what a build registered into the registrations, with the build's spec.
func (c *Collection) add(b *build) {
	spec := string(b.spec.info.Field.Name())
	for _, id := range b.icd {
		c.ICDItems[id] = withSpec(c.ICDItems[id], spec)
	}
	for ns, ids := range b.found {
		if c.Registered[ns] == nil {
			c.Registered[ns] = map[Identity]Registration{}
		}
		for id, r := range ids {
			reg := c.Registered[ns][id]
			if r.ICDOnly {
				reg.ICDSpecs = withSpec(reg.ICDSpecs, spec)
			}
			if r.TalentOnly {
				reg.TalentSpecs = withSpec(reg.TalentSpecs, spec)
			} else {
				reg.ListedSpecs = withSpec(reg.ListedSpecs, spec)
			}
			reg.Rank = max(reg.Rank, r.Rank)
			reg.Castable = reg.Castable || r.Castable
			reg.Specs = withSpec(reg.Specs, spec)
			c.Registered[ns][id] = reg
		}
	}
}

// specs with spec, kept in byte order.
func withSpec(specs []string, spec string) []string {
	if i, found := slices.BinarySearch(specs, spec); !found {
		specs = slices.Insert(specs, i, spec)
	}
	return specs
}

type specBuild struct {
	info    siml.SpecInfo
	talents []string
	source  *proto.Player // What the source builds start from: the first race, every talent at its highest rank, every buff.
}

type optionVariant func(m protoreflect.Message)

// A player of the spec with no gear, its options at their defaults but for variant.
func (s *specBuild) player(race proto.Race, talents string, variant optionVariant) *proto.Player {
	player := &proto.Player{Class: s.info.Class, Race: race, TalentsString: talents, Equipment: &proto.EquipmentSpec{Items: make([]*proto.ItemSpec, core.NumItemSlots)}}
	for i := range player.Equipment.Items {
		player.Equipment.Items[i] = &proto.ItemSpec{}
	}
	spec := player.ProtoReflect().NewField(s.info.Field)
	fillMessages(spec.Message(), 3)
	if variant != nil {
		variant(spec.Message())
	}
	player.ProtoReflect().Set(s.info.Field, spec)
	return player
}

// The talents strings with every talent at rank 1, then 2, up to the highest any talent has, each talent capped at
// its own highest: what a spell registers can depend on the rank (Improved Berserker Rage tags its aura with it).
func talentRanks(root, class string) ([]string, error) {
	data, err := os.ReadFile(filepath.Join(root, "ui", "sim", "talents", "trees", class+".json"))
	if err != nil {
		return nil, err
	}
	var trees []struct {
		Talents []struct {
			MaxPoints int `json:"maxPoints"`
		} `json:"talents"`
	}
	if err := json.Unmarshal(data, &trees); err != nil {
		return nil, fmt.Errorf("%s talents: %w", class, err)
	}
	highest := 0
	for _, tree := range trees {
		for _, talent := range tree.Talents {
			highest = max(highest, talent.MaxPoints)
		}
	}
	strs := make([]string, 0, highest)
	for rank := 1; rank <= highest; rank++ {
		parts := make([]string, len(trees))
		for i, tree := range trees {
			var b strings.Builder
			for _, talent := range tree.Talents {
				fmt.Fprint(&b, min(rank, talent.MaxPoints))
			}
			parts[i] = b.String()
		}
		strs = append(strs, strings.Join(parts, "-"))
	}
	return strs, nil
}

// Sets every message field down from m, so a spec's options and class options exist with their defaults.
func fillMessages(m protoreflect.Message, depth int) {
	if depth == 0 {
		return
	}
	fields := m.Descriptor().Fields()
	for i := range fields.Len() {
		fd := fields.Get(i)
		if fd.Kind() == protoreflect.MessageKind && !fd.IsList() && !fd.IsMap() && fd.ContainingOneof() == nil {
			fillMessages(m.Mutable(fd).Message(), depth-1)
		}
	}
}

// Variants of the spec's options, each with every number of them at 1: one with nothing else changed, and one
// for each value a bool or enum field can take besides its default. Those are the options that register more, such
// as the hunter's pet_type, which needs a pet_uptime above 0.
func optionVariants(info siml.SpecInfo) []optionVariant {
	var numbers, changes []optionVariant
	var walk func(path []protoreflect.FieldDescriptor, md protoreflect.MessageDescriptor, depth int)
	walk = func(path []protoreflect.FieldDescriptor, md protoreflect.MessageDescriptor, depth int) {
		fields := md.Fields()
		for i := range fields.Len() {
			fd := fields.Get(i)
			if fd.IsList() || fd.IsMap() || fd.ContainingOneof() != nil {
				continue
			}
			at := append(slices.Clone(path), fd)
			switch fd.Kind() {
			case protoreflect.MessageKind:
				if depth > 1 {
					walk(at, fd.Message(), depth-1)
				}
			case protoreflect.BoolKind:
				changes = append(changes, setAt(at, protoreflect.ValueOfBool(true)))
			case protoreflect.EnumKind:
				values := fd.Enum().Values()
				for j := range values.Len() {
					if n := values.Get(j).Number(); n != fd.Default().Enum() {
						changes = append(changes, setAt(at, protoreflect.ValueOfEnum(n)))
					}
				}
			case protoreflect.Int32Kind:
				numbers = append(numbers, setAt(at, protoreflect.ValueOfInt32(1)))
			case protoreflect.DoubleKind:
				numbers = append(numbers, setAt(at, protoreflect.ValueOfFloat64(1)))
			case protoreflect.FloatKind:
				numbers = append(numbers, setAt(at, protoreflect.ValueOfFloat32(1)))
			}
		}
	}
	walk(nil, info.Field.Message(), 3)
	withNumbers := func(change optionVariant) optionVariant {
		return func(m protoreflect.Message) {
			for _, n := range numbers {
				n(m)
			}
			if change != nil {
				change(m)
			}
		}
	}
	variants := []optionVariant{withNumbers(nil)}
	for _, change := range changes {
		variants = append(variants, withNumbers(change))
	}
	return variants
}

func setAt(path []protoreflect.FieldDescriptor, v protoreflect.Value) optionVariant {
	return func(m protoreflect.Message) {
		for _, fd := range path[:len(path)-1] {
			m = m.Mutable(fd).Message()
		}
		m.Set(path[len(path)-1], v)
	}
}

// Turns on everything in a buffs message: every flag, the last value of every enum, every int32 at state. The auras
// external buffs and debuffs register then show.
func enableAll(m protoreflect.Message, state int32) {
	fields := m.Descriptor().Fields()
	for i := range fields.Len() {
		fd := fields.Get(i)
		if fd.IsList() || fd.IsMap() {
			continue
		}
		switch fd.Kind() {
		case protoreflect.BoolKind:
			m.Set(fd, protoreflect.ValueOfBool(true))
		case protoreflect.EnumKind:
			values := fd.Enum().Values()
			m.Set(fd, protoreflect.ValueOfEnum(values.Get(values.Len()-1).Number()))
		case protoreflect.Int32Kind:
			m.Set(fd, protoreflect.ValueOfInt32(state))
		case protoreflect.MessageKind:
			enableAll(m.Mutable(fd).Message(), state)
		}
	}
}

// One ComputeStats run.
type build struct {
	spec      *specBuild
	player    *proto.Player
	encounter *proto.Encounter // The single default target when nil.
	source    string           // What the build adds to its spec's source build, for the report; "" for a build with no gear.
	fallback  bool             // Whether a failure with every buff is retried without the buffs, then without talents.
	variant   int              // Which option variant a build with no gear has; 0 for the defaults.
	buffState int32            // The state every rank select holds with every buff; 0 reads as 1.

	found   map[siml.Namespace]map[Identity]Registration // What the build registered, until it is merged.
	icd     []int32                                      // The items whose effect the build lists only as an ICD trigger.
	attempt int                                          // Which attempt succeeded: 0 with every buff, 1 without buffs, 2 without talents either; -1 when none did.
	errors  []string                                     // Why each failed attempt failed.
}

// Picks the source configuration of a spec from its builds with no gear: the one with default options, the first
// race and every talent at its highest rank, else the first that built with every buff. False when none did.
func (s *specBuild) pickSource(base []*build) bool {
	race, talents := core.ClassRaceCapabilities[s.info.Class][0], s.talents[len(s.talents)-1]
	var first *build
	for _, b := range base {
		if b.spec != s || b.attempt != 0 {
			continue
		}
		if b.variant == 0 && b.player.Race == race && b.player.TalentsString == talents {
			first = b
			break
		}
		if first == nil {
			first = b
		}
	}
	if first == nil {
		return false
	}
	s.source = first.player
	return true
}

// Runs the builds on every core and hands each to merge, one at a time in the order they finish. What a build registered
// goes once it is merged: the builds of every spec together hold gigabytes of it.
func run(builds []*build, merge func(*build)) {
	work := make(chan *build)
	var wg sync.WaitGroup
	var merging sync.Mutex
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for b := range work {
				b.run()
				merging.Lock()
				merge(b)
				merging.Unlock()
				b.found, b.icd = nil, nil
			}
		})
	}
	for _, b := range builds {
		work <- b
	}
	close(work)
	wg.Wait()
}

func (b *build) run() {
	attempts := []*proto.Player{b.player}
	if b.fallback {
		untalented := googleClone(b.player)
		untalented.TalentsString = ""
		attempts = append(attempts, b.player, untalented)
	}
	labels := []string{"with every buff", "without buffs", "without buffs or talents"}
	for i, player := range attempts {
		result, err := computeStats(player, core.TernaryInt32(i == 0, cmp.Or(b.buffState, 1), 0), b.encounter)
		if err != nil {
			b.errors = append(b.errors, fmt.Sprintf("%s: %v", labels[i], err))
			continue
		}
		b.found, b.icd, b.attempt = registrations(result), icdItems(result), i
		return
	}
	b.attempt = -1
}

// With a buffState above 0, every buff is on, with each rank select at that state.
func computeStats(player *proto.Player, buffState int32, encounter *proto.Encounter) (result *proto.ComputeStatsResult, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%v", r)
		}
	}()
	player = googleClone(player)
	partyBuffs, raidBuffs, debuffs := &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}
	if buffState > 0 {
		enableAll(partyBuffs.ProtoReflect(), buffState)
		enableAll(raidBuffs.ProtoReflect(), buffState)
		enableAll(debuffs.ProtoReflect(), buffState)
		player.Buffs = &proto.IndividualBuffs{}
		enableAll(player.Buffs.ProtoReflect(), buffState)
	}
	if encounter == nil {
		encounter = core.MakeSingleTargetEncounter(0)
	}
	result = core.ComputeStats(&proto.ComputeStatsRequest{
		Raid:      core.SinglePlayerRaidProto(player, partyBuffs, raidBuffs, debuffs),
		Encounter: encounter,
	})
	if result.ErrorResult != "" {
		return nil, errors.New(result.ErrorResult)
	}
	return result, nil
}

// The items whose effect the player lists only as an ICD trigger, which only the ICD kinds find
// (aura(item.x).is_active does not).
func icdItems(result *proto.ComputeStatsResult) []int32 {
	metadata := result.RaidStats.Parties[0].Players[0].Metadata
	var out []int32
	for _, aura := range metadata.IcdAuras {
		id := aura.Id.GetItemId()
		if id != 0 && !slices.ContainsFunc(metadata.Auras, func(a *proto.AuraStats) bool { return a.Id.GetItemId() == id }) {
			out = append(out, id)
		}
	}
	return out
}

// What a build registered, by namespace: the spell ids of the player's spells and auras, its pets' auras, and the
// targets' auras and spells. Item and other ids have no spell-like name.
func registrations(result *proto.ComputeStatsResult) map[siml.Namespace]map[Identity]Registration {
	found := map[siml.Namespace]map[Identity]Registration{}
	add := func(ns siml.Namespace, id *proto.ActionID, castable bool) {
		if id.GetSpellId() == 0 {
			return
		}
		if found[ns] == nil {
			found[ns] = map[Identity]Registration{}
		}
		key := Identity{id.GetSpellId(), id.GetTag()}
		r := found[ns][key]
		r.Rank = max(r.Rank, id.GetRank())
		r.Castable = r.Castable || castable
		found[ns][key] = r
	}
	player := result.RaidStats.Parties[0].Players[0]
	for _, spell := range player.Metadata.Spells {
		add(siml.NamespaceSpell, spell.Id, spell.IsCastable)
	}
	// TBC's UnitMetadata lists no talents, so no entry is marked talent-only.
	for _, aura := range player.Metadata.Auras {
		add(siml.NamespaceAura, aura.Id, false)
	}
	// icd_is_ready and trigger_icd read an aura name too, so the ICD triggers they find are aura names, marked as
	// triggers when the build lists them as nothing else.
	for _, aura := range player.Metadata.IcdAuras {
		key := Identity{aura.Id.GetSpellId(), aura.Id.GetTag()}
		_, listed := found[siml.NamespaceAura][key]
		add(siml.NamespaceAura, aura.Id, false)
		if r, ok := found[siml.NamespaceAura][key]; ok && !listed {
			r.ICDOnly = true
			found[siml.NamespaceAura][key] = r
		}
	}
	for _, pet := range player.Pets {
		for _, aura := range pet.Metadata.Auras {
			add(siml.NamespacePetAura, aura.Id, false)
		}
	}
	for _, target := range result.EncounterStats.Targets {
		for _, aura := range target.Metadata.Auras {
			add(siml.NamespaceTargetAura, aura.Id, false)
		}
		for _, spell := range target.Metadata.Spells {
			add(siml.NamespaceTargetSpell, spell.Id, false)
		}
	}
	return found
}

// Why builds with no gear failed with every buff, for those that built without, once for each spec and reason.
func fallbacks(builds []*build) []string {
	seen := map[string]bool{}
	var lines []string
	for _, b := range builds {
		if b.attempt <= 0 {
			continue
		}
		line := fmt.Sprintf("%s: %s", b.spec.info.Field.Name(), b.errors[0])
		if !seen[line] {
			seen[line] = true
			lines = append(lines, line)
		}
	}
	return lines
}

// The source builds that failed, once for each source with the specs it failed for and the first spec's error.
func failures(builds []*build) []string {
	specs := map[string][]string{}
	first := map[string]string{}
	var order []string
	for _, b := range builds {
		if b.attempt >= 0 {
			continue
		}
		if specs[b.source] == nil {
			order = append(order, b.source)
			first[b.source] = b.errors[len(b.errors)-1]
		}
		specs[b.source] = append(specs[b.source], string(b.spec.info.Field.Name()))
	}
	lines := make([]string, len(order))
	for i, source := range order {
		lines[i] = fmt.Sprintf("%s for %s: %s", source, strings.Join(specs[source], ", "), first[source])
	}
	return lines
}

// The items with an effect that no spec the sim builds can use, so no build shows what they register.
func unusable(db *proto.UIDatabase, specs []*specBuild) []string {
	names := map[int32]string{}
	for _, it := range db.Items {
		if _, ok := names[it.Id]; !ok && core.HasItemEffect(it.Id) {
			names[it.Id] = it.Name
		}
	}
	var lines []string
	for _, id := range slices.Sorted(maps.Keys(names)) {
		item := core.GetItemByID(id)
		if !slices.ContainsFunc(specs, func(s *specBuild) bool { return item.UsableBy(s.info.Class) }) {
			lines = append(lines, fmt.Sprintf("item %d (%s): no spec the sim builds can use it", id, names[id]))
		}
	}
	return lines
}

// What the source builds draw on: the database's items, one per id and by id, the professions they need, the
// items of each item set and the profession its bonuses need, the effect ids of the enchants that have an effect,
// and the consumables by id.
type sources struct {
	items          []*proto.UIItem
	professions    map[int32]proto.Profession
	sets           map[int32][]int32
	setProfessions map[int32]proto.Profession
	effects        []int32
	consumables    []*proto.Consumable
}

func newSources(db *proto.UIDatabase) *sources {
	src := &sources{professions: map[int32]proto.Profession{}, sets: map[int32][]int32{}, setProfessions: map[int32]proto.Profession{}}
	for _, it := range db.Items {
		if _, ok := src.professions[it.Id]; !ok {
			src.professions[it.Id] = it.RequiredProfession
			src.items = append(src.items, it)
		}
	}
	slices.SortFunc(src.items, func(a, b *proto.UIItem) int { return cmp.Compare(a.Id, b.Id) })
	for _, it := range src.items {
		if it.SetId != 0 {
			src.sets[it.SetId] = append(src.sets[it.SetId], it.Id)
		}
	}
	for _, set := range core.ItemSets() {
		src.setProfessions[set.ID] = set.RequiredProfession
	}
	for _, e := range db.Enchants {
		if core.HasEnchantEffect(e.EffectId) && !slices.Contains(src.effects, e.EffectId) {
			src.effects = append(src.effects, e.EffectId)
		}
	}
	slices.Sort(src.effects)
	src.consumables = slices.Clone(db.Consumables)
	slices.SortFunc(src.consumables, func(a, b *proto.Consumable) int { return cmp.Compare(a.Id, b.Id) })
	return src
}

// The builds of each spec that built, each with one source added to its source configuration: an item with an
// effect, a whole item set, an enchant with an effect, a consumable, or a preset encounter.
func sourceBuilds(db *proto.UIDatabase, specs []*specBuild) []*build {
	src := newSources(db)
	var builds []*build
	for _, s := range specs {
		if s.source != nil {
			builds = slices.Concat(builds, s.gearBuilds(src), s.consumableBuilds(src), s.encounterBuilds())
		}
	}
	return builds
}

// The item the spec's class can wear in some slot.
func (s *specBuild) usable(id int32) (*core.Item, bool) {
	item := core.GetItemByID(id)
	return item, item != nil && item.UsableBy(s.info.Class) && len(core.EligibleSlotsForItem(item)) > 0
}

// The source configuration with the items on, each in its first free slot, with the profession it needs, or nil when
// the class cannot wear one of them. An item whose slots are all taken stays off, since a set's crafted and raid
// pieces share their slots.
func (s *specBuild) withGear(src *sources, source string, ids ...int32) *build {
	player := googleClone(s.source)
	taken := map[proto.ItemSlot]bool{}
	for _, id := range ids {
		item, ok := s.usable(id)
		if !ok {
			return nil
		}
		slot := slices.IndexFunc(core.EligibleSlotsForItem(item), func(slot proto.ItemSlot) bool { return !taken[slot] })
		if slot < 0 {
			continue
		}
		at := core.EligibleSlotsForItem(item)[slot]
		taken[at] = true
		player.Equipment.Items[at].Id = id
		if p := src.professions[id]; p != proto.Profession_ProfessionUnknown {
			player.Profession1 = p
		}
	}
	return &build{spec: s, player: player, source: source}
}

// A build for each item with an effect, each item set, and each enchant with an effect on the first item by id that
// it fits, that has no item effect and that the class can wear.
func (s *specBuild) gearBuilds(src *sources) []*build {
	var builds []*build
	add := func(b *build) {
		if b != nil {
			builds = append(builds, b)
		}
	}
	for _, it := range src.items {
		if core.HasItemEffect(it.Id) {
			add(s.withGear(src, fmt.Sprintf("item %d (%s)", it.Id, it.Name), it.Id))
			if it.Type == proto.ItemType_ItemTypeNeck {
				// A Shattered Sun Pendant casts another spell for the Scryers.
				b := s.withGear(src, fmt.Sprintf("item %d (%s), Scryers", it.Id, it.Name), it.Id)
				if b != nil {
					b.player.ShattFaction = proto.ShattrathFaction_ShattrathFactionScryer
				}
				add(b)
			}
		}
	}
	for _, id := range slices.Sorted(maps.Keys(src.sets)) {
		if len(src.sets[id]) > 1 {
			b := s.withGear(src, fmt.Sprintf("item set %d", id), src.sets[id]...)
			if p := src.setProfessions[id]; b != nil && p != proto.Profession_ProfessionUnknown {
				b.player.Profession1 = p // The ItemSet row gates the bonuses on a profession the pieces do not need.
			}
			add(b)
		}
	}
	for _, effect := range src.effects {
		for _, it := range src.items {
			item, ok := s.usable(it.Id)
			if !ok || core.HasItemEffect(it.Id) || !enchantFits(effect, item) {
				continue
			}
			if b := s.withGear(src, fmt.Sprintf("enchant %d", effect), it.Id); b != nil {
				b.player.Equipment.Items[core.EligibleSlotsForItem(item)[0]].Enchant = effect
				builds = append(builds, b)
			}
			break
		}
	}
	return builds
}

// What the consumables of one build have in common: which of its exclusive group each is, and the profession they need
// beside Engineering.
type consumablesOfABuild struct {
	inGroup    int
	profession proto.Profession
}

// The builds with the database's consumables, all of them as extra ids. Of an exclusive group a build applies only the
// first, so each member of a group is in a build of its own, and so are those of a further profession. The last one has
// every consumable flag on and the last drums.
func (s *specBuild) consumableBuilds(src *sources) []*build {
	var builds []*build
	add := func(consumes *proto.ConsumesSpec, profession proto.Profession) {
		player := googleClone(s.source)
		player.Consumables = consumes
		player.Profession1 = proto.Profession_Engineering // Most explosives need it.
		if profession != proto.Profession_ProfessionUnknown {
			player.Profession2 = profession
		}
		builds = append(builds, &build{spec: s, player: player, source: fmt.Sprintf("consumables %d", len(builds))})
	}
	specs := map[consumablesOfABuild]*proto.ConsumesSpec{}
	inGroup := map[string]int{}
	for _, cons := range src.consumables {
		var of consumablesOfABuild
		if cons.GroupKey != "" {
			of.inGroup = inGroup[cons.GroupKey]
			inGroup[cons.GroupKey]++
		}
		if cons.RequiredProfession != proto.Profession_Engineering {
			of.profession = cons.RequiredProfession
		}
		if specs[of] == nil {
			specs[of] = &proto.ConsumesSpec{}
			add(specs[of], of.profession)
		}
		specs[of].ExtraIds = append(specs[of].ExtraIds, cons.Id)
	}
	flags := &proto.ConsumesSpec{}
	enableFlags(flags.ProtoReflect())
	add(flags, proto.Profession_Leatherworking) // The drums need it.
	return builds
}

// Turns on every flag of m and sets every enum to its last value, leaving its ids and lists alone.
func enableFlags(m protoreflect.Message) {
	fields := m.Descriptor().Fields()
	for i := range fields.Len() {
		fd := fields.Get(i)
		if fd.IsList() || fd.IsMap() {
			continue
		}
		switch fd.Kind() {
		case protoreflect.BoolKind:
			m.Set(fd, protoreflect.ValueOfBool(true))
		case protoreflect.EnumKind:
			values := fd.Enum().Values()
			m.Set(fd, protoreflect.ValueOfEnum(values.Get(values.Len()-1).Number()))
		}
	}
}

// Whether an enchant with an effect fits the item: TBC's core has no check of its own, so the rows of the effect
// are read through itemfit.
func enchantFits(effect int32, item *core.Item) bool {
	e := core.GetEnchantByEffectID(effect)
	if e == nil {
		return false
	}
	return itemfit.EnchantFits(itemfit.Enchant{Type: e.Type, EnchantType: e.EnchantType, ExtraTypes: e.ExtraTypes},
		itemfit.Item{Type: item.Type, HandType: item.HandType, WeaponType: item.WeaponType, RangedType: item.RangedWeaponType})
}

// A build for each preset encounter, with its targets' inputs as they are, and again with every bool input on.
func (s *specBuild) encounterBuilds() []*build {
	var builds []*build
	for _, preset := range core.PresetEncounters {
		for _, inputs := range []bool{false, true} {
			encounter := core.MakeSingleTargetEncounter(0)
			encounter.Targets = nil
			for _, t := range preset.Targets {
				target := googleClone(t.Target)
				for _, input := range target.TargetInputs {
					if inputs && input.InputType == proto.InputType_Bool {
						input.BoolValue = true
					}
				}
				encounter.Targets = append(encounter.Targets, target)
			}
			builds = append(builds, &build{spec: s, player: googleClone(s.source), encounter: encounter, source: "encounter " + preset.Path})
		}
	}
	return builds
}

func googleClone[M googleProto.Message](m M) M { return googleProto.Clone(m).(M) }

// The database's items, enchant rows and random suffixes. Items come from its items, then its consumables and item
// icons, so an id the items name keeps that name and level.
func databaseEntries(db *proto.UIDatabase) ([]Item, []EnchantRow, []Suffix) {
	var items []Item
	for _, it := range db.Items {
		items = append(items, Item{ID: it.Id, Name: it.Name, Level: it.ScalingOptions[0].GetIlvl()})
	}
	for _, cons := range db.Consumables {
		items = append(items, Item{ID: cons.Id, Name: cons.Name})
	}
	for _, icon := range db.ItemIcons {
		items = append(items, Item{ID: icon.Id, Name: icon.Name})
	}
	var enchants []EnchantRow
	for _, e := range db.Enchants {
		enchants = append(enchants, EnchantRow{EffectID: e.EffectId, Name: e.Name, Slots: enchantSlots(e)})
	}
	var suffixes []Suffix
	for _, s := range db.RandomSuffixes {
		suffixes = append(suffixes, Suffix{ID: s.Id, Name: s.Name})
	}
	return items, enchants, suffixes
}

// The slots of the item types an enchant row fits: those of its type and extra types, a weapon's main and off
// hand, narrowed to the main hand for a two-hander or staff enchant and to the off hand for a shield or off-hand one.
func enchantSlots(e *proto.UIEnchant) []proto.ItemSlot {
	slots := itemfit.EnchantSlots(itemfit.Enchant{Type: e.Type, ExtraTypes: e.ExtraTypes})
	switch e.EnchantType {
	case proto.EnchantType_EnchantTypeTwoHand, proto.EnchantType_EnchantTypeStaff:
		slots = slices.DeleteFunc(slots, func(s proto.ItemSlot) bool { return s == proto.ItemSlot_ItemSlotOffHand })
	case proto.EnchantType_EnchantTypeShield, proto.EnchantType_EnchantTypeOffHand:
		slots = slices.DeleteFunc(slots, func(s proto.ItemSlot) bool { return s == proto.ItemSlot_ItemSlotMainHand })
	}
	slices.Sort(slots)
	return slices.Compact(slots)
}
