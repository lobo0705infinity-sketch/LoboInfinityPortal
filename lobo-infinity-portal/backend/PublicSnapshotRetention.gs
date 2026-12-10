// Owner-only editor entry point. Scheduled triggers run the saved project.
function previewSnapshotRetention() { retentionBatch_(true); }

function enableSnapshotRetention() {
  const p = PropertiesService.getScriptProperties();
  if (Date.now() - Number(p.getProperty('RETENTION_PREVIEW') || 0) > 3600000)
    throw Error('Run preview first');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'scheduledRetention_'))
    ScriptApp.newTrigger('scheduledRetention_').timeBased().everyMinutes(30).create();
  scheduledRetention_();
}

function scheduledRetention_() { retentionBatch_(false); }

function retentionTime_(id) {
  if (!/^\d{8}T\d{6}Z$/.test(id)) return NaN;
  const time = Date.parse(id.replace(/^(....)(..)(..)T(..)(..)(..)Z$/, '$1-$2-$3T$4:$5:$6Z'));
  return Number.isFinite(time) && new Date(time).toISOString().replace(/[-:]|\.000/g,'') === id ? time : NaN;
}

// Manual catch-up uses a separate execution budget from scheduled maintenance.
function catchUpSnapshotRetention() { retentionBatch_(false, 240000); }

function retentionBatch_(preview, budget) {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  try {
    const start = Date.now(), day = 86400000;
    const p = PropertiesService.getScriptProperties();
    const root = DriveApp.getFolderById(p.getProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY));
    if (root.isTrashed() || root.getName() !== PUBLIC_SNAPSHOT_V1_ROOT_NAME) throw Error('Unexpected root');
    const pointer = JSON.parse(UrlFetchApp.fetch('https://ecwefvuvauaqpary.public.blob.vercel-storage.com/public-snapshots/current.json').getContentText());
    const latest = p.getProperty(PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY);
    if (!retentionTime_(latest) || !retentionTime_(pointer.snapshotId)) throw Error('Missing pins');
    const pins = new Set([latest, pointer.snapshotId, '20260903T042240Z', '20260903T130548Z', '20260903T194207Z']);
    Object.entries(p.getProperties()).forEach(([key,value]) => {
      if (/snapshot|rollback|publication/i.test(key))
        (value.match(/\d{8}T\d{6}Z/g)||[]).forEach(id => pins.add(id));
    });
    const state = JSON.parse(p.getProperty('RETENTION_STATE') || '{}');
    const kept = state.kept || {};
    for (const date in kept) if (retentionTime_(date+'T235959Z') < start-30*day) delete kept[date];
    // Prefer complete snapshots for three out of four batches. Maintain independent cursors.
    const prioritize = !preview && (budget || ((state.round || 0) % 4 !== 3));
    let folders = root.getFolders();
    if (prioritize) {
      const token = p.getProperty('RETENTION_MANIFEST_CURSOR');
      try { folders = token ? DriveApp.continueFileIterator(token) : DriveApp.getFilesByName('snapshot.json'); }
      catch(e) { folders = DriveApp.getFilesByName('snapshot.json'); }
    } else if (!preview && state.cursor) {
      try { folders = DriveApp.continueFolderIterator(state.cursor); }
      catch (e) { console.warn('Restarting expired scan'); }
    }
    const stats = {preview, latest, live:pointer.snapshotId, scanned:0, empty:0, expired:0, moved:0, bytes:0, skipped:0};
    const checked = new Set();
    const valid = (folder,id) => {
      const it = folder.getFilesByName('snapshot.json');
      if (!it.hasNext()) return false;
      const meta = JSON.parse(it.next().getBlob().getDataAsString());
      return meta.snapshotId === id && meta.status === 'validated';
    };
    while (Date.now()-start < (preview ? 25000 : (budget || 45000)) && folders.hasNext()) {
      let folder = folders.next();
      if (prioritize) {
        const owners = folder.getParents();
        if (!owners.hasNext()) continue;
        folder = owners.next();
      }
      const id = folder.getName(), date = id.slice(0,8);
      stats.scanned++;
      const age = start-retentionTime_(id);
      if (!(age > day) || pins.has(id) || folder.isTrashed() || start-folder.getLastUpdated().getTime() < day) continue;
      const parents = folder.getParents();
      if (!parents.hasNext() || parents.next().getId() !== root.getId() || parents.hasNext() || folder.getFolders().hasNext()) continue;
      const files = folder.getFiles(), names = new Set();
      let bytes = 0, safe = true;
      while (files.hasNext()) {
        const f = files.next(), name = f.getName();
        if (!PUBLIC_SNAPSHOT_PUBLIC_FILES.includes(name) || names.has(name) || f.isTrashed() ||
            start-f.getLastUpdated().getTime() < day || f.getMimeType() === 'application/vnd.google-apps.shortcut') { safe=false; break; }
        names.add(name);
        bytes += f.getSize();
      }
      if (!safe) { stats.skipped++; continue; }
      if (names.size) {
        if (names.has('snapshot.json') && !valid(folder,id)) { stats.skipped++; continue; }
        if (age <= 30*day && names.has('snapshot.json')) {
          if (kept[date] === folder.getId()) continue;
          if (kept[date] && !checked.has(date)) {
            let other;
            try { other = DriveApp.getFolderById(kept[date]); } catch(e) { delete kept[date]; continue; }
            if (other.isTrashed() || !other.getName().startsWith(date) || !valid(other,other.getName())) delete kept[date];
            else checked.add(date);
          }
          if (!kept[date]) {
            if (PUBLIC_SNAPSHOT_PUBLIC_FILES.every(n=>names.has(n))) {
              kept[date] = folder.getId();
              checked.add(date);
            }
            continue;
          }
        }
        stats.expired++;
      } else stats.empty++;
      stats.bytes += bytes;
      if (!preview && id !== p.getProperty(PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY)) {
        folder.setTrashed(true);
        stats.moved++;
      }
    }
    stats.more = folders.hasNext();
    console.log(JSON.stringify(stats));
    if (preview) p.setProperty('RETENTION_PREVIEW',String(start));
    else {
      const token = stats.more ? folders.getContinuationToken() : '';
      if (prioritize) p.setProperty('RETENTION_MANIFEST_CURSOR', token);
      p.setProperty('RETENTION_STATE',JSON.stringify({round:(state.round||0)+1,cursor:prioritize ? state.cursor : token, kept, stats, start,
      total:(state.total||0)+stats.moved, bytes:(state.bytes||0)+stats.bytes}));
    }
  } finally { lock.releaseLock(); }
}
