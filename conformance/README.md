# Interfaces Conformance Corpus

Portable test fixtures for the **published contracts' and profiles'** portable, offline-decidable rules. The corpus currently covers kind descriptions, operation-invoker binding resolution, the invokers' message exchange, source-puller reports, context challenges, and schema-comparison semantics.

The corpus is reference material. Interface examples illustrate published value
shapes and capability meanings, not required internal implementations or recovery
policies. Separately identified profiles and SDK policies have their own scope.
Passing examples is not proof of a producer's behavioral claims.

## Coverage

| Contract rule family | Coverage |
|---|---|
| kind-descriptor: listing, description and check shapes (`supports` as operation keys, the two data schemas, the check disclosure, the completed source entry) | **Shape examples** (`kind-descriptor/`); descriptions' schemas compile, and a check's output names the checked kind. |
| operation-invoker: binding resolution (explicit choice, ordered `selection`, sole-candidate inference, ambiguity refusal, candidate-set formation) | **Complete** (`selection/`, one file per rule-cluster). |
| source-puller: additions, report shapes (added entries and what they use, reuse, existing-entry status and change class, omissions), permitted variation and the complete-pull condition | **Shape examples** (`pull-report/`); no prescribed SDK checker or recovery policy. |
| context document: the challenge shape (`message` and `schema`, nothing else), valid and invalid challenges | **Shape examples** (`context/`); the adopting contracts' copies of the challenge schema and of the context object are checked against `context/challenge.schema.json` and `context/context.schema.json`. |
| schema-comparison profile: normalization, the profile boundary (fail-closed keywords, annotations, boolean forms), directional subsumption, suppression, exact values | Legacy cases plus the required JSON-text exact-value pack in `comparison/`. Whole-profile implementation qualification requires both packs against the identified implementation revision. |
| operation-invoker / binding-invoker: frame message shapes and exchange meanings | **One file per rule** (`exchange/`), plus schema controls here. Implementations test their own buffers, limits, timing, cancellation races and choice of code for a malformed frame. |
| delegate-manager: role-scoped by-value admission and management transcript | **Initial fixture definitions** (`delegate-manager/`); artifact checks validate structure, not a runtime implementation. |
| Other contracts (binding-invoker resolution, document-store, ...) | Not yet fixtured; candidates as offline-decidable rules are identified. |

## Kind descriptions (`kind-descriptor/`)

The `openbindings.kind-descriptor-cases@1` examples carry, per case, the
operation (`listKinds`, `describeKind` or `checkSource`), its input where it
takes one, its output and `schemaValid`. They cover a listing whose kinds name
their operations by key (including a kind supported for invocation only and a
kind performed nothing under), descriptions with both data schemas and with
neither, a check that executes and one that only reads, a check completing
the fetch form of an illustrative kind into its embedded form, a check carrying
context, a check answering with a challenge or a rejection in place of an
entry, and malformed shapes (a listing without `supports`, a description
without its text, a check disclosure without `executes`, an input with an extra
member, an output without its kind, a challenge answer that is also an entry, a
rejection without its message). The repository validates
each input and output against the contract, compiles every data schema a
description carries, and asserts that a described or checked entry names the
kind that was asked about. The fixture kinds are illustrative.

## Context challenges (`context/`)

[`context/challenge.schema.json`](context/challenge.schema.json) is the shape
of the [context document's](../context/) challenge: `message` and `schema`,
nothing else. Each adopting contract carries the same shape as
`ContextChallenge`; the OpenBindings alignment check compares the copies with
this file. [`context/context.schema.json`](context/context.schema.json) is the
shape of the context object, which each adopting contract carries as `Context`
and the same check compares. [`context/cases.json`](context/cases.json), validated by
[`context/fixture.schema.json`](context/fixture.schema.json), holds valid
challenges (alternatives with the `oauth2` annotation, one secret, a
configuration value, values needed together, an approval) and invalid ones (a
missing member, an empty message, a boolean schema, an extra member, the
earlier target-and-alternatives shape). Harnesses validate each `challenge`
against the challenge schema and assert `schemaValid`. The cases pin the shape,
not any acquisition behavior.

## Binding selection (`selection/`)

Covers the operation-invoker contract's selection rules: its README's "Resolves a binding" step and the selection paragraph of the `invokeOperation` description in `operation-invoker/0.1.json`.

- **Candidate set**: the operation's bindings whose sources' kinds the invoker can act on, by exact identifier (`default-supported.json`).
- **Automatic resolution**: a sole invocable candidate is selected; several are refused without consulting preference, deprecation, or ordering metadata (`automatic-resolution.json`).
- **Ordered caller choice**: `selection` selects its first invocable listed binding; a listed key that names no binding of the operation, or a list with no invocable entry, is `ERR_BINDING_NOT_FOUND`, never a fallback (`override-selection.json`).
- **Explicit `binding` key**: bypasses other resolution; unknown key is an error (`explicit-binding.json`).
- **Failure**: no invocable binding uses `ERR_BINDING_NOT_FOUND`; ambiguity uses `ERR_BINDING_SELECTION_REQUIRED`, whose data lists the candidates.

### Fixture file format

One file per rule-cluster, validated by [`selection/fixture.schema.json`](selection/fixture.schema.json) (JSON Schema 2020-12; CI validates every fixture against it). Each file:

```json
{
  "cluster": "default-tier",
  "description": "The rule-cluster, byte-faithful to the contract prose.",
  "tests": [
    {
      "description": "specific scenario this case exercises",
      "document": { "openbindings": "0.2.0", "operations": { "getThing": {} }, "...": "..." },
      "operation": "getThing",
      "supported": ["example.openapi@1", "example.grpc@1"],
      "selection": ["getThing.rpc"],
      "expected": { "binding": "getThing.rpc" }
    }
  ]
}
```

Field semantics:

- `document`: a complete, **valid** OpenBindings interface document, embedded inline. Harnesses run it through their implementation's real document validation before selecting; a document that fails validation is a corpus defect, never an expected outcome.
- `operation`: the operation identifier the invocation addresses (key or alias; OpenBindings §5.1 defines which operation it identifies).
- `supported`: the notional invoker's supported set: the exact kinds it can act on, natively or via a delegate. The fixtures use illustrative `example.*` kinds (`example.openapi@1`, `example.grpc@1`, `example.usage@1`); an unsupported kind is one a source in the document carries that is absent from this set.
- `selection` (optional): the invocation input's ordered `selection`, a nonempty list of binding keys. Every key must name one of the operation's bindings; the first invocable one wins; a list with no invocable entry is an error, never a fallback. Never present together with `binding`.
- `binding` (optional): the explicit binding key, the wire contract's binding-addressed form. On the wire `operation` and `binding` are mutually exclusive, and the invoker derives the operation from an explicit binding. The fixture also carries `operation` so operation-keyed native APIs can drive the same scenario. When the binding exists, `document.bindings[binding].operation` is the key of the operation that the fixture's `operation` identifies.
- `expected`: either `{ "binding": "<key>" }`, the key the invocation's first frame and the preflight result name, or `{ "error": true, "kind": "unknown-binding" | "no-candidate" | "ambiguous" }`. `unknown-binding` is a named key (explicit or listed) that names no binding of the operation; `no-candidate` is no invocable binding among those allowed. Both use `ERR_BINDING_NOT_FOUND`; ambiguity uses `ERR_BINDING_SELECTION_REQUIRED`, and an `ambiguous` case also carries `candidates`, the binding keys that error's data lists, compared as a set. The repository checks that they are the operation's bindings whose sources' kinds are in `supported`.

### Determinism claim

Resolution is deterministic without imposing a preference policy: explicit caller choice wins, a sole candidate is inferable, and ambiguity is refused. Every fixture therefore has exactly one correct outcome.

## Message exchange (`exchange/`)

Covers the messages that `invokeBinding` and `invokeOperation` exchange: the [frame exchange](../binding-invoker/#frame-exchange), [cancelling](../binding-invoker/#cancelling) and, for `invokeOperation`, [which binding was selected](../operation-invoker/#which-binding-was-selected). Each case gives the messages one side sends, and the messages or the final outcome that follow. No case depends on a programming language or on how the messages travel.

One file per rule, validated by [`exchange/fixture.schema.json`](exchange/fixture.schema.json), which describes every step. A file has one complete, valid `document` that all its cases send as `interface`.

- `role` names the side under test. In a `service` case the invoker under test answers the messages. In a `caller` case the code under test sends the request and reads the answers, and the harness plays the service.
- `interface: operation-invoker` marks a case for `invokeOperation` only. Every other case applies to both interfaces.
- `steps` run in order. The harness does not wait for an answer except at `await`.
- `expected` gives every output value in order and the one terminal frame. An `error` terminal without its `error` member accepts any error.

### What a harness supplies

1. A way to carry whole messages both ways. The answers stay open after the caller's messages end. Read answers while sending: an invoker may stop taking input until its outputs are read.
2. The ends that the carrying kind has. In a `service` case, `finished` shows that the caller finished, `lost` shows that it was lost, and `unmarked` shows neither. In a `caller` case, the exchange ends normally at `orderly` and breaks at `lost`. Skip an end that the kind cannot produce, and an end after which the invoker can no longer deliver an answer.
3. For `cancel`, the carrying kind's own way to cancel. Skip the case if no answer can be delivered after it.
4. At `release`, let every message already sent reach the invoker first, and only then let the binding continue. Otherwise a value meant to be waiting may arrive after the invocation is over. After the last step of a `service` case, the caller's messages stay open until the terminal frame arrives, unless a step ended them. A message that can no longer be sent because the invocation is over does not fail the case.
5. In a `caller` case, the code under test invokes the file's one binding and sends no input values. The harness plays the service and ignores the messages it receives. For `invokeOperation`, it adds `binding` to its first `answer`, which the cases leave out.
6. No stored context, and no way to ask a person for any. An operation invoker may otherwise resolve a challenge itself.
7. The illustrative kind `example.exchange@1`. Its source has no data. A binding's data names what it does:

| Data | What the binding does |
|---|---|
| `echo` | Sends back each input value, then completes when input is complete. |
| `count` | Waits until input is complete, sends the number of values, completes. |
| `done` | Completes. Takes no input. |
| `pause` | Waits for `release`, completes. Takes no input, and never says that it stopped accepting it. |
| `announce` | Stops accepting input, sends `"ready"`, completes. |
| `take-one` | Takes one value, stops accepting input, sends the value back, waits for `release`, completes. |
| `fail-after-one` | Sends `1`, then fails with `example.exchange.failed` and data `null`. |
| `fail-without-data` | Fails with `example.exchange.failed` and no data. |
| `refuse` | Fails with `ERR_REFUSED` and data `{"reason":"quota"}`. |
| `guarded` | Without the context `{"accessToken":"granted"}`, answers the challenge written in `context.json`. With it, acts as `echo`. A preflight answers the same challenge, or `null` with that context. |

The kind also records whether a binding ran, because a preflight must not run it. Every binding except `guarded` answers `null` to a preflight.

### Comparing answers

- Compare numbers by exact decimal value and strings by code unit. `outputsText` gives values as JSON text, so that a parser cannot round them before the comparison.
- Compare an expected `error` by its `code`, and by its `data` when the case gives it. `withoutData` means that the error must have no `data` member. Any other `data` does not fail a case.
- `input_closed` may come anywhere before the terminal frame, or not at all. It never fails a case.
- For `invokeOperation`, the first frame answered carries `binding`, and no other frame does. `expected.binding` gives the key when the case did not open with it. `null` means that no frame may carry one.

The interfaces allow a second outcome in two places, and the cases accept it:

- `mayFail` means that the invocation may instead end in any error, after none, some or all of the expected outputs, in order from the first. An invoker that cannot carry a number exactly does this.
- Where a preflight case expects a challenge, `null` is also correct.

Every other case has one correct outcome.

## Pull reports (`pull-report/`)

The `openbindings.source-pull-report-cases@1` examples carry the input
`interface`, the pulled `source` key, the request's `keyPrefix` when it has
one, the result's `additions`, its `report` and the report's `schemaValid`
result. They cover a minimal result, added bindings with the additions their
data needs, a binding that reuses an existing operation, lossy additions, each
existing-entry status (`current`, `stale`, `unmatched`, `unassessed`) for
bindings, schemas and the source entry, the change class on stale entries, each
omission status including a conflict, a non-exhaustive read, a pull under a key
prefix, keys that hold slashes and tildes, additional report members and
malformed shapes. The fixture kind, `example.report@1`, is illustrative: its
labels and data are not the semantics of any real protocol.

The repository evaluates the report and additions schemas. It also inserts each
case's additions into its input document and checks the result: added keys are
new, added bindings name the pulled source, the pulled document passes the OpenBindings
schema, every added binding appears exactly once in the report with its
operation (added, or existing when `reused`), `uses` labels and existing-entry
keys name real entries, and every same-document schema reference in an added
operation or a proposal, followed through the additions, resolves within the
input document or the additions. Under a key prefix it also checks that the
prefix is not empty and that every added key begins with it. It does not emulate a
pull provider or require a consumer to reject any schema failure.

Each schema-valid example also carries `completePull`: whether the report
meets the guide's [complete pull](../source-puller/#complete-pull) condition,
an exhaustive read with no `implementation-unsupported` omission and no
`unassessed` existing entry. Examples with an implementation gap, an entry the
puller could not judge or a non-exhaustive read do not meet it; examples with
kind-defined exclusions, invalid source parts, conflicts or lossy additions do.
The repository computes the condition from each report and checks the recorded
value.

The previous 26 SDK checker cases remain in the Rust SDK as
`openbindings.sdk-synthesis-policy-cases@1`. Their duplicate refusal, exact
dependency correspondence and operation path checks are SDK policy regressions,
not requirements of this interface.

## Schema comparison (`comparison/`)

This suite assesses **comparison-profile conformance** independently of
conformance to OpenBindings and to any binding specification. Any implementer
may claim the profile and use the suite. The maintained Rust SDK also uses selected
fixture inputs for separately named snapshot/value-carriage qualification tests.
Those tests exercise the SDK's implementation commitments.
Neither suite alone qualifies all SDK invocation, storage or transform paths.

The manifest's required `exactValues` entry names `exact-values.json`, validated
by `exact-values.schema.json`. This is a second fixture **carriage**, not a
second profile or precision mode. Each case carries complete OBI documents as
`leftJSON`/`rightJSON` strings and optionally a validation witness as JSON text.
Readers parse the envelope normally, but decode these texts without reducing
numeric tokens before the production comparison/validation call. Sorted
`numberTokens` lists witness the ingress values, excluding digits in strings;
`-0` and `0` may normalize to the same zero. Missing/extra tokens are harness
failures. The `rule` and authored expected verdict/error explain the oracle;
agreement between implementations is never the oracle. A witness proves the stated point
membership, not general subsumption by itself.

Both the existing manifest cases and the exact-value pack must run for a
whole-profile claim. Explicit refusals on required exact cases are unmet
profile capability, not passing outside-keyword cases. Runtime gaps remain
real test failures; do not skip or round fixtures to obtain a green gate.
`reason` assertions are the maintained Rust SDK's extra diagnostic alignment bar;
`leftUnionConstOrder` exercises the profile's authored traversal order.
A resolution failure is an error in both modes. An unguarded cycle or a merge
through a cycle is also an error in identical mode. In `subsume` mode a
guarded recursive schema can prove compatibility by identity. A closing reference
at a non-identical position is indeterminate. An unsatisfiable merge normalizes
to the empty schema.

Covers the [schema-comparison profile](../schema-comparison/) (identifier `OB-2020-12`, version 0.1): normalization, the profile boundary, directional subsumption, and suppression. Unlike `selection/`, this corpus is **manifest-indexed**: harnesses iterate [`comparison/manifest.json`](comparison/manifest.json), never the directory.

```json
{
  "conventionVersion": "1.0",
  "profile": "OB-2020-12",
  "exactValues": "exact-values.json",
  "files": [
    { "path": "subsumption/type-sets-input-compatible.json",
      "mode": "subsume", "direction": "input",
      "verdict": "compatible", "findings": [] }
  ]
}
```

Each fixture file embeds a **left** (target/contract) and **right** (candidate) OpenBindings interface document and the expected collapsed verdict:

```json
{
  "version": "1.0",
  "description": "the rule this fixture pins",
  "mode": "subsume",
  "options": { "profile": "OB-2020-12" },
  "left":  { "openbindings": "0.2.0", "operations": { "...": {} } },
  "right": { "openbindings": "0.2.0", "operations": { "...": {} } },
  "expected": { "summary": { "verdict": "compatible" } }
}
```

Field semantics:

- `mode`: `subsume` pairs operations across the two documents (by key, then across the flat key+aliases namespace, OpenBindings §5.1), runs the profile's directional check on each pair's `direction` schemas, and collapses per-operation verdicts by dominance (`incompatible` > `indeterminate` > `compatible`; a left operation with no pair is incompatible, a right-only operation is compatible). `identical` compares normalized structure using exact instance equality and the profile's schema-union permutation rule (`compatible` asserts identity, `incompatible` asserts difference); no JCS prerequisite applies.
- `direction`: which operation schema slot (`input` or `output`) the fixture compares, carried in the manifest entry.
- Operation schemas may use the **object form**, the **boolean form** (`true`/`false`, compared via their object spellings per the profile), or be **absent** — absent means unspecified: in `subsume` mode the slot's comparison is skipped (the profile's suppression rule), and in `identical` mode an absent slot is identical only to an absent one.
- `verdict` / `expected.summary.verdict`: the outcome a conforming implementation must reach; the two must agree (harnesses check this).
- `findings`: informative labels for the deciding rule families (`type`, `enum`, `outside-profile`, ...); harnesses assert verdicts, not findings.

Fixture categories, one directory per family: `profile/` (the profile boundary: fail-closed keywords, annotations, extensions, boolean `false`, reference cycles), `structural/` (normalization equivalence via identical mode; operation pairing, removal, verdict collapse), `subsumption/` (the directional input/output rules), `suppression/` (situations where the profile deliberately reports no finding).

Two schemas validate the corpus in CI: [`comparison/manifest.schema.json`](comparison/manifest.schema.json) and [`comparison/fixture.schema.json`](comparison/fixture.schema.json); embedded documents are additionally validated against the OBI meta-schema and their schemas against the JSON Schema 2020-12 meta-schemas, as OBI-10 requires, and manifest/fixture verdict agreement plus path completeness are checked.

Fixture format 1.0 expresses the three verdicts. The JSON-text pack can also express a normalization error with `expected.error`. The `profile/reference-cycle-*` fixtures cover guarded identity and directional verdicts at changed or unresolved cycles. The JSON-text pack records the identical-mode errors for unguarded cycles and merges through cycles. An unsatisfiable `allOf` merge normalizes to `{"not": {}}` and has a verdict.

Supplemental [external-resource cases](comparison/external-resources.md) record externally supplied schema resources and documents handed to comparison that are not OBI documents. The manifest fixture format has no supplied-resource carrier and embeds only OBI documents; these prose cases are not manifest entries.

Like selection, every fixture has exactly one correct outcome: the profile is pure and deterministic.

## How implementations locate the corpus

Same convention as the spec corpus: a harness looks for a **sibling checkout** of this repository (`openbindings/interfaces` next to the implementation's own checkout) and skips its corpus suite when absent; the environment variable **`OB_INTERFACES_CORPUS`** overrides the location and points at this `conformance/` directory.

## Versioning

Selection fixtures are authored against **operation-invoker contract 0.1**, pull report examples against **source-puller contract 0.1**, kind descriptions against **kind-descriptor contract 0.1**, context challenges against **context document 0.1**, and comparison fixtures against **schema-comparison profile 0.1**, all against OpenBindings spec **0.2.0** (each fixture document's `openbindings` field). Contract or profile changes that affect the pinned semantics require fixture updates.

## Embedded documents

CI extracts every OBI document the fixtures carry and validates each against the
vendored OpenBindings schema and the repository's field-order check. Fixture kinds are
illustrative; their labels and data are examples, not the semantics of any
real protocol.
