// Собирает папку www для APK из файлов сайта (корень репозитория). Service worker в APK не нужен.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'i18n.js', 'ui-base.js', 'app.js', 'icon.svg', 'manifest.webmanifest', 'version.json']) fs.copyFileSync(path.join(root, f), path.join(out, f));
console.log('www ready');
