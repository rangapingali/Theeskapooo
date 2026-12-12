// Publish only reviewed browser assets. Never publish the repository root.
const fs = require('node:fs');
const path = require('node:path');
const root = fs.realpathSync(path.resolve(__dirname, '..'));
const output = path.join(root, 'dist');
// Validate the exact destination before clearing generated output, including links.
if (path.dirname(output) !== root || path.basename(output) !== 'dist') throw Error('Unsafe build directory');
if (fs.existsSync(output) && (fs.lstatSync(output).isSymbolicLink() || fs.realpathSync(output) !== output)) throw Error('Build directory must not be a link');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(path.join(output, 'vendor'), { recursive: true });
const publicFiles = require('./public-files.cjs');
for (const file of publicFiles) fs.copyFileSync(path.join(root, file), path.join(output, file));
fs.copyFileSync(path.join(root, 'node_modules/pdf-lib/dist/pdf-lib.min.js'), path.join(output, 'vendor/pdf-lib.min.js'));
console.log('Built dist with browser assets only. A separately deployed API is required for live orders.');

fs.cpSync(path.join(root,'node_modules/pdfjs-dist/build'),path.join(output,'vendor/pdfjs'),{recursive:true});
for(const dir of ['cmaps','standard_fonts','wasm','iccs']) fs.cpSync(path.join(root,'node_modules/pdfjs-dist',dir),path.join(output,'vendor/pdfjs',dir),{recursive:true});

fs.copyFileSync(path.join(root,'node_modules/pdfjs-dist/LICENSE'),path.join(output,'vendor/pdfjs/LICENSE'));
