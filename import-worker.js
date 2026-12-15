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

async function readLines(name, blob) {
  const lines = [];
  const {time, segments} = await parse(name, blob);
  for (const segment of segments) {
    const coordinates = segment.filter(([a,b]) => Math.abs(a)<=90 && Math.abs(b)<=180 && (a || b));
    if (coordinates.length < 2) continue;
    const line = simplify({type:'LineString', coordinates}, {tolerance:0.000015});
    lines.push(line.coordinates.map(p => p.map(x => +x.toFixed(6))));
  }
  const start = new Date(time);
  const date = Number.isFinite(start.getTime()) ? start.toLocaleDateString('sv-SE') : null;
  return {date, timestamp:date ? start.getTime() : null, lines};
}

async function activityMetadata(entry) {
  const metadata = new Map();
  if (!entry) return metadata;
  try {
    const csv = await (await entry.read()).text();
    for (const row of parseCsv(csv, {columns:true, bom:true, skip_empty_lines:true})) {
      const type = row['Activity Type']?.trim();
      // csv-parse keeps the last duplicate Distance column, in meters.
      if (row.Filename) metadata.set(row.Filename.split('/').pop(), {
        type, title:row['Activity Name']?.trim(),
        meters:Number.parseFloat(row.Distance), seconds:Number.parseFloat(row['Elapsed Time'])
      });
    }
  } catch (error) {
    console.warn('Cannot read activity types:', error.message);
  }
  return metadata;
}

async function scan(entries) {
  const files = entries.filter(e => /(?:^|\/)activities\/[^/]+\.(fit|gpx)(\.gz)?$/i.test(e.path));
  if (!files.length) throw new Error('No GPX or FIT files found. Choose the export containing the activities folder.');
  const metadata = await activityMetadata(entries.find(e => /(?:^|\/)activities\.csv$/i.test(e.path)));
  const tracks = [];
  for (const [index, entry] of files.entries()) {
    const name = entry.path.split('/').pop();
    try {
      const info = metadata.get(name);
      const track = await readLines(name, await entry.read());
      if (track.lines.length) tracks.push({...track, ...info, type:info?.type || 'Unclassified', title:info?.title || name});
    } catch (error) {
      console.warn(name, error.message);
    }
    if (index % 5 === 0) postMessage({progress:`Reading activity ${index+1} of ${files.length}…`});
  }
  if (!tracks.length) throw new Error('No readable GPS tracks found in these activities.');
  return {tracks, types:[...new Set(tracks.map(t => t.type))].sort()};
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
    postMessage(await scan(entries));
  } catch (error) {
    postMessage({error:`Could not import export: ${error.message}`});
  } finally {
    await archive?.close();
  }
};
