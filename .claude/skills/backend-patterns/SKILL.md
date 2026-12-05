---
name: backend-patterns
description: Use when building or modifying backend features in Blue Star — creating value objects, entities, repository interfaces, use cases, infrastructure repositories, or wiring NestJS modules.
---

# Blue Star Backend Patterns

Architecture: DDD + Clean Architecture + CQRS. Dependency direction: Domain ← Application ← Infrastructure ← API.

## Value Objects

Private constructor, static factory, fail-fast validation. No primitives in DTOs.

```typescript
export class Ticker {
  private constructor(public readonly value: string) {}

  static of(sym: string): Ticker {
    if (!/^[A-Z][A-Z0-9.-]{0,15}$/.test(sym)) throw new InvariantError(`Invalid ticker: ${sym}`);
    return new Ticker(sym);
  }
}
```

Two factory patterns:
- `Ticker.of(s)` — from existing value (validate)
- `WatchlistId.new()` — generate new (calls `UuidGeneratorService.generate()`)

Use `import type` for interfaces used in decorators.

## Entities

Aggregate roots with business logic — never anemic. Private constructor, static factory.

Example: `Watchlist` (`modules/watchlist/domain/entities/watchlist.ts`).
- `Watchlist.create({ userId, name })` — new aggregate with a fresh `WatchlistId`
- `Watchlist.fromData({ id, userId, name, tickers, createdAt, updatedAt })` — rehydrates from persisted state
- Behaviour lives on the entity (`rename`, `addTicker`, `removeTicker`); invalid transitions throw `StateError`

## Domain Errors

Use specific domain errors, **never** generic `throw new Error(...)` in the domain or
use-case layers. A bare `Error` becomes an HTTP 500; a `DomainError` is mapped to the
right status by the global filter (see below).

| Error | When | HTTP |
|-------|------|------|
| `InvariantError` | Invalid data, business rule violated | 400 |
| `StateError` | Operation invalid for current entity state | 400 |
| `AuthorizationError` | Caller authenticated but does not own / may not act on the resource | 403 |
| `NotFoundError` | Requested resource does not exist | 404 |

The shared base `DomainError`, plus the cross-cutting `AuthorizationError` and
`NotFoundError`, live in **`src/common/errors`** (one identity app-wide). Module-specific
errors (`InvariantError`, `StateError`) live in each module's
`domain/domain-errors.ts`, which **re-exports** the shared base and extends it:

```typescript
// src/modules/watchlist/domain/domain-errors.ts
export { DomainError, AuthorizationError, NotFoundError } from '../../../common/errors';
import { DomainError } from '../../../common/errors';

export class StateError extends DomainError {}
export class InvariantError extends DomainError {}
```

So consumers always import from their own module path (`from '../domain/domain-errors'`),
never reach across modules, yet every error shares one `DomainError` identity.

### Error → HTTP mapping (the boundary)

`DomainErrorFilter` (`src/common/filters/domain-error.filter.ts`, wired globally via
`APP_FILTER` in `app.module.ts`) catches everything and maps by `instanceof`:
`AuthorizationError` → 403, `NotFoundError` → 404, any other `DomainError` → 400,
NestJS `HttpException`s pass through, anything else is rethrown → 500. Use cases just
throw the right `DomainError` subtype; never touch HTTP status codes in a use case.

## Repository Interfaces (domain layer)

CQRS split — separate read and write interfaces:

```typescript
// Write: throws if not found
export interface WatchlistWriteRepository {
  save(watchlist: Watchlist): Promise<void>;
  getById(watchlistId: WatchlistId): Promise<Watchlist>;  // throws NotFoundError
  delete(watchlistId: WatchlistId): Promise<void>;
}

// Read: returns null if not found
export interface WatchlistReadRepository {
  findById(watchlistId: WatchlistId): Promise<Watchlist | null>;
  findByUserId(userId: UserId): Promise<Watchlist[]>;
}
```

Files: `domain/repositories/watchlist-{read,write}.repository.interface.ts`. Injected via string tokens: `@Inject(WATCHLIST_WRITE_REPOSITORY)`. Tokens defined in `constants/tokens.ts`.

## Use Cases

Single `execute(request, authContext)` method. Orchestrate domain operations — no business logic here.

```typescript
@Injectable()
export class CreateWatchlistUseCase {
  constructor(
    @Inject(WATCHLIST_WRITE_REPOSITORY)
    private readonly repo: WatchlistWriteRepository,
  ) {}

  async execute(request: CreateWatchlistRequestDto, authContext: AuthContext): Promise<CreateWatchlistResponseDto> {
    const watchlist = Watchlist.create({ userId: authContext.userId, name: request.name });
    await this.repo.save(watchlist);
    return { watchlistId: watchlist.id };
  }
}
```

**Rules:**
- DTOs use value objects, not primitives
- Write use cases return minimal data (just IDs)
- Read use cases return full entities
- **Any use case that reads or mutates an *existing* resource takes `authContext` and
  verifies ownership** — this is mandatory, not optional. The global `AuthGuard` only
  proves the caller is logged in (authentication), never that they own the object
  (authorization). Skipping the check is an IDOR. See the `backend-security` skill.

Load the resource, then guard before doing anything with it:

```typescript
const resource = await this.readRepo.findById(request.id);
if (!resource) {
  throw new NotFoundError(`Resource ${request.id.value} not found`);
}
if (resource.userId.value !== authContext.userId.value) {
  throw new AuthorizationError('User does not own this resource');
}
```

**Child resources derive ownership from their parent.** If the entity has no `userId`
of its own (e.g. `WatchlistMonitoring` belongs to a `Watchlist`), load the parent
aggregate via its read repository and check the parent's `userId` — do **not** add a
redundant `userId` to the child:

```typescript
// watchlist-monitoring use case: ownership comes from the parent watchlist
const watchlist = await this.watchlistReadRepository.findById(request.watchlistId);
if (!watchlist) {
  throw new NotFoundError(`Watchlist ${request.watchlistId.value} not found`);
}
if (watchlist.userId.value !== authContext.userId.value) {
  throw new AuthorizationError('User does not own this watchlist');
}
```

## Infrastructure Repository (SQL)

Direct SQL with `pg` library via `DatabaseService`. No ORM.

```typescript
@Injectable()
export class WatchlistWriteRepository implements IWatchlistWriteRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  async save(watchlist: Watchlist): Promise<void> {
    await this.databaseService.transaction(async (client) => {
      await client.query('INSERT INTO watchlists ... ON CONFLICT (id) DO UPDATE ...', [...]);
      await client.query('DELETE FROM watchlist_tickers WHERE watchlist_id = $1', [...]);
      await client.query('INSERT INTO watchlist_tickers ...', [...]);
    });
  }
}
```

**Aggregate tables:** `watchlists` (root) + `watchlist_tickers` (children). The repository saves the whole aggregate in one transaction and rehydrates it with `Watchlist.fromData()`.

## NestJS Module Wiring

```typescript
@Module({
  imports: [DatabaseModule],
  controllers: [WatchlistController],
  providers: [
    { provide: WATCHLIST_WRITE_REPOSITORY, useClass: WatchlistWriteRepository },
    { provide: WATCHLIST_READ_REPOSITORY, useClass: WatchlistReadRepository },
    WatchlistApiMapper,
    CreateWatchlistUseCase,
    ListWatchlistsUseCase,
  ],
})
export class WatchlistModule {}
```

## Database Conventions

- UUID primary keys, `VARCHAR(255)` for external auth IDs
- `TIMESTAMP WITH TIME ZONE` for all timestamps
- Indexes on foreign keys and frequent query columns
- Migrations in `migrations/sqls/` — never edit generated JS wrappers
- Always write both up and down migrations

## Implementation Order for New Features

1. Domain value objects
2. Repository interfaces in domain layer
3. Use case with value object DTOs
4. Infrastructure repository (SQL)
5. Wire in NestJS module
6. API controller + mapper
