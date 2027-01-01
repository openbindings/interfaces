# Operation Invoker

[Read the 0.1 contract](0.1.json) · [All OpenBindings interfaces](../README.md#interfaces)

An operation invoker identifies an operation in a supplied OpenBindings interface document and selects a binding. The caller may also name a binding directly. The invoker then drives [binding invocation](../binding-invoker/).

This is a reusable invocation contract, not a requirement of OpenBindings. Conformance is claimed and versioned independently of OpenBindings conformance and of every kind definition.

The two invokers share one frame protocol.

## Running a binding vs invoking an operation

Both interfaces receive the document. The binding invoker runs the binding named by the caller. The operation invoker can resolve an operation key or alias and select a binding on the caller's behalf.

| | Binding invoker | Operation invoker |
|---|---|---|
| **Opens with** | `interface` + `binding` key | `interface` + `operation` name **or** `binding` key |
| **Identifies an operation by name?** | No: the key names one binding | Yes: an operation key or any of its aliases |
| **Selects a binding?** | No, it runs the one it is given | Yes (when addressed by operation name) |
| **Assess operation values?** | No assessment required | No assessment required |
| **Binding context** | Consumes supplied binding context and may challenge for missing requirements | Forwards supplied binding context and propagates binding challenges |

An explicit `binding` key bypasses selection.

The `interface` in the open frame is the document itself, carried inline, never a pointer into a store or registry. An interface that is stored nowhere (built mid-pipeline, held only in memory) invokes exactly like a published one.

Because the document is a value, the caller may construct a smaller document before sending it. Such a document must preserve which operation the name identifies, the binding choices, the schema reference environment (including anchors and dynamic scope), and the selected binding's data, the source it names and whatever those refer to. Removing apparently unused members alone does not prove this: the resulting document must be conformant and preserve the behavior the caller needs. This interface does not prescribe a generic document-slicing algorithm.

## Publication boundary

OpenBindings 0.2 names invocation and binding context and prescribes no
invocation pattern, context mechanism or format. These operations are one
voluntary pattern outside the core specification, offered for adoption under the
[publication boundary](../#publication-boundary). The document carrier is not a
conformance certificate. Admission of partially invalid documents, caching,
recovery and error precedence on malformed requests
are implementation policy. Operation identification follows OpenBindings §5.1.

## What an operation invoker does

The operation describes the following capability. These points describe the
caller-facing meaning, not a required execution pipeline:

1. **Identifies the operation.** An `operation` name identifies the operation whose key or alias it matches in the flat namespace (OpenBindings §5.1). A `binding` key names a specific binding whose `operation` gives the operation's key. In either case the operation's bindings are those whose `operation` holds that key.
2. **Resolves a binding** (operation-key case). The candidate set is the operation's bindings whose sources' kinds the invoker can act on. The contract follows caller policy and each binding's kind without inventing a ranking:
   - an explicit `binding` key is used directly;
   - when the caller supplies an ordered `selection`, the first listed binding the invoker can act on is used. The list passes over only what the invoker cannot act on, the one fact a caller may not know. Every listed key must name one of the operation's bindings, and the list never falls back to a binding it does not name: a key that names no binding of the operation, or a list with none the invoker can act on, fails with `ERR_BINDING_NOT_FOUND`;
   - without `binding` or `selection`, a sole invocable candidate is used;
   - zero candidates fail with `ERR_BINDING_NOT_FOUND`;
   - several candidates fail with `ERR_BINDING_SELECTION_REQUIRED`, whose data lists them.

   `preference`, `deprecated`, key order, and implementation registration order do not silently choose among alternatives. An application may apply any policy it owns, then express the result through an explicit binding or an ordered selection.
3. **Drives binding invocation.** Forward the document, selected key and supplied binding context. The binding applies kind-defined adaptation. Preserve frame order and value payloads. Relay unsuccessful terminals, context challenges and opaque application failure data unchanged.

## Assessing values separately

Invocation reports what happened during the exchange. It does not establish whether a value satisfies the operation's schema. The [author claims](https://github.com/openbindings/spec/blob/release/0.2/openbindings.md#53-bindings) still apply to each value. A caller can assess an input before sending it and each output as it arrives, using the operation's own schema environment. A failed check and an inability to decide are different findings. A missing schema makes no assertion.

An application can withhold an input or stop consuming outputs. A host can enforce its own admission policy. Neither decision changes the declared contract. A value outside the declared domain has no assurance of support. A binding can still refuse a value it cannot represent.

When the invoked operation is itself an invoker, its frames travel as ordinary values. The receiving endpoint still interprets those frames and their order. Delivering an inner error successfully does not turn the inner result into a success.

## Which binding was selected

The caller may not know which binding a name or a `selection` reaches, so the
invoker says. The first frame it emits once it has selected a binding carries
that binding's key as `binding`, whatever the frame is: an `output`, an
`input_closed`, the terminal frame, or a `CONTEXT_REQUIRED` error before any
output. No other frame carries it. An invocation that ends before a binding is
selected names none, for example when the name identifies no operation.
`preflightOperation` names the binding it selected the same way.

This is what lets a caller follow the [context document's](../context/) advice
and keep context by the exact source entry it was acquired for: the selected
binding names that source. To make the next attempt reach the same binding, the
caller sends its key as `binding`. When several bindings remain and the caller
chose none, `ERR_BINDING_SELECTION_REQUIRED` lists them, so the caller can choose
without reading the document's bindings itself.

## The frame exchange

`invokeOperation` exchanges the input and output frames declared in its schemas.
Their meanings match [binding invocation](../binding-invoker/#frame-exchange),
with the one addition that the first frame names the selected binding:
open introduces a request, input/output carry values, close/input_closed describe
input closure, and complete/error describe the terminal outcome. An output alone
does not establish success; a later failure does not retract delivered values.
No native handle, queue, polling model, cancellation race algorithm or disposal
mechanism is prescribed. A caller cancels as for [binding invocation](../binding-invoker/#cancelling),
by ending the exchange that carries the frames; there is no cancel frame. An interruption does not promise rollback.

## Context is forwarded, not reinterpreted

The operation invoker forwards the supplied binding context to the resolved binding invocation. A `CONTEXT_REQUIRED` challenge from that invocation that the implementation does not resolve propagates unchanged, on a frame that names the selected binding, so a caller can acquire what the challenge's schema describes and start a new operation attempt without learning protocol-specific details. The `error.data` member of that frame carries the `ContextChallenge` object, `{message, schema}`. Acquisition and deciding whether to make another attempt are caller policy; the [context document](../context/) defines the challenge.

The contract does not prescribe where acquisition runs, what triggers it, or whether context is stored. A monolithic runtime may compose selection, acquisition, and protocol invocation in one process; a distributed system may place them in separate services. The observable requirement is the same: the operation layer does not reinterpret binding-specific context and does not broaden the challenge's scope.

`CONTEXT_REQUIRED` is a negotiation signal, and its position is load-bearing: it arrives **before any `output` frame and before any observable operation side effect**, so a new attempt follows one that reported no operation output or effects. This does not claim that no protocol request was sent. A binding may re-challenge after supplied context proves unusable only while its governing rules can still prove that boundary; a native failure status is not sufficient evidence by itself. A necessary consequence is that context cannot be renegotiated **mid-stream**: once a streaming invocation has emitted outputs, a new requirement cannot surface as `CONTEXT_REQUIRED` on that same stream. An implementation may refresh expiring context internally; otherwise the invocation ends and a new one begins.

An invocation can supply operation inputs, receive operation outputs, and
optionally provide binding context for the selected binding. When supplied,
binding context is one opaque `context` object for that attempt. Its members
are whatever a challenge's schema described or the caller knows the source's
kind reads. This interface defines none. Relative to the selected operation,
the `interface`, `operation`, `binding` and `selection` members are invocation
controls. They tell the invoker which operation to identify and which binding
to run. Binding selection is the caller's instruction for one call, carried by
`binding` or `selection` in the invocation input. Controls are neither values
of the selected operation nor binding context. When the selected operation is
itself an invoker operation, the frames for the inner invocation, controls
included, are ordinary values of that operation, as
[Assessing values separately](#assessing-values-separately) describes.

## Operation-invoker-owned errors

This interface owns only the codes it needs to identify the operation and select a binding. It also reports binding invocation's `ERR_BINDING_NOT_FOUND` with a broader meaning. Their spellings and meanings are reserved:

| Code | Meaning |
|---|---|
| `ERR_OPERATION_NOT_FOUND` | The requested name identifies no operation. |
| `ERR_BINDING_NOT_FOUND` | The explicit binding, or a key in `selection`, names no binding of the operation, or no invocable binding remains among those allowed. Binding invocation owns this code for a key that names no binding in the document; this interface reports it with the broader meaning. |
| `ERR_BINDING_SELECTION_REQUIRED` | Multiple invocable bindings remain and the caller supplied neither `binding` nor `selection`. Its `data` is `{"candidates": [...]}`, the keys of the invocable bindings that remain, each once; their order carries no preference. |

Apart from `ERR_BINDING_SELECTION_REQUIRED`, these outcomes are code-only: this interface defines no `data` for them.
Binding-invoker-owned failures and failures owned by the source's kind, if any,
relay unchanged. Any other implementation code remains non-portable
under this interface; in particular, this list is not a general failure
vocabulary for bindings or protocols.

### preflightOperation

`preflightOperation` uses the same rules as invocation to identify the operation and select the binding. It preflights that binding under the [binding-invoker contract](../binding-invoker/README.md#preflightbinding). Its result names the selected binding as `binding` and carries that binding's answer, a `ContextChallenge` or `null`, as `challenge`:

```json
{"binding": "repeatText", "challenge": null}
```

If the name identifies no operation or the invoker cannot select a binding, preflight completes with the corresponding operation-invoker error code before the binding can answer. Preflight does not pin a later selection: an invocation is a separate attempt, and its first frame names the binding it selected.

## Capability boundary

Binding context retains its kind-defined meaning. Caller binding selection is not
replaced by a private ranking. The operation adds no generic value transform.
It describes the caller-facing exchange, not a required component topology,
copy strategy, context store, schema compiler or network implementation.

## Relationship to the binding invoker

Once the binding is known, the document and that binding's key drive binding invocation. An implementation may layer the two components or fuse them behind one service. The two contracts do not require a particular process architecture.

## Walkthrough: document addressing

Take the text document from the [binding-invocation walkthrough](../binding-invoker/#walkthrough-values-and-outcomes).
The opening payload carries that document as `interface`, together with one of
these addressing choices (shown here as payload fragments):

```json
{"operation": "repeat"}
```

```json
{"binding": "repeatText"}
```

```json
{"operation": "repeat", "selection": ["repeatText"]}
```

Use one choice per invocation. `binding` stands alone; `selection` accompanies
`operation`. The JSON interface includes complete opening frames, with the inline
OBI, in `invokeOperation.examples`. It does not require a document registry.

Each form resolves to `repeatText`, the one binding of `repeat`; the operation
and selection forms do so only if the invoker can act on `example.text@1`, the
kind of its source. The
invoker then forwards the document and the key `repeatText` to binding
invocation. The caller can exchange the `input`, `close`, `output` and terminal
values from that walkthrough; the first frame the invoker returns also names the
binding it selected:

```json
[
  {"kind": "output", "binding": "repeatText", "value": "Hello"},
  {"kind": "complete"}
]
```

Here `repeat` declares string input and output schemas. The caller can check
each string independently of sending or receiving it.

A missing binding choice, a context challenge, and an unsuccessful operation
outcome are different reported facts. The consumer chooses what to do with them;
these examples specify no automatic fallback or retry loop.
