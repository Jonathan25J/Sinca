# Code Principles

Keep these principles in mind when making changes to this codebase.

## DRY — Don't Repeat Yourself

Every piece of knowledge must have a single, authoritative representation in the system.

When the same logic or value appears in multiple places, consolidate it. At the third duplication, centralize it.

Avoid Hasty Abstractions (AHA): do not couple things prematurely just to eliminate duplication. A little duplication is better than the wrong abstraction.

## Law of Demeter

Only interact with your direct dependencies — properties, parameters, and injected objects.

Commands call services. Services call `databaseManagement`. Commands never reach past services to access the database directly.

## Cohesion

Group things by shared responsibility and abstraction level. Related logic belongs in the same module.

Service methods for keypair operations belong in `keypairService`. Utilities for embed construction belong in `EmbedBuilderFactory`. Aim for high cohesion within modules.

## Coupling

Modules should be loosely coupled: the minimum number of dependencies needed to cooperate.

Avoid tightly coupled modules that are hard to change in isolation. Stay within the defined dependency layers: commands → services → databaseManagement.

## Separation of Concerns

Each module has one clearly defined responsibility, identified by either:

1. **Responsibility** — which subdomain it owns (keypairs, keymappings, messages)
2. **Abstraction level** — what kind of logic it contains (orchestration, business logic, data access)

Commands orchestrate. Services contain business logic. `databaseManagement` manages connections and transactions.
