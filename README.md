# PhD Desk

One place for study plans, reading notes and academic writing. It runs entirely in your browser: no account, no server, no tracking.

**Open it:** https://mboburst.github.io/phd-desk/

## What it does

- **Today:** the tasks and videos planned for today, a study timer, and a short writing exercise.
- **Plans:** drop in a Word or PDF plan with "Day 1, Day 2 …" (headings, boxes or a table) and it becomes a daily schedule. Or build a weekly routine. Change the start date at any time, or put plans on hold and let the later days follow. Reminders export to any calendar.
- **Library:** your Zotero sources with notes, quotes, a PDF reader and a literature matrix. Each source shows where you cite it.
- **Writing:** an editor with Zotero citations (type `@`), an automatic APA reference list, style and grammar suggestions, and a notebook of your corrections. Formulas are written in LaTeX. Drafts export to Word with live Zotero fields and native equations, or as a LaTeX project with a `.bib` file for Overleaf.
- **Research:** tools for work on agricultural trade and CGE models. EU trade from Eurostat (several products, your own HS groups, single years or averages of periods) and World Bank indicators live in the page; about 90 data sources; a SAM workshop (check, RAS/GRAS balancing, multipliers, GAMS export); the 1-2-3 model with a matching GAMS file; CES and CET calibration; trade indicators; paper search with legal ways to a free copy; milestones, a log of model runs and a data log.
- **Progress:** streak, study time, words written, plan status and the mistakes you correct most.

## Your data stays yours

This repository holds only the app. Your plans, notes and drafts are stored in your own browser (IndexedDB) and are never part of this repository.

| Service | What is sent | When |
| --- | --- | --- |
| Zotero | Library requests; notes you choose to send | After you add your key |
| LanguageTool | The text of the open draft | When you click "Check grammar", after you agree once |
| Claude API | The selected passage | When you click "Ask Claude", with your own key, after you agree once |
| GitHub | All your records | Only if you turn on sync with your own **private** repository |
| Crossref | The DOI of the source | When you add a source by DOI or from the paper search |
| OpenAlex | Your search words | When you search for papers |
| OpenAlex | The DOI of the source | When you click "Get the paper" |
| Eurostat, World Bank | The countries, products and years you choose | When you open Research, Trade data |
| YouTube | Video previews and playback | When a day with videos is shown |
| jsDelivr | Loads the PDF.js and KaTeX libraries | When you open a PDF or use a formula |

API keys are saved only on the device where you enter them. They are not in backups and not in sync.

## Login code (optional)

Turn it on under Settings. The page then asks for your code every time it opens and locks itself when you are away. Records, PDFs and API keys are stored encrypted (AES-256-GCM, with a key protected by your code through PBKDF2). The code is not stored anywhere, so a forgotten code cannot be recovered: keep a backup or use sync. Each browser has its own code. Backup files and the data in your sync repository are not encrypted by this code.

## Sync between devices (optional)

1. Create a **private** repository, for example `phd-desk-data`.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) limited to that repository, with "Contents: read and write".
3. Enter both under Settings. The app refuses public repositories.

## Run it on your computer

There is nothing to build:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Code

Plain JavaScript modules without a framework.

| File | Purpose |
| --- | --- |
| `js/store.js`, `js/lock.js` | Storage, backup, merging, encryption |
| `js/docs.js`, `js/planparse.js` | Reading Word and PDF files, finding the days of a plan |
| `js/plans.js` | Schedule, streaks, timer, reminders |
| `js/refs.js` | Sources, APA style, Zotero |
| `js/check.js` | Writing suggestions |
| `js/docxout.js`, `js/latex.js`, `js/tex.js` | Export to Word and LaTeX, formulas |
| `js/cge.js` | SAM balancing, multipliers, 1-2-3 model, CES/CET, trade indicators |
| `js/hs.js` | HS codes, product groups, periods |
| `js/live.js`, `js/sources.js` | Live statistics and paper search, list of data sources |
| `js/sync.js` | Sync through GitHub |
| `js/views/` | One file per page |

Uses [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) and [KaTeX](https://katex.org) (MIT). Trade data © European Union (Eurostat); indicators from the [World Bank](https://data.worldbank.org) (CC BY 4.0); paper search by [OpenAlex](https://openalex.org). Grammar checks by [LanguageTool](https://languagetool.org).
