#!/usr/bin/env node
// Validates every schema at an OBI position (each `schemas` entry and each operation
// `input` and `output`) against the JSON Schema 2020-12 meta-schemas, as OBI-10 requires.
// The OBI meta-schema accepts any object or Boolean at those positions, so a schema
// that 2020-12 forbids, such as a `required` array naming a property twice
// (JSON Schema Validation §6.5.3), would otherwise pass unnoticed.
//
// Format assertion is off: the 2020-12 meta-schemas treat `format` as an annotation.
//
// Usage: node check-embedded-schemas.mjs <file>...
//
// Exits 0 on success, 1 on any invalid schema, 2 on usage error.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(resolve(root, '.github/package.json'));
const Ajv2020 = require('ajv/dist/2020.js');
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: check-embedded-schemas.mjs <file>...');
  process.exit(2);
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
let checked = 0;
let invalid = 0;
for (const file of files) {
  const document = JSON.parse(readFileSync(file, 'utf8'));
  const positions = [];
  for (const [key, schema] of Object.entries(isObject(document.schemas) ? document.schemas : {})) {
    positions.push([`/schemas/${key}`, schema]);
  }
  for (const [key, operation] of Object.entries(isObject(document.operations) ? document.operations : {})) {
    for (const slot of ['input', 'output']) {
      if (isObject(operation) && Object.hasOwn(operation, slot)) {
        positions.push([`/operations/${key}/${slot}`, operation[slot]]);
      }
    }
  }
  for (const [pointer, schema] of positions) {
    checked++;
    if (!ajv.validateSchema(schema)) {
      invalid++;
      for (const error of ajv.errors) {
        console.error(`${file}#${pointer}${error.instancePath}: ${error.message}`);
      }
    }
  }
}
if (invalid) process.exit(1);
console.log(`${checked} embedded schemas valid against the JSON Schema 2020-12 meta-schemas`);
