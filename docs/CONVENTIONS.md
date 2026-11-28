# MADS conventions (uniformity rules)

**Libraries:** `MADS_IC`, `MADS_Passive`, `MADS_Connector`, `MADS_Sensor`. Footprints: stock KiCad first, custom in `MADS.pretty`.
Power symbols: use KiCad's stock `power:` library (`+5V`, `+3V3`, `-5V`, `GND`). Net names: `+VIN`, `+5V`, `+3V3`, `-5V`, `AGND`/`GND` (decide one ground policy in the root sheet), signals `AE_IN`, `CGS_EXC`, `I2C_SCL`, `SPI_SCK`, `CAN_H`.

**Symbol naming:** IC = manufacturer orderable MPN without tape suffix (`AD7746BRUZ`). Passives = `<Type>_<Dielectric/Kind>_<Size>` (`C_NP0_0603`). Connectors = `J_<Function>_<NP>`.

**Mandatory fields on every symbol:** Reference prefix, Value, Footprint, Datasheet (URL), Description, `MPN`, `Manufacturer`, `MADS_Category`, `Verified_By`, `Notes`.

**Passive sizes:** R/C/FB 0603; 10 µF and bulk 0805; precision R = `R_MF_0603` with tolerance in the Value (`10k 0.1%`); precision/charge-amp/filter C = `C_NP0_0603`; bypass = X7R. Voltage rating in Value for bulk caps (`10uF 25V`).

**Pin rules:** pin names exactly as the datasheet; active-low as `~{NAME}`; correct electrical type; exposed pad as its own pin tied to GND; NC pins typed `no_connect`.

**Sheets:** reference designators annotated by the lead after merges (R1…, C1…) — do not hand-number. One function per sheet file. Hierarchical labels are lowercase-free uppercase snake case.

**Hold-points (carried from the requirements PDF):** TPS54331 absolute 28 V operating input vs 24 V supply + TVS clamp (SMBJ36A is too high); −5 V rail only if OPA657 circuit needs it; choose ONE acoustic ADC architecture (A: AD7625+FPGA, B: AD4003).
