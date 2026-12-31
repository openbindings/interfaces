# Source Puller

[Read the 0.1 contract](0.1.json) · [All OpenBindings interfaces](../README.md#interfaces)

Pull one source of an OpenBindings interface document into the document. The
result holds additions to the document and a report of what the pull added, how
the entries the source already accounts for compare, and what it left out. A
kind can have a written, private or code-only definition. The operation is
offered for voluntary adoption; the [publication boundary](../#publication-boundary)
applies. This description specifies neither a projection algorithm nor an SDK.

## The operation

`pullSource` takes a document and the key of one of its sources and returns
additions to that document, plus a report of the same call. The report shows
whether the result is a [complete pull](#complete-pull) or a partial pull with
explicit gaps. Disclosure does not turn an unsound binding into a faithful one.

One source per call, as `invokeBinding` takes one binding. Sources are
independent; a caller that wants several pulled calls once per source.

## Request

A request is `{interface, source, context?, keyPrefix?}`.

`interface` is the document to add to. A new document starts as a minimal
document plus the source to pull:

```json
{"openbindings": "0.2.0", "operations": {}, "sources": {"api": {"kind": "example.openapi@1", "data": {"...": "..."}}}}
```

The document carries its own specification version, and its name, version and
description unless the caller [leaves them out](#what-a-caller-may-leave-out).
`source` is the key of the `sources` entry to pull; a key that names no
`sources` entry fails the call.

`context` carries values the source's kind needs to read the source, as the
[context document](../context/) defines: an opaque object whose members a
challenge described. A pull that cannot proceed without a value it was not
given answers with that challenge in place of additions and a report:

```json
{"challenge": {"message": "The Admin API description needs an access token.", "schema": {"...": "..."}}}
```

The challenge is `{message, schema}` (the contract's `ContextChallenge`,
inside its `ContextChallengeResult`), and a later call carries the values the
schema described as `context`. It is the pull's own answer, not an unsuccessful
completion, because the source's context is part of the pull's input. When a
pull is reached through a binding, `CONTEXT_REQUIRED` from that invocation
means only that the service performing the pull needs context of its own,
which the invocation's own `context` carries. A pull performs none of the
source's operations and promises nothing about effects. Reading a source may
still run what its data names, such as starting a server to list its tools; a
kind whose pull does so says so in the [kind descriptor's](../kind-descriptor/)
`pull` disclosure, and an application asks before running it.

`keyPrefix`, when present, is a prefix the puller puts before every key the
pull adds, so that two sources offering the same names can both be pulled
into one document: under `"keyPrefix": "billing_"`, an offered `listItems`
arrives as `billing_listItems`. [Key prefix](#key-prefix) gives the rule. An
empty prefix fails the call.

## What the puller reads

The puller reads the source's data under the source's kind, and whatever that
data refers to as the kind defines. What the data means, whether the kind
reads something outside the document that the data names, and what it does
when it cannot, are the kind's definition alone. This interface exchanges
documents and keys and says nothing about it. A document that embeds a
description and a document that names one at a URL are both sources; which
forms a kind offers, and what each means, is the kind's.

Which existing bindings the source accounts for is read from the document:
those that name the pulled source. What each one binds is read from its data,
as the kind defines. Only bindings naming the pulled source take part.

## What a caller may leave out

The puller sees everything in `interface`. A caller may send a copy of its
document without the parts a pull has no use for. It may leave out:

- the document's `name`, `version`, `description` and `dependencies`;
- a source that is not the pulled one and that no binding names;
- in the pulled source, everything except `kind` and `data`;
- in every other source, everything except `kind`;
- in a binding that names the pulled source, everything except `operation`,
  `source` and `data`;
- in every other binding, everything except `operation` and `source`;
- in an operation, everything except `aliases`, `input` and `output`;
- members prefixed `x-` in the document and in these entries.

An entry that stays and is given as a native reference (`$ref`) stays as it is
(OpenBindings §7.6), and so does every target of a native reference
in the copy. The copy is itself a valid document.

Everything else stays as it is. The pull compares what the source offers with
the operations and schemas of the document and gives no key that is taken. So
the keys of all operations, schemas and bindings stay, also of those that have
nothing to do with the source, and each schema stays whole, with its
annotations.

The request does not say that something was left out, so a puller never takes a
missing part for one the author's document does not have. It reports and
proposes nothing about the parts listed here.

The kind defines how to read references in source and binding data. A target
present in the copy remains available under those rules, even if it could
have been left out. If resolving a reference requires an absent part that
the caller may leave out, the puller cannot resolve it from this copy. In
that case
the item
is `omitted` as `implementation-unsupported`, and an entry already there is
`unassessed`. Additions and report then hold for the caller's whole document
too, and the caller inserts the additions there.

Leaving parts out reduces what is sent. It does not make a document safe to
show. The puller still sees:

- the pulled source's data, with any address or credential in it, the data of
  its bindings, and the request's `context`;
- the keys and aliases of all operations, and every `input`, `output` and
  schema with its descriptions, examples, defaults and `$id` addresses;
- the key of every binding, and which operation and source it joins;
- the key and kind of every other source that a binding names;
- whatever stays because it is a reference or something refers to it.

## Additions

Unless the pull answers with a challenge, the result is `{additions, report}`. `additions` holds new `operations`,
`schemas` and `bindings` entries; each map is optional. Every added key is new
to the corresponding map of the input document, and every added operation key
is also new to its operation identifier namespace, which holds operation keys
and aliases. Every added binding names the pulled source. Inserting the
additions into the input document gives the pulled document. A binding whose
added entry says `reused` is inserted only if the author chose it, also when a
caller takes the whole result.

A pull adds bindings for what the source offers that no `current`, `stale`
or `unassessed` binding of that source already binds. It never adds a second
binding for something already bound: a stale binding gets a proposal, and an
unassessed one is left as it is, never duplicated.

An added binding realizes an added operation, with one exception. When one of
an offered operation's identifiers, its key or one of its aliases, already
identifies an operation of the document, as its key or one of its aliases (an
alias identifies an operation exactly as its key does, OpenBindings §5.1), the puller
compares the offered `input`
and `output` with the existing operation's. Equal under the
[schema-comparison profile's](../schema-comparison/) identical mode with the
[reference rule below](#schema-comparisons), the added
binding realizes the existing operation, naming its own key, and its report
entry says `reused`: one operation, several bindings, arrived at by pulling
several sources. Different, the item is `omitted` as a `conflict` and the
author decides, and so it is when the offered operation's identifiers identify
two different operations of the document. A comparison that cannot finish (an unguarded cycle, a merge through a cycle, or a reference
it cannot resolve) decides neither: the item is
`omitted` as `implementation-unsupported`, and an entry already there whose
comparison cannot finish is `unassessed`. The author decides a conflict: bind the source to the existing operation by hand, adapting in
binding data as the kind defines, or add it under another key. The comparison
is the puller's and is the same for every kind; the kind projects from its
source alone and reads nothing in the document to choose a name or a shape.

Added schemas and binding data may refer to entries already in the input
document and to other additions. Each kind defines how its data refers to them.
An addition never claims the author's shape: an item that needs a `schemas`
entry, or another operation's `input` or `output`, that the document holds
with another shape than the source's is `omitted` as a `conflict` too, and so
is an item whose additions would declare again an identifier the document
declares, a `$id` or a plain name (OpenBindings §7.2). An addition may exist only for a
proposal, realized by no added binding.

Added bindings claim faithful invocation paths under their source's kind in
the observed source state. For a `reused` one, that it does what the author's
operation says is not part of this claim. The author makes it by inserting the
binding. Runtime context, configuration and host
availability are separate concerns.

Operation grouping, naming, aliases, schema projection and reference management
are projection choices under the rules of OpenBindings and the kind. The
contract leaves the mapping from offered features to operations, reference
inlining and byte ordering to the implementation. Authentication and generic
transforms remain outside this interface.

A pull changes neither the input document nor the source, and performs none of
the source's operations. Idempotency concerns intended effects; it does not
require identical bytes, ordering, internal reports, caches or naming
algorithms across implementations.

## Key prefix

A request's `keyPrefix` goes before every key the pull adds. Each added
operation, schema and binding key is the prefix followed by the key the kind
projects from the source, and every reference to such a key in what the pull
writes, binding data included, spells the prefixed key. Only the kind can read
binding data, so only the puller can make that change there.

The prefix applies before anything is compared, so every rule of this
interface judges an offered item under its prefixed key: the identity check
and the conflict rules [above](#additions), the `existing` entries for schemas
the source offers, and the labels in the report. Under the prefix `billing_`,
an offered `listItems` is compared with a document's `billing_listItems`, never
with its `listItems`. A pull never renames a key the document already has, and
added keys are new to their maps and to the operation identifier namespace, as
they are without a prefix.

The prefix changes keys alone. An offered operation's aliases are unchanged: an
alias is a name the operation claims, often a published one (OpenBindings
§5.1), and a prefix would change the claim. The `$id`s and plain names inside
an added schema are unchanged too; they are the schema's own.

The prefix arrives on the request. The kind still reads nothing in the document
to choose a name or a shape, and how a caller keeps a source's prefix between
pulls is the caller's own. A caller that pulls the same source again passes the
same prefix, so the entries it added are judged under the same keys.

A key is any nonempty string (OBI-04), so a prefix is one too, such as
`"billing."` or `"billing/"`. No character in it separates anything. An empty
prefix fails the call. To add no prefix, leave the member out.

## Report

The report is `{exhaustive, limitation?, added, existing?, omitted?}`. It is
evidence offered by the producer, not verification of its claim.

`exhaustive` is true when the puller read the whole source. When it is false,
`limitation` (`{code, message, details?}`) explains what may be missing and
why; an exhaustive report carries none.

### Reading labels

The following convention applies to input locations in an omitted entry's
`existing`, `alsoIdentifies` and `through`, and an existing entry's
`references`. Each location is a JSON Pointer with its first slash omitted.
Encode a tilde in a key as `~0` and a slash as `~1`, in that order. Percent
signs remain literal. Split into tokens before decoding them. Reject
malformed escapes and unexpected path segments.

| Location | Meaning |
| --- | --- |
| `operations/a/input` | The input of operation `a` |
| `operations/a~1input` | The operation named `a/input` |
| `operations/a~01input` | The operation named `a~1input` |
| `schemas/a%2Fb` | The schema named `a%2Fb` |

Ordinary key fields carry the literal key. Entry-only labels in `item` and
`uses` carry the literal key after the first slash. All these spellings agree
for keys admitted by the earlier ASCII name grammar. Use a puller that
supports this convention when a key contains a slash or tilde.

### Schema comparisons

The comparisons for reuse and for existing entries use the same reference
rule. A reference spelled the same on both sides counts as the same when its
target is something the source offers that the offered item's own additions
or this report account for: a `schemas` entry in those additions or listed in
`existing`, or the whole `input` or `output` of an operation in those additions
or realized by a binding listed in `added` or `existing`. A target inside an
entry or slot does not count merely because the containing entry or slot is
accounted for. A change behind such a reference is reported once, at its
target's own entry. The comparison keeps each such reference as a leaf, equal to one
spelled the same, and applies every other normalization of the profile; the
reference's siblings, and an `allOf` that holds it, are kept unmerged, as the
profile keeps a merge it cannot make. Any other reference is followed. The
conflict rule for an item that needs an existing entry with another shape
still applies when that entry is accounted for.

### Added

`added` has one entry for each added binding, and each appears exactly once:

```json
{"binding": "getUser.api", "operation": "getUser", "uses": ["schemas/ApiError"]}
```

- `binding` is the key of the added binding.
- `operation` is the key of the operation the binding realizes: an added
  operation, or an existing one when `reused` is present.
- `reused`, when present, is `true`: `operation` names an operation that the
  document already has. Its name and schemas agree with what the source offers,
  which does not show that both do the same. Whoever applies the result
  inserts such a binding only if the author chose it. That name and schemas
  agree is no such choice.
- `uses` names each other addition the binding's data needs, as `<map>/<key>`
  labels: `schemas/ApiError`, `operations/getUser`, `bindings/getUser.api`. Only
  the kind can read binding data, so a need held there is one a reader could
  not find. A schema reference shows its own target, so `uses` leaves it out:
  here the data names `ApiError`, and if `getUser`'s output refers to `User` and
  `User` to `Address`, neither is listed.
  [Using the result](#using-the-result) says how a caller keeps an entry.
- `lossy` (`[{reasonCode, message, details?}]`) discloses each loss of
  fidelity, such as an approximated schema; an addition that lost fidelity
  twice lists both. The addition is still an added path; the losses mark what
  it does not represent exactly.
- `notices` (`[{code, message, details?}]`), when present, lists one or more
  facts about the source that bear on the added binding.

### Existing

`existing` has one entry for each entry of the input document that the pulled
source accounts for: each binding naming the source, each schema the source
offers under a key the document already has, and, when the kind has something
to report about it, the source entry itself. Exactly one of `binding`,
`schema` or `source` names the entry, and each entry is
`{status, change?, proposal?, ...}`:

| Status | Meaning |
| --- | --- |
| `current` | The puller would write the entry unchanged. This does not show that the source's descriptions are unchanged. |
| `stale` | The entry still corresponds to something the source offers, but the puller would write it differently now. The entry carries a `proposal` and a `change`. |
| `unmatched` | Nothing the puller read and would write corresponds to the entry any more. When `exhaustive` is false, it may correspond to something unread. Optional `reasonCode`, `message` and `details` say why. |
| `unassessed` | The entry corresponds to something the source offers, but the puller could not judge it, as when it cannot represent that item. `reasonCode` and `message` say why. |

"Unchanged" is judged as the [schema-comparison profile's](../schema-comparison/)
identical mode compares schemas, with the [reference rule above](#schema-comparisons),
so a difference only in what the profile strips as annotations (a description,
a default, a format) never makes an entry stale: annotations are the author's.
An entry that differs only through a target the report does not account for
is `unassessed`, since nothing the puller would write at the entry carries the
change. Binding data and source data compare as JSON values.

Only an `unassessed` entry may carry `judgedPartsCurrent`. When present, it is
`true`. The puller found every part it judged current, and only the parts it
cannot judge remain uncertain. Absence gives no such assurance. The kind's
`reasonCode` and `message` still say why the entry is `unassessed`. The pull
remains incomplete. Callers decide what a result must satisfy.

`notices`, when present, lists one or more facts about the source that bear
on an added or existing entry. Any existing status may carry notices, including
`current`. Each notice has the kind's stable namespaced `code`, a nonempty
`message` stating the source fact, and optional `details` holding kind-specific
evidence. A notice changes
no status, proposal, completeness or authored field. For example, when the
source marks a bound target deprecated, the binding's entry can report that
fact. The `deprecated` fields on the operation and binding express the
author's own recommendation (OpenBindings §5.1 and §5.3). A `current` entry
carries no `reasonCode`, `message` or `details` of its own.

`references`, on a binding's entry, lists what its data refers to in the input
document, as labels, `schemas/<key>`, or `operations/<key>/input` or `/output`,
and is absent when it refers to nothing there. Only the kind can see inside
binding data, so this is how a reader learns that a change to such an entry
reaches the binding, though the binding itself still reads `current`. A label
names the whole entry or `input` or `output`, so a change anywhere in it reaches
the binding, whatever part its data uses. What those entries refer to in turn
shows in the document, so a reader follows their schema references and the list
leaves them out.

A proposal carries only what the kind owns. For a binding it is
`{data?, input?, output?, remove?, uses?}`: `data` is the binding data the
puller would write, `input` and `output` are the schemas it would write for the
operation the binding realizes, each appearing where the puller would write it
differently, `remove` names what it would no longer write (`data`, `input` or
`output`, each at most once and never also carried), at least one of the four
appears, and `uses` names the additions the proposed `data` needs. The
operation's `description`, and the binding's `preference` and `idempotent`
(OpenBindings §5.3), are the author's and are never in a proposal, so applying one
cannot touch them. For a schema the proposal is `{schema}`: the schema the
puller would write. For the source it is `{data}` or `{remove: ["data"]}`, and
only a kind whose definition lets it refresh its own source data ever proposes
one; the interface takes no stance on what a kind's data means.

`change` is the kind's judgment of the proposal's effect on a caller of the
affected operation: `breaking` (a caller that satisfied the old input or relied
on the old output may fail), `dangerous` (a caller may fail depending on how it
was written) or `non-breaking` (no caller is affected). A kind that cannot
classify a change says `dangerous`. A `non-breaking` proposal that carries
only an operation's `input` or `output` leaves the existing binding realizing
its operation as defined in OpenBindings §5.3, so the author may decline it
without breaking the binding's claim; the entry stays `stale`, and the drift
stays reported. A proposal of binding or source data says the kind would now
write the data differently, and the existing data may no longer reach what the
source offers, whatever its `change`. For a schema several operations reach, as
the input of one and the output of another, the label is the most severe
across them. The label lets an agent or a policy decide without diffing
schemas itself; it is not an instruction to apply.

A caller applies a proposal by copying what it carries onto the existing
entry, removing what its `remove` names, and inserting the additions it needs:
what its `uses` names and what its schemas reach, followed as
[Using the result](#using-the-result) describes. An endpoint that stops
returning a body is a stale binding whose proposal is `{"remove": ["output"]}`, a `breaking` change.

### Omitted

`omitted` reports what the source offers that the pull did not represent. Each
entry is `{status, reasonCode, message, rule?, item?, existing?, alsoIdentifies?, offered?,
identifier?, through?, details?}`:

| Status | Meaning |
| --- | --- |
| `excluded` | Left out under a kind-defined rule, identified by `rule`. |
| `invalid` | A malformed or contradictory part of the source. |
| `implementation-unsupported` | Something the kind admits that this implementation did not represent. |
| `conflict` | The item needs something the document already holds with another shape: an operation that one of its identifiers identifies whose input or output differ from the item's, or two operations its identifiers identify at once, a `schemas` entry under the key the item refers to, another operation's input or output the item refers to, or an identifier, a `$id` or a plain name, that its additions would declare again. The author decides. |

- `item` labels the item left out as `<map>/<key>`, the way `uses` labels an
  addition: `operations/<key>` with the key the source offers, or
  `schemas/<key>`, each with the request's `keyPrefix` before the key when
  there is one. It is present whenever the omitted part has a key.
- `existing`, on a conflict and required there, labels what the document
  holds that differs: `operations/<key>` by the operation's own key, even when
  the item offers it under an alias, or `schemas/<key>`. For a conflict over an
  identifier it labels the place that declares it: `schemas/<key>`,
  `operations/<key>/input` or `operations/<key>/output`. When the item's
  identifiers identify several operations it labels the first of them, in the
  order of the identifiers, the item's key and then its aliases.
- `alsoIdentifies`, on such a conflict and present exactly then, lists each
  operation beyond `existing`, as `operations/<key>` by its own key, in that
  order, so a reader can see which operations the item's key and aliases identify.
- On any other status, an operation item whose identifiers identify an
  operation of the document carries `existing`, and `alsoIdentifies` when they
  identify several, so a reader can tell what the omission touches.
- `offered`, on a conflict and required there, is the item's version of what
  `existing` labels: for an operation, an object carrying the offered `input`
  and `output`, each absent where the item offers none, and the offered
  `aliases`, absent when it offers none; for a `schemas` entry,
  the schema the item needs under that key; for a conflict over an identifier,
  the schema in the item's additions that would declare it.
- `through`, on a conflict, names what `existing` and `offered` differ
  through when the two read the same: `schemas/<key>` for a `schemas` entry,
  `operations/<key>/input` or `operations/<key>/output` for another
  operation's input or output.
- `identifier`, on a conflict over an identifier, is the `$id` or plain name
  the item's additions would declare again; `existing` then labels the entry
  that declares it.

An implementation gap is not a kind exclusion: an implementation's restriction
of a kind defined elsewhere is `implementation-unsupported`. `details`
describes the omitted item further but is not an address; no request names an
item by it.

These meanings constrain the claim, not how it is computed. Consumers choose
how to assess evidence or handle inconsistent results. Comparing details across
producers is meaningful only where the kind defines it.

## Complete pull

A complete pull is a condition on the report, not a separate operation or
field. A result meets it when `exhaustive` is true, no `omitted` entry is
`implementation-unsupported` and no `existing` entry is `unassessed`. The
pulled document then binds everything the kind admits from the source, apart
from what the author has to decide.

Kind-defined exclusions, invalid parts, conflicts and lossy additions do not
prevent a complete pull. The kind's own rule leaves an excluded item out, an
invalid part is not upstream-valid, a conflict is the author's call, and a
lossy addition is an added path whose loss is disclosed.

Callers decide what a result must satisfy. A caller can apply this condition,
also require no `omitted` entry and no `lossy` addition, or apply its own
policy to the report. A result that falls short of one caller's requirement is
still a pull result with explicit gaps, which another caller may use.

## Using the result

Inspection is a pull whose result is read and discarded. A caller that only
wants to know what a source offers reads the report and inserts nothing.

To bind only some of the result, a caller keeps the chosen `added` entries and
discards the rest. Keeping an entry inserts its binding, its operation when that
operation is added, and what its `uses` names. Whatever is inserted brings in
what it needs in turn: each addition a schema reference reaches and, for an
added binding, its own operation and `uses`. The caller repeats this until
nothing new comes in.

An added binding whose entry says `reused` is inserted only if the author chose
it, also when a caller takes the whole result or another entry's `uses` names
it. An entry or a proposal that needs a binding the author did not choose is
left out too, and the caller says so.

Pulling into a document that already names the source reads as a drift report,
from `existing` and `added`:

- A `current` entry is one the document already has, as the puller would write
  it.
- A `stale` entry is one the document already has, with a proposal for how the
  puller would write it now and the class of the change.
- An `unmatched` entry is a binding that binds nothing the source offers now,
  such as a removed target, or a renamed one the kind cannot follow.
- An `unassessed` entry is one the puller could not judge; the source still
  offers what it corresponds to, so it is no reason to remove the entry.
- An added binding is something the source offers that the document does not
  yet bind.

Applying a proposal and removing an unmatched binding are the caller's edits.
Editing an added or existing entry creates a new author claim. The report
describes the pull's observation and does not certify later edits or live
drift.

## Walkthrough: text tools

This example defines an illustrative kind, `example.text@1`, with two targets:
`echo` returns its input string; `length` counts its Unicode code points. A
source of this kind carries no data, since the kind's inventory is fixed, and
binding data names a target. These choices belong only to this example.

### A new document

The request starts from a minimal document that carries the interface's name
and the source:

```json
{
  "interface": {
    "openbindings": "0.2.0",
    "name": "Text tools",
    "operations": {},
    "sources": {"text": {"kind": "example.text@1"}}
  },
  "source": "text"
}
```

A puller that represents both targets returns:

```json
{
  "additions": {
    "operations": {
      "repeat": {
        "description": "Return the input string.",
        "input": {"type": "string"},
        "output": {"type": "string"}
      },
      "count": {
        "description": "Count Unicode code points in the input string.",
        "input": {"type": "string"},
        "output": {"type": "integer", "minimum": 0}
      }
    },
    "bindings": {
      "repeatText": {"operation": "repeat", "source": "text", "data": "echo"},
      "countText": {"operation": "count", "source": "text", "data": "length"}
    }
  },
  "report": {
    "exhaustive": true,
    "added": [
      {"binding": "repeatText", "operation": "repeat"},
      {"binding": "countText", "operation": "count"}
    ]
  }
}
```

The report is exhaustive and omits nothing, so the result is a complete pull.
Neither entry has `uses`, because neither binding's data needs another
addition. The added keys are example choices, not a naming algorithm required
by this interface. Inserting the additions gives the pulled document:

```json
{
  "openbindings": "0.2.0",
  "name": "Text tools",
  "operations": {
    "repeat": {
      "description": "Return the input string.",
      "input": {"type": "string"},
      "output": {"type": "string"}
    },
    "count": {
      "description": "Count Unicode code points in the input string.",
      "input": {"type": "string"},
      "output": {"type": "integer", "minimum": 0}
    }
  },
  "sources": {"text": {"kind": "example.text@1"}},
  "bindings": {
    "repeatText": {"operation": "repeat", "source": "text", "data": "echo"},
    "countText": {"operation": "count", "source": "text", "data": "length"}
  }
}
```

A caller that wants only `echo` keeps the `repeatText` entry: it inserts
`repeatText` and `repeat` and discards `countText` and `count`. The JSON
interface carries this request and result as `pullSource.examples.textTools`.

### A partial result

A puller that represents only `echo`, and cannot confirm that the kind offers
no further targets, answers the same request by adding only `repeat` and
`repeatText`, with this report:

```json
{
  "exhaustive": false,
  "limitation": {
    "code": "example.inventory-unconfirmed",
    "message": "This puller cannot confirm the kind's full target list, so further targets may exist."
  },
  "added": [
    {"binding": "repeatText", "operation": "repeat"}
  ],
  "omitted": [
    {
      "status": "implementation-unsupported",
      "reasonCode": "example.length-unavailable",
      "message": "This puller does not generate the length target.",
      "details": {"target": "length"}
    }
  ]
}
```

The non-exhaustive report and the `implementation-unsupported` omission each
mean the result is not a complete pull. The omission's `details` describe the
target; they are not an address. Had a rule of the kind excluded `length`, that
omission would instead be `excluded` with its `rule`, and an exhaustive report
would then be a complete pull. The complete response appears in
`pullSource.examples.partialTextTools`.

### An existing document

This document binds `echo` as `repeatText`. It also has a binding `shoutText`
whose data, `"shout"`, names a target the kind does not offer:

```json
{
  "openbindings": "0.2.0",
  "name": "Text tools",
  "operations": {
    "repeat": {
      "description": "Return the input string.",
      "input": {"type": "string"},
      "output": {"type": "string"}
    },
    "shout": {
      "description": "Return the input string in upper case.",
      "input": {"type": "string"},
      "output": {"type": "string"}
    }
  },
  "sources": {"text": {"kind": "example.text@1"}},
  "bindings": {
    "repeatText": {"operation": "repeat", "source": "text", "data": "echo"},
    "shoutText": {"operation": "shout", "source": "text", "data": "shout"}
  }
}
```

Pulling `text` into it adds only `length`:

```json
{
  "additions": {
    "operations": {
      "count": {
        "description": "Count Unicode code points in the input string.",
        "input": {"type": "string"},
        "output": {"type": "integer", "minimum": 0}
      }
    },
    "bindings": {
      "countText": {"operation": "count", "source": "text", "data": "length"}
    }
  },
  "report": {
    "exhaustive": true,
    "added": [
      {"binding": "countText", "operation": "count"}
    ],
    "existing": [
      {
        "binding": "repeatText",
        "status": "current",
        "notices": [
          {"code": "example.target-deprecated", "message": "The source marks the echo target deprecated."}
        ]
      },
      {
        "binding": "shoutText",
        "status": "unmatched",
        "reasonCode": "example.unknown-target",
        "message": "The kind offers no shout target."
      }
    ]
  }
}
```

`repeatText` is `current`, so nothing is added for `echo`. Its notice reports
the source's deprecation of that target. `shoutText` is
`unmatched`; keeping, changing or removing it is the caller's decision. The
result is a complete pull. The JSON interface carries this request and result
as `pullSource.examples.existingTextTools`.

### A stale binding

Suppose a document binding both targets declared no output schema for
`repeat`:

```json
{"description": "Return the input string.", "input": {"type": "string"}}
```

A puller that would write `repeat` with its output schema reports `repeatText`
as stale, with a proposal carrying only the output and the kind's judgment of
the change:

```json
{
  "binding": "repeatText",
  "status": "stale",
  "change": "non-breaking",
  "message": "The operation declares no output schema; the kind would declare a string.",
  "proposal": {"output": {"type": "string"}}
}
```

The binding data is unchanged, so the proposal has no `data`, and no data needs
an addition, so it has no `uses`. Nothing is added for `echo`. To apply, the
caller copies the proposed output onto `repeat`. Had the document declared an
output the kind would no longer declare, the proposal would instead be
`{"remove": ["output"]}`, and the caller would delete `repeat`'s output. The complete response, with
`countText` current beside it, appears in `pullSource.examples.staleTextTools`.

### A reused operation

A document whose `repeat` is already realized through another source of the
same kind, `legacy`, gains a second source `text`. Pulling `text` offers
`repeat` with the same input and output as the existing operation, so the pull
binds `text` to it and says so, adding no second operation. The author still has
to choose `repeatText` before it is inserted. `count` is new:

```json
{
  "exhaustive": true,
  "added": [
    {"binding": "repeatText", "operation": "repeat", "reused": true},
    {"binding": "countText", "operation": "count"}
  ]
}
```

Had the offered `repeat` differed in shape, the entry would instead be
`omitted` as a `conflict`, and the author would bind `text` to `repeat` by hand
or add it under another key. The complete response appears in
`pullSource.examples.reusedTextTools`.

### A second source under a prefix

This document already has a `count` operation of its own, realized through a
source `words` of another illustrative kind, which counts words and returns an
object:

```json
{
  "openbindings": "0.2.0",
  "name": "Text tools",
  "operations": {
    "count": {
      "description": "Count the words in the input string.",
      "input": {"type": "string"},
      "output": {"type": "object", "properties": {"words": {"type": "integer", "minimum": 0}}, "required": ["words"]}
    }
  },
  "sources": {"words": {"kind": "example.words@1"}, "text": {"kind": "example.text@1"}},
  "bindings": {"countWords": {"operation": "count", "source": "words", "data": "words"}}
}
```

Pulling `text` into it as before would add `repeat` but omit the offered
`count` as a `conflict`, because its output, an integer, differs from the
document's. A request that carries `"keyPrefix": "text_"` brings both in under
keys of their own:

```json
{
  "additions": {
    "operations": {
      "text_repeat": {
        "description": "Return the input string.",
        "input": {"type": "string"},
        "output": {"type": "string"}
      },
      "text_count": {
        "description": "Count Unicode code points in the input string.",
        "input": {"type": "string"},
        "output": {"type": "integer", "minimum": 0}
      }
    },
    "bindings": {
      "text_repeatText": {"operation": "text_repeat", "source": "text", "data": "echo"},
      "text_countText": {"operation": "text_count", "source": "text", "data": "length"}
    }
  },
  "report": {
    "exhaustive": true,
    "added": [
      {"binding": "text_repeatText", "operation": "text_repeat"},
      {"binding": "text_countText", "operation": "text_count"}
    ]
  }
}
```

The identity check met `text_count`, not `count`, so nothing conflicts, and
the document's `count` keeps its key. Each added binding names its operation
by the prefixed key. The binding data names the kind's targets, not keys, so
it is unchanged; had the kind added schemas, they and the references to them
would carry `text_` too. The complete response appears in
`pullSource.examples.prefixedTextTools`.

### A source behind sign-in

Pulling a source whose description the kind can read only with an access
token, such as
`{"kind": "example.openapi@1", "data": {"origin": "https://admin.example.com/openapi.json"}}`,
without context returns a challenge and nothing else. The caller acquires the
token, then pulls again with `"context": {"accessToken": "..."}`. The complete response appears in
`pullSource.examples.contextChallenge`.

These are values exchanged with an implementation that adopts the operation.
The published interface URL describes the operation; it is not an invocation
endpoint and does not choose a provider or transport.

## Adopting the operation

An implementation offering `pullSource` can use
`openbindings.source-puller.pullSource` as its operation key or alias. It
describes compatible input and output shapes and supplies its own binding. For
example, a local operation named `pull` can carry:

```json
{"aliases": ["openbindings.source-puller.pullSource"]}
```

This fragment declares an alias. Under the catalog's adoption convention,
the shared name carries a correspondence claim. Behavior needs independent
verification. Which
kinds an implementation can pull is not queryable through this interface.
