// Builds the complete 5-sheet MADS hierarchical circuit schematic in KiCad 10 format.
// Reads exact symbol definitions and pin coordinates from libs/symbols/*.kicad_sym and KiCad 10's power.kicad_sym.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = path.join(__dirname, '..');
const SYM_DIR = path.join(REPO, 'libs', 'symbols');
const SCH_DIR = path.join(REPO, 'schematic');
const KICAD_PWR = 'C:/Program Files/KiCad/10.0/share/kicad/symbols/power.kicad_sym';

// Deterministic UUIDv4 generator so rebuilds are clean and reproducible
let uuidCounter = 1000;
function nextUuid(tag = '') {
  uuidCounter++;
  const h = crypto.createHash('sha256').update(`mads-sch-${uuidCounter}-${tag}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// Parse all symbols from a .kicad_sym library file
function loadLibrary(libName, filePath) {
  const txt = fs.readFileSync(filePath, 'utf8');
  const map = {};
  // Top-level symbols start with \t(symbol "<name>"
  const re = /^\t\(symbol "([^"]+)"/gm;
  let m;
  while ((m = re.exec(txt)) !== null) {
    const symName = m[1];
    const start = m.index + 1; // skip leading \t
    let depth = 0, i = start, started = false;
    for (; i < txt.length; i++) {
      if (txt[i] === '(') { depth++; started = true; }
      else if (txt[i] === ')') { depth--; if (started && depth === 0) break; }
    }
    const rawBlock = txt.slice(start, i + 1);
    // Extract properties (handling escaped quotes like \"+3V3\")
    const props = {};
    const propRe = /\(property "([^"]+)" "((?:\\.|[^"\\])*)"/g;
    let pm;
    while ((pm = propRe.exec(rawBlock)) !== null) {
      if (!(pm[1] in props)) props[pm[1]] = pm[2].replace(/\\"/g, '"');
    }
    // Extract pins: (pin <type> <style> (at x y angle) ... (name "...") ... (number "..."))
    const pins = {};
    const pinRe = /\(pin (\S+) \S+\s+\(at ([-\d.]+) ([-\d.]+) ([-\d.]+)\)[\s\S]*?\(name "([^"]*)"[\s\S]*?\(number "([^"]*)"/g;
    let qm;
    while ((qm = pinRe.exec(rawBlock)) !== null) {
      pins[qm[6]] = {
        type: qm[1],
        x: parseFloat(qm[2]),
        y: parseFloat(qm[3]),
        angle: parseFloat(qm[4]),
        name: qm[5],
        num: qm[6],
      };
    }
    // Rewrite outer header `(symbol "Name"` -> `(symbol "Lib:Name"` for embedding inside (lib_symbols ...)
    const libBlock = rawBlock.replace(`(symbol "${symName}"`, `(symbol "${libName}:${symName}"`);
    map[`${libName}:${symName}`] = { libName, symName, props, pins, libBlock };
  }
  return map;
}

const LIBS = {
  ...loadLibrary('MADS_IC', path.join(SYM_DIR, 'MADS_IC.kicad_sym')),
  ...loadLibrary('MADS_Passive', path.join(SYM_DIR, 'MADS_Passive.kicad_sym')),
  ...loadLibrary('MADS_Connector', path.join(SYM_DIR, 'MADS_Connector.kicad_sym')),
  ...loadLibrary('MADS_Sensor', path.join(SYM_DIR, 'MADS_Sensor.kicad_sym')),
};
const PWR_ALL = loadLibrary('power', KICAD_PWR);
for (const k of ['power:+5VA', 'power:-5VA', 'power:+3V3', 'power:+1V8', 'power:GND', 'power:GNDA', 'power:PWR_FLAG']) {
  if (!PWR_ALL[k]) throw new Error(`Missing stock power symbol ${k}`);
  LIBS[k] = PWR_ALL[k];
}

const ROOT_UUID = '7b1c6a52-3f0e-4f7e-9a41-6d2a8e0c1f01';
const SHEET_DEFS = {
  power:     { uuid: '11111111-1111-4111-8111-111111111101', fileUuid: '22222222-2222-4222-8222-222222222201', file: 'power.kicad_sch',     name: 'Power & Protection',         page: '2', paper: 'A2', title: 'MADS - Sheet 2: 24V Protection, 5.41V Buck, and Low-Noise +/-5VA / 3.3V / 1.8V Rails' },
  ae_chain:  { uuid: '11111111-1111-4111-8111-111111111102', fileUuid: '22222222-2222-4222-8222-222222222202', file: 'ae_chain.kicad_sch',  name: 'AE Analog Chain',            page: '3', paper: 'A2', title: 'MADS - Sheet 3: PZT Guarded Charge Amp (OPA657), 100-500 kHz BPF, ADA4945-1 & AD4003 ADC' },
  cgs_chain: { uuid: '11111111-1111-4111-8111-111111111103', fileUuid: '22222222-2222-4222-8222-222222222203', file: 'cgs_chain.kicad_sch', name: 'CGS Capacitance Chain',      page: '4', paper: 'A3', title: 'MADS - Sheet 4: 316L IDE Grease Probe, AD8515 Range Extender & AD7746 24-Bit CDC' },
  mcu_comms: { uuid: '11111111-1111-4111-8111-111111111104', fileUuid: '22222222-2222-4222-8222-222222222204', file: 'mcu_comms.kicad_sch', name: 'MCU, ADC & Isolated CAN-FD', page: '5', paper: 'A2', title: 'MADS - Sheet 5: STM32G474RET6 DSP MCU, Galvanically Isolated CAN-FD (ISOW7741+TCAN334) & Debug' },
};

let pwrIdx = 1, flgIdx = 1;
const r2 = v => +(Math.round(v * 100) / 100).toFixed(2);

class SheetBuilder {
  constructor(def) {
    this.def = def;
    this.usedLibIds = new Set();
    this.items = [];
    this.rawWires = [];
    this.splitPts = [];
  }

  addSplitPt(x, y) {
    this.splitPts.push([r2(x), r2(y)]);
  }

  // Compute world position and outward unit vector in schematic space (+X right, +Y down)
  pinInfo(inst, pinNum) {
    const p = inst.sym.pins[String(pinNum)];
    if (!p) throw new Error(`Pin ${pinNum} not found on ${inst.libId}`);
    const rad = (inst.angle * Math.PI) / 180;
    const cos = Math.round(Math.cos(rad)), sin = Math.round(Math.sin(rad));
    // Rotate in symbol space (+Y up), then flip Y for schematic space (+Y down)
    const rx = p.x * cos - p.y * sin;
    const ry = p.x * sin + p.y * cos;
    const wx = r2(inst.x + rx);
    const wy = r2(inst.y - ry);
    // In symbol space, pin angle points INTO the body; outward in symbol space is (p.angle + inst.angle + 180) % 360
    const outSymDeg = ((p.angle + inst.angle + 180) % 360 + 360) % 360;
    const outRad = (outSymDeg * Math.PI) / 180;
    const dx = Math.round(Math.cos(outRad));
    const dy = -Math.round(Math.sin(outRad)); // flip Y for schematic space
    return { x: wx, y: wy, dx, dy, outSymDeg, pin: p };
  }

  place(libId, ref, value, x, y, angle = 0, extraOpts = {}) {
    const sym = LIBS[libId];
    if (!sym) throw new Error(`Unknown symbol ${libId}`);
    this.usedLibIds.add(libId);
    const sx = r2(x), sy = r2(y);
    const u = nextUuid(ref);
    const isPwr = libId.startsWith('power:');
    const hideRef = isPwr || sym.props.Reference?.startsWith('#');
    // Position Reference & Value cleanly relative to component
    const refOffY = extraOpts.refDy !== undefined ? extraOpts.refDy : (isPwr ? 2.54 : -6.35);
    const valOffY = extraOpts.valDy !== undefined ? extraOpts.valDy : (isPwr ? -3.81 : 6.35);
    const refOffX = extraOpts.refDx !== undefined ? extraOpts.refDx : 0;
    const valOffX = extraOpts.valDx !== undefined ? extraOpts.valDx : 0;

    const extraProps = [];
    if (!isPwr) {
      for (const k of ['MPN', 'Manufacturer', 'MADS_Category', 'Notes', 'Description']) {
        if (sym.props[k] !== undefined) {
          const valStr = String(extraOpts[k] ?? sym.props[k]).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
          extraProps.push(`		(property "${k}" "${valStr}"
			(at ${sx} ${sy} 0)
			(hide yes)
			(effects (font (size 1.27 1.27)))
		)`);
        }
      }
    }

    const instPath = `/${ROOT_UUID}/${this.def.uuid}`;
    this.items.push(`	(symbol
		(lib_id "${libId}")
		(at ${sx} ${sy} ${angle})
		(unit 1)
		(exclude_from_sim no)
		(in_bom ${sym.libBlock.includes('(in_bom no)') ? 'no' : 'yes'})
		(on_board yes)
		(dnp ${extraOpts.dnp ? 'yes' : 'no'})
		(uuid "${u}")
		(property "Reference" "${ref}"
			(at ${r2(sx + refOffX)} ${r2(sy + refOffY)} 0)
			${hideRef ? '(hide yes)' : ''}
			(effects (font (size 1.27 1.27)))
		)
		(property "Value" "${value}"
			(at ${r2(sx + valOffX)} ${r2(sy + valOffY)} 0)
			${libId === 'power:PWR_FLAG' ? '(hide yes)' : ''}
			(effects (font (size 1.27 1.27)))
		)
		(property "Footprint" "${sym.props.Footprint || ''}"
			(at ${sx} ${sy} 0)
			(hide yes)
			(effects (font (size 1.27 1.27)))
		)
		(property "Datasheet" "${sym.props.Datasheet || ''}"
			(at ${sx} ${sy} 0)
			(hide yes)
			(effects (font (size 1.27 1.27)))
		)
${extraProps.join('\n')}
		(instances
			(project "MADS"
				(path "${instPath}"
					(reference "${ref}")
					(unit 1)
				)
			)
		)
	)`);
    const instObj = { libId, sym, ref, value, x: sx, y: sy, angle };
    for (const pn of Object.keys(sym.pins)) {
      const pi = this.pinInfo(instObj, pn);
      this.addSplitPt(pi.x, pi.y);
    }
    return instObj;
  }

  // Place a 2-pin passive with neat right-aligned labels when vertical, top/bottom when horizontal
  placePassive(symName, ref, value, x, y, angle = 0, extra = {}) {
    const horiz = (angle === 90 || angle === 270);
    return this.place(`MADS_Passive:${symName}`, ref, value, x, y, angle, {
      refDx: horiz ? 0 : 4.45,
      refDy: horiz ? -3.18 : -1.27,
      valDx: horiz ? 0 : 4.45,
      valDy: horiz ? 3.18 : 1.27,
      ...extra,
    });
  }

  wire(x1, y1, x2, y2) {
    const ax = r2(x1), ay = r2(y1), bx = r2(x2), by = r2(y2);
    if (ax === bx && ay === by) return;
    this.rawWires.push({ x1: ax, y1: ay, x2: bx, y2: by });
    this.addSplitPt(ax, ay);
    this.addSplitPt(bx, by);
  }

  wireChain(pts) {
    for (let i = 0; i < pts.length - 1; i++) {
      this.wire(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
  }

  wireL(x1, y1, x2, y2, horizFirst = true) {
    if (r2(x1) === r2(x2) || r2(y1) === r2(y2)) {
      this.wire(x1, y1, x2, y2);
    } else if (horizFirst) {
      this.wire(x1, y1, x2, y1);
      this.wire(x2, y1, x2, y2);
    } else {
      this.wire(x1, y1, x1, y2);
      this.wire(x1, y2, x2, y2);
    }
  }

  junction(x, y) {
    this.addSplitPt(x, y);
    this.items.push(`	(junction
		(at ${r2(x)} ${r2(y)})
		(diameter 1.016)
		(color 0 0 0 0)
		(uuid "${nextUuid('j')}")
	)`);
  }

  noConnect(inst, pinNum) {
    const p = this.pinInfo(inst, pinNum);
    this.items.push(`	(no_connect
		(at ${p.x} ${p.y})
		(uuid "${nextUuid('nc')}")
	)`);
  }

  label(name, x, y, angle = 0) {
    const just = angle === 180 ? 'right bottom' : 'left bottom';
    this.items.push(`	(label "${name}"
		(at ${r2(x)} ${r2(y)} ${angle})
		(effects (font (size 1.27 1.27)) (justify ${just}))
		(uuid "${nextUuid('lbl-' + name)}")
	)`);
  }

  hLabel(name, shape, x, y, angle = 0) {
    const just = angle === 180 ? 'right' : 'left';
    this.items.push(`	(hierarchical_label "${name}"
		(shape ${shape})
		(at ${r2(x)} ${r2(y)} ${angle})
		(effects (font (size 1.27 1.27)) (justify ${just}))
		(uuid "${nextUuid('hlbl-' + name)}")
	)`);
  }

  // Attach a local net label onto a pin via an outward wire stub
  pinLabel(inst, pinNum, netName, stub = 7.62) {
    const p = this.pinInfo(inst, pinNum);
    const ex = r2(p.x + p.dx * stub);
    const ey = r2(p.y + p.dy * stub);
    this.wire(p.x, p.y, ex, ey);
    const ang = p.dx < 0 ? 180 : 0;
    this.label(netName, ex, ey, ang);
    return { x: ex, y: ey };
  }

  // Attach a hierarchical label onto a pin via an outward wire stub
  pinHLabel(inst, pinNum, netName, shape, stub = 8.89) {
    const p = this.pinInfo(inst, pinNum);
    const ex = r2(p.x + p.dx * stub);
    const ey = r2(p.y + p.dy * stub);
    this.wire(p.x, p.y, ex, ey);
    const ang = p.dx < 0 ? 180 : 0;
    this.hLabel(netName, shape, ex, ey, ang);
    return { x: ex, y: ey };
  }

  // Place a KiCad global power symbol at (x, y)
  powerSym(pwrName, x, y, angle = 0) {
    const isFlg = pwrName === 'PWR_FLAG';
    const ref = isFlg ? `#FLG${String(flgIdx++).padStart(3, '0')}` : `#PWR${String(pwrIdx++).padStart(3, '0')}`;
    const isGnd = pwrName === 'GND' || pwrName === 'GNDA';
    return this.place(`power:${pwrName}`, ref, pwrName, x, y, angle, {
      valDy: isGnd ? 3.81 : (angle === 180 ? 3.81 : -3.81),
    });
  }

  // Wire a pin directly to a global power symbol
  pinPower(inst, pinNum, pwrName, stub = 3.81) {
    const p = this.pinInfo(inst, pinNum);
    const isGnd = pwrName === 'GND' || pwrName === 'GNDA';
    let ex = p.x, ey = p.y;
    if (p.dx !== 0) {
      ex = r2(p.x + p.dx * stub);
      this.wire(p.x, p.y, ex, p.y);
      const vy = r2(p.y + (isGnd ? 2.54 : -2.54));
      this.wire(ex, p.y, ex, vy);
      ey = vy;
    } else {
      ey = r2(p.y + p.dy * stub);
      this.wire(p.x, p.y, ex, ey);
    }
    const ang = (!isGnd && p.dy > 0) ? 180 : 0;
    this.powerSym(pwrName, ex, ey, ang);
    return { x: ex, y: ey };
  }

  // Join multiple pins on the same horizontal side (top or bottom) onto a clean horizontal bus bar
  busHorizontal(pinsSpec, busY, attachFn) {
    const pts = pinsSpec.map(([inst, pnum]) => this.pinInfo(inst, pnum)).sort((a, b) => a.x - b.x);
    pts.forEach(p => this.wire(p.x, p.y, p.x, busY));
    for (let i = 0; i < pts.length - 1; i++) {
      this.wire(pts[i].x, busY, pts[i + 1].x, busY);
      if (i > 0) this.junction(pts[i].x, busY);
    }
    if (attachFn) attachFn(pts[0].x, pts[pts.length - 1].x, busY);
  }

  // Draw a tidy section box + bold section header + optional engineering note
  sectionBox(x, y, w, h, title, note = '') {
    this.items.push(`	(rectangle
		(start ${r2(x)} ${r2(y)})
		(end ${r2(x + w)} ${r2(y + h)})
		(stroke (width 0.1524) (type dash))
		(fill (type none))
		(uuid "${nextUuid('box')}")
	)`);
    this.text(title, x + 2.54, y + 4.5, 2.0, true);
    if (note) this.text(note, x + 2.54, y + 9.0, 1.27, false);
  }

  text(str, x, y, size = 1.5, bold = false) {
    const esc = str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    this.items.push(`	(text "${esc}"
		(exclude_from_sim no)
		(at ${r2(x)} ${r2(y)} 0)
		(effects (font (size ${size} ${size}) ${bold ? '(bold yes)' : ''}) (justify left bottom))
		(uuid "${nextUuid('txt')}")
	)`);
  }

  // Place a neat decoupling capacitor column between a rail (power sym or local label) and ground
  decoupleRow(x0, y0, rail, gndSym, caps) {
    // caps = [[ref, symName, val], ...]
    const topY = r2(y0 - 7.62), botY = r2(y0 + 7.62);
    const placed = caps.map(([ref, sym, val], idx) =>
      this.placePassive(sym, ref, val, r2(x0 + idx * 17.78), y0, 0)
    );
    this.busHorizontal(placed.map(c => [c, '1']), topY, (xL, xR, by) => {
      const tapX = r2(xL - 5.08);
      this.wire(tapX, by, xL, by);
      if (placed.length > 1) this.junction(xL, by);
      if (rail.startsWith('power:')) {
        this.wire(tapX, by, tapX, r2(by - 2.54));
        this.powerSym(rail.slice(6), tapX, r2(by - 2.54), 0);
      } else {
        this.label(rail, tapX, by, 180);
      }
    });
    this.busHorizontal(placed.map(c => [c, '2']), botY, (xL, xR, by) => {
      const tapX = r2(xL - 5.08);
      this.wire(tapX, by, xL, by);
      if (placed.length > 1) this.junction(xL, by);
      if (gndSym.startsWith('power:')) {
        this.wire(tapX, by, tapX, r2(by + 2.54));
        this.powerSym(gndSym.slice(6), tapX, r2(by + 2.54), 0);
      } else {
        this.label(gndSym, tapX, by, 180);
      }
    });
  }

  serialize() {
    // Automatically split any horizontal/vertical wire at every T-junction / pin point on it
    const wireItems = [];
    const seenSeg = new Set();
    for (const w of this.rawWires) {
      if (w.y1 === w.y2) {
        const y = w.y1, lo = Math.min(w.x1, w.x2), hi = Math.max(w.x1, w.x2);
        const xs = [lo, hi];
        for (const [px, py] of this.splitPts) {
          if (Math.abs(py - y) < 0.005 && px > lo + 0.005 && px < hi - 0.005) xs.push(px);
        }
        const uxs = [...new Set(xs.map(r2))].sort((a, b) => a - b);
        for (let i = 0; i < uxs.length - 1; i++) {
          const key = `H:${y}:${uxs[i]}:${uxs[i + 1]}`;
          if (!seenSeg.has(key)) {
            seenSeg.add(key);
            wireItems.push(`	(wire\n		(pts (xy ${uxs[i]} ${y}) (xy ${uxs[i + 1]} ${y}))\n		(stroke (width 0) (type default))\n		(uuid "${nextUuid('w')}")\n	)`);
          }
        }
      } else if (w.x1 === w.x2) {
        const x = w.x1, lo = Math.min(w.y1, w.y2), hi = Math.max(w.y1, w.y2);
        const ys = [lo, hi];
        for (const [px, py] of this.splitPts) {
          if (Math.abs(px - x) < 0.005 && py > lo + 0.005 && py < hi - 0.005) ys.push(py);
        }
        const uys = [...new Set(ys.map(r2))].sort((a, b) => a - b);
        for (let i = 0; i < uys.length - 1; i++) {
          const key = `V:${x}:${uys[i]}:${uys[i + 1]}`;
          if (!seenSeg.has(key)) {
            seenSeg.add(key);
            wireItems.push(`	(wire\n		(pts (xy ${x} ${uys[i]}) (xy ${x} ${uys[i + 1]}))\n		(stroke (width 0) (type default))\n		(uuid "${nextUuid('w')}")\n	)`);
          }
        }
      } else {
        wireItems.push(`	(wire\n		(pts (xy ${w.x1} ${w.y1}) (xy ${w.x2} ${w.y2}))\n		(stroke (width 0) (type default))\n		(uuid "${nextUuid('w')}")\n	)`);
      }
    }

    const libBlocks = [...this.usedLibIds].map(id => '\t\t' + LIBS[id].libBlock.replace(/\n/g, '\n\t')).join('\n');
    return `(kicad_sch
	(version 20260306)
	(generator "eeschema")
	(generator_version "10.0")
	(uuid "${this.def.fileUuid}")
	(paper "${this.def.paper}")
	(title_block
		(title "${this.def.title}")
		(date "2026-11-28")
		(rev "1.0")
		(company "MADS Team - SJBIT")
	)
	(lib_symbols
${libBlocks}
	)
${this.items.join('\n')}
${wireItems.join('\n')}
	(sheet_instances
		(path "/"
			(page "1")
		)
	)
)
`;
  }
}

// =========================================================================
// SHEET 2: POWER & PROTECTION (power.kicad_sch, A2: 594 x 420 mm)
// =========================================================================
function buildPowerSheet() {
  const s = new SheetBuilder(SHEET_DEFS.power);

  // --- Box 1: 24V Input, Fuse, Bidirectional TVS, and PMOS Reverse-Polarity Guard ---
  s.sectionBox(20, 20, 255, 115,
    '1. 24V INDUSTRIAL INPUT, SURGE CLAMP & REVERSE-POLARITY PROTECTION',
    'HOLD-POINT: TPS54331 max operating VIN = 28V (30V abs max). Keep field supply <= 26V with SMBJ24CA, or swap U10 to 36V-rated TPS54302 for 32V surges.');

  const J5 = s.place('MADS_Connector:J_Power_2P', 'J5', '24V_DC_IN', 45.72, 66.04, 180);
  // Note: J_Power_2P rotated 180 puts pins on RIGHT side! Let's check with pinInfo!
  const j5p1 = s.pinInfo(J5, '1'), j5p2 = s.pinInfo(J5, '2');
  s.pinPower(J5, '2', 'GND', 3.81);

  const F1 = s.placePassive('Fuse_PTC_1812', 'F1', '500mA_PTC', 76.2, j5p1.y, 90);
  const f1p1 = s.pinInfo(F1, '1'), f1p2 = s.pinInfo(F1, '2');
  // Wire J5 pin 1 to whichever side of F1 is on the left
  const [fL, fR] = f1p1.x < f1p2.x ? [f1p1, f1p2] : [f1p2, f1p1];
  s.wire(j5p1.x, j5p1.y, fL.x, fL.y);

  // TVS D1 across fused node and GND
  const tvsX = 104.14;
  s.wire(fR.x, fR.y, tvsX, fR.y);
  const D1 = s.placePassive('TVS_BiDir_SMB', 'D1', 'SMBJ24CA', tvsX, r2(fR.y + 17.78), 0);
  const d1p1 = s.pinInfo(D1, '1');
  s.wire(tvsX, fR.y, d1p1.x, d1p1.y);
  s.junction(tvsX, fR.y);
  s.pinPower(D1, '2', 'GND', 3.81);

  // Q1 P-MOSFET Reverse-Polarity Protection: Drain receives fused input, Source outputs V_PROT (body diode forward conducts initially, then Vgs turns channel on)
  // Rotate Q1 or wire via local nodes cleanly so Vgs Zener D3 (12V) + R22 (100k) is crystal clear!
  const Q1 = s.place('MADS_Passive:Q_PMOS_RPP_SOT23', 'Q1', 'DMP4025SSD', 147.32, 66.04, 0);
  const qD = s.pinInfo(Q1, '3'), qS = s.pinInfo(Q1, '2'), qG = s.pinInfo(Q1, '1');
  // Connect fused node to Drain (bottom pin -> route neatly around)
  s.wireChain([[tvsX, fR.y], [127.0, fR.y], [127.0, r2(qD.y + 5.08)], [qD.x, r2(qD.y + 5.08)], [qD.x, qD.y]]);
  // Zener clamp D3 (12V: K=1 at V_PROT/Source, A=2 at Gate) + R22 (100k from Gate to GND)
  const vprotY = r2(qS.y - 5.08);
  s.wire(qS.x, qS.y, qS.x, vprotY);
  const zX = 172.72;
  s.wire(qS.x, vprotY, zX, vprotY);
  s.junction(qS.x, vprotY);
  // PWR_FLAG on V_PROT + TestPoint TP1 + Label V_PROT
  s.wire(qS.x, vprotY, qS.x, r2(vprotY - 3.81));
  s.powerSym('PWR_FLAG', qS.x, r2(vprotY - 3.81), 0);

  const D3 = s.placePassive('D_Zener_SOD123', 'D3', '12V_MMSZ5242B', zX, r2(vprotY + 12.7), 180); // 180 puts K (pin 1) at TOP!
  const d3K = s.pinInfo(D3, '1'), d3A = s.pinInfo(D3, '2');
  s.wire(zX, vprotY, d3K.x, d3K.y);
  s.junction(zX, vprotY);

  // Wire Gate to D3 Anode + R22 (100k) to GND
  const gateNodeY = r2(d3A.y + 3.81);
  s.wire(d3A.x, d3A.y, zX, gateNodeY);
  s.wireChain([[qG.x, qG.y], [r2(qG.x - 5.08), qG.y], [r2(qG.x - 5.08), gateNodeY], [zX, gateNodeY]]);
  s.junction(zX, gateNodeY);
  const R22 = s.placePassive('R_0603', 'R22', '100k', zX, r2(gateNodeY + 10.16), 0);
  const r22p1 = s.pinInfo(R22, '1');
  s.wire(zX, gateNodeY, r22p1.x, r22p1.y);
  s.pinPower(R22, '2', 'GND', 3.81);

  // Output label V_PROT + Input bulk decoupling C20 (10uF 50V) & C21 (100nF 50V)
  const outProtX = 203.2;
  s.wire(zX, vprotY, outProtX, vprotY);
  s.label('V_PROT', outProtX, vprotY, 0);
  const TP1 = s.place('MADS_Connector:TestPoint', 'TP1', 'TP_VPROT', 220.98, vprotY, 0);
  const tp1p = s.pinInfo(TP1, '1');
  s.wire(outProtX, vprotY, tp1p.x, tp1p.y);
  s.junction(outProtX, vprotY);

  s.decoupleRow(223.52, 96.52, 'V_PROT', 'power:GND', [
    ['C20', 'C_X7R_0805', '10uF_50V'],
    ['C21', 'C_X7R_0603', '100nF_50V'],
  ]);

  // --- Box 2: U10 TPS54331 Step-Down Buck (24V -> +5.41V Intermediate Pre-Regulator + Pi Filter) ---
  s.sectionBox(285, 20, 290, 145,
    '2. U10: TPS54331 STEP-DOWN BUCK + PI EMI FILTER (+5.41V INTERMEDIATE BUS)',
    'Set to +5.41V (R20=57.6k, R21=10k) so downstream TLV75733 & LM27761 stay <5.5V max VIN while giving TPS7A4700 410mV headroom.');

  const U10 = s.place('MADS_IC:TPS54331DDA', 'U10', 'TPS54331DDA', 370.84, 78.74, 0);
  // VIN (pin 2, Top) <- V_PROT
  const u10vin = s.pinInfo(U10, '2');
  s.wire(u10vin.x, u10vin.y, u10vin.x, r2(u10vin.y - 5.08));
  s.label('V_PROT', u10vin.x, r2(u10vin.y - 5.08), 0);
  // GND (7) & EP (9) on Bottom -> GND
  s.busHorizontal([[U10, '7'], [U10, '9']], r2(s.pinInfo(U10, '7').y + 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(xL, by);
    s.powerSym('GND', mx, r2(by + 2.54), 0);
  });
  // EN (pin 3, Left): pull-up/float via R23 (100k to V_PROT) so deterministic enable
  const R23 = s.placePassive('R_0603', 'R23', '100k', 312.42, s.pinInfo(U10, '3').y, 90);
  const [r23L, r23R] = s.pinInfo(R23, '1').x < s.pinInfo(R23, '2').x ? [s.pinInfo(R23, '1'), s.pinInfo(R23, '2')] : [s.pinInfo(R23, '2'), s.pinInfo(R23, '1')];
  s.wire(r23R.x, r23R.y, s.pinInfo(U10, '3').x, s.pinInfo(U10, '3').y);
  s.wire(r23L.x, r23L.y, r2(r23L.x - 5.08), r23L.y);
  s.label('V_PROT', r2(r23L.x - 5.08), r23L.y, 180);

  // SS (pin 4, Left): C22 (10nF soft-start) to GND
  const ssP = s.pinInfo(U10, '4');
  const ssX = 335.28;
  s.wire(ssX, ssP.y, ssP.x, ssP.y);
  const C22 = s.placePassive('C_X7R_0603', 'C22', '10nF', ssX, r2(ssP.y + 12.7), 0);
  s.wire(ssX, ssP.y, s.pinInfo(C22, '1').x, s.pinInfo(C22, '1').y);
  s.pinPower(C22, '2', 'GND', 2.54);

  // VSENSE (pin 5, Left): connected to feedback node BUCK_FB
  s.pinLabel(U10, '5', 'BUCK_FB', 7.62);

  // COMP (pin 6, Left): Type-II compensation R24 (13k) + C23 (2.2nF) to GND, C24 (22pF NP0) in parallel
  const compP = s.pinInfo(U10, '6');
  const compX1 = 317.5, compX2 = 299.72;
  s.wire(compX2, compP.y, compP.x, compP.y);
  s.junction(compX1, compP.y);
  const R24 = s.placePassive('R_MF_0603', 'R24', '13k_0.1%', compX1, r2(compP.y + 15.24), 0);
  s.wire(compX1, compP.y, s.pinInfo(R24, '1').x, s.pinInfo(R24, '1').y);
  const C23 = s.placePassive('C_X7R_0603', 'C23', '2.2nF', compX1, r2(compP.y + 27.94), 0);
  s.wire(s.pinInfo(R24, '2').x, s.pinInfo(R24, '2').y, s.pinInfo(C23, '1').x, s.pinInfo(C23, '1').y);
  s.pinPower(C23, '2', 'GND', 2.54);
  const C24 = s.placePassive('C_NP0_0603', 'C24', '22pF', compX2, r2(compP.y + 21.59), 0);
  s.wire(compX2, compP.y, s.pinInfo(C24, '1').x, s.pinInfo(C24, '1').y);
  s.pinPower(C24, '2', 'GND', 2.54);

  // BOOT (pin 1, Right) & PH (pin 8, Right): C25 (100nF) bootstrap, D2 (B340A) catch diode, L1 (15uH) inductor -> +5V4_BUCK -> L2 (4.7uH) Pi filter -> +5V4_PRE
  const bootP = s.pinInfo(U10, '1'), phP = s.pinInfo(U10, '8');
  const C25 = s.placePassive('C_X7R_0603', 'C25', '100nF', 403.86, bootP.y, 90);
  const [c25L, c25R] = s.pinInfo(C25, '1').x < s.pinInfo(C25, '2').x ? [s.pinInfo(C25, '1'), s.pinInfo(C25, '2')] : [s.pinInfo(C25, '2'), s.pinInfo(C25, '1')];
  s.wire(bootP.x, bootP.y, c25L.x, c25L.y);
  const phNodeX = 419.1;
  s.wire(phP.x, phP.y, phNodeX, phP.y);
  s.wireChain([[c25R.x, c25R.y], [phNodeX, c25R.y], [phNodeX, phP.y]]);
  s.junction(phNodeX, phP.y);

  // Catch Schottky D2 (B340A: K=pin1 at PH, A=pin2 at GND)
  const D2 = s.placePassive('D_Schottky_SMA', 'D2', 'B340A', phNodeX, r2(phP.y + 17.78), 180);
  s.wire(phNodeX, phP.y, s.pinInfo(D2, '1').x, s.pinInfo(D2, '1').y);
  s.pinPower(D2, '2', 'GND', 2.54);

  // L1 (15uH) -> buckNodeX -> feedback divider R20 (57.6k) / R21 (10k) + C26 (22uF) -> L2 (4.7uH) -> +5V4_PRE + C27 (22uF) + PWR_FLAG
  const L1 = s.placePassive('L_Power', 'L1', '15uH_SRN6045', 439.42, phP.y, 90);
  const [l1L, l1R] = s.pinInfo(L1, '1').x < s.pinInfo(L1, '2').x ? [s.pinInfo(L1, '1'), s.pinInfo(L1, '2')] : [s.pinInfo(L1, '2'), s.pinInfo(L1, '1')];
  s.wire(phNodeX, phP.y, l1L.x, l1L.y);

  const buckOutX1 = 462.28, buckOutX2 = 482.6;
  s.wire(l1R.x, l1R.y, buckOutX2, phP.y);
  s.junction(buckOutX1, phP.y);
  s.junction(buckOutX2, phP.y);

  // C26 (22uF) first Pi cap
  const C26 = s.placePassive('C_X7R_0805', 'C26', '22uF_16V', buckOutX1, r2(phP.y + 17.78), 0);
  s.wire(buckOutX1, phP.y, s.pinInfo(C26, '1').x, s.pinInfo(C26, '1').y);
  s.pinPower(C26, '2', 'GND', 2.54);

  // Feedback divider R20 (57.6k 0.1%) & R21 (10k 0.1%) tapping buckOutX2 -> BUCK_FB
  const R20 = s.placePassive('R_MF_0603', 'R20', '57.6k_0.1%', buckOutX2, r2(phP.y + 15.24), 0);
  s.wire(buckOutX2, phP.y, s.pinInfo(R20, '1').x, s.pinInfo(R20, '1').y);
  const fbMidY = r2(s.pinInfo(R20, '2').y + 3.81);
  s.wire(buckOutX2, s.pinInfo(R20, '2').y, buckOutX2, fbMidY);
  s.wire(buckOutX2, fbMidY, r2(buckOutX2 + 7.62), fbMidY);
  s.junction(buckOutX2, fbMidY);
  s.label('BUCK_FB', r2(buckOutX2 + 7.62), fbMidY, 0);
  const R21 = s.placePassive('R_MF_0603', 'R21', '10k_0.1%', buckOutX2, r2(fbMidY + 10.16), 0);
  s.wire(buckOutX2, fbMidY, s.pinInfo(R21, '1').x, s.pinInfo(R21, '1').y);
  s.pinPower(R21, '2', 'GND', 2.54);

  // L2 (4.7uH Pi filter) -> +5V4_PRE
  const L2 = s.placePassive('L_Power', 'L2', '4.7uH_Pi', 510.54, phP.y, 90);
  const [l2L, l2R] = s.pinInfo(L2, '1').x < s.pinInfo(L2, '2').x ? [s.pinInfo(L2, '1'), s.pinInfo(L2, '2')] : [s.pinInfo(L2, '2'), s.pinInfo(L2, '1')];
  s.wire(buckOutX2, phP.y, l2L.x, l2L.y);

  const preBusX = 538.48;
  s.wire(l2R.x, l2R.y, r2(preBusX + 15.24), phP.y);
  s.junction(preBusX, phP.y);
  s.label('+5V4_PRE', r2(preBusX + 15.24), phP.y, 0);
  // PWR_FLAG on +5V4_PRE
  s.wire(preBusX, phP.y, preBusX, r2(phP.y - 5.08));
  s.powerSym('PWR_FLAG', preBusX, r2(phP.y - 5.08), 0);
  // C27 (22uF) second Pi cap
  const C27 = s.placePassive('C_X7R_0805', 'C27', '22uF_16V', preBusX, r2(phP.y + 17.78), 0);
  s.wire(preBusX, phP.y, s.pinInfo(C27, '1').x, s.pinInfo(C27, '1').y);
  s.pinPower(C27, '2', 'GND', 2.54);

  // --- Box 3: U11 TPS7A4700RGW Ultra-Low-Noise +5V_A Analog LDO ---
  s.sectionBox(20, 175, 255, 195,
    '3. U11: TPS7A4700 ULTRA-LOW-NOISE +5.0V_A ANALOG LDO (4.17 uVRMS)',
    'ANY-OUT programming: 1.4V base + 3.2V (pin 6) + 0.4V (pin 10) grounded to GNDA = exact +5.00V.');

  const U11 = s.place('MADS_IC:TPS7A4700RGW', 'U11', 'TPS7A4700RGW', 127.0, 266.7, 0);
  // Left pins: IN1(15), IN2(16), EN(13) -> +5V4_PRE
  const u11InX = 96.52;
  for (const pn of ['15', '16', '13']) {
    const p = s.pinInfo(U11, pn);
    s.wire(u11InX, p.y, p.x, p.y);
  }
  s.wire(u11InX, s.pinInfo(U11, '15').y, u11InX, s.pinInfo(U11, '13').y);
  s.junction(u11InX, s.pinInfo(U11, '16').y);
  s.wire(r2(u11InX - 10.16), s.pinInfo(U11, '15').y, u11InX, s.pinInfo(U11, '15').y);
  s.junction(u11InX, s.pinInfo(U11, '15').y);
  s.label('+5V4_PRE', r2(u11InX - 10.16), s.pinInfo(U11, '15').y, 180);

  // NR (pin 14): C28 (1uF noise-reduction cap) to GNDA
  const nrP = s.pinInfo(U11, '14');
  const nrX = 76.2;
  s.wire(nrX, nrP.y, nrP.x, nrP.y);
  const C28 = s.placePassive('C_X7R_0603', 'C28', '1uF_NR', nrX, r2(nrP.y + 15.24), 0);
  s.wire(nrX, nrP.y, s.pinInfo(C28, '1').x, s.pinInfo(C28, '1').y);
  s.pinPower(C28, '2', 'GNDA', 2.54);

  // ANY-OUT active pins 6 (3P2V) & 10 (0P4V) -> GNDA
  const strapX = 99.06;
  const p32 = s.pinInfo(U11, '6'), p04 = s.pinInfo(U11, '10');
  s.wire(strapX, p32.y, p32.x, p32.y);
  s.wire(strapX, p04.y, p04.x, p04.y);
  s.wire(strapX, p32.y, strapX, r2(p04.y + 5.08));
  s.junction(strapX, p04.y);
  s.powerSym('GNDA', strapX, r2(p04.y + 5.08), 0);
  // Unused ANY-OUT pins -> no_connect
  for (const pn of ['4', '5', '8', '9', '11', '12']) s.noConnect(U11, pn);

  // Bottom GND(7) & EP(21) -> GNDA
  s.busHorizontal([[U11, '7'], [U11, '21']], r2(s.pinInfo(U11, '7').y + 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(xL, by);
    s.powerSym('GNDA', mx, r2(by + 2.54), 0);
  });

  // Right OUT1(1), OUT2(20), SENSE(3) -> +5VA + C29 (10uF) + C30 (100nF) + TP2
  const u11OutX = 160.02;
  for (const pn of ['1', '20', '3']) {
    const p = s.pinInfo(U11, pn);
    s.wire(p.x, p.y, u11OutX, p.y);
  }
  const outTopY = s.pinInfo(U11, '1').y, outBotY = s.pinInfo(U11, '3').y;
  s.wire(u11OutX, outTopY, u11OutX, outBotY);
  s.junction(u11OutX, s.pinInfo(U11, '20').y);
  s.junction(u11OutX, outTopY);
  s.wire(u11OutX, outTopY, u11OutX, r2(outTopY - 5.08));
  s.powerSym('+5VA', u11OutX, r2(outTopY - 5.08), 0);

  const TP2 = s.place('MADS_Connector:TestPoint', 'TP2', 'TP_+5VA', 180.34, outTopY, 0);
  s.wire(u11OutX, outTopY, s.pinInfo(TP2, '1').x, s.pinInfo(TP2, '1').y);

  s.decoupleRow(205.74, 274.32, 'power:+5VA', 'power:GNDA', [
    ['C29', 'C_X7R_0805', '10uF_16V'],
    ['C30', 'C_X7R_0603', '100nF'],
  ]);
  s.decoupleRow(40.64, 330.2, '+5V4_PRE', 'power:GNDA', [
    ['C31', 'C_X7R_0805', '10uF_16V'],
  ]);

  // --- Box 4: Negative Analog Rail (-5.0V_A): U12A (LM27761 Inverter) + U12B (TPS7A3301 Negative LDO) ---
  s.sectionBox(285, 175, 290, 120,
    '4. U12A (LM27761) + U12B (TPS7A3301): LOW-NOISE -5.0V_A ANALOG RAIL',
    'LM27761 inverts +5.41V to CPOUT (~-5.3V); TPS7A3301 regulates -5.00V (R25=324k, R26=100k).');

  const U12A = s.place('MADS_IC:LM27761DSGR', 'U12', 'LM27761DSGR', 355.6, 236.22, 0);
  // Left: VIN(1) & EN(6) -> +5V4_PRE
  const invInX = 332.74;
  s.wire(invInX, s.pinInfo(U12A, '1').y, s.pinInfo(U12A, '1').x, s.pinInfo(U12A, '1').y);
  s.wire(invInX, s.pinInfo(U12A, '6').y, s.pinInfo(U12A, '6').x, s.pinInfo(U12A, '6').y);
  s.wire(invInX, s.pinInfo(U12A, '1').y, invInX, s.pinInfo(U12A, '6').y);
  s.junction(invInX, s.pinInfo(U12A, '1').y);
  s.wire(r2(invInX - 7.62), s.pinInfo(U12A, '1').y, invInX, s.pinInfo(U12A, '1').y);
  s.label('+5V4_PRE', r2(invInX - 7.62), s.pinInfo(U12A, '1').y, 180);

  // Flying capacitor C32 (1uF X7R) across C1+(8) and C1-(7)
  const c1p = s.pinInfo(U12A, '8'), c1m = s.pinInfo(U12A, '7');
  const flyX = 314.96;
  const C32 = s.placePassive('C_X7R_0603', 'C32', '1uF_FLY', flyX, r2((c1p.y + c1m.y) / 2 + 12.7), 0);
  s.wireChain([[c1p.x, c1p.y], [flyX, c1p.y], [s.pinInfo(C32, '1').x, s.pinInfo(C32, '1').y]]);
  s.wireChain([[c1m.x, c1m.y], [r2(flyX + 7.62), c1m.y], [r2(flyX + 7.62), r2(s.pinInfo(C32, '2').y + 2.54)], [flyX, r2(s.pinInfo(C32, '2').y + 2.54)], [s.pinInfo(C32, '2').x, s.pinInfo(C32, '2').y]]);

  // Bottom GND(2) & EP(9) -> GNDA
  s.busHorizontal([[U12A, '2'], [U12A, '9']], r2(s.pinInfo(U12A, '2').y + 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(xL, by);
    s.powerSym('GNDA', mx, r2(by + 2.54), 0);
  });

  // LM27761 VOUT(4) & VFB(5): tie VFB=GND via R_vfb (keep internal LDO biased per datasheet: 2.2uF cap + divider 301k/100k)
  const vout12 = s.pinInfo(U12A, '4'), vfb12 = s.pinInfo(U12A, '5');
  const auxX = 381.0;
  s.wire(vout12.x, vout12.y, auxX, vout12.y);
  const R27 = s.placePassive('R_MF_0603', 'R27', '301k_0.1%', auxX, r2(vfb12.y + 10.16), 0);
  s.wire(auxX, vout12.y, s.pinInfo(R27, '1').x, s.pinInfo(R27, '1').y);
  const vfbMidY = r2(s.pinInfo(R27, '2').y + 2.54);
  s.wire(auxX, s.pinInfo(R27, '2').y, auxX, vfbMidY);
  s.wireChain([[vfb12.x, vfb12.y], [r2(auxX - 5.08), vfb12.y], [r2(auxX - 5.08), vfbMidY], [auxX, vfbMidY]]);
  s.junction(auxX, vfbMidY);
  const R28 = s.placePassive('R_MF_0603', 'R28', '100k_0.1%', auxX, r2(vfbMidY + 10.16), 0);
  s.wire(auxX, vfbMidY, s.pinInfo(R28, '1').x, s.pinInfo(R28, '1').y);
  s.pinPower(R28, '2', 'GNDA', 2.54);

  // CPOUT(3) -> C33 (4.7uF reservoir to GNDA) -> TPS7A3301RGW (U15) IN1/IN2/EN
  const cpP = s.pinInfo(U12A, '3');
  const cpBusX = 403.86;
  s.wire(cpP.x, cpP.y, cpBusX, cpP.y);
  const C33 = s.placePassive('C_X7R_0805', 'C33', '4.7uF_16V', cpBusX, r2(cpP.y - 12.7), 180); // pin 2 at GNDA top
  s.wire(cpBusX, cpP.y, s.pinInfo(C33, '1').x, s.pinInfo(C33, '1').y);
  s.junction(cpBusX, cpP.y);
  s.pinPower(C33, '2', 'GNDA', 2.54);

  const U15 = s.place('MADS_IC:TPS7A3301RGW', 'U15', 'TPS7A3301RGW', 454.66, 236.22, 0);
  // Wire cpBusX into IN1(15), IN2(16), EN(13) (negative EN pulled to Vin enables TPS7A33!)
  const u15InX = 429.26;
  s.wire(cpBusX, cpP.y, u15InX, cpP.y);
  for (const pn of ['15', '16', '13']) {
    const p = s.pinInfo(U15, pn);
    s.wire(u15InX, p.y, p.x, p.y);
  }
  s.wire(u15InX, s.pinInfo(U15, '15').y, u15InX, s.pinInfo(U15, '13').y);
  s.junction(u15InX, s.pinInfo(U15, '15').y);
  s.junction(u15InX, s.pinInfo(U15, '16').y);

  // NR/SS (14): C34 (10nF) to GNDA
  const nr15 = s.pinInfo(U15, '14');
  const nr15X = 419.1;
  s.wire(nr15X, nr15.y, nr15.x, nr15.y);
  const C34 = s.placePassive('C_X7R_0603', 'C34', '10nF', nr15X, r2(nr15.y + 15.24), 0);
  s.wire(nr15X, nr15.y, s.pinInfo(C34, '1').x, s.pinInfo(C34, '1').y);
  s.pinPower(C34, '2', 'GNDA', 2.54);

  // Bottom GND(7) & EP(21) -> GNDA
  s.busHorizontal([[U15, '7'], [U15, '21']], r2(s.pinInfo(U15, '7').y + 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(xL, by);
    s.powerSym('GNDA', mx, r2(by + 2.54), 0);
  });

  // Right OUT1(1), OUT2(20) -> -5VA + R25 (324k) / R26 (100k) FB divider + C35 (10uF)
  const negOutX = 485.14;
  s.wire(s.pinInfo(U15, '1').x, s.pinInfo(U15, '1').y, negOutX, s.pinInfo(U15, '1').y);
  s.wire(s.pinInfo(U15, '20').x, s.pinInfo(U15, '20').y, negOutX, s.pinInfo(U15, '20').y);
  s.wire(negOutX, s.pinInfo(U15, '1').y, negOutX, s.pinInfo(U15, '20').y);
  s.junction(negOutX, s.pinInfo(U15, '1').y);
  s.junction(negOutX, s.pinInfo(U15, '20').y);
  s.wire(negOutX, s.pinInfo(U15, '1').y, negOutX, r2(s.pinInfo(U15, '1').y - 5.08));
  s.powerSym('-5VA', negOutX, r2(s.pinInfo(U15, '1').y - 5.08), 0);

  const R25 = s.placePassive('R_MF_0603', 'R25', '324k_0.1%', negOutX, r2(s.pinInfo(U15, '20').y + 12.7), 0);
  s.wire(negOutX, s.pinInfo(U15, '20').y, s.pinInfo(R25, '1').x, s.pinInfo(R25, '1').y);
  const negFbY = r2(s.pinInfo(R25, '2').y + 2.54);
  s.wire(negOutX, s.pinInfo(R25, '2').y, negOutX, negFbY);
  const fb15 = s.pinInfo(U15, '3');
  s.wireChain([[fb15.x, fb15.y], [r2(negOutX - 6.35), fb15.y], [r2(negOutX - 6.35), negFbY], [negOutX, negFbY]]);
  s.junction(negOutX, negFbY);
  const R26 = s.placePassive('R_MF_0603', 'R26', '100k_0.1%', negOutX, r2(negFbY + 10.16), 0);
  s.wire(negOutX, negFbY, s.pinInfo(R26, '1').x, s.pinInfo(R26, '1').y);
  s.pinPower(R26, '2', 'GNDA', 2.54);

  const C35 = s.placePassive('C_X7R_0805', 'C35', '10uF_16V', 530.86, 241.3, 0);
  s.pinPower(C35, '1', '-5VA', 2.54);
  s.pinPower(C35, '2', 'GNDA', 2.54);

  // --- Box 5: Digital +3.3V (U13: TLV75733), AD4003 +1.8V Core (U14: TLV75718) & Star Ground Tie (NT1) ---
  s.sectionBox(285, 305, 290, 95,
    '5. DIGITAL +3.3V (U13), AD4003 +1.8V CORE (U14) & SINGLE-POINT STAR GROUND (NT1)',
    'NT1 ties GNDA (AGND) and GND (DGND) at a single controlled PCB net-tie directly beneath AD4003.');

  // U13: TLV75733PDBV (+5V4_PRE -> +3V3)
  const U13 = s.place('MADS_IC:TLV75733PDBV', 'U13', 'TLV75733PDBV', 335.28, 353.06, 0);
  const u13in = s.pinInfo(U13, '1'), u13en = s.pinInfo(U13, '3');
  s.wireChain([[r2(u13en.x - 7.62), u13en.y], [u13en.x, u13en.y]]);
  s.wireChain([[r2(u13en.x - 3.81), u13en.y], [r2(u13en.x - 3.81), r2(u13in.y - 2.54)], [u13in.x, r2(u13in.y - 2.54)], [u13in.x, u13in.y]]);
  s.junction(r2(u13en.x - 3.81), u13en.y);
  s.label('+5V4_PRE', r2(u13en.x - 7.62), u13en.y, 180);
  s.noConnect(U13, '4');
  s.pinPower(U13, '2', 'GND', 2.54);
  const u13out = s.pinInfo(U13, '5');
  const d33X = r2(u13out.x + 10.16);
  s.wire(u13out.x, u13out.y, d33X, u13out.y);
  s.junction(d33X, u13out.y);
  s.wire(d33X, u13out.y, d33X, r2(u13out.y - 5.08));
  s.powerSym('+3V3', d33X, r2(u13out.y - 5.08), 0);
  const C36 = s.placePassive('C_X7R_0805', 'C36', '10uF_10V', d33X, r2(u13out.y + 12.7), 0);
  s.wire(d33X, u13out.y, s.pinInfo(C36, '1').x, s.pinInfo(C36, '1').y);
  s.pinPower(C36, '2', 'GND', 2.54);

  // U14: TLV75718PDBV (+3V3 -> +1V8)
  const U14 = s.place('MADS_IC:TLV75718PDBV', 'U14', 'TLV75718PDBV', 436.88, 353.06, 0);
  const u14in = s.pinInfo(U14, '1'), u14en = s.pinInfo(U14, '3');
  s.wire(r2(u14en.x - 5.08), u14en.y, u14en.x, u14en.y);
  s.wireChain([[r2(u14en.x - 5.08), u14en.y], [r2(u14en.x - 5.08), r2(u14in.y - 2.54)], [u14in.x, r2(u14in.y - 2.54)], [u14in.x, u14in.y]]);
  s.powerSym('+3V3', u14in.x, r2(u14in.y - 5.08), 0);
  s.wire(u14in.x, r2(u14in.y - 5.08), u14in.x, r2(u14in.y - 2.54));
  s.junction(u14in.x, r2(u14in.y - 2.54));
  s.noConnect(U14, '4');
  s.pinPower(U14, '2', 'GNDA', 2.54); // Return AD4003 1.8V core regulator cleanly to GNDA!
  const u14out = s.pinInfo(U14, '5');
  const d18X = r2(u14out.x + 10.16);
  s.wire(u14out.x, u14out.y, d18X, u14out.y);
  s.junction(d18X, u14out.y);
  s.wire(d18X, u14out.y, d18X, r2(u14out.y - 5.08));
  s.powerSym('+1V8', d18X, r2(u14out.y - 5.08), 0);
  const C37 = s.placePassive('C_X7R_0805', 'C37', '4.7uF_10V', d18X, r2(u14out.y + 12.7), 0);
  s.wire(d18X, u14out.y, s.pinInfo(C37, '1').x, s.pinInfo(C37, '1').y);
  s.pinPower(C37, '2', 'GNDA', 2.54);

  // NT1: Star Ground Net-Tie + PWR_FLAGs on GND and GNDA
  const NT1 = s.placePassive('NetTie_Star_GND', 'NT1', 'STAR_GND_AD4003', 530.86, 353.06, 90);
  const [ntL, ntR] = s.pinInfo(NT1, '1').x < s.pinInfo(NT1, '2').x ? [s.pinInfo(NT1, '1'), s.pinInfo(NT1, '2')] : [s.pinInfo(NT1, '2'), s.pinInfo(NT1, '1')];
  const gndAX = r2(ntL.x - 6.35), gndDX = r2(ntR.x + 6.35);
  s.wire(gndAX, ntL.y, ntL.x, ntL.y);
  s.junction(gndAX, ntL.y);
  s.wire(gndAX, ntL.y, gndAX, r2(ntL.y + 5.08));
  s.powerSym('GNDA', gndAX, r2(ntL.y + 5.08), 0);
  s.wire(gndAX, ntL.y, gndAX, r2(ntL.y - 5.08));
  s.powerSym('PWR_FLAG', gndAX, r2(ntL.y - 5.08), 0);

  s.wire(ntR.x, ntR.y, gndDX, ntR.y);
  s.junction(gndDX, ntR.y);
  s.wire(gndDX, ntR.y, gndDX, r2(ntR.y + 5.08));
  s.powerSym('GND', gndDX, r2(ntR.y + 5.08), 0);
  s.wire(gndDX, ntR.y, gndDX, r2(ntR.y - 5.08));
  s.powerSym('PWR_FLAG', gndDX, r2(ntR.y - 5.08), 0);

  fs.writeFileSync(path.join(SCH_DIR, s.def.file), s.serialize(), 'utf8');
}

// =========================================================================
// SHEET 3: AE ANALOG CHAIN + ADR4540 + AD4003 (ae_chain.kicad_sch, A2)
// =========================================================================
function buildAeSheet() {
  const s = new SheetBuilder(SHEET_DEFS.ae_chain);

  // --- Box 1: J1 Triaxial PZT Sensor + U1 OPA657 Charge Amplifier + U2 AD8515 Driven Guard ---
  s.sectionBox(20, 20, 265, 165,
    '1. PZT SENSOR (J1), DRIVEN TRIAXIAL GUARD (U2) & OPA657 CHARGE AMPLIFIER (U1)',
    'Cf=10pF NP0 || Rf=100M (fc=159 Hz). PZT capacitance (~150pF)/Cf >= 15 satisfies OPA657 min stable noise gain (>=7).');

  const J1 = s.place('MADS_Sensor:PZT5H_AE_Sensor', 'J1', 'PZT5H_TRIAX', 48.26, 91.44, 180);
  const j1Core = s.pinInfo(J1, '1'), j1Guard = s.pinInfo(J1, '2');
  s.pinPower(J1, '3', 'GNDA', 3.81); // Chassis/outer braid return

  // C1 (1nF NP0) -> R1 (100R 0.1%) -> U1 -IN (pin 2)
  const C1 = s.placePassive('C_NP0_0603', 'C1', '1nF_NP0', 78.74, j1Core.y, 90);
  const [c1L, c1R] = s.pinInfo(C1, '1').x < s.pinInfo(C1, '2').x ? [s.pinInfo(C1, '1'), s.pinInfo(C1, '2')] : [s.pinInfo(C1, '2'), s.pinInfo(C1, '1')];
  s.wire(j1Core.x, j1Core.y, c1L.x, c1L.y);

  const R1 = s.placePassive('R_MF_0603', 'R1', '100R_0.1%', 106.68, j1Core.y, 90);
  const [r1L, r1R] = s.pinInfo(R1, '1').x < s.pinInfo(R1, '2').x ? [s.pinInfo(R1, '1'), s.pinInfo(R1, '2')] : [s.pinInfo(R1, '2'), s.pinInfo(R1, '1')];
  s.wire(c1R.x, c1R.y, r1L.x, r1L.y);

  const U1 = s.place('MADS_IC:OPA657U', 'U1', 'OPA657U', 167.64, 93.98, 0);
  const u1pIn = s.pinInfo(U1, '3'), u1mIn = s.pinInfo(U1, '2'), u1Out = s.pinInfo(U1, '6');
  s.pinPower(U1, '7', '+5VA', 3.81);
  s.pinPower(U1, '4', '-5VA', 3.81);
  for (const pn of ['1', '5', '8']) s.noConnect(U1, pn);

  // Non-inverting input (+IN, pin 3) tied to GNDA (0V reference)
  s.pinPower(U1, '3', 'GNDA', 3.81);

  // Summing node sumX connects R1 -> U1 -IN (pin 2) AND feedback network Rf (100M) || Cf (10pF NP0) above U1
  const sumX = 139.7, outU1X = 200.66;
  s.wireL(r1R.x, r1R.y, sumX, u1mIn.y, true);
  s.wire(sumX, u1mIn.y, u1mIn.x, u1mIn.y);
  s.junction(sumX, u1mIn.y);

  const fbY1 = 55.88, fbY2 = 40.64;
  const Rf = s.placePassive('R_MF_0603', 'R2', '100M', 167.64, fbY1, 90);
  const Cf = s.placePassive('C_NP0_0603', 'C2', '10pF_NP0', 167.64, fbY2, 90);
  const [rfL, rfR] = s.pinInfo(Rf, '1').x < s.pinInfo(Rf, '2').x ? [s.pinInfo(Rf, '1'), s.pinInfo(Rf, '2')] : [s.pinInfo(Rf, '2'), s.pinInfo(Rf, '1')];
  const [cfL, cfR] = s.pinInfo(Cf, '1').x < s.pinInfo(Cf, '2').x ? [s.pinInfo(Cf, '1'), s.pinInfo(Cf, '2')] : [s.pinInfo(Cf, '2'), s.pinInfo(Cf, '1')];

  s.wire(sumX, u1mIn.y, sumX, fbY2);
  s.wire(sumX, fbY1, rfL.x, rfL.y);
  s.junction(sumX, fbY1);
  s.wire(sumX, fbY2, cfL.x, cfL.y);

  s.wire(u1Out.x, u1Out.y, outU1X, u1Out.y);
  s.wire(outU1X, u1Out.y, outU1X, fbY2);
  s.junction(outU1X, u1Out.y);
  s.wire(rfR.x, rfR.y, outU1X, fbY1);
  s.junction(outU1X, fbY1);
  s.wire(cfR.x, cfR.y, outU1X, fbY2);

  // Label V_AE_RAW + TestPoint TP3
  const TP3 = s.place('MADS_Connector:TestPoint', 'TP3', 'TP_AE_RAW', 236.22, u1Out.y, 0);
  s.wire(outU1X, u1Out.y, s.pinInfo(TP3, '1').x, s.pinInfo(TP3, '1').y);
  s.junction(218.44, u1Out.y);
  s.label('V_AE_RAW', 218.44, u1Out.y, 0);

  // U2: AD8515ARTZ Driven Guard Buffer (+IN = GNDA virtual potential, -IN = OUT -> R3 22R cable iso -> J1 pin 2 GUARD)
  const U2 = s.place('MADS_IC:AD8515ARTZ', 'U2', 'AD8515ARTZ', 114.3, 149.86, 180); // rotated 180 so OUT points LEFT toward J1!
  // Check U2 pin positions dynamically!
  const u2Out = s.pinInfo(U2, '1'), u2mIn = s.pinInfo(U2, '4'), u2pIn = s.pinInfo(U2, '3');
  // Note: AD8515 max supply is 5.5V, so power U2 from +5VA and GNDA!
  s.pinPower(U2, '5', '+5VA', 3.81);
  s.pinPower(U2, '2', 'GNDA', 3.81);
  s.pinPower(U2, '3', 'GNDA', 3.81);
  // Unity-gain feedback from OUT to -IN
  const gfbX = r2(u2Out.x - 5.08);
  s.wire(u2Out.x, u2Out.y, gfbX, u2Out.y);
  s.junction(gfbX, u2Out.y);
  s.wireChain([[gfbX, u2Out.y], [gfbX, r2(u2Out.y - 12.7)], [r2(u2mIn.x + 5.08), r2(u2Out.y - 12.7)], [r2(u2mIn.x + 5.08), u2mIn.y], [u2mIn.x, u2mIn.y]]);
  const R3 = s.placePassive('R_MF_0603', 'R3', '22R_GUARD', 78.74, u2Out.y, 90);
  const [r3L, r3R] = s.pinInfo(R3, '1').x < s.pinInfo(R3, '2').x ? [s.pinInfo(R3, '1'), s.pinInfo(R3, '2')] : [s.pinInfo(R3, '2'), s.pinInfo(R3, '1')];
  s.wire(r3R.x, r3R.y, gfbX, u2Out.y);
  s.wireChain([[j1Guard.x, j1Guard.y], [r2(j1Guard.x + 7.62), j1Guard.y], [r2(j1Guard.x + 7.62), r3L.y], [r3L.x, r3L.y]]);

  // --- Box 2: U3 OPA2890ID 4th-Order 100-500 kHz Dual-Stage MFB Band-Pass Filter (+20 dB) ---
  s.sectionBox(295, 20, 280, 165,
    '2. U3 (OPA2890ID): 4TH-ORDER 100-500 kHz DUAL-STAGE MFB BAND-PASS FILTER (+20 dB)',
    'Stage A: 2nd-order MFB LPF (fc=503 kHz, Gain=-3.16). Stage B: 2nd-order MFB HPF (fc=99.7 kHz, Gain=-3.30).');

  // Place U3 near right-center of Box 2 and wire MFB Stage A (pins 2=-INA, 3=+INA, 1=OUTA) & Stage B (pins 6=-INB, 5=+INB, 7=OUTB)
  const U3 = s.place('MADS_IC:OPA2890ID', 'U3', 'OPA2890ID', 459.74, 106.68, 0);
  s.pinPower(U3, '8', '+5VA', 3.81);
  s.pinPower(U3, '4', '-5VA', 3.81);
  // Tie +INA (pin 3) & +INB (pin 5) to GNDA
  s.pinPower(U3, '3', 'GNDA', 2.54);
  s.pinPower(U3, '5', 'GNDA', 2.54);

  // Stage A MFB Low-Pass (V_AE_RAW -> R4 1.05k -> nodeXA -> R5 200R -> -INA(2); C3 1.5nF nodeXA->GNDA; R6 3.32k OUTA->nodeXA; C4 100pF OUTA->-INA; OUTA -> label V_MFB_MID)
  const u3mA = s.pinInfo(U3, '2'), u3oA = s.pinInfo(U3, '1');
  const nodeXA = 368.3, sumAX = 419.1;
  const R4 = s.placePassive('R_MF_0603', 'R4', '1.05k_0.1%', 340.36, u3mA.y, 90);
  const [r4L, r4R] = s.pinInfo(R4, '1').x < s.pinInfo(R4, '2').x ? [s.pinInfo(R4, '1'), s.pinInfo(R4, '2')] : [s.pinInfo(R4, '2'), s.pinInfo(R4, '1')];
  s.wire(r2(r4L.x - 7.62), r4L.y, r4L.x, r4L.y);
  s.label('V_AE_RAW', r2(r4L.x - 7.62), r4L.y, 180);
  s.wire(r4R.x, r4R.y, nodeXA, u3mA.y);

  const R5 = s.placePassive('R_MF_0603', 'R5', '200R_0.1%', 393.7, u3mA.y, 90);
  const [r5L, r5R] = s.pinInfo(R5, '1').x < s.pinInfo(R5, '2').x ? [s.pinInfo(R5, '1'), s.pinInfo(R5, '2')] : [s.pinInfo(R5, '2'), s.pinInfo(R5, '1')];
  s.wire(nodeXA, u3mA.y, r5L.x, r5L.y);
  s.junction(nodeXA, u3mA.y);
  s.wire(r5R.x, r5R.y, u3mA.x, u3mA.y);
  s.junction(sumAX, u3mA.y);

  // C3 (1.5nF NP0) from nodeXA to GNDA
  const C3 = s.placePassive('C_NP0_0603', 'C3', '1.5nF_NP0', nodeXA, r2(u3mA.y + 15.24), 0);
  s.wire(nodeXA, u3mA.y, s.pinInfo(C3, '1').x, s.pinInfo(C3, '1').y);
  s.pinPower(C3, '2', 'GNDA', 2.54);

  // Feedback from V_MFB_MID: R6 (3.32k) to nodeXA, C4 (100pF) to sumAX
  const R6 = s.placePassive('R_MF_0603', 'R6', '3.32k_0.1%', 414.02, 50.8, 90);
  const [r6L, r6R] = s.pinInfo(R6, '1').x < s.pinInfo(R6, '2').x ? [s.pinInfo(R6, '1'), s.pinInfo(R6, '2')] : [s.pinInfo(R6, '2'), s.pinInfo(R6, '1')];
  s.wireChain([[nodeXA, u3mA.y], [nodeXA, 50.8], [r6L.x, r6L.y]]);
  const C4 = s.placePassive('C_NP0_0603', 'C4', '100pF_NP0', 449.58, 66.04, 90);
  const [c4L, c4R] = s.pinInfo(C4, '1').x < s.pinInfo(C4, '2').x ? [s.pinInfo(C4, '1'), s.pinInfo(C4, '2')] : [s.pinInfo(C4, '2'), s.pinInfo(C4, '1')];
  s.wireChain([[sumAX, u3mA.y], [sumAX, 66.04], [c4L.x, c4L.y]]);

  const outAX = 502.92;
  s.wire(u3oA.x, u3oA.y, outAX, u3oA.y);
  s.wire(outAX, u3oA.y, outAX, 50.8);
  s.junction(outAX, u3oA.y);
  s.wire(c4R.x, c4R.y, outAX, 66.04);
  s.junction(outAX, 66.04);
  s.wire(r6R.x, r6R.y, outAX, 50.8);
  s.wire(outAX, u3oA.y, r2(outAX + 10.16), u3oA.y);
  s.label('V_MFB_MID', r2(outAX + 10.16), u3oA.y, 0);

  // Stage B MFB High-Pass (V_MFB_MID -> C5 3.3nF -> nodeXB -> C6 1nF -> -INB(6); R7 422R nodeXB->GNDA; C7 1nF OUTB->nodeXB; R8 6.04k OUTB->-INB; OUTB -> V_BPF)
  const u3mB = s.pinInfo(U3, '6'), u3oB = s.pinInfo(U3, '7');
  const nodeXB = 360.68, sumBX = 414.02, bRowY = r2(u3mB.y + 30.48);
  const C5 = s.placePassive('C_NP0_0603', 'C5', '3.3nF_NP0', 335.28, bRowY, 90);
  const [c5L, c5R] = s.pinInfo(C5, '1').x < s.pinInfo(C5, '2').x ? [s.pinInfo(C5, '1'), s.pinInfo(C5, '2')] : [s.pinInfo(C5, '2'), s.pinInfo(C5, '1')];
  s.wire(r2(c5L.x - 7.62), c5L.y, c5L.x, c5L.y);
  s.label('V_MFB_MID', r2(c5L.x - 7.62), c5L.y, 180);
  s.wire(c5R.x, c5R.y, nodeXB, bRowY);

  const C6 = s.placePassive('C_NP0_0603', 'C6', '1nF_NP0', 388.62, bRowY, 90);
  const [c6L, c6R] = s.pinInfo(C6, '1').x < s.pinInfo(C6, '2').x ? [s.pinInfo(C6, '1'), s.pinInfo(C6, '2')] : [s.pinInfo(C6, '2'), s.pinInfo(C6, '1')];
  s.wire(nodeXB, bRowY, c6L.x, c6L.y);
  s.junction(nodeXB, bRowY);
  s.wireChain([[c6R.x, c6R.y], [sumBX, bRowY], [sumBX, u3mB.y], [u3mB.x, u3mB.y]]);
  s.junction(sumBX, bRowY);

  // R7 (422R 0.1%) from nodeXB to GNDA
  const R7 = s.placePassive('R_MF_0603', 'R7', '422R_0.1%', nodeXB, r2(bRowY + 15.24), 0);
  s.wire(nodeXB, bRowY, s.pinInfo(R7, '1').x, s.pinInfo(R7, '1').y);
  s.pinPower(R7, '2', 'GNDA', 2.54);

  // C7 (1nF) OUTB->nodeXB and R8 (6.04k) OUTB->sumBX
  const outBX = 515.62, fbBY1 = r2(bRowY + 25.4), fbBY2 = r2(bRowY + 12.7);
  const R8 = s.placePassive('R_MF_0603', 'R8', '6.04k_0.1%', 459.74, fbBY2, 90);
  const [r8L, r8R] = s.pinInfo(R8, '1').x < s.pinInfo(R8, '2').x ? [s.pinInfo(R8, '1'), s.pinInfo(R8, '2')] : [s.pinInfo(R8, '2'), s.pinInfo(R8, '1')];
  s.wireChain([[sumBX, bRowY], [sumBX, fbBY2], [r8L.x, r8L.y]]);

  const C7 = s.placePassive('C_NP0_0603', 'C7', '1nF_NP0', 459.74, fbBY1, 90);
  const [c7L, c7R] = s.pinInfo(C7, '1').x < s.pinInfo(C7, '2').x ? [s.pinInfo(C7, '1'), s.pinInfo(C7, '2')] : [s.pinInfo(C7, '2'), s.pinInfo(C7, '1')];
  s.wireChain([[nodeXB, bRowY], [r2(nodeXB + 12.7), bRowY], [r2(nodeXB + 12.7), fbBY1], [c7L.x, c7L.y]]);
  s.junction(r2(nodeXB + 12.7), bRowY);

  s.wire(u3oB.x, u3oB.y, outBX, u3oB.y);
  s.wire(outBX, u3oB.y, outBX, fbBY1);
  s.junction(outBX, u3oB.y);
  s.wire(r8R.x, r8R.y, outBX, fbBY2);
  s.junction(outBX, fbBY2);
  s.wire(c7R.x, c7R.y, outBX, fbBY1);

  const TP4 = s.place('MADS_Connector:TestPoint', 'TP4', 'TP_BPF_OUT', 548.64, u3oB.y, 0);
  s.wire(outBX, u3oB.y, s.pinInfo(TP4, '1').x, s.pinInfo(TP4, '1').y);
  s.junction(530.86, u3oB.y);
  s.label('V_BPF', 530.86, u3oB.y, 0);

  // --- Box 3: U4 (ADA4945-1 FDA), U6 (ADR4540 4.096V Ref), Kickback Filter & U5 (AD4003 18-Bit 2 MSPS ADC) ---
  s.sectionBox(20, 195, 555, 205,
    '3. DIFFERENTIAL ADC DRIVER (U4: ADA4945-1), 4.096V REFERENCE (U6: ADR4540) & 18-BIT 2 MSPS SAR ADC (U5: AD4003)',
    'VOCM = 2.048V; +VCLAMP=4.096V / -VCLAMP=GNDA protects AD4003 inputs; 22R + 1.2nF NP0 differential kickback filter (fc = 3.0 MHz).');

  // U6: ADR4540BRZ (bottom-left of Box 3)
  const U6 = s.place('MADS_IC:ADR4540BRZ', 'U6', 'ADR4540BRZ', 68.58, 330.2, 0);
  s.pinPower(U6, '2', '+5VA', 5.08);
  s.pinPower(U6, '4', 'GNDA', 3.81);
  for (const pn of ['1', '3', '5', '7', '8']) s.noConnect(U6, pn);
  const vrefP = s.pinInfo(U6, '6');
  const vrefX = 104.14;
  s.wire(vrefP.x, vrefP.y, r2(vrefX + 35.56), vrefP.y);
  s.junction(vrefX, vrefP.y);
  s.label('VREF_4V096', r2(vrefX + 35.56), vrefP.y, 0);
  // 10uF output cap C8 + R9/R10 (10k/10k 0.1%) divider -> VOCM_2V048 + C9 (100nF)
  const C8 = s.placePassive('C_X7R_0805', 'C8', '10uF_REF', vrefX, r2(vrefP.y + 17.78), 0);
  s.wire(vrefX, vrefP.y, s.pinInfo(C8, '1').x, s.pinInfo(C8, '1').y);
  s.pinPower(C8, '2', 'GNDA', 2.54);

  const vocmDivX = 127.0;
  s.junction(vocmDivX, vrefP.y);
  const R9 = s.placePassive('R_MF_0603', 'R9', '10k_0.1%', vocmDivX, r2(vrefP.y + 15.24), 0);
  s.wire(vocmDivX, vrefP.y, s.pinInfo(R9, '1').x, s.pinInfo(R9, '1').y);
  const vocmMidY = r2(s.pinInfo(R9, '2').y + 3.81);
  s.wire(vocmDivX, s.pinInfo(R9, '2').y, vocmDivX, vocmMidY);
  s.wire(vocmDivX, vocmMidY, r2(vocmDivX + 20.32), vocmMidY);
  s.junction(vocmDivX, vocmMidY);
  s.label('VOCM_2V048', r2(vocmDivX + 20.32), vocmMidY, 0);
  const R10 = s.placePassive('R_MF_0603', 'R10', '10k_0.1%', vocmDivX, r2(vocmMidY + 12.7), 0);
  s.wire(vocmDivX, vocmMidY, s.pinInfo(R10, '1').x, s.pinInfo(R10, '1').y);
  s.pinPower(R10, '2', 'GNDA', 2.54);
  const C9 = s.placePassive('C_X7R_0603', 'C9', '100nF', r2(vocmDivX + 15.24), r2(vocmMidY + 12.7), 0);
  s.wire(r2(vocmDivX + 15.24), vocmMidY, s.pinInfo(C9, '1').x, s.pinInfo(C9, '1').y);
  s.junction(r2(vocmDivX + 15.24), vocmMidY);
  s.pinPower(C9, '2', 'GNDA', 2.54);

  // U4: ADA4945-1ACPZ Fully Differential Driver
  const U4 = s.place('MADS_IC:ADA4945-1ACPZ', 'U4', 'ADA4945-1ACPZ', 274.32, 294.64, 0);
  s.noConnect(U4, '7');
  // Top +VS1(6), +VS2(13), +VS3(14) -> +5VA
  s.busHorizontal([[U4, '6'], [U4, '13'], [U4, '14']], r2(s.pinInfo(U4, '6').y - 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by - 2.54));
    s.junction(mx, by);
    s.powerSym('+5VA', mx, r2(by - 2.54), 0);
  });
  // Bottom -VS1(11), -VS2(12), EP(17) -> -5VA
  s.busHorizontal([[U4, '11'], [U4, '12'], [U4, '17']], r2(s.pinInfo(U4, '11').y + 5.08), (xL, xR, by) => {
    const mx = r2((xL + xR) / 2);
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(mx, by);
    s.powerSym('-5VA', mx, r2(by + 2.54), 180);
  });

  // Left pins of U4: +IN(2), -IN(3), -FB(1), +FB(4), VOCM(10), MODE(5), +VCLAMP(8), -VCLAMP(9)
  // Wire +IN(2) & -FB(1) together as FDA_SUMP, fed by R11 (1k 0.1%) from V_BPF, and Rf1 R13 (1k 0.1%) from -OUT(15)
  const u4pIn = s.pinInfo(U4, '2'), u4mIn = s.pinInfo(U4, '3'), u4mFb = s.pinInfo(U4, '1'), u4pFb = s.pinInfo(U4, '4');
  const fdaSumPX = 248.92, fdaSumMX = 243.84;
  s.wire(fdaSumPX, u4pIn.y, u4pIn.x, u4pIn.y);
  s.wire(fdaSumPX, u4mFb.y, u4mFb.x, u4mFb.y);
  s.wire(fdaSumPX, u4pIn.y, fdaSumPX, u4mFb.y);
  s.junction(fdaSumPX, u4pIn.y);

  const R11 = s.placePassive('R_MF_0603', 'R11', '1k_0.1%', 215.9, u4pIn.y, 90);
  const [r11L, r11R] = s.pinInfo(R11, '1').x < s.pinInfo(R11, '2').x ? [s.pinInfo(R11, '1'), s.pinInfo(R11, '2')] : [s.pinInfo(R11, '2'), s.pinInfo(R11, '1')];
  s.wire(r11R.x, r11R.y, fdaSumPX, u4pIn.y);
  s.wire(r2(r11L.x - 7.62), r11L.y, r11L.x, r11L.y);
  s.label('V_BPF', r2(r11L.x - 7.62), r11L.y, 180);

  // Wire -IN(3) & +FB(4) together as FDA_SUMM, fed by R12 (1k 0.1%) from GNDA
  s.wire(fdaSumMX, u4mIn.y, u4mIn.x, u4mIn.y);
  s.wire(fdaSumMX, u4pFb.y, u4pFb.x, u4pFb.y);
  s.wire(fdaSumMX, u4mIn.y, fdaSumMX, u4pFb.y);
  s.junction(fdaSumMX, u4mIn.y);

  const R12 = s.placePassive('R_MF_0603', 'R12', '1k_0.1%', 215.9, u4mIn.y, 90);
  const [r12L, r12R] = s.pinInfo(R12, '1').x < s.pinInfo(R12, '2').x ? [s.pinInfo(R12, '1'), s.pinInfo(R12, '2')] : [s.pinInfo(R12, '2'), s.pinInfo(R12, '1')];
  s.wire(r12R.x, r12R.y, fdaSumMX, u4mIn.y);
  s.pinPower(R12, '1', 'GNDA', 2.54);

  // Feedback resistors R13 (1k 0.1% between FDA_SUMP and FDA_OUTN) & R14 (1k 0.1% between FDA_SUMM and FDA_OUTP) via neat labels
  s.wire(r2(fdaSumPX - 7.62), u4mFb.y, fdaSumPX, u4mFb.y);
  s.junction(fdaSumPX, u4mFb.y);
  s.label('FDA_FBN', r2(fdaSumPX - 7.62), u4mFb.y, 180);

  s.wire(r2(fdaSumMX - 7.62), u4pFb.y, fdaSumMX, u4pFb.y);
  s.junction(fdaSumMX, u4pFb.y);
  s.label('FDA_FBP', r2(fdaSumMX - 7.62), u4pFb.y, 180);

  s.pinLabel(U4, '10', 'VOCM_2V048', 10.16);
  s.pinHLabel(U4, '5', 'FDA_MODE', 'input', 10.16);
  s.pinLabel(U4, '8', 'VREF_4V096', 10.16);
  s.pinPower(U4, '9', 'GNDA', 5.08);

  // Outputs +OUT(16) & -OUT(15) -> feedback R14/R13 + Kickback filter R15 (22R) / R16 (22R) + C10 (1.2nF NP0) -> U5 AD4003 IN+/IN-
  const u4OutP = s.pinInfo(U4, '16'), u4OutN = s.pinInfo(U4, '15');
  const fdaOutPX = 304.8, fdaOutNX = 309.88;

  // R14 (1k 0.1%) from +OUT to FDA_FBP; R13 (1k 0.1%) from -OUT to FDA_FBN
  const R14 = s.placePassive('R_MF_0603', 'R14', '1k_0.1%', fdaOutPX, 238.76, 0);
  s.wire(u4OutP.x, u4OutP.y, fdaOutPX, u4OutP.y);
  s.wire(fdaOutPX, u4OutP.y, s.pinInfo(R14, '2').x, s.pinInfo(R14, '2').y);
  s.junction(fdaOutPX, u4OutP.y);
  s.wire(s.pinInfo(R14, '1').x, s.pinInfo(R14, '1').y, fdaOutPX, r2(s.pinInfo(R14, '1').y - 2.54));
  s.label('FDA_FBP', fdaOutPX, r2(s.pinInfo(R14, '1').y - 2.54), 0);

  const R13 = s.placePassive('R_MF_0603', 'R13', '1k_0.1%', fdaOutNX, 355.6, 0);
  s.wire(u4OutN.x, u4OutN.y, fdaOutNX, u4OutN.y);
  s.wire(fdaOutNX, u4OutN.y, s.pinInfo(R13, '1').x, s.pinInfo(R13, '1').y);
  s.junction(fdaOutNX, u4OutN.y);
  s.wire(s.pinInfo(R13, '2').x, s.pinInfo(R13, '2').y, fdaOutNX, r2(s.pinInfo(R13, '2').y + 2.54));
  s.label('FDA_FBN', fdaOutNX, r2(s.pinInfo(R13, '2').y + 2.54), 0);

  // U5: AD4003BRMZ 18-bit 2 MSPS SAR ADC
  const U5 = s.place('MADS_IC:AD4003BRMZ', 'U5', 'AD4003BRMZ', 426.72, 294.64, 0);
  const u5InP = s.pinInfo(U5, '3'), u5InN = s.pinInfo(U5, '4');

  // Kickback filter R15 (22R) & R16 (22R) + C10 (1.2nF NP0) differential shunt
  const R15 = s.placePassive('R_MF_0603', 'R15', '22R_0.1%', 345.44, u5InP.y, 90);
  const [r15L, r15R] = s.pinInfo(R15, '1').x < s.pinInfo(R15, '2').x ? [s.pinInfo(R15, '1'), s.pinInfo(R15, '2')] : [s.pinInfo(R15, '2'), s.pinInfo(R15, '1')];
  s.wireL(fdaOutPX, u4OutP.y, r15L.x, r15L.y, false);

  const R16 = s.placePassive('R_MF_0603', 'R16', '22R_0.1%', 345.44, r2(u5InN.y + 15.24), 90);
  const [r16L, r16R] = s.pinInfo(R16, '1').x < s.pinInfo(R16, '2').x ? [s.pinInfo(R16, '1'), s.pinInfo(R16, '2')] : [s.pinInfo(R16, '2'), s.pinInfo(R16, '1')];
  s.wireL(fdaOutNX, u4OutN.y, r16L.x, r16L.y, false);

  const diffCapX = 378.46;
  const C10 = s.placePassive('C_NP0_0603', 'C10', '1.2nF_NP0', diffCapX, r2((u5InP.y + r16R.y) / 2), 0);
  s.wire(r15R.x, r15R.y, u5InP.x, u5InP.y);
  s.wire(diffCapX, u5InP.y, s.pinInfo(C10, '1').x, s.pinInfo(C10, '1').y);
  s.junction(diffCapX, u5InP.y);

  s.wire(r16R.x, r16R.y, diffCapX, r16R.y);
  s.wire(s.pinInfo(C10, '2').x, s.pinInfo(C10, '2').y, diffCapX, r16R.y);
  s.junction(diffCapX, r16R.y);
  s.wireChain([[diffCapX, r16R.y], [r2(diffCapX + 12.7), r16R.y], [r2(diffCapX + 12.7), u5InN.y], [u5InN.x, u5InN.y]]);

  // AD4003 REF(1), VDD(2 -> +1V8), VIO(10 -> +3V3), GND(5 -> GNDA), SPI + CNV hierarchical labels
  s.pinLabel(U5, '1', 'VREF_4V096', 8.89);
  s.pinPower(U5, '2', '+1V8', 5.08);
  s.pinPower(U5, '10', '+3V3', 5.08);
  s.pinPower(U5, '5', 'GNDA', 5.08);

  s.pinHLabel(U5, '6', 'ADC_CNV', 'input', 12.7);
  s.pinHLabel(U5, '9', 'SPI1_MOSI', 'input', 12.7);
  s.pinHLabel(U5, '8', 'SPI1_SCK', 'input', 12.7);
  s.pinHLabel(U5, '7', 'SPI1_MISO', 'output', 12.7);

  // Local AFE decoupling bank
  s.decoupleRow(485.14, 345.44, 'power:+5VA', 'power:GNDA', [
    ['C11', 'C_X7R_0603', '100nF'],
    ['C12', 'C_X7R_0603', '100nF'],
    ['C13', 'C_X7R_0805', '10uF'],
  ]);
  s.decoupleRow(485.14, 241.3, 'power:-5VA', 'power:GNDA', [
    ['C14', 'C_X7R_0603', '100nF'],
    ['C15', 'C_X7R_0805', '10uF'],
  ]);
  s.decoupleRow(195.58, 368.3, 'power:+1V8', 'power:GNDA', [
    ['C16', 'C_X7R_0603', '100nF'],
    ['C17', 'C_X7R_0805', '2.2uF'],
  ]);

  fs.writeFileSync(path.join(SCH_DIR, s.def.file), s.serialize(), 'utf8');
}

// =========================================================================
// SHEET 4: CGS CAPACITANCE CHAIN (cgs_chain.kicad_sch, A3: 420 x 297 mm)
// =========================================================================
function buildCgsSheet() {
  const s = new SheetBuilder(SHEET_DEFS.cgs_chain);

  s.sectionBox(18, 18, 384, 250,
    'CHANNEL B: 316L IDE CAPACITIVE GREASE PROBE (J2), AD8515 RANGE EXTENDER (U7) & AD7746 24-BIT CDC (U8)',
    'R17=10k / R18=2.2k scales 32 kHz EXCA by 0.180x (ADI CN-0129), mapping 15-45 pF probe capacitance into AD7746 CAPDAC +/-4 pF range.');

  // Filtered +3V3_CGS analog rail via FerriteBead FB1 from +3V3
  const FB1 = s.placePassive('FerriteBead_0603', 'FB1', '600R_100MHz', 68.58, 48.26, 90);
  const [fb1L, fb1R] = s.pinInfo(FB1, '1').x < s.pinInfo(FB1, '2').x ? [s.pinInfo(FB1, '1'), s.pinInfo(FB1, '2')] : [s.pinInfo(FB1, '2'), s.pinInfo(FB1, '1')];
  s.wire(r2(fb1L.x - 6.35), fb1L.y, fb1L.x, fb1L.y);
  s.wire(r2(fb1L.x - 6.35), fb1L.y, r2(fb1L.x - 6.35), r2(fb1L.y - 3.81));
  s.powerSym('+3V3', r2(fb1L.x - 6.35), r2(fb1L.y - 3.81), 0);

  const cgsPwrX = 96.52;
  s.wire(fb1R.x, fb1R.y, r2(cgsPwrX + 12.7), fb1R.y);
  s.junction(cgsPwrX, fb1R.y);
  s.label('+3V3_CGS', r2(cgsPwrX + 12.7), fb1R.y, 0);
  s.wire(cgsPwrX, fb1R.y, cgsPwrX, r2(fb1R.y - 3.81));
  s.powerSym('PWR_FLAG', cgsPwrX, r2(fb1R.y - 3.81), 0);

  s.decoupleRow(149.86, 55.88, '+3V3_CGS', 'power:GNDA', [
    ['C18', 'C_X7R_0603', '100nF'],
    ['C19', 'C_X7R_0805', '10uF'],
  ]);

  // J2: IDE Grease Probe (Pin 1 = DRIVE_EXC, Pin 2 = SENSE_IN, Pin 3 = SHIELD_GUARD)
  const J2 = s.place('MADS_Sensor:IDE_Grease_Probe', 'J2', 'IDE_GREASE_PROBE', 55.88, 144.78, 180);
  const j2Drv = s.pinInfo(J2, '1'), j2Sen = s.pinInfo(J2, '2');
  s.pinPower(J2, '3', 'GNDA', 3.81);

  // J7 Calibration Reference Capacitor Header (22pF NP0 switchable across DRIVE_EXC and SENSE_IN)
  const J7 = s.place('MADS_Connector:J_Cal_2P', 'J7', 'CAL_22pF_HDR', 96.52, 218.44, 0);
  const C38 = s.placePassive('C_NP0_0603', 'C38', '22pF_CAL_0.5%', 76.2, 236.22, 0);
  s.wireL(s.pinInfo(J7, '1').x, s.pinInfo(J7, '1').y, 76.2, j2Drv.y, false);
  s.junction(76.2, j2Drv.y);
  s.wire(s.pinInfo(J7, '2').x, s.pinInfo(J7, '2').y, 76.2, s.pinInfo(J7, '2').y);
  s.wire(76.2, s.pinInfo(J7, '2').y, s.pinInfo(C38, '1').x, s.pinInfo(C38, '1').y);
  s.wireChain([[s.pinInfo(C38, '2').x, s.pinInfo(C38, '2').y], [76.2, r2(s.pinInfo(C38, '2').y + 3.81)], [114.3, r2(s.pinInfo(C38, '2').y + 3.81)], [114.3, j2Sen.y]]);
  s.junction(114.3, j2Sen.y);

  // U7: AD8515ARTZ Range-Extension Excitation Buffer (rotated 180 so OUT points LEFT to J2 DRIVE_EXC!)
  const U7 = s.place('MADS_IC:AD8515ARTZ', 'U7', 'AD8515ARTZ', 147.32, r2(j2Drv.y - 2.54), 180);
  const u7Out = s.pinInfo(U7, '1'), u7mIn = s.pinInfo(U7, '4'), u7pIn = s.pinInfo(U7, '3'), u7Vp = s.pinInfo(U7, '5');
  // U7 V+(5) -> +3V3_CGS, V-(2) -> GNDA
  s.wire(u7Vp.x, u7Vp.y, u7Vp.x, r2(u7Vp.y + 5.08));
  s.label('+3V3_CGS', u7Vp.x, r2(u7Vp.y + 5.08), 0);
  s.pinPower(U7, '2', 'GNDA', 3.81);

  // Unity-gain feedback on U7 & connection to J2 DRIVE_EXC
  const u7FbX = r2(u7Out.x - 6.35);
  s.wire(j2Drv.x, j2Drv.y, u7Out.x, u7Out.y);
  s.junction(u7FbX, u7Out.y);
  s.wireChain([[u7FbX, u7Out.y], [u7FbX, r2(u7Out.y - 12.7)], [r2(u7mIn.x + 5.08), r2(u7Out.y - 12.7)], [r2(u7mIn.x + 5.08), u7mIn.y], [u7mIn.x, u7mIn.y]]);

  // Excitation divider R17 (10k 0.1% from CGS_EXCA) & R18 (2.2k 0.1% to GNDA) into U7 +IN
  const divX = 185.42;
  s.wire(u7pIn.x, u7pIn.y, divX, u7pIn.y);
  s.junction(divX, u7pIn.y);
  const R17 = s.placePassive('R_MF_0603', 'R17', '10k_0.1%', divX, r2(u7pIn.y - 12.7), 0);
  s.wire(s.pinInfo(R17, '2').x, s.pinInfo(R17, '2').y, divX, u7pIn.y);
  s.wire(s.pinInfo(R17, '1').x, s.pinInfo(R17, '1').y, divX, r2(s.pinInfo(R17, '1').y - 3.81));
  s.label('CGS_EXCA', divX, r2(s.pinInfo(R17, '1').y - 3.81), 0);

  const R18 = s.placePassive('R_MF_0603', 'R18', '2.2k_0.1%', divX, r2(u7pIn.y + 12.7), 0);
  s.wire(divX, u7pIn.y, s.pinInfo(R18, '1').x, s.pinInfo(R18, '1').y);
  s.pinPower(R18, '2', 'GNDA', 2.54);

  // Sense return J2 pin 2 -> R19 (100R ESD/EMI series) -> AD7746 CIN1(+) (pin 8)
  const R19 = s.placePassive('R_MF_0603', 'R19', '100R_0.1%', 147.32, r2(j2Sen.y + 35.56), 90);
  const [r19L, r19R] = s.pinInfo(R19, '1').x < s.pinInfo(R19, '2').x ? [s.pinInfo(R19, '1'), s.pinInfo(R19, '2')] : [s.pinInfo(R19, '2'), s.pinInfo(R19, '1')];
  s.wireChain([[j2Sen.x, j2Sen.y], [114.3, j2Sen.y], [114.3, r19L.y], [r19L.x, r19L.y]]);

  // U8: AD7746BRUZ 24-bit CDC
  const U8 = s.place('MADS_IC:AD7746BRUZ', 'U8', 'AD7746BRUZ', 269.24, 154.94, 0);
  // VDD(14) -> +3V3_CGS, GND(13) -> GNDA
  const u8Vdd = s.pinInfo(U8, '14');
  s.wire(u8Vdd.x, u8Vdd.y, u8Vdd.x, r2(u8Vdd.y - 5.08));
  s.label('+3V3_CGS', u8Vdd.x, r2(u8Vdd.y - 5.08), 0);
  s.pinPower(U8, '13', 'GNDA', 3.81);

  // Wire R19 into CIN1(+)(8), and tie unused analog inputs 5,6,7,9,10,11,12 cleanly to GNDA per AD7746 datasheet
  const cin1P = s.pinInfo(U8, '8');
  s.wireL(r19R.x, r19R.y, r2(cin1P.x - 5.08), cin1P.y, true);
  s.wire(r2(cin1P.x - 5.08), cin1P.y, cin1P.x, cin1P.y);

  const gndTieX = 236.22;
  const unusedGndPins = ['5', '6', '7', '9', '10', '11', '12'];
  unusedGndPins.forEach((pn, idx) => {
    const p = s.pinInfo(U8, pn);
    s.wire(gndTieX, p.y, p.x, p.y);
    if (idx > 0 && idx < unusedGndPins.length - 1) s.junction(gndTieX, p.y);
  });
  const topGP = s.pinInfo(U8, '5'), botGP = s.pinInfo(U8, '12');
  s.wire(gndTieX, topGP.y, gndTieX, r2(botGP.y + 5.08));
  s.junction(gndTieX, botGP.y);
  s.powerSym('GNDA', gndTieX, r2(botGP.y + 5.08), 0);

  // Right side of U8: SCL(1), SDA(16), ~RDY(2), EXCA(3), EXCB(4->NC), NC(15->NC)
  s.noConnect(U8, '4');
  s.noConnect(U8, '15');
  s.pinLabel(U8, '3', 'CGS_EXCA', 10.16);

  // I2C pull-ups R29 (4.7k) & R30 (4.7k) to +3V3 on SCL & SDA + hierarchical labels
  const sclP = s.pinInfo(U8, '1'), sdaP = s.pinInfo(U8, '16'), rdyP = s.pinInfo(U8, '2');
  const pu1X = 312.42, pu2X = 330.2, hEndX = 355.6;

  s.wire(sclP.x, sclP.y, hEndX, sclP.y);
  s.junction(pu1X, sclP.y);
  s.hLabel('I2C1_SCL', 'input', hEndX, sclP.y, 0);

  s.wire(sdaP.x, sdaP.y, hEndX, sdaP.y);
  s.junction(pu2X, sdaP.y);
  s.hLabel('I2C1_SDA', 'bidirectional', hEndX, sdaP.y, 0);

  s.wire(rdyP.x, rdyP.y, hEndX, rdyP.y);
  s.hLabel('CDC_RDY_N', 'output', hEndX, rdyP.y, 0);

  const R29 = s.placePassive('R_0603', 'R29', '4.7k', pu1X, r2(sclP.y - 12.7), 0);
  s.wire(s.pinInfo(R29, '2').x, s.pinInfo(R29, '2').y, pu1X, sclP.y);
  s.pinPower(R29, '1', '+3V3', 2.54);

  const R30 = s.placePassive('R_0603', 'R30', '4.7k', pu2X, r2(sclP.y - 12.7), 0);
  s.wire(s.pinInfo(R30, '2').x, s.pinInfo(R30, '2').y, pu2X, sdaP.y);
  s.pinPower(R30, '1', '+3V3', 2.54);

  fs.writeFileSync(path.join(SCH_DIR, s.def.file), s.serialize(), 'utf8');
}

// =========================================================================
// SHEET 5: MCU, ADC BUS & ISOLATED CAN-FD (mcu_comms.kicad_sch, A2)
// =========================================================================
function buildMcuSheet() {
  const s = new SheetBuilder(SHEET_DEFS.mcu_comms);

  // --- Box 1: U8 STM32G474RET6 Main Controller (LQFP-64, 170 MHz Cortex-M4F) + 24 MHz HSE + Reset ---
  s.sectionBox(20, 20, 275, 380,
    '1. U9: STM32G474RET6 (170 MHz CORTEX-M4F DSP MCU), 24 MHz HSE CRYSTAL & DECOUPLING',
    'Verified ST LQFP-64 pin mapping: PA8(42)=HRTIM_CNV, PA5/6/7(19/20/21)=SPI1, PB0(24)=FDA_MODE, PB8/9(61/62)=I2C1, PC13(2)=RDY.');

  const MCU = s.place('MADS_IC:STM32G474RET6', 'U9', 'STM32G474RET6', 177.8, 195.58, 0);

  // Top power pins: VBAT(1), VDD1(16), VDD2(32), VDD3(48), VDD4(64) -> +3V3; VDDA(29), VREF+(28) -> +3V3_MCU_A
  const topBusY = r2(s.pinInfo(MCU, '1').y - 5.08);
  s.busHorizontal([[MCU, '1'], [MCU, '16'], [MCU, '32'], [MCU, '48'], [MCU, '64']], topBusY, (xL, xR, by) => {
    s.wire(xL, by, xL, r2(by - 2.54));
    s.junction(s.pinInfo(MCU, '16').x, by);
    s.powerSym('+3V3', xL, r2(by - 2.54), 0);
  });
  const vddaBusY = r2(s.pinInfo(MCU, '29').y - 7.62);
  s.busHorizontal([[MCU, '29'], [MCU, '28']], vddaBusY, (xL, xR, by) => {
    const extX = r2(xR + 7.62);
    s.wire(xR, by, extX, by);
    s.junction(xR, by);
    s.label('+3V3_MCU_A', extX, by, 0);
  });

  // Bottom ground pins: VSS1(15), VSS2(31), VSS3(47), VSS4(63), VSSA(27) -> GND
  const botBusY = r2(s.pinInfo(MCU, '15').y + 5.08);
  s.busHorizontal([[MCU, '15'], [MCU, '31'], [MCU, '47'], [MCU, '63'], [MCU, '27']], botBusY, (xL, xR, by) => {
    const mx = s.pinInfo(MCU, '47').x;
    s.wire(mx, by, mx, r2(by + 2.54));
    s.junction(mx, by);
    s.powerSym('GND', mx, r2(by + 2.54), 0);
  });

  // Left-side Clocks & Reset: PF0(5), PF1(6) -> Y1 24MHz Crystal + C39/C40 (12pF NP0); PG10_NRST(7) -> NRST + C41 (100nF)
  const pf0 = s.pinInfo(MCU, '5'), pf1 = s.pinInfo(MCU, '6'), nrst = s.pinInfo(MCU, '7');
  const Y1 = s.place('MADS_Passive:Crystal_24MHz_3225', 'Y1', '24MHz', 93.98, r2((pf0.y + pf1.y) / 2), 180);
  // Check Y1 pin positions dynamically!
  const yOsc1 = s.pinInfo(Y1, '1'), yOsc2 = s.pinInfo(Y1, '3');
  const xtalX1 = 121.92, xtalX2 = 134.62;
  s.wireL(yOsc1.x, yOsc1.y, xtalX1, pf0.y, true);
  s.wire(xtalX1, pf0.y, pf0.x, pf0.y);
  s.junction(xtalX1, pf0.y);

  s.wireL(yOsc2.x, yOsc2.y, xtalX2, pf1.y, true);
  s.wire(xtalX2, pf1.y, pf1.x, pf1.y);
  s.junction(xtalX2, pf1.y);

  // Y1 ground pins 2 & 4 -> GND
  s.busHorizontal([[Y1, '2'], [Y1, '4']], r2(Math.min(s.pinInfo(Y1, '2').y, s.pinInfo(Y1, '4').y) - 5.08), (xL, xR, by) => {
    s.wire(xL, by, r2(xL - 5.08), by);
    s.wire(r2(xL - 5.08), by, r2(xL - 5.08), r2(by + 2.54));
    s.powerSym('GND', r2(xL - 5.08), r2(by + 2.54), 0);
  });

  const C39 = s.placePassive('C_NP0_0603', 'C39', '12pF_NP0', 55.88, r2(pf0.y - 12.7), 0);
  s.wireChain([[xtalX1, pf0.y], [xtalX1, r2(C39.y - 6.35)], [55.88, r2(C39.y - 6.35)], [s.pinInfo(C39, '1').x, s.pinInfo(C39, '1').y]]);
  s.pinPower(C39, '2', 'GND', 2.54);

  const C40 = s.placePassive('C_NP0_0603', 'C40', '12pF_NP0', 38.1, r2(pf0.y - 12.7), 0);
  s.wireChain([[xtalX2, pf1.y], [xtalX2, r2(C40.y - 8.89)], [38.1, r2(C40.y - 8.89)], [s.pinInfo(C40, '1').x, s.pinInfo(C40, '1').y]]);
  s.pinPower(C40, '2', 'GND', 2.54);

  // NRST (pin 7): label MCU_NRST + C41 (100nF) to GND
  const nrstX = 114.3;
  s.wire(nrstX, nrst.y, nrst.x, nrst.y);
  s.junction(nrstX, nrst.y);
  s.wire(r2(nrstX - 10.16), nrst.y, nrstX, nrst.y);
  s.label('MCU_NRST', r2(nrstX - 10.16), nrst.y, 180);
  const C41 = s.placePassive('C_X7R_0603', 'C41', '100nF_RST', 66.04, r2(nrst.y + 10.16), 0);
  s.wireChain([[nrstX, nrst.y], [nrstX, r2(nrst.y + 2.54)], [66.04, r2(nrst.y + 2.54)], [s.pinInfo(C41, '1').x, s.pinInfo(C41, '1').y]]);
  s.pinPower(C41, '2', 'GND', 2.54);

  // Left-side Hierarchical Signals to AE & CGS sheets
  s.pinHLabel(MCU, '42', 'ADC_CNV', 'output', 15.24);
  s.pinHLabel(MCU, '19', 'SPI1_SCK', 'output', 15.24);
  s.pinHLabel(MCU, '20', 'SPI1_MISO', 'input', 15.24);
  s.pinHLabel(MCU, '21', 'SPI1_MOSI', 'output', 15.24);
  s.pinHLabel(MCU, '24', 'FDA_MODE', 'output', 15.24);
  s.pinHLabel(MCU, '61', 'I2C1_SCL', 'bidirectional', 15.24);
  s.pinHLabel(MCU, '62', 'I2C1_SDA', 'bidirectional', 15.24);
  s.pinHLabel(MCU, '2',  'CDC_RDY_N', 'input', 15.24);

  // Unused left-side MCU pins -> no_connect
  for (const pn of ['12', '13', '14', '17', '18', '25', '26', '30', '33', '34', '35', '36', '37', '3', '4']) {
    s.noConnect(MCU, pn);
  }

  // Right-side MCU signals: FDCAN1, USART1, SWD, Status LEDs
  s.pinLabel(MCU, '45', 'FDCAN1_RX', 12.7);
  s.pinLabel(MCU, '46', 'FDCAN1_TX', 12.7);
  s.pinLabel(MCU, '22', 'CAN_STB_MCU', 12.7);
  s.pinLabel(MCU, '43', 'USART1_TX', 12.7);
  s.pinLabel(MCU, '44', 'USART1_RX', 12.7);
  s.pinLabel(MCU, '49', 'SWDIO', 12.7);
  s.pinLabel(MCU, '50', 'SWCLK', 12.7);
  s.pinLabel(MCU, '8',  'LED_OK', 12.7);
  s.pinLabel(MCU, '9',  'LED_WARN', 12.7);
  s.pinLabel(MCU, '10', 'LED_FAULT', 12.7);

  // Unused right-side MCU pins -> no_connect
  for (const pn of ['56', '11', '23', '38', '39', '40', '41', '51', '52', '53', '54', '55', '57', '58', '59', '60']) {
    s.noConnect(MCU, pn);
  }

  // MCU Decoupling + VDDA Ferrite Bead FB2 at bottom of Box 1
  const FB2 = s.placePassive('FerriteBead_0603', 'FB2', '600R_VDDA', 50.8, 309.88, 90);
  const [fb2L, fb2R] = s.pinInfo(FB2, '1').x < s.pinInfo(FB2, '2').x ? [s.pinInfo(FB2, '1'), s.pinInfo(FB2, '2')] : [s.pinInfo(FB2, '2'), s.pinInfo(FB2, '1')];
  s.wire(r2(fb2L.x - 5.08), fb2L.y, fb2L.x, fb2L.y);
  s.wire(r2(fb2L.x - 5.08), fb2L.y, r2(fb2L.x - 5.08), r2(fb2L.y - 3.81));
  s.powerSym('+3V3', r2(fb2L.x - 5.08), r2(fb2L.y - 3.81), 0);
  const mcuAX = 73.66;
  s.wire(fb2R.x, fb2R.y, r2(mcuAX + 10.16), fb2R.y);
  s.junction(mcuAX, fb2R.y);
  s.label('+3V3_MCU_A', r2(mcuAX + 10.16), fb2R.y, 0);
  s.wire(mcuAX, fb2R.y, mcuAX, r2(fb2R.y - 3.81));
  s.powerSym('PWR_FLAG', mcuAX, r2(fb2R.y - 3.81), 0);

  s.decoupleRow(45.72, 360.68, 'power:+3V3', 'power:GND', [
    ['C42', 'C_X7R_0603', '100nF'],
    ['C43', 'C_X7R_0603', '100nF'],
    ['C44', 'C_X7R_0603', '100nF'],
    ['C45', 'C_X7R_0603', '100nF'],
    ['C46', 'C_X7R_0805', '4.7uF'],
  ]);
  s.decoupleRow(165.1, 360.68, '+3V3_MCU_A', 'power:GND', [
    ['C47', 'C_X7R_0603', '100nF'],
    ['C48', 'C_X7R_0805', '1uF'],
  ]);

  // --- Box 2: Galvanically Isolated CAN-FD Interface (U16: ISOW7741 + U17: TCAN334D + FL1 CMC + J3) ---
  s.sectionBox(305, 20, 270, 215,
    '2. GALVANICALLY ISOLATED CAN-FD INTERFACE (U16: ISOW7741DFMR + U17: TCAN334D + J3)',
    'ISOW7741 provides 5 kVRMS isolation + integrated 3.3V isolated DC-DC (VSEL=GND_ISO). Split 60.4R + 60.4R + 4.7nF termination.');

  const U16 = s.place('MADS_IC:ISOW7741DFMR', 'U16', 'ISOW7741DFMR', 370.84, 114.3, 0);
  // Primary power: VDD(9) & VIO(1) & EN_IO1(7) -> +3V3; EN/FLT(8) via R31 (10k) to +3V3; INC(4), GNDIO(6), GND1(10) -> GND
  s.pinPower(U16, '9', '+3V3', 3.81);
  s.pinPower(U16, '1', '+3V3', 3.81);
  s.pinPower(U16, '7', '+3V3', 16.51);
  s.pinPower(U16, '4', 'GND', 22.86); // Unused input INC tied to GND at separate X

  const fltP = s.pinInfo(U16, '8');
  const R31 = s.placePassive('R_0603', 'R31', '10k', 325.12, fltP.y, 90);
  const [r31L, r31R] = s.pinInfo(R31, '1').x < s.pinInfo(R31, '2').x ? [s.pinInfo(R31, '1'), s.pinInfo(R31, '2')] : [s.pinInfo(R31, '2'), s.pinInfo(R31, '1')];
  s.wire(r31R.x, r31R.y, fltP.x, fltP.y);
  s.pinPower(R31, '1', '+3V3', 2.54);

  // Primary grounds GNDIO(6) & GND1(10) -> GND; Secondary grounds GND2(11, power_out) & GISOIN(15, power_in) -> GND_ISO
  s.busHorizontal([[U16, '6'], [U16, '10']], r2(s.pinInfo(U16, '6').y + 5.08), (xL, xR, by) => {
    s.wire(xL, by, xL, r2(by + 2.54));
    s.junction(xL, by);
    s.powerSym('GND', xL, r2(by + 2.54), 0);
  });
  s.busHorizontal([[U16, '11'], [U16, '15']], r2(s.pinInfo(U16, '11').y + 5.08), (xL, xR, by) => {
    const extX = r2(xR + 6.35);
    s.wire(xR, by, extX, by);
    s.junction(xR, by);
    s.label('GND_ISO', extX, by, 0);
  });

  // Primary CAN signals
  s.pinLabel(U16, '2', 'FDCAN1_TX', 10.16);
  s.pinLabel(U16, '3', 'CAN_STB_MCU', 10.16);
  s.pinLabel(U16, '5', 'FDCAN1_RX', 10.16);

  // Secondary isolated side of U16: VSEL(13) -> GND_ISO (selects 3.3V); VISOOUT(12) -> FB3 -> +3V3_ISO -> VISOIN(20) & EN_IO2(14); OUTC(17) -> NC
  s.noConnect(U16, '17');
  s.pinLabel(U16, '13', 'GND_ISO', 6.35);
  s.pinLabel(U16, '20', '+3V3_ISO', 6.35);
  s.pinLabel(U16, '14', '+3V3_ISO', 6.35);

  const visoOut = s.pinInfo(U16, '12');
  const FB3 = s.placePassive('FerriteBead_0603', 'FB3', '600R_ISO', 416.56, visoOut.y, 90);
  const [fb3L, fb3R] = s.pinInfo(FB3, '1').x < s.pinInfo(FB3, '2').x ? [s.pinInfo(FB3, '1'), s.pinInfo(FB3, '2')] : [s.pinInfo(FB3, '2'), s.pinInfo(FB3, '1')];
  s.wire(visoOut.x, visoOut.y, fb3L.x, fb3L.y);
  const isoPwrX = 434.34;
  s.wire(fb3R.x, fb3R.y, r2(isoPwrX + 8.89), fb3R.y);
  s.junction(isoPwrX, fb3R.y);
  s.label('+3V3_ISO', r2(isoPwrX + 8.89), fb3R.y, 0);
  s.wire(isoPwrX, fb3R.y, isoPwrX, r2(fb3R.y - 3.81));
  s.powerSym('PWR_FLAG', isoPwrX, r2(fb3R.y - 3.81), 0);

  s.decoupleRow(320.04, 200.66, '+3V3_ISO', 'GND_ISO', [
    ['C49', 'C_X7R_0603', '100nF_ISO'],
    ['C50', 'C_X7R_0805', '10uF_ISO'],
  ]);

  // Isolated CAN signals between U16 and U17 (TCAN334D)
  s.pinLabel(U16, '19', 'ISO_CAN_TXD', 7.62);
  s.pinLabel(U16, '18', 'ISO_CAN_STB', 7.62);
  s.pinLabel(U16, '16', 'ISO_CAN_RXD', 7.62);

  const U17 = s.place('MADS_IC:TCAN334D', 'U17', 'TCAN334D', 474.98, 96.52, 0);
  const u17Vcc = s.pinInfo(U17, '3'), u17Gnd = s.pinInfo(U17, '2');
  s.wire(u17Vcc.x, u17Vcc.y, u17Vcc.x, r2(u17Vcc.y - 3.81));
  s.label('+3V3_ISO', u17Vcc.x, r2(u17Vcc.y - 3.81), 0);
  s.wire(u17Gnd.x, u17Gnd.y, u17Gnd.x, r2(u17Gnd.y + 3.81));
  s.label('GND_ISO', u17Gnd.x, r2(u17Gnd.y + 3.81), 0);

  s.pinLabel(U17, '1', 'ISO_CAN_TXD', 6.35);
  s.pinLabel(U17, '4', 'ISO_CAN_RXD', 6.35);
  s.pinLabel(U17, '5', 'GND_ISO', 6.35); // SHDN=0 -> active
  s.pinLabel(U17, '8', 'ISO_CAN_STB', 6.35);

  // CANH(7) & CANL(6) -> Split termination R32(60.4R) + R33(60.4R) + C51(4.7nF to GND_ISO) -> FL1 (L_CMC_4P) -> J3 (J_CAN_3P)
  const canHP = s.pinInfo(U17, '7'), canLP = s.pinInfo(U17, '6');
  const FL1 = s.place('MADS_Passive:L_CMC_4P', 'FL1', 'ACM2012_CMC', 525.78, 96.52, 0);
  const fl1p1 = s.pinInfo(FL1, '1'), fl1p2 = s.pinInfo(FL1, '2'), fl1p4 = s.pinInfo(FL1, '4'), fl1p3 = s.pinInfo(FL1, '3');

  s.wireL(canHP.x, canHP.y, fl1p1.x, fl1p1.y, false);
  s.wireL(canLP.x, canLP.y, fl1p2.x, fl1p2.y, false);

  // Split termination using two separate X columns (termHX=497.84 for CANH, termLX=510.54 for CANL) so vertical drops never cross!
  const termHX = 497.84, termLX = 510.54;
  s.junction(termHX, fl1p1.y);
  s.junction(termLX, fl1p2.y);
  const R32 = s.placePassive('R_MF_0603', 'R32', '60.4R_0.1%', termHX, 154.94, 0);
  s.wire(termHX, fl1p1.y, s.pinInfo(R32, '1').x, s.pinInfo(R32, '1').y);
  const splitY = r2(s.pinInfo(R32, '2').y + 3.81);
  s.wire(termHX, s.pinInfo(R32, '2').y, termHX, splitY);
  const R33 = s.placePassive('R_MF_0603', 'R33', '60.4R_0.1%', termHX, r2(splitY + 11.43), 0);
  s.wire(termHX, splitY, s.pinInfo(R33, '1').x, s.pinInfo(R33, '1').y);
  s.wireChain([[s.pinInfo(R33, '2').x, s.pinInfo(R33, '2').y], [termHX, r2(s.pinInfo(R33, '2').y + 3.81)], [termLX, r2(s.pinInfo(R33, '2').y + 3.81)], [termLX, fl1p2.y]]);

  const C51 = s.placePassive('C_X7R_0603', 'C51', '4.7nF_SPLIT', r2(termHX - 17.78), r2(splitY + 10.16), 0);
  s.wire(r2(termHX - 17.78), splitY, termHX, splitY);
  s.junction(termHX, splitY);
  s.wire(r2(termHX - 17.78), splitY, s.pinInfo(C51, '1').x, s.pinInfo(C51, '1').y);
  s.wire(s.pinInfo(C51, '2').x, s.pinInfo(C51, '2').y, r2(termHX - 17.78), r2(s.pinInfo(C51, '2').y + 3.81));
  s.label('GND_ISO', r2(termHX - 17.78), r2(s.pinInfo(C51, '2').y + 3.81), 180);

  const J3 = s.place('MADS_Connector:J_CAN_3P', 'J3', 'CAN_FD_FIELD', 558.8, r2(fl1p4.y + 2.54), 0);
  s.wireL(fl1p4.x, fl1p4.y, s.pinInfo(J3, '1').x, s.pinInfo(J3, '1').y, true);
  s.wireL(fl1p3.x, fl1p3.y, s.pinInfo(J3, '2').x, s.pinInfo(J3, '2').y, true);
  s.pinLabel(J3, '3', 'GND_ISO', 6.35);

  // --- Box 3: SWD Debug (J4), UART Telemetry (J6) & Tri-State Diagnostic LEDs ---
  s.sectionBox(305, 245, 270, 155,
    '3. SWD PROGRAMMING (J4), UART TELEMETRY (J6) & HEALTH STATUS LEDS (D4, D5, D6)',
    'Local visual indicators: Green = HEALTHY (PC0), Amber = WARNING (PC1), Red = FAULT (PC2).');

  const J4 = s.place('MADS_Connector:J_SWD_5P', 'J4', 'SWD_DEBUG', 365.76, 309.88, 0);
  s.pinPower(J4, '1', '+3V3', 5.08);
  s.pinLabel(J4, '2', 'SWDIO', 10.16);
  s.pinLabel(J4, '3', 'SWCLK', 10.16);
  s.pinLabel(J4, '4', 'MCU_NRST', 10.16);
  s.pinPower(J4, '5', 'GND', 5.08);

  const J6 = s.place('MADS_Connector:J_UART_3P', 'J6', 'UART_TELEM', 365.76, 368.3, 0);
  s.pinLabel(J6, '1', 'USART1_TX', 10.16);
  s.pinLabel(J6, '2', 'USART1_RX', 10.16);
  s.pinPower(J6, '3', 'GND', 5.08);

  // Status LEDs: LED_OK -> R34(330R) -> D4(GREEN); LED_WARN -> R35(330R) -> D5(AMBER); LED_FAULT -> R36(330R) -> D6(RED)
  const leds = [
    ['LED_OK',    'R34', 'D4', 'GREEN_HEALTHY', 284.48],
    ['LED_WARN',  'R35', 'D5', 'AMBER_WARN',    325.12],
    ['LED_FAULT', 'R36', 'D6', 'RED_FAULT',     365.76],
  ];
  leds.forEach(([net, rRef, dRef, dVal, ly]) => {
    const R = s.placePassive('R_0603', rRef, '330R', 459.74, ly, 90);
    const [rL, rR] = s.pinInfo(R, '1').x < s.pinInfo(R, '2').x ? [s.pinInfo(R, '1'), s.pinInfo(R, '2')] : [s.pinInfo(R, '2'), s.pinInfo(R, '1')];
    s.wire(r2(rL.x - 10.16), rL.y, rL.x, rL.y);
    s.label(net, r2(rL.x - 10.16), rL.y, 180);

    // LED_0603: pin 2 = A (top at angle 0), pin 1 = K (bottom at angle 0). Rotate 270 -> A(pin 2) on LEFT, K(pin 1) on RIGHT!
    const D = s.placePassive('LED_0603', dRef, dVal, 495.3, ly, 270);
    const dA = s.pinInfo(D, '2'), dK = s.pinInfo(D, '1');
    s.wireL(rR.x, rR.y, dA.x, dA.y, true);
    s.pinPower(D, '1', 'GND', 5.08);
  });

  fs.writeFileSync(path.join(SCH_DIR, s.def.file), s.serialize(), 'utf8');
}

// =========================================================================
// SHEET 1: ROOT ARCHITECTURE SHEET (MADS.kicad_sch, A3: 420 x 297 mm)
// =========================================================================
function buildRootSheet() {
  const mkPin = (name, shape, x, y, angle) => `		(pin "${name}" ${shape}
			(at ${r2(x)} ${r2(y)} ${angle})
			(uuid "${nextUuid('spin-' + name)}")
			(effects (font (size 1.27 1.27)) (justify ${angle === 0 ? 'right' : 'left'}))
		)`;

  const mkSheet = (def, x, y, w, h, pinsXml = '') => `	(sheet
		(at ${r2(x)} ${r2(y)})
		(size ${r2(w)} ${r2(h)})
		(exclude_from_sim no)
		(in_bom yes)
		(on_board yes)
		(dnp no)
		(fields_autoplaced yes)
		(stroke (width 0.1524) (type solid))
		(fill (color 0 0 0 0.0000))
		(uuid "${def.uuid}")
		(property "Sheetname" "${def.name}"
			(at ${r2(x)} ${r2(y - 1.27)} 0)
			(effects (font (size 1.5 1.5) (bold yes)) (justify left bottom))
		)
		(property "Sheetfile" "${def.file}"
			(at ${r2(x)} ${r2(y + h + 1.78)} 0)
			(effects (font (size 1.27 1.27)) (justify left top))
		)
${pinsXml}
		(instances
			(project "MADS"
				(path "/${ROOT_UUID}"
					(page "${def.page}")
				)
			)
		)
	)`;

  const mkWire = (x1, y1, x2, y2) => `	(wire
		(pts (xy ${r2(x1)} ${r2(y1)}) (xy ${r2(x2)} ${r2(y2)}))
		(stroke (width 0) (type default))
		(uuid "${nextUuid('rw')}")
	)`;

  // Layout on A3 (420 x 297 mm):
  // Top-Left: AE Analog Chain (x=40.64, y=45.72, w=101.6, h=66.04) -> right edge = 142.24
  // Mid-Left: CGS Capacitance Chain (x=40.64, y=132.08, w=101.6, h=48.26) -> right edge = 142.24
  // Bot-Left: Power & Protection (x=40.64, y=200.66, w=101.6, h=45.72)
  // Right:    MCU, ADC & Isolated CAN-FD (x=228.6, y=45.72, w=127.0, h=134.62) -> left edge = 228.6
  const aeX2 = 142.24, mcuX1 = 228.6;
  const aeSigs = [
    ['ADC_CNV',   'input',  'output', 58.42],
    ['SPI1_SCK',  'input',  'output', 68.58],
    ['SPI1_MISO', 'output', 'input',  78.74],
    ['SPI1_MOSI', 'input',  'output', 88.90],
    ['FDA_MODE',  'input',  'output', 99.06],
  ];
  const cgsSigs = [
    ['I2C1_SCL',  'input',         'bidirectional', 144.78],
    ['I2C1_SDA',  'bidirectional', 'bidirectional', 154.94],
    ['CDC_RDY_N', 'output',        'input',         165.10],
  ];

  const aePinsXml = aeSigs.map(([n, shL, , py]) => mkPin(n, shL, aeX2, py, 0)).join('\n');
  const cgsPinsXml = cgsSigs.map(([n, shL, , py]) => mkPin(n, shL, aeX2, py, 0)).join('\n');
  const mcuPinsXml = [...aeSigs, ...cgsSigs].map(([n, , shR, py]) => mkPin(n, shR, mcuX1, py, 180)).join('\n');
  const wiresXml = [...aeSigs, ...cgsSigs].map(([, , , py]) => mkWire(aeX2, py, mcuX1, py)).join('\n');

  const rootSch = `(kicad_sch
	(version 20260306)
	(generator "eeschema")
	(generator_version "10.0")
	(uuid "${ROOT_UUID}")
	(paper "A3")
	(title_block
		(title "MADS - Micro-Anomaly Detection Sensor (Top-Level Mixed-Signal Architecture)")
		(date "2026-11-28")
		(rev "1.0")
		(company "MADS Team - SJBIT")
	)
	(lib_symbols)
	(text "MADS SYSTEM ARCHITECTURE (5-SHEET HIERARCHICAL DESIGN)\\n- Sheet 2 (power.kicad_sch): 24V Input Protection, TPS54331 +5.41V Buck + Pi Filter, TPS7A4700 (+5VA), LM27761+TPS7A3301 (-5VA), TLV75733 (+3V3), TLV75718 (+1V8), Star Ground NT1\\n- Sheet 3 (ae_chain.kicad_sch): Triaxial PZT + AD8515 Driven Guard + OPA657 Charge Amp + OPA2890 4th-Order 100-500 kHz MFB BPF + ADA4945-1 + ADR4540 + AD4003 (18-bit, 2 MSPS)\\n- Sheet 4 (cgs_chain.kicad_sch): 316L Stainless IDE Grease Probe + AD8515 R1/R2 Range Extender + AD7746 24-Bit Sigma-Delta CDC\\n- Sheet 5 (mcu_comms.kicad_sch): STM32G474RET6 (170 MHz Cortex-M4F) + ISOW7741 Galvanic Isolator + TCAN334D CAN-FD + SWD/UART/LEDs"
		(exclude_from_sim no)
		(at 40.64 33.02 0)
		(effects (font (size 1.5 1.5)) (justify left bottom))
		(uuid "${nextUuid('rtxt')}")
	)
${mkSheet(SHEET_DEFS.ae_chain, 40.64, 45.72, 101.6, 66.04, aePinsXml)}
${mkSheet(SHEET_DEFS.cgs_chain, 40.64, 132.08, 101.6, 48.26, cgsPinsXml)}
${mkSheet(SHEET_DEFS.power, 40.64, 200.66, 101.6, 45.72)}
${mkSheet(SHEET_DEFS.mcu_comms, 228.6, 45.72, 127.0, 134.62, mcuPinsXml)}
${wiresXml}
	(sheet_instances
		(path "/"
			(page "1")
		)
	)
)
`;
  fs.writeFileSync(path.join(SCH_DIR, 'MADS.kicad_sch'), rootSch, 'utf8');
}

buildPowerSheet();
buildAeSheet();
buildCgsSheet();
buildMcuSheet();
buildRootSheet();
console.log('Generated all 5 MADS schematic sheets.');
