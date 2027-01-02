---
name: backend-testing
description: Use when writing or reviewing tests in the Blue Star backend — use case unit tests, repository integration tests, or API controller tests.
---

# Blue Star Testing Conventions

Three test types, each targeting a different layer.

## 1. Use Case Tests (`*.spec.ts`)

**What to test:** business logic and orchestration. Mock all repositories.

**Rules:**
- Arrange-Act-Assert, always
- Mock repository **interfaces**, not concrete implementations
- Use domain value objects in test data — never raw primitives
- Mock UUID: `jest.spyOn(UuidGeneratorService, 'generate').mockReturnValue('test-uuid')`
- **Write use cases:** assert on what was **saved** (the mutation), not the return value
- **Read use cases:** assert on the return value
- Exact assertions: `toEqual` with full objects, not `expect.objectContaining`
- Use `toHaveBeenNthCalledWith` over separate `toHaveBeenCalledTimes` + `toHaveBeenCalledWith`
- Test names: behavior-focused — `"should add the ticker and save the watchlist"`

**Setup pattern:**
```typescript
beforeEach(async () => {
  mockRepo = {
    save: jest.fn().mockResolvedValue(undefined),
    getById: jest.fn(),
    delete: jest.fn(),
  } as jest.Mocked<WatchlistWriteRepository>;

  const module = await Test.createTestingModule({
    providers: [
      AddTickerToWatchlistUseCase,
      { provide: WATCHLIST_WRITE_REPOSITORY, useValue: mockRepo },
    ],
  }).compile();

  useCase = module.get<AddTickerToWatchlistUseCase>(AddTickerToWatchlistUseCase);
});
```

**Write use case assertion (assert on the saved entity):**
```typescript
it('should add the ticker and save the watchlist', async () => {
  const existing = buildWatchlist(userId);
  mockRepo.getById.mockResolvedValue(existing);

  const result = await useCase.execute(request, authContext);

  expect(result.watchlist.tickers).toContain(request.ticker);
  expect(mockRepo.save).toHaveBeenCalledWith(existing);
});
```

---

## 2. Repository Integration Tests (`*.integration.spec.ts`)

**What to test:** SQL correctness and repository contract against real PostgreSQL (TestContainers).

**Rules:**
- `beforeAll` for module/DB setup, `afterAll` to close module
- `beforeEach`: `DELETE FROM` dependent tables first (e.g. `watchlist_tickers` before `watchlists`)
- Compare value objects with `toEqual(Ticker.of('AAPL'))` — never unwrap `.value` in assertions
- `findById` returns `null` when not found; `getById` throws `NotFoundError`
- Type-assert raw DB rows: `const row = result.rows[0] as MyRowType`
- Use fixed UUID strings for predictable test data

**Setup pattern:**
```typescript
beforeAll(async () => {
  module = await Test.createTestingModule({
    imports: [await ConfigModule.forRoot({ isGlobal: true })],
    providers: [
      DatabaseService,
      { provide: WATCHLIST_WRITE_REPOSITORY, useClass: WatchlistWriteRepository },
      { provide: WATCHLIST_READ_REPOSITORY, useClass: WatchlistReadRepository },
    ],
  }).compile();
  await module.init();
  repository = module.get<IWatchlistWriteRepository>(WATCHLIST_WRITE_REPOSITORY);
  readRepository = module.get<IWatchlistReadRepository>(WATCHLIST_READ_REPOSITORY);
  databaseService = module.get(DatabaseService);
});

afterAll(async () => { await module.close(); });

beforeEach(async () => {
  await databaseService.query('DELETE FROM watchlist_tickers');
  await databaseService.query('DELETE FROM watchlists');
});
```

**Read repository pattern (insert raw SQL, assert via repository):**
```typescript
it('should return null when watchlist not found', async () => {
  const result = await readRepository.findById(WatchlistId.of('11111111-1111-4111-8111-111111111111'));
  expect(result).toBeNull();
});
```

---

## 3. API Controller Tests (`*.spec.ts` in `api/`)

**What to test:** request parsing (raw body → value objects), use case delegation, and response mapping. Mock all use cases.

**Rules:**
- Mock use cases, not repositories — the controller never touches repos
- Assert that the use case was called with the correct **value object** DTOs
- Assert that the response matches the mapper output
- Test both happy path and invalid input (value object construction throws)

**Setup pattern:**
```typescript
beforeEach(async () => {
  mockUseCase = { execute: jest.fn() } as jest.Mocked<CreateWatchlistUseCase>;
  mockMapper = { mapCreateWatchlistResponse: jest.fn() } as jest.Mocked<WatchlistApiMapper>;

  const module = await Test.createTestingModule({
    controllers: [WatchlistController],
    providers: [
      { provide: CreateWatchlistUseCase, useValue: mockUseCase },
      { provide: WatchlistApiMapper, useValue: mockMapper },
    ],
  }).compile();

  controller = module.get<WatchlistController>(WatchlistController);
});
```

**Request parsing assertion:**
```typescript
it('should parse raw body and call use case with value objects', async () => {
  const req = { user: { userId: UserId.of('user-123') } } as AuthenticatedRequest;
  const body = { name: 'Growth' };

  await controller.createWatchlist(body, req);

  expect(mockUseCase.execute).toHaveBeenCalledWith(
    { name: WatchlistName.of('Growth') },
    { userId: UserId.of('user-123') },
  );
});
```

---

## Test Infrastructure

| File | Purpose |
|------|---------|
| `test/config/globalSetup.ts` | Database provisioning (TestContainers) |
| `jest.setup.ts` | Global UUID mock (default) |

Override global UUID mock locally with `jest.spyOn` when a specific value is needed.

`@typescript-eslint/unbound-method` is disabled globally — Jest mock patterns trigger it. Do **not** add per-line disables.

## Commands

```bash
cd apps/backend && npm test                              # All unit tests
cd apps/backend && npx jest src/path/to/file.spec.ts    # Single file
cd apps/backend && npx jest --watch                     # Watch mode
cd apps/backend && npx jest --testPathPatterns integration # Integration (requires Docker)
```
