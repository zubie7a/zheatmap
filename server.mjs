import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { createServer } from 'node:http';
import { parse as parseCsv } from 'csv-parse/sync';
import { XMLParser } from 'fast-xml-parser';
import { gunzipSync } from 'node:zlib';
import { Decoder, Stream } from '@garmin/fitsdk';
import { simplify } from '@turf/simplify';

const dir = new URL('../activities/', import.meta.url);
const cache = new Map();
const xml = new XMLParser({ignoreAttributes:false, removeNSPrefix:true, processEntities:false,
  isArray: tag => ['trk','trkseg','trkpt','rte','rtept'].includes(tag)});

function parse(name) {
  let data = readFileSync(new URL(encodeURIComponent(name), dir));
  if (/\.gz$/i.test(name)) data = gunzipSync(data);
  if (/\.gpx(\.gz)?$/i.test(name)) {
    const {gpx} = xml.parse(data);
    const points = p => [Number(p['@_lat']), Number(p['@_lon'])];
    const time = gpx.trk?.[0]?.trkseg?.[0]?.trkpt?.[0]?.time ?? gpx.rte?.[0]?.rtept?.[0]?.time ?? gpx.metadata?.time ?? gpx.time;
    return {time, segments:[
      ...(gpx.trk ?? []).flatMap(t => (t.trkseg ?? []).map(s => (s.trkpt ?? []).map(points))),
      ...(gpx.rte ?? []).map(r => (r.rtept ?? []).map(points))
    ]};
  }
  const decoder = new Decoder(Stream.fromByteArray(data));
  const {messages, errors} = decoder.read();
  if (errors.length) console.warn(name, errors[0].message);
  const degrees = 180 / 2 ** 31;
  const records = messages.recordMesgs || [];
  const time = messages.sessionMesgs?.[0]?.startTime ?? records[0]?.timestamp;
  return {time, segments:[records.map(r => [r.positionLat * degrees, r.positionLong * degrees])]};
}

function readLines(name) {
  const lines = [];
  const {time, segments} = parse(name);
  for (const segment of segments) {
    const coordinates = segment.filter(([a,b]) => Math.abs(a)<=90 && Math.abs(b)<=180 && (a || b));
    if (coordinates.length < 2) continue;
    const line = simplify({type:'LineString', coordinates}, {tolerance:0.000015});
    lines.push(line.coordinates.map(p => p.map(x => +x.toFixed(6))));
  }
  const start = new Date(time);
  const date = Number.isFinite(start.getTime()) ? start.toLocaleDateString('sv-SE') : null;
  return {date, lines};
}

function activityTypes() {
  const types = new Map();
  try {
    const csv = readFileSync(new URL('../activities.csv', import.meta.url));
    for (const row of parseCsv(csv, {columns:true, bom:true, skip_empty_lines:true})) {
      const type = row['Activity Type']?.trim();
      if (type && row.Filename) types.set(row.Filename.split('/').pop(), type);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Cannot read activity types:', error.message);
  }
  return types;
}

function scan() {
  const types = activityTypes();
  const available = new Set();
  const names = new Set(readdirSync(dir).filter(n => /\.(fit|gpx)(\.gz)?$/i.test(n)));
  for (const name of cache.keys()) if (!names.has(name)) cache.delete(name);
  const tracks = [];
  for (const name of names) {
    try {
      const stat = lstatSync(new URL(encodeURIComponent(name), dir));
      if (!stat.isFile()) continue;
      const type = types.get(name) || 'Unclassified';
      available.add(type);
      const version = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
      if (cache.get(name)?.version !== version) cache.set(name, {version, track:readLines(name)});
      const {track} = cache.get(name);
      if (track.lines.length) tracks.push({...track, type});
    } catch (error) {
      console.warn(name, error.message);
    }
  }
  return {tracks, types:[...available].sort()};
}

const assets = new Map([
  ['/index.html','text/html; charset=utf-8'],
  ['/node_modules/leaflet/dist/leaflet.css','text/css'],
  ['/node_modules/leaflet/dist/leaflet.js','text/javascript']
]);
createServer((req,res) => {
  if (!['127.0.0.1:8743','localhost:8743'].includes(req.headers.host)) return res.writeHead(403).end();
  const path = req.url.split('?')[0];
  const file = path === '/' ? '/index.html' : path;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  try {
    if (path === '/api/tracks') {
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify(scan()));
    }
    if (!assets.has(file)) return res.writeHead(404).end();
    res.setHeader('Content-Type',assets.get(file));
    res.end(readFileSync(new URL('.'+file,import.meta.url)));
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(8743,'127.0.0.1',() => console.log('http://127.0.0.1:8743/'));
