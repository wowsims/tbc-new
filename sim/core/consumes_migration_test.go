package core

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"google.golang.org/protobuf/encoding/protojson"
	googleProto "google.golang.org/protobuf/proto"
)

// ui/sim/settings/migrate_consumes.test.ts runs the same table.
func TestMigrateConsumes(t *testing.T) {
	raw, err := os.ReadFile("../../ui/sim/settings/migrate_consumes_cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name            string
		ApiVersion      int32
		EnableItemSwap  bool
		Saved, Migrated json.RawMessage
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, tc := range cases {
		got, want := &proto.ConsumesSpec{}, &proto.ConsumesSpec{}
		if err := protojson.Unmarshal(tc.Saved, got); err != nil {
			t.Fatalf("%s: %v", tc.Name, err)
		}
		if err := protojson.Unmarshal(tc.Migrated, want); err != nil {
			t.Fatalf("%s: %v", tc.Name, err)
		}
		player := &proto.Player{ApiVersion: tc.ApiVersion, EnableItemSwap: tc.EnableItemSwap, Consumables: got}
		for _, pass := range []string{"once", "twice"} {
			got = MigrateConsumes(player)
			player = &proto.Player{Consumables: got}
			if !googleProto.Equal(got, want) {
				t.Errorf("%s, migrated %s: got %v, want %v", tc.Name, pass, got, want)
			}
		}
	}
}
