#!/usr/bin/env node
import { main } from '../src/cli.js';

main().then((code) => { process.exitCode = code; }, (e) => { console.error(e); process.exitCode = 1; });
