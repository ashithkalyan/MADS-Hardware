# Working together on MADS (Git + KiCad 10)

## 0. One-time setup (every member)
1. Install **KiCad 10** (same major version for everyone — mixing major versions rewrites files and causes diffs) and **Git** (+ optionally GitHub Desktop).
2. `git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`
3. Clone: `git clone https://github.com/ashithkalyan/MADS-Hardware.git`
4. Open `MADS-Hardware/schematic/MADS.kicad_pro` in KiCad 10. Libraries load automatically (Preferences → Manage Symbol Libraries → *Project Specific Libraries* lists `MADS_IC`, `MADS_Passive`, `MADS_Connector`, `MADS_Sensor`).
   Do **not** add the MADS libs as global libraries or copy them elsewhere — that is how duplicates start.

## 1. Repo settings on GitHub (owner)
Repo: `https://github.com/ashithkalyan/MADS-Hardware`
- GitHub → Settings → Collaborators: add teammates.
- GitHub → Settings → Branches → add rule on `main`: require a Pull Request and at least 1 approval before merging.

## 2. Who edits what (this is what makes simultaneous work possible)
KiCad schematic files are text but **do not merge well**. Rule: *one person = one file at a time.*
The four hierarchical sub-sheets are already created and wired into `MADS.kicad_sch`:

| Area | File | Owner |
|---|---|---|
| Library (symbols/footprints) | `libs/**` | via PR only, any member |
| Root sheet (block-level wiring of sheets) | `schematic/MADS.kicad_sch` | lead only |
| Power & Protection (input, TVS, buck, LDO, −5 V) | `schematic/power.kicad_sch` | member A |
| AE Analog Chain (PZT, OPA657, filter, ADC driver) | `schematic/ae_chain.kicad_sch` | member B |
| CGS Capacitance Chain (IDE, AD8515, AD7746) | `schematic/cgs_chain.kicad_sch` | member C |
| MCU, ADC & Isolated CAN-FD (STM32G4, AD4003, ISOW7741, TCAN334, SWD/UART) | `schematic/mcu_comms.kicad_sch` | member D |

Cross-sheet signals go through hierarchical labels agreed on in the root sheet.

## 3. Daily routine (everyone)
```
git checkout main && git pull            # start of session
git checkout -b sheet/ae-chain-<topic>   # work on a branch
# ...edit ONLY your assigned sheet in KiCad 10, SAVE, close KiCad...
git add -A && git commit -m "AE: add charge amp stage"
git pull --rebase origin main            # get others' work
git push -u origin sheet/ae-chain-<topic>
# open a Pull Request on GitHub -> reviewer merges
```
Rules: pull before starting; commit small and often; **close KiCad before pulling/pushing**; never edit another person's sheet; never commit `*-backups`, `fp-info-cache`, `.lck` (already ignored).

## 4. Adding or changing a library part (the anti-duplicate process)
1. Search first: `libs/docs/component_registry.csv` + the KiCad symbol chooser (type the MPN). If it exists (in `MADS_*` or KiCad stock like `STM32G431CBUx`), **use it**.
2. If missing: branch `lib/<partname>`, create it in KiCad's Symbol Editor inside the right `MADS_*` library (never in a private library), follow CONVENTIONS.md.
3. Fill all fields (MPN, Manufacturer, Datasheet, Footprint, Description), add a row to `component_registry.csv`.
4. PR titled `lib: add <MPN>`. A **different** member checks the pinout against the datasheet and fills `Verified_By` before merge.
5. Changing an existing symbol = same PR process (it changes every sheet using it). Never silently edit.

## 5. If a merge conflict happens
Conflict in a `.kicad_sch` means two people edited the same sheet. Don't hand-merge: pick one version (`git checkout --theirs/--ours <file>`), and the other person re-applies their changes. Prevent it with section 2.

## 6. Before each milestone
In KiCad: Inspect → **Electrical Rules Check** must be clean, Tools → **Annotate** (lead, once, so reference designators are unique), Tools → Update Symbols from Library to check for stale symbols.
Tag releases: `git tag schematic-v1 && git push --tags`.
