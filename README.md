# OpenBindings Interfaces

The **shared, unbound interfaces** published by the OpenBindings project: reusable OBI contracts that independent tools adopt — by operation-name correspondence — to interoperate.

This repository is **not the specification**. The normative specification and its JSON Schema live in [openbindings/spec](https://github.com/openbindings/spec); the interfaces here are ordinary OpenBindings *documents* authored to that specification. They are:

- **Non-normative** — not required by the OpenBindings specification. A tool conforms to OpenBindings without supporting any of them.
- **Shared contracts** — published so independent implementations can recognize the same capability by a common name.
- **Unbound** — they define operation contracts (operation shapes), not bindings, so they aren't invoked directly. Each is a **compatibility target**: a service corresponds to one by carrying the contract's operation names on its own, independently bound interface, and a tool checks the two for compatibility. One interface can correspond to several contracts at once.

The project publishes these under its own `openbindings.*` operation namespace exactly as any third party would publish theirs under its own; the spec privileges none of them.

## Publication boundary

These are voluntarily adopted operation descriptions. The schemas describe
caller-facing values; prose explains the capability and the meaning of those
values. Adopting a name is an author claim, not certification or a grant of
authority over the implementation. Adoption remains per operation.

The interface JSON carries the shapes, descriptions and examples needed to read
the capability. Companion guides explain and illustrate that same interface;
they do not add requirements. Example names, workflows and implementation choices
are illustrative unless they are part of the interface's described meaning.

The publications do not prescribe SDK types, internal algorithms, buffers,
validation timing, duplicate recovery, naming strategies or process architecture.
Descriptions of result fields and message sequences are not instructions for how
to produce or consume them. A value outside a described shape does not become
conformant merely because an implementation accepts or repairs it; the handling
of that value is the implementation's decision.

Before adding a field or semantic promise, identify what a caller needs it to
understand. SDK convenience, a checker assertion or agreement among our own
implementations is insufficient justification. Shared examples demonstrate
interface shapes and meanings; SDK policy tests belong with the SDK.

## Canonical URLs

Each interface is served at a stable URL on openbindings.com:

    https://openbindings.com/interfaces/<name>/<version>.json

for example `https://openbindings.com/interfaces/document-store/0.1.json`. That URL is where tools fetch the contract and what you point a compatibility check at (`ob compat <candidate> <url>`; in the Rust SDK, HTTP discovery's `fetch_document`). An OBI document carries no identity of its own, so the URL is simply how the contract is addressed, and keeping it stable is the whole job (see Immutability). This repository is the source of truth, laid out as `<name>/<version>.json`; the site vendors and serves it at the URL above.

## Immutability

A published version file is **append-only**: once `<name>/<version>.json` is released it is never edited. A breaking change ships as a new version file beside the old one (`0.1.json` → `0.2.json`), never as an edit to a released file. An operation that changes incompatibly gets a new name in the new file (the rule is under [Authoring conventions](#authoring-conventions)). The old name keeps its meaning and is never used for anything else. Contract versions have **no patch axis**: any change to a published contract, however small — editorial included — ships as the next version file; there is no in-place `0.1.1`. CI enforces this on pull requests.

This repository has no git tags and no CHANGELOG, by design: the append-only version files are themselves the release history, and the canonical URLs are the release surface. Publishing a new `<version>.json` is the release; a tag or changelog entry would only restate what the version files sitting side by side already record.

> **Pre-launch status:** the project has not yet cut its first release, so the current version files are still working drafts and may be amended in place. The append-only rule (and its CI enforcement) arms at launch.

## OpenBindings 0.2 alignment

These drafts target the OpenBindings document model on `release/0.2`. A document names
its sources: each `sources` entry carries an exact `kind` and optional `data`,
read under that kind. Each binding names its `source` and carries optional
`data`, read under the source's kind; absence and JSON null remain distinct.
Schemas the operations share sit in `schemas`. The specification makes no
claim about what source or binding data means, what it refers to or how; each
kind defines that, and these interfaces say nothing about it either: they
exchange documents and keys. A binding invoker receives the whole document and
the key of the binding to run. An operation invoker identifies an operation by
name in the same document and forwards the document and the selected binding
key. A source puller receives the document and the key of the source to pull.
Locations, selectors and value adaptations have only the meaning their kind
gives them.

Support is per exact kind and per operation. The kind descriptor answers which
kinds an implementation reads and for which operations, named by their keys,
and describes each kind's source data and binding data; no published defining
document is required. A defining document is whatever written definition a
kind's publisher provides, if any. The project's kinds follow its
binding-specification publisher policy; other publishers choose their own.

Idempotence promises are stated in operation descriptions and the interface
prose. These unbound contracts carry no operation-level `idempotent` member.
Concrete bindings make their own OpenBindings `idempotent` claims. Correspondence asserts
the described capability; it does not verify behavior. Neither a description nor
an OpenBindings `idempotent` claim independently authorizes retries.

## Interfaces

Each interface lives in its own directory, with one file per version. The major.minor segment of the filename is the interface's **own contract version** (its `version` field), which is independent of the `openbindings` spec version the file targets: a brand-new contract starts at `0.1.json` even though it is written against spec 0.2.0, while a previously-published contract that takes a breaking change advances to `0.2.json` (see Immutability above).

Interface **names** carry no `openbindings.` prefix: the `name` field is a label, not an identifier, and an OBI carries no identity of its own (a contract is addressed by its canonical URL above). Operation **keys** are fully qualified as `openbindings.<interface>.<operation>` (for example `openbindings.binding-invoker.invokeBinding`); the rationale is in Authoring conventions.

- `software-descriptor/0.2.json` — base software descriptor contract. Defines the canonical `describe` operation and `SoftwareIdentity` schema for self-identifying software. Generic capability.
- `binding-invoker/0.1.json` — binding invoker contract. Defines `invokeBinding` and the `preflightBinding` preflight for components that invoke bindings whose sources' kinds they can act on. `invokeBinding` takes a whole OBI and the key of the binding to run, and is a typed bidirectional I/O operation: the caller streams `BindingInvokerInputFrame` messages in (`open`, `input`*, optional idempotent `close`) and the service streams `BindingInvokerOutputFrame` messages back (`output`/`input_closed`* terminated by `complete` or `error`). The frame protocol covers unary, server-streaming, client-streaming, and bidirectional bindings under one shape. (A new contract for spec 0.2.0, so its own version starts at 0.1; it supersedes the unrelated-by-shape `openbindings.binding-executor` 0.1.0.)
- `operation-invoker/0.1.json` — operation invoker contract. Builds on `binding-invoker`. For `invokeOperation`, a name identifies an operation in an OBI, or a binding key names a binding directly. The invoker requires a caller choice when several invocable bindings remain, then performs kind-governed binding invocation, naming the binding it selected. `preflightOperation` is the preflight. Both invokers use the same frame protocol.
- `source-puller/0.1.json` — source puller contract. Defines `pullSource` for components that read one source an OBI names, under the source's kind, and add what it offers as operations, schemas and bindings naming the source, such as an OpenAPI document read by an OpenAPI kind. A pull returns those additions with a report: what it added and which other additions each binding's data needs, whether an added binding reused an operation the document already had, each entry the source accounts for (its bindings, the schemas it offers that the document already has, the source entry itself) as current, stale (with a proposed replacement and the class of the change), unmatched or unassessed (the puller could not judge it), and what it left out and why. A complete pull is a named condition on that report that callers apply. Reading a result and discarding it is how a caller sees what a source offers.
- `kind-descriptor/0.1.json` — kind descriptor contract. Defines `listKinds`, `describeKind` and `checkSource` for components that read kinds: which kinds, for which operations (named by their keys), what each kind's source data and binding data look like, what its check does, and the entry a kind stands behind for a proposed source. It is how an application adds a source without knowing a kind's name or shape in advance, and the one place the question "which kinds does this implementation read" is answered.
- `document-store/0.1.json` — generic store of named JSON documents (`get`/`set`/`delete` over an opaque key and a whole JSON object, in the document-database sense). Generic capability; a runtime may use one to hold binding context, but the store knows nothing about context. (Replaces the spec-0.1.0 `context-store`, which baked the context meaning into the store.)
- `delegate-manager/0.1.json` — role-scoped Delegate Manager: discover application responsibilities and accepted interface values; enroll a complete OBI for explicit roles; list full registrations; express per-role preference; unregister by manager-assigned ID. Registration establishes candidacy, not trust, invocation, or provider selection.
- `token-provider/0.1.json` — token provider contract. Defines `mint`, `refresh`, `introspect`, and `revoke` for services that produce, examine, and end short-lived bearer tokens — an OAuth 2.0 token endpoint, a secrets vault, a cloud CLI, and a platform's token service can all carry these names. Tokens are the contract's subject matter, so the credentials and tokens acted on are ordinary operation inputs and outputs (see the authoring conventions), each marked secret; possession-based (acting on tokens the caller does not hold — by identifier, listing, administration — is outside the contract); bearer-shaped permanently, with non-bearer credential kinds reserved for a future sibling contract. (The ob CLI's token-provider pinning, once the flagship consumer, left its surface when the context document replaced well-known context fields.)

### Prior versions

Contracts published against spec **0.1.0** are **not carried in this repository.** They were published from `openbindings/spec` and remain immutably resolvable at that repository's `v0.1.0` tag, where they were published:

    https://raw.githubusercontent.com/openbindings/spec/v0.1.0/interfaces/openbindings.<name>/0.1.json

(for example `…/openbindings.context-store/0.1.json`). Copying them here would mint a second, never-published URL for a withdrawn contract, so it is deliberately not done. All six are superseded or withdrawn in spec 0.2.0; their lineage:

- `openbindings.binding-executor` → superseded by `binding-invoker` (a new, differently-shaped contract).
- `openbindings.context-store` → replaced by the generic `document-store`.
- `openbindings.host` → withdrawn; its invocation concerns moved into binding-invoker, whose context negotiation requires no particular storage or process architecture.
- `openbindings.http-client` → withdrawn (a generic HTTP capability with no consumer; the SDK's injectable `fetch` covers the browser case).
- `openbindings.interface-synthesizer` → retired; its job continues as `source-puller` (a new, differently-shaped contract, so its own version starts at 0.1). An unpublished `interface-synthesizer/0.2.json` draft existed in this repository and was withdrawn before launch.
- `openbindings.software-descriptor` → continued as the `0.2` file in the cohort above (same name, contract version advanced 0.1 → 0.2).

## Profiles and shared documents

Alongside the operation contracts above, the repository publishes **semantics profiles**: documented decision procedures the project's tooling implements, published so independent implementations can produce agreeing results. A profile is a README-only entry — it defines no operations, has no versioned `<version>.json` contract document and no canonical contract URL, and is not something an interface *corresponds to*; its conformance surface is prose plus a shared corpus under [`conformance/`](conformance/). Like the contracts, profiles are non-normative: the OpenBindings specification requires none of them, and conformance to a profile is claimed independently of every other layer. A **shared document** has the same standing and form: a vocabulary several contracts adopt by reference, written once, with its shapes copied into each adopting contract and kept identical by CI.

- `schema-comparison/` — the **Schema Comparison Profile** (identifier `OB-2020-12`, version 0.1): the JSON Schema comparison semantics behind interface compatibility checking (`check_interface` in the Rust SDK's `openbindings-schema-comparison` crate, `ob compat`) — normalization, the fail-closed profile boundary, directional input/output subsumption, and finding suppression. Corpus: [`conformance/comparison/`](conformance/comparison/).
- `context/` — the **context document** (version 0.1): what an invocation, a pull or a check may need beyond the operation's input, and how a kind asks for it. It defines the opaque context object an application provides, the `{message, schema}` challenge a kind returns when context is missing, and the `oauth2` annotation an application may act on. Adopted by binding-invoker, operation-invoker, source-puller and kind-descriptor (`checkSource`), each of which says how a challenge reaches its caller and what the attempt promises about effects. Corpus: [`conformance/context/`](conformance/context/).

## How these interfaces relate

They compose rather than overlap:

- **kind-descriptor** sits before authoring: it says which kinds an implementation reads and for which operations, describes each kind's two data shapes so an application can prompt for a source entry, and checks a proposed entry into the one the kind stands behind.
- **source-puller** sits at authoring time: it reads one source a document names, adds operations, schemas and bindings for what is not yet bound, and reports how the entries already there compare with the source.
- **binding-invoker** runs one named binding of a document. When required context is absent, it raises `CONTEXT_REQUIRED` before output or effects, carrying the **context** document's challenge. A surrounding runtime may acquire what the challenge's schema describes, may keep it in a **document-store** or elsewhere, and may start a new attempt. The interface requires no store or process architecture.
- **operation-invoker** builds on it. The caller supplies an OBI and a name identifying an operation or a key naming a binding directly. The invoker requires a caller choice when several invocable bindings remain, and performs kind-governed binding invocation. An implementation may compose an actual binding-invoker component or fuse the same semantics.
- **software-descriptor** is a universal add-on any of the above MAY also implement, so tooling can ask "what is this?" uniformly.
- **delegate-manager** manages by-value OBI registrations for explicit application-owned roles. A role advertises complete accepted interfaces; admission establishes correspondence for one whole alternative and refuses only on a contradiction its comparison establishes. The application owns eligibility, scoped configuration and selection. Registration does not authorize secret disclosure or enroll unrequested capabilities.
- **token-provider** is the supply half of the credential seam whose demand half lives in binding-invoker and operation-invoker: those contracts define how a runtime discovers that an invocation *needs* a credential (`CONTEXT_REQUIRED`, carrying the context document's challenge whose schema describes the credential); token-provider names the operations that *produce* one. Neither half references the other — the contract is adoptable by services that have never heard of the invoker pattern — but a runtime may compose them, turning one operation's outputs into other operations' prerequisites (an application acquiring a challenge's value from a token service does exactly this). Composition carries one non-negotiable rule, stated in the contract and its README: correspondence tells a runtime *which* operation on a provider mints, never *whether* to send it a credential — the recipient of a secret is always explicit caller configuration, never a key match, a delegate registration, or a discovery result.

This catalog defines an adoption convention. Offering a service for a
catalog role places it under that convention. A shared identifier outside
that scope suggests a possible match. Its spelling alone makes no claim.

Under this convention a service claims correspondence by giving the corresponding operation the contract operation's **key** as one of its own operation's identifiers — its key, or an `alias` alongside a different local key (see the spec's Operations section). Those keys are fully qualified (next section), so a single document can correspond to several of these interfaces at once without the adopted names colliding — a service that both invokes and pulls may carry `openbindings.binding-invoker.invokeBinding` and `openbindings.source-puller.pullSource` beside each other. The name is author-asserted; the spec attaches no verification or trust semantics to it.

Correspondence is **per-operation**. Each adopted key is its own claim, and every runtime consumer of correspondence — delegate resolution, operation invocation — matches one operation at a time. Carrying part of a contract is normal: an implementation that adopts only `openbindings.document-store.get` and `.set` is fully usable for those operations; nothing requires carrying a contract's remaining operations to use the ones you have. Checking a whole contract (`ob compat <candidate> <contract>`) is a separate, opt-in assertion that every operation is present and schema-compatible.

A correspondence is a **claim**. A consumer decides whether to rely on it and
whether to compare it with a reference interface. An inability to establish
compatibility is not evidence of incompatibility. Trust, admission and recovery
remain consumer policy; carrying a name does not compel a consumer to invoke it.

## Unsuccessful completion

An operation in these contracts either answers or completes unsuccessfully. Its
output schema describes every answer, an answer of "no" included: a check that
rejects a proposed source entry returns the rejection, with a message a person
can read, as ordinary output, and a pull or a check that needs context for its
source returns the challenge the same way. Unsuccessful completion means the
operation produced no answer. These contracts define no failure shape for it:
how it is carried belongs to whatever realizes the operation, as the binding's
kind defines, such as an exit status for a command or a status code for an HTTP
service. Through the project's invokers it is an `error` frame carrying
`InvocationError`, whose codes follow the registry below.

## Error-code registry

This section is the single home for the ownership rule governing every code
string an unsuccessful invocation completion can carry. Other documents cite
it; none restates it.

A code has **portable semantics only when a rule of one of three authorities
owns it**; every other string is an open implementation or extension
identifier that still communicates unsuccessful completion but carries only
locally documented meaning. The three authorities, in the order a reader
should check:

1. **[binding-invoker](binding-invoker/)** owns the codes its own mechanics
   require: `ERR_BINDING_NOT_FOUND` (the requested key names no binding in the
   supplied document), `CONTEXT_REQUIRED`, `ERR_CANCELLED`,
   `ERR_FRAME_PROTOCOL`, `ERR_TRANSPORT_CLOSED`, `ERR_REFUSED`,
   `ERR_EXECUTION_FAILED`. Its README defines each; the spellings are reserved
   and no other authority may redefine them.
2. **[operation-invoker](operation-invoker/)** owns the codes for identifying
   the operation and selecting a binding. These are
   `ERR_OPERATION_NOT_FOUND` and `ERR_BINDING_SELECTION_REQUIRED`. It also reports
   `ERR_BINDING_NOT_FOUND` with the broader meaning that binding-invoker's
   README acknowledges: an explicit or
   listed key names no binding of the operation, or no invocable binding
   remains among those allowed.
3. **A kind's definition**, whether written or code-defined, may define codes for bindings of that kind, with the same standing. No `openbindings.*` binding-specification
   candidate currently defines one; a specification that does so defines the
   code in its own text, and this registry gains a citation, not a copy.

Two generic spellings are deliberately **left open** by the owned set so that
kinds and implementations can use them without collision:
`ERR_PROTOCOL` (frame mechanics use the narrower `ERR_FRAME_PROTOCOL`) and
`ERR_VALIDATION_FAILED`.

Everything else an implementation emits is tier-three by definition.
Implementations document their own conventions, such as lifecycle misuse
(`ERR_ALREADY_CONSUMED`, `ERR_INPUT_CLOSED`, …), source and transport
diagnostics (`ERR_SOURCE_LOAD_FAILED`, `ERR_CONNECT_FAILED`, …),
local runtime failure (`ERR_RUNTIME`), and extensions such as `ERR_TIMEOUT`.
None of these is part of any contract here; an ordinary caller never needs to
interpret them to observe unsuccessful completion, and community convergence
around one is a reason to tighten an owning specification, not evidence of a
hidden portable meaning.

## Authoring conventions

These conventions apply to the interfaces published in this directory and are recommended (but not required) for any third party publishing shared interfaces.

### Published contract schemas are comparable

The interfaces in this repository keep their operation schemas within the
[`OB-2020-12` Schema Comparison Profile](schema-comparison/). The project uses this authoring policy within the interface catalog. OpenBindings
continues to use JSON Schema as specified. It makes the advertised workflow
— `ob compat <candidate> <contract>` — useful for the contracts this project
publishes instead of predictably returning `indeterminate`.

Conditional contract shapes are written as `oneOf` alternatives when that
preserves the requirement exactly; the profile answers indeterminate at a
non-identical position carrying `oneOf` on either side.
Constraints whose containment the profile cannot soundly decide, such as
regular-expression `pattern` or `uniqueItems`, are not added merely as validation
decoration. A checker limitation is not a reason to move an implementation policy
into operation prose. Additional value constraints need an independent interface
justification and a deliberate comparison-profile decision.
CI walks every named and inline operation schema and fails on an
outside-profile keyword.

### Operation keys are qualified `openbindings.<interface>.<operation>`

Every operation key in these interfaces is `openbindings.` followed by the interface name and the operation's short name: `openbindings.binding-invoker.invokeBinding`, `openbindings.document-store.get`, `openbindings.software-descriptor.describe`, and so on. The short name alone (`invokeBinding`, `get`) is used in prose for readability, but the qualified form is the operation's actual key and the name a corresponding document adopts.

The keys carry the `openbindings.` project prefix deliberately, and it does two things. **Uniqueness:** interface-qualification alone (`binding-invoker.invokeBinding`) prevents collisions *within* a single document — two interfaces that each defined a bare `describe` would otherwise collide — but it does not distinguish this project's `document-store` from another publisher's identically-named one, since a bare `document-store.get` from two authors is the same string. The project prefix makes the key globally unique, so `openbindings.document-store.get` never coincides with anyone else's. **Provenance:** an operation key travels apart from its document — adopted into another service's operation identifiers, written to a log, indexed by a registry — and once it has moved, the document's source URL no longer accompanies it. The prefix carries *who minted this contract, and where to find it* inline with the name, which a co-located URL cannot once the string has left home. This is the reverse-DNS bargain (Java packages, MIME `vnd.`): one convention buys uniqueness, attribution, and a discovery pointer, and it privileges no one — every publisher qualifies under its own token, so a third party would write `acme.document-store.get`. The prefix is still author-asserted; the spec attaches no trust semantics to it. The interface **name** carries no prefix because the name is only a label, not an identifier. The spec advises contract authors to choose operation names with a high likelihood of global uniqueness but prescribes no scheme; project-qualification is how this project meets that advice, and third parties may meet it however they like.

Schemas used as operation **outputs** (or nested inside output schemas) SHOULD NOT use `additionalProperties: false`. Published interfaces describe **minimum** requirements: implementations MUST provide at least the listed fields, but they MAY return additional fields beyond those described. Open output schemas allow these interfaces to evolve additively in future versions without breaking strict-compatibility consumers. The rule for names below applies to outputs too.

Schemas used as operation **inputs** MAY use `additionalProperties: false` when the interface wants to forbid unknown caller arguments (the typical RPC-style case). Closing an input catches typos in caller code. It does not make a later addition safe: an implementation of the older text refuses the new member, or ignores it if it does not check its input. So a published operation keeps its name through a change only if two things hold. Every call made by the older text still gets an answer and an effect that the older text allows. And an implementation that leaves the addition out or ignores it does not materially change what the caller intends. Otherwise the changed operation gets a new name. An optional member can therefore keep the name. A new required member, another unit or another effect cannot. For example, an optional `dryRun` on an operation that deletes needs a new name, because an implementation that ignores it deletes. A caller can rely on an optional member only where the implementation's own document names it.

Some interfaces that mirror externally-defined schemas (e.g., OIDC) may use strict field sets where the upstream contract requires them. A closed **wire-protocol enum** is also exempt: when an output schema is a fixed set of frame variants rather than an evolving data shape (as in `binding-invoker`'s `BindingInvokerOutputFrame`), `additionalProperties: false` on each variant is correct — an unknown frame property is a protocol violation, not a forward-compatible addition.

### Inputs are the operation's subject matter, not its prerequisites

An operation's input and output schemas carry what the operation is *about*.
What a concrete manifestation additionally requires to *perform* it —
authentication of the caller, deployment configuration — is a prerequisite
of that manifestation, not part of the operation's contract, and does not
appear in its schemas. How prerequisites are supplied belongs to other
layers: the binding's kind, and whatever machinery a
consuming runtime uses (the binding-invoker contract's context negotiation
is one such mechanism, not a layer of the model). An operation that lists
documents behind an authenticated surface takes no credential input: the
credential is that manifestation's prerequisite. An operation whose domain
**is** credentials — minting, describing, or ending tokens — takes them as
ordinary inputs and outputs, marked secret: `writeOnly` on a value the
caller sends, and a statement in the description of a value the operation
returns, which JSON Schema's `writeOnly` does not fit. The test:
write the operation as a plain function; its parameters are its inputs,
wherever a wire convention might carry them. The same value can be a
prerequisite to one operation and the subject of another. Routing an
operation's subject matter through a prerequisite channel couples the
abstract contract to one runtime's machinery and leaves the operand
invisible in the one place adopters and compatibility checks can see it.

### Schemas are intentionally self-contained per interface

Each interface in this directory is a self-contained document. Schemas are defined locally in each file rather than referenced across files via `$ref`, even when sibling interfaces use the same shape (e.g., `OpenBindingsInterface` appears in binding-invoker, operation-invoker, source-puller and delegate-manager).

The OpenBindings spec does not normatively define cross-document `$ref` resolution between these interface files. Self-containment means a tool can read and validate any one interface file without resolving external references.

Shared-named schemas across interface files SHOULD be byte-identical and should be kept in sync manually when changes are made. Drift across interfaces is a quality concern for the OpenBindings project, not a runtime concern for consumers (each interface is checked independently against an implementation).

## CI inputs

Install the pinned schema tools with `npm ci --prefix .github`; their executables
are in `.github/node_modules/.bin`. `bash .github/scripts/sync-schema.sh --check`
compares the vendored schema with its declared full specification revision.
Adopting a new revision updates the pin and schema together. Ordinary CI retains
contract, fixture and publication-state checks without project-wide dispatch.
