import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');

test('public legal routes /security and /cookies are allowed in proxy.ts PUBLIC_ROUTES', () => {
  const proxySrc = fs.readFileSync(path.join(ROOT, 'src/proxy.ts'), 'utf8');
  assert.match(proxySrc, /'\/security'/);
  assert.match(proxySrc, /'\/cookies'/);
});

test('desktop navigation includes Ops & Approvals surface and shell mounts OperationsPanel', () => {
  const navSrc = fs.readFileSync(path.join(ROOT, 'src/components/desktop/navigation.ts'), 'utf8');
  const shellSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/local-coop-shell.tsx'),
    'utf8'
  );
  assert.match(navSrc, /id:\s*'ops'/);
  assert.match(shellSrc, /OperationsPanel/);
  assert.match(shellSrc, /view === 'ops'/);
});

test('investor search includes geography and does not hard-slice to 16', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/tools/investors.tsx'),
    'utf8'
  );
  assert.match(src, /investor\.geography/);
  assert.doesNotMatch(src, /investors\.slice\(0,\s*16\)/);
});

test('prospects panel wires updateLead and deleteLead CRUD actions', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/customers.tsx'),
    'utf8'
  );
  assert.match(src, /updateLead/);
  assert.match(src, /deleteLead/);
});

test('settings panel does not deadlock assistant/sources save on hidden email tab', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/settings.tsx'),
    'utf8'
  );
  assert.doesNotMatch(src, /const settingsReady = modelReady && emailReady;/);
});

test('Rust runtime commands exposed in commands.ts are registered in src-tauri/src/lib.rs', () => {
  const commandsSrc = fs.readFileSync(
    path.join(ROOT, 'src/lib/desktop/runtime/commands.ts'),
    'utf8'
  );
  const libRs = fs.readFileSync(path.join(ROOT, 'src-tauri/src/lib.rs'), 'utf8');
  const invoked = [...commandsSrc.matchAll(/invokeDesktop(?:<[^>]+>)?\('([a-z0-9_]+)'/g)].map(
    (m) => m[1]
  );
  assert.ok(invoked.length >= 25, `Expected >=25 desktop IPC commands, found ${invoked.length}`);
  for (const cmd of invoked) {
    assert.ok(
      libRs.includes(cmd),
      `IPC command '${cmd}' invoked in commands.ts is missing from src-tauri/src/lib.rs`
    );
  }
});

test('interactive OS chrome (CommandPalette ⌘K, CopilotDrawer ⌘J, and live SVG visualizations) are wired', () => {
  const shellSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/local-coop-shell.tsx'),
    'utf8'
  );
  const filesSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/files.tsx'),
    'utf8'
  );
  const calcSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/tools/calculators.tsx'),
    'utf8'
  );
  const ownSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/tools/ownership.tsx'),
    'utf8'
  );
  const custSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/customers.tsx'),
    'utf8'
  );
  const opsSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/operations.tsx'),
    'utf8'
  );

  assert.match(shellSrc, /CommandPalette/);
  assert.match(shellSrc, /CopilotDrawer/);
  assert.match(filesSrc, /KnowledgeCanvas/);
  assert.match(calcSrc, /Sparkline/);
  assert.match(ownSrc, /DonutChart/);
  assert.match(custSrc, /FunnelBar/);
  assert.match(opsSrc, /Sparkline/);
  assert.match(opsSrc, /DonutChart/);
});

test('Action Connectors (Slack/n8n/MCP HTTP webhook) and Local Vault Sync are wired', () => {
  const opsSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/operations.tsx'),
    'utf8'
  );
  const filesSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/desktop/panels/files.tsx'),
    'utf8'
  );
  assert.match(opsSrc, /saveActionConnector/);
  assert.match(opsSrc, /testActionConnector/);
  assert.match(filesSrc, /syncLocalVault/);
  assert.match(filesSrc, /Sync Vault/);
});
