package openapi

import (
	"github.com/hashicorp/terraform-plugin-go/tftypes"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"testing"
)

func TestRelease005(t *testing.T) {
	for _, bad := range []string{`{}`, `{"definitions":{}}`, `{"definitions":{"a":{"type":"object","x-kubernetes-group-version-kind":"invalid"}}}`} {
		if _, err := NewFoundryFromSpecV2([]byte(bad)); err == nil {
			t.Fatal("invalid spec accepted")
		}
	}
	f, err := NewFoundryFromSpecV2([]byte(`{"swagger":"2.0","definitions":{
      "Env":{"type":"object","properties":{"name":{"type":"string"}}},
      "Pod":{"type":"object","x-kubernetes-group-version-kind":[{"group":"","version":"v1","kind":"Pod"}],
      "properties":{"env":{"type":"array","items":{"$ref":"#/definitions/Env"}}}}
    }}`))
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		typ, _, err := f.GetTypeByGVK(schema.GroupVersionKind{Version: "v1", Kind: "Pod"})
		if err != nil {
			t.Fatal(err)
		}
		elem := typ.(tftypes.Object).AttributeTypes["env"].(tftypes.List).ElementType.(tftypes.Object)
		if !elem.AttributeTypes["name"].Is(tftypes.String) {
			t.Fatal("bad element type")
		}
	}
	if _, _, err := f.GetTypeByGVK(schema.GroupVersionKind{Version: "v2", Kind: "Pod"}); err == nil {
		t.Fatal("unknown GVK accepted")
	}
}
