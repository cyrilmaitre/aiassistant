# aiassistant

Project management for one person who works with AI agents, kept in plain markdown files in git.

The work is split into **lots**, **fixes** and **ideas**; **projects**, **actions** and **risks** follow the rest, also what people do. Agents do the work and write their questions in the files, each with three options and a recommendation. A small **web page** gathers everything that waits for you: you answer there, press "Copy", paste the block to your agent, and it takes care of the rest.

No database, no account, no dependency: Node 22 or later, and git. Made for [Claude Code](https://claude.com/claude-code); any agent with a command line can be added.

## What is in it

| Part | What it does |
|---|---|
| `tools/pm.mjs` | checks the files, reserves the numbers, builds the start prompts, serves the page |
| `tools/pm.mjs serve` | the page: questions, tests to do, merge requests, lots in progress, roadmap, graph, ideas; and the follow-up of projects, late actions and risks; and the directory of people, teams, applications and processes |
| `tools/mail.mjs` | orders, dictated answers and questions by mail, from a phone; drafts for the requests of other people |
| `tools/agenda.mjs` | your appointments, when people are free, and your trips, read from Outlook |
| `tools/agents.mjs` | a menu that starts several agents in tmux and cleans after them (Linux) |
| `tools/dispatch.mjs` | **experimental**: machines that take their work from git by themselves |
| `.claude/skills/`, `.claude/agents/` | the working rules, for the agents |

The person who decides is called the **PO** (product owner) everywhere.

## Install it in a project

```
git clone https://github.com/cyrilmaitre/aiassistant.git
node aiassistant/install.mjs <your project> --name "My project" --language en --quick "npm test" --final "npm test"
```
`--language fr` gives the files, the page and the prompts in French. Other options: `--main <branch>`, `--docs <folder>`, `--dry-run`.

The project gets its own copy, so it does not depend on this repository afterwards. Then:
1. Complete `aiassistant.json` and `.claude/skills/project-rules/SKILL.md` (what only you decide, how to try the result, what never to touch).
2. Commit and push to the main branch.
3. `node tools/pm.mjs setup` creates a **PM folder** per agent beside the repository: the place where the lot files are written.
4. `node tools/pm.mjs serve` starts the page on http://127.0.0.1:8470.
5. Ask your agent for a first lot: "create a lot for …".

**Update**: pull this repository and run `node aiassistant/install.mjs <your project>` again. Your settings, your rules and the files you changed are kept; the changed ones are listed.

## A day with it

1. You describe a need. The agent creates a lot, with its tasks and its questions.
2. You open the page, answer the questions, copy the block and paste it to the agent, which checks it and writes the answers in the files.
3. `node tools/pm.mjs prompt <id>` (or the lot's page) gives the start prompt of a session. Paste it in a new one: it does the lot on its own branch.
4. The session asks for your `go` before it merges, then writes a short report. You test and answer on the page.

## Follow projects and people

`PROJECTS.md`, `ACTIONS.md` and `RISKS.md` hold who does what for when. Give your meeting notes to an agent: it proposes actions and risks, you accept or dismiss them on the page. The page "Follow-up" filters by project and by person; the home page shows the projects to watch, the late actions and the high risks.
```
node tools/pm.mjs add project "Customer portal" --owner Alex --due 2026-03-01
node tools/pm.mjs add action "Send the figures" "Book the room" --owner Sam --due 2026-01-20 --project P1
node tools/pm.mjs list action --late
```
The kit does not connect to a chat: you give the text. For mails, see below.

## Know who and what: the directory

One card per person, team and application, in `<docs>/cards/`: who leads what, who knows which application, its architecture, points of attention, code repositories and the access it needs. The cards name each other, and the page "Directory" shows the links from both sides, with a search and the cards to check again.
```
node tools/pm.mjs list app invoice
node tools/pm.mjs card invoice-api
```
Tell an agent what you know, it writes the cards. Keep to facts about the work: information on people falls under privacy laws such as the GDPR. The format is in `FORMAT.md`, section 10.

## Hand over what comes back: processes

A form every month, a request to three teams, a report: do it once with an agent, and it writes the card of the process. Then:
1. **Draft**: you read the steps.
2. **Guided**: the agent does it again and asks you before each step that sends, approves, pays or deletes.
3. **Alone**: when you say so. The steps marked `[stop]` are still asked every time, and a change of the steps brings the process back to guided.
```
node tools/pm.mjs list process --late
node tools/pm.mjs process monthly-access-review
```
Each run is written in the card, so a run that was cut is seen and not done twice. The home page shows the processes whose date has come. The marks are rules given to the agent, not a lock: what it can really do depends on the access and the permissions you give it. The format is in `FORMAT.md`, section 11.

## Work from a phone, by mail

When the page cannot be opened from your phone, your mailbox can do the work. The agent sends you the few questions that matter most, with lettered choices. You reply, also by dictating: "1 A, 2 B, 3 wait until Monday", or you touch a choice. The answers go through the same checks as the ones of the page; what is not clear is asked again. The page keeps everything else.

- **An order**: write to yourself with a subject that starts with `PM`, for example "PM : send me the 10 most urgent questions of the portal". Only a message of your own account, known by the server, is an order.
- **A request**: move a mail to the folder of the requests. An agent looks for the answer and leaves a **draft** in your mailbox; you read it and send it. The tool can write to you only.

In `aiassistant.json`:
```
"mail": { "me": "you@example.com", "requests": "To analyse", "digestAt": "08:00" }
```
Other keys: `orders` (the word of the subject, `PM`), `max` (questions in a mail, `10`), `everySeconds` (`60`). Create the folder in your inbox, try with `node tools/mail.mjs check`, then ask your agent to watch the mails.

It needs Windows and classic Outlook, started and signed in: the new Outlook has no such access. Outlook or your organisation may refuse it, or ask you each time. The messages taken are kept on your computer, in `<repository>-data-mail`, never in git; their text is erased `keepDataDays` days after they are dealt with. This part was tested with a simulated Outlook only.

## Find a time, prepare a trip

```
node tools/agenda.mjs free Alex Sam --minutes 60
node tools/agenda.mjs trip 2026-03-lyon
```
The first says when everybody is free, each in the working hours of their own site. The second prepares a trip: public holidays, who is there, free slots at local time, and what is open with each person. An agent then writes the topics and the schedule in the card of the trip.

- It only reads: no appointment is created, nobody is invited.
- Of other people it reads free, busy or away, never a subject or a reason, and it keeps nothing.
- It needs classic Outlook and the setting `"mail": { "me": "<your address>" }`, like the mails. Try with `node tools/agenda.mjs check`. This part too was tested with a simulated Outlook only.
- The public holidays are written in the card of each site; check them, and add the days of your organisation.

## Settings: `aiassistant.json`

| Key | Meaning | Default |
|---|---|---|
| `project`, `language` | name; `en` or `fr` | `en` |
| `mainBranch`, `docs`, `reports` | main branch, folder of the files, sub-folder of the merge reports | `main`, `docs/pm`, `reports` |
| `types` | the types of lots: `{ "app": { "title": "…", "endTasks": ["…"] } }`; lowercase letters | |
| `fixEndTasks` | end tasks of a fix | |
| `checks` | `quick` (often) and `final` (before a merge): two commands | |
| `merge` | `ask`: an agent waits for your `go`; `auto`: it merges when everything is green | `ask` |
| `port` | port of the page, one per project | `8470` |
| `agents` | see below | |
| `mail` | see "Work from a phone, by mail" | off |
| `trailerSince` | date from which done tasks need a commit with `Lot-Task:` | `""` |
| `buildFolders`, `keepDataDays`, `minFreeMemGb` | folders deleted at the end of a lot; age limit of the data folder; free memory needed by `dispatch` | `[]`, `10`, `3` |

An agent: `"claude": { "command": ["claude"], "prompt": "argument", "pmFolder": "pm-claude" }`. `prompt` is `argument` or `paste`. `"fixesOnly": true` limits it to fixes. For `dispatch` only, `headless` is the command without a screen, for example `{ "command": ["claude", "-p", "--settings", "{settings}"], "promptVia": "stdin" }`. You choose the permissions you add to it: such a session has nobody to ask.

## Confidential projects

**This repository is public: never put the lots of a project in it.** The lots, questions and journals live in the repository where you install the kit, and are as private as that repository.

If your code is in a repository that other people can read, do not put sensitive information in its lots. Create a **separate management repository**, with only the kit and its files, and host it where only you have access. Three ways, from the simplest; the tool only needs a git `origin`, so you can move later with `git remote set-url origin <new address>`.

**1. One computer, no network.** A folder is enough:
```
git init --bare --initial-branch=main ~/git/management.git
git clone ~/git/management.git ~/management
```
Back it up every day in one file, to a place that you are allowed to use and that other people cannot read (the file is not encrypted):
```
git -C ~/git/management.git bundle create <backup folder>/management.bundle --all
```
`git clone <backup folder>/management.bundle` restores it.

**2. Several computers, over HTTPS.** When only web traffic is allowed: a small git server (Gitea, Forgejo) or a web server with `git http-backend` on a private machine, with TLS and a login. Then `git clone https://<machine>/management.git`.

**3. Several computers, over SSH.** The folder of the first way, on a private machine: `git clone ssh://<you>@<machine>/~/git/management.git`.

- One repository can follow many projects, with links to the code repositories. Use an encrypted disk.
- Encrypting the files inside a shared repository is not a good replacement: names, dates and commit messages stay readable, a lost or leaked key cannot be undone in the history, and this tool could not read the files.
- What an agent reads is sent to its model. Before you give it e-mails, messages or information on people, check that your organisation allows this tool for this data. Never put a password or a token in a lot.

## Good to know

- `pm push` pushes the files of `docs` straight to the main branch. If the branch is protected, allow it for these files or use a separate management repository.
- The page is read-only, has no password and listens on 127.0.0.1 only. See the skill `pm-page` to read it from a phone.
- `pm`, the page and the installer work on Linux, macOS and Windows. `agents` needs tmux; `dispatch` uses systemd or the Windows task scheduler.

## Work on the kit

`kit/` is what the installer copies; `scaffold/` is created once in a project; `test/` stays here. Run the tests with `node test/run.mjs`. The two languages are in `kit/tools/pm/lang/`; the format of the files is in `FORMAT.md` there ([English](kit/tools/pm/lang/en/FORMAT.md), [French](kit/tools/pm/lang/fr/FORMAT.md)).

## License

[MIT](LICENSE). The installer copies the license with the kit, in `tools/pm/LICENSE`.
