import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { createServer } from 'node:http';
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
    return [
      ...(gpx.trk ?? []).flatMap(t => (t.trkseg ?? []).map(s => (s.trkpt ?? []).map(points))),
      ...(gpx.rte ?? []).map(r => (r.rtept ?? []).map(points))
    ];
  }
  const decoder = new Decoder(Stream.fromByteArray(data));
  const {messages, errors} = decoder.read();
  if (errors.length) console.warn(name, errors[0].message);
  const degrees = 180 / 2 ** 31;
  return [(messages.recordMesgs || []).map(r => [r.positionLat * degrees, r.positionLong * degrees])];
}

function readLines(name) {
  const lines = [];
  for (const segment of parse(name)) {
    const coordinates = segment.filter(([a,b]) => Math.abs(a)<=90 && Math.abs(b)<=180 && (a || b));
    if (coordinates.length < 2) continue;
    const line = simplify({type:'LineString', coordinates}, {tolerance:0.000015});
    lines.push(line.coordinates.map(p => p.map(x => +x.toFixed(6))));
  }
  return lines;
}

function scan() {
  const names = new Set(readdirSync(dir).filter(n => /\.(fit|gpx)(\.gz)?$/i.test(n)));
  for (const name of cache.keys()) if (!names.has(name)) cache.delete(name);
  const tracks = [];
  for (const name of names) {
    try {
      const stat = lstatSync(new URL(encodeURIComponent(name), dir));
      if (!stat.isFile()) continue;
      const version = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
      if (cache.get(name)?.version !== version) cache.set(name, {version, lines:readLines(name)});
      const {lines} = cache.get(name);
      if (lines.length) tracks.push(lines);
    } catch (error) {
      console.warn(name, error.message);
    }
  }
  return tracks;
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
