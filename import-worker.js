import { BlobReader, BlobWriter, ZipReader } from '@zip.js/zip.js';
import { parse as parseCsv } from 'csv-parse/browser/esm/sync';
import { XMLParser } from 'fast-xml-parser';
import { Decoder, Stream } from '@garmin/fitsdk';
import { simplify } from '@turf/simplify';

const xml = new XMLParser({ignoreAttributes:false, removeNSPrefix:true, processEntities:false,
  isArray: tag => ['trk','trkseg','trkpt','rte','rtept'].includes(tag)});

async function parse(name, blob) {
  const stream = /\.gz$/i.test(name) ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream();
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  if (/\.gpx(\.gz)?$/i.test(name)) {
    const {gpx} = xml.parse(new TextDecoder().decode(data));
    const points = p => [Number(p['@_lat']), Number(p['@_lon'])];
    const time = gpx.trk?.[0]?.trkseg?.[0]?.trkpt?.[0]?.time ?? gpx.rte?.[0]?.rtept?.[0]?.time ?? gpx.metadata?.time ?? gpx.time;
    const track = gpx.trk?.[0] ?? gpx.rte?.[0];
    return {time, title:track?.name || gpx.metadata?.name, type:track?.type, segments:[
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

async function readLines(name, blob) {
  const lines = [];
  const {time, segments, title, type} = await parse(name, blob);
  for (const segment of segments) {
    const coordinates = segment.filter(([a,b]) => Math.abs(a)<=90 && Math.abs(b)<=180 && (a || b));
    if (coordinates.length < 2) continue;
    const line = simplify({type:'LineString', coordinates}, {tolerance:0.000015});
    lines.push(line.coordinates.map(p => p.map(x => +x.toFixed(6))));
  }
  const start = new Date(time);
  const date = Number.isFinite(start.getTime()) ? start.toLocaleDateString('sv-SE') : null;
  return {date, timestamp:date ? start.getTime() : null, lines, title, type};
}

async function readMetadata(entry, saved) {
  const metadata = new Map();
  if (!entry) return metadata;
  try {
    const csv = await (await entry.read()).text();
    for (const row of parseCsv(csv, {columns:true, bom:true, skip_empty_lines:true})) {
      if (saved) {
        const file = row['Route Filename']?.split('/').pop();
        if (file) metadata.set(file, {title:row['Route Name']?.trim(), index:metadata.size});
        continue;
      }
      const type = row['Activity Type']?.trim();
      // csv-parse keeps the last duplicate Distance column, in meters.
      if (row.Filename) metadata.set(row.Filename.split('/').pop(), {
        type, title:row['Activity Name']?.trim(),
        meters:Number.parseFloat(row.Distance), seconds:Number.parseFloat(row['Moving Time'])
      });
    }
  } catch (error) {
    console.warn('Cannot read metadata:', error.message);
  }
  return metadata;
}

async function scanFolder(entries, folder) {
  const saved = folder === 'routes';
  const files = entries.filter(e => e.path.split('/').at(-2)?.toLowerCase() === folder && /\.(fit|gpx)(\.gz)?$/i.test(e.path));
  const metadata = await readMetadata(entries.find(e => e.path.split('/').pop().toLowerCase() === `${folder}.csv`), saved);
  if (saved) files.sort((a,b) => a.path.localeCompare(b.path, undefined, {numeric:true}));
  const tracks = [];
  for (const [index, entry] of files.entries()) {
    const name = entry.path.split('/').pop();
    try {
      const info = metadata.get(name);
      const track = await readLines(name, await entry.read());
      if (track.lines.length) tracks.push({...track, ...info,
        type:info?.type || (saved ? String(track.type || 'Route') : 'Unclassified'),
        title:info?.title || String(track.title || name),
        index:info?.index ?? index});
    } catch (error) {
      console.warn(name, error.message);
    }
    if (index % 5 === 0) postMessage({progress:`Reading ${saved ? 'route' : 'activity'} ${index+1} of ${files.length}…`});
  }
  return tracks;
}

self.onmessage = async ({data}) => {
  let archive;
  try {
    let entries;
    if (data.zip) {
      // Read the directory first; never unpack photos or unrelated files.
      archive = new ZipReader(new BlobReader(data.zip), {useWebWorkers:false});
      entries = (await archive.getEntries()).filter(e => !e.directory && !e.filename.includes('__MACOSX/'))
        .map(e => ({path:e.filename, read:() => e.getData(new BlobWriter())}));
    } else {
      entries = data.files.map(({path,file}) => ({path, read:() => file}));
    }
    const tracks = await scanFolder(entries, 'activities');
    const saved = await scanFolder(entries, 'routes');
    if (!tracks.length && !saved.length) throw new Error('No readable GPS tracks found in activities/ or routes/.');
    postMessage({tracks, saved, types:[...new Set(tracks.map(t => t.type))].sort()});
  } catch (error) {
    postMessage({error:`Could not import export: ${error.message}`});
  } finally {
    await archive?.close();
  }
};
