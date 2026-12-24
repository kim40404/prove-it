import assert from 'node:assert/strict';
import { slugify } from './src/slugify.js';

assert.equal(slugify('Hello World'), 'hello-world');
assert.equal(slugify('  Hello,   World!  '), 'hello-world');
assert.equal(slugify('Ünïcödé café'), 'unicode-cafe');
assert.equal(slugify('a--b'), 'a-b');
console.log('all slugify tests passed');
