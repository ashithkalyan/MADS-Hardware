# MADS-Hardware

Shared **KiCad 10** component library + complete 5-sheet hierarchical circuit schematic for **MADS** (*Micro-Anomaly Detection Sensor* — AE + CGS pump/bearing health sensor).

```
MADS-Hardware/
├── libs/
│   ├── symbols/                 MADS_IC (18), MADS_Passive (17), MADS_Connector (6), MADS_Sensor (2) — 43 symbols
│   ├── footprints/MADS.pretty/  custom footprints only (all 43 current symbols use verified stock KiCad 10 footprints)
│   └── docs/component_registry.csv  every requirement & circuit part mapped to symbol + sheet
├── schematic/
│   ├── MADS.kicad_pro           KiCad 10 project file (project-relative sym-lib-table & fp-lib-table)
│   ├── MADS.kicad_sch           Sheet 1: Top-level architecture & inter-sheet signal bus
│   ├── power.kicad_sch          Sheet 2: 24V protection, TPS54331 +5.41V buck + Pi filter, TPS7A4700 (+5VA), LM27761+TPS7A3301 (-5VA), TLV75733 (+3V3), TLV75718 (+1V8), Star Ground NT1
│   ├── ae_chain.kicad_sch       Sheet 3: Triaxial PZT + AD8515 guard + OPA657 charge amp + OPA2890 4th-order 100-500 kHz MFB BPF + ADA4945-1 + ADR4540 + AD4003 (18-bit, 2 MSPS)
│   ├── cgs_chain.kicad_sch      Sheet 4: 316L IDE grease probe + AD8515 R1/R2 range extender + AD7746 24-bit CDC + cal header
│   └── mcu_comms.kicad_sch      Sheet 5: STM32G474RET6 (170 MHz Cortex-M4F) + 24 MHz HSE + ISOW7741 galvanic isolator + TCAN334D CAN-FD + SWD/UART/LEDs
├── docs/                        WORKFLOW.md (team Git + KiCad workflow), CONVENTIONS.md (naming & field rules)
└── tools/                       bootstrap_symbols.js, build_schematics.js
```

**Zero-setup library loading:** `schematic/sym-lib-table` and `schematic/fp-lib-table` use `${KIPRJMOD}/../libs/...`, so after `git clone https://github.com/ashithkalyan/MADS-Hardware.git` everyone opens `schematic/MADS.kicad_pro` in KiCad 10 and gets the exact same libraries and schematics immediately.

Start here: [docs/WORKFLOW.md](docs/WORKFLOW.md) and [docs/CONVENTIONS.md](docs/CONVENTIONS.md).
