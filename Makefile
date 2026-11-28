SHELL := /bin/bash

PLUGIN_ID   := $(shell python3 -c "import json; print(json.load(open('package/metadata.json'))['KPlugin']['Id'])")
PREFIX      := $(HOME)/.local
INSTALL_DIR := $(PREFIX)/share/plasma/plasmoids/$(PLUGIN_ID)
MONITOR     := $(INSTALL_DIR)/contents/ui/tools/commandMonitor
BUILD_QML   := build/plasmoid
BUILD_PLUG  := build/plugin
QSB         := $(shell command -v qsb 2>/dev/null || echo /usr/lib/qt6/bin/qsb)
SHADER_DIR  := package/contents/ui/shaders

.PHONY: all configure install replace deploy build-plugin deploy-full package clean shaders help

## Default: install QML + restart shell
all: deploy

## Configure cmake (run once; re-runs automatically if CMakeCache absent)
configure: $(BUILD_QML)/CMakeCache.txt

$(BUILD_QML)/CMakeCache.txt:
	cmake -B $(BUILD_QML) -S . -DINSTALL_PLASMOID=ON -DCMAKE_INSTALL_PREFIX=$(PREFIX)

## Install QML/JS/config files only — no recompile needed
install: configure shaders
	cmake --install $(BUILD_QML)
	chmod 700 $(MONITOR)

## Restart plasmashell (detached, survives terminal close)
replace:
	@echo "Restarting plasmashell..."
	@nohup plasmashell --replace >/dev/null 2>&1 &

## Install QML + restart (normal dev loop for QML-only changes)
deploy: install replace

## Build + install C++ plugin system-wide (requires sudo; run when plugin/ changes)
build-plugin:
	cmake -B $(BUILD_PLUG) -S . -DBUILD_PLUGIN=ON -DCMAKE_INSTALL_PREFIX=/usr
	cmake --build $(BUILD_PLUG)
	sudo cmake --install $(BUILD_PLUG)

## Full rebuild: plugin + QML + restart
deploy-full: build-plugin install replace

## Package into .plasmoid zip
package:
	cmake -B build/package -S . -DPACKAGE_PLASMOID=ON -DCMAKE_INSTALL_PREFIX=$(PREFIX)
	cmake --build build/package

## Compile GLSL shaders to .qsb bundles (only changed .frag files)
SHADERS := $(patsubst %.frag,%.frag.qsb,$(wildcard $(SHADER_DIR)/*.frag))
shaders: $(SHADERS)

%.frag.qsb: %.frag
	@command -v $(QSB) >/dev/null || { echo "qsb not found; run: make QSB=/path/to/qsb (Qt 6 Shader Tools)"; exit 1; }
	$(QSB) --qt6 -o $@ $<

## Wipe all build artifacts
clean:
	rm -rf build/

help:
	@echo "Targets:"
	@echo "  deploy        install QML + restart plasmashell  [default]"
	@echo "  install       install QML/JS/config only"
	@echo "  replace       restart plasmashell only"
	@echo "  build-plugin  build + install C++ plugin (sudo)"
	@echo "  deploy-full   build-plugin + install + replace"
	@echo "  configure     cmake configure (auto-run by install)"
	@echo "  package       create .plasmoid zip"
	@echo "  shaders       compile .frag → .frag.qsb (needs qsb from Qt 6 Shader Tools)"
	@echo "  clean         remove build/"
