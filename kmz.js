/* Scrie misiunea în dialectul WPML folosit de DJI Fly: două fișiere, spațiul de nume uav.com. */
const Kmz = (() => {
  const DR = typeof module !== 'undefined' ? require('./drona.js') : Drona;
  const esc = s => String(s).replace(/[\u0000-\u001f\u007f]/g, '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const t = (k, v) => `<wpml:${k}>${v}</wpml:${k}>`, n1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const CFG = v => t('missionConfig', t('flyToWaylineMode', 'safely') + t('finishAction', 'goHome') + t('exitOnRCLost', 'executeLostAction') +
    t('executeRCLostAction', 'goBack') + t('globalTransitionalSpeed', n1(Math.min(v, 5))) + t('droneInfo', t('droneEnumValue', DR.wpml.enum) + t('droneSubEnumValue', DR.wpml.sub)));
  const ACT = {
    gimbal: p => ['gimbalRotate', t('gimbalHeadingYawBase', 'aircraft') + t('gimbalRotateMode', 'absoluteAngle') + t('gimbalPitchRotateEnable', 1) + t('gimbalPitchRotateAngle', p) +
      t('gimbalRollRotateEnable', 0) + t('gimbalRollRotateAngle', 0) + t('gimbalYawRotateEnable', 0) + t('gimbalYawRotateAngle', 0) + t('gimbalRotateTimeEnable', 0) + t('gimbalRotateTime', 0) + t('payloadPositionIndex', 0)],
    hover: s => ['hover', t('hoverTime', s)],
    photo: () => ['takePhoto', t('payloadPositionIndex', 0) + t('useGlobalPayloadLensIndex', 0)]
  };
  function group(id, i, acts) {
    return t('actionGroup', t('actionGroupId', id) + t('actionGroupStartIndex', i) + t('actionGroupEndIndex', i) + t('actionGroupMode', acts.length > 1 ? 'sequence' : 'parallel') +
      t('actionTrigger', t('actionTriggerType', 'reachPoint')) + acts.map(([f, p], k) => t('action', t('actionId', k + 1) + t('actionActuatorFunc', f) + t('actionActuatorFuncParam', p))).join(''));
  }
  /** p.stop: viraj la capăt de linie, cu oprire de 1 s. Modul interval folosește aceleași viraje curbe ca misiunile făcute în DJI Fly.
      mode: through (din mers), stop (oprire la punct), interval (pozele sunt pornite din DJI Fly). */
  function xml({ name, pts, speed, mode, now }) {
    const ns = 'xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="http://www.uav.com/wpmz/1.0.2"';
    const curb = mode !== 'stop'; let g = 0, pitch = null;
    const marks = pts.map((p, i) => {
      const acts = []; if (p.pitch !== pitch) { acts.push(ACT.gimbal(p.pitch), ACT.hover(3)); pitch = p.pitch; } else if (mode === 'stop' && p.photo || p.stop) acts.push(ACT.hover(1));
      if (p.photo) acts.push(ACT.photo());
      const ends = i === 0 || i === pts.length - 1;
      const turn = curb ? (ends || p.stop ? 'toPointAndStopWithContinuityCurvature' : 'toPointAndPassWithContinuityCurvature') : 'toPointAndStopWithDiscontinuityCurvature';
      return `<Placemark><Point><coordinates>${p.lon.toFixed(9)},${p.lat.toFixed(9)}</coordinates></Point>` + t('index', i) + t('executeHeight', n1(p.h)) + t('waypointSpeed', n1(speed)) +
        t('waypointHeadingParam', t('waypointHeadingMode', 'followWayline') + t('waypointHeadingAngle', 0) + t('waypointPoiPoint', '0.000000,0.000000,0.000000') + t('waypointHeadingAngleEnable', 0) + t('waypointHeadingPathMode', 'followBadArc') + t('waypointHeadingPoiIndex', 0)) +
        t('waypointTurnParam', t('waypointTurnMode', turn) + t('waypointTurnDampingDist', 0)) + t('useStraightLine', curb ? 0 : 1) + (acts.length ? group(++g, i, acts) : '') +
        t('waypointGimbalHeadingParam', t('waypointGimbalPitchAngle', p.pitch) + t('waypointGimbalYawAngle', 0)) + '</Placemark>';
    }).join('\n');
    const head = `<?xml version="1.0" encoding="UTF-8"?>\n<kml ${ns}><Document>`, cfg = CFG(speed), H = Math.max(...pts.map(p => p.h));
    return {
      'wpmz/template.kml': head + t('author', esc(name)) + t('createTime', now) + t('updateTime', now) + cfg + '<Folder>' + t('templateType', 'waypoint') + t('templateId', 0) +
        t('waylineCoordinateSysParam', t('coordinateMode', 'WGS84') + t('heightMode', 'relativeToStartPoint') + t('positioningType', 'GPS')) + t('autoFlightSpeed', n1(speed)) + t('globalHeight', n1(H)) +
        t('caliFlightEnable', 0) + t('gimbalPitchMode', 'usePointSetting') + '\n' + marks + '</Folder></Document></kml>',
      'wpmz/waylines.wpml': head + cfg + '<Folder>' + t('templateId', 0) + t('executeHeightMode', 'relativeToStartPoint') + t('waylineId', 0) + t('distance', 0) + t('duration', 0) + t('autoFlightSpeed', n1(speed)) + '\n' + marks + '</Folder></Document></kml>'
    };
  }
  const T = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xEDB88320 ^ (i >>> 1) : i >>> 1; return i; });
  const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  async function deflate(b) {
    try { return [8, new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())]; }
    catch { return [0, b]; }
  }
  async function zip(files, when = new Date()) {
    const out = [], dir = []; let off = 0, enc = new TextEncoder();
    const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, day = when.getFullYear() - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate();
    for (const [name, text] of Object.entries(files)) {
      const nm = enc.encode(name), raw = enc.encode(text), [m, d] = await deflate(raw);
      const hdr = new DataView(new ArrayBuffer(26)); [20, 0x800, m, time, day].forEach((v, i) => hdr.setUint16(i * 2, v, true)); hdr.setUint32(10, crc(raw), true); hdr.setUint32(14, d.length, true); hdr.setUint32(18, raw.length, true); hdr.setUint16(22, nm.length, true);
      const h = new Uint8Array(hdr.buffer);
      out.push(new Uint8Array([0x50, 0x4b, 3, 4]), h, nm, d);
      const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, off, true);
      dir.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), h, new Uint8Array(tail.buffer), nm); off += 30 + nm.length + d.length;
    }
    const n = Object.keys(files).length, size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...out, ...dir, e.buffer], { type: 'application/vnd.google-earth.kmz' });
  }
  return { xml, zip };
})();
if (typeof module !== 'undefined') module.exports = Kmz;
