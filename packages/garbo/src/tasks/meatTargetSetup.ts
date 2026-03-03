import { Quest } from "grimoire-kolmafia";
import {
  cliExecute,
  itemAmount,
  mallPrice,
  maximize,
  myMp,
  print,
  retrieveItem,
  setLocation,
  use,
} from "kolmafia";
import {
  $effect,
  $item,
  $location,
  $skill,
  bestLibramToCast,
  get,
  have,
  property,
  SourceTerminal,
} from "libram";
import { acquire } from "../acquire";
import {
  burnLibrams,
  expectedTargetProfit,
  HIGHLIGHT,
  safeRestore,
  targetMeat,
} from "../lib";
import { freeFightMood, meatMood } from "../mood";
import {
  bathroomFinanceGross,
  potionSetup,
  potionSetupCompleted,
  shouldBathroomFinance,
} from "../potions";
import { highMeatMonsterCount } from "../turns";
import {
  doingGregFight,
  initializeExtrovermectinZones,
} from "../resources/extrovermectin";
import { GarboTask } from "./engine";
import { BuffExtensionQuest, PostBuffExtensionQuest } from "./buffExtension";

const MeatTargetSetupTasks: GarboTask[] = [
  {
    name: "Meat Target Buff Setup",
    completed: () => potionSetupCompleted(),
    do: () => {
      setLocation($location`Friar Ceremony Location`);
      potionSetup(false);
      maximize("MP", false);
      meatMood(true, targetMeat()).execute(highMeatMonsterCount());
      safeRestore();
      freeFightMood().execute(50);
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  ...BuffExtensionQuest.tasks,
  ...PostBuffExtensionQuest.tasks,
  {
    name: "Burn Librams",
    ready: () => bestLibramToCast() !== null && myMp() > 400,
    completed: () => bestLibramToCast() === null,
    do: () => burnLibrams(400),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Bathroom Finance",
    ready: () => shouldBathroomFinance(highMeatMonsterCount()),
    completed: () => have($effect`Buy!  Sell!  Buy!  Sell!`),
    do: () => {
      const greenspan = $item`Uncle Greenspan's Bathroom Finance Guide`;
      const gross = bathroomFinanceGross(highMeatMonsterCount());
      acquire(1, greenspan, gross, false);
      if (itemAmount(greenspan) > 0) {
        print(`Using ${greenspan}!`, HIGHLIGHT);
        use(greenspan);
      }
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Source Terminal Education",
    ready: () => SourceTerminal.have(),
    completed: () =>
      SourceTerminal.isCurrentSkill([$skill`Extract`, $skill`Digitize`]),
    do: () => SourceTerminal.educate([$skill`Extract`, $skill`Digitize`]),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Retrieve 4-d Camera",
    ready: () =>
      !get("_cameraUsed") &&
      expectedTargetProfit() > mallPrice($item`4-d camera`),
    completed: () => get("_cameraUsed") || have($item`shaking 4-d camera`),
    do: () =>
      property.withProperty("autoSatisfyWithCloset", true, () =>
        retrieveItem($item`4-d camera`),
      ),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Retrieve Ice Sculpture",
    ready: () =>
      !get("_iceSculptureUsed") &&
      expectedTargetProfit() >
        (mallPrice($item`snow berries`) + mallPrice($item`ice harvest`)) * 3,
    completed: () => get("_iceSculptureUsed") || have($item`ice sculpture`),
    do: () =>
      property.withProperty("autoSatisfyWithCloset", true, () => {
        cliExecute("refresh inventory");
        retrieveItem($item`unfinished ice sculpture`);
      }),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Retrieve LOV Enamorang",
    ready: () => expectedTargetProfit() > 20000,
    completed: () =>
      !!get("_enamorangs") || itemAmount($item`LOV Enamorang`) > 0,
    do: () => retrieveItem($item`LOV Enamorang`),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Initialize Extrovermectin Zones",
    ready: () => doingGregFight(),
    completed: () => get("beGregariousFightsLeft") > 0,
    do: () => initializeExtrovermectinZones(),
    spendsTurn: false,
    limit: { skip: 1 },
  },
];

export const MeatTargetSetupQuest: Quest<GarboTask> = {
  name: "Meat Target Setup",
  tasks: MeatTargetSetupTasks,
};
