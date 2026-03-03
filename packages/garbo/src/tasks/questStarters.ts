import { Quest } from "grimoire-kolmafia";
import {
  guildStoreAvailable,
  myClass,
  myLevel,
  runChoice,
  visitUrl,
} from "kolmafia";
import { $class, $skill, have } from "libram";
import { questStep } from "../lib";
import { GarboTask } from "./engine";

const QuestStarterTasks: GarboTask[] = [
  {
    name: "Start Meatsmith Quest",
    completed: () => questStep("questM23Meatsmith") >= 0,
    do: () => {
      visitUrl("shop.php?whichshop=meatsmith&action=talk");
      runChoice(1);
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Start Doc Galaktik Quest",
    completed: () => questStep("questM24Doc") >= 0,
    do: () => {
      visitUrl("shop.php?whichshop=doc&action=talk");
      runChoice(1);
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Start Armorer Quest",
    completed: () => questStep("questM25Armorer") >= 0,
    do: () => {
      visitUrl("shop.php?whichshop=armory&action=talk");
      runChoice(1);
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Unlock The Sea",
    ready: () => myLevel() >= 11,
    completed: () => questStep("questS01OldGuy") >= 0,
    do: () => {
      visitUrl("place.php?whichplace=sea_oldman&action=oldman_oldman");
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Buy Furious Wallop",
    ready: () => myClass() === $class`Seal Clubber` && guildStoreAvailable(),
    completed: () => have($skill`Furious Wallop`),
    do: () => {
      visitUrl("guild.php?action=buyskill&skillid=32", true);
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
];

export const QuestStartersQuest: Quest<GarboTask> = {
  name: "Quest Starters",
  tasks: QuestStarterTasks,
};
