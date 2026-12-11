// Sets the app name, package id and dark background in botcontrol/app.json.
// Used by setup.ps1 (Windows). Run from inside the botcontrol folder.
const fs = require('fs');
const p = 'app.json';
const j = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, ''));
j.expo.name = process.env.APP_NAME || 'AI TRADE Control Center';
j.expo.userInterfaceStyle = 'automatic';
j.expo.backgroundColor = '#0a0b0d';
j.expo.android = { ...(j.expo.android || {}), package: process.env.PACKAGE_ID || 'com.yourname.botcontrol' };
fs.writeFileSync(p, JSON.stringify(j, null, 2));
console.log('app.json: name=' + j.expo.name + ', package=' + j.expo.android.package);
