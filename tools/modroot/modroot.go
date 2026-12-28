// Package modroot finds the repository. It imports the standard library alone, since a generator uses it while the
// sim's generated files do not build.
package modroot

import (
	"errors"
	"os"
	"path/filepath"
)

// The folder that holds go.mod, from the working directory up.
func Find() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", errors.New("no go.mod above the working directory")
		}
		dir = parent
	}
}
