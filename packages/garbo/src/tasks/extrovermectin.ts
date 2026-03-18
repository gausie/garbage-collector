import { Quest } from "grimoire-kolmafia";
import { isBanished, visitUrl } from "kolmafia";
import { $effect, $monster, $skill, get, have, property } from "libram";
import {
  banishBunny,
  bunnyIsBanished,
  crateIsSniffed,
  crateStrategy,
  doingGregFight,
  hasMonsterReplacers,
  saberCrateIfSafe,
  sniffCrateAttempt,
} from "../resources/extrovermectin";
import { GarboTask } from "./engine";

const crate = $monster`crate`;

const InitializeExtrovermectinTasks: GarboTask[] = [
  {
    name: "Refresh Olfaction Data",
    ready: () => hasMonsterReplacers() && have($skill`Transcendent Olfaction`),
    completed: () => property.getString("olfactedMonster") === "crate",
    do: () =>
      visitUrl(`desc_effect.php?whicheffect=${$effect`On the Trail`.descid}`),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Sniff Crate",
    ready: () => {
      const strategy = crateStrategy();
      return (
        hasMonsterReplacers() && (strategy === "Sniff" || strategy === "Orb")
      );
    },
    completed: () => crateIsSniffed(),
    do: () => sniffCrateAttempt(),
    spendsTurn: false,
    limit: { skip: 5 },
  },
  {
    name: "Saber Crate",
    ready: () =>
      hasMonsterReplacers() &&
      crateStrategy() === "Saber" &&
      get("_saberForceUses") < 5,
    completed: () =>
      get("_saberForceMonster") === crate && get("_saberForceMonsterCount") > 0,
    do: () => saberCrateIfSafe(),
    spendsTurn: false,
    limit: { skip: 5 },
  },
  {
    name: "Verify Crate Not Banished",
    ready: () => hasMonsterReplacers(),
    completed: () => !isBanished(crate),
    do: () => {
      throw new Error("Accidentally banished crate! And failed to unbanish.");
    },
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Check Ice House",
    completed: () => bunnyIsBanished(),
    do: () => visitUrl("museum.php?action=icehouse"),
    spendsTurn: false,
    limit: { skip: 1 },
  },
  {
    name: "Banish Fluffy Bunny",
    completed: () => bunnyIsBanished(),
    do: () => banishBunny(),
    spendsTurn: true,
    limit: { skip: 5 },
  },
];

export const InitializeExtrovermectinQuest: Quest<GarboTask> = {
  name: "Initialize Extrovermectin Zones",
  ready: () => doingGregFight() && get("beGregariousFightsLeft") === 0,
  tasks: InitializeExtrovermectinTasks,
};
