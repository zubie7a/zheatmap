const relevant = path => /(?:^|\/)(activities|routes)(\.csv|\/[^/]+\.(fit|gpx)(\.gz)?)$/i.test(path);

async function droppedFolder(root) {
  const files = [];
  async function visit(directory) {
    const reader = directory.createReader();
    // Chromium returns at most 100 entries per batch.
    while (true) {
      const batch = await new Promise((resolve,reject) => reader.readEntries(resolve,reject));
      if (!batch.length) break;
      for (const entry of batch) {
        if (entry.isDirectory && /^(activities|routes)$/i.test(entry.name)) await visit(entry);
        if (entry.isFile && relevant(entry.fullPath)) {
          const file = await new Promise((resolve,reject) => entry.file(resolve,reject));
          files.push({file, path:entry.fullPath});
        }
      }
    }
  }
  await visit(root);
  return {files};
}

export function setupImport(onReady) {
  const el = id => document.getElementById(id);
  const status = el('status');
  const zone = el('drop');
  let busy = false;
  function finish(message) {
    busy = false;
    status.textContent = message;
    el('cancel').hidden = true;
    el('chooseZip').disabled = el('chooseFolder').disabled = false;
  }
  async function load(source) {
    if (busy || el('welcome').hidden) return;
    busy = true;
    el('chooseZip').disabled = el('chooseFolder').disabled = true;
    el('cancel').hidden = false;
    status.textContent = 'Opening export…';
    let worker;
    try {
      const input = await source;
      worker = new Worker(new URL('./import-worker.js', import.meta.url), {type:'module'});
      worker.onerror = () => {
        worker.terminate();
        finish('Import failed. Try an extracted folder in a current browser.');
      };
      worker.onmessage = ({data}) => {
        if (data.progress) {
          status.textContent = data.progress;
          return;
        }
        worker.terminate();
        finish(data.error || '');
        if (data.tracks) onReady(data);
      };
      worker.postMessage(input);
    } catch (error) {
      worker?.terminate();
      finish(`Cannot open export: ${error.message}`);
    }
  }
  el('cancel').onclick = () => location.reload();
  for (const id of ['zip','folder']) {
    const input = el(id);
    el(id === 'zip' ? 'chooseZip' : 'chooseFolder').onclick = () => input.click();
    input.onchange = () => {
      const selected = Array.from(input.files);
      input.value = '';
      if (!selected.length) return;
      if (id === 'zip') load({zip:selected[0]});
      else load({files:selected.filter(f => relevant(f.webkitRelativePath)).map(file => ({file,path:file.webkitRelativePath}))});
    };
  }
  document.ondragover = event => {
    event.preventDefault();
    if (!busy) zone.classList.add('active');
  };
  document.ondragleave = event => {
    if (!event.relatedTarget) zone.classList.remove('active');
  };
  document.ondrop = event => {
    event.preventDefault();
    zone.classList.remove('active');
    if (busy || el('welcome').hidden) return;
    const entry = event.dataTransfer.items[0]?.webkitGetAsEntry?.();
    const file = event.dataTransfer.files[0];
    if (entry?.isDirectory) load(droppedFolder(entry));
    else if (file && /\.zip$/i.test(file.name)) load({zip:file});
    else finish('Drop a Strava ZIP or use Select folder.');
  };
}
