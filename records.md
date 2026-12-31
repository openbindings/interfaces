# Argument and result records

[Authoring guidance](README.md#authoring-conventions) for the current unbound interfaces. This inventory describes the existing schemas. It introduces no additional validation rule.

| Operations | Argument | Result |
| --- | --- | --- |
| Binding Invoker and Operation Invoker, invokeBinding and invokeOperation | Closed frame variants | Closed frame variants so the protocol can detect an unexpected field. The value in a frame follows the invoked operation. |
| preflightBinding | Closed request | A precise ContextChallenge or null. Preserve the shared challenge shape. |
| preflightOperation | Closed request with alternative addresses | Open result around the selected outcome. A nested challenge keeps the shared shape. |
| Document Store, get | Closed request | An open Document or null. |
| Document Store, set and delete | Closed request | The value null conveys no extra record. |
| Kind Descriptor, listKinds | No input schema | Array of open summaries. |
| describeKind and checkSource | Closed requests | Open description, source entry, rejection or challenge result as applicable. Preserve the exact source data and the kinds' rules inside them. |
| Software Descriptor, describe | No input schema | Open identity. |
| Source Puller, pullSource | Closed request | Open pull or challenge result. Preserve the document and report semantics inside it. |
| Token Provider, mint, refresh and introspect | Closed requests | Open Token or TokenInfo. |
| Token Provider, revoke | Closed request | The value null. |

Do not apply record defaults recursively to an OBI, a JSON Schema, a map of user keys or a payload controlled by an upstream protocol. Preserve the contract of the value being carried. A missing input schema alone imposes no new restriction on callers.

## A store and its mailer

A store declares two uses of sendMail, one for order receipts and one for a nightly digest. Its public checkout operation does not reveal which uses run during a request. A customer cannot infer authority to change either.

* **Composition.** A developer replaces the mail binding with a simulator in a copy of the OBI. Code executing that copy can use the simulator. This leaves the hosted checkout service unchanged.
* **Selection.** If the copy lists two mail bindings, a caller can choose one for a direct mail invocation. Adding it alone selects neither.
* **Offering.** An administrator sends an OBI to a willing host for evaluation. Receipt or acceptance of that offer alone says nothing about deployment.
* **Injection.** The host authorizes a test job to use the simulator for the nightly digest only. Receipts keep their existing supplier.
* **Administration.** An authorized operator uses the host's own controls to inspect or withdraw that choice. A supplier log can establish whether a particular message actually arrived.

Only the first statement about the two uses follows from the declaration. The example assumes the corresponding host facilities.
