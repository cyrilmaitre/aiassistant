// Runs every rule over a loaded repository.
import { checkDependencies } from './deps.mjs';
import { checkDone, checkNeverReused, checkReadyToClose } from './gitrules.mjs';
import { checkHeader, checkUniqueIds } from './header.mjs';
import { checkIdeas } from './ideas.mjs';
import { checkCards } from '../cards.mjs';
import { checkMachines } from '../machines.mjs';
import { checkOngoing } from '../ongoing.mjs';
import { checkRegisters } from '../registers.mjs';
import { checkReports } from '../reports.mjs';
import { checkQuestions } from './questions.mjs';
import { indexLots } from './refs.mjs';
import { checkSections } from './sections.mjs';
import { checkTasks } from './tasks.mjs';

/** Applies all the rules; `root` is the git repository used by the git rules, `checkedRef` the commit `repo` was read from. */
export function applyRules(root, repo, problems, checkedRef = 'HEAD') {
  const byId = indexLots(repo.lots);
  checkUniqueIds(repo.lots, problems);
  for (const lot of repo.lots) {
    checkHeader(lot, problems);
    checkSections(lot, problems);
    checkTasks(lot, byId, problems);
    checkQuestions(lot, problems);
    checkDone(root, lot, problems);
    checkReadyToClose(root, lot, problems);
  }
  checkDependencies(repo.lots, byId, problems);
  checkIdeas(repo.ideaFiles, byId, repo.lots, problems);
  checkRegisters(repo.registers, repo.lots, problems);
  checkCards(repo.cards ?? [], repo.registers, problems);
  checkReports(repo.reports ?? [], byId, problems);
  checkMachines(repo.machines ?? [], problems);
  checkOngoing(repo.ongoing ?? { orders: [], status: [] }, repo.machines ?? [], byId, problems);
  checkNeverReused(root, repo, problems, checkedRef);
}
