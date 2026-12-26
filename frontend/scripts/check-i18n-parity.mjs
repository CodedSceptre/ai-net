#!/usr/bin/env node
/**
 * CI i18n key parity verifier.
 *
 * Fails with exit code 1 if any translation key exists in English (`en`)
 * but is missing from Spanish (`es`) across:
 *   - Feature namespaces: common, agents, tasks, payments, wallet
 *   - Legacy flat locale bundles: locales/en.json -> locales/es.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const i18nDir = path.resolve(__dirname, '../src/i18n');

const NAMESPACES = ['common', 'agents', 'tasks', 'payments', 'wallet'];

function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flattenKeys(value, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

let hasErrors = false;

function compareFiles(label, enPath, esPath) {
  if (!fs.existsSync(esPath)) {
    console.error(`[i18n] Missing Spanish locale file for ${label}: ${esPath}`);
    hasErrors = true;
    return;
  }

  const enKeys = flattenKeys(readJson(enPath)).sort();
  const esKeySet = new Set(flattenKeys(readJson(esPath)));
  const missingInEs = enKeys.filter((k) => !esKeySet.has(k));

  if (missingInEs.length > 0) {
    console.error(
      `[i18n] ${label}: ${missingInEs.length} key(s) exist in en but are missing from es:\n` +
        missingInEs.map((k) => `  - ${k}`).join('\n')
    );
    hasErrors = true;
  } else {
    console.log(`[i18n] OK: ${label} (${enKeys.length} keys verified in en -> es)`);
  }
}

for (const ns of NAMESPACES) {
  compareFiles(
    `namespace:${ns}`,
    path.join(i18nDir, 'en', `${ns}.json`),
    path.join(i18nDir, 'es', `${ns}.json`)
  );
}

compareFiles(
  'locales/flat',
  path.join(i18nDir, 'locales', 'en.json'),
  path.join(i18nDir, 'locales', 'es.json')
);

if (hasErrors) {
  process.exit(1);
}
