package siml

import (
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"google.golang.org/protobuf/encoding/protojson"
	googleProto "google.golang.org/protobuf/proto"
)

// The site's requests, read with the committed name table as the site reads them.

const apiRotation = "siml 1\nspec hunter\n\npriority:\n  cast multi_shot\n"

func TestParseRequestRotation(t *testing.T) {
	r := ParseRequest(&proto.SimlParseRequest{Path: "rotation.apl.siml", Text: apiRotation}, readNames(t, "names.json"))
	if r.Error != "" || len(r.Diagnostics) > 0 {
		t.Fatalf("got error %q, diagnostics %v", r.Error, r.Diagnostics)
	}
	if r.Spec != proto.Spec_SpecHunter {
		t.Errorf("spec %v, want SpecHunter", r.Spec)
	}
	if strings.Join(r.Categories, "") != "r" {
		t.Errorf("categories %v, want [r]", r.Categories)
	}
	if n := len(r.Settings.GetPlayer().GetRotation().GetPriorityList()); n != 1 {
		t.Errorf("%d priority list items, want 1", n)
	}
}

func TestParseRequestGear(t *testing.T) {
	text := "siml 1\n\nhead lieutenant_commanders_chain_helmet\n"
	r := ParseRequest(&proto.SimlParseRequest{Path: "p1.gear.siml", Text: text}, readNames(t, "names.json"))
	if r.Error != "" || len(r.Diagnostics) > 0 {
		t.Fatalf("got error %q, diagnostics %v", r.Error, r.Diagnostics)
	}
	if strings.Join(r.Categories, "") != "g" {
		t.Errorf("categories %v, want [g]", r.Categories)
	}
	items := r.Settings.GetPlayer().GetEquipment().GetItems()
	if len(items) != 17 || items[0].Id == 0 {
		t.Errorf("items %v, want 17 with the head set", items)
	}
}

func TestParseRequestSetup(t *testing.T) {
	text := "siml 1\nspec hunter\ntalents \"-0053\"\n\nconsumables:\n\npriority:\n  cast multi_shot\n  group \"Nowhere\"\n"
	r := ParseRequest(&proto.SimlParseRequest{Path: "wowsims.siml", Text: text}, readNames(t, "names.json"))
	if r.Error != "" {
		t.Fatal(r.Error)
	}
	if got := strings.Join(r.Categories, ""); got != "trc" {
		t.Errorf("categories %q, want trc", got)
	}
	if r.Settings.GetPlayer().GetTalentsString() != "-0053" {
		t.Errorf("talents %q, want -0053", r.Settings.GetPlayer().GetTalentsString())
	}
	if len(r.Diagnostics) != 1 || !r.Diagnostics[0].Warning {
		t.Errorf("diagnostics %v, want one warning", r.Diagnostics)
	}
}

func TestParseRequestError(t *testing.T) {
	text := "siml 1\nspec hunter\n\npriority:\n  cast multi_shto\n"
	r := ParseRequest(&proto.SimlParseRequest{Path: "rotation.apl.siml", Text: text}, readNames(t, "names.json"))
	if r.Settings != nil || len(r.Categories) > 0 {
		t.Errorf("a text with an error gave settings %v, categories %v", r.Settings, r.Categories)
	}
	if len(r.Diagnostics) != 1 {
		t.Fatalf("diagnostics %v, want one", r.Diagnostics)
	}
	d := r.Diagnostics[0]
	if d.Warning || d.Code != "unknown-name" || d.StartLine != 5 || d.StartCol != 8 || d.EndLine != 5 || d.EndCol != 18 {
		t.Errorf("diagnostic %v, want the error unknown-name at 5:8-5:18", d)
	}
}

func TestParseRequestRefusesUse(t *testing.T) {
	text := "siml 1\nspec hunter\n\nuse \"default.apl.siml\"\n"
	r := ParseRequest(&proto.SimlParseRequest{Path: "wowsims.siml", Text: text}, readNames(t, "names.json"))
	if len(r.Diagnostics) != 1 || r.Diagnostics[0].Code != "use-refused" || r.Diagnostics[0].StartLine != 4 {
		t.Errorf("diagnostics %v, want use-refused on line 4", r.Diagnostics)
	}
}

func TestPrintRequest(t *testing.T) {
	names := readNames(t, "names.json")
	parsed := ParseRequest(&proto.SimlParseRequest{Path: "rotation.apl.siml", Text: apiRotation}, names)
	r := PrintRequest(&proto.SimlPrintRequest{Section: "apl", Spec: proto.Spec_SpecHunter, Settings: parsed.Settings}, names)
	if r.Error != "" || len(r.Diagnostics) > 0 || r.Text != apiRotation {
		t.Errorf("got text %q, error %q, diagnostics %v; want %q", r.Text, r.Error, r.Diagnostics, apiRotation)
	}

	setup := PrintRequest(&proto.SimlPrintRequest{Spec: proto.Spec_SpecHunter, Settings: parsed.Settings, Categories: []string{"r", "c"}}, names)
	if want := "siml 1\nspec hunter\n\nconsumables:\n\npriority:\n  cast multi_shot\n"; setup.Text != want {
		t.Errorf("full setup %q, error %q; want %q", setup.Text, setup.Error, want)
	}
}

// testdata/page.json is what the site's SIML export sends for the damage warrior's page as it opens, every category
// ticked, with a batch of real items, sources and an enchant preset. The page exports the batch of the mode it shows,
// and the file holds the selections of both Drops and Combinations.
func TestPageSettingsReadBackAsPrinted(t *testing.T) {
	names := readNames(t, "names.json")
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	page := &proto.IndividualSimSettings{}
	if err := protojson.Unmarshal(data, page); err != nil {
		t.Fatal(err)
	}
	categories := []string{"g", "t", "r", "c", "m", "x", "e", "u", "b"}
	printed := PrintRequest(&proto.SimlPrintRequest{Spec: proto.Spec_SpecDpsWarrior, Settings: page, Categories: categories}, names)
	if printed.Error != "" || len(printed.Diagnostics) > 0 {
		t.Fatalf("print gave error %q, diagnostics %v", printed.Error, printed.Diagnostics)
	}
	read := ParseRequest(&proto.SimlParseRequest{Path: "wowsims.siml", Text: printed.Text}, names)
	if read.Error != "" || len(read.Diagnostics) > 0 {
		t.Fatalf("read gave error %q, diagnostics %v of\n%s", read.Error, read.Diagnostics, printed.Text)
	}
	if read.Spec != proto.Spec_SpecDpsWarrior {
		t.Errorf("spec %v, want SpecDpsWarrior", read.Spec)
	}
	if read := slices.Sorted(slices.Values(read.Categories)); !slices.Equal(read, slices.Sorted(slices.Values(categories))) {
		t.Errorf("categories %v, want %v", read, categories)
	}
	got, want := Normalize(read.Settings, names, read.Spec), Normalize(page, names, read.Spec)
	if !googleProto.Equal(got, want) {
		t.Errorf("read back\n%s\nwant\n%s\nfrom\n%s", protojson.Format(got), protojson.Format(want), printed.Text)
	}
}

// The site's import takes the timings of a Simple rotation from its cooldowns, and an empty list clears the page's, so
// the text keeps both for every spec.
func TestSimpleCooldownsReadBackAsPrinted(t *testing.T) {
	names := readNames(t, "names.json")
	timed := func(spell int32, timings ...float64) *proto.Cooldown {
		return &proto.Cooldown{Id: &proto.ActionID{RawId: &proto.ActionID_SpellId{SpellId: spell}}, Timings: timings}
	}
	for number, name := range proto.Spec_name {
		spec := proto.Spec(number)
		if spec == proto.Spec_SpecUnknown {
			continue
		}
		for _, cooldowns := range []*proto.Cooldowns{
			{HpPercentForDefensives: 0.35, Cooldowns: []*proto.Cooldown{timed(20572, 0, 125.5), timed(26297, 5)}},
			{},
		} {
			rotation := &proto.APLRotation{
				Type:   proto.APLRotation_TypeSimple,
				Simple: &proto.SimpleRotation{SpecRotationJson: "{}", Cooldowns: cooldowns},
			}
			settings := &proto.IndividualSimSettings{Player: &proto.Player{Rotation: rotation}}
			printed := PrintRequest(&proto.SimlPrintRequest{Spec: spec, Settings: settings, Categories: []string{"r"}}, names)
			if printed.Error != "" || len(printed.Diagnostics) > 0 {
				t.Errorf("%s: print gave error %q, diagnostics %v", name, printed.Error, printed.Diagnostics)
				continue
			}
			read := ParseRequest(&proto.SimlParseRequest{Path: "wowsims.siml", Text: printed.Text}, names)
			if got := read.Settings.GetPlayer().GetRotation(); !googleProto.Equal(got, rotation) {
				t.Errorf("%s: read back\n%s\nwant\n%s\nfrom\n%s", name, protojson.Format(got), protojson.Format(rotation), printed.Text)
			}
		}
	}
}

// With no spec line, a rotation does not read, so the print gives the problems instead of the text.
func TestPrintRequestRefusesWhatDoesNotReadBack(t *testing.T) {
	names := readNames(t, "names.json")
	parsed := ParseRequest(&proto.SimlParseRequest{Path: "rotation.apl.siml", Text: apiRotation}, names)
	r := PrintRequest(&proto.SimlPrintRequest{Section: "apl", Settings: &proto.IndividualSimSettings{Player: &proto.Player{Rotation: parsed.Settings.Player.Rotation}}}, names)
	if r.Text != "" || len(r.Diagnostics) == 0 {
		t.Errorf("got text %q, diagnostics %v; want no text and the problems", r.Text, r.Diagnostics)
	}
}

func TestPrintRequestUnknownSection(t *testing.T) {
	r := PrintRequest(&proto.SimlPrintRequest{Section: "nowhere"}, readNames(t, "names.json"))
	if r.Error == "" || r.Text != "" {
		t.Errorf("got text %q, error %q; want an error", r.Text, r.Error)
	}
}

// A literal run as long as a file may be reads without a stack of its own length (SPEC.md §2).
func TestParseRequestReadsALongLiteralRun(t *testing.T) {
	text := "siml 1\nspec hunter\n\nvar $x = " + strings.Repeat("1s", maxSourceSize/4) + "\n"
	r := ParseRequest(&proto.SimlParseRequest{Path: "x.apl.siml", Text: text}, readNames(t, "names.json"))
	if r.Error != "" || len(r.Diagnostics) > 0 {
		t.Fatalf("got error %q, diagnostics %v, want the run read as one duration", r.Error, r.Diagnostics)
	}
}

func TestParseRequestRefusesTextLargerThanAFile(t *testing.T) {
	text := "siml 1\nspec hunter\n\n// " + strings.Repeat("x", maxSourceSize) + "\n"
	names := readNames(t, "names.json")
	if r := ParseRequest(&proto.SimlParseRequest{Path: "x.apl.siml", Text: text}, names); !strings.Contains(r.Error, "larger than") {
		t.Errorf("ParseRequest gave the error %q, want one naming the size", r.Error)
	}
}
