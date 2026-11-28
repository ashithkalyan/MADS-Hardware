// Generator for the MADS symbol libraries (upgraded to KiCad 10 via kicad-cli sym upgrade).
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', 'libs', 'symbols');
const FS = '(effects (font (size 1.27 1.27)))';
const FSH = '(effects (font (size 1.27 1.27)) (hide yes))';

function props(p, ref, y1, y2) {
  const o = [];
  o.push(`(property "Reference" "${ref}" (at 0 ${y1} 0) ${FS})`);
  o.push(`(property "Value" "${p.name}" (at 0 ${y2} 0) ${FS})`);
  o.push(`(property "Footprint" "${p.fp || ''}" (at 0 0 0) ${FSH})`);
  o.push(`(property "Datasheet" "${p.ds || ''}" (at 0 0 0) ${FSH})`);
  o.push(`(property "Description" "${p.desc}" (at 0 0 0) ${FSH})`);
  o.push(`(property "MPN" "${p.mpn || ''}" (at 0 0 0) ${FSH})`);
  o.push(`(property "Manufacturer" "${p.mfr || ''}" (at 0 0 0) ${FSH})`);
  o.push(`(property "MADS_Category" "${p.cat}" (at 0 0 0) ${FSH})`);
  o.push(`(property "Verified_By" "${p.verified || ''}" (at 0 0 0) ${FSH})`);
  o.push(`(property "Notes" "${p.notes || ''}" (at 0 0 0) ${FSH})`);
  if (p.kw) o.push(`(property "ki_keywords" "${p.kw}" (at 0 0 0) ${FSH})`);
  return o.join('\n    ');
}
const pin = (type, x, y, a, len, name, num) =>
  `(pin ${type} line (at ${x} ${y} ${a}) (length ${len}) (name "${name}" ${FS}) (number "${num}" ${FS}))`;
const head = (n, inBom = 'yes') => `(symbol "${n}" (exclude_from_sim no) (in_bom ${inBom}) (on_board yes)`;

// ---------- IC generator: pins = [num, name, type, side L/R/T/B] ----------
function ic(p) {
  const S = { L: [], R: [], T: [], B: [] };
  p.pins.forEach(q => S[q[3]].push(q));
  const r = v => Math.ceil(v / 5.08) * 5.08;
  const h = r(Math.max(S.L.length, S.R.length, 2) * 2.54 + 2.54);
  const w = r(Math.max(p.w || 15.24, Math.max(S.T.length, S.B.length) * 2.54 + 5.08));
  const pins = [];
  const x = +(w / 2 + 2.54).toFixed(2), y = +(h / 2 + 2.54).toFixed(2);
  ['L', 'R'].forEach(s => S[s].forEach((q, i) => {
    const py = +(h / 2 - 2.54 - i * 2.54).toFixed(2);
    pins.push(pin(q[2], s === 'L' ? -x : x, py, s === 'L' ? 0 : 180, 2.54, q[1], q[0]));
  }));
  ['T', 'B'].forEach(s => S[s].forEach((q, i) => {
    // Keep all T/B pins strictly on a 2.54mm grid!
    const startIdx = -Math.floor((S[s].length - 1) / 2);
    const px = +((startIdx + i) * 2.54).toFixed(2);
    pins.push(pin(q[2], px, s === 'T' ? y : -y, s === 'T' ? 270 : 90, 2.54, q[1], q[0]));
  }));
  return `  ${head(p.name)}
    ${props(p, 'U', +(h / 2 + 5.08).toFixed(2), +(-h / 2 - 5.08).toFixed(2))}
    (symbol "${p.name}_0_1" (rectangle (start ${-w / 2} ${h / 2}) (end ${w / 2} ${-h / 2}) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${p.name}_1_1"
      ${pins.join('\n      ')}
    )
  )`;
}

// ---------- 2-pin vertical generic symbols ----------
function two(p, body, ref, pa, pb, inBom = 'yes') {
  const len = p.len || 1.27;
  return `  ${head(p.name, inBom)}
    ${props(p, ref, 0, 0).replace('(at 0 0 0) ' + FS, '(at 3.81 1.27 0) (effects (font (size 1.27 1.27)) (justify left))').replace('(at 0 0 0) ' + FS, '(at 3.81 -1.27 0) (effects (font (size 1.27 1.27)) (justify left))')}
    (symbol "${p.name}_0_1" ${body})
    (symbol "${p.name}_1_1"
      ${pin(pa[2], 0, 3.81, 270, len, pa[1], pa[0])}
      ${pin(pb[2], 0, -3.81, 90, len, pb[1], pb[0])}
    )
  )`;
}
const BOX = '(rectangle (start -1.016 2.54) (end 1.016 -2.54) (stroke (width 0.254) (type default)) (fill (type none)))';
const BOXF = '(rectangle (start -1.016 2.54) (end 1.016 -2.54) (stroke (width 0.254) (type default)) (fill (type outline)))';
const CAP = '(polyline (pts (xy -2.032 0.762) (xy 2.032 0.762)) (stroke (width 0.508) (type default)) (fill (type none))) (polyline (pts (xy -2.032 -0.762) (xy 2.032 -0.762)) (stroke (width 0.508) (type default)) (fill (type none)))';
const DIODE = '(polyline (pts (xy -1.27 1.27) (xy 1.27 1.27) (xy 0 -1.27) (xy -1.27 1.27)) (stroke (width 0.254) (type default)) (fill (type none))) (polyline (pts (xy -1.27 -1.27) (xy 1.27 -1.27)) (stroke (width 0.254) (type default)) (fill (type none)))';
const TVS = '(polyline (pts (xy -1.27 1.27) (xy 1.27 1.27) (xy 0 -1.27) (xy -1.27 1.27)) (stroke (width 0.254) (type default)) (fill (type none))) (polyline (pts (xy -1.27 -1.27) (xy 1.27 -1.27) (xy 0.635 -0.635)) (stroke (width 0.254) (type default)) (fill (type none))) (polyline (pts (xy -1.27 -1.27) (xy -1.905 -1.905)) (stroke (width 0.254) (type default)) (fill (type none)))';
const NT_BODY = '(polyline (pts (xy 0 2.54) (xy 0 -2.54)) (stroke (width 0.508) (type default)) (fill (type none))) (circle (center 0 0) (radius 0.762) (stroke (width 0.254) (type default)) (fill (type outline)))';
const RPIN = ['1', '~', 'passive'], RPIN2 = ['2', '~', 'passive'];

// ---------- 3-pin P-MOSFET (SOT-23 standard 1=G, 2=S, 3=D) ----------
function pmos3(p) {
  return `  ${head(p.name)}
    ${props(p, 'Q', 5.08, -5.08)}
    (symbol "${p.name}_0_1" (rectangle (start -2.54 3.81) (end 2.54 -3.81) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${p.name}_1_1"
      ${pin('passive', -5.08, 0, 0, 2.54, 'G', '1')}
      ${pin('passive', 2.54, 6.35, 270, 2.54, 'S', '2')}
      ${pin('passive', 2.54, -6.35, 90, 2.54, 'D', '3')}
    )
  )`;
}

// ---------- 4-pin common-mode choke ----------
function cmc4(p) {
  return `  ${head(p.name)}
    ${props(p, 'FL', 6.35, -6.35)}
    (symbol "${p.name}_0_1" (rectangle (start -2.54 3.81) (end 2.54 -3.81) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${p.name}_1_1"
      ${pin('passive', -5.08, 2.54, 0, 2.54, '1', '1')}
      ${pin('passive', -5.08, -2.54, 0, 2.54, '2', '2')}
      ${pin('passive', 5.08, 2.54, 180, 2.54, '4', '4')}
      ${pin('passive', 5.08, -2.54, 180, 2.54, '3', '3')}
    )
  )`;
}

// ---------- 4-pin SMD crystal (1=OSC1, 3=OSC2, 2/4=GND) ----------
function xtal4(p) {
  return `  ${head(p.name)}
    ${props(p, 'Y', 6.35, -6.35)}
    (symbol "${p.name}_0_1" (rectangle (start -2.54 3.81) (end 2.54 -3.81) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${p.name}_1_1"
      ${pin('passive', -5.08, 2.54, 0, 2.54, 'OSC1', '1')}
      ${pin('passive', -5.08, -2.54, 0, 2.54, 'OSC2', '3')}
      ${pin('passive', 0, -6.35, 90, 2.54, 'GND1', '2')}
      ${pin('passive', 2.54, -6.35, 90, 2.54, 'GND2', '4')}
    )
  )`;
}

// ---------- connectors / headers: n pins on the left of a box (2.54mm grid) ----------
function conn(p) {
  const n = p.pins.length;
  const halfH = +(Math.ceil((n * 2.54 + 2.54) / 5.08) * 2.54).toFixed(2);
  const pins = p.pins.map((q, i) =>
    pin(q[2] || 'passive', -5.08, +(halfH - 2.54 - i * 2.54).toFixed(2), 0, 2.54, q[1], q[0]));
  return `  ${head(p.name)}
    ${props(p, p.ref || 'J', +(halfH + 2.54).toFixed(2), +(-halfH - 2.54).toFixed(2))}
    (symbol "${p.name}_0_1" (rectangle (start -2.54 ${halfH}) (end 2.54 ${-halfH}) (stroke (width 0.254) (type default)) (fill (type background))))
    (symbol "${p.name}_1_1"
      ${pins.join('\n      ')}
    )
  )`;
}

const lib = body => `(kicad_symbol_lib (version 20231120) (generator "mads_bootstrap") (generator_version "1.0")\n${body.join('\n')}\n)\n`;
const w = (f, b) => fs.writeFileSync(path.join(OUT, f), lib(b));

// =============================== MADS_IC ===============================
const D = 'https://www.analog.com/media/en/technical-documentation/data-sheets/';
w('MADS_IC.kicad_sym', [
  ic({
    name: 'AD7746BRUZ', cat: 'IC/CDC', mpn: 'AD7746BRUZ', mfr: 'Analog Devices', fp: 'Package_SO:TSSOP-16_4.4x5mm_P0.65mm',
    ds: D + 'AD7745_7746.pdf', desc: '24-bit capacitance-to-digital converter (CGS/IDE channel), I2C, TSSOP-16', kw: 'CDC capacitance I2C IDE CGS',
    notes: 'Verified vs Analog_ADC:AD7746 and datasheet',
    pins: [['5', 'REFIN(+)', 'input', 'L'], ['6', 'REFIN(-)', 'input', 'L'], ['7', 'CIN1(-)', 'passive', 'L'], ['8', 'CIN1(+)', 'passive', 'L'],
    ['9', 'CIN2(+)', 'passive', 'L'], ['10', 'CIN2(-)', 'passive', 'L'], ['11', 'VIN(+)', 'input', 'L'], ['12', 'VIN(-)', 'input', 'L'],
    ['1', 'SCL', 'input', 'R'], ['16', 'SDA', 'bidirectional', 'R'], ['2', '~{RDY}', 'output', 'R'], ['3', 'EXCA', 'output', 'R'],
    ['4', 'EXCB', 'output', 'R'], ['15', 'NC', 'no_connect', 'R'], ['14', 'VDD', 'power_in', 'T'], ['13', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'AD4003BRMZ', cat: 'IC/ADC', mpn: 'AD4003BRMZ', mfr: 'Analog Devices', fp: 'Package_SO:MSOP-10_3x3mm_P0.5mm',
    ds: D + 'ad4003-4007-4011.pdf', desc: '18-bit 2 MSPS differential SAR ADC, SPI, MSOP-10', kw: 'ADC SAR SPI',
    notes: 'VDD=1.8V core, VIO=3.3V digital I/O, REF=4.096V',
    pins: [['3', 'IN+', 'input', 'L'], ['4', 'IN-', 'input', 'L'], ['1', 'REF', 'input', 'L'],
    ['6', 'CNV', 'input', 'R'], ['9', 'SDI', 'input', 'R'], ['8', 'SCK', 'input', 'R'], ['7', 'SDO', 'output', 'R'],
    ['2', 'VDD', 'power_in', 'T'], ['10', 'VIO', 'power_in', 'T'], ['5', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'OPA657U', cat: 'IC/OpAmp', mpn: 'OPA657U', mfr: 'Texas Instruments', fp: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
    ds: 'https://www.ti.com/lit/ds/symlink/opa657.pdf', desc: '1.6 GHz JFET-input op-amp (piezo charge amplifier), SOIC-8', kw: 'opamp charge amplifier PZT',
    notes: 'Decompensated (min noise gain >= 7 V/V; satisfied by Cs_PZT/Cf >= 10)', w: 12.7,
    pins: [['3', '+IN', 'input', 'L'], ['2', '-IN', 'input', 'L'], ['6', 'OUT', 'output', 'R'],
    ['1', 'NC1', 'no_connect', 'R'], ['5', 'NC5', 'no_connect', 'R'], ['8', 'NC8', 'no_connect', 'R'],
    ['7', 'V+', 'power_in', 'T'], ['4', 'V-', 'power_in', 'B']]
  }),
  ic({
    name: 'OPA2890ID', cat: 'IC/OpAmp', mpn: 'OPA2890ID', mfr: 'Texas Instruments', fp: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
    ds: 'https://www.ti.com/lit/ds/symlink/opa2890.pdf', desc: 'Dual 250 MHz low-noise op-amp (4th-order 100-500 kHz MFB band-pass filter), SOIC-8', kw: 'dual opamp filter MFB',
    notes: 'Dual +/-5V rated wideband op-amp for 2-stage MFB BPF', w: 15.24,
    pins: [['2', '-INA', 'input', 'L'], ['3', '+INA', 'input', 'L'], ['6', '-INB', 'input', 'L'], ['5', '+INB', 'input', 'L'],
    ['1', 'OUTA', 'output', 'R'], ['7', 'OUTB', 'output', 'R'],
    ['8', 'V+', 'power_in', 'T'], ['4', 'V-', 'power_in', 'B']]
  }),
  ic({
    name: 'AD8515ARTZ', cat: 'IC/OpAmp', mpn: 'AD8515ARTZ', mfr: 'Analog Devices', fp: 'Package_TO_SOT_SMD:SOT-23-5',
    ds: D + 'AD8515_8517_8518.pdf', desc: 'RRIO op-amp (IDE excitation buffer / triaxial guard follower), SOT-23-5', kw: 'opamp buffer', w: 10.16,
    notes: 'Unity-gain stable CMOS RRIO amplifier (max supply 5.5V)',
    pins: [['3', '+IN', 'input', 'L'], ['4', '-IN', 'input', 'L'], ['1', 'OUT', 'output', 'R'],
    ['5', 'V+', 'power_in', 'T'], ['2', 'V-', 'power_in', 'B']]
  }),
  ic({
    name: 'ADA4945-1ACPZ', cat: 'IC/OpAmp', mpn: 'ADA4945-1ACPZ', mfr: 'Analog Devices', fp: 'Package_CSP:LFCSP-16-1EP_3x3mm_P0.5mm_EP1.6x1.6mm_ThermalVias',
    ds: D + 'ada4945-1.pdf', desc: 'Low-noise fully differential ADC driver for AD4003, LFCSP-16', kw: 'FDA differential amplifier',
    notes: 'Single-to-differential driver with VOCM=2.048V and output clamp', w: 17.78,
    pins: [['2', '+IN', 'input', 'L'], ['3', '-IN', 'input', 'L'], ['1', '-FB', 'passive', 'L'], ['4', '+FB', 'passive', 'L'], ['10', 'VOCM', 'input', 'L'], ['5', 'MODE', 'input', 'L'], ['8', '+VCLAMP', 'input', 'L'], ['9', '-VCLAMP', 'input', 'L'],
    ['16', '+OUT', 'output', 'R'], ['15', '-OUT', 'output', 'R'], ['7', 'NC', 'no_connect', 'R'],
    ['6', '+VS1', 'power_in', 'T'], ['13', '+VS2', 'passive', 'T'], ['14', '+VS3', 'passive', 'T'],
    ['11', '-VS1', 'power_in', 'B'], ['12', '-VS2', 'passive', 'B'], ['17', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'ADR4540BRZ', cat: 'IC/Reference', mpn: 'ADR4540BRZ', mfr: 'Analog Devices', fp: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
    ds: D + 'ADR4520_4525_4530_4533_4540_4550.pdf', desc: 'Ultralow noise 4.096V precision voltage reference (AD4003 REF), SOIC-8', kw: 'voltage reference 4.096V',
    notes: 'Drives AD4003 REF and 2.048V VOCM divider',
    pins: [['2', 'VIN', 'power_in', 'L'], ['6', 'VOUT', 'power_out', 'R'],
    ['1', 'NC1', 'no_connect', 'R'], ['3', 'NC3', 'no_connect', 'R'], ['5', 'NC5', 'no_connect', 'R'], ['7', 'NC7', 'no_connect', 'R'], ['8', 'NC8', 'no_connect', 'R'],
    ['4', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'TPS54331DDA', cat: 'IC/Power', mpn: 'TPS54331DDAR', mfr: 'Texas Instruments', fp: 'Package_SO:SOIC-8-1EP_3.9x4.9mm_P1.27mm_EP2.41x3.81mm',
    ds: 'https://www.ti.com/lit/ds/symlink/tps54331.pdf', desc: '3A 28V-max step-down buck converter (5.41V intermediate pre-regulator), SOIC-8 PowerPAD', kw: 'buck regulator',
    notes: 'HOLD-POINT: 28V max operating input (30V abs max) - verify surge clamp vs 24V supply', w: 15.24,
    pins: [['3', 'EN', 'input', 'L'], ['4', 'SS', 'passive', 'L'], ['5', 'VSENSE', 'input', 'L'], ['6', 'COMP', 'passive', 'L'],
    ['1', 'BOOT', 'passive', 'R'], ['8', 'PH', 'power_out', 'R'], ['2', 'VIN', 'power_in', 'T'],
    ['7', 'GND', 'power_in', 'B'], ['9', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'TPS7A4700RGW', cat: 'IC/Power', mpn: 'TPS7A4700RGWR', mfr: 'Texas Instruments', fp: 'Package_DFN_QFN:Texas_RGW0020A_VQFN-20-1EP_5x5mm_P0.65mm_EP3.15x3.15mm_ThermalVias',
    ds: 'https://www.ti.com/lit/ds/symlink/tps7a47.pdf', desc: '1A 4.17-uVRMS ultra-low-noise positive LDO (+5V_A analog rail), VQFN-20', kw: 'low noise LDO +5VA ANY-OUT',
    notes: 'ANY-OUT: ground pins 6 (3.2V) and 10 (0.4V) for 1.4+3.2+0.4 = 5.00V output', w: 17.78,
    pins: [['15', 'IN1', 'power_in', 'L'], ['16', 'IN2', 'passive', 'L'], ['13', 'EN', 'input', 'L'], ['14', 'NR', 'passive', 'L'],
    ['6', '3P2V', 'input', 'L'], ['10', '0P4V', 'input', 'L'], ['4', '6P4V1', 'input', 'L'], ['5', '6P4V2', 'input', 'L'],
    ['8', '1P6V', 'input', 'L'], ['9', '0P8V', 'input', 'L'], ['11', '0P2V', 'input', 'L'], ['12', '0P1V', 'input', 'L'],
    ['1', 'OUT1', 'power_out', 'R'], ['20', 'OUT2', 'passive', 'R'], ['3', 'SENSE', 'input', 'R'],
    ['7', 'GND', 'power_in', 'B'], ['21', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'LM27761DSGR', cat: 'IC/Power', mpn: 'LM27761DSGR', mfr: 'Texas Instruments', fp: 'Package_SON:Texas_DSG0008A_WSON-8-1EP_2x2mm_P0.5mm_EP0.9x1.6mm',
    ds: 'https://www.ti.com/lit/ds/symlink/lm27761.pdf', desc: 'Switched-capacitor voltage inverter (pre-inverter for TPS7A33 -5V_A rail), WSON-8', kw: 'charge pump negative regulator',
    notes: 'Max VIN = 5.5V; CPOUT (-5.3V) feeds TPS7A3301RGW IN', w: 15.24,
    pins: [['1', 'VIN', 'power_in', 'L'], ['6', 'EN', 'input', 'L'], ['8', 'C1+', 'passive', 'L'], ['7', 'C1-', 'passive', 'L'],
    ['3', 'CPOUT', 'power_out', 'R'], ['4', 'VOUT', 'power_out', 'R'], ['5', 'VFB', 'input', 'R'],
    ['2', 'GND', 'power_in', 'B'], ['9', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'LM27762DSSR', cat: 'IC/Power', mpn: 'LM27762DSSR', mfr: 'Texas Instruments', fp: 'Package_SON:WSON-12-1EP_3x2mm_P0.5mm_EP1x2.65_ThermalVias',
    ds: 'https://www.ti.com/lit/ds/symlink/lm27762.pdf', desc: 'Low-noise positive and negative output charge pump, WSON-12', kw: 'charge pump dual rail',
    notes: 'Alternative to LM27761 (max VIN = 5.5V)', w: 15.24,
    pins: [['3', 'VIN', 'power_in', 'L'], ['12', 'EN+', 'input', 'L'], ['8', 'EN-', 'input', 'L'], ['10', 'C+', 'passive', 'L'], ['9', 'C-', 'passive', 'L'], ['5', 'CP', 'passive', 'L'],
    ['11', 'OUT+', 'power_out', 'R'], ['2', 'FB+', 'input', 'R'], ['6', 'OUT-', 'power_out', 'R'], ['7', 'FB-', 'input', 'R'], ['1', 'PGOOD', 'open_collector', 'R'],
    ['4', 'GND', 'power_in', 'B'], ['13', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'TPS7A3301RGW', cat: 'IC/Power', mpn: 'TPS7A3301RGWR', mfr: 'Texas Instruments', fp: 'Package_DFN_QFN:Texas_RGW0020A_VQFN-20-1EP_5x5mm_P0.65mm_EP3.15x3.15mm_ThermalVias',
    ds: 'https://www.ti.com/lit/ds/symlink/tps7a33.pdf', desc: '1A ultra-low-noise negative LDO (-5V_A analog rail), VQFN-20', kw: 'negative LDO low noise',
    notes: 'Rfb1=324k, Rfb2=100k sets VOUT = -1.18*(1+3.24) = -5.00V', w: 15.24,
    pins: [['15', 'IN1', 'power_in', 'L'], ['16', 'IN2', 'passive', 'L'], ['13', 'EN', 'input', 'L'], ['14', 'NR/SS', 'passive', 'L'],
    ['1', 'OUT1', 'power_out', 'R'], ['20', 'OUT2', 'passive', 'R'], ['3', 'FB', 'input', 'R'],
    ['7', 'GND', 'power_in', 'B'], ['21', 'EP', 'power_in', 'B']]
  }),
  ic({
    name: 'TLV75733PDBV', cat: 'IC/Power', mpn: 'TLV75733PDBVR', mfr: 'Texas Instruments', fp: 'Package_TO_SOT_SMD:SOT-23-5',
    ds: 'https://www.ti.com/lit/ds/symlink/tlv757p.pdf', desc: '1A LDO, fixed 3.3V (+3.3V digital rail, max VIN=5.5V), SOT-23-5', kw: 'LDO 3.3V', w: 12.7,
    notes: 'Fed from +5.41V intermediate rail (<5.5V max VIN)',
    pins: [['3', 'EN', 'input', 'L'], ['4', 'NC', 'no_connect', 'L'], ['5', 'OUT', 'power_out', 'R'],
    ['1', 'IN', 'power_in', 'T'], ['2', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'TLV75718PDBV', cat: 'IC/Power', mpn: 'TLV75718PDBVR', mfr: 'Texas Instruments', fp: 'Package_TO_SOT_SMD:SOT-23-5',
    ds: 'https://www.ti.com/lit/ds/symlink/tlv757p.pdf', desc: '1A LDO, fixed 1.8V (+1.8V AD4003 core rail), SOT-23-5', kw: 'LDO 1.8V AD4003', w: 12.7,
    notes: 'Fed from +3.3V rail to supply AD4003 1.8V VDD',
    pins: [['3', 'EN', 'input', 'L'], ['4', 'NC', 'no_connect', 'L'], ['5', 'OUT', 'power_out', 'R'],
    ['1', 'IN', 'power_in', 'T'], ['2', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'TLV1117-33', cat: 'IC/Power', mpn: 'TLV1117-33IDCYR', mfr: 'Texas Instruments', fp: 'Package_TO_SOT_SMD:SOT-223-3_TabPin2',
    ds: 'https://www.ti.com/lit/ds/symlink/tlv1117.pdf', desc: '800mA LDO fixed 3.3V (15V-input alternative to TLV75733), SOT-223', kw: 'LDO 3.3V', w: 10.16,
    notes: 'Alternative 3.3V regulator',
    pins: [['3', 'VI', 'power_in', 'L'], ['2', 'VO', 'power_out', 'R'], ['1', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'ISOW7741DFMR', cat: 'IC/Isolator', mpn: 'ISOW7741DFMR', mfr: 'Texas Instruments', fp: 'Package_SO:SOIC-20W_7.5x12.8mm_P1.27mm',
    ds: 'https://www.ti.com/lit/ds/symlink/isow7741.pdf', desc: 'Quad-channel 3/1 digital isolator with integrated isolated DC-DC, SOIC-20W', kw: 'isolator DCDC CAN isolation',
    notes: 'VSEL=GND2 selects 3.3V isolated output for TCAN334D', w: 20.32,
    pins: [['1', 'VIO', 'power_in', 'L'], ['2', 'INA', 'input', 'L'], ['3', 'INB', 'input', 'L'], ['4', 'INC', 'input', 'L'], ['5', 'OUTD', 'output', 'L'], ['7', 'EN_IO1', 'input', 'L'], ['8', 'EN/FLT', 'bidirectional', 'L'],
    ['20', 'VISOIN', 'power_in', 'R'], ['19', 'OUTA', 'output', 'R'], ['18', 'OUTB', 'output', 'R'], ['17', 'OUTC', 'output', 'R'], ['16', 'IND', 'input', 'R'], ['14', 'EN_IO2', 'input', 'R'], ['13', 'VSEL', 'input', 'R'], ['12', 'VISOOUT', 'power_out', 'R'],
    ['9', 'VDD', 'power_in', 'T'],
    ['6', 'GNDIO', 'power_in', 'B'], ['10', 'GND1', 'power_in', 'B'], ['11', 'GND2', 'power_out', 'B'], ['15', 'GISOIN', 'power_in', 'B']]
  }),
  ic({
    name: 'TCAN334D', cat: 'IC/Interface', mpn: 'TCAN334D', mfr: 'Texas Instruments', fp: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
    ds: 'https://www.ti.com/lit/ds/symlink/tcan334.pdf', desc: '3.3V CAN-FD transceiver with standby and shutdown, SOIC-8', kw: 'CAN CAN-FD transceiver',
    notes: 'Powered from isolated +3V3_ISO / GND_ISO domain', w: 15.24,
    pins: [['1', 'TXD', 'input', 'L'], ['4', 'RXD', 'output', 'L'], ['5', 'SHDN', 'input', 'L'], ['8', 'STB', 'input', 'L'],
    ['7', 'CANH', 'bidirectional', 'R'], ['6', 'CANL', 'bidirectional', 'R'],
    ['3', 'VCC', 'power_in', 'T'], ['2', 'GND', 'power_in', 'B']]
  }),
  ic({
    name: 'STM32G474RET6', cat: 'IC/MCU', mpn: 'STM32G474RET6', mfr: 'STMicroelectronics', fp: 'Package_QFP:LQFP-64_10x10mm_P0.5mm',
    ds: 'https://www.st.com/resource/en/datasheet/stm32g474re.pdf', desc: '170 MHz Arm Cortex-M4F MCU, 512KB Flash, 128KB SRAM, HRTIM, FMAC, CORDIC, FDCAN, LQFP-64', kw: 'STM32G4 MCU DSP HRTIM FDCAN',
    notes: 'Verified pin numbers 1..64 against ST LQFP-64 datasheet & KiCad MCU_ST_STM32G4:STM32G474RETx', w: 30.48,
    pins: [
      // Left: Clocks, Reset, AE SPI1/HRTIM/FDA, CGS I2C1/EXTI, remaining Port A/B
      ['5', 'PF0_OSC_IN', 'bidirectional', 'L'], ['6', 'PF1_OSC_OUT', 'bidirectional', 'L'], ['7', 'PG10_NRST', 'bidirectional', 'L'],
      ['42', 'PA8', 'bidirectional', 'L'], ['19', 'PA5', 'bidirectional', 'L'], ['20', 'PA6', 'bidirectional', 'L'], ['21', 'PA7', 'bidirectional', 'L'], ['24', 'PB0', 'bidirectional', 'L'],
      ['61', 'PB8', 'bidirectional', 'L'], ['62', 'PB9', 'bidirectional', 'L'], ['2', 'PC13', 'bidirectional', 'L'],
      ['12', 'PA0', 'bidirectional', 'L'], ['13', 'PA1', 'bidirectional', 'L'], ['14', 'PA2', 'bidirectional', 'L'], ['17', 'PA3', 'bidirectional', 'L'], ['18', 'PA4', 'bidirectional', 'L'],
      ['25', 'PB1', 'bidirectional', 'L'], ['26', 'PB2', 'bidirectional', 'L'], ['30', 'PB10', 'bidirectional', 'L'], ['33', 'PB11', 'bidirectional', 'L'], ['34', 'PB12', 'bidirectional', 'L'],
      ['35', 'PB13', 'bidirectional', 'L'], ['36', 'PB14', 'bidirectional', 'L'], ['37', 'PB15', 'bidirectional', 'L'], ['3', 'PC14', 'bidirectional', 'L'], ['4', 'PC15', 'bidirectional', 'L'],
      // Right: FDCAN, USART1, SWD, Status LEDs, remaining Port B/C/D
      ['45', 'PA11', 'bidirectional', 'R'], ['46', 'PA12', 'bidirectional', 'R'], ['22', 'PC4', 'bidirectional', 'R'],
      ['43', 'PA9', 'bidirectional', 'R'], ['44', 'PA10', 'bidirectional', 'R'],
      ['49', 'PA13', 'bidirectional', 'R'], ['50', 'PA14', 'bidirectional', 'R'], ['56', 'PB3', 'bidirectional', 'R'],
      ['8', 'PC0', 'bidirectional', 'R'], ['9', 'PC1', 'bidirectional', 'R'], ['10', 'PC2', 'bidirectional', 'R'],
      ['11', 'PC3', 'bidirectional', 'R'], ['23', 'PC5', 'bidirectional', 'R'], ['38', 'PC6', 'bidirectional', 'R'], ['39', 'PC7', 'bidirectional', 'R'], ['40', 'PC8', 'bidirectional', 'R'],
      ['41', 'PC9', 'bidirectional', 'R'], ['51', 'PA15', 'bidirectional', 'R'], ['52', 'PC10', 'bidirectional', 'R'], ['53', 'PC11', 'bidirectional', 'R'], ['54', 'PC12', 'bidirectional', 'R'],
      ['55', 'PD2', 'bidirectional', 'R'], ['57', 'PB4', 'bidirectional', 'R'], ['58', 'PB5', 'bidirectional', 'R'], ['59', 'PB6', 'bidirectional', 'R'], ['60', 'PB7', 'bidirectional', 'R'],
      // Top: Power inputs
      ['1', 'VBAT', 'power_in', 'T'], ['16', 'VDD1', 'power_in', 'T'], ['32', 'VDD2', 'power_in', 'T'], ['48', 'VDD3', 'power_in', 'T'], ['64', 'VDD4', 'power_in', 'T'],
      ['29', 'VDDA', 'power_in', 'T'], ['28', 'VREF+', 'input', 'T'],
      // Bottom: Grounds
      ['15', 'VSS1', 'power_in', 'B'], ['31', 'VSS2', 'passive', 'B'], ['47', 'VSS3', 'passive', 'B'], ['63', 'VSS4', 'passive', 'B'], ['27', 'VSSA', 'power_in', 'B'],
    ]
  }),
]);

// ============================ MADS_Passive =============================
const pv = { cat: 'Passive' };
w('MADS_Passive.kicad_sym', [
  two({ ...pv, name: 'R_MF_0603', fp: 'Resistor_SMD:R_0603_1608Metric', desc: 'Precision metal-film resistor 0603 (0.1%/25ppm for gain/filter/R1R2)', kw: 'R resistor' }, BOX, 'R', RPIN, RPIN2),
  two({ ...pv, name: 'R_0603', fp: 'Resistor_SMD:R_0603_1608Metric', desc: 'General resistor 0603 (pull-ups, LED, gate bias)', kw: 'R resistor' }, BOX, 'R', RPIN, RPIN2),
  two({ ...pv, name: 'C_NP0_0603', fp: 'Capacitor_SMD:C_0603_1608Metric', desc: 'NP0/C0G precision capacitor 0603 (charge-amp feedback, MFB BPF, crystal load)', kw: 'C capacitor NP0 C0G' }, CAP, 'C', RPIN, RPIN2),
  two({ ...pv, name: 'C_X7R_0603', fp: 'Capacitor_SMD:C_0603_1608Metric', desc: 'X7R capacitor 0603 (100nF local supply bypass, filtering)', kw: 'C capacitor X7R' }, CAP, 'C', RPIN, RPIN2),
  two({ ...pv, name: 'C_X7R_0805', fp: 'Capacitor_SMD:C_0805_2012Metric', desc: 'X7R capacitor 0805 (1uF-22uF bulk / regulator filtering)', kw: 'C capacitor X7R bulk' }, CAP, 'C', RPIN, RPIN2),
  two({ ...pv, name: 'L_Power', fp: 'Inductor_SMD:L_Bourns_SRN6045TA', mpn: 'SRN6045TA-150M', mfr: 'Bourns', desc: 'Shielded power inductor 6x6mm (15uH buck / 4.7uH Pi filter)', kw: 'L inductor buck' }, BOXF, 'L', RPIN, RPIN2),
  two({ ...pv, name: 'FerriteBead_0603', fp: 'Inductor_SMD:L_0603_1608Metric', desc: 'Ferrite bead 0603 (600R @ 100MHz EMI isolation)', kw: 'FB ferrite' }, BOXF, 'FB', RPIN, RPIN2),
  two({ ...pv, name: 'Fuse_PTC_1812', fp: 'Fuse:Fuse_1812_4532Metric', desc: '500mA PTC resettable polyfuse 1812 (24V input overcurrent)', kw: 'F fuse PTC' }, BOX, 'F', RPIN, RPIN2),
  two({ ...pv, name: 'TVS_SMB', cat: 'Protection', fp: 'Diode_SMD:D_SMB', desc: 'Unidirectional TVS, SMB', notes: 'pin1=K pin2=A', kw: 'TVS SMBJ' },
    TVS, 'D', ['2', 'A', 'passive'], ['1', 'K', 'passive']),
  two({ ...pv, name: 'TVS_BiDir_SMB', cat: 'Protection', fp: 'Diode_SMD:D_SMB', mpn: 'SMBJ24CA', mfr: 'Littelfuse', desc: 'Bidirectional surge TVS, SMB. HOLD-POINT: verify clamp vs TPS54331 28V max input', kw: 'TVS bidirectional SMBJ' },
    TVS, 'D', RPIN, RPIN2),
  two({ ...pv, name: 'D_Schottky_SMA', cat: 'Protection', fp: 'Diode_SMD:D_SMA', mpn: 'B340A-13-F', mfr: 'Diodes Inc.', desc: '40V 3A Schottky catch diode for TPS54331 buck, SMA', notes: 'pin1=K pin2=A', kw: 'Schottky B340A' },
    DIODE, 'D', ['2', 'A', 'passive'], ['1', 'K', 'passive']),
  two({ ...pv, name: 'D_Zener_SOD123', cat: 'Protection', fp: 'Diode_SMD:D_SOD-123', mpn: 'MMSZ5242B-7-F', mfr: 'Diodes Inc.', desc: '12V Zener diode (PMOS Vgs clamp for 24V reverse-polarity guard), SOD-123', notes: 'pin1=K pin2=A', kw: 'Zener 12V' },
    TVS, 'D', ['2', 'A', 'passive'], ['1', 'K', 'passive']),
  two({ ...pv, name: 'LED_0603', fp: 'LED_SMD:LED_0603_1608Metric', desc: 'Status LED 0603 (Healthy/Warn/Fault)', notes: 'pin1=K pin2=A', kw: 'LED' },
    DIODE, 'D', ['2', 'A', 'passive'], ['1', 'K', 'passive']),
  pmos3({ cat: 'Protection', name: 'Q_PMOS_RPP_SOT23', fp: 'Package_TO_SOT_SMD:SOT-23', mpn: 'DMP4025SSD / Si2309CDS', mfr: 'Vishay', desc: '40V P-MOSFET reverse-polarity guard, SOT-23', notes: '1=G, 2=S, 3=D - verify vs MPN', kw: 'PMOS MOSFET reverse polarity' }),
  cmc4({ cat: 'Protection', name: 'L_CMC_4P', fp: 'Inductor_SMD:L_CommonModeChoke_Coilank_ACM2012', desc: 'Common-mode choke 4-pin (CAN-FD bus EMI filter)', kw: 'CMC common mode choke CAN' }),
  xtal4({ cat: 'Passive', name: 'Crystal_24MHz_3225', fp: 'Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm', desc: '24.000 MHz SMD crystal 3.2x2.5mm (STM32G4 HSE clock)', kw: 'crystal 24MHz HSE' }),
  two({ cat: 'Passive', name: 'NetTie_Star_GND', fp: 'NetTie:NetTie-2_SMD_Pad0.5mm', desc: 'Single-point Star Ground net-tie joining GNDA (AGND) and GND (DGND) beneath AD4003', kw: 'nettie star ground AGND DGND' },
    NT_BODY, 'NT', ['1', 'AGND', 'passive'], ['2', 'DGND', 'passive'], 'no'),
]);

// ============================ MADS_Connector ===========================
const cc = { cat: 'Connector' };
w('MADS_Connector.kicad_sym', [
  conn({ ...cc, name: 'J_Power_2P', fp: 'TerminalBlock_Phoenix:TerminalBlock_Phoenix_MKDS-1,5-2-5.08_1x02_P5.08mm_Horizontal', desc: 'J5: 24V DC industrial supply input (pin1=+24V_IN, pin2=GND)', pins: [['1', '+VIN'], ['2', 'GND']] }),
  conn({ ...cc, name: 'J_CAN_3P', fp: 'TerminalBlock_Phoenix:TerminalBlock_Phoenix_MKDS-1,5-3-5.08_1x03_P5.08mm_Horizontal', desc: 'J3: Isolated CAN-FD field bus (CANH, CANL, SHIELD)', pins: [['1', 'CANH'], ['2', 'CANL'], ['3', 'SHIELD']] }),
  conn({ ...cc, name: 'J_SWD_5P', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x05_P2.54mm_Vertical', desc: 'J4: SWD programming header (3V3, SWDIO, SWCLK, NRST, GND)', pins: [['1', '3V3'], ['2', 'SWDIO'], ['3', 'SWCLK'], ['4', 'NRST'], ['5', 'GND']] }),
  conn({ ...cc, name: 'J_UART_3P', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical', desc: 'J6: UART telemetry header (TX, RX, GND)', pins: [['1', 'TX'], ['2', 'RX'], ['3', 'GND']] }),
  conn({ ...cc, name: 'J_Cal_2P', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical', desc: 'J7: CGS bench calibration reference capacitor jumper', pins: [['1', '1'], ['2', '2']] }),
  conn({ ...cc, ref: 'TP', name: 'TestPoint', fp: 'TestPoint:TestPoint_Pad_D1.5mm', desc: 'PCB analog/power test point', pins: [['1', 'TP']] }),
]);

// ============================== MADS_Sensor ============================
const sc = { cat: 'Sensor' };
w('MADS_Sensor.kicad_sym', [
  conn({ ...sc, name: 'PZT5H_AE_Sensor', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical', desc: 'J1: PZT-5H acoustic emission sensor via triaxial cable (1=AE_CORE, 2=GUARD, 3=CHASSIS)', pins: [['1', 'AE_CORE'], ['2', 'GUARD'], ['3', 'CHASSIS']] }),
  conn({ ...sc, name: 'IDE_Grease_Probe', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical', desc: 'J2: 316L stainless IDE capacitive grease probe (1=DRIVE_EXC, 2=SENSE_IN, 3=SHIELD_GUARD)', pins: [['1', 'DRIVE_EXC'], ['2', 'SENSE_IN'], ['3', 'SHIELD_GUARD']] }),
]);

fs.readdirSync(OUT).filter(f => f.endsWith('.kicad_sym')).forEach(f => {
  const t = fs.readFileSync(path.join(OUT, f), 'utf8').replace(/"[^"]*"/g, '');
  const d = (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
  console.log(f, 'symbols:', (fs.readFileSync(path.join(OUT, f), 'utf8').match(/^  \(symbol "/gm) || []).length, d === 0 ? 'balanced' : 'UNBALANCED ' + d);
});
