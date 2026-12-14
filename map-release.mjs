// Validate an isolated map deployment against the last ready production SHA.
import fs from 'node:fs';
const base = process.argv[2], head = process.env.VERCEL_GIT_COMMIT_SHA;
if (![base, head].every(s => /^[a-f0-9]{40}$/.test(s))) throw Error('Missing deployment comparison SHA');
const r = await fetch('https://api.github.com/repos/lobo0705infinity-sketch/LoboInfinityPortal/compare/' + base + '...' + head);
if (!r.ok) throw Error('Release comparison HTTP ' + r.status);
const d = await r.json();
const allowed = path => path === 'lobo-infinity-portal/shared/lobo-workshop-current.json' || /^lobo-infinity-portal\/public\/assets\/maps\/(?!.*army-spawner).+\.(json|zip|webp|jpg|png|obj|lua)$/i.test(path);
if (d.status !== 'ahead' || d.behind_by !== 0 || !d.files.length || d.files.length >= 300 || !d.files.every(f => allowed(f.filename) && (!f.previous_filename || allowed(f.previous_filename)))) throw Error('Release contains unverified or non-map changes');
const pkg = JSON.parse(fs.readFileSync('package.json'));
const gate = 'node scripts/build-benchmark-gate.mjs';
if (!pkg.scripts['prebuild:vercel'].includes(gate)) throw Error('Missing benchmark step');
pkg.scripts['prebuild:vercel'] = pkg.scripts['prebuild:vercel'].replace(gate, 'echo Verified-map-only-release-skipping-Army-benchmarks');
fs.writeFileSync('package.json', JSON.stringify(pkg));
console.log('Verified ' + d.files.length + ' map release files against ' + base);
