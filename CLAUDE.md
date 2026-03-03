# Garbage Collector (Garbo) — Claude Context

## What This Is

Garbo is a KoLmafia automation script for the web RPG Kingdom of Loathing. It runs inside KoLmafia (a Java desktop client) using Mozilla Rhino as a JavaScript runtime. The script farms Barf Mountain for meat (the game currency) each day, orchestrating combat, outfit selection, familiar selection, diet, and dozens of IotM (Item of the Month) resources.

## Runtime Environment

**Critical constraints:**
- Runs in Rhino (an old ES5-era JS engine). TypeScript and modern JS features are transpiled away by Babel targeting `rhino: "1.8.0"`.
- **Write synchronous code.** Rhino does technically support async/await, but game actions are serialised and locking — you must complete one action (combat, visiting a URL, using an item) before the next can begin. Async offers no benefit and adds complexity. All garbo code is written synchronously.
- `kolmafia` is a runtime-provided module (not an npm package). `import from "kolmafia"` gives you the KoLmafia function library at runtime. The npm package just provides TypeScript types.

## Monorepo Structure

```
packages/garbo/          # main script (the bulk of the logic)
packages/garbo-lib/      # shared library used by garbo and garbo-choice
packages/garbo-choice/   # choice adventure handler
packages/garbo-relay/    # React relay browser UI (Vite, normal browser JS)
packages/eslint-config-garbo/  # shared ESLint config
```

**Entry points** (built to `dist/`):
- `packages/garbo/src/index.ts` → `scripts/garbage-collector/garbo.js`
- `packages/garbo/src/relay_garbo.ts` → `relay/relay_garbo.js`
- `packages/garbo/src/price_garbo.ts` → `scripts/garbage-collector/garbo-price.js`

## Build System

```bash
yarn build        # build all packages and combine dist files
yarn check        # TypeScript typecheck
yarn lint         # ESLint + Prettier check
yarn format       # ESLint fix + Prettier write
```

Build uses **esbuild** with the `esbuild-plugin-babel` plugin, transpiling TypeScript → ES5-compatible JS for Rhino. `kolmafia` is marked `external` (provided by the runtime). The `garbo-relay` package builds with Vite separately (normal browser target).

**There are no tests.** `yarn test` just errors. Don't try to write or run tests.

## Key Dependencies

### `kolmafia` (runtime API)
Functions called directly from the KoLmafia Java runtime. Import anything you need:

```typescript
import {
  adv1, buy, canEquip, cliExecute, equip, get, have, Item, mallPrice,
  maximize, myAdventures, myFamiliar, print, retrieveItem, use, visitUrl,
  // ... hundreds more
} from "kolmafia";
```

- `get(property)` / `set(property, value)` — read/write KoLmafia preferences
- Properties prefixed with `_` (e.g. `_freePillKeeperUsed`) reset each day
- `print(msg, color?)` — prints to KoLmafia's CLI output
- `abort(msg)` — stops execution with an error
- `visitUrl(url)` — makes an HTTP request in-game

### `libram` (utility library)
The main helper library. Key patterns:

**Tagged template literals** — the primary way to reference game entities:
```typescript
import {
  $item, $items, $monster, $monsters, $familiar, $familiars,
  $skill, $skills, $effect, $effects, $location, $locations,
  $class, $classes, $slot, $slots, $stat, $phyla,
} from "libram";

const ticket = $item`one-day ticket to Dinseylandfill`;
const items = $items`seal tooth, chisel, petrified noodles`;
const monster = $monster`Knob Goblin Elite Guard Captain`;
const fam = $familiar`Leprechaun`;
```

- `$item.none`, `$monster.none`, `$familiar.none` — null sentinels
- `$items.all()`, `$monsters.all()`, `Familiar.all()` — enumerate all entities

**Common libram utilities:**
```typescript
import { get, have, set, maxBy, sum, clamp, Delayed, undelay } from "libram";

have(item)           // check if player has an item/skill/effect/familiar
get("propertyName")  // typed preference access
set("propertyName", value)
maxBy(array, keyOrFn)  // find max element
sum(array, fn)          // sum values

// Delayed<T> — a value that may be a thunk (() => T) or T directly
const val: Delayed<boolean> = () => someExpensiveCheck();
undelay(val)  // evaluates if it's a function, returns as-is otherwise
```

**Class-based resources** (libram wraps many IotMs):
```typescript
import { SourceTerminal, SongBoom, Witchess, ChateauMantegna, Clan,
         PropertiesManager, JuneCleaver, BeachComb, AprilingBandHelmet,
         BurningLeaves, PeridotOfPeril, TrainSet } from "libram";

SourceTerminal.have()  // check ownership
SourceTerminal.educate([$skill`Extract`, $skill`Duplicate`])
Clan.with(clanIdOrName, () => { /* run code as that clan */ })
```

**PropertiesManager pattern** — used via `propertyManager` in `lib.ts` to safely set/reset KoLmafia properties:
```typescript
propertyManager.set({ battleAction: "custom combat script", ... });
// ... do stuff ...
propertyManager.resetAll();  // always call in finally block
```

### `grimoire-kolmafia` (task engine framework)

Grimoire provides the Quest/Task pattern for structuring what garbo does.

**Quest structure:**
```typescript
import { Quest } from "grimoire-kolmafia";
import { GarboTask } from "./tasks/engine";

const MyQuest: Quest<GarboTask> = {
  name: "My Quest",
  ready: () => someCondition(),  // optional: is this quest relevant today?
  tasks: [
    {
      name: "Do something",
      ready: () => have($item`something needed`),
      completed: () => get("_thingDone"),
      do: () => {
        useSkill($skill`Some Skill`);
        set("_thingDone", true);
      },
      spendsTurn: false,
    },
    // tasks with combat:
    {
      name: "Fight something",
      completed: () => get("_fightDone"),
      do: $location`Somewhere`,  // adventure here
      combat: new GarboStrategy(() => Macro.basicCombat()),
      outfit: () => freeFightOutfit({}),
      spendsTurn: true,
    },
  ],
};
```

**GarboTask** (`packages/garbo/src/tasks/engine.ts`):
```typescript
type GarboTask = StrictCombatTask<never, GarboStrategy> & {
  sobriety?: Delayed<"drunk" | "sober" | undefined>;
  spendsTurn: Delayed<boolean>;
  duplicate?: Delayed<boolean>;
};
```
- `spendsTurn` — must be set, indicates if the task costs an adventure
- `sobriety` — optional, restricts task to drunk/sober states

**Running quests:**
```typescript
import { runGarboQuests, runSafeGarboQuests } from "./tasks";

runGarboQuests([MyQuest]);           // normal — throws on soft-limit errors
runSafeGarboQuests([MyQuest]);       // skips tasks on soft-limit (max 1 attempt)
```

**Outfit patterns:**
```typescript
import { Outfit, OutfitSpec } from "grimoire-kolmafia";

// In a task:
outfit: () => freeFightOutfit({}),   // for free fights
outfit: () => meatTargetOutfit(),    // for copy-target fights
outfit: barfOutfit,                  // for barf mountain turns
```

## Garbo-Specific Patterns

### Global Options (`packages/garbo/src/config.ts`)
All CLI flags and persistent prefs live here via `Args.create`:
```typescript
import { globalOptions } from "./config";

globalOptions.ascend       // --ascend flag
globalOptions.nobarf       // --nobarf flag
globalOptions.nodiet       // --nodiet flag
globalOptions.prefs.valueOfAdventure  // the "valueOfAdventure" KoLmafia pref
globalOptions.target       // the copy target monster
globalOptions.stopTurncount  // turn at which to stop (or null)
globalOptions.saveTurns    // turns to save at end
```

### Item Valuation (`packages/garbo/src/garboValue.ts`)
Always use garbo's value functions for pricing:
```typescript
import { garboValue, garboAverageValue } from "./garboValue";
// In garbo-lib:
import { makeValue, ValueFunctions } from "garbo-lib";

garboValue($item`some item`)          // meat value of one item
garboAverageValue(...$items`a, b, c`) // average value of a set of possible drops
```
`garboValue` respects mall prices, coinmaster rates, special item logic, and user overrides.

### Combat (`packages/garbo/src/combat.ts`)
```typescript
import { Macro, GarboStrategy } from "...";

// Basic usage
new GarboStrategy(() => Macro.basicCombat())

// The Macro class (from libram) chains combat actions:
Macro.skill($skill`Saucegeyser`).repeat()
Macro.if_("monstername garbage tourist", Macro.skill(...)).otherwise(...)
```

### Familiar Selection (`packages/garbo/src/familiar/`)
Familiars are categorised by type. `barfFamiliar()` returns the best familiar for barf turns; `meatFamiliar()` returns the best meat-generating familiar.

### Session Tracking (`packages/garbo/src/session.ts`)
`startSession()` / `endSession()` wrap the run for session profit tracking.

### `acquire()` (`packages/garbo/src/acquire.ts`)
Garbo's item acquisition function — handles mall, storage, shop, closet with price caps:
```typescript
acquire(qty, $item`some item`, maxPrice, throwOnFail?)
```

### Common Helpers (`packages/garbo/src/lib.ts`)
```typescript
import { HIGHLIGHT, sober, safeRestore, targetingMeat,
         questStep, valueDrops, isFreeAndCopyable } from "./lib";

HIGHLIGHT  // color string used for important print statements
sober()    // is the player sober?
safeRestore()  // restore HP/MP safely
questStep("questName")  // -1 = not started, 0+ = step number
```

## Common KoLmafia Patterns

### Checking resources
```typescript
have($item`some item`)    // has item in inventory (or storage if autoSatisfyWithStorage)
have($skill`some skill`)  // has skill
have($familiar`name`)     // owns familiar
have($effect`name`)       // has effect active
```

### Properties
```typescript
get("_someProperty")     // daily-reset properties start with _
get("garbo_someOption")  // garbo-specific persistent options start with garbo_
set("_done", true)       // set a preference
```

### Conditional equipment/features
```typescript
if (have($item`some iotm`) && canEquip($item`some iotm`)) { ... }
```

### IotM Resources in `resources/` directory
Each IotM gets its own file (e.g. `autumnaton.ts`, `latte.ts`, `everfullDarts.ts`). Pattern: export functions/constants that check availability and compute value.

## Code Conventions

- **No async code** — everything is synchronous
- **Never use `Item.get("name")` etc.** — always use tagged templates: `$item\`name\``
- **Use `have()` from libram**, not `itemAmount() > 0` for simple checks
- **Use `get()` from libram** (typed), not the kolmafia `get()` where possible
- **Errors thrown as strings** in some places (KoLmafia-style: `throw "message"`) — both string and Error throws are used
- **`Delayed<T>` for deferred evaluation** — pass `() => expensiveComputation()` when a value may not be needed
- `undelay()` to evaluate a `Delayed<T>` value
- **`as const satisfies T[]`** — used for task arrays to preserve literal types

## Ongoing Refactor: Grimoirization

Garbo is being incrementally migrated from sequential function-call style (prep → action → cleanup) to the grimoire Quest/Task pattern. Not all code has been converted yet — some tasks still live as plain function calls in `index.ts` or helpers called from `dailies.ts`, `fights.ts`, etc.

When converting code to grimoire, use the `/grimoirize` skill. Do not grimoirize code speculatively — only when asked.

## Project-Level Notes

- **No IIFE/module wrapper needed** — KoLmafia handles the module system; the build bundles everything
- **`kolmafia` is external** in the esbuild config — don't try to bundle it
- **`garbo-lib` is a workspace dependency** — import with `import { ... } from "garbo-lib"`
- The `dist/` directories contain built output and are committed to the repo (KoLmafia users install via `git checkout`)
- Garbo is designed to run once per day in post-ascension Kingdom of Loathing
