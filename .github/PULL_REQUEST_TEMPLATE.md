## Summary
- What changed (`libs/*`, `schematic/*.kicad_sch`, or docs):

## Library / Schematic Checklist
- [ ] Checked `libs/docs/component_registry.csv` and KiCad stock libraries — no duplicate symbol created
- [ ] Only modified my assigned `.kicad_sch` sheet (or only `libs/**` for a library PR)
- [ ] All symbol fields populated (`MPN`, `Manufacturer`, `Datasheet`, `Footprint`, `Description`, `MADS_Category`)
- [ ] Assigned `Footprint` verified to exist in KiCad 10 stock libraries or `libs/footprints/MADS.pretty`
- [ ] Pin names, numbers, and electrical types checked pin-by-pin against the manufacturer datasheet (`Verified_By` filled by reviewer)
- [ ] `kicad-cli sch erc schematic/MADS.kicad_sch` passes with 0 errors / 0 warnings
