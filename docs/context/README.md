# Project context

This folder is the team's shared memory. It says what is done, what is being built and what is blocked. Claude reads it before work and updates it after work, on every developer's PC.

## Files

| File | Covers |
|---|---|
| [core.md](core.md) | `backend/src/core`, `backend/prisma`, `shared` |
| [customer-app.md](customer-app.md) | Shared parts of the Customer app, such as login and home |
| [vendor-app.md](vendor-app.md) | Shared parts of the Vendor app |
| [driver-app.md](driver-app.md) | Shared parts of the Driver app |
| [web-panels.md](web-panels.md) | `/admin`, `/vendor` and `/developer` in `frontend/` |
| [deployment.md](deployment.md) | Server, databases, builds and releases |
| [REMAINING.md](REMAINING.md) | One list of what we left for later |
| [modules/](modules/) | One file for each of the 12 modules, covering its backend, apps and panel |

## Before work

1. Get the latest code. If there are no local changes, run `git pull --ff-only`. If there are, run `git fetch` and tell the developer if their branch is behind.
2. Read the context file for the area, and `core.md` if the work uses core.
3. If the file shows that someone else is working on the same thing, tell the developer before starting.

## After work

Update the file for every area you changed, in the same commit as the code:

1. Correct **Status**, **Done**, **In progress**, **Next** and **Blocked** so they are true now.
2. Add one line at the top of **Log**: `- YYYY-MM-DD, name: what changed and why it matters to others.` Use the name from `git config user.name`.
3. Left something out, untested or undecided? Add it to [REMAINING.md](REMAINING.md). Finished something from that list? Delete its line.

Skip the update only when nothing in the project changed, such as answering a question.

## Rules

- Write only what is true in the code. "Done" means it works and its tests pass. Say clearly when something is a sample, a test value or not connected.
- Keep it short. Do not copy code, specs or commit messages. Link to them.
- Edit only the files for the areas you changed. Never delete another person's log line.
- When a file has more than 20 log lines, remove the oldest ones. Git keeps the history.
- This repository is public. Never write passwords, keys, server addresses, customer data or private client matters here.
- In a merge conflict, keep the log lines from both sides, then check that the status is still true.
- Record big technical choices in [decisions](../decisions/) and answers to open questions in [OPEN_QUESTIONS.md](../modules/OPEN_QUESTIONS.md), not here.

**Status words:** Not started, In progress, Blocked, Done.

## See the whole project

Ask Claude: "Give me the project status." It should pull the latest code, read every file in this folder and answer with one table.

Others see an update only after it is pushed and merged, so push small changes often.
