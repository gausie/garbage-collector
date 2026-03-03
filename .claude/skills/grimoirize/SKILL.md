---
name: grimoirize
description: Convert sequential prep/action/cleanup code into a grimoire Quest<GarboTask>. Use when asked to grimoirize a file or section of garbo code.
argument-hint: "[file or description of code to grimoirize]"
---

You are converting existing garbo code from sequential function-call style into the grimoire Quest/Task pattern. The target is `packages/garbo/src/tasks/`.

## Step 1 — Read and understand the existing code

Read the file(s) identified in $ARGUMENTS (or ask the user to point you at the code if not specified). Understand:
- What game action(s) does this code perform?
- What are the preconditions? (items needed, quests at certain steps, limited-use resources, time-of-day restrictions)
- What marks it as "done"? (a `_property` that gets set, a count reaching zero, a quest step advancing)
- Does it spend an adventure turn, or is it free?
- Does it involve combat? If so, what macro/strategy is used?
- Does it need specific gear? If so, what outfit spec?
- Is there prep work that must happen immediately before (not just "is it possible today")?
- Is there cleanup / aftercare that must happen after?
- Does it only make sense sober, or only drunk, or either?

## Step 2 — Identify task boundaries

Split the code into discrete tasks. Each task should represent **one atomic game action** (one fight, one item use, one URL visit, one skill cast). Ask yourself:
- Can this be interrupted and resumed? If yes, it should probably be multiple tasks.
- Is there a natural "completed" check that survives a restart? If not, look for one or add a `_property`.

## Step 3 — Map each piece to the GarboTask fields

For each task, determine:

```typescript
{
  name: "Descriptive Name",         // unique, human-readable

  // READY: Is this applicable today at all? (checked once per engine run)
  // Use for: resource ownership, one-time-daily availability, quest unlock state
  ready: () => have($item`some iotm`) && !get("_thingUsedToday"),

  // COMPLETED: Has this specific task already been done this run?
  // Use for: _properties, counts reaching 0, quest steps
  completed: () => get("_specificTaskDone"),

  // DO: The actual action.
  // Either a Location (grimoire will adv1 there) or a function.
  do: $location`Somewhere`,
  // or:
  do: () => {
    useSkill($skill`Something`);
    set("_specificTaskDone", true);
  },

  // ACQUIRE: Items to acquire before executing (grimoire handles this)
  acquire: [{ item: $item`something`, num: 1 }],

  // OUTFIT: Equipment spec. Use a function if it depends on state.
  outfit: () => freeFightOutfit({}),

  // COMBAT: Required if do is a Location with monsters.
  combat: new GarboStrategy(() => Macro.basicCombat()),

  // SPENDS TURN: Does adventuring here cost an adventure? BE PRECISE.
  // false for: free fights, skill casts, item uses, URL visits
  // true for: actual combat at a location, adv1 calls that cost turns
  spendsTurn: false,

  // SOBRIETY: Omit if either state is fine.
  sobriety: "sober",    // only when myInebriety() <= inebrietyLimit()
  sobriety: "drunk",    // only when over inebriety limit

  // DUPLICATE: Set true if this fight can benefit from SourceTerminal duplicate
  duplicate: false,
}
```

## Step 4 — Choose the right engine

- **`runGarboQuests`** — normal execution. Soft-limit errors bubble up.
- **`runSafeGarboQuests`** — skips tasks that hit their limit rather than throwing. Use for optional/speculative tasks where failure is acceptable (max 1 attempt per task by default).

## Step 5 — Build the Quest

```typescript
export const MyQuest: Quest<GarboTask> = {
  name: "Quest Name",
  ready: () => /* is the whole quest relevant today? */,
  tasks: [/* array of GarboTask */],
};
```

For tasks with a fixed set that benefits from `as const satisfies`:
```typescript
const myTasks = [
  { name: "...", ... },
] as const satisfies GarboTask[];

export const MyQuest: Quest<GarboTask> = {
  name: "...",
  tasks: myTasks,
};
```

## Step 6 — Wire it up

1. Export the Quest from `packages/garbo/src/tasks/index.ts`
2. Call `runGarboQuests([MyQuest])` (or `runSafeGarboQuests`) in `packages/garbo/src/index.ts` at the right point in the sequence
3. Remove the old sequential function call(s) that this replaces

The order in `index.ts` matters — refer to the existing sequence:
1. Cockroach setup (conditional)
2. Diet
3. Daily setup
4. Free fights + target copy setup + daily fights
5. Potion setup, buff setup, barf turns
6. Finish up / post

## Step 7 — Verify

Before finishing, check:
- [ ] Every task has `spendsTurn` set correctly
- [ ] Every `completed()` check is stable across restarts (not just in-memory state)
- [ ] `ready()` vs `completed()` are used correctly: `ready` = "is this relevant today", `completed` = "has this task been done"
- [ ] No async code has been introduced
- [ ] The old code path has been fully removed (no duplicate execution)
- [ ] The quest is called in the right place in `index.ts` relative to its dependencies

## Common pitfalls

- **`ready` vs `completed`**: `ready` is checked to decide whether to include a task in the run at all; `completed` is checked each loop iteration to see if it can be skipped. Use `ready` for things that won't change mid-run (resource ownership, feature flags). Use `completed` for things that change as you execute.
- **Forgetting `spendsTurn: true`** on tasks that actually adventure — this causes the turn-count log to be wrong.
- **Putting cleanup in `do`** — if cleanup must happen even when `do` throws, it belongs in the engine's `execute` override or a `finally` block in a wrapper, not just at the end of `do`.
- **Over-splitting** — don't make a task for every line. One task = one logical game action that has a meaningful `completed` check.
