# MADS-Hardware

Shared KiCad 10 library + hierarchical schematic project for **MADS** (AE + CGS pump/bearing sensor board).

```
MADS-Hardware/
├── libs/
│   ├── symbols/                 MADS_IC / MADS_Passive / MADS_Connector / MADS_Sensor (.kicad_sym, 34 symbols)
│   ├── footprints/MADS.pretty/  custom footprints only (stock KiCad 10 footprints are used otherwise)
│   └── docs/component_registry.csv  every part from the requirements PDF -> library status
├── schematic/                   KiCad 10 project (MADS.kicad_pro) + 4 hierarchical sub-sheets
├── docs/                        WORKFLOW.md (how to work together), CONVENTIONS.md (naming/rules)
└── tools/bootstrap_symbols.js   one-time generator used to create the initial symbols (don't re-run)
```

**Why one repo for libs + project:** `schematic/sym-lib-table` and `schematic/fp-lib-table` use `${KIPRJMOD}/../libs/...`,
so after `git clone` KiCad 10 loads the project libraries with **zero configuration** and everyone uses the identical files.

Start here: [docs/WORKFLOW.md](docs/WORKFLOW.md) then [docs/CONVENTIONS.md](docs/CONVENTIONS.md).

> Status: all symbols pass KiCad 10 SVG export and schematic netlist resolution, and all assigned footprints exist in KiCad 10's stock libraries. However, IC pinouts still require a second-person check against each manufacturer datasheet (`Verified_By` field) before PCB layout.
