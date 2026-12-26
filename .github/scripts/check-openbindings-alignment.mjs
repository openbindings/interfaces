#!/usr/bin/env node
// Contract-boundary regressions for the OpenBindings sources model. This checks
// artifacts and schema behavior; it is not an invoker or puller implementation.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const require = createRequire(resolve(root, '.github/package.json'));
const Ajv2020 = require('ajv/dist/2020.js');
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
const validateOpenBindings = ajv.compile(read('.github/scripts/openbindings.schema.json'));
const contracts = new Map();
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
  for (const file of readdirSync(resolve(root, entry.name))) {
    if (!/^\d.*\.json$/.test(file)) continue;
    const doc = read(`${entry.name}/${file}`);
    assert(validateOpenBindings(doc), `${entry.name}/${file}: ${JSON.stringify(validateOpenBindings.errors)}`);
    for (const operation of Object.values(doc.operations)) {
      assert(!Object.hasOwn(operation, 'idempotent'), 'idempotent belongs to a binding');
    }
    contracts.set(entry.name, doc);
  }
}

// Rehouse this corpus's embedded schemas for Ajv; never transform carried
// example/const/enum values, which may themselves contain a $ref member.
function rehouse(schema) {
  if (typeof schema === 'boolean') return schema;
  const out = { ...schema };
  if (typeof out.$ref === 'string' && out.$ref.startsWith('#/schemas/')) {
    out.$ref = '#/$defs/' + out.$ref.slice('#/schemas/'.length);
  }
  for (const key of ['$defs', 'properties', 'patternProperties', 'dependentSchemas']) {
    if (out[key]) out[key] = Object.fromEntries(Object.entries(out[key]).map(([k,v]) => [k,rehouse(v)]));
  }
  for (const key of ['allOf', 'anyOf', 'oneOf', 'prefixItems']) {
    if (out[key]) out[key] = out[key].map(rehouse);
  }
  for (const key of ['items', 'additionalProperties', 'contains', 'not', 'if', 'then', 'else', 'unevaluatedItems', 'unevaluatedProperties']) {
    if (Object.hasOwn(out, key)) out[key] = rehouse(out[key]);
  }
  return out;
}
function compile(document, schema) {
  const definitions = Object.fromEntries(Object.entries(document.schemas ?? {}).map(([k,v]) => [k,rehouse(v)]));
  return ajv.compile({ $schema: 'https://json-schema.org/draft/2020-12/schema', $defs: definitions, allOf: [rehouse(schema)] });
}
function accepts(validate, value, expected = true) {
  assert.equal(validate(value), expected, `${JSON.stringify(value)}: ${JSON.stringify(validate.errors)}`);
}
let compiled = 0;
for (const doc of contracts.values()) {
  for (const operation of Object.values(doc.operations)) {
    for (const side of ['input', 'output']) {
      if (Object.hasOwn(operation, side)) { compile(doc, operation[side]); compiled++; }
    }
  }
}

const invoker = contracts.get('binding-invoker');
const invocation = compile(invoker, invoker.schemas.BindingInvocationInput);
const puller = contracts.get('source-puller');
// The opening payload names one binding of a carried document. A key that names
// no binding is a run-time outcome (ERR_BINDING_NOT_FOUND), not a shape error.
// Data presence lives in the document, on the binding and on its source, so
// each variant is an OpenBindings document.
const invocationDocument = {
  openbindings: '0.2.0',
  operations: { op: {} },
  sources: { s: { kind: 'example.invocation@1' } },
  bindings: { b: { operation: 'op', source: 's' } },
};
const absent = Symbol('absent');
for (const data of [absent, null, false, 0, '', [], { target: 'native' }]) {
  for (const carrier of ['binding', 'source']) {
    const document = structuredClone(invocationDocument);
    const entry = carrier === 'binding' ? document.bindings.b : document.sources.s;
    if (data !== absent) entry.data = data;
    assert(validateOpenBindings(document), JSON.stringify(validateOpenBindings.errors));
    accepts(invocation, { interface: document, binding: 'b' });
  }
}
accepts(invocation, { interface: invocationDocument, binding: 'missing' });
accepts(invocation, { interface: invocationDocument, binding: 'b', context: {} });
accepts(invocation, { interface: invocationDocument, binding: 'b', context: { custom: [null, false] } });
for (const request of [
  { interface: invocationDocument },
  { binding: 'b' },
  { interface: null, binding: 'b' },
  { interface: invocationDocument, binding: '' },
  { interface: invocationDocument, binding: {} },
  { interface: invocationDocument, binding: null },
  { interface: invocationDocument, binding: 'b', operation: 'op' },
  { interface: invocationDocument, binding: 'b', selection: ['b'] },
  { interface: invocationDocument, binding: 'b', source: 's' },
  { source: { kind: 'k' }, binding: {} },
]) accepts(invocation, request, false);
for (const context of [null, false, '', []]) {
  accepts(invocation, { interface: invocationDocument, binding: 'b', context }, false);
}
const preflightInput = compile(invoker, invoker.operations['openbindings.binding-invoker.preflightBinding'].input);
accepts(preflightInput, { interface: invocationDocument, binding: 'b' });
accepts(preflightInput, { source: { kind: 'k' }, binding: {} }, false);

// Addressing describes one of three shapes. This says nothing about how a
// provider handles a request outside those shapes.
const operationInvoker = contracts.get('operation-invoker');
const operationRequest = compile(operationInvoker, operationInvoker.schemas.OperationInvocationInput);
for (const addressedByOperation of [false, true]) {
  for (const addressedByBinding of [false, true]) {
    for (const hasSelection of [false, true]) {
      const request = { interface: { openbindings: '0.2.0', operations: {} } };
      if (addressedByOperation) request.operation = 'echo';
      if (addressedByBinding) request.binding = 'echoBinding';
      if (hasSelection) request.selection = ['echoBinding'];
      accepts(operationRequest, request,
        (addressedByOperation && !addressedByBinding) ||
        (addressedByBinding && !addressedByOperation && !hasSelection));
    }
  }
}

// A choice still needed lists the candidates; the selection corpus pins
// which they are, as a set: the operation's bindings whose sources' kinds the
// notional invoker supports.
{
  const selectionRequired = compile(operationInvoker, operationInvoker.schemas.BindingSelectionRequiredDetails);
  accepts(selectionRequired, { candidates: ['a', 'b'] });
  for (const value of [{}, { candidates: [] }, { candidates: ['a'] }, { candidates: ['a', ''] }, { candidates: 'a' }]) {
    accepts(selectionRequired, value, false);
  }
  let ambiguousCases = 0;
  for (const file of readdirSync(resolve(root, 'conformance/selection'))) {
    if (!file.endsWith('.json') || file === 'fixture.schema.json') continue;
    for (const test of read(`conformance/selection/${file}`).tests) {
      if (test.expected.kind !== 'ambiguous') continue;
      const operations = test.document.operations;
      const key = Object.hasOwn(operations, test.operation)
        ? test.operation
        : Object.keys(operations).find((name) => (operations[name].aliases ?? []).includes(test.operation));
      const invocable = Object.entries(test.document.bindings ?? {})
        .filter(([, binding]) => binding.operation === key && test.supported.includes(test.document.sources[binding.source].kind))
        .map(([name]) => name);
      assert.deepEqual([...test.expected.candidates].sort(), invocable.sort(), `${file}: ${test.description}: candidates are the invocable bindings`);
      accepts(selectionRequired, { candidates: test.expected.candidates });
      ambiguousCases++;
    }
  }
  assert(ambiguousCases > 0, 'no ambiguous selection cases checked');
}

// The exchange corpus sends and expects the contracts' own frames. Only the
// file about values that cannot be read may hold a text that is not a frame.
{
  let frames = 0;
  for (const file of readdirSync(resolve(root, 'conformance/exchange'))) {
    if (!file.endsWith('.json') || file === 'fixture.schema.json') continue;
    const { cluster, document, tests } = read(`conformance/exchange/${file}`);
    assert.equal(`${cluster}.json`, file, `${file}: the cluster names the file`);
    for (const [prefix, contract] of [['BindingInvoker', contracts.get('binding-invoker')], ['OperationInvoker', operationInvoker]]) {
      const input = compile(contract, contract.schemas[`${prefix}InputFrame`]);
      const output = compile(contract, contract.schemas[`${prefix}OutputFrame`]);
      for (const test of tests) {
        if (test.interface && contract !== operationInvoker) continue;
        const written = (text) => {
          try { return [JSON.parse(text)]; } catch { assert.equal(cluster, 'unreadable-value', `${file}: ${test.description}: not JSON`); return []; }
        };
        const sent = test.steps.flatMap((step) => step.open
          ? [{ kind: 'open', input: { interface: document, ...step.open } }]
          : step.sendText ? written(step.sendText) : step.send ?? []);
        const answered = test.steps.flatMap((step) => step.answerText ? written(step.answerText) : step.answer ?? []);
        const outcome = structuredClone(test.expected.terminal);
        if (outcome?.error) delete outcome.error.withoutData;
        if (outcome && (outcome.kind !== 'error' || outcome.error)) answered.push(outcome);
        const invalid = [...sent.filter((frame) => !input(frame)), ...answered.filter((frame) => !output(frame))];
        assert(invalid.length === 0, `${file}: ${test.description}: ${JSON.stringify(invalid)}`);
        frames += sent.length + answered.length;
      }
    }
  }
  assert(frames > 0, 'no exchange frames checked');
}

// Examples are operation values, not required implementation traces. Check
// the same public schemas a reader uses, including the OBI values they carry.
let exampleValues = 0;
for (const doc of contracts.values()) {
  for (const operation of Object.values(doc.operations)) {
    for (const example of Object.values(operation.examples ?? {})) {
      for (const side of ['input', 'output']) {
        if (!Object.hasOwn(example, side) || !Object.hasOwn(operation, side)) continue;
        accepts(compile(doc, operation[side]), example[side]);
        exampleValues++;
        const value = example[side];
        for (const candidate of [value, value?.interface, value?.input?.interface]) {
          if (candidate && Object.hasOwn(candidate, 'openbindings')) {
            assert(validateOpenBindings(candidate), JSON.stringify(validateOpenBindings.errors));
          }
        }
      }
    }
  }
}
assert(exampleValues > 0, 'no public operation examples checked');

// These are schema shape controls, not a portable runtime trace format.
// Ordering of internal transitions, close/cancel races and malformed-input
// recovery belong to implementation tests, not these value-shape controls.
for (const [role, prefix, request] of [
  ['binding-invoker', 'BindingInvoker', { interface: { openbindings: '0.2.0', operations: {} }, binding: 'echoBinding' }],
  ['operation-invoker', 'OperationInvoker', { interface: { openbindings: '0.2.0' }, operation: 'echo' }],
]) {
  const document = contracts.get(role);
  const challenge = compile(document, document.schemas.ContextChallenge);
  const failure = compile(document, document.schemas.InvocationError);
  const inputFrame = compile(document, document.schemas[`${prefix}InputFrame`]);
  const outputFrame = compile(document, document.schemas[`${prefix}OutputFrame`]);
  const preflight = compile(document, document.operations[`openbindings.${role}.preflight${prefix === 'BindingInvoker' ? 'Binding' : 'Operation'}`].output);
  assert(!Object.hasOwn(document.schemas, 'ContextRequirement'), `${role}: requirement families left with the context document`);
  // The challenge is the context document's: a message and a schema, nothing else.
  const details = { message: 'A token is needed.', schema: { type: 'object', properties: { accessToken: { type: 'string', writeOnly: true } }, required: ['accessToken'] } };
  accepts(challenge, details);
  accepts(challenge, { message: 'm', schema: {} });
  accepts(challenge, { message: 'm', schema: { oneOf: [{ title: 'A', type: 'object' }, { title: 'B', type: 'object' }] } });
  // A binding preflight answers with the challenge or null; an operation
  // preflight also names the binding it selected, beside that answer.
  const selecting = role === 'operation-invoker';
  const preflightOf = (answer) => (selecting ? { binding: 'b', challenge: answer } : answer);
  accepts(preflight, preflightOf(null));
  accepts(preflight, preflightOf(details));
  for (const value of [
    null, {}, { message: 'm' }, { schema: {} }, { message: '', schema: {} }, { message: null, schema: {} },
    { message: 'm', schema: true }, { message: 'm', schema: null }, { message: 'm', schema: [] }, { message: 'm', schema: 'string' },
    { ...details, target: 'example:text-service' },
    { ...details, alternatives: [] },
    { target: '', alternatives: [{ requirements: [{ type: 'auth.bearer' }] }] },
  ]) {
    accepts(challenge, value, false);
    if (value !== null) accepts(preflight, preflightOf(value), false);
  }
  if (selecting) {
    for (const value of [null, details, { challenge: null }, { binding: 'b' }, { binding: '', challenge: null }, { binding: null, challenge: null }]) {
      accepts(preflight, value, false);
    }
    accepts(preflight, { binding: 'b', challenge: null, 'x-note': 'an implementation extension' });
  } else {
    accepts(preflight, { binding: 'b', challenge: null }, false);
  }
  accepts(failure, { code: 'example.application-failure' });
  for (const data of [null, false, 0, '', [], { application: 'value' }]) {
    accepts(failure, { code: 'example.application-failure', data });
  }
  for (const value of [{}, { code: '' }, { code: null }, { code: 'ERR_EXECUTION_FAILED', message: 'extra' }]) {
    accepts(failure, value, false);
  }
  for (const frame of [{ kind: 'open', input: request }, { kind: 'input', value: null }, { kind: 'close' }]) {
    accepts(inputFrame, frame);
    accepts(inputFrame, { ...frame, extra: true }, false);
  }
  for (const frame of [null, [], {}, { kind: 'unknown' }, { kind: 'open' }, { kind: 'open', input: null }, { kind: 'input' }, { kind: 'close', value: null }]) {
    accepts(inputFrame, frame, false);
  }
  for (const frame of [
    { kind: 'output', value: null }, { kind: 'input_closed' }, { kind: 'complete' },
    { kind: 'error', error: { code: 'example.application-failure', data: null } },
  ]) {
    accepts(outputFrame, frame);
    accepts(outputFrame, { ...frame, extra: true }, false);
    // Only the operation invoker selects, so only its frames name a binding.
    accepts(outputFrame, { ...frame, binding: 'b' }, selecting);
    accepts(outputFrame, { ...frame, binding: '' }, false);
  }
  // Inner invocation messages are ordinary values. Their interpretation belongs to the recipient.
  accepts(inputFrame, { kind: 'input', value: { kind: 'input', value: { name: 'Alice' } } });
  accepts(outputFrame, { kind: 'output', value: { kind: 'error', error: { code: 'example.failed' } } });
  accepts(outputFrame, { kind: 'output', value: 7, unvalidated: 'ERR_SCHEMA_UNRESOLVED' }, false);
  accepts(inputFrame, { kind: 'decision', choice: 'proceed' }, false);
  for (const frame of [null, [], {}, { kind: 'unknown' }, { kind: 'output' }, { kind: 'complete', value: null }, { kind: 'error' }, { kind: 'error', error: { code: '' } }]) {
    accepts(outputFrame, frame, false);
  }
}

// The challenge and the context object are written once, in the context
// document's corpus; each adopting contract carries identical copies, the
// context object under the one name Context. A contract adopts the context
// document when it carries either shape or names CONTEXT_REQUIRED.
{
  const canonicalOf = (file) => {
    const { $schema: _dialect, $id: _id, title: _title, ...canonical } = read(file);
    return canonical;
  };
  const canonical = canonicalOf('conformance/context/challenge.schema.json');
  const canonicalContext = canonicalOf('conformance/context/context.schema.json');
  const adopters = [...contracts].filter(([, document]) =>
    Object.hasOwn(document.schemas ?? {}, 'ContextChallenge')
    || Object.hasOwn(document.schemas ?? {}, 'Context')
    || JSON.stringify([document.operations, document.schemas ?? {}]).includes('CONTEXT_REQUIRED'));
  for (const role of ['binding-invoker', 'operation-invoker', 'source-puller', 'kind-descriptor']) {
    assert(adopters.some(([name]) => name === role), `${role}: adopts the context document`);
  }
  for (const [role, document] of adopters) {
    assert.deepEqual(document.schemas?.ContextChallenge, canonical, `${role}: ContextChallenge equals conformance/context/challenge.schema.json`);
    assert.deepEqual(document.schemas?.Context, canonicalContext, `${role}: Context equals conformance/context/context.schema.json`);
    for (const name of Object.keys(document.schemas ?? {})) {
      assert(name === 'Context' || !/Context$/.test(name), `${role}: the context object is named Context, not ${name}`);
    }
  }
  const challenge = compile(invoker, invoker.schemas.ContextChallenge);
  let challengeCases = 0;
  for (const test of read('conformance/context/cases.json').tests) {
    accepts(challenge, test.challenge, test.schemaValid);
    challengeCases++;
  }
  assert(challengeCases > 0, 'no context challenge cases checked');
}

// Kind support lives with the kind descriptor: the invoker carries no query of
// its own, and a kind is supported per operation, named by key.
for (const name of ['listSupportedKinds', 'checkKindSupport']) {
  assert(!Object.hasOwn(invoker.operations, `openbindings.binding-invoker.${name}`), `${name} moved to kind-descriptor`);
}
const descriptor = contracts.get('kind-descriptor');
const descriptorOperation = (name) => descriptor.operations[`openbindings.kind-descriptor.${name}`];
function checkSupports(supports, label) {
  const seen = new Set();
  for (const key of supports) {
    assert(/^[^\s.]+(\.[^\s.]+)+$/.test(key), `${label}: ${key} is an operation key`);
    assert(!seen.has(key), `${label}: ${key} appears once in supports`);
    seen.add(key);
  }
}
function checkDescription(input, output, label) {
  assert.equal(output.kind, input.kind, `${label}: the description names the kind asked about`);
  checkSupports(output.supports, label);
  assert.equal(Object.hasOwn(output, 'pull'), output.supports.includes('openbindings.source-puller.pullSource'), `${label}: pull is disclosed exactly when the kind is supported for pullSource`);
  assert.equal(Object.hasOwn(output, 'invoke'), output.supports.includes('openbindings.binding-invoker.invokeBinding'), `${label}: invoke is disclosed exactly when invokeBinding is supported`);
  for (const side of ['sourceData', 'bindingData']) {
    if (Object.hasOwn(output, side)) ajv.compile(output[side]);
  }
}
// A check answers with the entry the kind stands behind, or with a rejection
// or a challenge asking for context, each the check's own output.
const answersWithoutEntry = (output) => Object.hasOwn(output, 'challenge') || Object.hasOwn(output, 'rejection');
function checkCheckedEntry(input, output, label) {
  if (answersWithoutEntry(output)) return;
  assert.equal(output.kind, input.kind, `${label}: the checked entry names the kind asked about`);
  const carrier = { openbindings: '0.2.0', operations: {}, sources: { checked: output } };
  assert(validateOpenBindings(carrier), `${label}: the checked entry is an OpenBindings sources entry: ${JSON.stringify(validateOpenBindings.errors)}`);
}
{
  const list = descriptorOperation('listKinds'), describe = descriptorOperation('describeKind'), check = descriptorOperation('checkSource');
  assert(list && describe && check);
  assert(!Object.hasOwn(list, 'input'), 'listKinds takes no input');
  for (const example of Object.values(list.examples)) for (const summary of example.output) checkSupports(summary.supports, `listKinds.${summary.kind}`);
  for (const [name, example] of Object.entries(describe.examples)) checkDescription(example.input, example.output, `describeKind.${name}`);
  for (const [name, example] of Object.entries(check.examples)) checkCheckedEntry(example.input, example.output, `checkSource.${name}`);
  const validators = Object.fromEntries(['listKinds', 'describeKind', 'checkSource'].map(name => {
    const operation = descriptorOperation(name);
    return [name, { input: Object.hasOwn(operation, 'input') ? compile(descriptor, operation.input) : null, output: compile(descriptor, operation.output) }];
  }));
  let descriptorCases = 0;
  for (const test of read('conformance/kind-descriptor/cases.json').tests) {
    const { input: inputValidator, output: outputValidator } = validators[test.operation];
    const inputValid = inputValidator ? inputValidator(test.input) : !Object.hasOwn(test, 'input');
    const outputValid = outputValidator(test.output);
    assert.equal(inputValid && outputValid, test.schemaValid, `${test.description}: ${JSON.stringify(inputValidator?.errors ?? outputValidator.errors)}`);
    if (test.schemaValid) {
      if (test.operation === 'listKinds') for (const summary of test.output) checkSupports(summary.supports, test.description);
      if (test.operation === 'describeKind') checkDescription(test.input, test.output, test.description);
      if (test.operation === 'checkSource') checkCheckedEntry(test.input, test.output, test.description);
    }
    descriptorCases++;
  }
  assert(descriptorCases > 0, 'no kind descriptor cases checked');
  const describeInput = validators.describeKind.input, checkInput = validators.checkSource.input;
  accepts(describeInput, { kind: 'k' });
  for (const value of [{}, { kind: '' }, { kinds: ['k'] }, { kind: 'k', data: {} }]) accepts(describeInput, value, false);
  accepts(checkInput, { kind: 'k' });
  accepts(checkInput, { kind: 'k', data: null });
  accepts(checkInput, { kind: 'k', data: { origin: 'https://example.com' }, context: {} });
  for (const value of [{}, { kind: '' }, { data: {} }, { kind: 'k', context: null }, { kind: 'k', source: {} }]) accepts(checkInput, value, false);
  const checkOutput = validators.checkSource.output;
  const askFor = { message: 'A token is needed.', schema: { type: 'object', properties: { accessToken: { type: 'string', writeOnly: true } }, required: ['accessToken'] } };
  accepts(checkOutput, { kind: 'k' });
  accepts(checkOutput, { challenge: askFor });
  const rejected = { code: 'example.rejected', message: 'The kind will not stand behind this entry.' };
  accepts(checkOutput, { rejection: rejected });
  accepts(checkOutput, { rejection: { ...rejected, details: { at: '/info' } } });
  for (const value of [
    { kind: 'k', challenge: askFor }, { challenge: { message: 'm' } }, { challenge: null }, {},
    { kind: 'k', rejection: rejected }, { rejection: rejected, challenge: askFor },
    { rejection: { code: 'c' } }, { rejection: { message: 'm' } }, { rejection: { code: '', message: 'm' } }, { rejection: null },
  ]) accepts(checkOutput, value, false);
}

const reportSchema = compile(puller, puller.schemas.PullReport);
const additionsSchema = compile(puller, puller.schemas.PullAdditions);
// The guide's complete-pull condition: an exhaustive report with no
// implementation gap and no entry the puller could not judge. Exclusions,
// invalid parts, conflicts and lossy additions still meet it.
const completePull = (report) => report.exhaustive === true
  && (report.omitted ?? []).every(entry => entry.status !== 'implementation-unsupported')
  && (report.existing ?? []).every(entry => entry.status !== 'unassessed');
// Insert additions as the interface describes them: each added key is new to
// its map, added operation keys are new to the identifier namespace, and added
// bindings name the pulled source.
const has = (map, key) => Object.hasOwn(map ?? {}, key);
const MAPS = ['operations', 'schemas', 'bindings'];
function insertAdditions(document, source, additions, label) {
  const identifiers = new Set();
  for (const [key, operation] of Object.entries(document.operations ?? {})) {
    identifiers.add(key);
    for (const alias of operation.aliases ?? []) identifiers.add(alias);
  }
  const merged = structuredClone(document);
  for (const map of MAPS) {
    for (const [key, value] of Object.entries(additions[map] ?? {})) {
      assert(!has(document[map], key), `${label}: added ${map} key ${key} is not new`);
      if (map === 'operations') assert(!identifiers.has(key), `${label}: added operation key ${key} is an existing identifier`);
      if (map === 'bindings') assert.equal(value.source, source, `${label}: added binding ${key} names the pulled source`);
      merged[map] = { ...(merged[map] ?? {}), [key]: value };
    }
  }
  assert(validateOpenBindings(merged), `${label}: ${JSON.stringify(validateOpenBindings.errors)}`);
  return merged;
}
// The schemas keys named by "#/schemas/" references anywhere in a JSON value.
function schemaReferences(value, found = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) schemaReferences(item, found);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string' && child.startsWith('#/schemas/')) {
        found.add(child.slice('#/schemas/'.length).split('/')[0].replaceAll('~1', '/').replaceAll('~0', '~'));
      } else {
        schemaReferences(child, found);
      }
    }
  }
  return found;
}
// uses labels are <map>/<key> and name additions; a kept entry is
// self-sufficient: every schema reference reached from its operation or from
// the schemas uses names resolves in the input document or the additions.
function parseUses(uses, label) {
  const used = { operations: new Set(), schemas: new Set(), bindings: new Set() };
  for (const entry of uses ?? []) {
    const slash = entry.indexOf('/');
    assert(slash > 0 && slash < entry.length - 1, `${label}: uses label ${entry} is <map>/<key>`);
    const map = entry.slice(0, slash), key = entry.slice(slash + 1);
    assert(Object.hasOwn(used, map), `${label}: uses label ${entry} names an additions map`);
    assert(!used[map].has(key), `${label}: ${entry} appears once in uses`);
    used[map].add(key);
  }
  return used;
}
function checkUses(document, additions, operation, uses, label) {
  const used = parseUses(uses, label);
  for (const map of MAPS) {
    for (const key of used[map]) assert(has(additions[map], key), `${label}: ${map}/${key} names an addition`);
  }
  const pending = [operation?.input, operation?.output, ...[...used.schemas].map(key => additions.schemas[key])];
  const reached = new Set();
  while (pending.length > 0) {
    for (const key of schemaReferences(pending.pop())) {
      if (reached.has(key)) continue;
      reached.add(key);
      assert(has(document.schemas, key) || has(additions.schemas, key), `${label}: #/schemas/${key} is in the input document or the additions`);
      if (has(additions.schemas, key)) pending.push(additions.schemas[key]);
    }
  }
}
// A location in the input document is a JSON Pointer without its first slash.
// item and uses are no locations: they carry a key as it is.
function location(text, label) {
  assert(!/~(?![01])/.test(text), `${label}: ${text} escapes only a tilde or a slash`);
  return text.split('/').map(token => token.replaceAll('~1', '/').replaceAll('~0', '~'));
}
const operationLocation = (key) => `operations/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
// Report keys point where the interface says they do.
function checkAttribution(document, source, additions, report, label) {
  const attributed = new Set();
  for (const entry of report.added) {
    assert(has(additions.bindings, entry.binding), `${label}: added entry ${entry.binding} names an added binding`);
    assert(!attributed.has(entry.binding), `${label}: ${entry.binding} appears once in added`);
    attributed.add(entry.binding);
    const binding = additions.bindings[entry.binding];
    assert.equal(binding.operation, entry.operation, `${label}: ${entry.binding} carries the entry's operation`);
    if (entry.reused) {
      assert(has(document.operations, entry.operation) && !has(additions.operations, entry.operation), `${label}: ${entry.binding} reuses an existing operation`);
      checkUses(document, additions, undefined, entry.uses, `${label}: ${entry.binding}`);
    } else {
      assert(has(additions.operations, entry.operation), `${label}: ${entry.binding} names an added operation`);
      checkUses(document, additions, additions.operations[entry.operation], entry.uses, `${label}: ${entry.binding}`);
    }
  }
  for (const key of Object.keys(additions.bindings ?? {})) assert(attributed.has(key), `${label}: added binding ${key} appears in added`);
  const existing = { binding: new Set(), schema: new Set(), source: new Set() };
  for (const entry of report.existing ?? []) {
    const names = ['binding', 'schema', 'source'].filter(name => Object.hasOwn(entry, name));
    assert.equal(names.length, 1, `${label}: an existing entry names exactly one entry`);
    const [name] = names, key = entry[name];
    assert(!existing[name].has(key), `${label}: ${name} ${key} appears once in existing`);
    existing[name].add(key);
    if (name === 'binding') {
      assert(has(document.bindings, key), `${label}: existing names an input binding, ${key}`);
      assert.equal(document.bindings[key].source, source, `${label}: ${key} names the pulled source`);
      if (entry.proposal) checkUses(document, additions, { input: entry.proposal.input, output: entry.proposal.output }, entry.proposal.uses, `${label}: ${key}`);
      // references names what the binding's data refers to in the input document.
      for (const reference of entry.references ?? []) {
        const [map, name, part, ...rest] = location(reference, label);
        assert.equal(rest.length, 0, `${label}: ${reference} names an entry, an input or an output`);
        if (map === 'schemas') assert(has(document.schemas, name) && part === undefined, `${label}: ${key} refers to a schema of the input document`);
        else assert(map === 'operations' && has(document.operations, name) && (part === 'input' || part === 'output'), `${label}: ${key} refers to an operation's input or output`);
      }
    } else if (name === 'schema') {
      assert(has(document.schemas, key), `${label}: existing names an input schema, ${key}`);
      assert(!has(additions.schemas, key), `${label}: schema ${key} is not also added`);
      if (entry.proposal) checkUses(document, additions, { input: entry.proposal.schema }, undefined, `${label}: ${key}`);
    } else {
      assert.equal(key, source, `${label}: the source entry names the pulled source`);
    }
  }
  // A conflict's existing names what the document holds, an operation by its
  // own key; an item offered under an alias of it names that alias.
  for (const entry of report.omitted ?? []) {
    if (entry.status !== 'conflict') {
      // Any other status names only operations, by their own keys.
      for (const named of [...(Object.hasOwn(entry, 'existing') ? [entry.existing] : []), ...(entry.alsoIdentifies ?? [])]) {
        const [map, key, ...rest] = location(named, label);
        assert(map === 'operations' && has(document.operations, key) && rest.length === 0, `${label}: ${named} names an operation of the input document`);
      }
      continue;
    }
    // existing is <map>/<key>, or, for a conflict over an identifier,
    // operations/<key>/input or operations/<key>/output.
    const parts = location(entry.existing, label), [map, key] = parts;
    assert(parts.length === 2 || parts.length === 3, `${label}: existing ${entry.existing} names an entry, an input or an output`);
    assert(map === 'operations' || map === 'schemas', `${label}: existing ${entry.existing} labels an operation or a schema`);
    if (parts.length === 3) {
      assert(map === 'operations' && Object.hasOwn(entry, 'identifier') && (parts[2] === 'input' || parts[2] === 'output'), `${label}: existing ${entry.existing} labels an operation's input or output only for an identifier`);
      assert(has(document.operations, key) && Object.hasOwn(document.operations[key], parts[2]), `${label}: existing ${entry.existing} names a schema of the input document`);
    } else {
      assert(has(document[map], key), `${label}: existing ${entry.existing} names an entry of the input document`);
    }
    if (map === 'operations' && parts.length === 2 && entry.item?.startsWith('operations/')) {
      // The offered operation's identifiers are its key and the aliases its
      // offered value carries; one of them identifies the existing operation.
      const identifiers = [entry.item.slice('operations/'.length), ...(entry.offered?.aliases ?? [])];
      const held = [key, ...(document.operations[key].aliases ?? [])];
      assert(identifiers.some(id => held.includes(id)), `${label}: ${entry.item} identifies ${entry.existing} by one of its identifiers`);
      // Several operations identified: existing is the first in the order of
      // the identifiers, alsoIdentifies the rest, and it is absent otherwise.
      const identified = [];
      for (const id of identifiers) {
        const found = Object.keys(document.operations).find(name => name === id || (document.operations[name].aliases ?? []).includes(id));
        if (found !== undefined && !identified.includes(found)) identified.push(found);
      }
      assert.equal(key, identified[0], `${label}: existing is the first operation ${entry.item} identifies`);
      if (identified.length > 1) assert.deepEqual(entry.alsoIdentifies, identified.slice(1).map(operationLocation), `${label}: alsoIdentifies lists the rest`);
      else assert(!Object.hasOwn(entry, 'alsoIdentifies'), `${label}: alsoIdentifies is only for several operations`);
    }
  }
}
// Under a key prefix, every key the pull adds begins with it; the references
// to added keys resolve through checkUses, so they spell the prefixed keys. A
// result exists only for a nonempty prefix (OBI-04).
function checkPrefixed(additions, prefix, label) {
  if (prefix === undefined) return;
  assert(prefix !== '', `${label}: keyPrefix is not empty`);
  for (const map of MAPS) {
    for (const key of Object.keys(additions[map] ?? {})) assert(key.startsWith(prefix), `${label}: added ${map} key ${key} begins with ${prefix}`);
  }
}
let reportCases = 0;
for (const test of read('conformance/pull-report/cases.json').tests) {
  accepts(reportSchema, test.report, test.schemaValid);
  accepts(additionsSchema, test.additions);
  assert(has(test.interface.sources, test.source), `${test.description}: source names a sources entry`);
  insertAdditions(test.interface, test.source, test.additions, test.description);
  if (test.schemaValid) {
    checkAttribution(test.interface, test.source, test.additions, test.report, test.description);
    checkPrefixed(test.additions, test.keyPrefix, test.description);
    assert.equal(completePull(test.report), test.completePull, test.description);
  }
  reportCases++;
}
assert(reportCases > 0, 'no pull report cases checked');
const pull = puller.operations['openbindings.source-puller.pullSource'];
const pullInput = compile(puller, pull.input);
const pullResult = compile(puller, pull.output);
// The examples' descriptions say which results are complete pulls. A pull
// that needs context answers with a challenge, its own output, instead.
const exampleComplete = { textTools: true, partialTextTools: false, existingTextTools: true, staleTextTools: true, reusedTextTools: true, prefixedTextTools: true };
const exampleChallenges = ['contextChallenge'];
for (const [name, example] of Object.entries(pull.examples)) {
  accepts(pullInput, example.input);
  accepts(pullResult, example.output);
  if (Object.hasOwn(example.output, 'challenge')) {
    assert(exampleChallenges.includes(name), `${name}: no recorded challenge`);
    assert(has(example.input.interface.sources, example.input.source), `${name}: source names a sources entry`);
    continue;
  }
  const { interface: document, source } = example.input;
  const { additions, report } = example.output;
  assert(has(document.sources, source), `${name}: source names a sources entry`);
  insertAdditions(document, source, additions, name);
  checkAttribution(document, source, additions, report, name);
  checkPrefixed(additions, example.input.keyPrefix, name);
  assert(Object.hasOwn(exampleComplete, name), `${name}: no recorded complete-pull value`);
  assert.equal(completePull(report), exampleComplete[name], name);
}
const minimal = { openbindings: '0.2.0', operations: {}, sources: { api: { kind: 'k' } } };
accepts(pullInput, { interface: minimal, source: 'api' });
accepts(pullInput, { interface: minimal, source: 'api', context: {} });
accepts(pullInput, { interface: minimal, source: 'api', context: { token: 'placeholder' } });
accepts(pullInput, { interface: minimal, source: 'api', keyPrefix: 'billing_' });
accepts(pullInput, { interface: minimal, source: 'api', context: {}, keyPrefix: 'billing_' });
// A key is any nonempty string (OBI-04), so none of these characters is special.
for (const keyPrefix of ['billing/', '-billing', 'billing ']) accepts(pullInput, { interface: minimal, source: 'api', keyPrefix });
for (const request of [
  { source: 'api' },
  { interface: minimal },
  { interface: null, source: 'api' },
  { interface: minimal, source: '' },
  { interface: minimal, source: ['api'] },
  { interface: minimal, source: null },
  { interface: minimal, kind: 'k' },
  { interface: minimal, source: 'api', kind: 'k' },
  { interface: minimal, source: 'api', sources: ['api'] },
  { interface: minimal, source: 'api', name: 'n' },
  { interface: minimal, source: 'api', context: null },
  { interface: minimal, source: 'api', context: 'token' },
  { interface: minimal, source: 'api', keyPrefix: '' },
  { interface: minimal, source: 'api', keyPrefix: null },
  { interface: minimal, source: 'api', keyPrefix: ['billing_'] },
  { interface: minimal, source: 'api', keyPrefix: { prefix: 'billing_' } },
  { interface: minimal, source: 'api', prefix: 'billing_' },
  { interface: minimal, source: 'api', naming: { prefix: 'billing_' } },
  { sources: [{ source: { kind: 'k' } }] },
]) accepts(pullInput, request, false);
const bare = { exhaustive: true, added: [] };
accepts(pullResult, { additions: {}, report: bare });
const pullChallenge = { message: 'The description needs an access token.', schema: { type: 'object', properties: { accessToken: { type: 'string', writeOnly: true } }, required: ['accessToken'] } };
accepts(pullResult, { challenge: pullChallenge });
for (const result of [
  { additions: {} }, { report: bare }, { additions: [], report: bare },
  { additions: {}, report: bare, challenge: pullChallenge },
  { challenge: { message: 'm' } }, { challenge: null }, {},
]) {
  accepts(pullResult, result, false);
}
// Report shape controls.
const limitation = { code: 'example.unread', message: 'Part of the source was not read.' };
accepts(reportSchema, bare);
accepts(reportSchema, { ...bare, 'x-note': 'an implementation extension' });
accepts(reportSchema, { ...bare, existing: [], omitted: [] });
accepts(reportSchema, { ...bare, exhaustive: false, limitation });
accepts(reportSchema, { ...bare, exhaustive: false, limitation: { ...limitation, details: { unread: ['#/components'] } } });
for (const report of [
  { added: [] },
  { exhaustive: true },
  { ...bare, exhaustive: 'true' },
  { ...bare, exhaustive: false },
  { ...bare, exhaustive: false, limitation: { code: '', message: 'm' } },
  { ...bare, exhaustive: false, limitation: { code: 'c' } },
  { ...bare, added: {} },
  { ...bare, existing: [null] },
  { ...bare, omitted: {} },
]) accepts(reportSchema, report, false);
const added = compile(puller, puller.schemas.PullAddedEntry);
const addedBinding = { binding: 'b', operation: 'op' };
const loss = { reasonCode: 'example.loss', message: 'A schema is approximated.' };
for (const entry of [
  addedBinding,
  { ...addedBinding, uses: [] },
  { ...addedBinding, uses: ['schemas/S', 'operations/op2', 'bindings/c'] },
  { ...addedBinding, reused: true },
  { ...addedBinding, lossy: [loss] },
  { ...addedBinding, lossy: [{ ...loss, details: { construct: 'discriminator' } }, { reasonCode: 'example.alias-dropped', message: 'An alias is held elsewhere.' }] },
  { ...addedBinding, 'x-note': 'an implementation extension' },
]) accepts(added, entry);
for (const entry of [
  { operation: 'op' },
  { binding: 'b' },
  { ...addedBinding, binding: '' },
  { ...addedBinding, operation: '' },
  { ...addedBinding, uses: 'schemas/S' },
  { ...addedBinding, uses: [''] },
  { ...addedBinding, uses: { schemas: ['S'] } },
  { ...addedBinding, reused: false },
  { ...addedBinding, reused: 'yes' },
  { ...addedBinding, lossy: [{ reasonCode: 'example.loss' }] },
  { ...addedBinding, lossy: [{ message: 'A schema is approximated.' }] },
  { ...addedBinding, lossy: true },
  { ...addedBinding, lossy: loss },
  { ...addedBinding, lossy: [] },
]) accepts(added, entry, false);
const existing = compile(puller, puller.schemas.PullExistingEntry);
const current = { binding: 'b', status: 'current' };
const stale = { binding: 'b', status: 'stale', change: 'non-breaking' };
const unmatched = { binding: 'b', status: 'unmatched' };
const unassessed = { binding: 'b', status: 'unassessed', reasonCode: 'example.external', message: 'The source refers to an external schema.' };
const notice = { code: 'example.target-deprecated', message: 'The source marks the target deprecated.' };
accepts(added, { ...addedBinding, notices: [notice] });
for (const entry of [current, { ...stale, proposal: { data: null } }, unmatched, unassessed]) {
  accepts(existing, { ...entry, notices: [notice] });
  accepts(existing, { ...entry, notices: [notice], judgedPartsCurrent: true }, entry.status === 'unassessed');
}
for (const value of [false, null, 'true']) {
  accepts(existing, { ...unassessed, judgedPartsCurrent: value }, false);
}
for (const fields of [{ reasonCode: 'example.external' }, { message: 'm' }, { details: {} }]) {
  accepts(existing, { ...current, notices: [notice], ...fields }, false);
}
for (const notices of [[], notice, [null], [{ message: 'm' }], [{ code: 'c' }], [{ ...notice, code: '' }], [{ ...notice, message: '' }], [{ ...notice, details: null }]]) {
  accepts(added, { ...addedBinding, notices }, false);
  accepts(existing, { ...current, notices }, false);
}
for (const entry of [
  current,
  { ...stale, proposal: { data: { selector: '#/paths/~1users/get' } } },
  { ...stale, proposal: { data: null } },
  { ...stale, change: 'breaking', proposal: { input: {} } },
  { ...stale, change: 'dangerous', proposal: { output: true } },
  { ...stale, proposal: { data: 'echo', output: { $ref: '#/schemas/S' }, uses: ['schemas/S'] } },
  { ...stale, proposal: { data: 'echo' }, reasonCode: 'example.moved', message: 'The target moved.', details: { from: '/a', to: '/b' } },
  { ...stale, proposal: { data: 'echo', 'x-note': 'an implementation extension' } },
  unmatched,
  { ...unmatched, reasonCode: 'example.removed', message: 'The source no longer offers it.', details: { path: '/legacy' } },
  { ...current, 'x-note': 'an implementation extension' },
  { schema: 'S', status: 'current' },
  { schema: 'S', status: 'stale', change: 'non-breaking', proposal: { schema: { type: 'object' } } },
  { schema: 'S', status: 'stale', change: 'breaking', proposal: { schema: false } },
  { schema: 'S', status: 'stale', change: 'breaking', proposal: { schema: { $ref: '#/schemas/T' } } },
  { ...stale, change: 'breaking', proposal: { remove: ['output'] } },
  { ...stale, change: 'breaking', proposal: { data: 'echo', remove: ['input', 'output'] } },
  { ...stale, change: 'breaking', proposal: { remove: ['data'] } },
  { binding: 'b', status: 'unassessed', reasonCode: 'example.unrepresented', message: 'This puller does not represent the item.' },
  { binding: 'b', status: 'unassessed', reasonCode: 'example.unrepresented', message: 'm', details: { path: '/stream' } },
  { source: 'api', status: 'current' },
  { source: 'api', status: 'stale', change: 'non-breaking', proposal: { data: { location: 'https://example.com/openapi.json' } } },
  { source: 'api', status: 'stale', change: 'non-breaking', proposal: { data: null } },
  { source: 'api', status: 'stale', change: 'breaking', proposal: { remove: ['data'] } },
]) accepts(existing, entry);
for (const entry of [
  { status: 'current' },
  { binding: 'b' },
  { ...current, binding: '' },
  { ...current, status: 'excluded' },
  { ...current, proposal: { data: 'echo' } },
  { ...current, change: 'non-breaking' },
  { ...current, message: 'm' },
  { binding: 'b', status: 'stale' },
  { binding: 'b', status: 'stale', proposal: { data: 'echo' } },
  stale,
  { ...stale, proposal: {} },
  { ...stale, proposal: null },
  { ...stale, proposal: { uses: ['schemas/S'] } },
  { ...stale, proposal: { operation: {} } },
  { ...stale, proposal: { content: 'echo' } },
  { ...stale, proposal: { data: 'echo' }, change: 'minor' },
  { ...stale, proposal: { data: 'echo', uses: [''] } },
  { ...stale, proposal: { data: 'echo', input: 'string' } },
  { ...unmatched, proposal: { data: 'echo' } },
  { ...unmatched, change: 'breaking' },
  { ...unmatched, reasonCode: '' },
  { binding: 'b', schema: 'S', status: 'current' },
  { binding: 'b', source: 'api', status: 'current' },
  { schema: 'S', status: 'stale', change: 'non-breaking', proposal: 'string' },
  { source: 'api', status: 'stale', change: 'non-breaking', proposal: {} },
  { source: 'api', status: 'stale', change: 'non-breaking', proposal: true },
  { source: 'api', status: 'unmatched', proposal: { data: null } },
  { schema: 'S', status: 'stale', change: 'non-breaking', proposal: { type: 'object' } },
  { schema: 'S', status: 'stale', change: 'breaking', proposal: false },
  { schema: 'S', status: 'stale', change: 'breaking', proposal: { uses: ['schemas/T'] } },
  { ...stale, proposal: { remove: [] } },
  { ...stale, proposal: { remove: ['description'] } },
  { ...stale, proposal: { remove: 'output' } },
  { binding: 'b', status: 'unassessed' },
  { binding: 'b', status: 'unassessed', reasonCode: 'example.unrepresented' },
  { binding: 'b', status: 'unassessed', reasonCode: 'r', message: 'm', proposal: { data: 'echo' } },
  { binding: 'b', status: 'unassessed', reasonCode: 'r', message: 'm', change: 'breaking' },
  { source: 'api', status: 'stale', change: 'breaking', proposal: { data: null, remove: ['data'] } },
  { source: 'api', status: 'stale', change: 'breaking', proposal: { remove: ['input'] } },
]) accepts(existing, entry, false);
const omitted = compile(puller, puller.schemas.PullOmittedEntry);
const omission = { reasonCode: 'example.reason', message: 'Not represented.' };
for (const entry of [
  { status: 'excluded', ...omission, rule: 'example.kind@1 section 4' },
  { status: 'invalid', ...omission },
  { status: 'implementation-unsupported', ...omission, details: { path: '/users' } },
  { status: 'conflict', ...omission, item: 'operations/getUser', existing: 'operations/getUser', offered: { input: { type: 'integer' } } },
  { status: 'conflict', ...omission, item: 'operations/getUser', existing: 'schemas/Error', offered: { type: 'object' } },
  { status: 'conflict', ...omission, existing: 'operations/getUser', offered: {}, through: ['schemas/User'] },
  { status: 'implementation-unsupported', ...omission, item: 'schemas/Stream' },
  { status: 'invalid', ...omission, 'x-note': 'an implementation extension' },
]) accepts(omitted, entry);
for (const entry of [
  { status: 'excluded', ...omission },
  { status: 'excluded', ...omission, rule: '' },
  { status: 'invalid', message: 'Not represented.' },
  { status: 'invalid', reasonCode: 'example.reason' },
  { status: 'invalid', ...omission, reasonCode: '' },
  { status: 'invalid', ...omission, details: [] },
  { ...omission },
  { status: 'lossy', ...omission },
  { status: 'stale', ...omission },
  { status: 'conflict', ...omission, details: { operation: 'getUser' } },
  { status: 'conflict', ...omission, existing: 'operations/getUser' },
  { status: 'conflict', ...omission, offered: { input: {} } },
  { status: 'invalid', ...omission, item: '' },
  { status: 'conflict', ...omission, existing: 'operations/getUser', offered: {}, alsoIdentifies: [] },
  { status: 'conflict', ...omission, existing: 'operations/getUser', offered: {}, through: [] },
]) accepts(omitted, entry, false);
console.log(`openbindings-alignment: ${contracts.size} structurally conformant documents, ${compiled} contracts compile; invocation request, presence, frame shape, challenge, kind description, pull and report controls pass`);
