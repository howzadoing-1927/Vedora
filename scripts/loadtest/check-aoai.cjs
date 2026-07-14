#!/usr/bin/env node
/**
 * Preflight Azure OpenAI connectivity for local Upload-my-own / k6 grading.
 *
 * Usage (repo root):
 *   npm run loadtest:check-aoai
 *
 * Reads root .env (or process env) for AZURE_OPENAI_* vars.
 * Exit 0 = DNS + chat ping OK. Non-zero = actionable error.
 */
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const { URL } = require('url');

const ROOT = path.resolve(__dirname, '../..');

function loadRootEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function resolveEndpoint() {
  const endpoint = (process.env.AZURE_OPENAI_ENDPOINT || '').trim().replace(/\/$/, '');
  if (endpoint) return endpoint;
  const instance = (process.env.AZURE_OPENAI_INSTANCE || '').trim();
  if (!instance) return '';
  if (instance.startsWith('http://') || instance.startsWith('https://')) {
    return instance.replace(/\/$/, '');
  }
  if (instance.endsWith('.openai.azure.com') || instance.endsWith('.cognitiveservices.azure.com')) {
    return `https://${instance}`;
  }
  return `https://${instance}.openai.azure.com`;
}

async function main() {
  loadRootEnv();
  const endpoint = resolveEndpoint();
  const apiKey = (process.env.AZURE_OPENAI_API_KEY || '').trim();
  const deployment =
    (process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || process.env.AZURE_OPENAI_DEPLOYMENT || '').trim();
  const apiVersion = (process.env.AZURE_OPENAI_API_VERSION || '2024-08-01-preview').trim();

  if (!endpoint) {
    console.error('FAIL: set AZURE_OPENAI_ENDPOINT or AZURE_OPENAI_INSTANCE');
    process.exit(1);
  }
  if (!apiKey) {
    console.error('FAIL: set AZURE_OPENAI_API_KEY');
    process.exit(1);
  }
  if (!deployment) {
    console.error('FAIL: set AZURE_OPENAI_DEPLOYMENT / AZURE_OPENAI_CHAT_DEPLOYMENT');
    process.exit(1);
  }

  let hostname;
  try {
    hostname = new URL(endpoint).hostname;
  } catch {
    console.error(`FAIL: invalid AZURE_OPENAI_ENDPOINT ${endpoint}`);
    process.exit(1);
  }

  console.log(`Checking DNS for ${hostname} …`);
  try {
    const addrs = await dns.lookup(hostname, { all: true });
    console.log(
      `OK DNS → ${addrs.map((a) => a.address).join(', ')}`,
    );
  } catch (err) {
    console.error(`FAIL DNS: ${hostname} does not resolve (${err.code || err.message}).`);
    console.error(
      'Copy the live Endpoint from Azure Portal → OpenAI / AI Foundry resource → Keys and Endpoint',
    );
    console.error('into AZURE_OPENAI_ENDPOINT, sync .env, restart Nest + Corrector.');
    console.error(
      'If this host is private-endpoint only, use a public AOAI resource for local Upload-my-own / k6.',
    );
    process.exit(2);
  }

  const url =
    `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}` +
    `/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
  console.log(`Pinging chat deployment ${deployment} …`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'ping' }],
      max_completion_tokens: 5,
    }),
  });
  const body = await res.text();
  if (!res.ok) {
    console.error(`FAIL chat HTTP ${res.status}: ${body.slice(0, 400)}`);
    process.exit(3);
  }
  console.log('OK chat completions');
  console.log('Azure OpenAI preflight passed.');
}

main().catch((err) => {
  console.error('FAIL:', err.message || err);
  process.exit(1);
});
